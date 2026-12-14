/*
  Rebis — свет затмения для раздела «Как мы работаем» (js/process.js).
  Небо, Солнце, Луна, корона, хромосфера и протуберанцы, чётки Бейли, «бриллиантовое кольцо».

  Корона и протуберанцы неподвижны относительно Солнца, поэтому их поле считается один раз
  (при изменении размера) в текстуру; каждый кадр накладывает на неё небо, Луну и вспышки.
  Без WebGL2 — упрощённая версия на canvas 2D с тем же интерфейсом.

  Скорость. Основной проход может считаться в уменьшенном буфере (setScale: во время прокрутки и
  на слабых машинах), затем растягивается на холст; когда сцена стоит — полное разрешение.
  Пыль на слабых машинах (setScale(k, true)) рисуется в буфер половинного разрешения.
  Потеря контекста WebGL обрабатывается: после восстановления всё собирается заново.

  REBIS_ECLIPSE.create(canvas) → { kind, resize(W, H, rs), draw(state), setScale?(k) } или null.
  state: sun [x, y], moon [x, y] (css px), rs — радиус Солнца, km — радиус Луны в радиусах Солнца,
         night, light, corona, glare, flash (0…1), fpos [x, y], beads Float32Array(32), planet [x, y, a], time,
         cool — «стальной» свет частной фазы (0…1), stars — звёзды ночного неба (0…1).
*/
(() => {
  'use strict';
  const EXT = 4.6;                       // поле короны: ±EXT радиусов Солнца
  const PAPER = [244, 244, 242], N_TOP = [7, 10, 18], N_BOT = [20, 24, 38];
  // перед полной фазой свет холодеет и сереет: тени резче, цвета блекнут — бумага уходит в сталь
  const COOL = [198, 205, 218];
  const DPR_MAX = 1.75;
  // флаги эффектов: всё включено, любой можно выключить в js/config.js (PENUMBRA.eclipse)
  const FX = Object.assign({ coronaFlow: true, prominences: true, shadowFront: true, shadowBands: true,
    starsByMagnitude: true, lensGhosts: true, blast: true, tilesInBlast: true, clockStars: true, hush: true, timecode: true },
    (window.PENUMBRA && window.PENUMBRA.eclipse) || {});
  // Тяжёлые по пикселям эффекты — только на компьютере: телефон не должен стать медленнее, чем был.
  if (!(matchMedia('(hover:hover) and (pointer:fine)').matches && innerWidth > 820))
    for (const k of ['coronaFlow', 'prominences', 'lensGhosts', 'tilesInBlast']) FX[k] = false;

  // Край Луны неровный: долины пропускают последние лучи — это и есть чётки Бейли.
  // Та же формула стоит в шейдере (valley) — держите их одинаковыми.
  function valley(phi) {
    const v = 0.55 * Math.sin(phi * 23 + 1.7) + 0.3 * Math.sin(phi * 41 + 0.4) + 0.25 * Math.sin(phi * 67 + 2.9);
    const k = Math.max(0, v - 0.3) / 0.8;
    return 0.018 * k * Math.sqrt(k);
  }

  const VS = `#version 300 es
    void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;

  const COMMON = `
    float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    // шум, периодический по x: угол обходит круг без шва
    float pn(vec2 p, float per){
      vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      float i0 = mod(i.x, per), i1 = mod(i.x + 1., per);
      return mix(mix(hash(vec2(i0, i.y)), hash(vec2(i1, i.y)), f.x),
                 mix(hash(vec2(i0, i.y + 1.)), hash(vec2(i1, i.y + 1.)), f.x), f.y);
    }
    float pfbm(vec2 p, float per){ float v = 0., a = .5; for (int i = 0; i < 5; i++){ v += a * pn(p, per); p *= 2.; per *= 2.; a *= .5; } return v / .97; }
    float adiff(float a, float b){ return atan(sin(a - b), cos(a - b)); }
    const float PI = 3.14159265;`;

  // Поле короны в текстуре: жемчужные лучи, стримеры вдоль экватора, полярные плюмы,
  // розовая хромосфера у края и несколько протуберанцев. Кодируем sqrt(L / 6).
  const FIELD_FS = `#version 300 es
    precision highp float;
    out vec4 o;
    uniform float T, EXT, axis;
    ${COMMON}
    // угол от оси экватора, ширина у основания, длина (в радиусах), яркость
    const vec4 SA[5] = vec4[5](
      vec4(.06, .5, 4.6, 1.25), vec4(PI - .1, .46, 4.6, 1.15), vec4(.7, .2, 3.2, .5),
      vec4(PI + .62, .24, 3.4, .55), vec4(-2.35, .16, 2.6, .3));
    const float SB[5] = float[5](.9, -.7, 1.6, -1.3, .6);
    // протуберанцы: экранный угол, ширина, высота, зерно
    const vec4 PR[4] = vec4[4](
      vec4(-.42, .05, .36, .2), vec4(2.75, .075, .3, .7), vec4(1.62, .035, .24, 1.3), vec4(-2.3, .09, .27, 2.1));
    void main(){
      vec2 q = (gl_FragCoord.xy / T - .5) * 2. * EXT; q.y = -q.y;
      float r = length(q);
      if (r < .97) { o = vec4(0.); return; }
      float th = atan(q.y, q.x);
      float u = th / (2. * PI) + .5;
      float lr = log(r);
      float a = th - axis;
      float s = sin(a), c = cos(a);
      // лучи расходятся чуть сильнее радиального — как силовые линии у полюсов
      float ub = u + .02 * sin(2. * a) * (1. - 1. / r);
      float rays = smoothstep(.22, .85, pfbm(vec2(ub * 80., lr * 2.), 80.)) * .7
                 + smoothstep(.3, .85, pfbm(vec2(ub * 260., lr * 4.5), 260.)) * .3;
      // внутренняя корона: ровное жемчужное кольцо, вытянутое вдоль экватора; у полюсов — корональные дыры
      float K = pow(r, -3.6) * (.34 + .9 * c * c) + .22 * pow(r, -7.);
      float st = 0.;
      for (int k = 0; k < 5; k++) {
        vec4 S = SA[k];
        float d = adiff(a, S.x + SB[k] * (r - 1.) * .05);
        float w = S.y * (.26 + .74 * exp(-(r - 1.) * 1.3));
        st += S.w * exp(-d * d / (w * w)) * pow(r, -1.5) * smoothstep(S.z, S.z * .4, r);
      }
      float pol = smoothstep(.7, .97, abs(s));
      float plumes = pol * pow(pfbm(vec2(ub * 150., lr * .8), 150.), 2.5) * pow(r, -4.) * 3.4;
      float C = 2.1 * K * (.6 + .6 * rays) + 1.5 * st * (.5 + .7 * rays) + plumes;
      C *= smoothstep(EXT, EXT * .7, r);
      vec3 col = C * mix(vec3(1., .965, .91), vec3(.8, .87, 1.), smoothstep(1.05, 2.8, r));
      float chrom = exp(-pow((r - 1.007) / .008, 2.)) * (.7 + .6 * pn(vec2(u * 260., 0.), 260.));
      float pr = 0.;
      for (int k = 0; k < 4; k++) {
        vec4 P = PR[k];
        float d = adiff(th, P.x) / P.y;
        float h = r - 1.;
        float top = P.z * (.45 + .55 * pn(vec2(d * 1.8 + P.w * 9., P.w * 3.), 1e4));
        float body = exp(-d * d * 1.4) * smoothstep(top, top * .5, h);
        float wisp = pn(vec2((d + P.w) * 5., h * 70.), 1e4) * .6 + pn(vec2((d - P.w) * 11., h * 150.), 1e4) * .4;
        pr += body * smoothstep(.25, .75, wisp + body * .25);
      }
      // протуберанцы и хромосфера — отдельно, в альфе: поверх яркой короны их надо подмешивать цветом
      o = vec4(sqrt(col / 6.), clamp(pr * 1.4 + chrom, 0., 1.));
    }`;

  const MAIN_FS = `#version 300 es
    precision highp float;
    out vec4 o;
    uniform sampler2D field;
    uniform vec2 res, sun, moon, fpos;
    uniform vec3 planet, paper, nTop, nBot, coolC;
    uniform float dpr, time, rs, km, EXT, night, light, corona, glare, flash, rug, rugAng, cool, stars;
    uniform vec4 beads[8];
    uniform float progress, hush;
    uniform vec2 gaze;
    // флаги эффектов (js/config.js → eclipse): fxA — течение короны, протуберанцы, фронт тени, теневые полосы;
    // fxB — звёзды по яркости, блики объектива, взрыв в 03:00 (радужная волна и туманность)
    uniform vec4 fxA, fxB;
    ${COMMON}
    float valley(float p){
      float v = .55 * sin(p * 23. + 1.7) + .3 * sin(p * 41. + .4) + .25 * sin(p * 67. + 2.9);
      float k = max(0., v - .3) / .8;
      return .018 * k * sqrt(k);
    }
    vec3 spectrum(float h){ return .5 + .5 * cos(6.28318 * (vec3(0., .33, .67) + h)); }
    vec3 addLight(vec3 base, vec3 L){ return 1. - (1. - base) * exp(-L); }
    void main(){
      vec2 P = vec2(gl_FragCoord.x, res.y * dpr - gl_FragCoord.y) / dpr;
      vec2 uv = P / res;
      // ночь при полной фазе: синяя глубина сверху, по горизонту — тёплый отсвет «заката со всех сторон»
      vec3 sky = mix(nTop, nBot, uv.y) + vec3(.07, .04, .025) * pow(smoothstep(.55, 1., uv.y), 2.);
      // фронт тени: тень Луны приходит с той стороны, откуда идёт Луна (слева), и уходит вправо;
      // по кромке фронта у горизонта — тёплая полоса «заката»
      float nightF = night;
      if (fxA.z > 0. && night > 0. && night < 1.) {
        float sx = progress < .6 ? 1. - uv.x : uv.x;
        float bell = 4. * night * (1. - night);
        nightF = clamp(night + (sx - .5) * .42 * bell, 0., 1.);
        float edge = exp(-pow((nightF - .5) / .16, 2.)) * bell * smoothstep(.45, 1., uv.y);
        sky += vec3(.42, .2, .07) * edge * .55;
      }
      vec3 col = mix(mix(paper, coolC, cool), sky, nightF);
      col = mix(col,vec3(.004,.006,.014),hush);
      // теневые полосы перед полной фазой: еле заметная рябь (2–4 %), бежит по бумаге, а не мигает
      if (fxA.w > 0.) {
        float bandEnv = smoothstep(.255,.275,progress)*(1.-smoothstep(.318,.336,progress));
        if (bandEnv > 0.) {
          vec2 bd = vec2(.84,.54);
          float ph0 = dot(P, bd) / 21. - time * 2.4;
          float bands = sin(ph0 + 1.7*sin(dot(P, vec2(-.54,.84)) / 140. + time * .4)) * (.6 + .4 * sin(ph0 * .37 + 2.));
          col *= 1. + .032 * bands * bandEnv;
        }
      }
      vec2 local = (P-moon)/rs;
      float radius = length(local);
      float wave = smoothstep(.789,.912,progress);
      float gap = radius - wave*4.8;
      float pulse = exp(-gap*gap*35.)*smoothstep(.0,.06,wave)*(1.-smoothstep(.66,1.,wave));
      vec2 warped = P + local*rs*(.25*stars/(.24+radius*radius) + pulse*.073);


      // звёзды: в каждой клетке 14 × 14 px не больше одной, ярких мало (яркость ~ hash^6), у горизонта реже.
      // Рисуются до короны и Луны — диск Луны и свет короны их закрывают сами.
      if (stars > .001) {
        vec2 cell = floor(warped / 14.), f = fract(warped / 14.);
        if (hash(cell) > .9) {
          vec2 sp = vec2(hash(cell + 7.1), hash(cell + 3.3)) * .76 + .12;
          float d = length(f - sp) * 14.;
          float mag = hash(cell + 1.7);
          float b = pow(mag, 6.) * 1.7 + .12;
          float s = exp(-d * d / (.3 + b * .6)) * b;
          vec3 tint = mix(vec3(.74, .84, 1.), vec3(1., .9, .76), hash(cell + 9.4));
          // звёзды проступают по яркости: сначала самые яркие, потом слабые (как в настоящие сумерки)
          float vis = fxB.x > 0. ? smoothstep(.86 - .86 * mag, 1. - .86 * mag, stars) : stars;
          col += tint * s * vis * (1. - .75 * smoothstep(.55, 1., uv.y));
        }
      }

      vec2 q = (P - sun) / rs + local*pulse*.073; float r = length(q);
      vec2 mq = (P - moon) / rs; float rm = length(mq);
      float aa = .65 / rs;
      float ph = atan(mq.y, mq.x), dph = adiff(ph, rugAng);
      float R = km - rug * exp(-dph * dph * 4.) * valley(ph);
      float inMoon = smoothstep(R + aa, R - aa, rm);

      if (planet.z > .001) {
        float dp = length(P - planet.xy);
        col = addLight(col, vec3(1., .97, .9) * planet.z * (exp(-dp * dp / 1.3) * 2.2 + exp(-dp / 4.5) * .12));
      }

      vec3 L = vec3(0.);
      float rose = 0.;
      if (corona > .001) {
        vec2 t = vec2(q.x, -q.y) / (2. * EXT) + .5;
        if (t.x > 0. && t.y > 0. && t.x < 1. && t.y < 1.) { vec4 e = texture(field, t); // Fine rays stay anchored; the extended corona cools towards its tips.
          vec2 drift = vec2(q.y,q.x)*(.004*sin(time*.53+r*1.9)+.003*cos(time*.33-r));
          vec3 wisps;
          if (fxA.x > 0.) {
            // течение короны: волокна медленно уходят наружу — тот же рисунок, сдвинутый по log r.
            // Две фазы со сдвигом в полцикла и плавной сменой весов — без скачка в начале цикла.
            float cyc = time * .045;
            float f1 = fract(cyc), f2 = fract(cyc + .5);
            vec2 t1 = (vec2(q.x,-q.y) * exp(-.16 * f1) + drift * 2. * EXT) / (2. * EXT) + .5;
            vec2 t2 = (vec2(q.x,-q.y) * exp(-.16 * f2) + drift * 2. * EXT) / (2. * EXT) + .5;
            float w1 = 1. - abs(2. * f1 - 1.);
            wisps = texture(field,t1).rgb * w1 + texture(field,t2).rgb * (1. - w1);
          } else wisps = texture(field,t+drift).rgb;
          vec3 plume = (e.rgb*e.rgb*4.6 + wisps*wisps*1.4) * (.99+.07*sin(time*1.24-r*1.7));
          float outer = smoothstep(1.05,3.8,r);
          vec3 tint = mix(vec3(1.21,.93,.72),vec3(.36,.64,1.3),smoothstep(1.08,2.25,r));
          L += plume * tint * (1.18 + .44*outer) * corona;
          rose = e.a * corona; }
      }
      if (light > .001) {
        float inSun = smoothstep(1. + aa, 1. - aa, r);
        float mu = sqrt(max(0., 1. - r * r));
        vec3 ph = mix(vec3(1., .5, .24), vec3(1., .96, .88), pow(mu, .4)) * (.4 + .6 * pow(mu, .55));
        L += ph * inSun * light * 10.;
      }
      col = addLight(col, L * (1. - inMoon));
      col = mix(col, vec3(1., .36, .5), rose * .92 * (1. - inMoon));
      col = addLight(col, vec3(1., .3, .45) * rose * .5 * (1. - inMoon));
      col *= 1. - inMoon;

      // свет поверх края Луны: ореол серпа, чётки, бриллиант
      vec3 F = vec3(0.);
      if (corona > .001) {
        float limb = abs(rm-km);
        float side = dot(mq,vec2(.86,-.51))/max(.001,rm);
        vec3 rim = mix(vec3(.32,.65,1.),vec3(1.,.62,.29),.5+.5*side);
        if (limb < .42 && rm > km) {
          float h = rm-km;
          float lat = ph*12. + .26*sin(time*.62+ph*5.);
          float arch = .035+.19*abs(sin(lat))*(.7+.3*sin(7.*ph-time*.6));
          float strand = abs(h-arch);
          float strands = exp(-strand*145.) + .42*exp(-abs(h-arch*.8)*180.);
          float knots = pow(.5+.5*cos(ph*5.+time*.27),4.);
          F += vec3(1.,.33,.092)*strands*knots*corona*(fxA.y > 0. ? .9 : 1.55);
          if (fxA.y > 0.) {
            // протуберанцы-петли: три-четыре неровные дуги над краем, медленно извиваются; розово-красные
            for (int k = 0; k < 4; k++) {
              float fk = float(k);
              float A = -.55 + fk * 1.62 + .05 * sin(time * .11 + fk);
              float Wd = .11 + .035 * fk - .05 * step(2.5, fk);
              float Hh = .1 + .045 * mod(fk * 1.7, 3.);
              float d = adiff(ph, A) / Wd;
              if (abs(d) < 1.) {
                float arc = Hh * sqrt(1. - d * d) * (1. + .16 * sin(time * (.5 + .13 * fk) + d * 4.1 + fk * 2.)) + .012 * sin(d * 17. - time * .9 + fk);
                float thread = exp(-abs(h - arc) * 210.) + .55 * exp(-abs(h - arc * .82 - .004 * sin(time * .7 + d * 9.)) * 260.);
                float foot = exp(-h * 22.) * exp(-pow(abs(d) - .92, 2.) * 60.) * .8;
                float tw = .75 + .25 * sin(time * 1.3 + fk * 4. + d * 6.);
                F += vec3(1.,.22,.34) * (thread * tw + foot) * corona * 1.35;
                F += vec3(1.,.72,.6) * exp(-abs(h - arc) * 520.) * corona * .55;
              }
            }
          }
        }
        F += corona * rim * (exp(-limb*105.)*2.7 + exp(-limb*13.)*.34);
      }
      if (glare > .001) {
        float sd = max(max(r - 1., km - rm), 0.);
        F += vec3(1., .93, .82) * glare * (exp(-sd / .035) * .8 + exp(-sd / .4) * .3 * (1. - inMoon));
      }
      for (int i = 0; i < 8; i++) {
        vec4 b = beads[i];
        if (b.z <= 0.) continue;
        float d = length(P - b.xy) / rs;
        F += vec3(1., .92, .88) * b.z * (exp(-d * d / .00005) * 5. + exp(-d / .016) * .9 + exp(-d / .07) * .2);
      }
      if (flash > .001) {
        vec2 v = (P - fpos) / rs; float d = length(v); float a = atan(v.y, v.x);
        float veil = 1. - .75 * inMoon;                    // широкий ореол почти не ложится на диск Луны
        float core = exp(-d * d / .0008) * 18. + exp(-d / .05) * 4. + exp(-d / .14) * 1.6 * veil + (exp(-d / .5) * .7 + exp(-d / 1.6) * .2) * veil;
        vec3 sp = vec3(0.);
        for (int k = 0; k < 4; k++) {
          float ang = .38 + float(k) * .785398;
          vec2 dir = vec2(cos(ang), sin(ang));
          float along = abs(dot(v, dir)), perp = abs(dot(v, vec2(-dir.y, dir.x)));
          float w = .0025 + along * .008;
          float len = (k == 0 || k == 2 ? 1. : .45) * (.12 + .8 * flash);
          sp += exp(-perp * perp / (w * w)) * exp(-along / (len * vec3(1., .88, .76)));
        }
        // радужная кайма вокруг вспышки — как перелив фольги на карточках в разделе «Студия»
        float ring = exp(-pow((d - .42) / .03, 2.)) * (.6 + .4 * cos(a * 2. - .8));
        vec3 irid = spectrum(d * 2.2 + a * .16 + time * .02) * ring * .16;
        float beam = exp(-abs(v.y+(.036+gaze.y*.11)*v.x)*64.) * exp(-abs(v.x)*.83);
        float bloom = exp(-d*2.7) * veil;
        F += flash * (vec3(1.,.95,.84)*core + sp*1.65 + irid
          + vec3(.38,.66,1.)*beam*1.35 + vec3(1.,.52,.23)*bloom*1.28);
        if (fxB.y > 0.) {
          // блики объектива: отражения вспышки по линии через центр кадра, у каждого — цветная кайма
          // (хроматическая аберрация: красный и синий край расходятся)
          vec2 C0 = res * .5;
          for (int k = 0; k < 4; k++) {
            float kk = k == 0 ? -.42 : k == 1 ? .38 : k == 2 ? .82 : 1.25;
            float rad = (k == 3 ? .5 : k == 1 ? .16 : .26) * rs;
            vec2 gp = C0 + (C0 - fpos) * kk;
            float gd = length(P - gp) / rad;
            float disc = smoothstep(1., .82, gd) * .055;
            vec3 fringe = vec3(exp(-pow((gd - 1.04) / .05, 2.)), exp(-pow((gd - 1.) / .05, 2.)) * .7, exp(-pow((gd - .95) / .05, 2.)));
            vec3 gt = k == 0 ? vec3(.55,.8,1.) : k == 1 ? vec3(1.,.8,.5) : k == 2 ? vec3(.7,1.,.75) : vec3(.85,.6,1.);
            F += flash * (gt * disc + fringe * .1) * (1. - .7 * inMoon);
          }
        }
      }
      float ignition = smoothstep(.78,.799,progress)*(1.-smoothstep(.8,.838,progress));
      if (ignition>0.) {
        F += vec3(.54,.78,1.)*ignition*exp(-abs(local.x)*.59)*
          (exp(-abs(local.y)*230.)*5. + exp(-abs(local.y)*24.));
      }
      F += vec3(.52,.77,1.)*pulse*(.14+.52*exp(-abs(gap)*26.));
      if (fxB.z > 0.) {
        // 03:00 — взрыв: у ударной волны радужная кромка (красный снаружи, синий внутри)...
        float env = smoothstep(.0,.06,wave)*(1.-smoothstep(.66,1.,wave));
        F += vec3(exp(-pow(gap - .07, 2.) * 160.), exp(-pow(gap, 2.) * 160.) * .35, exp(-pow(gap + .07, 2.) * 160.)) * env * .7;
        // ...и за ней туманность: бело-голубая → золотая → фиолетовая, тает к рассвету.
        float nb = smoothstep(.786,.835,progress)*(1.-smoothstep(.885,.938,progress));
        if (nb > 0.) {
          float u = clamp((progress - .79) / .15, 0., 1.);
          float ang = atan(local.y, local.x);
          float front = .5 + u * 3.6;
          float n = pfbm(vec2((ang + PI) / (2. * PI) * 14., radius * 1.1 - time * .05 - u * 1.6), 14.);
          float n2 = pn(vec2((ang + PI) / (2. * PI) * 40., radius * 3. - time * .08), 40.);
          float shell = exp(-pow((radius - front * (.62 + .5 * n)) / (.3 + front * .32), 2.));
          float veil = exp(-radius * radius / (.5 + front * front * .35));
          vec3 cA = vec3(.66,.83,1.), cB = vec3(1.,.72,.36), cC = vec3(.6,.34,1.);
          vec3 nc = mix(mix(cA, cB, smoothstep(.05, .45, u)), cC, smoothstep(.42, .85, u));
          nc = mix(nc, cC * vec3(1.1,.9,1.2), .4 * smoothstep(.45, .8, n2));
          F += nc * nb * (shell * (.25 + .85 * n * n) + veil * .16) * (1. - .6 * inMoon);
        }
      }
      col = addLight(col, F);
      float dawn=smoothstep(.915,.993,progress);
      col=mix(col,paper,dawn);
      col=addLight(col,vec3(1.,.72,.38)*sin(dawn*PI)*exp(-radius*.7)*1.8);
      col += (hash(P + fract(time * 7.)) - .5) / 255.;
      o = vec4(col, 1.);
    }`;

  // Instanced camera-facing trails. Depth and launch time are deterministic
  // so reverse scrolling retraces the flight without storing particle states.
  const DUST_VS = `#version 300 es
    precision highp float;
    uniform vec2 res, origin, gaze;
    uniform float rs, p, time, zoom;
    uniform vec2 sun;
    out vec2 uv;
    out vec3 tint;
    float hash(float n){
      uint x=uint(n)*747796405u+2891336453u;
      uint w=((x>>((x>>28u)+4u))^x)*277803737u;
      return float((w>>22u)^w)/4294967296.;
    }
    void main(){
      float i=float(gl_InstanceID)+1.;
      float a=hash(i), b=hash(i+413.), c=hash(i+89.);
      float phi=a*6.283185;
      float u=smoothstep(.785,.957,p);
      float radial, len, width, opacity;
      if (p<.78) {
        float age=fract(b+time*.035+p*.79);
        radial=.94+age*age*3.1;
        phi+=time*.07+age*.62;
        len=width=.35+1.6*c*c;
        opacity=smoothstep(.19,.42,p)*(1.-smoothstep(.65,.736,p))
          *smoothstep(.0,.17,age)*(1.-smoothstep(.57,1.,age))*(.08+.52*c*c);
      } else {
        float age=max(0.,u-.24*b+.012*sin(time*1.6+i));
        float z=1.28-.91*b-age*.92;
        float speed=age/max(.06,z);
        radial=(.18+1.65*c)*speed;
        width=.42+min(2.,speed*.42);
        len=width+rs*min(.61,.049*speed*speed)*smoothstep(.812,.91,p);
        opacity=smoothstep(.0,.12,age)*smoothstep(.0,.24,z)*(1.-smoothstep(.90,.965,p))*(.14+.66*c);
      }
      vec2 dir=vec2(cos(phi),sin(phi));
      uv=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.;
      vec2 center=origin+dir*radial*rs+gaze*rs*.13*b;
      vec2 point=center+dir*uv.x*len+vec2(-dir.y,dir.x)*uv.y*width;
      vec2 screen=point/res;
      vec2 shown=(sun+(point-sun)*zoom)/res;
      opacity*=res.x>res.y?smoothstep(.33,.56,shown.x):
        smoothstep(.13,.28,shown.y)*(1.-smoothstep(.46,.67,shown.y));
      tint=mix(vec3(.41,.72,1.),vec3(1.,.85,.61),b)*opacity;
      gl_Position=vec4((screen*2.-1.)*vec2(1.,-1.),0.,1.);
    }`;
  const DUST_FS = `#version 300 es
    precision highp float;
    in vec2 uv;
    in vec3 tint;
    out vec4 o;
    void main(){
      float f=max(0.,1.-dot(uv,uv));
      o=vec4(tint*f*f,0.);
    }`;

  function compile(gl, vs, fs) {
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { console.warn('Rebis eclipse', gl.getShaderInfoLog(sh)); return null; }
      gl.attachShader(prog, sh); gl.deleteShader(sh);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('Rebis eclipse', gl.getProgramInfoLog(prog)); return null; }
    return prog;
  }

  // Пыль рисуется в буфер половинного разрешения; слишком тонкие штрихи расширяем до пикселя буфера,
  // а яркость делим на то же число — света столько же, но без мерцания на полупиксельных полосках.
  const DUST_VS_FIT = DUST_VS
    .replace('uniform float rs, p, time, zoom;', 'uniform float rs, p, time, zoom, minW;')
    .replace('vec2 dir=vec2(cos(phi),sin(phi));', 'float thin=max(width,minW), lenFit=max(len,thin); opacity*=width/thin*len/lenFit; len=lenFit; width=thin;\n      vec2 dir=vec2(cos(phi),sin(phi));');
  // 03:00: плитки наших сайтов (атлас img/atlas.webp, 16 × 16) вылетают из точки взрыва навстречу камере
  const TILE_VS = `#version 300 es
    precision highp float;
    uniform vec2 res, origin;
    uniform float rs, p, time;
    out vec2 uv, tuv;
    out float alpha;
    float hash(float n){
      uint x=uint(n)*747796405u+2891336453u;
      uint w=((x>>((x>>28u)+4u))^x)*277803737u;
      return float((w>>22u)^w)/4294967296.;
    }
    void main(){
      float i=float(gl_InstanceID)+1.;
      float a=hash(i*3.),b=hash(i+57.),c=hash(i+911.),d=hash(i+33.);
      float u=clamp((p-.784-b*.035)/(.15+.04*c),0.,1.);
      float phi=a*6.283185+.4*sin(i);
      vec2 dir=vec2(cos(phi),sin(phi));
      float z=1.-u*(.8+.17*c);
      float persp=1./max(.12,z);
      float dist=(.25+1.5*c*c)*u*persp*.55;
      vec2 center=origin+dir*dist*rs;
      float size=(5.+10.*d)*persp*.42;
      float rot=(b-.5)*5.*u+(c-.5)*1.2;
      vec2 corner=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.;
      vec2 cr=vec2(corner.x*cos(rot)-corner.y*sin(rot),corner.x*sin(rot)+corner.y*cos(rot));
      vec2 pt=center+cr*size;
      uv=corner;
      float k=floor(hash(i+5.)*196.)+40.;
      tuv=(vec2(mod(k,16.),floor(k/16.))+(corner*.5+.5)*.98+.01)/16.;
      alpha=smoothstep(0.,.06,u)*(1.-smoothstep(.42,.85,u))*(1.-smoothstep(.9,.95,p))*.92;
      gl_Position=vec4((pt/res*2.-1.)*vec2(1.,-1.),0.,1.);
    }`;
  const TILE_FS = `#version 300 es
    precision highp float;
    uniform sampler2D atlas;
    in vec2 uv, tuv;
    in float alpha;
    out vec4 o;
    void main(){
      vec2 e=abs(uv);
      float edge=smoothstep(1.,.93,max(e.x,e.y));
      vec3 c=texture(atlas,tuv).rgb;
      // кромка плитки ловит свет взрыва
      c+=vec3(.5,.7,1.)*smoothstep(.8,1.,max(e.x,e.y))*.35;
      o=vec4(c,1.)*alpha*edge;
    }`;
  const TILES = 120;

  const COPY_FS = `#version 300 es
    precision highp float;
    uniform sampler2D src;
    uniform vec2 size;
    out vec4 o;
    void main(){ o = texture(src, gl_FragCoord.xy / size); }`;

  function createGL(canvas) {
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true, depth: false, stencil: false });
    if (!gl) return null;
    const loc = (p, names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)]));
    let pField, pMain, dust, pCopy, pTile, UD, UF, UM, UC, UT, vao, tex, fbo, atlasTex = null;
    const atlasImg = FX.tilesInBlast ? new Image() : null;
    if (atlasImg) { atlasImg.onload = () => { if (!lost) uploadAtlas(); }; atlasImg.src = 'img/atlas.webp'; }
    function uploadAtlas() {
      if (!atlasImg || !atlasImg.complete || !atlasImg.naturalWidth || !pTile) return;
      atlasTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasImg);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    let W = 0, H = 0, dpr = 1, rs = 0, size = 0, lost = false, scale = 1, lowQ = false;
    // кадр в уменьшенном буфере (scene) и пыль в половинном (haze): текстуры и их размеры
    const scene = { tex: null, fbo: null, w: 0, h: 0 }, haze = { tex: null, fbo: null, w: 0, h: 0 };
    function init() {
      pField = compile(gl, VS, FIELD_FS); pMain = compile(gl, VS, MAIN_FS);
      if (!pField || !pMain) return false;
      dust = compile(gl, DUST_VS_FIT, DUST_FS);
      pCopy = compile(gl, VS, COPY_FS);
      UD = dust && loc(dust,['sun','zoom','res','origin','rs','p','time','gaze','minW']);
      UF = loc(pField, ['T', 'EXT', 'axis']);
      UM = loc(pMain, ['fxA','fxB','progress','hush','gaze','field', 'res', 'sun', 'moon', 'fpos', 'planet', 'paper', 'nTop', 'nBot', 'dpr', 'time', 'rs', 'km', 'EXT', 'night', 'light', 'corona', 'glare', 'flash', 'rug', 'rugAng', 'beads', 'coolC', 'cool', 'stars']);
      UC = pCopy && loc(pCopy, ['src', 'size']);
      pTile = FX.tilesInBlast ? compile(gl, TILE_VS, TILE_FS) : null;
      UT = pTile && loc(pTile, ['res', 'origin', 'rs', 'p', 'time', 'atlas']);
      atlasTex = null;
      uploadAtlas();
      vao = gl.createVertexArray();
      tex = gl.createTexture(); fbo = gl.createFramebuffer();
      scene.tex = haze.tex = null; scene.w = haze.w = 0;
      size = 0;
      return true;
    }
    if (!init()) return null;
    const gaze = [0,0], target = [0,0];
    canvas.parentElement.addEventListener('pointermove', e=>{
      target[0]=e.clientX/innerWidth-.5;
      target[1]=e.clientY/innerHeight-.5;
    },{passive:true});
    canvas.parentElement.addEventListener('pointerleave',()=>target.fill(0));
    // потеря контекста (сон ноутбука, сброс драйвера): ждём восстановления и собираем всё заново
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { if (init()) { lost = false; if (W) buildField(); } });

    function target2D(t, w, h) {
      if (t.tex && t.w === w && t.h === h) return;
      if (t.tex) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
      t.tex = gl.createTexture(); t.fbo = gl.createFramebuffer(); t.w = w; t.h = h;
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    }

    function buildField() {
      const s = Math.max(256, Math.min(2048, Math.ceil(2 * EXT * rs * dpr * 0.85)));
      size = s;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, s, s, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.viewport(0, 0, s, s);
      gl.useProgram(pField);
      gl.uniform1f(UF.T, s); gl.uniform1f(UF.EXT, EXT); gl.uniform1f(UF.axis, -0.34);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // прямоугольник, который реально виден под CSS-зумом вокруг Солнца (в пикселях буфера размера bw×bh)
    function visibleRect(st, bw, bh, k) {
      if (!(st.zoom > 1)) return null;
      const z = 1 - 1/st.zoom, d = dpr * k;
      return [Math.floor(st.sun[0]*z*d)-2, Math.floor((H-st.sun[1])*z*d)-2, Math.ceil(bw/st.zoom)+5, Math.ceil(bh/st.zoom)+5];
    }

    return {
      kind: 'gl',
      // доля разрешения для основного прохода: 1 — как есть; меньше — во время движения и на слабых машинах
      setScale(k, low) { scale = Math.max(.5, Math.min(1, k)); lowQ = !!low; },
      resize(w, h, r) {
        dpr = Math.min(window.devicePixelRatio || 1, DPR_MAX);
        const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
        if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
        const rebuild = Math.abs(r - rs) > 0.5 || !size;
        W = w; H = h; rs = r;
        if (rebuild && !lost) buildField();
      },
      draw(st) {
        if (lost || !W) return;
        if (gl.isContextLost()) { lost = true; return; }
        const cw = canvas.width, ch = canvas.height;
        const k = scale < .99 && pCopy ? scale : 1;
        const bw = Math.max(1, Math.round(cw * k)), bh = Math.max(1, Math.round(ch * k));
        const clip = visibleRect(st, bw, bh, k);
        if (k < 1) { target2D(scene, bw, bh); gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo); }
        gl.viewport(0, 0, bw, bh);
        // Invert the CSS zoom around the sun. Keep two extra pixels for filtering.
        if (clip) { gl.enable(gl.SCISSOR_TEST); gl.scissor(clip[0], clip[1], clip[2], clip[3]); }
        gl.useProgram(pMain);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
        gaze[0]+=(target[0]-gaze[0])*.08;
        gaze[1]+=(target[1]-gaze[1])*.08;
        gl.uniform2fv(UM.gaze,gaze);
        gl.uniform4f(UM.fxA, FX.coronaFlow ? 1 : 0, FX.prominences ? 1 : 0, FX.shadowFront ? 1 : 0, FX.shadowBands ? 1 : 0);
        gl.uniform4f(UM.fxB, FX.starsByMagnitude ? 1 : 0, FX.lensGhosts ? 1 : 0, FX.blast ? 1 : 0, 0);
        gl.uniform1f(UM.progress,st.p);
        gl.uniform1f(UM.hush,st.hush);
        gl.uniform1i(UM.field, 0);
        gl.uniform2f(UM.res, W, H); gl.uniform1f(UM.dpr, dpr * bw / cw);
        gl.uniform2f(UM.sun, st.sun[0], st.sun[1]); gl.uniform2f(UM.moon, st.moon[0], st.moon[1]);
        gl.uniform2f(UM.fpos, st.fpos[0], st.fpos[1]);
        gl.uniform3f(UM.planet, st.planet[0], st.planet[1], st.planet[2]);
        gl.uniform3f(UM.paper, PAPER[0] / 255, PAPER[1] / 255, PAPER[2] / 255);
        gl.uniform3f(UM.nTop, N_TOP[0] / 255, N_TOP[1] / 255, N_TOP[2] / 255);
        gl.uniform3f(UM.nBot, N_BOT[0] / 255, N_BOT[1] / 255, N_BOT[2] / 255);
        gl.uniform1f(UM.time, st.time); gl.uniform1f(UM.rs, rs); gl.uniform1f(UM.km, st.km); gl.uniform1f(UM.EXT, EXT);
        gl.uniform1f(UM.night, st.night); gl.uniform1f(UM.light, st.light); gl.uniform1f(UM.corona, st.corona);
        gl.uniform1f(UM.glare, st.glare); gl.uniform1f(UM.flash, st.flash); gl.uniform1f(UM.rug, st.rug); gl.uniform1f(UM.rugAng, st.rugAng);
        gl.uniform4fv(UM.beads, st.beads);
        gl.uniform3f(UM.coolC, COOL[0] / 255, COOL[1] / 255, COOL[2] / 255);
        gl.uniform1f(UM.cool, st.cool || 0); gl.uniform1f(UM.stars, st.stars || 0);
        gl.bindVertexArray(vao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (clip) gl.disable(gl.SCISSOR_TEST);
        // уменьшенный кадр растягиваем на холст с линейной фильтрацией
        if (k < 1) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scene.fbo);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
          const full = visibleRect(st, cw, ch, 1);
          if (full) { gl.enable(gl.SCISSOR_TEST); gl.scissor(full[0], full[1], full[2], full[3]); }
          gl.blitFramebuffer(0, 0, bw, bh, 0, 0, cw, ch, gl.COLOR_BUFFER_BIT, gl.LINEAR);
          if (full) gl.disable(gl.SCISSOR_TEST);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        }
        if (dust && ((st.p>.19 && st.p<.736) || (st.p>.785 && st.p<.965))) {
          const n = st.p<.78 ? 680 : 4608;
          // пыль дешёвая, а тонкие штрихи «запуска» в половинном разрешении мылятся — поэтому половинный
          // буфер только на слабых машинах (автокачество ниже 1), затем складываем с кадром
          const half = pCopy && lowQ;
          const hw = half ? Math.max(1, cw >> 1) : cw, hh = half ? Math.max(1, ch >> 1) : ch;
          if (half) {
            target2D(haze, hw, hh);
            gl.bindFramebuffer(gl.FRAMEBUFFER, haze.fbo);
            gl.viewport(0, 0, hw, hh);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
          }
          gl.useProgram(dust);
          gl.uniform2f(UD.res,W,H);
          gl.uniform2fv(UD.sun,st.sun);
          gl.uniform1f(UD.zoom,st.zoom);
          gl.uniform2fv(UD.origin,st.moon);
          gl.uniform2fv(UD.gaze,gaze);
          gl.uniform1f(UD.rs,rs);
          gl.uniform1f(UD.p,st.p);
          gl.uniform1f(UD.time,st.time);
          gl.uniform1f(UD.minW, half ? .5 * W / hw : 0);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE,gl.ONE);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,n);
          if (half) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, cw, ch);
            const full = visibleRect(st, cw, ch, 1);
            if (full) { gl.enable(gl.SCISSOR_TEST); gl.scissor(full[0], full[1], full[2], full[3]); }
            gl.useProgram(pCopy);
            gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, haze.tex);
            gl.uniform1i(UC.src, 0); gl.uniform2f(UC.size, cw, ch);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            if (full) gl.disable(gl.SCISSOR_TEST);
          }
          gl.disable(gl.BLEND);
        }
        if (pTile && atlasTex && st.p > .784 && st.p < .95) {
          gl.viewport(0, 0, cw, ch);
          const full = visibleRect(st, cw, ch, 1);
          if (full) { gl.enable(gl.SCISSOR_TEST); gl.scissor(full[0], full[1], full[2], full[3]); }
          gl.useProgram(pTile);
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atlasTex);
          gl.uniform1i(UT.atlas, 0);
          gl.uniform2f(UT.res, W, H); gl.uniform2fv(UT.origin, st.moon);
          gl.uniform1f(UT.rs, rs); gl.uniform1f(UT.p, st.p); gl.uniform1f(UT.time, st.time);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.bindVertexArray(vao);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, TILES);
          gl.disable(gl.BLEND);
          if (full) gl.disable(gl.SCISSOR_TEST);
        }
      }
    };
  }

  // ---------- без WebGL: тот же сюжет на canvas 2D ----------
  function createFlat(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    let W = 0, H = 0, dpr = 1, rs = 0, field = null;
    const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
    const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

    function buildField() {
      const R = rs * dpr, s = Math.ceil(2 * EXT * R);
      const c = document.createElement('canvas'); c.width = c.height = s;
      const g = c.getContext('2d');
      g.translate(s / 2, s / 2);
      const glow = g.createRadialGradient(0, 0, R, 0, 0, R * EXT);
      glow.addColorStop(0, 'rgba(255,248,236,1)');
      glow.addColorStop(0.05, 'rgba(240,243,250,.6)');
      glow.addColorStop(0.22, 'rgba(206,218,242,.16)');
      glow.addColorStop(1, 'rgba(206,218,242,0)');
      g.fillStyle = glow; g.beginPath(); g.arc(0, 0, R * EXT, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = 'lighter';
      let seed = 11;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 420; i++) {
        const a = rnd() * Math.PI * 2, eq = Math.abs(Math.cos(a + 0.34));
        const len = R * (1.25 + rnd() * 1.1 + eq * eq * eq * rnd() * 2.8);
        const ca = Math.cos(a), sa = Math.sin(a);
        const lg = g.createLinearGradient(ca * R, sa * R, ca * len, sa * len);
        lg.addColorStop(0, `rgba(236,241,252,${0.05 + rnd() * 0.12})`); lg.addColorStop(1, 'rgba(236,241,252,0)');
        g.strokeStyle = lg; g.lineWidth = R * (0.006 + rnd() * 0.03);
        g.beginPath(); g.moveTo(ca * R, sa * R); g.lineTo(ca * len, sa * len); g.stroke();
      }
      g.globalCompositeOperation = 'source-over';
      g.strokeStyle = 'rgba(255,90,130,.85)'; g.lineWidth = R * 0.012;
      g.beginPath(); g.arc(0, 0, R * 1.004, 0, Math.PI * 2); g.stroke();
      return c;
    }

    return {
      kind: 'flat',
      resize(w, h, r) {
        dpr = Math.min(window.devicePixelRatio || 1, DPR_MAX);
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
        const rebuild = Math.abs(r - rs) > 0.5 || !field;
        W = w; H = h; rs = r;
        if (rebuild) field = buildField();
      },
      draw(st) {
        if (!W) return;
        const [sx, sy] = st.sun, [mx, my] = st.moon;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const sky = ctx.createLinearGradient(0, 0, 0, H);
        const day = mix(PAPER, COOL, st.cool || 0);
        sky.addColorStop(0, rgb(mix(day, N_TOP, st.night)));
        sky.addColorStop(1, rgb(mix(day, N_BOT, st.night)));
        ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
        if (st.corona > 0.001) {
          ctx.globalAlpha = st.corona;
          const e = EXT * rs;
          ctx.drawImage(field, sx - e, sy - e, e * 2, e * 2);
          ctx.globalAlpha = 1;
        }
        if (st.light > 0.001) {
          const ph = ctx.createRadialGradient(sx, sy, 0, sx, sy, rs);
          ph.addColorStop(0, 'rgba(255,250,240,1)'); ph.addColorStop(0.8, 'rgba(255,236,206,1)'); ph.addColorStop(1, 'rgba(255,170,100,1)');
          ctx.globalAlpha = st.light; ctx.fillStyle = ph;
          ctx.beginPath(); ctx.arc(sx, sy, rs, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = '#000';
        ctx.beginPath(); ctx.arc(mx, my, rs * st.km, 0, Math.PI * 2); ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
        if (st.glare > 0.001) {
          const gx = sx + (sx - mx) * 0.7, gy = sy + (sy - my) * 0.7;
          const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, rs * 0.9);
          g.addColorStop(0, `rgba(255,240,215,${0.6 * st.glare})`); g.addColorStop(1, 'rgba(255,240,215,0)');
          ctx.fillStyle = g; ctx.fillRect(gx - rs, gy - rs, rs * 2, rs * 2);
        }
        if (st.flash > 0.001) {
          const [fx, fy] = st.fpos, f = st.flash, R = rs * (0.3 + 0.9 * f);
          const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, R);
          g.addColorStop(0, `rgba(255,255,255,${f})`); g.addColorStop(0.08, `rgba(255,248,236,${0.8 * f})`); g.addColorStop(1, 'rgba(255,248,236,0)');
          ctx.fillStyle = g; ctx.fillRect(fx - R, fy - R, R * 2, R * 2);
          ctx.strokeStyle = `rgba(255,250,240,${0.7 * f})`; ctx.lineWidth = 1;
          for (let k = 0; k < 4; k++) {
            const a = 0.38 + k * Math.PI / 4, l = R * (k % 2 ? 0.7 : 1.3);
            ctx.beginPath(); ctx.moveTo(fx - Math.cos(a) * l, fy - Math.sin(a) * l); ctx.lineTo(fx + Math.cos(a) * l, fy + Math.sin(a) * l); ctx.stroke();
          }
        }
        ctx.globalCompositeOperation = 'source-over';
        if (st.hush>0 || st.p>.915) {
          ctx.globalAlpha=st.hush || Math.min(1,(st.p-.915)/.078);
          ctx.fillStyle=st.hush ? '#03040a' : '#f4f4f2';
          ctx.fillRect(0,0,W,H);
          ctx.globalAlpha=1;
        }
      }
    };
  }

  window.REBIS_ECLIPSE = {
    valley,
    sky(night, y, cool = 0) {
      const c = y < 0.5 ? N_TOP : N_BOT;
      return PAPER.map((v, i) => { const d = v + (COOL[i] - v) * cool; return Math.round(d + (c[i] - d) * night); });
    },
    create(canvas) { return createGL(canvas) || createFlat(canvas); },
    createFlat
  };
})();
