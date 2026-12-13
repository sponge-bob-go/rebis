/*
  Rebis, мобильная версия — «Как мы работаем»: затмение, которым управляет палец.
  Четыре этапа — четыре контакта полного солнечного затмения (как на компьютере):
    I   Разбираемся — Луна подходит и касается Солнца;
    II  Проектируем — частная фаза: свет холодеет, небо темнеет;
    III Делаем      — полная фаза: корона, звёзды;
    IV  Запускаем   — вспышка «бриллиантового кольца», свет возвращается.
  Луну тянут пальцем вбок (вертикальная прокрутка страницы не мешает). Около полной фазы ход замедлен,
  чтобы на неё легко было попасть. Если не трогать — Луна один раз проходит путь сама.
  Корона и звёзды рисуются один раз (canvas 2D) при раскладке; в кадре — только transform и opacity.
*/
(() => {
  'use strict';
  const { haptic, register, RM, clamp } = window.RB;
  const sec = document.querySelector('.ec');
  if (!sec) return;
  const $ = (s) => sec.querySelector(s);
  const scene = $('.ec-scene'), night = $('.ec-night'), cool = $('.ec-cool'), sun = $('.ec-sun'), moon = $('.ec-moon');
  const corona = $('.ec-corona'), stars = $('.ec-stars'), ring = $('.ec-ring'), svg = $('.ec-chart'), hint = $('.ec-hint');
  const items = [...sec.querySelectorAll('.ec-step')];
  const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  let W = 0, H = 0, R = 0, cx = 0, cy = 0;
  let q = 0.06, qT = 0.06, stage = -1, touched = false, demo = null, inView = false, totalHit = false, ringHit = false;
  const TOT = 0.08, KM = 1.1;   // половина «полной» зоны в ходе пальца; радиус Луны в радиусах Солнца
  // ход пальца q (0…1) → смещение Луны от центра Солнца (в радиусах), с замедлением около полной фазы
  const dOf = (q) => { const a = Math.abs(q - 0.5), s = Math.sign(q - 0.5) || 1; return s * (a < TOT ? a / TOT * (KM - 1) : (KM - 1) + (a - TOT) / (0.5 - TOT) * 2.6); };
  const STAGE_Q = [0.2, 0.36, 0.5, 0.66];

  function layout() {
    W = scene.clientWidth; H = scene.clientHeight;
    R = Math.min(W, H) * 0.19; cx = W / 2; cy = H * 0.48;
    const D = R * 2;
    Object.assign(sun.style, { width: D + 'px', height: D + 'px', left: cx - R + 'px', top: cy - R + 'px' });
    Object.assign(moon.style, { width: D * KM + 'px', height: D * KM + 'px', left: cx - R * KM + 'px', top: cy - R * KM + 'px' });
    paintCorona(); paintStars(); drawChart();
  }

  function paintCorona() {
    const dpr = Math.min(devicePixelRatio || 1, 2), S = Math.round(R * 7);
    corona.width = S * dpr; corona.height = S * dpr;
    Object.assign(corona.style, { width: S + 'px', height: S + 'px', left: cx - S / 2 + 'px', top: cy - S / 2 + 'px' });
    const g = corona.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const c = S / 2, lim = Math.min(R * 3.6, Math.min(cy, H - cy) - 2);   // всё гаснет до края сцены — без резкой границы
    // мягкое свечение
    let rg = g.createRadialGradient(c, c, R * 0.95, c, c, Math.min(R * 3.2, lim));
    rg.addColorStop(0, 'rgba(240,244,255,.95)'); rg.addColorStop(0.18, 'rgba(210,220,255,.45)'); rg.addColorStop(0.5, 'rgba(150,170,230,.12)'); rg.addColorStop(1, 'rgba(120,140,220,0)');
    g.fillStyle = rg; g.fillRect(0, 0, S, S);
    // лучи короны
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 140; i++) {
      const a = Math.random() * Math.PI * 2, len = Math.min(lim, R * (1.4 + Math.pow(Math.random(), 2.2) * 2.2)), w = 0.02 + Math.random() * 0.06;
      const grd = g.createRadialGradient(c, c, R, c, c, len);
      grd.addColorStop(0, `rgba(235,240,255,${0.08 + Math.random() * 0.1})`); grd.addColorStop(1, 'rgba(235,240,255,0)');
      g.fillStyle = grd; g.beginPath(); g.moveTo(c, c); g.arc(c, c, len, a - w, a + w); g.closePath(); g.fill();
    }
    // протуберанцы у края
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * Math.PI * 2, x = c + Math.cos(a) * R * 1.02, y = c + Math.sin(a) * R * 1.02, r = R * (0.04 + Math.random() * 0.06);
      const pg = g.createRadialGradient(x, y, 0, x, y, r * 2.2);
      pg.addColorStop(0, 'rgba(255,110,150,.9)'); pg.addColorStop(1, 'rgba(255,90,140,0)');
      g.fillStyle = pg; g.beginPath(); g.arc(x, y, r * 2.2, 0, Math.PI * 2); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  }
  function paintStars() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    stars.width = W * dpr; stars.height = H * dpr;
    const g = stars.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (let i = 0; i < 140; i++) {
      const x = Math.random() * W, y = Math.random() * H, r = Math.random() < 0.08 ? 1.3 : 0.5 + Math.random() * 0.6;
      g.fillStyle = `rgba(255,255,255,${0.35 + Math.random() * 0.6})`; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
  }
  // схема: путь Луны, контуры Луны в четырёх контактах и их номера (разностный режим: тёмные днём, светлые ночью)
  function drawChart() {
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const rm = R * KM;
    const at = (d) => cx + d * R;
    const cont = [-(1 + KM), -(KM - 1), KM - 1, 1 + KM];
    const roman = ['I', 'II', 'III', 'IV'];
    let s = `<line x1="0" y1="${cy}" x2="${W}" y2="${cy}" stroke-width=".8" stroke-dasharray="2 5"/>`;
    cont.forEach((d, i) => {
      const x = at(d);
      s += `<circle cx="${x}" cy="${cy}" r="${rm}" fill="none" stroke-width=".7" stroke-dasharray="${i === 1 || i === 2 ? '1 4' : '3 4'}" opacity=".7"/>`;
      s += `<line x1="${x}" y1="${cy - 6}" x2="${x}" y2="${cy + 6}" stroke-width="1"/>`;
      // II и III почти совпадают — подписи разводим в стороны от общей точки
      const inner = i === 1 || i === 2, ty = cy - rm - 14 - (inner ? 18 : 0);
      const tx = inner ? cx + (i === 1 ? -5 : 5) : x, anc = inner ? (i === 1 ? 'end' : 'start') : 'middle';
      s += `<text x="${tx}" y="${ty}" text-anchor="${anc}" font-size="13" font-family="Bodoni Moda, serif">${roman[i]}</text>`;
      if (inner && i === 1) s += `<text x="${cx}" y="${ty}" text-anchor="middle" font-size="13" font-family="Bodoni Moda, serif" opacity=".5">·</text>`;
    });
    s += `<circle cx="${cx}" cy="${cy}" r="${R * 1.55}" fill="none" stroke-width=".5" opacity=".5"/>`;
    svg.innerHTML = s;
  }

  // ---------- Палец ----------
  let drag = null;
  scene.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, q0: qT };
    touched = true; demo = null; hint.classList.add('is-off');
    scene.setPointerCapture && scene.setPointerCapture(e.pointerId);
    api.wake();
  });
  scene.addEventListener('pointermove', (e) => {
    if (!drag) return;
    qT = clamp(drag.q0 + (e.clientX - drag.x) / (W * 1.05), 0, 1);
    api.wake();
  });
  const end = () => { drag = null; };
  scene.addEventListener('pointerup', end); scene.addEventListener('pointercancel', end);
  items.forEach((li, i) => li.querySelector('button').addEventListener('click', () => { touched = true; demo = null; qT = STAGE_Q[i]; hint.classList.add('is-off'); api.wake(); }));

  // ---------- Демо, если не трогают ----------
  new IntersectionObserver(([e]) => {
    inView = e.intersectionRatio > 0.5;
    if (inView) api.wake();
    if (inView && !touched && !demo && !RM) setTimeout(() => { if (inView && !touched && !demo) demo = { t0: performance.now() / 1000 }; api.wake(); }, 900);
  }, { threshold: [0, 0.5] }).observe(scene);

  function setStage(i) {
    if (i === stage) return;
    stage = i;
    items.forEach((li, k) => {
      li.classList.toggle('is-on', k === i);
      li.querySelector('button').setAttribute('aria-expanded', k === i ? 'true' : 'false');
    });
  }

  function frame(dt, t) {
    if (demo) {
      // медленно до полной фазы, пауза, затем к четвёртому этапу
      const u = t - demo.t0;
      qT = u < 4 ? 0.04 + (0.5 - 0.04) * sm(0, 4, u) : u < 5.6 ? 0.5 : 0.5 + 0.2 * sm(5.6, 8, u);
      if (u > 8) demo = null;
    }
    q += (qT - q) * Math.min(1, dt * (drag ? 18 : 6));
    if (Math.abs(qT - q) < 1e-4) q = qT;
    const d = dOf(q), a = Math.abs(d);
    moon.style.transform = `translate3d(${(d * R).toFixed(2)}px,${(-d * R * 0.05).toFixed(2)}px,0)`;
    // покрытие: 1 — полная фаза
    const cov = 1 - clamp((a - (KM - 1)) / 2, 0, 1);
    const nt = Math.pow(cov, 5);
    night.style.opacity = nt.toFixed(3);
    cool.style.opacity = (sm(0.2, 0.9, cov) * (1 - nt) * 0.55).toFixed(3);
    stars.style.opacity = sm(0.92, 1, cov).toFixed(3);
    const cr = sm(0.955, 1, cov);
    corona.style.opacity = cr.toFixed(3);
    corona.style.transform = `scale(${(0.92 + cr * 0.08).toFixed(4)}) rotate(${(t * 1.5).toFixed(2)}deg)`;
    // бриллиантовое кольцо — у второго и третьего контактов
    const edge = Math.abs(a - (KM - 1));
    const fl = Math.exp(-Math.pow(edge / 0.05, 2)) * (a > 0.001 ? 1 : 0);
    ring.style.opacity = fl.toFixed(3);
    ring.style.transform = `translate3d(${(cx + (d < 0 ? R : -R)).toFixed(1)}px,${cy.toFixed(1)}px,0) translate(-50%,-50%) scale(${(0.6 + fl * 0.6).toFixed(3)})`;
    scene.dataset.nav = nt > 0.5 ? 'white' : 'ink';
    sec.classList.toggle('is-night', nt > 0.5);
    // этап
    const st = q < 0.25 ? 0 : a <= KM - 1 + 0.02 ? 2 : q < 0.5 ? 1 : 3;
    setStage(st);
    if (a <= KM - 1 + 0.02) { if (!totalHit) { totalHit = true; haptic(16); } } else totalHit = false;
    if (fl > 0.8) { if (!ringHit) { ringHit = true; haptic(10); } } else ringHit = false;
    return Math.abs(qT - q) > 1e-4 || !!demo || drag || (inView && cr > 0);
  }
  const api = register(sec, frame);

  let lw = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== lw) { lw = innerWidth; layout(); api.wake(); } });
  layout();
  setStage(0);
  if (RM) { qT = q = 0.5; }
})();
