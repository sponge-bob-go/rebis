/*
  Rebis — инструменты основателей (секция «Студия»).
  Наводите на портрет — из-за силуэта выходят логотипы инструментов, которыми он работает
  (список — в js/config.js → founders). На телефоне — по касанию портрета.

  Как устроено:
  — Логотип — иконка в духе macOS: суперэллипс (|x|⁵+|y|⁵=1 — непрерывное скругление, как у
    иконок в Dock) с мягким градиентом, тонкой внутренней рамкой и светом сверху; внутри — настоящий
    SVG-знак с маленькой тенью. Под иконкой — мягкая тень того же контура, при повороте по
    стеклу скользит едва заметный блик.
  — Глубина: логотипы лежат под холстом с портретами (там, где человек непрозрачен, их не видно),
    поэтому знак действительно выходит из-за силуэта. Как только он вышел на свободное место
    (проверяем по альфе портрета), он переходит на передний план. Уходит — снова за силуэт.
  — Движение: состояние каждого знака — пружины (положение, масштаб, поворот), которые догоняют
    цель на дуге. Цель задаёт простой автомат «скрыт → выходит → стоит → уходит», поэтому
    анимацию можно перебить в любой момент: пружина продолжает из текущего положения, без скачков
    и без накопления твинов. Выход и уход идут по разным дугам и с разной кривой.
  — Места на экране считаются от реальной геометрии портретов (точка глаз и межзрачковое
    расстояние, js/studio.js → REBIS_STUDIO) и проверяются: не на лице и силуэте, не на имени
    и описании, не под меню, не за краем экрана и не друг на друге.
  — Цветной отсвет логотипа ложится на ближайший край портрета в шейдере js/studio.js.
*/
(() => {
  'use strict';
  const S = window.REBIS_STUDIO;
  const CFG = window.PENUMBRA || {};
  if (!S || !CFG.founders) return;
  const root = document.documentElement;
  const RM = root.classList.contains('rm');
  const M = Object.assign({ enter: 0.86, exit: 0.6, stagger: 0.085, scale0: 0.48, overshoot: 1.045, rot0: 16,
    spring: { k: 160, c: 19 }, parallax: 16, magnet: 0.2, magnetRadius: 1.5, hoverScale: 1.12, leaveDelay: 0.14, icon: 68, iconM: 40, phoneCount: 3, glow: 0.32 }, CFG.toolsMotion || {});
  const stage = S.stage, duo = S.duo;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const inOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const outQuart = (t) => 1 - Math.pow(1 - t, 4);
  // стабильный «случай» из строки: у каждого знака свои фазы парения и поворот покоя
  const seed = (str, k) => { let h = 2166136261 ^ k; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10000) / 10000; };
  const hex = (c) => { const n = parseInt(c.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

  // ---------- доступность: список инструментов в подписи под именем ----------
  // Для экранных дикторов и при reduced motion (там он и виден: маленький ряд логотипов с подписями).
  for (const f of CFG.founders) {
    const fig = document.getElementById(f.side === 'S' ? 'st-who-s' : 'st-who-b');
    const cap = fig && fig.querySelector('figcaption');
    if (!cap) continue;
    const list = document.createElement('span');
    list.className = 'st-tools-list';
    list.setAttribute('role', 'list');
    list.setAttribute('aria-label', `Инструменты: ${f.name}`);
    list.innerHTML = f.tools.map((t) => `<span role="listitem"><img src="${t.src}" alt="" width="18" height="18" decoding="async">${t.title}</span>`).join('');
    cap.append(list);
    f.fig = fig;
  }
  if (RM) return;

  const fine = matchMedia('(hover:hover) and (pointer:fine)').matches;

  // ---------- подсказка ----------
  const hint = document.createElement('p');
  hint.className = 'st-hint';
  hint.setAttribute('aria-hidden', 'true');
  hint.textContent = fine ? 'Наведите на портрет — покажем, чем мы работаем' : 'Коснитесь портрета — покажем, чем мы работаем';
  stage.append(hint);
  let used = false;

  // ---------- логотипы ----------
  const tools = [];
  const founders = CFG.founders.map((f, fi) => ({ ...f, fi, want: false, offAt: 0, tools: [] }));
  const parse = new DOMParser();
  // контур иконки в квадрате 100×100: суперэллипс степени 5
  const SQ = (() => {
    let d = '';
    for (let i = 0, N = 96; i < N; i++) {
      const a = i / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const x = 50 + 50 * Math.sign(c) * Math.pow(Math.abs(c), 0.4), y = 50 + 50 * Math.sign(s) * Math.pow(Math.abs(s), 0.4);
      d += (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2);
    }
    return d + 'Z';
  })();
  const luma = (c) => { const [r, g, b] = hex(c); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  async function build(f, t, k) {
    const res = await fetch(t.src);
    if (!res.ok) throw new Error(t.src);
    const doc = parse.parseFromString(await res.text(), 'image/svg+xml');
    const svg = doc.documentElement;
    const vbs = (svg.getAttribute('viewBox') || '0 0 100 100').split(/[\s,]+/).join(' ');
    // одноцветный знак: снимаем его цвета, заливаем цветом fg
    const glyph = t.fg ? `<g fill="${t.fg}">${svg.innerHTML.replace(/\sfill="(?!none)[^"]*"/g, '')}</g>` : svg.innerHTML;
    const id = `tk-${t.id}`;
    const bg = t.bg || ['#ffffff', '#ececec'];
    const dark = luma(bg[0]) < 0.5;
    const g = 100 * (t.inset || 0.58), o = (100 - g) / 2;
    const el = document.createElement('div');
    el.className = 'st-tk';
    el.setAttribute('aria-hidden', 'true');
    el.dataset.tool = t.id;
    el.innerHTML = `
      <svg class="tk-sh" viewBox="0 0 100 100"><path d="${SQ}" fill="#1d1a17"/></svg>
      <div class="tk-obj">
        <svg viewBox="0 0 100 100">
          <defs>
            <linearGradient id="${id}-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></linearGradient>
            <linearGradient id="${id}-top" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="${dark ? 0.16 : 0.7}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
            <linearGradient class="tk-sheen" id="${id}-g" gradientUnits="objectBoundingBox" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".4" stop-color="#fff" stop-opacity="0"/>
              <stop offset=".5" stop-color="#fff" stop-opacity="${dark ? 0.1 : 0.22}"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/>
              <stop offset="1" stop-color="#fff" stop-opacity="0"/>
            </linearGradient>
            <clipPath id="${id}-c"><path d="${SQ}"/></clipPath>
            <filter id="${id}-f" x="-25%" y="-25%" width="150%" height="150%"><feDropShadow dx="0" dy="${dark ? 0 : 1.6}" stdDeviation="${dark ? 2 : 1.8}" flood-color="${dark ? '#000' : '#1d1a17'}" flood-opacity="${dark ? 0.45 : 0.16}"/></filter>
          </defs>
          <path d="${SQ}" fill="url(#${id}-bg)"/>
          <g clip-path="url(#${id}-c)">
            <rect width="100" height="46" fill="url(#${id}-top)"/>
            <g filter="url(#${id}-f)"><svg x="${o}" y="${o}" width="${g}" height="${g}" viewBox="${vbs}" preserveAspectRatio="xMidYMid meet" overflow="visible">${glyph}</svg></g>
            <rect width="100" height="100" fill="url(#${id}-g)"/>
          </g>
          <path d="${SQ}" fill="none" stroke="${dark ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.1)'}" stroke-width=".9" vector-effect="non-scaling-stroke"/>
        </svg>
      </div>
      <span class="tk-lbl"><i></i>${t.label}</span>`;
    duo.append(el);
    const item = {
      f, t, el, k,
      obj: el.querySelector('.tk-obj'), sh: el.querySelector('.tk-sh'),
      grad: el.querySelector('.tk-sheen'), lbl: el.querySelector('.tk-lbl'),
      // состояние
      phase: 0, mode: 0,          // mode: 0 скрыт, 1 выходит/стоит, -1 уходит
      delay: 0, x: 0, y: 0, vx: 0, vy: 0, sc: M.scale0, vs: 0, rz: 0, vr: 0, rx: 0, ry: 0, vol: 0, op: 0,
      front: false, hover: false, w: 60, h: 60, slot: [0, 0], from: [0, 0], solved: false, placed: false,
      ph1: seed(t.id, 1) * 6.28, ph2: seed(t.id, 2) * 6.28, ph3: seed(t.id, 3) * 6.28,
      rest: (seed(t.id, 4) - 0.5) * 7, spin: seed(t.id, 5) > 0.5 ? 1 : -1,
      glow: hex(t.glow || '#ffffff')
    };
    f.tools.push(item);
    tools.push(item);
  }

  // ---------- силуэты: маленькие карты альфы портретов ----------
  const AW = 60, AH = 80;
  const alpha = { S: null, B: null };
  function alphaMap(side) {
    const img = (side === 'S' ? document.getElementById('st-hs') : document.getElementById('st-hb')).querySelector('img');
    const im = new Image();
    im.src = img.currentSrc || img.src;
    return im.decode().then(() => {
      const c = document.createElement('canvas'); c.width = AW; c.height = AH;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(im, 0, 0, AW, AH);
      const d = ctx.getImageData(0, 0, AW, AH).data, a = new Uint8Array(AW * AH);
      for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
      alpha[side] = a;
    });
  }
  // непрозрачен ли человек в точке экрана (учитывая срезы кадра)
  function solid(x, y) {
    for (const side of ['S', 'B']) {
      const a = alpha[side];
      if (!a) continue;
      const fr = S.frame(side);
      if (x < fr.x0 || x > fr.x1 || y < fr.y0 || y > fr.y1) continue;
      const u = (x - fr.fx) / fr.w, v = (y - fr.fy) / fr.h;
      const i = Math.floor(clamp(v, 0, 0.999) * AH) * AW + Math.floor(clamp(u, 0, 0.999) * AW);
      if (a[i] > 110) return true;
    }
    return false;
  }
  // перекрывает ли знак силуэт: 9 точек по прямоугольнику знака
  function overPerson(x, y, w, h) {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (solid(x + i * w * 0.42, y + j * h * 0.42)) return true;
    return false;
  }

  // на телефоне — только первые phoneCount иконок каждого (порядок как в config.js)
  const shown = (f) => (S.mob ? f.tools.filter((it) => it.k < M.phoneCount) : f.tools).sort((a, b) => a.k - b.k);

  // ---------- раскладка: где каждый знак стоит ----------
  let navH = 72;
  function unit(side) { const fr = S.frame(side); return S.EYE[side].d * fr.w; }
  // все иконки одного размера, как в Dock
  function sizeOf(it) {
    const w = S.mob ? clamp(M.iconM * clamp(S.W / 390, 0.85, 1.2), 34, 52) : clamp(M.icon * S.frame(it.f.side).h / 750, 48, 86);
    return [w, w];
  }
  function rects() {
    const sr = stage.getBoundingClientRect();
    return founders.map((f) => {
      const r = f.fig && f.fig.querySelector('figcaption').getBoundingClientRect();
      return r ? { l: r.left - sr.left - 16, t: r.top - sr.top - 14, r: r.right - sr.left + 16, b: r.bottom - sr.top + 14 } : null;
    }).filter(Boolean);
  }
  function solve(f) {
    if (!S.W || !S.EYE) return;
    navH = S.mob ? 64 : 76;
    const blocks = rects();
    const side = f.side, u = unit(side), [ex, ey] = S.eye(side);
    const placed = [];
    for (const it of shown(f)) {
      [it.w, it.h] = sizeOf(it);
      const pref = S.mob ? it.t.slotM : it.t.slot;
      let best = null;
      // спираль вокруг желаемой точки: первое свободное место
      for (let ring = 0; ring < 14 && !best; ring++) {
        const steps = ring === 0 ? 1 : 10;
        for (let s = 0; s < steps && !best; s++) {
          const a = s / steps * Math.PI * 2 + ring * 0.6;
          const x = ex + pref[0] * u + Math.cos(a) * ring * 0.28 * u;
          const y = ey + pref[1] * u + Math.sin(a) * ring * 0.28 * u;
          if (ok(it, x, y, blocks, placed)) best = [x, y];
        }
      }
      if (!best) best = [clamp(ex + pref[0] * u, it.w, S.W - it.w), clamp(ey + pref[1] * u, navH + it.h, S.H - it.h)];
      it.slot = [(best[0] - ex) / u, (best[1] - ey) / u];
      // на телефоне знаки стоят над головой — выходят из-за макушки, а не из-за плеча
      it.from = S.mob ? (it.t.fromM || [it.t.slotM[0] * 0.35, -1.1]) : it.t.from.slice();
      it.solved = true;
      placed.push({ x: best[0], y: best[1], r: Math.max(it.w, it.h) * 0.62 });
    }
  }
  function ok(it, x, y, blocks, placed) {
    const hw = it.w / 2 + 8, hh = it.h / 2 + 8;
    if (x - hw < 10 || x + hw > S.W - 10 || y - hh < navH || y + hh > S.H - 44) return false;
    for (const b of blocks) if (x + hw > b.l && x - hw < b.r && y + hh > b.t && y - hh < b.b) return false;
    for (const p of placed) if (Math.hypot(p.x - x, p.y - y) < p.r + Math.max(it.w, it.h) * 0.62) return false;
    return !overPerson(x, y, it.w + 10, it.h + 10);
  }

  // ---------- ввод ----------
  const mouse = { x: -1e4, y: -1e4, sx: 0, sy: 0, in: false };
  let inView = false;
  function zoneOf(x, y) {
    if (!S.named) return null;
    for (const f of founders) {
      const fr = S.frame(f.side);
      if (x >= fr.x0 && x <= fr.x1 && y >= fr.y0 && y <= fr.y1) return f;
      for (const it of f.tools) if (it.op > 0.2 && Math.hypot(it.x - x, it.y - y) < Math.max(it.w, it.h) * 0.8) return f;
    }
    return null;
  }
  function want(f, on, now) {
    if (on) {
      if (!f.want) { f.want = true; used = true; start(f); }
      f.offAt = 0;
      for (const g of founders) if (g !== f && g.want) { g.want = false; stop(g); }   // быстрое переключение
    } else if (f.want) {
      if (!f.offAt) f.offAt = now + M.leaveDelay;
    }
    wake();
  }
  function start(f) {
    solve(f);
    shown(f).forEach((it, i) => {
      if (it.mode !== 1) {
        // продолжаем с той же доли пути: при перебитом уходе знак разворачивается на месте
        it.phase = it.mode === -1 ? 1 - it.phase : 0;
        it.delay = it.mode === -1 ? 0 : i * M.stagger;
        if (it.mode === 0) placeAt(it, 0);
        it.mode = 1;
      }
    });
  }
  function stop(f) {
    f.offAt = 0;
    const n = f.tools.length;
    f.tools.forEach((it, i) => {
      if (it.mode === 1) {
        it.phase = 1 - it.phase;
        it.delay = (n - 1 - i) * M.stagger * 0.6;
        it.mode = -1;
        it.front = false;               // уходит за силуэт
      }
    });
  }
  function placeAt(it, e) { const p = enterPath(it, e); it.x = p[0]; it.y = p[1]; it.vx = it.vy = 0; it.sc = M.scale0; it.vs = 0; it.rz = it.spin * M.rot0; it.vr = 0; }

  stage.addEventListener('pointermove', (e) => {
    const r = stage.getBoundingClientRect();
    mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
    if (e.pointerType !== 'mouse') return;
    if (!mouse.in) { mouse.sx = mouse.x; mouse.sy = mouse.y; }
    mouse.in = true;
    const f = zoneOf(mouse.x, mouse.y), now = performance.now() / 1000;
    founders.forEach((g) => want(g, g === f, now));
  }, { passive: true });
  // после касания браузер шлёт pointerleave с типом touch — это не уход курсора
  stage.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'mouse') return; mouse.in = false; const now = performance.now() / 1000; founders.forEach((g) => want(g, false, now)); });
  // касание: короткое нажатие без сдвига; вертикальную прокрутку не трогаем
  let down = null;
  stage.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') down = { x: e.clientX, y: e.clientY, t: performance.now() }; }, { passive: true });
  stage.addEventListener('pointercancel', () => { down = null; });
  stage.addEventListener('pointerup', (e) => {
    if (!down || e.pointerType === 'mouse') return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t;
    down = null;
    if (moved > 10 || dt > 450) return;
    const r = stage.getBoundingClientRect();
    const f = zoneOf(e.clientX - r.left, e.clientY - r.top), now = performance.now() / 1000;
    founders.forEach((g) => { if (g === f) { if (g.want) { g.want = false; stop(g); } else want(g, true, now); } else if (g.want) { g.want = false; stop(g); } });
    wake();
  });
  // клавиатура: фокус на имени показывает инструменты
  for (const f of founders) {
    if (!f.fig) continue;
    f.fig.tabIndex = 0;
    f.fig.addEventListener('focus', () => want(f, true, performance.now() / 1000));
    f.fig.addEventListener('blur', () => { if (f.want) { f.want = false; stop(f); wake(); } });
  }

  // ---------- пути ----------
  // Выход: квадратичная дуга от точки за силуэтом к месту; изгиб — наружу, от лица.
  function bez(a, c, b, t) { const s = 1 - t; return [s * s * a[0] + 2 * s * t * c[0] + t * t * b[0], s * s * a[1] + 2 * s * t * c[1] + t * t * b[1]]; }
  function pts(it, back) {
    const side = it.f.side, u = unit(side), [ex, ey] = S.eye(side);
    const a = [ex + it.from[0] * u, ey + (it.from[1] + (back ? 0.45 : 0)) * u];
    const b = [ex + it.slot[0] * u, ey + it.slot[1] * u];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    // нормаль к хорде; выбираем ту, что дальше от точки глаз
    let nx = -dy / len, ny = dx / len;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    if ((mx + nx - ex) ** 2 + (my + ny - ey) ** 2 < (mx - nx - ex) ** 2 + (my - ny - ey) ** 2) { nx = -nx; ny = -ny; }
    const bow = back ? -0.18 : 0.42;   // уход — по низкой дуге с другой стороны
    return [a, [mx + nx * len * bow, my + ny * len * bow], b];
  }
  function enterPath(it, e) { const [a, c, b] = pts(it, false); return bez(a, c, b, e); }
  function exitPath(it, q) { const [a, c, b] = pts(it, true); return bez(b, c, a, q); }

  // ---------- кадр ----------
  let running = false, last = 0, t0 = performance.now() / 1000;
  function wake() { if (!running && inView) { running = true; last = 0; gsap.ticker.add(tick); } }
  function sleep() { if (running) { running = false; gsap.ticker.remove(tick); } }

  function tick() {
    const now = performance.now() / 1000;
    const dt = last ? Math.min(0.05, now - last) : 1 / 60;
    last = now;
    const time = now - t0;
    if (!S.named || !inView) founders.forEach((f) => { if (f.want) { f.want = false; stop(f); } });
    founders.forEach((f) => { if (f.want && f.offAt && now >= f.offAt) { f.want = false; stop(f); } });

    mouse.sx = lerp(mouse.sx, mouse.x, 1 - Math.pow(0.002, dt));
    mouse.sy = lerp(mouse.sy, mouse.y, 1 - Math.pow(0.002, dt));
    const W = S.W, H = S.H;
    let busy = false, lightN = 0, anyHover = false;
    S.lights.fill(0);

    for (const it of tools) {
      if (it.mode === 0) { if (it.op !== 0) { it.op = 0; it.el.style.opacity = '0'; it.el.classList.remove('on'); } continue; }
      busy = true;
      if (it.delay > 0) { it.delay -= dt; if (it.mode === 1 && it.phase === 0) { if (!it.placed) { placeAt(it, 0); it.placed = true; } continue; } }
      const dur = it.mode === 1 ? M.enter : M.exit;
      if (it.delay <= 0) it.phase = Math.min(1, it.phase + dt / dur);
      const f = it.f;
      let tx, ty, ts, tr, vol, op;
      if (it.mode === 1) {
        const e = inOut(it.phase);
        [tx, ty] = enterPath(it, e);
        // масштаб с лёгким перелётом в конце, поворот уходит в покой, объём набирается по мере выхода
        const bump = Math.sin(Math.PI * clamp((e - 0.42) / 0.58, 0, 1));
        ts = lerp(M.scale0, 1, outQuart(it.phase)) * (1 + (M.overshoot - 1) * bump);
        tr = lerp(it.spin * M.rot0, it.rest, outQuart(it.phase));
        vol = sm(0.12, 0.85, it.phase);
        op = sm(0, 0.2, it.phase);
        // парение после выхода: у каждого основателя свой характер (config: float)
        const fl = sm(0.75, 1, it.phase) * f.float.amp, sp = f.float.speed;
        tx += fl * 0.45 * Math.sin(time * sp * 1.3 + it.ph1);
        ty += fl * (0.62 * Math.sin(time * sp * 2.1 + it.ph2) + 0.38 * Math.sin(time * sp * 3.3 + it.ph3));
        tr += fl * 0.22 * Math.sin(time * sp * 1.7 + it.ph3);
      } else {
        const q = it.phase, e = q * q * (3 - 2 * q);
        [tx, ty] = exitPath(it, e);
        ts = lerp(1, M.scale0 * 0.9, e);
        tr = lerp(it.rest, -it.spin * M.rot0 * 0.7, e);
        vol = 1 - sm(0, 0.55, q);                        // при уходе сначала «сплющивается»
        op = 1 - sm(0.6, 1, q);
      }
      // параллакс слоя и магнит курсора — только когда знак стоит на месте
      const settled = it.mode === 1 ? sm(0.6, 1, it.phase) : 1 - sm(0, 0.3, it.phase);
      let rx = 0, ry = 0, hov = false;
      if (mouse.in && settled > 0) {
        const dx = mouse.sx - it.x, dy = mouse.sy - it.y, d = Math.hypot(dx, dy), size = Math.max(it.w, it.h);
        const near = Math.exp(-(d * d) / (9 * size * size));
        const gain = it.t.depth * (1 + 0.6 * near) * settled;
        tx += (mouse.sx / W - 0.5) * M.parallax * gain;
        ty += (mouse.sy / H - 0.5) * M.parallax * 0.7 * gain;
        const R = M.magnetRadius * size;
        if (d < R) { const k = M.magnet * Math.pow(1 - d / R, 2) * settled; tx += dx * k; ty += dy * k; }
        hov = it.mode === 1 && Math.hypot(mouse.x - it.x, mouse.y - it.y) < size * 0.6 && it.phase > 0.8;
        // знак поворачивается к курсору; под курсором — встаёт фронтально
        const turn = hov ? 0.15 : near * settled;
        ry = clamp(dx / size, -1.4, 1.4) * 10 * turn;
        rx = -clamp(dy / size, -1.4, 1.4) * 7 * turn;
      }
      if (hov) { ts *= M.hoverScale; tr *= 0.3; anyHover = true; }
      if (hov !== it.hover) { it.hover = hov; it.el.classList.toggle('hover', hov); }

      // пружины (полунеявный Эйлер): масса 1, жёсткость k, затухание c
      const { k, c } = M.spring;
      it.vx += (k * (tx - it.x) - c * it.vx) * dt; it.x += it.vx * dt;
      it.vy += (k * (ty - it.y) - c * it.vy) * dt; it.y += it.vy * dt;
      it.vs += (220 * (ts - it.sc) - 21 * it.vs) * dt; it.sc += it.vs * dt;
      it.vr += (120 * (tr - it.rz) - 17 * it.vr) * dt; it.rz += it.vr * dt;
      it.rx = lerp(it.rx, rx, 1 - Math.pow(0.004, dt));
      it.ry = lerp(it.ry, ry, 1 - Math.pow(0.004, dt));
      it.vol = lerp(it.vol, vol, 1 - Math.pow(0.01, dt));
      it.op = op;

      // за силуэтом, пока не вышел на свободное место
      if (it.mode === 1 && !it.front && it.phase > 0.35 && !overPerson(it.x, it.y, it.w * it.sc, it.h * it.sc)) it.front = true;

      // уход закончен
      if (it.mode === -1 && it.phase >= 1) {
        it.mode = 0; it.op = 0; it.front = false; it.placed = false; it.hover = false;
        it.el.style.opacity = '0'; it.el.classList.remove('on', 'hover', 'front');
        continue;
      }
      draw(it);
      // свет для шейдера портретов
      if (lightN < 6 && it.op > 0.02 && M.glow > 0) {
        const L = lightN * 4, C = lightN * 3;
        S.lights[L] = it.x; S.lights[L + 1] = it.y; S.lights[L + 2] = Math.max(it.w, it.h) * 1.7; S.lights[L + 3] = it.op * it.vol * M.glow * (it.hover ? 1.35 : 1);
        S.colors[C] = it.glow[0]; S.colors[C + 1] = it.glow[1]; S.colors[C + 2] = it.glow[2];
        lightN++;
      }
    }
    // подсказка: когда портреты разошлись и с ними ещё не взаимодействовали
    const showHint = S.named && !used;
    if (showHint !== hint._on) { hint._on = showHint; hint.classList.toggle('on', showHint); }
    if (anyHover !== stage._toolHover) { stage._toolHover = anyHover; stage.classList.toggle('tk-hover', anyHover); }
    if (!busy && !founders.some((f) => f.want)) sleep();
  }

  function draw(it) {
    const el = it.el;
    if (!el.classList.contains('on')) el.classList.add('on');
    el.classList.toggle('front', it.front);
    el.style.setProperty('--w', it.w.toFixed(1) + 'px');
    el.style.setProperty('--h', it.h.toFixed(1) + 'px');
    el.style.opacity = it.op.toFixed(3);
    el.style.transform = `translate3d(${(it.x - it.w / 2).toFixed(2)}px,${(it.y - it.h / 2).toFixed(2)}px,0)`;
    it.obj.style.transform = `perspective(${(it.w * 7).toFixed(0)}px) rotateX(${it.rx.toFixed(2)}deg) rotateY(${it.ry.toFixed(2)}deg) rotateZ(${it.rz.toFixed(2)}deg) scale(${it.sc.toFixed(4)})`;
    // блик скользит по стеклу иконки при повороте
    const g = 0.5 + it.ry / 40 - it.rx / 55;
    it.grad.setAttribute('gradientTransform', `translate(${(g - 0.5).toFixed(3)} ${(-(g - 0.5) * 0.6).toFixed(3)})`);
    // контактная тень: чем «выше» знак (глубина и объём), тем дальше и мягче
    const lift = it.t.depth * it.vol;
    it.sh.style.transform = `translate3d(${(1.5 * lift - it.ry * 0.2).toFixed(1)}px,${(it.w * 0.07 + 7 * lift + it.rx * 0.15).toFixed(1)}px,0) scale(${(it.sc * (0.9 + 0.04 * lift)).toFixed(3)}) rotate(${it.rz.toFixed(2)}deg)`;
    it.sh.style.opacity = (0.34 * it.vol * (1 - 0.2 * lift)).toFixed(3);
  }

  // ---------- жизненный цикл ----------
  const pin = stage.closest('.st-pin') || stage;
  new IntersectionObserver(([e]) => {
    inView = e.isIntersecting;
    if (inView) wake();
    else { founders.forEach((f) => { f.want = false; }); tools.forEach((it) => { it.mode = 0; it.op = 0; it.front = false; it.placed = false; it.el.style.opacity = '0'; it.el.classList.remove('on', 'hover', 'front'); }); S.lights.fill(0); sleep(); }
  }, { rootMargin: '0px' }).observe(pin);
  S.setListeners.push(() => { if (inView && (S.named || tools.some((it) => it.mode))) wake(); });
  S.layoutListeners.push(() => { for (const f of founders) if (f.want) solve(f); });

  const ready = Promise.all([
    ...founders.flatMap((f) => f.tools.length ? [] : CFG.founders[f.fi].tools.map((t, k) => build(f, t, k))),
    alphaMap('S'), alphaMap('B')
  ]).catch((e) => console.warn('Rebis tools', e));
  if (window.PENUMBRA_UI && window.PENUMBRA_UI.preparation) window.PENUMBRA_UI.preparation.push(ready);
})();
