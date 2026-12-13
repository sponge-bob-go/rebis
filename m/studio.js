/*
  Rebis, мобильная версия — «Студия»: голографическая карточка «одно лицо на двоих».
  — Лицо: левая половина — Сергей, правая — Богдан, совмещены по линии глаз (как на компьютере).
    Когда карточка въезжает на экран, половины съезжаются и «защёлкиваются» по шву (лёгкий отклик).
  — Голография: радужная фольга, блёстки и блик — отдельные слои больше карточки, наклон их только сдвигает
    (transform), смешивание делает видеокарта. Без гироскопа карточку наклоняет палец, в покое она чуть покачивается.
  — Свайп вбок или нажатие переворачивает карточку на пружине; на обороте — инструменты основателей (js/config.js).
*/
(() => {
  'use strict';
  const { tilt, haptic, register, RM, clamp } = window.RB;
  const sec = document.querySelector('.st');
  if (!sec) return;
  const C = window.PENUMBRA || {};
  const card = sec.querySelector('.st-card'), inner = sec.querySelector('.st-in');
  const hS = sec.querySelector('.st-half-s'), hB = sec.querySelector('.st-half-b');
  const imS = hS.querySelector('img'), imB = hB.querySelector('img');
  const holo = sec.querySelectorAll('.st-holo'), glare = sec.querySelectorAll('.st-glare'), spark = sec.querySelectorAll('.st-spark');
  const tools = sec.querySelector('.st-tools');
  const EYE = { S: { x: 0.502, y: 0.330, d: 0.172 }, B: { x: 0.511, y: 0.366, d: 0.170 } };

  // ---------- Оборот: инструменты ----------
  const icon = (t) => {
    const bg = `linear-gradient(180deg,${t.bg[0]},${t.bg[1]})`;
    const s = Math.round((t.inset || 0.58) * 100);
    const mark = t.fg
      ? `<i class="st-ti" style="width:${s}%;height:${s}%;background:${t.fg};-webkit-mask:url(${t.src}) center/contain no-repeat;mask:url(${t.src}) center/contain no-repeat"></i>`
      : `<img class="st-ti" src="${t.src}" alt="" style="width:${s}%;height:${s}%" loading="lazy">`;
    return `<li class="st-tool"><span class="st-tb" style="background:${bg}">${mark}</span><span class="st-tl">${t.label}</span></li>`;
  };
  if (tools && C.founders) {
    tools.innerHTML = C.founders.map((f) => `
      <div class="st-col"><p class="st-who">${f.name}</p><ul>${f.tools.map(icon).join('')}</ul></div>`).join('');
  }

  // ---------- Лицо: совмещение по линии глаз ----------
  function layout() {
    const W = card.clientWidth, H = card.clientHeight;
    const wS = W * 1.42, wB = wS * (EYE.S.d / EYE.B.d), eyeY = H * 0.43;
    Object.assign(imS.style, { width: wS + 'px', left: (W / 2 - EYE.S.x * wS) + 'px', top: (eyeY - EYE.S.y * wS / 0.75) + 'px' });
    // правая половина начинается от шва: её картинка сдвинута на полкарточки влево
    Object.assign(imB.style, { width: wB + 'px', left: (-EYE.B.x * wB) + 'px', top: (eyeY - EYE.B.y * wB / 0.75) + 'px' });
  }

  // ---------- Переворот и наклон ----------
  let flip = 0, flipV = 0, flipT = 0, inView = false, merged = false;
  const pt = { x: 0, y: 0, on: false, t: -1e9 };
  let rx = 0, ry = 0, t0 = performance.now() / 1000;

  function setFlip(back) {
    flipT = back ? 1 : 0;
    card.setAttribute('aria-pressed', back ? 'true' : 'false');
    haptic(8);
    api.wake();
  }
  let sx = 0, sy = 0, st = 0, moved = false;
  card.addEventListener('touchstart', (e) => { const p = e.touches[0]; sx = p.clientX; sy = p.clientY; st = performance.now(); moved = false; follow(p); }, { passive: true });
  card.addEventListener('touchmove', (e) => { const p = e.touches[0]; if (Math.hypot(p.clientX - sx, p.clientY - sy) > 8) moved = true; follow(p); }, { passive: true });
  card.addEventListener('touchend', (e) => {
    const p = e.changedTouches[0], dx = p.clientX - sx, dy = p.clientY - sy;
    pt.on = false;
    // свайп вбок — переворот в сторону свайпа; короткое касание — тоже переворот
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) { flipV += Math.sign(dx) * 2; setFlip(flipT < 0.5); }
    else if (!moved && performance.now() - st < 300) setFlip(flipT < 0.5);
    e.preventDefault(); // без «клика» вдогонку
  });
  card.addEventListener('click', () => setFlip(flipT < 0.5)); // мышь и клавиатура
  card.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') follow(e); });
  card.addEventListener('pointerleave', () => { pt.on = false; });
  function follow(p) {
    const r = card.getBoundingClientRect();
    pt.x = clamp(((p.clientX - r.left) / r.width) * 2 - 1, -1, 1);
    pt.y = clamp(((p.clientY - r.top) / r.height) * 2 - 1, -1, 1);
    pt.on = true; pt.t = performance.now() / 1000;
    api.wake();
  }

  function frame(dt, t) {
    // источник наклона: палец → гироскоп → лёгкое покачивание
    let tx, ty;
    if (pt.on || t - pt.t < 0.4) { tx = pt.x; ty = pt.y; }
    else if (tilt.on) { tx = clamp(tilt.x * 1.4, -1, 1); ty = clamp(tilt.y * 1.4, -1, 1); }
    else { const a = (t - t0) * 0.7; tx = Math.sin(a) * 0.55; ty = Math.sin(a * 1.3 + 1) * 0.35; }
    rx += (tx - rx) * Math.min(1, dt * 8); ry += (ty - ry) * Math.min(1, dt * 8);
    // пружина переворота
    const k = 70, c = 11;
    flipV += ((flipT - flip) * k - flipV * c) * dt; flip += flipV * dt;
    const deg = flip * 180;
    inner.style.transform = `rotateY(${(deg + rx * 14).toFixed(2)}deg) rotateX(${(-ry * 11).toFixed(2)}deg)`;
    const back = Math.abs(((deg % 360) + 360) % 360 - 180) < 90;
    card.classList.toggle('is-back', back);
    // голография: слои больше карточки, наклон их сдвигает
    const hx = (rx * (back ? -1 : 1)) * 26, hy = ry * 20;
    holo.forEach((el) => { el.style.transform = `translate3d(${hx.toFixed(2)}%,${(hy * 0.6).toFixed(2)}%,0)`; });
    spark.forEach((el) => { el.style.transform = `translate3d(${(-hx * 0.35).toFixed(2)}%,${(-hy * 0.35).toFixed(2)}%,0)`; el.style.opacity = (0.18 + Math.min(0.62, Math.hypot(rx, ry) * 1.1)).toFixed(3); });
    glare.forEach((el) => { el.style.transform = `translate3d(${(rx * 32).toFixed(2)}%,${(ry * 32).toFixed(2)}%,0)`; });
    return inView && !RM;
  }
  const api = register(sec, frame);

  // ---------- Половины съезжаются, когда карточка на экране ----------
  new IntersectionObserver(([e]) => {
    inView = e.isIntersecting;
    if (inView) api.wake();
    if (e.intersectionRatio > 0.55 && !merged) {
      merged = true;
      card.classList.add('is-merged');
      if (!RM) setTimeout(() => haptic(14), 950);
    }
  }, { threshold: [0, 0.55] }).observe(card);

  const relayout = () => { layout(); api.wake(); };
  addEventListener('resize', relayout);
  layout();
})();
