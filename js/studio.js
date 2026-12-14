/*
  Rebis — студия: одно лицо на двоих.
  Сначала на экране одно лицо: левая половина — Сергей, правая — Богдан, совмещены по линии глаз,
  по шву проходит тонкая черта. При прокрутке оба портрета выезжают из линии шва, как из щели:
  сдвиг, масштаб и линия глаз идут по ОДНОЙ кривой, а край каждой половины всегда стоит на шве,
  поэтому лица расходятся ровно и симметрично. Под портретами проявляются имена.

  Поверх — WebGL (если есть):
  — шов светится, пока половины выходят из него;
  — проявка: цвет поднимается снизу вверх за серебристой полосой, как свет по голографической карточке;
  — фольга: дальше эта полоса бесконечно катится снизу вверх — голубой перелив, белый блик,
    блёстки, свечение по контуру. Сильнее всего на тёмной одежде и волосах, лица почти не трогает.
    Курсор наклоняет «карточку»: перелив смещается по спектру и вспыхивает рядом с ним.
  — AM03.: ореол на бумаге — спектральные нити каустики, как свет сквозь призму; по краю силуэта —
    тонкий радужный кант; на тёмной одежде — мелкая голографическая мозаика; из шва, пока портреты
    расходятся, выходит лист света с пылью. Каждый эффект — флаг в js/config.js (PENUMBRA.studioGlow);
    флаги вшиваются в шейдер при сборке (#define), выключенный эффект ничего не стоит.
  Без WebGL и при reduced motion работает версия на DOM.
*/
(() => {
  'use strict';
  const root = document.documentElement;
  const RM = root.classList.contains('rm');
  const sec = document.getElementById('studio');
  const pin = sec && sec.querySelector('.st-pin');
  const stage = document.getElementById('st-stage');
  if (!sec || !pin || !stage) return;
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const duo = stage.querySelector('.st-duo');

  // середина между зрачками (доли кадра) и расстояние между зрачками (доля ширины)
  const EYE = { S: { x: 0.502, y: 0.330, d: 0.172 }, B: { x: 0.511, y: 0.366, d: 0.170 } };
  const hs = $('st-hs'), hb = $('st-hb'), seam = $('st-seam');
  const tagS = $('st-tag-s'), tagB = $('st-tag-b'), mid = $('st-mid');
  const whoS = $('st-who-s'), whoB = $('st-who-b');
  const nmS = whoS.querySelector('.st-nm'), nmB = whoB.querySelector('.st-nm');

  // геометрия кадра для WebGL: обновляется в set()
  const G = { S: {}, B: {}, s: 1, clipS: 0, clipB: 0, bottom: 0, gray: 1, dev: 0, tx: 0, ty: 0, g: 0, split: 0 };

  // Публичное состояние для js/studio-tools.js: геометрия портретов на экране и «свет» от логотипов.
  // lights — до 12 источников: [x, y, радиус, сила] (css px сцены) + цвет [r, g, b] в colors.
  const API = window.REBIS_STUDIO = {
    stage, duo: stage.querySelector('.st-duo'), G, EYE: null, named: false, mob: false, W: 0, H: 0,
    lights: new Float32Array(48), colors: new Float32Array(36),
    layoutListeners: [], setListeners: [], gl: false,
    // точка глаз на экране и масштаб кадра для каждой половины (S — Сергей, B — Богдан)
    eye(side) {
      const g = side === 'S' ? G.S : G.B, sign = side === 'S' ? -1 : 1;
      return [g.left + g.ox + sign * G.tx, g.top + g.oy + G.ty];
    },
    // видимый прямоугольник кадра на экране (с учётом среза у шва и общего низа)
    frame(side) {
      const g = side === 'S' ? G.S : G.B, [ex, ey] = API.eye(side), s = G.s;
      const x0 = ex - g.ox * s + (side === 'B' ? g.w * G.clipB * s : 0);
      const x1 = ex + (g.w - g.ox) * s - (side === 'S' ? g.w * G.clipS * s : 0);
      return { x0, x1, y0: ey - g.oy * s, y1: Math.min(G.bottom, ey + (g.h - g.oy) * s), ex, ey, s, w: g.w * s, h: g.h * s, fx: ex - g.ox * s, fy: ey - g.oy * s };
    }
  };

  let W = 0, H = 0, mob = false, L = null;
  function layout() {
    W = stage.clientWidth; H = stage.clientHeight;
    mob = W < 821 || W / H < 0.95;
    // одно лицо: крупно; два портрета: целиком, рядом
    const hS0 = mob ? Math.min(H * 0.78, W * 1.55) : H * 1.22;
    const hS1 = mob ? Math.min(H * 0.5, W * 0.86) : Math.min(H * 0.86, W * 0.52);
    const k = EYE.S.d / EYE.B.d;                // Богдан чуть крупнее, чтобы зрачки совпали
    const ey0 = H * (mob ? 0.4 : 0.43), ey1 = H * (mob ? 0.34 : 0.37);
    // Сколько кадра лежит от глаз до внутреннего края (при масштабе 1). Берём меньшее из двух:
    // так внутренние края всегда зеркальны, даже когда один портрет уже открыт целиком.
    const rIn = 0.75 * hS0 * Math.min(1 - EYE.S.x, EYE.B.x * k);
    // зазор между портретами в конце; на всём пути он растёт пропорционально расхождению
    const g1 = mob ? W * 0.021 : hS1 * 0.05;
    // разнос подобран так, что край кадра приходит к шву ровно в конце пути — без рывка
    // (на телефоне портреты шире половины экрана, там их до конца режет шов)
    const dx = Math.min(mob ? W * 0.255 : Infinity, rIn * hS1 / hS0 + g1 / 2);
    L = { hS0, hS1, ey0, ey1, dx, g1, rIn, s1: hS1 / hS0, cx: W / 2 };
    const place = (el, e, h, g) => {
      const w = h * 0.75;
      const left = L.cx - e.x * w, top = ey0 - e.y * h, ox = e.x * w, oy = e.y * h;
      Object.assign(el.style, { width: w + 'px', height: h + 'px', left: left + 'px', top: top + 'px', transformOrigin: `${ox.toFixed(1)}px ${oy.toFixed(1)}px` });
      Object.assign(g, { left, top, w, h, ox, oy });
    };
    place(hs, EYE.S, hS0, G.S); place(hb, EYE.B, hS0 * k, G.B);
    seam.style.left = L.cx + 'px';
    // подписи к половинам: на уровне глаз
    // на телефоне — под срезом, по обе стороны шва (над головой они ложились на волосы Богдана)
    const off = mob ? 12 : Math.min(W * 0.34, hS0 * 0.3), ty = mob ? ey0 + hS0 * 0.59 + 28 : ey0;
    tagS.style.cssText = `left:${(L.cx - off).toFixed(1)}px;top:${ty.toFixed(1)}px`;
    tagB.style.cssText = `left:${(L.cx + off).toFixed(1)}px;top:${ty.toFixed(1)}px`;
    // имена: на компьютере — по сторонам, на уровне глаз; на телефоне — под портретами
    if (mob) {
      const ny = ey1 + hS1 * 0.59 + 16;
      whoS.style.cssText = `left:${(L.cx - dx).toFixed(1)}px;top:${ny.toFixed(1)}px`;
      whoB.style.cssText = `left:${(L.cx + dx).toFixed(1)}px;top:${ny.toFixed(1)}px`;
    } else {
      const head = hS1 * 0.75 * 0.25, gap = Math.max(28, W * 0.025);
      whoS.style.cssText = `right:${(W - (L.cx - dx - head - gap)).toFixed(1)}px;top:${ey1.toFixed(1)}px`;
      whoB.style.cssText = `left:${(L.cx + dx + head + gap).toFixed(1)}px;top:${ey1.toFixed(1)}px`;
    }
    root.classList.toggle('st-mob', mob);
    last = -1;
    if (glView) glView.resize();
    Object.assign(API, { W, H, mob, EYE });
    API.layoutListeners.forEach((f) => f());
  }

  let last = -1, named = false, glOn = false, glView = null;
  // одна кривая на всё расхождение: мягкий старт и мягкая остановка без «мёртвой зоны»,
  // скорость в середине ровная (у кубической кривой середина вдвое быстрее и дёргается)
  const ease = (t) => t * t * (3 - 2 * t);
  // расхождение → пауза (имена) → проявка цвета
  const SPLIT = [0.12, 0.56], DEV = [0.56, 0.68];
  function set(p) {
    if (Math.abs(p - last) < 1e-4) return;
    last = p;
    // шов прочерчивается сверху вниз, гаснет, когда половины начинают расходиться
    const sd = sm(0.0, 0.1, p);
    seam.style.transform = `scaleY(${sd.toFixed(3)})`;
    seam.style.opacity = (1 - sm(0.12, 0.2, p)).toFixed(3);

    const o = ease(clamp((p - SPLIT[0]) / (SPLIT[1] - SPLIT[0]), 0, 1));
    const s = lerp(1, L.s1, o);
    const eyeY = lerp(L.ey0, L.ey1, o);
    const y = eyeY - L.ey0;
    const dx = L.dx * o;
    const height = L.hS0 * s;
    // проявка (0 — ч/б, 1 — цвет): полоса света снизу вверх
    const dev = clamp((p - DEV[0]) / (DEV[1] - DEV[0]), 0, 1);
    const gray = 1 - dev;

    // общий срез снизу по более короткому портрету
    const bottom = eyeY + height * (mob ? .59 : .60);

    // Край каждой половины стоит на шве (cx ∓ g/2): лицо выходит из щели, а не режется на лету.
    // v — видимая часть от глаз к шву, одинаковая у обоих (не дальше края более узкого кадра).
    const v = Math.max(0, Math.min(dx - L.g1 * o / 2, L.rIn * s));
    const g = 2 * (dx - v);
    const clipS = Math.max(0, 1 - EYE.S.x - v / (s * G.S.w));
    const clipB = Math.max(0, EYE.B.x - v / (s * G.B.w));
    Object.assign(G, { s, clipS, clipB, bottom, gray, dev, tx: dx, ty: y, g, split: o });
    if (!glOn) {
      duo.style.clipPath = `inset(0 0 ${Math.max(0, H - bottom)}px)`;
      const filter = `grayscale(${gray}) contrast(${1 + .08 * gray})`;
      hs.style.transform = `translate3d(${-dx}px,${y}px,0) scale(${s})`;
      hb.style.transform = `translate3d(${dx}px,${y}px,0) scale(${s})`;
      hs.style.clipPath = `inset(0 ${100 * clipS}% 0 0)`;
      hb.style.clipPath = `inset(0 0 0 ${100 * clipB}%)`;
      hs.style.filter = filter;
      hb.style.filter = filter;
    }
    // подписи к половинам
    const tg = sm(0.03, 0.09, p) * (1 - sm(0.13, 0.2, p));
    tagS.style.opacity = tg.toFixed(3); tagB.style.opacity = tg.toFixed(3);
    tagS.style.setProperty('--k', sm(0.03, 0.1, p).toFixed(3)); tagB.style.setProperty('--k', sm(0.03, 0.1, p).toFixed(3));
    mid.style.opacity = (sm(0.04, 0.1, p) * (1 - sm(0.13, 0.2, p))).toFixed(3);
    // имена: когда портреты почти встали (на телефоне иначе срез на миг наезжает на имена)
    const on = o > 0.97;
    if (on !== named) {
      named = on;
      API.named = on;
      [whoS, whoB].forEach((w) => w.classList.toggle('on', on));
      [nmS, nmB].forEach((n) => { if (on && window.PENUMBRA_COVER) PENUMBRA_COVER.show(n); else n.classList.remove('is-in'); });
    }
    if (glView) glView.dirty = true;
    API.setListeners.forEach((f) => f(p));
  }

  layout();
  if (RM) { set(1); API.named = true; [whoS, whoB].forEach((w) => w.classList.add('on')); [nmS, nmB].forEach((n) => n.classList.add('is-in')); addEventListener('resize', () => { layout(); set(1); }); return; }

  // ---------- WebGL: разрыв, проявка, линза ----------
  glView = createGL();

  let pS = null, lastFrame = 0;
  function frame() {
    const r = pin.getBoundingClientRect();
    if (r.bottom < -50 || r.top > innerHeight + 50) return;
    const target = clamp(-r.top / Math.max(1, r.height - innerHeight), 0, 1);
    const now = performance.now(), dt = now - lastFrame;
    lastFrame = now;
    pS = pS === null || dt > 250 ? target : lerp(pS, target, 1-Math.pow(.86,dt*.06));
    if (Math.abs(pS - target) < 1e-4) pS = target;
    set(pS);
    if (glView) glView.frame();
  }
  addEventListener('resize', () => { layout(); set(pS ?? 0); });
  window.PENUMBRA_UI.watchSection(pin, frame, { gl: true });

  function createGL() {
    const canvas = document.createElement('canvas');
    canvas.className = 'st-gl';
    canvas.setAttribute('aria-hidden', 'true');
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true, depth: false, stencil: false });
    if (!gl) return null;

    // эффекты свечения из js/config.js → #define в шейдере
    const FX = Object.assign({ caustics: true, spectralRim: true, fineFoil: true, seamSheet: true },
      (window.PENUMBRA && window.PENUMBRA.studioGlow) || {});
    // только на компьютере: на телефоне студия остаётся какой была
    const DESK = matchMedia('(hover:hover) and (pointer:fine)').matches && innerWidth > 820;
    const DEFS = !DESK ? '' : [['caustics', 'CAUSTICS'], ['spectralRim', 'SPECTRAL_RIM'], ['fineFoil', 'FINE_FOIL'], ['seamSheet', 'SEAM_SHEET']]
      .filter(([k]) => FX[k]).map(([, d]) => `#define ${d}`).join('\n');

    // общий шум для обоих шейдеров
    const NOISE = `
      float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p){
        vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 3; i++){ v += a * noise(p); p = p * 2.07 + 3.1; a *= .5; } return v / .875; }`;
    // Интерференция отражений на воде: два семейства волн в общей текстуре.
    // Атлас: левая половина — Сергей, правая — Богдан; по высоте — от запаса ореола (−.15) до низа кадра.
    const FH = 320;
    const FFS = `#version 300 es
      precision highp float;
      out vec4 o;
      uniform vec4 sz;              // xy — размер кадра Сергея, zw — Богдана
      uniform float fw, time;
      ${NOISE}
      void main(){
        bool l = gl_FragCoord.x < fw;
        vec2 size = l ? sz.xy : sz.zw;
        vec2 uv = vec2((l ? gl_FragCoord.x : gl_FragCoord.x - fw) / fw, gl_FragCoord.y / ${FH}. * 1.15 - .15);
        vec2 qn = uv * size / size.y;
        float x = (l ? qn.x : -qn.x) * 13. + time * .48;
        float y = qn.y * 19. - time * .82;
        float a = sin(x + 1.4 * sin(y * .57)) + sin(y + sin(x * .74));
        float b = cos(y * 1.36 - x * .58 + sin(x + y * .32) + time * .63);
        float caustic = (1. - smoothstep(.01, .34, abs(a + .57 * b)));
        o = vec4(caustic, .5 + .18 * a + .12 * b, 0., 1.);
      }`;

    // Размытые слои портрета (ореол, контур, «нормаль» складок) от времени не зависят, а стоили
    // 6 выборок из mip-уровней на пиксель. Считаем их один раз при загрузке в маленькую текстуру
    // на каждый портрет: r — размытая яркость (из неё считаются складки), b — размытая альфа для ореола,
    // a — база контурного света. Mip-уровни, из которых они берутся, сами по 9–143 строки, так что
    // 512 строк повторяют их без потерь.
    const AH = 512;
    const AFS = `#version 300 es
      precision highp float;
      out vec4 o;
      uniform sampler2D src;
      uniform vec2 ares;
      uniform float th;
      float L(vec2 uv, float lv){ return dot(textureLod(src, uv, lv).rgb, vec3(.299, .587, .114)); }
      void main(){
        vec2 uv = gl_FragCoord.xy / ares;
        float rN = log2(.007 * th);
        float h1 = textureLod(src, uv, log2(.026 * th)).a, h2 = textureLod(src, uv, log2(.11 * th)).a, n0 = textureLod(src, uv, rN).a;
        o = vec4(L(uv, rN), h1 * .5 + h2 * .5, n0 * .55 + h1 * .55, 1.);
      }`;

    const VS = `#version 300 es
      void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
    // Голографическая карточка. Расстояния — в css px экрана, полоса меряется в долях высоты портретов.
    const FS = `#version 300 es
      precision highp float;
      ${DEFS}
      out vec4 o;
      uniform sampler2D tS, tB, tF, aS, aB;  // tF — атлас разводов (см. FFS), aS/aB — размытые слои (см. AFS)
      uniform float fw;
      uniform vec2 res; uniform float dpr, time;
      uniform vec4 gS, gB;          // xy — экранная точка глаз, zw — она же внутри кадра
      uniform vec2 sizeS, sizeB;
      uniform vec4 lod;             // xy — mip «1 тексель = 1 css px» для S/B, zw — высота текстур в текселях
      uniform float assembly;
      uniform float sc, clipS, clipB, bottom;
      uniform vec3 seam;            // x шва, зазор, ход расхождения 0..1
      uniform vec4 band;            // высота прохода, наклон, центр полосы проявки, проявка 0..1
      uniform vec4 run;             // центры двух бегущих полос (вторая — в полфазы) и их сила
      uniform vec4 light;           // курсор xy, мышь 0..1, сдвиг спектра (наклон карточки)
      uniform vec4 tl[12];           // логотипы инструментов рядом с портретом: xy, радиус, сила (js/studio-tools.js)
      uniform vec3 tc[12];           // их цвет

      ${NOISE}

      vec3 pearl(float phase){
        float k = .5 + .5 * cos(phase * 6.283185);
        return mix(vec3(.12,.42,.78), vec3(.76,.98,1.), k);
      }
      vec3 screen(vec3 a, vec3 b){ return 1. - (1. - a) * (1. - b); }
      // мягкий спектр (косинусная палитра): красный → жёлтый → зелёный → голубой → фиолетовый по кругу
      vec3 spectrum(float t){ return .5 + .5 * cos(6.283185 * (t + vec3(0., .67, .33))); }
      vec4 tex(bool l, vec2 uv, float lv){ if (l) return textureLod(tS, uv, lv); return textureLod(tB, uv, lv); }
      vec4 aux(bool l, vec2 uv){ if (l) return textureLod(aS, uv, 0.); return textureLod(aB, uv, 0.); }
      vec2 field(bool l, vec2 uv){
        float x = clamp(uv.x, .5 / fw, 1. - .5 / fw) * .5;
        return textureLod(tF, vec2(l ? x : x + .5, (uv.y + .15) / 1.15), 0.).rg;
      }
      float lumOf(vec3 c){ return dot(c, vec3(.299, .587, .114)); }

      void main(){
        vec2 P = vec2(gl_FragCoord.x, res.y * dpr - gl_FragCoord.y) / dpr;
        bool l = P.x < seam.x;
        vec4 g = l ? gS : gB;
        vec2 size = l ? sizeS : sizeB;
        float lc = l ? lod.x : lod.y, th = l ? lod.z : lod.w;
        float unit = sizeS.y * sc;                 // высота портрета на экране
        vec2 q = (P - g.xy) / sc + g.zw;           // точка внутри кадра: фактура привязана к «карточке»
        vec2 uv = q / size;

        // рамка: боковые срезы, внутренний срез у шва, общий низ; сверху — запас под ореол
        float lo = l ? 0. : clipB, hi = l ? 1. - clipS : 1.;
        float ex = min(uv.x - lo, hi - uv.x) * size.x * sc;
        float ey = bottom - P.y;
        float et = uv.y * size.y * sc + .1 * unit;
        if (ex < 0. || ey < 0. || et < 0.) {
          o = vec4(0.);
#ifdef SEAM_SHEET
          // лист света из шва: пока половины расходятся, из щели бьёт свет, в нём летит пыль.
          // Спектральная кайма по краям листа, ядро — холодный перламутр (на светлой бумаге белый не виден).
          float sa = smoothstep(0., .05, seam.z) * (1. - smoothstep(.5, .95, seam.z));
          float dxs = abs(P.x - seam.x), hw = seam.y * .5;
          if (sa > 0. && ey > 0. && dxs < hw + 48.) {
            float topY = g.y - g.w * sc;
            float vy = smoothstep(0., .12 * unit, ey) * smoothstep(topY - .04 * unit, topY + .18 * unit, P.y);
            float wv = hw * .7 + 2.5;
            float core = exp(-dxs * dxs / (2. * wv * wv));
            // лучи внутри листа: медленные продольные пряди
            float ray = .7 + .3 * noise(vec2(dxs * .35 + 3., P.y * .004 - time * .25));
            float a1 = core * .42 * ray;
            vec3 c1 = mix(vec3(.5, .76, 1.), vec3(.82, .94, 1.), core);
            float fr = exp(-pow((dxs - hw * .85 - 3.) / 3., 2.)) * .3;
            vec3 c2 = spectrum(dxs / (hw + 8.) * .6 + P.y / unit * .25 - time * .08);
            // пылинки: решётка 7 px, редкие точки медленно поднимаются в луче и мерцают
            vec2 dp = vec2(P.x, P.y + time * 14.) / 7.;
            vec2 di = floor(dp), df = fract(dp) - .5;
            float h1 = hash(di), h2 = hash(di + 4.1);
            vec2 dv2 = df - (vec2(h1, h2) - .5) * .6;
            float mote = step(.9, h1) * exp(-dot(dv2, dv2) * 90.) * (.55 + .45 * sin(time * (2. + 3. * h2) + h1 * 40.));
            mote *= .75 * exp(-dxs * dxs / (2. * (wv * 1.6 + 6.) * (wv * 1.6 + 6.)));
            // всё в premultiplied: цвет не ярче альфы, иначе на светлой бумаге выходит белая полоса
            vec4 sh = vec4(c1 * a1, a1);
            sh += vec4(c2 * fr, fr) * (1. - sh.a);
            sh += vec4(vec3(.42, .68, 1.) * mote, mote) * (1. - sh.a);
            o = sh * (sa * vy);
          }
#endif
          return;
        }

        vec4 dust = vec4(0.);
        float resolve = 1.;
        if (assembly < 1.) {
          // A stable point lattice samples the portrait closer to its final position as the light passes.
          vec2 pos = q / 3.1;
          vec2 id = floor(pos);
          vec3 seed = fract(id.xyx * vec3(.1031,.103,.0973));
          seed += dot(seed, seed.yzx + 33.33);
          vec2 jitter = fract((seed.xx + seed.yz)*seed.zy) - .5;
          float k = assembly*1.65 - abs(P.y-g.y)/unit - .15*jitter.x;
          resolve = smoothstep(-.04,.46,k);
          if (resolve < 1.) {
            vec2 v = fract(pos)-.5-jitter*.65;
            float d2 = dot(v,v);
            vec2 drift = jitter*vec2(.085,.15)*(1.-smoothstep(-.28,.16,k));
            vec4 source = tex(l, (id+.5)*3.1/size+drift, lc);
            float lum = lumOf(source.rgb);
            float pin = exp2(-d2*24.) + .24*exp2(-d2*5.);
            float pulse = exp2(-90.*k*k);
            float energy = (.23*source.a + lum)*(1.+jitter.y);
            vec3 spark = vec3(.47,.79,1.)*pin*energy*(1.+2.*pulse);
            float opacity = source.a*(.84+.16*min(1.,pin));
            dust = vec4(min(vec3(opacity),vec3(.31,.38,.48)*lum+spark),opacity);
            if (resolve <= 0.) { o=dust; return; }
          }
        }
        vec4 c = tex(l, uv, lc - log2(dpr) - .25);
        // размытая альфа из mip-уровней: ореол снаружи, контурный свет внутри
        vec4 ax = aux(l, uv);
        float glowA = ax.g;
        if (c.a < .003 && glowA < .004) { o = dust*(1.-resolve); return; }

        // --- полоса: снизу вверх, у каждой половины свой наклон (зеркально от шва) ---
        vec2 Pn = P / unit;
        vec2 fl = field(l, uv);                   // x — световые нити, y — дрожь кромки полосы
        float v = (ey + band.y * abs(P.x - seam.x)) / band.x;
        float vw = v + (fl.y - .5) * .022;
        // три полосы: проявка (по прокрутке) и две бегущие. Центр полосы — белый блик на переднем
        // крае: сверху свет обрывается быстро, снизу тянется голубой шлейф
        const float UP = .05, DN = .2;
        vec3 dd = vw - vec3(band.z, run.x, run.y), amp = vec3(1., run.z, run.w);
        vec3 sg = mix(vec3(DN), vec3(UP), step(0., dd));
        vec3 eg = amp * exp(-dd * dd / (2. * sg * sg));
        float E = eg.x + eg.y + eg.z;                          // огибающая со шлейфом
        float d = dot(eg, dd) / max(E, 1e-9);                 // где мы относительно блика
        float C = dot(amp, exp(-dd * dd / (2. * .05 * .05))); // окрестность блика
        float wide = dot(amp, exp(-dd * dd / (2. * sg * sg * 2.6)));

        // лицо — овал вокруг глаз: здесь всё мягче
        vec2 fo = vec2(0., .08 * unit), fr = vec2(.19, .27) * unit;
        float faceM = 1. - smoothstep(.8, 1.2, length((P - g.xy - fo) / fr));

        // проявка: цвет поднимается сразу за бликом полосы, кромка мягкая и чуть живая
        float edge = band.z - .015 + (noise(Pn * 14.) - .5) * .02;
        float soft = mix(.02, .065, faceM);
        float colorAmt = 1. - smoothstep(edge - soft * 1.6, edge + soft, vw);

        // микрорельеф фольги: мелкое зерно, привязано к карточке
        float micro = (noise(q * .75) - .5) * .8 + (noise(q * .21 + 9.) - .5) * .5;
        float caustic = fl.x;
        float hueB = fl.y * .47 + d * .8 + light.w + micro * .02;
        float hueA = fl.y * .33 + light.w * .5;
        float mx = light.z * exp(-dot(P - light.xy, P - light.xy) / (unit * unit * .03));
        // живой фон между проходами: мягкие перламутровые пятна медленно плывут вверх
        float amb = colorAmt * (.17 + .07 * sin(time * .65 + Pn.y * 4.));

        vec4 outp = vec4(0.);
        if (c.a > .003) {
          vec3 rgb = c.rgb / c.a;
          float lum = lumOf(rgb);
          float mxc = max(rgb.r, max(rgb.g, rgb.b));
          float sat = (mxc - min(rgb.r, min(rgb.b, rgb.g))) / max(mxc, .02);

          // складки ткани: градиент размытой яркости → «нормаль» карточки
          // перепад размытой яркости на 4 css px экрана
          vec2 du = vec2(4. / (size.x * sc), 0.), dv = vec2(0., 4. / (size.y * sc));
          vec4 a1 = aux(l, uv + du), a2 = aux(l, uv + dv);
          vec2 nrm = vec2(a1.r - ax.r, a2.r - ax.r) * 6.;

          // материалы: волосы (выше глаз), тёмная ткань, белая рубашка, кожа
          float hairM = smoothstep(.1, .22, (g.y - P.y) / unit) * (1. - faceM);
          float fabM = smoothstep(.5, .12, lum) * (1. - faceM) * (1. - hairM);
          float whiteM = smoothstep(.62, .86, lum) * (1. - smoothstep(.07, .18, sat)) * (1. - faceM) * (1. - hairM);
          float mat = max(fabM, hairM * .55);
          float skin = (1. - mat) * (1. - whiteM);

          vec3 bw = vec3(clamp((lum - .5) * 1.12 + .5, 0., 1.));
          vec3 col = mix(bw, rgb, colorAmt);

          float bend = dot(nrm, vec2(.6, .45)) * .12 * fabM;
          vec3 HB = pearl(hueB + bend), HA = pearl(hueA + bend * .3);
          float shim = .9 + .22 * micro;
          // складки, повёрнутые к свету, вспыхивают ярче
          float spec = clamp(.8 + dot(nrm, vec2(.25, -1.)) * 2.2, .35, 1.8);

          // Световые нити становятся ярче на складках и вблизи курсора.
          float threads = caustic * (.42 * colorAmt + .72 * E + .6 * mx);
          vec3 wash = HB * E * .42 + HA * amb * .46;
          vec3 rays = mix(HB, vec3(.92, .99, 1.), caustic) * threads;
          col = screen(col, clamp((wash + rays) * spec, 0., 1.) * mat * shim);
#ifdef FINE_FOIL
          // голографическая мозаика: ячейки 5 px карточки, у каждой свой «угол решётки»;
          // наклон карточки курсором и проход полосы прокручивают спектр в ячейках по-разному
          vec2 fi = floor(q / 5.);
          float fh = hash(fi + 1.7), fh2 = hash(fi + 5.3);
          vec3 foil = spectrum(fh * .35 + hueB * 1.3 + light.w * (fh2 - .5) * 3. + d * .4);
          float fk = mat * (E * .5 + mx * .6 + amb * .3) * (.35 + .65 * fh2 * fh2) * shim;
          col = screen(col, foil * clamp(fk, 0., 1.) * .42);
#endif
          // 2) белая рубашка: пастельный оттенок умножением (screen на белом ничего не даёт)
          col *= mix(vec3(1.), mix(HB, vec3(1.), .15), whiteM * E * .5) * mix(vec3(1.), HA, whiteM * (amb * 1.6 + mx * .25));
          // 3) кожа: только лёгкий перламутр
          col = mix(col, screen(col, mix(vec3(1.), HB, .45)), skin * (C * .2 + E * .035 + mx * .07));
          // 4) блик: тонкое белое ядро с хроматической каймой, гнётся по складкам и чуть мерцает по длине
          vec3 xc = dd - (nrm.y + nrm.x * .3) * .03 * mix(.3, 1., fabM) + micro * .003;
          const float CW = .0048, CF = .0055;
          vec3 ca = (xc + CF) / CW, cb = xc / CW, cc = (xc - CF) / CW;   // квадраты, не pow: pow от минуса не определён
          vec3 core = vec3(dot(amp, exp(-ca * ca)), dot(amp, exp(-cb * cb)), dot(amp, exp(-cc * cc)));
          core = mix(core, vec3(core.g), .5) * (.55 + .45 * noise(vec2(q.x * .03 + q.y * .01, 1.7)));
          col = screen(col, core * mix(.06, 1., mat) * (1. - whiteM * .55));
          // мягкое свечение вокруг ядра — чтобы читалось как свет, а не линия
          float glow = dot(amp, exp(-xc * xc / (2. * .045 * .045)));
          col = screen(col, mix(HB, vec3(1.), .55) * glow * mix(.14, .54, mat));
          vec2 delta = (P - light.xy) / unit;
          float flare = exp(-abs(delta.x) * 15. - abs(delta.y) * 290.);
          col = screen(col, vec3(.64,.9,1.) * (flare * light.z + mx * .24) * mix(.1, .9, mat));

          // 5) контурный свет изнутри силуэта
          float rim = c.a * clamp(1. - ax.b, 0., 1.);
          col = screen(col, mix(HB, vec3(1.), .4) * rim * (C * 1.15 + E * .8 + amb * .7 + mx * .5) * mix(.3, 1., max(mat, whiteM)));
#ifdef SPECTRAL_RIM
          // острый спектральный кант: ~1.5 px по самому краю силуэта (наружу — туда, где размытая альфа падает);
          // цвет бежит по спектру вдоль контура и сдвигается наклоном карточки
          vec2 an = vec2(a1.b - ax.b, a2.b - ax.b);
          float anl = length(an);
          if (anl > 1e-4) {
            vec2 on = -an / anl;
            float aout = tex(l, uv + on * (1.5 / sc) / size, lc - log2(dpr) - .25).a;
            float edgeS = clamp(c.a - aout, 0., 1.);
            vec3 rs = spectrum(atan(on.y, on.x) * .159 + P.y / unit * .7 + light.w * 1.5 - time * .05);
            float rk = edgeS * (C * 1.4 + E * .7 + mx * .9 + amb * .55) * (1. - faceM * .6);
            col = screen(col, mix(rs, vec3(1.), .2) * clamp(rk, 0., 1.));
          }
#endif

          // 6) блёстки: вспыхивают там, где проходит блик, и изредка — между проходами
#ifdef FINE_FOIL
          const float GS = 6.;
#else
          const float GS = 9.;
#endif
          vec2 gq = q / GS, gi = floor(gq), gf = fract(gq) - .5;
          float r1 = hash(gi), r2 = hash(gi + 7.13), r3 = hash(gi + 3.71);
          vec2 gd = (gf - (vec2(r1, r2) - .5) * .5) * GS * sc;
          float tw = pow(.5 + .5 * sin(time * (1.4 + r1 * 2.4) + r2 * 60.), 12.);
          float sp = exp(-dot(gd, gd) * .9) + .5 * (exp(-abs(gd.x) * .8 - gd.y * gd.y * 3.) + exp(-abs(gd.y) * .8 - gd.x * gd.x * 3.));
          float glint = dot(amp, exp(-xc * xc / (2. * .035 * .035)));
          float spark = step(r3, .004 * colorAmt + .035 * glint + .01 * E) * (glint * (.6 + .4 * tw) + tw * .5 * colorAmt) * sp;
          col += spark * mix(vec3(1.), pearl(r1 * 5. + hueB * .3), .35) * (fabM + hairM * .3 + whiteM * .3);

          // 7) шов: срезы светятся тонкой белой линией с серебристой каймой, пока половины выходят
          float sa = smoothstep(0., .04, seam.z) * (1. - smoothstep(.75, 1., seam.z)) * smoothstep(0., .01, l ? clipS : clipB);
          float ds = max(0., l ? seam.x - seam.y * .5 - P.x : P.x - seam.x - seam.y * .5);
          vec3 sl = vec3(exp(-ds * ds / .9)) + pearl(ds * .05 + P.y / unit * .35 - time * .15) * exp(-ds / 5.) * .4;
          col = screen(col, sl * sa);

          // 8) отсвет от логотипов: цветной логотип рядом подсвечивает ближайший край силуэта.
          // Гаусс по расстоянию, сильнее на контуре (rim), слабо по заливке — без ореола вокруг человека.
          vec3 bounce = vec3(0.);
          for (int i = 0; i < 12; i++) {
            vec4 Lt = tl[i];
            if (Lt.w <= 0.) continue;
            vec2 dv = (P - Lt.xy) / Lt.z;
            bounce += tc[i] * Lt.w * exp(-dot(dv, dv));
          }
          col = screen(col, clamp(bounce * (.18 + rim * 1.5), 0., .6));

          // зерно в ч/б
          col += (hash(floor(P * dpr)) - .5) * .028 * (1. - colorAmt);
          outp = vec4(clamp(col, 0., 1.) * c.a, c.a);
        }

        // ореол на бумаге вокруг силуэтов, пока идёт полоса; у срезов рамки гаснет
        float fade = smoothstep(0., .07 * unit, ex) * smoothstep(0., .05 * unit, ey) * smoothstep(0., .08 * unit, et);
        float halo = glowA * (1. - c.a) * fade * (C * .88 + wide * .62 + mx * .12 + amb * .3);
        halo = clamp(halo + (hash(P * dpr + fract(time) * 7.) - .5) / 255., 0., .62);
        vec3 hc = pearl(hueB + .12);
#ifdef CAUSTICS
        // каустика на бумаге: нити световой «воды» расщеплены по каналам (три выборки со сдвигом),
        // поэтому каждая нить — радуга, как свет сквозь призму; у контура свет плотнее и белее
        if (halo > .002) {
          float fr = field(l, uv + vec2(0., .0045)).x, fb = field(l, uv - vec2(0., .0045)).x;
          vec3 th3 = smoothstep(.5, 1., vec3(fr, fl.x, fb));
          float far = clamp(1. - glowA * 1.4, 0., 1.);
          vec3 tint = mix(vec3(1.), spectrum(fl.y * 1.3 + far * .9 + d * .4 + light.w), .45 + .35 * far);
          vec3 ccol = mix(hc, tint, .35) * .35 + th3 * tint;
          float ca = halo * (.38 + .9 * max(th3.r, max(th3.g, th3.b)));
          outp += vec4(clamp(ccol, 0., 1.), 1.) * clamp(ca, 0., .7) * (1. - outp.a);
        }
#else
        outp += vec4(hc, 1.) * halo * (1. - outp.a);
#endif
        outp = mix(dust,outp,resolve);
        o = outp;
      }`;

    function program(fs, names) {
      const prog = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { console.warn('Rebis studio', gl.getShaderInfoLog(sh)); return null; }
        gl.attachShader(prog, sh); gl.deleteShader(sh);
      }
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('Rebis studio', gl.getProgramInfoLog(prog)); return null; }
      const U = { prog };
      for (const n of names) U[n] = gl.getUniformLocation(prog, n);
      return U;
    }
    const U = program(FS, ['tS', 'tB', 'tF', 'aS', 'aB', 'fw', 'res', 'dpr', 'time', 'gS', 'gB', 'sizeS', 'sizeB', 'lod', 'assembly', 'sc', 'clipS', 'clipB', 'bottom', 'seam', 'band', 'run', 'light', 'tl', 'tc']);
    const F = program(FFS, ['sz', 'fw', 'time']);
    if (!U || !F) return null;
    gl.useProgram(U.prog);
    gl.uniform1i(U.tS, 0); gl.uniform1i(U.tB, 1); gl.uniform1i(U.tF, 2); gl.uniform1i(U.aS, 3); gl.uniform1i(U.aB, 4);

    // атласы: половинная точность, если можно в неё рисовать, иначе 8 бит
    const half = !!gl.getExtension('EXT_color_buffer_float');
    function target(unit, w, h) {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, half ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    }
    // размытые слои: один проход на портрет при загрузке
    function bake(srcUnit, dstUnit, img) {
      const A = program(AFS, ['src', 'ares', 'th']);
      if (!A) return false;
      const ah = AH, aw = Math.max(16, Math.round(AH * img.naturalWidth / img.naturalHeight));
      const t = target(dstUnit, aw, ah), fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.viewport(0, 0, aw, ah);
      gl.useProgram(A.prog);
      gl.uniform1i(A.src, srcUnit);
      gl.uniform2f(A.ares, aw, ah);
      gl.uniform1f(A.th, img.naturalHeight);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fb); gl.deleteProgram(A.prog);
      gl.useProgram(U.prog);
      return true;
    }
    const fTex = gl.createTexture(), fbo = gl.createFramebuffer();
    let FW = 0;
    function fieldSize() {
      const fw = Math.max(64, Math.round(FH * Math.max(G.S.w / G.S.h, G.B.w / G.B.h) || FH));
      if (fw === FW) return;
      FW = fw;
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, fTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, half ? gl.RGBA16F : gl.RGBA8, FW * 2, FH, 0, gl.RGBA, half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    function texture(img, unit) {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }

    const view = { dirty: true, ready: false, resize, frame: draw };
    let dpr = 1, texS = 1, texB = 1;
    const t0 = performance.now();
    let tPrev = 0;
    const mouse = { x: 0, y: 0, tx: 0, ty: 0, in: false, k: 0, hue: 0 };
    // бегущая полоса: после проявки та же полоса катится снизу вверх по кругу
    const PERIOD = 2.1;
    const loop = { on: false, a: 0, t: 0 };

    let qScale = 1;
    function resize() {
      const full = Math.min(devicePixelRatio || 1, 1.75);
      dpr = Math.max(1, full * qScale);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      fieldSize();

      view.dirty = true;
    }
    stage.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const r = stage.getBoundingClientRect();
      mouse.tx = e.clientX - r.left; mouse.ty = e.clientY - r.top;
      if (!mouse.in) { mouse.x = mouse.tx; mouse.y = mouse.ty; }
      mouse.in = true;
    }, { passive: true });
    stage.addEventListener('pointerleave', () => { mouse.in = false; });

    function draw() {
      if (!view.ready) return;
      // ступень автокачества (js/main.js) сменилась — меняем разрешение холста
      const Q = window.PENUMBRA_UI.quality;
      if (Q && Q.scale !== qScale) { qScale = Q.scale; resize(); }
      const time = (performance.now() - t0) / 1000;
      const dt = Math.min(0.1, Math.max(0, time - tPrev));
      tPrev = time;
      const dev = G.dev || 0;

      // курсор — наклон карточки: по горизонтали сдвигает спектр, рядом с ним мягкий блик
      mouse.x += (mouse.tx - mouse.x) * 0.14; mouse.y += (mouse.ty - mouse.y) * 0.14;
      mouse.k += ((mouse.in ? 1 : 0) - mouse.k) * 0.08;
      const hueT = mouse.in ? (mouse.x / W - 0.5) * 0.7 : 0.12 * Math.sin(time * 0.23);
      mouse.hue += (hueT - mouse.hue) * 0.05;

      // полоса: та же, что проявляла цвет; после проявки — бесконечно, снизу вверх
      if (dev >= 0.985) {
        if (!loop.on) { loop.on = true; if (loop.a < 0.05) loop.t = 0; }
        loop.a = Math.min(1, loop.a + dt * 4);
      } else {
        loop.on = false;
        loop.a = Math.max(0, loop.a - dt * 2.5);
      }
      if (loop.a > 0) loop.t += dt;

      const animating = dev > 0 || loop.a > 0 || (DESK && FX.seamSheet && G.split > 0 && G.split < 0.95);
      if (!view.dirty && !animating) { return; }
      view.dirty = false;


      const s = G.s;
      // экранная точка глаз = точка привязки трансформации + сдвиг
      const ex = (g, sign) => [g.left + g.ox + sign * G.tx, g.top + g.oy + G.ty];
      const eS = ex(G.S, -1), eB = ex(G.B, 1);
      // проход полосы: от общего низа до макушек; у каждой половины наклон зеркальный от шва,
      // с запасом, чтобы полоса целиком входила снизу и уходила за макушки
      const top = Math.min(eS[1] + (0.055 * G.S.h - G.S.oy) * s, eB[1] + (0.055 * G.B.h - G.B.oy) * s);
      const span = Math.max(1, G.bottom - top);
      const tilt = 0.13;
      const inner = Math.max(0, W / 2 - (eS[0] + ((1 - G.clipS) * G.S.w - G.S.ox) * s));
      const head = Math.abs(W / 2 - eS[0]) + 0.2 * G.S.h * s;
      // блик входит снизу целиком, шлейф уходит за макушки целиком
      const c0 = tilt * inner / span - 0.14, c1 = 1 + tilt * head / span + 0.54;
      const cDev = c0 + (c1 - c0) * dev;
      // вторая полоса — в полфазы и слабее; входит снизу, только когда до неё дошла очередь
      const ph = loop.t / PERIOD;
      const cA = c0 + (c1 - c0) * (ph % 1), cB = c0 + (c1 - c0) * ((ph + 0.5) % 1);

      // 1) световые нити — в маленький атлас
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, FW * 2, FH);
      gl.useProgram(F.prog);
      gl.uniform4f(F.sz, G.S.w, G.S.h, G.B.w, G.B.h);
      gl.uniform1f(F.fw, FW); gl.uniform1f(F.time, time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      // 2) карточки — только внутри рамок кадров (вне их шейдер всё равно отдаёт пустоту)
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(U.prog);
      gl.uniform1f(U.fw, FW);
      gl.uniform2f(U.res, W, H); gl.uniform1f(U.dpr, dpr);
      gl.uniform1f(U.time, time);
      gl.uniform4f(U.gS, eS[0], eS[1], G.S.ox, G.S.oy);
      gl.uniform4f(U.gB, eB[0], eB[1], G.B.ox, G.B.oy);
      gl.uniform2f(U.sizeS, G.S.w, G.S.h); gl.uniform2f(U.sizeB, G.B.w, G.B.h);
      gl.uniform4f(U.lod, Math.log2(texS / (G.S.h * s)), Math.log2(texB / (G.B.h * s)), texS, texB);
      gl.uniform1f(U.assembly, sm(.0,.32,last));
      gl.uniform1f(U.sc, s);
      gl.uniform1f(U.clipS, G.clipS); gl.uniform1f(U.clipB, G.clipB);
      gl.uniform1f(U.bottom, G.bottom);
      gl.uniform3f(U.seam, W / 2, G.g || 0, G.split || 0);
      gl.uniform4f(U.band, span, tilt, cDev, dev);
      gl.uniform4f(U.run, cA, cB, loop.a, ph >= 0.5 ? loop.a * 0.7 : 0);
      gl.uniform4f(U.light, mouse.x, mouse.y, mouse.k * dev, mouse.hue);
      gl.uniform4fv(U.tl, API.lights); gl.uniform3fv(U.tc, API.colors);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const unit = G.S.h * s;
      const x0 = Math.min(eS[0] - G.S.ox * s, eB[0] + (G.B.w * G.clipB - G.B.ox) * s);
      const x1 = Math.max(eS[0] + ((1 - G.clipS) * G.S.w - G.S.ox) * s, eB[0] + (G.B.w - G.B.ox) * s);
      const y0 = Math.min(eS[1] - G.S.oy * s, eB[1] - G.B.oy * s) - 0.1 * unit;
      const bx = Math.max(0, Math.floor(x0 * dpr) - 2), bx1 = Math.min(canvas.width, Math.ceil(x1 * dpr) + 2);
      const by = Math.max(0, Math.floor(canvas.height - G.bottom * dpr) - 2), by1 = Math.min(canvas.height, Math.ceil(canvas.height - y0 * dpr) + 2);
      if (bx1 > bx && by1 > by) {
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(bx, by, bx1 - bx, by1 - by);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.SCISSOR_TEST);
      }
    }

    const load = (src) => { const i = new Image(); i.decoding = 'async'; i.src = src; return i.decode().then(() => i); };
    const ready = Promise.all([load(hs.querySelector('img').currentSrc || hs.querySelector('img').src), load(hb.querySelector('img').currentSrc || hb.querySelector('img').src)])
      .then(([a, b]) => {
        texture(a, 0); texture(b, 1);
        texS = a.naturalHeight; texB = b.naturalHeight;
        bake(0, 3, a); bake(1, 4, b);
        duo.insertBefore(canvas, seam);
        resize();
        glOn = true;
        API.gl = true;
        view.ready = true;
        stage.classList.add('is-gl');
        duo.style.clipPath = '';
        last = -1;
        set(pS ?? 0);
        draw();
      })
      .catch((e) => console.warn('Rebis studio', e));

    window.PENUMBRA_UI.preparation.push(ready);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      glOn = false; view.ready = false; API.gl = false;
      stage.classList.remove('is-gl');
      canvas.remove();
      last = -1; set(pS ?? 0);
    });
    return view;
  }
})();
