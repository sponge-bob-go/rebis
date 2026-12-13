/*
  Rebis, мобильная версия — общие помощники.
  — наклон телефона (гироскоп): мягкий, сам подстраивается под то, как держат телефон;
    на iOS разрешение спрашивается по первому касанию;
  — тактильный отклик: navigator.vibrate на Android, «переключатель» на iOS 18+ (тихо ничего не делает там, где нельзя);
  — видимость блоков: каждый блок рисует кадры только пока он на экране.
*/
(() => {
  'use strict';
  const root = document.documentElement;
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (RM) root.classList.add('rm');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // ---------- Наклон ----------
  // x, y: −1…1 относительно «нейтрали». Нейтраль медленно (≈4 с) догоняет текущее положение,
  // поэтому неважно, как человек держит телефон: в покое значения возвращаются к нулю.
  const tilt = { x: 0, y: 0, vx: 0, vy: 0, on: false, need: false, energy: 0 };
  let rawX = 0, rawY = 0, nX = null, nY = null, lastT = performance.now();
  const subs = new Set();
  function onOrient(e) {
    if (e.beta == null || e.gamma == null) return;
    if (!tilt.on) { tilt.on = true; root.classList.add('has-tilt'); subs.forEach((f) => f('on')); }
    rawX = e.gamma; rawY = e.beta;
    if (nX === null) { nX = rawX; nY = rawY; }
    wake();
  }
  function stepTilt(dt) {
    if (!tilt.on || nX === null) return;
    const k = Math.min(1, dt / 4);
    nX += (rawX - nX) * k; nY += (rawY - nY) * k;
    const tx = clamp((rawX - nX) / 16, -1, 1), ty = clamp((rawY - nY) / 13, -1, 1);
    const a = Math.min(1, dt * 9);
    const px = tilt.x, py = tilt.y;
    tilt.x += (tx - tilt.x) * a; tilt.y += (ty - tilt.y) * a;
    tilt.vx = (tilt.x - px) / Math.max(dt, 1e-3); tilt.vy = (tilt.y - py) / Math.max(dt, 1e-3);
    // «энергия»: насколько сейчас вертят телефон (для бликов)
    tilt.energy = Math.max(tilt.energy * Math.exp(-dt * 2.5), Math.min(1, Math.hypot(tilt.vx, tilt.vy) * 0.6));
  }
  const needPerm = typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function';
  function listen() { addEventListener('deviceorientation', onOrient); }
  if (!RM) {
    if (needPerm) {
      tilt.need = true;
      const ask = () => {
        DeviceOrientationEvent.requestPermission().then((s) => { if (s === 'granted') listen(); }).catch(() => {});
        tilt.need = false;
        removeEventListener('touchend', ask, true); removeEventListener('click', ask, true);
      };
      addEventListener('touchend', ask, true); addEventListener('click', ask, true);
    } else if (typeof DeviceOrientationEvent !== 'undefined') listen();
  }

  // ---------- Тактильный отклик ----------
  let lab = null;
  function haptic(ms = 12) {
    try {
      if (navigator.vibrate) { navigator.vibrate(ms); return; }
      if (!lab) {
        lab = document.createElement('label');
        lab.setAttribute('aria-hidden', 'true');
        lab.style.cssText = 'position:fixed;left:-100px;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
        const i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1;
        lab.append(i); document.body.append(lab);
      }
      lab.click();
    } catch (e) { /* нет — значит нет */ }
  }

  // ---------- Общий кадровый цикл ----------
  // Блоки регистрируют frame(dt, t) → true, если им нужен следующий кадр. Цикл спит, когда никому не нужен.
  const users = new Set();
  let raf = 0;
  function loop(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    stepTilt(dt);
    let more = false;
    users.forEach((u) => { if (u.visible && u.frame(dt, now / 1000)) more = true; });
    if (more) wake();
  }
  function wake() { if (!raf) { lastT = Math.min(lastT, performance.now()); raf = requestAnimationFrame(loop); } }
  function register(el, frame) {
    const u = { visible: false, frame };
    users.add(u);
    new IntersectionObserver(([e]) => { u.visible = e.isIntersecting; if (u.visible) { lastT = performance.now(); wake(); } }, { rootMargin: '80px 0px' }).observe(el);
    return { wake };
  }
  document.addEventListener('visibilitychange', () => { lastT = performance.now(); });

  window.RB = { tilt, haptic, register, wake, RM, clamp, onTilt: (f) => subs.add(f) };
})();
