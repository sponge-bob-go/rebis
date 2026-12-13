/*
  Rebis — манифест → бабочка → световая волна → «Работы» → Morpho.
  Одна сцена, один нормированный прогресс скролла (0…1), всё обратимо.

  Сюжет по прогрессу:
    0–.26   стеклянная линза едет над текстом, в ней — бабочка Morpho (живая: изредка раскрывает крылья);
    .2–.42  бабочка вылетает из линзы, текст манифеста уходит, линза гаснет;
    .42–.53 бабочка подлетает к центру, раскрывает крылья и планирует (крылья ровные — передача в WebGL
            без скачка: та же картинка, то же аффинное преобразование);
    .53–.8  контур крыла продолжается в световой дуге.
    .8–1    свет замирает, появляются заголовок и подпись.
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
    uniform sampler2D typeMap;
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
      vec3 reflection = mix(vec3(.021,.055,.12),vec3(.78,.93,1.),pow(abs(light),3.));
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

  // ---------- Погружение: бабочка → чешуйки → портрет ----------
  const FS_DIVE = `#version 300 es
    precision highp float;
    uniform vec2 size;            // холст, px устройства
    uniform vec2 view;            // сцена, css px
    uniform vec4 fly;             // центр бабочки (css px), ширина бабочки (css px), поворот (рад, по часовой)
    uniform float show;           // 1 — бабочка рисуется здесь (после передачи из DOM)
    uniform float morph;          // 0…1 — свет собирается в дугу
    uniform float land;           // 0…1 — камера остановилась
    uniform vec2 mouse;           // параллакс от курсора, −.12…+.12

    uniform sampler2D wingL, wingR, body;
    uniform float closeUp;
    out vec4 color;

    // A polished edge and its internal reflections share a single curved profile.
    vec3 arcLight(vec2 p) {
      vec2 uv = p/view - mouse*.084;
      float x = uv.x + .26*(1.-land);
      float y = uv.y - .29 + .19*cos(3.55*x+.84) - .22*(1.-land);
      float beam = exp2(-12.*pow(abs(x-.68+.43*(1.-morph)),2.));
      float a = abs(y);
      vec3 col = vec3(.012,.019,.034) + vec3(.028,.062,.105)*exp2(-a*4.);
      col += vec3(.065,.24,.46)*exp2(-a*16.)*(.25+beam);
      float inside = smoothstep(-.002,.002,y);
      float caustic = abs(y-.012-.12*pow(abs(x-.69),2.));
      col += vec3(.16,.42,.64)*exp2(-caustic*115.)*(.28+beam);
      col += vec3(.26,.41,.58)*inside*exp2(-a*38.)*(.64+.35*cos(y*210.+x*5.));
      col += vec3(.8,.94,1.)*exp2(-a*min(view.y,1100.)*.83)*(.35+beam);
      col += vec3(.66,.83,1.)*exp2(-a*96.)*beam*beam;
      col *= 1.-.72*smoothstep(.48,.84,uv.y);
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
      if(show < .5 || morph >= 1.){ color = vec4(arcLight(p), 1.); return; }

      // экран → координаты бабочки: обратный поворот (CSS rotate — по часовой при оси y вниз) и масштаб
      vec2 d = p - fly.xy;
      float cr = cos(fly.w), sr = sin(fly.w);
      vec2 e = vec2(cr*d.x + sr*d.y, -sr*d.x + cr*d.y);
      vec2 uv = e / vec2(fly.z, fly.z*6./7.) + .5;

      vec4 wing = closeUp < 1. ? butterfly(uv,vec2(0.)) : vec4(0.);
      if(closeUp <= 0.) { color=wing; return; }
      vec3 col = mix(wing.rgb, arcLight(p), closeUp);
      color = vec4(col,mix(wing.a,1.,closeUp));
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
  const setType = texture('typeMap', 0);

  const setWingL = texture('wingL', 2, true), setWingR = texture('wingR', 3, true), setBody = texture('body', 4, true);
  for (const P of [PL, PD]) {
    gl.useProgram(P.program);
    for (const k in P.u) if (k in units) gl.uniform1i(P.u[k], units[k]);
  }

  const stage = section.querySelector('.mf-stage');
  const work = section.querySelector('.work-intro');
  const sheet = section.querySelector('.mf-sheet');
  const anchor = section.querySelector('.mf-anchor');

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

  let width = 1, height = 1, scale = 1, progress = 0;
  let mouseX = 0, mouseY = 0, targetX = 0, targetY = 0;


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

    dirty = true;
    draw();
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


    const handed = progress >= HANDOFF;
    // DOM-бабочка до передачи
    if (!handed) {
      const B = flight(dt);
      if (butterfly.style.visibility === 'hidden') butterfly.style.visibility = '';
      butterfly.style.width = B.small + 'px';
      butterfly.style.setProperty('--fold-l', B.foldL.toFixed(2) + 'deg');
      butterfly.style.setProperty('--fold-r', B.foldR.toFixed(2) + 'deg');
      butterfly.style.transform = `translate3d(${B.x.toFixed(2)}px,${B.y.toFixed(2)}px,0) translate(-50%,-50%) scale(${B.k.toFixed(4)}) rotate(${B.rot.toFixed(2)}deg)`;
      // тень гаснет к передаче: в WebGL бабочку дальше несёт уже камера
      const sh = Math.round(B.live * 20) / 20;
      if (sh !== fx.shadow) { fx.shadow = sh; butterfly.style.filter = sh > 0 ? `drop-shadow(5px 16px 12px rgba(17,38,45,${(0.27 * sh).toFixed(3)}))` : 'none'; }
    } else if (butterfly.style.visibility !== 'hidden') butterfly.style.visibility = 'hidden';

    if (dirty) {
      sheet.style.setProperty('--exit', smooth(.22,.42).toFixed(4));
      work.style.setProperty('--title', smooth(.79,.925).toFixed(4));
      work.style.setProperty('--entry', smooth(.84,.955).toFixed(4));
    }

    // погружение: зум в точку крыла по экспоненте, точка приходит в центр экрана
    const e = smooth(HANDOFF, 0.8);
    const closeUp = smooth(.607,.746);
    const morph = smooth(.69,.832);
    const land = smooth(.665,.936);
    const needDive = handed || land > 0;
    if (!dirty && !(moving && (handed || progress<.5))) return;
    dirty = false;

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const lensAlpha = 1 - smooth(0.38, 0.5);
    if (lensAlpha > 0 && !(needDive && morph >= 1)) {
      gl.useProgram(PL.program);
      const lens = lensPos(progress);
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
      gl.uniform1f(u.closeUp, closeUp);
      gl.uniform2f(u.mouse, mouseX, mouseY);


      if (closeUp < 1) gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.BLEND);
    }
  }

  const ready = Promise.all([document.fonts.ready,...parts.map(part=>part.decode())]).then(() => {
    setWingL(parts[0]); setWingR(parts[1]); setBody(parts[2]);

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
    const stop = UI.watchSection(section, draw);
    canvas.addEventListener('webglcontextlost', () => {
      butterfly.remove();
      trigger.kill();
      observer.disconnect();
      stop();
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
