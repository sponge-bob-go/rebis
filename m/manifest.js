/*
  Rebis, мобильная версия — манифест → бабочка → нырок в крыло → долина «Работы».
  Одна закреплённая сцена (position: sticky), один прогресс прокрутки p = 0…1, всё обратимо.
  Только DOM-слои и transform/opacity (плюс clip-path круга на короткой фазе раскрытия). Без WebGL.

    0–.16   строки манифеста проявляются, бабочка влетает и садится на точку после «встречи»;
    .16–.3  вторая фраза; бабочка сидит, изредка раскрывает крылья, наклон телефона её покачивает;
    .3–.47  бабочка взлетает, подлетает к камере, крылья раскрываются; текст уходит;
    .47–.62 камера ныряет в точку на левом крыле, проступают чешуйки;
    .56–.7  из этой точки кругом с радужной кромкой раскрывается долина;
    .66–1   камера опускается в долину: небо, холмы и кроны движутся с разной скоростью,
            заголовок «Работы» стоит между холмами и кронами.
*/
(() => {
  'use strict';
  const { tilt, haptic, register, RM, clamp } = window.RB;
  const sec = document.querySelector('.mf');
  if (!sec) return;
  const $ = (s) => sec.querySelector(s);
  const stage = $('.mf-stage');
  const lines = [...sec.querySelectorAll('.mf-text > span')];
  const close = $('.mf-close'), sign = $('.mf-sign'), dot = $('.mf-dot'), paper = $('.mf-paper');
  const bf = $('.bf'), wl = $('.bf-wl'), wr = $('.bf-wr');
  const scales = $('.mf-scales'), ring = $('.mf-ring');
  const land = $('.land'), lv = $('.land-valley'), lh = $('.land-hills'), lc = $('.land-canopy'), lt = $('.land-title'), lcopy = $('.land-copy');
  const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => 1 - Math.pow(1 - t, 3);

  if (RM) { sec.classList.add('is-static'); return; }

  let W = 0, H = 0, top0 = 0, span = 1, bw = 0, bh = 0, perch = { x: 0, y: 0 }, diag = 0;
  let p = 0, pt = 0, landed = 0, ticked = false;
  // точка на левом крыле, куда ныряет камера (доли размера бабочки)
  const WING = { x: 0.27, y: 0.34 };

  function layout() {
    W = stage.clientWidth; H = stage.clientHeight;
    diag = Math.hypot(W, H);
    const r = sec.getBoundingClientRect();
    top0 = r.top + scrollY; span = Math.max(1, sec.offsetHeight - H);
    bw = W * 0.36; bh = bw * (720 / 840);
    Object.assign(bf.style, { width: bw + 'px', height: bh + 'px' });
    // точка после «встречи»: тут бабочка садится (координаты внутри сцены)
    // (по offset-координатам: на них не влияют текущие сдвиги строк)
    let ox = 0, oy = 0, el = dot;
    while (el && el !== stage) { ox += el.offsetLeft; oy += el.offsetTop; el = el.offsetParent; }
    perch = { x: ox + dot.offsetWidth * 0.5 + 4, y: oy + dot.offsetHeight * 0.6 };
    // долина: картинка выше экрана, чтобы камере было куда опускаться
    const k = Math.max(W / 1672, (H * 1.3) / 941);
    const vw = 1672 * k, vh = 941 * k;
    for (const el of [lv, lh, lc]) el.style.width = vw + 'px';
    lv.style.height = vh + 'px';
    lh.style.top = (vh - vw * 320 / 1672) + 'px';
    lc.style.top = (vh - vw * 283 / 1672) + 'px';
    land.style.setProperty('--vx', ((W - vw) / 2) + 'px');
    land.style.setProperty('--vh', vh + 'px');
    pt = progress(); p = pt;
  }
  const progress = () => clamp((scrollY - top0) / span, 0, 1);

  // бабочка: anchor (доли её размера) ставим в точку экрана (sx, sy), масштаб s, поворот r
  function placeBf(sx, sy, s, r, ax, ay) {
    const c = Math.cos(r), si = Math.sin(r);
    const lx = ax * bw, ly = ay * bh;
    const tx = sx - s * (c * lx - si * ly), ty = sy - s * (si * lx + c * ly);
    bf.style.transform = `matrix(${(c * s).toFixed(5)},${(si * s).toFixed(5)},${(-si * s).toFixed(5)},${(c * s).toFixed(5)},${tx.toFixed(2)},${ty.toFixed(2)})`;
  }
  // крылья: 0 — раскрыты плоско, 1 — сложены
  function flapTo(f) {
    const a = (f * 78).toFixed(2);
    wl.style.transform = `rotateY(${a}deg)`;
    wr.style.transform = `rotateY(${-a}deg)`;
  }

  function frame(dt, t) {
    pt = progress();
    p += (pt - p) * Math.min(1, dt * 11);
    if (Math.abs(pt - p) < 1e-4) p = pt;
    const tx = tilt.x, ty = tilt.y;

    // ---- текст ----
    lines.forEach((el, i) => {
      const k = ease(sm(0.01 + i * 0.03, 0.08 + i * 0.03, p));
      el.style.opacity = (0.12 + 0.88 * k).toFixed(3);
      el.style.transform = `translate3d(0,${((1 - k) * 18).toFixed(2)}px,0)`;
    });
    const kc = ease(sm(0.17, 0.27, p));
    close.style.opacity = kc.toFixed(3); close.style.transform = `translate3d(0,${((1 - kc) * 16).toFixed(2)}px,0)`;
    sign.style.opacity = (kc * 0.7).toFixed(3);
    const out = sm(0.3, 0.42, p);
    paper.style.opacity = (1 - out).toFixed(3);
    paper.style.transform = `translate3d(0,${(-out * 40).toFixed(2)}px,0)`;
    paper.style.visibility = out >= 1 ? 'hidden' : '';

    // ---- бабочка ----
    const show = p < 0.66;
    bf.style.visibility = show ? '' : 'hidden';
    if (show) {
      let x, y, s, r, ax = 0.5, ay = lerp(0.62, 0.9, sm(0.1, 0.14, p) * (1 - sm(0.3, 0.36, p))), flap;
      const fast = (Math.sin(t * 26) * 0.5 + 0.5);
      // 1) влетает и садится на точку
      const a = ease(sm(0, 0.14, p));
      const fx = lerp(W * 1.15, perch.x, a), fy = lerp(H * 0.12, perch.y, a) - Math.sin(a * Math.PI) * H * 0.1;
      // 2) сидит: редко и медленно раскрывает крылья
      const rest = sm(0.12, 0.15, p);
      const breathe = Math.pow(Math.max(0, Math.sin(t * 0.9)), 6);
      x = fx + tx * 6 * rest; y = fy + ty * 4 * rest;
      s = lerp(0.8, 0.46, rest); r = lerp(-0.35, -0.12 + tx * 0.12, rest);
      flap = lerp(0.15 + fast * 0.75, 0.62 - breathe * 0.55, rest);
      // 3) взлёт и подлёт к камере
      const up = ease(sm(0.3, 0.47, p));
      if (up > 0) {
        const cx = W / 2, cy = H * 0.46;
        x = lerp(x, cx, up) + Math.sin(up * Math.PI) * W * 0.18; y = lerp(y, cy, up) - Math.sin(up * Math.PI) * H * 0.12;
        s = lerp(s, 2.1, up); r = lerp(r, 0, up);
        const fl = 0.2 + fast * 0.7;
        flap = up < 0.85 ? lerp(flap, fl, sm(0, 0.15, up)) : lerp(fl, 0, sm(0.85, 1, up));
      }
      // 4) нырок в крыло: точка крыла уходит в центр экрана, масштаб растёт
      const dive = sm(0.47, 0.64, p);
      if (dive > 0) {
        const z = Math.pow(dive, 2.2);
        ax = lerp(ax, WING.x, sm(0, 0.25, dive)); ay = lerp(ay, WING.y, sm(0, 0.25, dive));
        x = lerp(x, W / 2, sm(0, 0.3, dive)); y = lerp(y, H / 2, sm(0, 0.3, dive));
        s = s * Math.pow(18, z); flap = 0; r = 0;
      }
      placeBf(x + tx * 4, y + ty * 4, s, r, ax, ay);
      flapTo(clamp(flap, 0, 1));
      landed = rest;
    }

    // ---- чешуйки ----
    const sc = sm(0.58, 0.615, p) * (1 - sm(0.64, 0.7, p));
    scales.style.opacity = sc.toFixed(3);
    scales.style.visibility = sc > 0.001 ? 'visible' : 'hidden';
    if (sc > 0.001) scales.style.transform = `translate3d(${(tx * 10).toFixed(2)}px,${(ty * 10).toFixed(2)}px,0) scale(${(1 + sm(0.5, 0.7, p) * 0.35).toFixed(4)})`;

    // ---- раскрытие долины ----
    const rv = sm(0.56, 0.7, p);
    const R = Math.pow(rv, 1.6) * diag * 0.56;
    land.style.visibility = rv > 0 ? 'visible' : 'hidden';
    land.style.clipPath = rv >= 1 ? 'none' : `circle(${R.toFixed(1)}px at 50% 50%)`;
    ring.style.visibility = rv > 0 && rv < 1 ? 'visible' : 'hidden';
    ring.style.transform = `translate(-50%,-50%) scale(${(R / 100).toFixed(4)})`;
    ring.style.opacity = (sm(0, 0.08, rv) * (1 - sm(0.6, 1, rv))).toFixed(3);
    if (rv > 0.08 && !ticked) { ticked = true; haptic(10); } else if (rv === 0) ticked = false;

    // ---- спуск в долину ----
    if (rv > 0) {
      const d = ease(sm(0.62, 1, p));
      const vh = parseFloat(land.style.getPropertyValue('--vh')) || H * 1.3;
      const room = vh - H;
      // небо → долина: дальний слой медленно, ближние быстрее
      const yV = -room * d, yH = (1 - d) * H * 0.42, yC = (1 - d) * H * 0.85;
      const zoom = lerp(1.18, 1, sm(0.56, 0.9, p));
      lv.style.transform = `translate3d(${(tx * -6).toFixed(2)}px,${(yV + ty * -4).toFixed(2)}px,0) scale(${zoom.toFixed(4)})`;
      lh.style.transform = `translate3d(${(tx * -14).toFixed(2)}px,${(yV + yH + ty * -8).toFixed(2)}px,0)`;
      lc.style.transform = `translate3d(${(tx * -26).toFixed(2)}px,${(yV + yC + ty * -14).toFixed(2)}px,0)`;
      const kt = ease(sm(0.7, 0.9, p));
      lt.style.opacity = kt.toFixed(3);
      lt.style.transform = `translate3d(${(tx * -18).toFixed(2)}px,${((1 - d) * H * 0.55 + ty * -10).toFixed(2)}px,0)`;
      const kl = ease(sm(0.86, 0.98, p));
      lcopy.style.opacity = kl.toFixed(3);
      lcopy.style.transform = `translate3d(0,${((1 - kl) * 20).toFixed(2)}px,0)`;
    }
    return Math.abs(pt - p) > 1e-4 || (p > 0.1 && p < 0.47) || tilt.on;
  }

  const api = register(sec, frame);
  addEventListener('scroll', api.wake, { passive: true });
  let lw = innerWidth;
  const relayout = () => { layout(); api.wake(); };
  addEventListener('resize', () => { if (innerWidth !== lw) { lw = innerWidth; relayout(); } });
  addEventListener('load', relayout);
  if (document.fonts) document.fonts.ready.then(relayout);
  layout();
})();
