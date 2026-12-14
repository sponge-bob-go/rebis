/*
  Rebis — манифест → бабочка → мозаика работ → Morpho.
  Мозаика движется в координатах крыла. Её центральная плитка — первая обложка.
  Без WebGL или при reduced motion — обычные статичные секции.
*/
(() => {
  'use strict';
  const section = document.querySelector('.manifest');
  if (!section || document.documentElement.classList.contains('rm')) return;
  const canvas = section.querySelector('.mf-glass');
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: false, antialias: false, depth: false });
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
  const PL = compile(FS_LENS);
  if (!PL) return;
  const typeMap = gl.createTexture();
  function setType(source) {
    gl.bindTexture(gl.TEXTURE_2D, typeMap);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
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

  let width = 1, height = 1, scale = 1, qScale = 1, progress = 0;
  let mouseX = 0, mouseY = 0, targetX = 0, targetY = 0;


  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, v = progress) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;

  const HANDOFF = 0.53;

  const mosaic = document.createElement('canvas');
  mosaic.className = 'mf-puzzle';
  mosaic.setAttribute('aria-hidden', 'true');
  mosaic.hidden = true;
  const tiles = mosaic.getContext('2d');
  const atlas = new Image();
  atlas.src = 'img/atlas.webp';
  const previews = window.PENUMBRA.cases.slice(1,10).map(({slug}) => {
    const img = new Image();
    img.decoding = 'async';
    img.fetchPriority = 'low';
    img.src = 'img/cases/' + slug + '.webp';
    img.onload = () => { dirty = true; };
    return img;
  });
  let firstSheet;
  // запись стиля только при изменении значения: одинаковые записи каждый кадр всё равно будят пересчёт стилей
  const styleCache = new WeakMap();
  function put(el, prop, v) {
    let c = styleCache.get(el);
    if (!c) styleCache.set(el, c = {});
    if (c[prop] === v) return;
    c[prop] = v;
    if (prop[0] === '-') el.style.setProperty(prop, v); else el.style[prop] = v;
  }
  function hide(el, h) { if (el.hidden !== h) el.hidden = h; }
  const focusX = .245, focusY = .32;
  // Одна выборка цветов для сетки. Во время движения нет чтения пикселей.
  const cells = [];
  function prepareGrid() {
    const sample = document.createElement('canvas');
    sample.width = sample.height = 41;
    const c = sample.getContext('2d');
    c.drawImage(parts[0], 20.5 - focusX * 50, 20.5 - focusY * 50 * 6/7, 25, 50 * 6/7);
    const pixels = c.getImageData(0,0,41,41).data;
    for (let y=-20; y<=20; y++) for (let x=-20; x<=20; x++) {
      const i = ((y+20)*41 + x+20)*4;
      const [r,g,b,a] = pixels.subarray(i,i+4);
      const noise = ((x*73 + y*139 + x*y*17) & 255) / 255;
      const id = ((x+20)*59 + (y+20)*37 + 13) & 255;
      cells.push({x,y,id,noise,alpha:a/255,color:'rgb('+r+','+g+','+b+')'});
    }
  }

  function puzzle(span, cx, cy) {
    const long = Math.max(width,height), short = Math.min(width,height);
    const reveal = smooth(.595,.735);
    const dive = smooth(.751,.985);
    const cell = span / 50 * Math.pow(50 / 6.5, dive);
    const relief = 1 - smooth(.735,.882);
    const gap = Math.min(4, cell*.019) * (1-dive);
    const show = smooth(.65,.733);
    // Вписываем реальную обложку в центральную ячейку, затем снимаем обрезку.
    const side = cell - gap;
    const k = Math.min(1, side / short);
    const dx = Math.max(0, (width - side/k)/2);
    const dy = Math.max(0, (height - side/k)/2);
    put(firstSheet,'--tile-origin',k === 1 ? '50% 0' : 'center');
    put(firstSheet,'--tile-title',dive === 1 ? 'none' : Math.min(1,.83*side/(width*k)+.17*dive).toFixed(4));
    put(firstSheet,'--tile-meta',dive < .94 ? 'hidden' : 'visible');
    put(firstSheet,'--tile-alpha',show.toFixed(4));
    put(firstSheet,'--tile-scale', k === 1 ? 'none' : k.toFixed(5));
    const curve = relief * side/k;
    const r1 = (curve*.055).toFixed(1), r2 = (curve*.32).toFixed(1);
    put(firstSheet,'--opening', dive === 1 ? 'none' :
      `inset(${dy.toFixed(1)}px ${dx.toFixed(1)}px round ${r1}px ${r1}px ${r2}px ${r2}px)`);
    hide(mosaic, !reveal || dive === 1);
    if (mosaic.hidden) return;
    if (!mosaic.width || mosaic.width !== canvas.width || mosaic.height !== canvas.height) {
      mosaic.width = canvas.width;
      mosaic.height = canvas.height;
    }
    const ox = lerp(cx + (focusX-.5)*span, width/2, show);
    const oy = lerp(cy + (focusY-.5)*span*6/7, height/2, show);
    tiles.setTransform(scale,0,0,scale,0,0);
    tiles.clearRect(0,0,width+1,height+1);
    const fill = smooth(.672,.737);
    if (fill) {
      tiles.globalAlpha = fill;
      tiles.fillStyle = '#0a1015';
      tiles.fillRect(0,0,width+1,height+1);
    }
    // Один контур на все чешуйки кадра. Ряды перекрываются снизу вверх.
    const pitch = 1 - .19*relief;
    const nx = Math.min(20, Math.ceil(long/cell/2/pitch)+3);
    const edge = new Path2D();
    edge.moveTo(0,0);
    edge.lineTo(1,0);
    edge.lineTo(1-.025*relief,1-.34*relief);
    edge.bezierCurveTo(1-.04*relief,1-.07*relief,.79,1-.04*relief,.5,1);
    edge.bezierCurveTo(.21,1-.04*relief,.04*relief,1-.07*relief,.025*relief,1-.34*relief);
    edge.closePath();
    const sheen = tiles.createLinearGradient(0,0,.13,1);
    sheen.addColorStop(0,'#000816e6');
    sheen.addColorStop(.38,'#041d3980');
    sheen.addColorStop(.8,'#15619938');
    sheen.addColorStop(.975,'#69caff60');
    sheen.addColorStop(1,'#daffffbb');
    const color = 1-smooth(.651,.783);
    const shade = 1 - .58*smooth(.684,.824);
    for(let row=nx;row>=-nx;row--) for(let col=-nx;col<=nx;col++) {
      const tile = cells[(row+20)*41+col+20];
      const u = col + (row & 1)*.5*relief;
      const left = ox + u*cell, top = oy + (row*pitch - .13*u*relief)*cell;
      if (left < -cell || left > width+cell || top < -cell || top > height+cell) continue;
      const pop = smooth(tile.noise*.42, .58+tile.noise*.42, reveal);
      const sampleRow = Math.round(row*pitch - .13*u*relief);
      const sample = cells[(sampleRow+20)*41+Math.round(u)+20] || tile;
      const alpha = pop * lerp(sample.alpha > .93 ? 1 : 0,1,fill);
      if (alpha < .015 || (!row && !col && show === 1)) continue;
      const size = side * (.55 + .45*pop);
      const x = left-size/2, y = top-size/2;
      const unit = size*scale;
      tiles.setTransform(unit,-.13*relief*unit,0,unit,x*scale,(y+.065*relief*size)*scale);
      if (relief) {
        tiles.save();
        tiles.clip(edge);
      }
      tiles.globalAlpha = alpha * shade;
      const project = Math.abs(row)<=1 && Math.abs(col)<=1 && (row || col)
        ? previews[(row+1)*3+col+1] : null;
      if (project?.naturalWidth) {
        const d = Math.min(project.naturalWidth, project.naturalHeight);
        tiles.drawImage(project,(project.naturalWidth-d)/2,(project.naturalHeight-d)/2,d,d,0,0,1,1);
      } else {
        const id = tile.id;
        tiles.drawImage(atlas,(id%16)*128,Math.floor(id/16)*128,128,128,0,0,1,1);
      }
      if (color) {
        tiles.globalAlpha = alpha*color*.78;
        tiles.fillStyle = sample.color;
        tiles.fillRect(0,0,1,1);
      }
      if (relief) {
        tiles.globalAlpha = alpha*relief;
        tiles.fillStyle = sheen;
        tiles.fillRect(0,0,1,1);
        tiles.restore();
      }
    }
    tiles.globalAlpha = 1;
  }

  function resize() {
    width = stage.clientWidth;
    height = stage.clientHeight;
    qScale = UI.quality ? UI.quality.scale : 1;
    scale = Math.max(1, Math.min(devicePixelRatio, 1.65, 2300 / Math.max(width, height)) * qScale);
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
  // Отклонение плавно уходит в ноль к началу приближения — там всё снова зависит только от скролла.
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
    // ступень автокачества (js/main.js) сменилась — пересобираем холст
    if (UI.quality && UI.quality.scale !== qScale) { resize(); dirty = true; }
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
      put(butterfly, 'width', B.small.toFixed(1) + 'px');
      put(butterfly, '--fold-l', B.foldL.toFixed(2) + 'deg');
      put(butterfly, '--fold-r', B.foldR.toFixed(2) + 'deg');
      put(butterfly, "transform", `translate3d(${B.x.toFixed(2)}px,${B.y.toFixed(2)}px,0) translate(-50%,-50%) scale(${B.k.toFixed(4)}) rotate(${B.rot.toFixed(2)}deg)`);
      // тень гаснет к передаче: дальше движется камера
      const sh = Math.round(B.live * 20) / 20;
      if (sh !== fx.shadow) { fx.shadow = sh; butterfly.style.filter = sh > 0 ? `drop-shadow(5px 16px 12px rgba(17,38,45,${(0.27 * sh).toFixed(3)}))` : 'none'; }
    }

    if (dirty) {
      put(sheet, '--exit', smooth(.22,.42).toFixed(4));
      put(canvas, 'visibility', progress >= .5 ? 'hidden' : '');
      put(butterfly, 'visibility', progress >= .737 ? 'hidden' : '');
      if (!handed) {
        put(firstSheet,'--tile-alpha','0');
        hide(mosaic, true);
      }
    }
    if (!dirty && !(moving && progress < .5)) return;
    dirty = false;
    if (handed) {
      const base = path(HANDOFF);
      const e = smooth(HANDOFF,.75);
      const home = base.small * base.k;
      const span = home * Math.pow(Math.max(width,height)*6.5/home,e);
      const offset = span - home * (1-smooth(.53,.65));
      const x = width/2 + (.5-focusX)*offset;
      const y = height/2 + (.5-focusY)*offset*6/7;
      puzzle(span,x,y);
      if (progress >= .737) return;
      put(butterfly, 'width', base.small.toFixed(1) + 'px');
      if (fx.shadow !== 0) { butterfly.style.filter = 'none'; fx.shadow = 0; }
      put(butterfly, '--fold-l', '0deg');
      put(butterfly, '--fold-r', '0deg');
      put(butterfly, "transform", `translate3d(${x}px,${y}px,0) translate(-50%,-50%) scale(${span / base.small})`);
      return;
    }
    if (progress >= .5) return;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const lensAlpha = 1 - smooth(0.38, 0.5);
    if (lensAlpha > 0) {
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
  }

  const ready = Promise.all([document.fonts.ready,atlas.decode(),...parts.map(part=>part.decode())]).then(() => {


    firstSheet = document.querySelector('.dp-morpho .dp-sheet');
    if (!firstSheet) return;
    prepareGrid();
    stage.append(butterfly,mosaic);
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
    const update = (self) => {
      progress = self.progress;
      dirty = true;
      // При прыжке по меню секция может оказаться за экраном до следующего кадра.
      if (progress === 1 || progress === 0) draw();
    };
    const trigger = ScrollTrigger.create({ trigger: section, start: 'top top', end: 'bottom bottom', onUpdate: update, onRefresh: update });
    // кадр — только пока секция на экране
    const stop = UI.watchSection(section, draw, { gl: true });
    canvas.addEventListener('webglcontextlost', () => {
      butterfly.remove();
      mosaic.remove();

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
