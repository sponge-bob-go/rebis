/*
  Rebis — все работы.
  Огромные названия идут строками, каждая плывёт в свою сторону.
  Строка в центре экрана (или под курсором) становится чёрной, рядом появляется превью сайта:
  на компьютере оно летит за курсором и чуть наклоняется по ходу движения,
  на телефоне стоит справа от активной строки. Смена превью — шторкой снизу вверх.
  Нажатие на строку открывает сайт вживую.
*/
(() => {
  'use strict';
  const RM = document.documentElement.classList.contains('rm');
  const C = window.PENUMBRA || { cases: [] };
  const list = document.getElementById('nm-list');
  const sec = document.getElementById('index');
  if (!list || !sec) return;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const pad = (k) => String(k).padStart(2, '0');
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

  const n = document.getElementById('nm-n');
  if (n) n.textContent = C.cases.length;

  list.innerHTML = C.cases.map((c, i) => `
    <li class="nm-row">
      <button class="nm-b" type="button" data-i="${i}" aria-label="${c.title}: ${c.field}, ${c.city}. Открыть сайт вживую">
        <span class="nm-top" aria-hidden="true"><span class="nm-no">${pad(i + 1)}</span><span class="nm-fc">${c.field}, ${c.city}</span><span class="nm-go">Открыть сайт вживую</span></span>
        <span class="nm-line" aria-hidden="true"><span class="nm-t">${c.title}</span></span>
      </button>
    </li>`).join('');

  // превью: стопка снимков, активный открывается шторкой
  const pv = document.createElement('div');
  pv.className = 'nm-pv';
  pv.setAttribute('aria-hidden', 'true');
  pv.innerHTML = `<div class="nm-pv-in">${C.cases.map((c) => `<img alt="" decoding="async" data-src="img/cases/${c.slug}.webp">`).join('')}</div><p class="nm-pv-l"></p>`;
  sec.appendChild(pv);
  const pvIn = pv.querySelector('.nm-pv-in'), pvImgs = [...pv.querySelectorAll('img')], pvL = pv.querySelector('.nm-pv-l');

  const rows = [...list.querySelectorAll('.nm-row')].map((el, i) => ({ el, i, t: el.querySelector('.nm-t'), b: el.querySelector('.nm-b'), x: null, on: false, tw: 0 }));
  list.addEventListener('click', (e) => {
    const b = e.target.closest('.nm-b');
    if (b && window.PENUMBRA_UI) window.PENUMBRA_UI.openLive(C.cases[+b.dataset.i]);
  });

  if (RM) { rows.forEach((r) => r.el.classList.add('on')); pv.remove(); return; }

  // снимки грузим, когда секция близко
  const loadImgs = () => pvImgs.forEach((im) => { if (!im.src) im.src = im.dataset.src; });
  new IntersectionObserver((es, o) => { if (es.some((e) => e.isIntersecting)) { loadImgs(); o.disconnect(); } }, { rootMargin: '100% 0px' }).observe(sec);

  let W = 0, padX = 0;
  function layout() {
    W = list.clientWidth;
    padX = parseFloat(getComputedStyle(list).paddingLeft) || 0;
    rows.forEach((r) => { r.tw = r.t.getBoundingClientRect().width; r.x = null; });
  }

  // курсор
  const ptr = { x: 0, y: 0, in: false, t: 0 };
  if (fine) {
    list.addEventListener('pointermove', (e) => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.in = true; ptr.t = performance.now(); });
    list.addEventListener('pointerleave', () => { ptr.in = false; });
  }

  let active = -1, shown = -1, z = 1;
  const card = { x: null, y: null, vis: 0, rot: 0 };
  function setPreview(i) {
    if (i === shown) return;
    shown = i;
    if (i < 0) return;
    const im = pvImgs[i];
    if (!im.src) im.src = im.dataset.src;
    im.style.zIndex = ++z;
    im.classList.remove('in'); void im.offsetWidth; im.classList.add('in');
    pvL.textContent = `Нажмите, чтобы открыть ${C.cases[i].title} вживую`;
  }

  function frame() {
    const s = sec.getBoundingClientRect(), H = innerHeight;
    if (s.bottom < 0 || s.top > H) { if (card.vis > 0) { card.vis = 0; pv.style.opacity = '0'; } return; }
    let best = -1, bd = 1e9, hover = -1;
    // Сначала считываем геометрию, затем сдвигаем строки.
    const bounds = rows.map(row => row.el.getBoundingClientRect());
    const cw = pv.offsetWidth, ch = pv.offsetHeight;
    for (const r of rows) {
      const b = bounds[r.i];
      if (b.bottom < -100 || b.top > H + 100) continue;
      const cy = b.top + b.height * 0.62;
      const q = clamp(1 - cy / H, -0.2, 1.2);
      const over = Math.max(0, r.tw - (W - padX * 2));
      const amp = over + W * 0.08;
      const dir = r.i % 2 ? 1 : -1;
      // в центре экрана строка стоит ровно, выше и ниже уезжает в свою сторону
      const xs = dir * (q - 0.5) * amp;
      if (r.x === null || Math.abs(xs - r.x) > 0.2) { r.x = xs; r.t.style.transform = `translate3d(${xs.toFixed(1)}px,0,0)`; }
      const d = Math.abs(cy - H * 0.5);
      if (d < bd) { bd = d; best = r.i; }
      if (ptr.in && ptr.y >= b.top && ptr.y < b.bottom) hover = r.i;
    }
    if (bd > H * 0.24) best = -1;
    const want = hover >= 0 ? hover : best;
    if (want !== active) {
      active = want;
      rows.forEach((r) => { const on = r.i === active; if (on !== r.on) { r.on = on; r.el.classList.toggle('on', on); } });
      if (active >= 0) setPreview(active);
    }

    // превью: за курсором или у активной строки
    let tx, ty;
    if (ptr.in && hover >= 0) { tx = ptr.x + 28; ty = ptr.y - ch * 0.5; if (tx + cw > innerWidth - 12) tx = ptr.x - cw - 28; }
    else if (active >= 0) {
      const b = bounds[active];
      tx = innerWidth - cw - Math.max(16, innerWidth * 0.04);
      if (innerWidth < 821) {
        // на телефоне карточка не закрывает активное название: встаёт под строкой (или над ней у низа экрана)
        ty = b.bottom + 8;
        if (ty + ch > innerHeight - 12) ty = b.top - ch - 8;
      } else ty = b.top + b.height * 0.5 - ch * 0.5;
    }
    const visT = active >= 0 ? 1 : 0;
    card.vis = lerp(card.vis, visT, 0.14);
    if (tx !== undefined) {
      ty = clamp(ty, 12, H - ch - 12);
      if (card.x === null) { card.x = tx; card.y = ty; }
      const px = card.x;
      card.x = lerp(card.x, tx, 0.12); card.y = lerp(card.y, ty, 0.12);
      card.rot = lerp(card.rot, clamp((card.x - px) * 0.12, -7, 7), 0.15);
    }
    if (card.x !== null) {
      const sc = 0.86 + 0.14 * card.vis;
      pv.style.transform = `translate3d(${card.x.toFixed(1)}px,${card.y.toFixed(1)}px,0) rotate(${card.rot.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
      pv.style.opacity = card.vis.toFixed(3);
    }
  }
  layout();
  addEventListener('resize', layout);
  if (document.fonts) document.fonts.load('800 100px "C-Onest"', 'Аа').then(() => document.fonts.ready).then(layout);
  window.PENUMBRA_UI.watchSection(sec, frame);
})();
