/*
  Rebis — манифест → бабочка → погружение в крыло → пейзаж «Работы» → Morpho.
  Одна сцена, один нормированный прогресс скролла (0…1), всё обратимо.

  Сюжет по прогрессу:
    0–.26   стеклянная линза едет над текстом, в ней — бабочка Morpho (живая: изредка раскрывает крылья);
    .2–.42  бабочка вылетает из линзы, текст манифеста уходит, линза гаснет;
    .42–.53 бабочка подлетает к центру, раскрывает крылья и планирует (крылья ровные — передача в WebGL
            без скачка: та же картинка, то же аффинное преобразование);
    .53–.8  камера ныряет в точку на левом крыле: сначала проступают чешуйки (процедурные, с
            радужной структурной окраской), затем чешуйки одна за другой «переворачиваются» в пейзаж —
            маска из шума и чешуек, искажение UV на кромке, радужный край;
    .62–1   камера опускается из неба в долину: долина, холмы и кроны движутся с разной скоростью,
            заголовок «Работы» стоит между холмами и кронами (кроны его перекрывают).
            Последний кадр совпадает с обложкой Morpho (те же слои и кадрирование), поэтому шва нет.

  DOM-текст «Работы» остаётся в документе (доступность, поиск), на экране его рисует WebGL.
  Без WebGL или при reduced motion — обычные статичные секции.
*/
(() => {
  'use strict';
  const section = document.querySelector('.manifest');
  if (!section || document.documentElement.classList.contains('rm')) return;
  const canvas = section.querySelector('.mf-glass');
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: false });
  if (!gl) return;
  const UI = window.PENUMBRA_UI;

  const VS = `#version 300 es
    void main() {
      vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
      gl_Position = vec4(p * 2. - 1., 0., 1.);
    }`;

  // ---------- Линза ----------
  const FS_LENS = `#version 300 es
    precision highp float;
    uniform vec2 size, center;
    uniform float radius, alpha;
    uniform sampler2D typeMap, landscape;
    out vec4 color;

    void main() {
      vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
      vec2 v = (p - center) / radius;
      float r = length(v);
      float edge = (1. - r) * radius;
      float shade = length(v - vec2(.07,.135));
      if (edge < -1.) {
        float shadow = .32 * exp(-max(0.,shade-.83)*6.);
        float caustic = exp(-abs(shade-1.08)*24.)*max(0.,v.y);
        shadow *= 1.-.85*caustic;
        color = vec4(.12,.15,.18, shadow * alpha);
        return;
      }
      // Сферическая поверхность сильнее преломляет свет у фаски.
      float z = sqrt(max(0.,1.-r*r));
      vec2 dir = v / max(.001,r);
      vec2 ray = refract(vec3(0.,0.,-1.),vec3(v,z),1./1.51).xy;
      vec2 uv = (p + ray * radius * (.39 - .22*pow(r,6.))) / size;
      vec2 split = ray * (.7 + 2.8*pow(r,8.)) / size;
      vec3 glass = vec3(texture(typeMap,uv-split).r, texture(typeMap,uv).g, texture(typeMap,uv+split).b);
      float light = dot(dir,normalize(vec2(-.8,-1.) + .8*(center/size-.5)));
      vec3 reflection = texture(landscape, .5 + vec2(.47,-.47)*dir*(1.-2.*z)).rgb;
      glass *= mix(vec3(1.),vec3(.70,.81,.88),pow(r,5.));
      glass = mix(glass,reflection,.02 + .86*pow(r,9.));
      glass += .22 * pow(max(light,0.),5.) * smoothstep(.5,.95,r);
      glass += .48 * pow(abs(light),7.) * exp(-abs(r-.926)*92.);
      glass *= 1. - .67 * smoothstep(.956,.99,r);
      // Световые полосы на полированной кромке и отражение софтбокса.
      float angle = atan(dir.y,dir.x) + center.x/size.x;
      float stripes = .5 + .5*cos(132.*r + 3.*sin(angle*3.));
      glass *= 1. - .48*stripes*smoothstep(.86,.97,r);
      glass += (.25 + .7*pow(abs(sin(angle*2.)),8.))*exp(-abs(r-.965)*210.);
      glass += .62*exp(-abs(r-.855)*55.)*pow(max(light,0.),13.);
      glass += .84 * smoothstep(.985,.999,r) * (.55+.45*light);
      color = vec4(glass, smoothstep(-1.,1.,edge) * alpha);
    }`;

  // ---------- Погружение: бабочка → чешуйки → пейзаж ----------
  const FS_DIVE = `#version 300 es
    precision highp float;
    uniform vec2 size;            // холст, px устройства
    uniform vec2 view;            // сцена, css px
    uniform vec4 fly;             // центр бабочки (css px), ширина бабочки (css px), поворот (рад, по часовой)
    uniform float show;           // 1 — бабочка рисуется здесь (после передачи из DOM)
    uniform float morph;          // 0…1 — крыло превращается в пейзаж
    uniform float land;           // 0…1 — камера опустилась в долину
    uniform float titleIn;        // 0…1 — заголовок поднялся
    uniform vec2 mouse;           // параллакс от курсора, −.12…+.12
    uniform float time;
    uniform vec4 titleRect;       // где в DOM стоит заголовок, css px
    uniform sampler2D wingL, wingR, body, valley, hills, canopy, title;
    out vec4 color;

    float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
    float noise(vec2 p){
      vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y);
    }
    float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+17.1; a*=.5; } return s; }
    vec3 film(float t){ return .5+.5*cos(6.2831*(t+vec3(.0,.33,.67))); }

    // Кадрирование как у CSS background-size: cover на блоке, увеличенном в zoom раз (обложка Morpho: 1.12)
    const float AR = 1672./941.;
    vec2 coverUv(vec2 p, float zoom, vec2 shift){
      vec2 box = view*zoom;
      float w = max(box.x, box.y*AR);
      vec2 img = vec2(w, w/AR);
      return (p - (view*.5 - img*.5 + shift)) / img;
    }
    // Слой-полоса, вырезанная из низа той же картины (холмы, кроны): top — где она начинается
    vec4 strip(sampler2D t, vec2 uv, float top){
      vec2 q = vec2(uv.x, (uv.y-top)/(1.-top));
      if(q.y<0. || q.x<0. || q.x>1.) return vec4(0.);
      return texture(t, vec2(q.x, min(q.y, .999)));
    }
    // Тонировка обложки Morpho: linear-gradient(#071c1330, #061b16a0)
    vec3 grade(vec3 c, float gy){
      vec4 g = mix(vec4(7.,28.,19.,48.)/255., vec4(6.,27.,22.,160.)/255., gy);
      return mix(c, g.rgb, g.a);
    }
    vec3 landscape(vec2 p){
      float d = 1.-land;                  // 1 — смотрим в небо, 0 — кадр обложки
      vec2 mv = mouse*view;
      // спуск камеры: ближние слои смещаются сильнее (параллакс)
      // небо: смещение мало, а кадр крупнее — край картины не входит в кадр (без растянутых полос)
      vec2 sV = vec2(0., view.y*.12*d) + mv*.02;
      vec2 sH = vec2(0., view.y*.46*d) + mv*.045;
      vec2 sC = vec2(0., view.y*.86*d) + mv*.09;
      float z = 1.12 + .35*d;
      float gy = clamp(p.y/view.y, 0., 1.);
      vec2 uv = coverUv(p, z, sV);
      vec3 col = texture(valley, clamp(uv, .001, .999)).rgb;
      vec4 h = strip(hills, coverUv(p, z, sH), 1.-320./941.);
      col = mix(col, h.rgb, h.a);
      col = grade(col, gy);
      // заголовок — между холмами и кронами, поднимается вместе с холмами
      vec2 tq = (p - titleRect.xy - vec2(0., view.y*.46*d + (1.-titleIn)*view.y*.06) - mv*.045) / titleRect.zw;
      if(tq.x>0. && tq.x<1. && tq.y>0. && tq.y<1.) col = mix(col, vec3(1.), texture(title, tq).a * titleIn);
      vec4 c = strip(canopy, coverUv(p, z, sC), 1.-283./941.);
      col = mix(col, grade(c.rgb, gy), c.a);
      return col;
    }

    // Бабочка в своих координатах: тот же раклад, что у DOM (.mf-morpho): крылья по половине, тело 7% по центру
    vec4 butterfly(vec2 uv, vec2 warp){
      if(uv.x<0. || uv.x>1. || uv.y<0. || uv.y>1.) return vec4(0.);
      vec2 w = uv + warp;
      vec4 c = w.x < .5 ? texture(wingL, vec2(w.x*2., w.y)) : texture(wingR, vec2(w.x*2.-1., w.y));
      if(uv.x>.465 && uv.x<.535){ vec4 b = texture(body, vec2((uv.x-.465)/.07, uv.y)); c.rgb = mix(c.rgb, b.rgb, b.a); c.a = max(c.a, b.a); }
      return c;
    }

    void main(){
      vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) * view.x / size.x;
      if(show < .5 || morph >= 1.){ color = vec4(landscape(p), 1.); return; }

      // экран → координаты бабочки: обратный поворот (CSS rotate — по часовой при оси y вниз) и масштаб
      vec2 d = p - fly.xy;
      float cr = cos(fly.w), sr = sin(fly.w);
      vec2 e = vec2(cr*d.x + sr*d.y, -sr*d.x + cr*d.y);
      vec2 uv = e / vec2(fly.z, fly.z*6./7.) + .5;

      // чешуйки: ~260 по ширине бабочки, ряды со сдвигом, как черепица; видны, когда крупнее ~3 px
      const float N = 260.;
      vec2 q = uv*vec2(N, N*6./7.);
      float row = floor(q.y);
      q.x += mod(row, 2.)*.5;
      vec2 cell = floor(q), f = fract(q);
      float hc = hash(cell);
      float px = fly.z * size.x / view.x / N;
      float vis = smoothstep(2.5, 9., px);
      // маска превращения: крупный шум + у каждой чешуйки свой порог — «переворачиваются» по одной.
      // Пока превращение не началось (morph = 0), маска пуста — шум не считаем вовсе
      // (условие по uniform одинаково для всех пикселей, ветвление бесплатное).
      float field = 1., M = 0., rim = 0.;
      vec2 warp = vec2(0.);
      if(morph > 0.){
        field = .58*fbm(uv*vec2(5.,4.3) + 3.1) + .42*mix(fbm(uv*40.), hc, vis);
        float edge = morph*1.3 - .15;
        M = 1. - smoothstep(edge-.045, edge+.045, field);
        rim = exp(-abs(field-edge)*38.);
        // крыло «плавится» у кромки маски
        warp = (vec2(fbm(uv*9.+time*.05), fbm(uv*9.+7.3-time*.04))-.5) * .03 * morph;
      }
      vec4 B = butterfly(uv, warp*(1.-M));
      // вне крыла (вырезы между крыльями): по ходу превращения там тоже проступает пейзаж
      if(B.a < .002){ float a = smoothstep(.15, .5, morph); color = a > 0. ? vec4(landscape(p), a) : vec4(0.); return; }

      // фактура чешуек: овал, вытянутый вдоль крыла, свет сверху слева, тёмные щели между
      vec2 sc = (f - vec2(.5,.42)) * vec2(1., 1.35);
      float shape = 1. - smoothstep(.32, .5, length(sc));
      float shade = shape * (.62 + .55*(.5 - sc.y) + .2*(.5 - sc.x));
      float blue = smoothstep(.04, .22, B.b - B.r);
      vec3 irid = mix(vec3(.04,.22,.78), vec3(.32,.86,1.), .5+.5*sin(hc*6.28 + time*.7 + uv.x*9.));
      irid = mix(irid, vec3(.45,.3,.95), .25*smoothstep(.6,1.,hc));
      vec3 scales = mix(B.rgb*(.5+.7*shade), irid*(.35+.9*shade), blue*.85);
      vec3 wing = mix(B.rgb, scales, vis*.9);

      // пейзаж в окне крыла; на кромке маски — сдвиг UV и радужный свет. Где маска закрыта
      // и кромки нет, пейзаж не виден — его текстуры не читаем
      vec3 col = wing;
      if(M > .001 || rim > .001){
        vec2 disp = (vec2(noise(uv*30.), noise(uv*30.+5.))-.5) * 60. * rim;
        col = mix(wing, landscape(p + disp), M) + film(hc*.6 + uv.y*2. + time*.1) * rim * .55;
      }
      color = vec4(col, B.a);
    }`;

  function compile(fs) {
    const program = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      gl.attachShader(program, s); gl.deleteShader(s);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    const u = {};
    const n = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(program, i); u[info.name] = gl.getUniformLocation(program, info.name); }
    return { program, u };
  }
  const PL = compile(FS_LENS), PD = compile(FS_DIVE);
  if (!PL || !PD) return;

  // текстуры: номер блока закреплён за каждой
  const units = {};
  function texture(name, unit, mips) {
    const t = gl.createTexture();
    units[name] = unit;
    return (source) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      if (mips) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
  }
  const setType = texture('typeMap', 0), setArt = texture('landscape', 1);
  const setWingL = texture('wingL', 2, true), setWingR = texture('wingR', 3, true), setBody = texture('body', 4, true);
  const setValley = texture('valley', 5), setHills = texture('hills', 6), setCanopy = texture('canopy', 7), setTitle = texture('title', 8);
  for (const P of [PL, PD]) {
    gl.useProgram(P.program);
    for (const k in P.u) if (k in units) gl.uniform1i(P.u[k], units[k]);
  }

  const stage = section.querySelector('.mf-stage');
  const work = section.querySelector('.work-intro');
  const sheet = section.querySelector('.mf-sheet');
  const anchor = section.querySelector('.mf-anchor');
  const heading = work.querySelector('.wi-h');
  const lines = section.querySelectorAll('.mf-text span');
  const butterfly = document.createElement('div');
  butterfly.className = 'mf-morpho';
  butterfly.setAttribute('aria-hidden', 'true');
  const ART = 'cases/morpho/assets/art/morpho-';
  const parts = ['wing-left', 'wing-right', 'body'].map((part) => {
    const piece = new Image();
    piece.alt = '';
    piece.src = ART + part + '.webp';
    butterfly.append(piece);
    return piece;
  });
  const paper = document.createElement('canvas');
  const ctx = paper.getContext('2d');
  const titleCanvas = document.createElement('canvas');
  let width = 1, height = 1, scale = 1, progress = 0;
  let mouseX = 0, mouseY = 0, targetX = 0, targetY = 0;
  let titleRect = [0, 0, 1, 1];

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, v = progress) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;

  // Точка на левом крыле, в которую ныряет камера (доли ширины/высоты бабочки) — синее поле переднего крыла
  const TARGET = [0.25, 0.43];
  const HANDOFF = 0.53;

  function resize() {
    width = stage.clientWidth;
    height = stage.clientHeight;
    scale = Math.min(devicePixelRatio, 1.65, 2300 / Math.max(width, height));
    canvas.width = paper.width = Math.round(width * scale);
    canvas.height = paper.height = Math.round(height * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = '#f9f9f5';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#161616';
    ctx.textAlign = 'left';
    const style = getComputedStyle(lines[0]);
    ctx.font = style.fontSize + ' ' + style.fontFamily;
    ctx.letterSpacing = style.letterSpacing;
    const top = stage.getBoundingClientRect().top;
    for (const line of lines) {
      ctx.fillText(line.textContent, line.getBoundingClientRect().left, line.lastElementChild.getBoundingClientRect().top - top);
    }
    setType(paper);
    buildTitle();
    dirty = true;
    draw();
  }

  // Заголовок «Работы» рисуется в текстуру ровно там, где он стоит в DOM (без анимации входа)
  function buildTitle() {
    const st = getComputedStyle(heading);
    const prev = work.style.getPropertyValue('--entry');
    work.style.setProperty('--entry', '1');
    const r = heading.getBoundingClientRect(), s = stage.getBoundingClientRect();
    work.style.setProperty('--entry', prev);
    const k = Math.min(2, scale * 1.25);
    const pad = parseFloat(st.fontSize) * 0.25;
    titleRect = [r.left - s.left - pad, r.top - s.top - pad, r.width + pad * 2, r.height + pad * 2];
    titleCanvas.width = Math.ceil(titleRect[2] * k); titleCanvas.height = Math.ceil(titleRect[3] * k);
    const t = titleCanvas.getContext('2d');
    t.setTransform(k, 0, 0, k, 0, 0);
    t.clearRect(0, 0, titleRect[2], titleRect[3]);
    t.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
    t.letterSpacing = st.letterSpacing;
    t.textBaseline = 'alphabetic';
    t.fillStyle = '#fff';
    // базовая линия: строка заголовка в DOM — line-height .86 от кегля
    const fs = parseFloat(st.fontSize), lh = parseFloat(st.lineHeight) || fs * 0.86;
    const m = t.measureText(heading.textContent);
    const base = pad + (lh - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
    t.fillText(heading.textContent, pad, base);
    setTitle(titleCanvas);
  }

  // ---------- Живая бабочка (DOM до передачи) ----------
  // Положение бабочки = детерминированная траектория от прогресса + «живое» отклонение:
  // пружина с инерцией догоняет траекторию, крен от боковой скорости, подскок тела от взмахов.
  // Отклонение плавно уходит в ноль к моменту передачи в WebGL — там всё снова зависит только от скролла.
  const fx = { x: 0, y: 0, vx: 0, vy: 0, phase: 0, freq: 1, amp: 0, t: 0, inited: false, shadow: -1 };
  function lensPos(p) {
    const portrait = width <= height;
    const travel = smooth(0, 0.26, p);
    const small = portrait ? Math.min(width * 0.32, height * 0.18) : Math.min(width * 0.21, height * 0.34);
    const sx = portrait ? 0.66 - 0.2 * travel : 0.79 - 0.16 * travel;
    const sy = portrait ? 0.71 - 0.10 * travel : 0.39 + 0.16 * travel;
    const drift = smooth(0.36, 0.52, p);           // линза уплывает вниз и гаснет
    return { x: width * (0.5 + sx - 0.5 + mouseX) + drift * width * 0.06, y: height * (0.5 + sy - 0.5 + mouseY) + drift * height * 0.12, small, travel, portrait };
  }
  // траектория: в линзе → вылет по дуге → подлёт к центру, раскрытие (k — ширина в долях small)
  function path(p) {
    const L = lensPos(p);
    const inLens = { x: L.x + L.small * 0.1 - mouseX * width * 0.3, y: L.y - L.small * 0.06 - mouseY * height * 0.3 };
    const P1 = L.portrait ? { x: width * 0.56, y: height * 0.28 } : { x: width * 0.66, y: height * 0.3 };
    const C = { x: width * 0.5, y: height * 0.5 };
    const l = smooth(0.2, 0.42, p), a = smooth(0.42, HANDOFF, p);
    // квадратичная дуга вылета: сначала вверх из стекла
    const c1 = { x: inLens.x + L.small * 0.5, y: inLens.y - L.small * 1.5 };
    const s = 1 - l;
    let x = s * s * inLens.x + 2 * s * l * c1.x + l * l * P1.x;
    let y = s * s * inLens.y + 2 * s * l * c1.y + l * l * P1.y;
    x = lerp(x, C.x, a); y = lerp(y, C.y, a);
    const kh = L.portrait ? 2.5 : 2.1;
    const k = lerp(lerp(1.05, 0.78, l), kh, a * a);
    const rot = lerp(lerp(-24 + 46 * L.travel, -8, l), 0, a);
    return { x, y, k, rot, small: L.small, L };
  }
  function flight(dt) {
    const B = path(progress);
    if (!fx.inited) { fx.x = B.x; fx.y = B.y; fx.inited = true; }
    fx.t += dt;
    const live = 1 - smooth(0.46, 0.52);            // к передаче отклонения нет
    const air = smooth(0.18, 0.26) * live;          // в полёте
    // пружина положения: инерция тела (слегка недодемпфирована)
    fx.vx += (34 * (B.x - fx.x) - 9.5 * fx.vx) * dt; fx.x += fx.vx * dt;
    fx.vy += (34 * (B.y - fx.y) - 9.5 * fx.vy) * dt; fx.y += fx.vy * dt;
    // частота и сила взмахов: в линзе — редкое ленивое раскрытие, в полёте — быстрые взмахи
    // с «дыханием» (медленный шум): то чаще, то планирование
    const breathe = 0.5 + 0.5 * Math.sin(fx.t * 0.37) * Math.sin(fx.t * 0.23 + 1.3);
    const f = lerp(0.42 + 0.25 * breathe, 6.2 + 1.6 * breathe, air);
    fx.phase += Math.PI * 2 * f * dt;
    const ampT = lerp(28 + 26 * breathe, 52 + 14 * (1 - breathe), air) * live;
    fx.amp = lerp(fx.amp, ampT, 1 - Math.pow(0.02, dt));
    // асимметричный взмах: вниз быстрее, вверх медленнее; правое крыло чуть отстаёт и машет слабее
    const wave = (ph) => 0.5 + 0.5 * Math.sin(ph + 0.45 * Math.sin(ph));
    const base = 14 * live;
    const foldL = base + fx.amp * wave(fx.phase);
    const foldR = base + fx.amp * 0.96 * wave(fx.phase - 0.12);
    // тело подпрыгивает от взмахов, крен — от боковой скорости
    const bob = -Math.cos(fx.phase) * fx.amp * 0.05 * air;
    const bank = clamp(fx.vx * 0.035, -18, 18) * air;
    const x = lerp(B.x, fx.x, live), y = lerp(B.y, fx.y, live) + bob;
    // курсор: бабочка в линзе слегка сторонится его
    let ox = 0, oy = 0;
    if (cursor.in && live > 0) {
      const dx = x - cursor.x, dy = y - cursor.y, d = Math.hypot(dx, dy), R = B.small * 1.2;
      if (d < R) { const k = (1 - d / R) ** 2 * 26 * live; ox = dx / (d || 1) * k; oy = dy / (d || 1) * k; }
    }
    return { x: x + ox, y: y + oy, k: B.k, rot: B.rot + bank, small: B.small, foldL, foldR, live };
  }

  // ---------- Кадр ----------
  let dirty = true, lastT = 0;
  const cursor = { x: -1e4, y: -1e4, in: false };
  function draw() {
    const now = performance.now() / 1000;
    const dt = lastT ? Math.min(0.05, now - lastT) : 1 / 60;
    lastT = now;
    mouseX += (targetX - mouseX) * (1 - Math.pow(0.0004, dt));
    mouseY += (targetY - mouseY) * (1 - Math.pow(0.0004, dt));
    const moving = Math.abs(targetX - mouseX) + Math.abs(targetY - mouseY) > 0.0003;

    const B = flight(dt);
    const lens = lensPos(progress);
    const handed = progress >= HANDOFF;
    // DOM-бабочка до передачи
    if (!handed) {
      if (butterfly.style.visibility === 'hidden') butterfly.style.visibility = '';
      butterfly.style.width = B.small + 'px';
      butterfly.style.setProperty('--fold-l', B.foldL.toFixed(2) + 'deg');
      butterfly.style.setProperty('--fold-r', B.foldR.toFixed(2) + 'deg');
      butterfly.style.transform = `translate3d(${B.x.toFixed(2)}px,${B.y.toFixed(2)}px,0) translate(-50%,-50%) scale(${B.k.toFixed(4)}) rotate(${B.rot.toFixed(2)}deg)`;
      // тень гаснет к передаче: в WebGL бабочку дальше несёт уже камера
      const sh = Math.round(B.live * 20) / 20;
      if (sh !== fx.shadow) { fx.shadow = sh; butterfly.style.filter = sh > 0 ? `drop-shadow(5px 16px 12px rgba(17,38,45,${(0.27 * sh).toFixed(3)}))` : 'none'; }
    } else if (butterfly.style.visibility !== 'hidden') butterfly.style.visibility = 'hidden';

    sheet.style.setProperty('--exit', smooth(0.22, 0.42).toFixed(4));
    work.style.setProperty('--entry', smooth(0.86, 0.99).toFixed(4));

    // погружение: зум в точку крыла по экспоненте, точка приходит в центр экрана
    const e = smooth(HANDOFF, 0.8);
    const morph = smooth(0.6, 0.8);
    const land = smooth(0.62, 0.98);
    const needDive = handed || land > 0;
    const shimmer = handed && morph < 1;      // чешуйки переливаются — нужен каждый кадр
    // WebGL перерисовываем, только если что-то изменилось (DOM-бабочка живёт сама)
    if (!dirty && !moving && !shimmer) return;
    dirty = false;

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const lensAlpha = 1 - smooth(0.38, 0.5);
    if (lensAlpha > 0 && !(needDive && morph >= 1)) {
      gl.useProgram(PL.program);
      const radius = lens.small;
      gl.uniform2f(PL.u.size, canvas.width, canvas.height);
      gl.uniform2f(PL.u.center, lens.x * scale, lens.y * scale);
      gl.uniform1f(PL.u.radius, radius * scale);
      gl.uniform1f(PL.u.alpha, lensAlpha);
      const extent = Math.ceil(radius * scale * 1.8);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(Math.floor(lens.x * scale) - extent, Math.floor((height - lens.y) * scale) - extent, extent * 2, extent * 2);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
    }
    if (needDive) {
      const P0 = path(HANDOFF);
      const W0 = P0.small * P0.k;                       // ширина бабочки при передаче, css px
      const Wz = Math.max(width, height) * 7.5;          // к концу погружения крыло шире экрана в разы
      const Wd = W0 * Math.pow(Wz / W0, e);
      const rot = P0.rot * (1 - e) * Math.PI / 180;
      // точка-цель на экране: при передаче — где она есть, к концу — в центре
      const tl = [(TARGET[0] - 0.5) * Wd, (TARGET[1] - 0.5) * Wd * 6 / 7];
      const t0 = [P0.x + (TARGET[0] - 0.5) * W0, P0.y + (TARGET[1] - 0.5) * W0 * 6 / 7];
      const ee = e * e * (3 - 2 * e);
      const S = [lerp(t0[0], width * 0.5, ee), lerp(t0[1], height * 0.5, ee)];
      const cr = Math.cos(rot), sr = Math.sin(rot);
      const cx = S[0] - (cr * tl[0] - sr * tl[1]), cy = S[1] - (sr * tl[0] + cr * tl[1]);
      gl.useProgram(PD.program);
      const u = PD.u;
      gl.uniform2f(u.size, canvas.width, canvas.height);
      gl.uniform2f(u.view, width, height);
      gl.uniform4f(u.fly, cx, cy, Wd, rot);
      gl.uniform1f(u.show, handed ? 1 : 0);
      gl.uniform1f(u.morph, handed ? morph : 1);
      gl.uniform1f(u.land, land);
      gl.uniform1f(u.titleIn, smooth(0.8, 0.96));
      gl.uniform2f(u.mouse, mouseX, mouseY);
      gl.uniform1f(u.time, now % 1000);
      gl.uniform4f(u.titleRect, ...titleRect);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.BLEND);
    }
  }

  const image = new Image();
  image.src = ART + 'painted-valley.webp';
  const layers = ['valley', 'valley-hills', 'valley-canopy'].map((n) => { const im = new Image(); im.src = ART + n + '.webp'; return im; });
  const ready = Promise.all([image.decode(), document.fonts.ready, ...parts.map((part) => part.decode()), ...layers.map((im) => im.decode())]).then(() => {
    setArt(image);
    setWingL(parts[0]); setWingR(parts[1]); setBody(parts[2]);
    setValley(layers[0]); setHills(layers[1]); setCanopy(layers[2]);
    stage.append(butterfly);
    work.removeAttribute('id');
    anchor.id = 'work';
    section.classList.add('is-optical');
    for (const line of lines) line.append(document.createElement('i'));
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    stage.addEventListener('pointermove', (e) => {
      const r = stage.getBoundingClientRect();
      cursor.x = e.clientX - r.left; cursor.y = e.clientY - r.top; cursor.in = e.pointerType === 'mouse';
      if (e.pointerType === 'mouse') { targetX = (e.clientX / width - 0.5) * 0.24; targetY = (e.clientY / height - 0.5) * 0.24; }
    }, { passive: true });
    stage.addEventListener('pointerleave', () => { cursor.in = false; targetX = targetY = 0; });
    const update = (self) => { progress = self.progress; dirty = true; };
    const trigger = ScrollTrigger.create({ trigger: section, start: 'top top', end: 'bottom bottom', onUpdate: update, onRefresh: update });
    // кадр — только пока секция на экране
    UI.watchSection(section, draw);
    canvas.addEventListener('webglcontextlost', () => {
      butterfly.remove();
      trigger.kill();
      observer.disconnect();
      gsap.ticker.remove(draw);
      section.classList.remove('is-optical');
      work.removeAttribute('style');
      sheet.style.removeProperty('--exit');
      anchor.removeAttribute('id');
      work.id = 'work';
      ScrollTrigger.refresh();
    });
    ScrollTrigger.refresh();
  }).catch((error) => console.warn('Rebis lens', error));
  UI.preparation.push(ready);
})();
