/*
  Rebis, мобильная версия — первый экран.
  Портреты — обычные <img> (их рисует видеокарта бесплатно). Поверх — один прозрачный canvas 2D с плитками
  из атласа наших работ (img/atlas.webp, 16×16, отсортирован по яркости).

  — «Пятно» мозаики ведёт наклон телефона, палец или (пока нет ни того, ни другого) автопилот.
    Там, где прошло пятно, лицо собирается из плиток и потом медленно, вразнобой, возвращается в фото.
  — Объём: у каждой плитки своя глубина и своя «нормаль»: при наклоне плитки смещаются с разной скоростью,
    тень уходит от света, отдельные плитки вспыхивают бликом.
  — Долгое нажатие: короткое напряжение, затем волна разлёта — лица рассыпаются облаком (вибрация),
    облако тянется за пальцем и наклоном. Отпустили — каждая плитка возвращается на своей пружине.

  Плитки подкрашиваются под цвет лица один раз при запуске (спрайт), в кадре — только drawImage.
  Кадр рисуется, только пока экран виден и что-то движется.
*/
(() => {
  'use strict';
  const { tilt, haptic, register, RM, clamp } = window.RB;
  const stage = document.querySelector('.h');
  if (!stage) return;
  const canvas = stage.querySelector('.h-gl');
  const ctx = canvas.getContext('2d');
  const imS = stage.querySelector('.h-s'), imB = stage.querySelector('.h-b');
  const word = stage.querySelector('.h-word');
  const hint = stage.querySelector('.h-hint');
  const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // точка между зрачками в кадре портрета (доли ширины/высоты) и межзрачковое расстояние
  const EYE = { S: { x: 0.502, y: 0.330, d: 0.172 }, B: { x: 0.511, y: 0.366, d: 0.170 } };

  let W = 0, H = 0, DPR = 1, cell = 13;
  const F = { S: null, B: null };
  let atlas = null, ready = false;

  // ---------- Раскладка ----------
  function layout() {
    const r = stage.getBoundingClientRect();
    W = Math.round(r.width); H = Math.round(r.height);
    DPR = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    // портреты: крупно, низ кадра уходит за нижний край экрана
    const wS = clamp(W * 0.9, 260, H * 0.62), wB = wS * (EYE.S.d / EYE.B.d);
    const hS = wS / 0.75, hB = wB / 0.75;
    const gap = W * 0.245;
    const eyeY = Math.max(H * 0.5, H + 12 - (1 - EYE.S.y) * hS);
    F.S = { x: W / 2 - gap - EYE.S.x * wS, y: eyeY - EYE.S.y * hS, w: wS, h: hS };
    F.B = { x: W / 2 + gap - EYE.B.x * wB, y: eyeY - EYE.B.y * hB, w: wB, h: hB };
    for (const k of ['S', 'B']) {
      const f = F[k], im = k === 'S' ? imS : imB;
      Object.assign(im.style, { left: f.x + 'px', top: f.y + 'px', width: f.w + 'px', height: f.h + 'px' });
    }
    stage.style.setProperty('--eye', eyeY + 'px');
    cell = Math.round(clamp(wS * 0.43 / 11, 11, 16));
    if (ready) build();
  }

  // ---------- Плитки ----------
  // на ячейку: база, цвет и номер плитки атласа, глубина, «нормаль», шум кромки, и пружины разлёта
  let N = 0, bx, by, depth, nx, ny, noise, heat, m, lift, fade;
  let ox, oy, os, orr, vx, vy, vs, vr, tx, ty, ts, tr, kk, start, fwd;
  let sprite = null, T = 0, SC = 32;

  function sampleGrid(img, f) {
    // фото → сетка ячеек: средний цвет и прозрачность (4×4 выборки на ячейку)
    const cols = Math.ceil(f.w / cell), rows = Math.ceil(f.h / cell), q = 4;
    const c = document.createElement('canvas'); c.width = cols * q; c.height = rows * q;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, f.w / cell * q, f.h / cell * q);
    const d = x.getImageData(0, 0, cols * q, rows * q).data;
    const out = { cols, rows, a: new Float32Array(cols * rows), r: new Float32Array(cols * rows), g: new Float32Array(cols * rows), b: new Float32Array(cols * rows) };
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      let A = 0, R = 0, G = 0, B = 0;
      for (let v = 0; v < q; v++) for (let u = 0; u < q; u++) {
        const p = ((j * q + v) * cols * q + i * q + u) * 4, a = d[p + 3] / 255;
        A += a; R += d[p] * a; G += d[p + 1] * a; B += d[p + 2] * a;
      }
      const n = j * cols + i;
      out.a[n] = A / (q * q);
      if (A > 0) { out.r[n] = R / A; out.g[n] = G / A; out.b[n] = B / A; }
    }
    return out;
  }
  const alphaAt = (g, f, x, y) => {
    const i = Math.floor((x - f.x) / cell), j = Math.floor((y - f.y) / cell);
    return i < 0 || j < 0 || i >= g.cols || j >= g.rows ? 0 : g.a[j * g.cols + i];
  };

  function build() {
    const gS = sampleGrid(imS, F.S), gB = sampleGrid(imB, F.B);
    const list = [];
    // Сергей позади, Богдан впереди: там, где их кадры перекрываются, плитки Сергея под Богданом не нужны
    for (const [k, g] of [['S', gS], ['B', gB]]) {
      const f = F[k];
      for (let j = 0; j < g.rows; j++) for (let i = 0; i < g.cols; i++) {
        const n = j * g.cols + i;
        if (g.a[n] < 0.6) continue;
        const x = f.x + (i + 0.5) * cell, y = f.y + (j + 0.5) * cell;
        if (y - cell / 2 > H || y + cell / 2 < 0) continue;
        if (k === 'S' && alphaAt(gB, F.B, x, y) > 0.4) continue;
        list.push([x, y, g.r[n], g.g[n], g.b[n]]);
      }
    }
    N = list.length;
    const A = () => new Float32Array(N);
    bx = A(); by = A(); depth = A(); nx = A(); ny = A(); noise = A(); heat = A(); m = A(); lift = A(); fade = A();
    ox = A(); oy = A(); os = A(); orr = A(); vx = A(); vy = A(); vs = A(); vr = A(); tx = A(); ty = A(); ts = A(); tr = A(); kk = A(); start = A(); fwd = new Uint8Array(N);
    // спрайт: плитка атласа, подкрашенная под цвет своего места на лице
    T = Math.ceil(cell * DPR) + 2;
    SC = Math.ceil(Math.sqrt(N));
    sprite = document.createElement('canvas');
    sprite.width = SC * T; sprite.height = Math.ceil(N / SC) * T;
    const s = sprite.getContext('2d');
    const AT = atlas.naturalWidth / 16;
    list.forEach(([x, y, r, g, b], i) => {
      bx[i] = x; by[i] = y;
      depth[i] = 0.45 + Math.random() * 1.1;
      const a = Math.random() * Math.PI * 2; nx[i] = Math.cos(a); ny[i] = Math.sin(a);
      noise[i] = Math.random();
      fade[i] = 0.3 + Math.random() * 0.5;
      kk[i] = 30 + Math.random() * 70;
      const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      const k = clamp(Math.round(lum * 235 + 10 + (Math.random() - 0.5) * 46), 6, 250);
      const sx = (k % 16) * AT, sy = ((k / 16) | 0) * AT;
      const dx = (i % SC) * T, dy = ((i / SC) | 0) * T;
      s.globalCompositeOperation = 'source-over'; s.globalAlpha = 1;
      s.drawImage(atlas, sx + 2, sy + 2, AT - 4, AT - 4, dx, dy, T, T);
      // цвет лица поверх, сама плитка остаётся видна
      s.globalCompositeOperation = 'color'; s.globalAlpha = 0.62;
      s.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`; s.fillRect(dx, dy, T, T);
      s.globalCompositeOperation = 'source-over'; s.globalAlpha = 0.28;
      s.fillRect(dx, dy, T, T);
    });
    s.globalAlpha = 1;
  }

  // ---------- Ввод ----------
  const spot = { x: -1e3, y: -1e3, r: 0, on: 0 };
  const touch = { id: null, x: 0, y: 0, x0: 0, y0: 0, t0: 0, timer: 0, moved: false };
  const hold = { on: false, t: 0, x: 0, y: 0, k: 0, rel: false };
  let lastInput = -1e9, introT = -1, t = 0, everTilted = false, hoverT = -1e9;

  function local(e) { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function down(x, y) {
    Object.assign(touch, { x, y, x0: x, y0: y, t0: t, moved: false });
    lastInput = t;
    clearTimeout(touch.timer);
    touch.timer = setTimeout(() => { if (!touch.moved && touch.id !== null) explode(touch.x, touch.y); }, 380);
    api.wake();
  }
  function move(x, y) {
    touch.x = x; touch.y = y; lastInput = t;
    if (!hold.on && Math.hypot(x - touch.x0, y - touch.y0) > 10) { touch.moved = true; clearTimeout(touch.timer); }
    api.wake();
  }
  function up() {
    clearTimeout(touch.timer);
    // короткое касание без движения — вспышка мозаики в этой точке
    if (!hold.on && !touch.moved && t - touch.t0 < 0.35) burst(touch.x, touch.y);
    if (hold.on) release();
    touch.id = null; lastInput = t;
    api.wake();
  }
  stage.addEventListener('touchstart', (e) => {
    if (touch.id !== null || !ready) return;
    const p = e.changedTouches[0]; touch.id = p.identifier;
    down(...local(p));
  }, { passive: true });
  stage.addEventListener('touchmove', (e) => {
    const p = [...e.changedTouches].find((q) => q.identifier === touch.id);
    if (!p) return;
    if (hold.on) e.preventDefault(); // облако тянется за пальцем вместо прокрутки
    move(...local(p));
  }, { passive: false });
  const end = (e) => { if ([...e.changedTouches].some((q) => q.identifier === touch.id)) up(); };
  stage.addEventListener('touchend', end); stage.addEventListener('touchcancel', end);
  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  // мышь — чтобы мобильную версию можно было проверить и на компьютере
  stage.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || !ready) return; touch.id = 'm'; down(...local(e)); });
  stage.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; const [x, y] = local(e); if (touch.id === 'm') move(x, y); else { touch.x = x; touch.y = y; lastInput = t; hoverT = t; api.wake(); } });
  addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse' && touch.id === 'm') up(); });

  function burst(x, y) {
    for (let i = 0; i < N; i++) {
      const d = Math.hypot(bx[i] - x, by[i] - y) + noise[i] * 40;
      const f = sm(W * 0.3, W * 0.08, d);
      if (f > heat[i]) heat[i] = f;
      lift[i] = Math.max(lift[i], f);
    }
    haptic(8);
  }

  function explode(x, y) {
    hold.on = true; hold.t = t; hold.x = x; hold.y = y; hold.rel = false;
    stage.classList.add('is-cloud');
    haptic(18);
    const R = Math.max(W, H);
    for (let i = 0; i < N; i++) {
      let dx = bx[i] - x, dy = by[i] - y;
      const d = Math.hypot(dx, dy) || 1;
      dx /= d; dy /= d;
      const a = (Math.random() - 0.5) * 1.3, c = Math.cos(a), s = Math.sin(a);
      const ddx = dx * c - dy * s, ddy = dx * s + dy * c;
      const far = 30 + Math.pow(Math.random(), 1.6) * R * 0.5 + d * 0.25;
      fwd[i] = Math.random() < 0.14 ? 1 : 0;
      tx[i] = ddx * far; ty[i] = ddy * far - 40 * Math.random();
      ts[i] = fwd[i] ? 0.9 + Math.random() * 1.6 : Math.random() * 0.5 - 0.15;
      tr[i] = (Math.random() - 0.5) * (fwd[i] ? 2.4 : 1.4);
      // волна разлёта: дальние плитки трогаются позже
      start[i] = t + 0.14 + d / 1100;
      heat[i] = 1;
    }
  }
  function release() {
    hold.on = false; hold.rel = true;
    stage.classList.remove('is-cloud');
    for (let i = 0; i < N; i++) { tx[i] = 0; ty[i] = 0; ts[i] = 0; tr[i] = 0; heat[i] = 1; lift[i] = 0.6; kk[i] = 34 + Math.random() * 60; }
    setTimeout(() => haptic(10), 520);
  }

  // ---------- Кадр ----------
  function frame(dt, now) {
    if (!ready) return false;
    t = now;
    if (introT < 0) introT = t;
    if (tilt.on && Math.abs(tilt.x) + Math.abs(tilt.y) > 0.15) everTilted = true;

    // откуда пятно: палец → наклон → вступление → автопилот
    const it = t - introT;
    let sx = -1e3, sy = -1e3, sr = W * 0.2, son = 0;
    const eyeY = parseFloat(stage.style.getPropertyValue('--eye')) || H * 0.6;
    if ((touch.id !== null || t - hoverT < 0.6) && !hold.on) { sx = touch.x; sy = touch.y; son = 1; sr = W * 0.17; }
    else if (t - lastInput < 1.2 && it > 2.2) { /* сразу после касания пятно не перехватываем */ }
    else if (it < 2.2 && !RM) {
      // вступление: волна проходит слева направо по линии глаз
      const p = sm(0.35, 2.1, it);
      sx = -W * 0.15 + p * W * 1.3; sy = eyeY + Math.sin(p * Math.PI * 2) * H * 0.05; son = 1; sr = W * 0.24;
    } else if (tilt.on) {
      const k = Math.min(1, Math.hypot(tilt.x, tilt.y) * 2.2);
      sx = W / 2 + tilt.x * W * 0.55; sy = eyeY + tilt.y * H * 0.28; son = k; sr = W * 0.2;
    } else if (t - lastInput > 3.5 && !RM) {
      // автопилот: пятно бродит по лицам, пока нет ни наклона, ни пальца
      const a = (t - introT) * 0.42;
      sx = W / 2 + Math.sin(a) * W * 0.36; sy = eyeY + Math.sin(a * 1.7 + 1) * H * 0.12; son = 0.85; sr = W * 0.18;
    }
    spot.x += (sx - spot.x) * Math.min(1, dt * (spot.on > 0 ? 14 : 100));
    spot.y += (sy - spot.y) * Math.min(1, dt * (spot.on > 0 ? 14 : 100));
    spot.on = son; spot.r = sr;

    // параллакс слоёв от наклона (DOM, только transform)
    const px = tilt.x, py = tilt.y;
    word.style.transform = `translate3d(${(-px * 10).toFixed(2)}px,${(-py * 6).toFixed(2)}px,0)`;
    imS.style.transform = `translate3d(${(px * 4).toFixed(2)}px,${(py * 3).toFixed(2)}px,0)`;
    imB.style.transform = `translate3d(${(px * 5.5).toFixed(2)}px,${(py * 3.5).toFixed(2)}px,0)`;

    // поле: нагрев от пятна, медленное остывание вразнобой
    let active = 0;
    const r0 = spot.r, r1 = spot.r * 0.35, cloud = hold.on || hold.rel;
    for (let i = 0; i < N; i++) {
      if (spot.on > 0) {
        const d = Math.hypot(bx[i] - spot.x, by[i] - spot.y) + (noise[i] - 0.5) * r0 * 0.55;
        const f = sm(r0, r1, d) * spot.on;
        if (f > heat[i]) heat[i] = f;
        lift[i] += (f - lift[i]) * Math.min(1, dt * 10);
      } else lift[i] += (0 - lift[i]) * Math.min(1, dt * 4);
      if (!hold.on) heat[i] = Math.max(0, heat[i] - dt * fade[i] * (cloud ? 0.35 : 1));
      const target = hold.on ? 1 : sm(0, 0.55, heat[i]);
      m[i] += (target - m[i]) * Math.min(1, dt * (target > m[i] ? 12 : 5));

      // пружины разлёта
      if (cloud) {
        const live = !hold.on || t >= start[i];
        const gx = live ? tx[i] + (hold.on ? (touch.x - hold.x) * depth[i] * 0.6 + px * depth[i] * 60 : 0) : 0;
        const gy = live ? ty[i] + (hold.on ? (touch.y - hold.y) * depth[i] * 0.6 + py * depth[i] * 60 : 0) : 0;
        const gs = live ? ts[i] : (hold.on && t > hold.t ? -0.18 * sm(0, 0.14, t - hold.t) : 0); // напряжение перед разлётом
        const gr = live ? tr[i] : 0;
        const k = kk[i], c = 2 * Math.sqrt(k) * 0.62;
        vx[i] += ((gx - ox[i]) * k - vx[i] * c) * dt; ox[i] += vx[i] * dt;
        vy[i] += ((gy - oy[i]) * k - vy[i] * c) * dt; oy[i] += vy[i] * dt;
        vs[i] += ((gs - os[i]) * k - vs[i] * c) * dt; os[i] += vs[i] * dt;
        vr[i] += ((gr - orr[i]) * k - vr[i] * c) * dt; orr[i] += vr[i] * dt;
      }
      if (m[i] > 0.01) active++;
    }
    if (hold.rel) {
      let e = 0;
      for (let i = 0; i < N; i++) e += Math.abs(ox[i]) + Math.abs(oy[i]) + Math.abs(vx[i]) + Math.abs(vy[i]);
      if (e / Math.max(1, N) < 0.05) { hold.rel = false; ox.fill(0); oy.fill(0); os.fill(0); orr.fill(0); vx.fill(0); vy.fill(0); vs.fill(0); vr.fill(0); }
    }

    draw(px, py);
    if (hint && (everTilted || lastInput > 0)) hint.classList.add('is-b');
    return active > 0 || spot.on > 0 || hold.on || hold.rel || it < 2.4 || tilt.on;
  }

  function draw(px, py) {
    const d = DPR, c = cell;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!N) return;
    const cloud = hold.on || hold.rel;
    // свет: по умолчанию сверху слева, наклон его переносит
    const shx = 1.5 + px * 5, shy = 2.5 + py * 5;
    // 1) тени (в облаке их не видно — не рисуем)
    ctx.fillStyle = '#000';
    for (let i = 0; i < (cloud ? 0 : N); i++) {
      const mi = m[i]; if (mi < 0.02) continue;
      const L = lift[i], s = mi * (1 + 0.16 * L + os[i]);
      const z = 0.3 + L * 1.6 + (cloud ? Math.min(2.2, Math.abs(os[i]) * 1.5 + 0.4) : 0);
      const w = c * s;
      const x = bx[i] + ox[i] + px * depth[i] * 3 * mi + shx * z, y = by[i] + oy[i] + py * depth[i] * 3 * mi + shy * z;
      ctx.globalAlpha = (cloud ? 0.07 : Math.min(0.3, 0.1 + 0.14 * L)) * mi;
      ctx.fillRect((x - w / 2) * d, (y - w / 2) * d, w * d, w * d);
    }
    // 2) плитки (вынесенные вперёд — последними)
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < N; i++) {
        const mi = m[i]; if (mi < 0.02) continue;
        if (cloud && fwd[i] !== pass) continue;
        if (!cloud && pass === 1) continue;
        const L = lift[i], s = mi * (1 + 0.16 * L + os[i]);
        const w = c * s;
        const x = bx[i] + ox[i] + px * depth[i] * 3 * mi - L * 1.5, y = by[i] + oy[i] + py * depth[i] * 3 * mi - L * 2.5;
        ctx.globalAlpha = Math.min(1, mi * 1.6);
        const sx = (i % SC) * T + 1, sy = ((i / SC) | 0) * T + 1;
        if (Math.abs(orr[i]) > 0.01) {
          const co = Math.cos(orr[i]), si = Math.sin(orr[i]);
          ctx.setTransform(co * d, si * d, -si * d, co * d, x * d, y * d);
          ctx.drawImage(sprite, sx, sy, T - 2, T - 2, -w / 2, -w / 2, w, w);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
        } else ctx.drawImage(sprite, sx, sy, T - 2, T - 2, (x - w / 2) * d, (y - w / 2) * d, w * d, w * d);
      }
    }
    // 3) блики: плитки, «нормаль» которых смотрит на свет, вспыхивают; на кромке — радужный перелив
    const e = 0.35 + tilt.energy * 0.9;
    for (let i = 0; i < N; i++) {
      const mi = m[i]; if (mi < 0.05) continue;
      const g = Math.max(0, nx[i] * px + ny[i] * py) ** 2 * e + lift[i] * 0.12;
      const edge = cloud ? 0 : mi * (1 - mi) * 4;
      if (g < 0.04 && edge < 0.15) continue;
      const L = lift[i], s = mi * (1 + 0.16 * L + os[i]), w = c * s;
      const x = bx[i] + ox[i] + px * depth[i] * 3 * mi - L * 1.5, y = by[i] + oy[i] + py * depth[i] * 3 * mi - L * 2.5;
      if (Math.abs(orr[i]) > 0.01) continue;
      if (g >= 0.04) { ctx.globalAlpha = Math.min(0.55, g) * mi; ctx.fillStyle = '#fff'; ctx.fillRect((x - w / 2) * d, (y - w / 2) * d, w * d, w * d); }
      if (edge >= 0.15) {
        ctx.globalAlpha = edge * 0.16;
        ctx.fillStyle = `hsl(${((bx[i] + by[i]) * 0.9 + t * 90) % 360},90%,62%)`;
        ctx.fillRect((x - w / 2) * d, (y - w / 2) * d, w * d, w * d);
      }
    }
    ctx.globalAlpha = 1;
  }

  const api = register(stage, frame);

  // ---------- Запуск ----------
  const load = (src) => new Promise((res) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  const decoded = (im) => (im.complete && im.naturalWidth ? Promise.resolve() : new Promise((r) => { im.onload = r; im.onerror = r; }));
  layout();
  Promise.all([decoded(imS), decoded(imB), document.fonts ? document.fonts.ready : null]).then(() => {
    stage.classList.add('is-in');
    return load('img/atlas.webp');
  }).then((a) => {
    if (!a || RM) return;
    atlas = a;
    // дать портретам проявиться, затем запустить мозаику
    setTimeout(() => { ready = true; build(); introT = -1; api.wake(); }, 700);
  });
  let lw = innerWidth, lh = innerHeight;
  addEventListener('resize', () => {
    // на iOS высота меняется от адресной строки — это не повод перестраивать сцену
    if (innerWidth === lw && Math.abs(innerHeight - lh) < 120) return;
    lw = innerWidth; lh = innerHeight; layout(); api.wake();
  });
})();
