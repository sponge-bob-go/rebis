/*
  Rebis, мобильная версия — «Все работы»: барабан названий и колода превью.
  — Название, которое проходит фокус-линию экрана (42 % высоты), заливается цветом, остальные — контуром.
    Смена строки — короткий «щелчок» (вибрация там, где она есть).
  — В углу экрана колода: на каждую смену строки сверху ложится карточка со скриншотом этого сайта,
    со своим поворотом; колода наклоняется за телефоном.
  — Нажатие на название или на колоду открывает сайт вживую (m/live.js) — окно вырастает из верхней карточки.
  Позиции строк кешируются при раскладке: в кадре никаких чтений геометрии, только scrollY.
*/
(() => {
  'use strict';
  const { tilt, haptic, register, RM } = window.RB;
  const sec = document.querySelector('.wk');
  if (!sec) return;
  const C = window.PENUMBRA || { cases: [] };
  const all = C.cases;
  const listEl = sec.querySelector('.wk-list'), deck = sec.querySelector('.wk-deck'), deckIn = sec.querySelector('.wk-deck-in');
  const label = sec.querySelector('.wk-deck-l');
  const pad = (n) => String(n).padStart(2, '0');
  sec.querySelector('.wk-n').textContent = all.length;

  listEl.innerHTML = all.map((c, i) => `
    <li class="wk-row">
      <button type="button" class="wk-b" data-i="${i}" aria-label="${c.title}: ${c.field}, ${c.city}. Открыть сайт вживую">
        <span class="wk-top" aria-hidden="true"><span>${pad(i + 1)}</span><span>${c.field}, ${c.city}</span></span>
        <span class="wk-t${c.title.split(' ').some((w) => w.length > 10) ? ' wk-long' : ''}" aria-hidden="true">${c.title}</span>
      </button>
    </li>`).join('');
  const rows = [...listEl.querySelectorAll('.wk-row')];

  // колода: три карточки по кругу, верхняя — текущая работа
  const POOL = 3;
  deckIn.innerHTML = Array.from({ length: POOL }, () => '<i class="wk-card"><img alt="" decoding="async"></i>').join('');
  const cards = [...deckIn.children].map((el) => ({ el, img: el.querySelector('img'), i: -1 }));
  let top = 0, z = 1;
  const src = (i) => `img/m/thumbs/${all[i].slug}.webp`;
  const preload = (i) => { if (i >= 0 && i < all.length) { const im = new Image(); im.src = src(i); } };

  let H = 0, focus = 0, offs = [], active = -1, shown = false;
  function layout() {
    H = innerHeight;
    offs = rows.map((r) => { const b = r.getBoundingClientRect(); return b.top + scrollY + b.height / 2; });
  }

  function deal(i) {
    top = (top + 1) % POOL;
    const c = cards[top];
    c.i = i; c.img.src = src(i);
    c.el.style.zIndex = ++z;
    const rot = ((i * 37) % 9 - 4) * 0.9 - 2;
    if (RM) { c.el.style.transform = `rotate(${rot}deg)`; c.el.style.opacity = 1; }
    else c.el.animate([
      { transform: `translate3d(34px,46px,0) rotate(${rot + 9}deg) scale(.92)`, opacity: 0 },
      { transform: `translate3d(0,0,0) rotate(${rot}deg) scale(1)`, opacity: 1 }
    ], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
    // старые карточки уходят вглубь колоды
    cards.forEach((o, k) => {
      if (k === top || o.i < 0) return;
      const age = (top - k + POOL) % POOL;
      o.el.animate([{ opacity: age === 1 ? 0.7 : 0 }], { duration: 400, fill: 'forwards' });
    });
    label.textContent = `${all[i].title} · ${all[i].city}`;
    preload(i + 1); preload(i - 1);
  }

  function setActive(i) {
    if (i === active) return;
    const first = active < 0;
    rows.forEach((r, k) => { r.classList.toggle('is-on', k === i); r.classList.toggle('is-near', Math.abs(k - i) === 1); });
    active = i;
    deal(i);
    if (!first) haptic(6);
  }

  function frame() {
    if (!offs.length) layout();
    const y = scrollY + H * 0.42;
    let best = 0, bd = 1e9;
    for (let k = 0; k < offs.length; k++) { const d = Math.abs(offs[k] - y); if (d < bd) { bd = d; best = k; } }
    setActive(best);
    // колода видна, пока список на экране
    const first = offs[0] - scrollY, last = offs[offs.length - 1] - scrollY;
    const vis = first < H * 0.8 && last > H * 0.15;
    if (vis !== shown) { shown = vis; deck.classList.toggle('is-in', vis); }
    deckIn.style.transform = `rotateY(${(tilt.x * 10).toFixed(2)}deg) rotateX(${(-tilt.y * 8).toFixed(2)}deg)`;
    return tilt.on;
  }
  const api = register(sec, frame);
  addEventListener('scroll', api.wake, { passive: true });

  function open(i, fromDeck) {
    const c = cards[top];
    const from = fromDeck || (c.i === i && shown) ? c.el : rows[i].querySelector('.wk-t');
    window.RBLive && window.RBLive.open(all[i], src(i), { from, shotY: 0 });
  }
  listEl.addEventListener('click', (e) => { const b = e.target.closest('.wk-b'); if (b) open(+b.dataset.i); });
  deck.addEventListener('click', () => { if (active >= 0) open(active, true); });

  let lw = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== lw) { lw = innerWidth; layout(); api.wake(); } });
  addEventListener('load', () => { layout(); api.wake(); });
  if (document.fonts) document.fonts.ready.then(() => { layout(); api.wake(); });
  // секции выше меняют высоту при загрузке картинок — пересчёт, когда список подъезжает
  new IntersectionObserver(([e]) => { if (e.isIntersecting) { layout(); api.wake(); } }, { rootMargin: '300px 0px' }).observe(sec);
})();
