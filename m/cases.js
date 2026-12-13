/*
  Rebis, мобильная версия — пять кейсов как истории.
  — Горизонтальная лента на нативном scroll-snap: прокрутку ведёт браузер, без JS.
  — Сверху полоски прогресса; истории листаются сами (9 с), касание — пауза, вне экрана — пауза.
  — В карточке окно с мобильной версией сайта клиента: скриншот сам медленно прокручивается,
    окно наклоняется за телефоном, по стеклу идёт блик.
  — Первое появление кейса: обложка на весь экран в его стиле схлопывается в окно (у каждого кейса своя).
  — При свайпе слои карточки движутся с разной скоростью.
  — «Открыть сайт вживую» и нажатие на окно открывают живой сайт (js: m/live.js) с того же места.
*/
(() => {
  'use strict';
  const { tilt, register, RM, clamp } = window.RB;
  const sec = document.querySelector('.cs');
  if (!sec) return;
  const C = window.PENUMBRA || { cases: [] };
  const list = C.cases.filter((c) => c.featured);
  const N = list.length;
  const track = sec.querySelector('.cs-track'), bars = sec.querySelector('.cs-bars');
  const pad = (n) => String(n).padStart(2, '0');
  const letters = (t) => [...t].map((ch, i) => `<span style="--i:${i}">${ch === ' ' ? '&nbsp;' : ch}</span>`).join('');
  const DUR = 9;

  // особенности каждого кейса: тон карточки, шрифт названия, обложка
  const LOOK = {
    morpho: { tone: 'white', url: 'morpho.app', cover: '<img class="cv-bg" src="cases/morpho/assets/art/morpho-valley.webp" alt="" decoding="async"><i class="cv-dim"></i>' },
    versana: { tone: 'ink', coverTone: 'white', url: 'versana.ru', cover: '<i class="cv-ln cv-ln1"></i><i class="cv-ln cv-ln2"></i><i class="cv-ln cv-ln3"></i><i class="cv-ln cv-ln4"></i><i class="cv-arc"></i>' },
    sds: { tone: 'white', coverTone: 'ink', url: 'sds-dance.ru', cover: '<p class="cv-run"><span>SDS · SDS · SDS · SDS · SDS · SDS · </span><span>SDS · SDS · SDS · SDS · SDS · SDS · </span></p><p class="cv-run cv-run2"><span>БОЛЬШЕ ЧЕМ ТАНЦЫ · БОЛЬШЕ ЧЕМ ТАНЦЫ · </span><span>БОЛЬШЕ ЧЕМ ТАНЦЫ · БОЛЬШЕ ЧЕМ ТАНЦЫ · </span></p>' },
    'calypso-studio': { tone: 'ink', coverTone: 'ink', url: 'calypso.studio', cover: '<img class="cv-bg" src="img/m/calypso-cover.webp" alt="" decoding="async">' },
    'tandem-site': { tone: 'white', url: 'tandem-nails.ru', cover: '<i class="cv-sheen"></i>' }
  };

  bars.innerHTML = list.map((c, i) => `<button type="button" class="cs-bar" aria-label="Кейс ${i + 1}: ${c.title}"><i></i></button>`).join('');
  track.innerHTML = list.map((c, i) => {
    const L = LOOK[c.slug] || { tone: c.theme === 'dark' ? 'white' : 'ink', url: '', cover: '' };
    return `
    <article class="cs-card cs-${c.slug}" data-nav="${L.coverTone || L.tone}" data-tone="${L.tone}" style="--bg:${c.bg}" aria-label="${c.title}">
      <div class="cs-head">
        <div class="cs-row"><p class="cs-idx"><span>${pad(i + 1)}</span><i></i><span>${pad(N)}</span></p><p class="cs-field">${c.field} · ${c.city}</p></div>
        <h3 class="cs-title">${c.title}</h3>
      </div>
      <div class="cs-win">
        <button type="button" class="cs-screen" aria-label="Открыть сайт ${c.title} вживую">
          <img class="cs-shot" alt="" decoding="async" data-src="img/cases/full/${c.slug}-m.webp">
          <i class="cs-glare" aria-hidden="true"></i>
        </button>
      </div>
      <div class="cs-foot">
        <p class="cs-note">${c.note || ''}</p>
        <button type="button" class="cs-open"><span>Открыть сайт вживую</span><i aria-hidden="true">↗</i></button>
      </div>
      <div class="cs-cover" aria-hidden="true">
        ${RM ? '' : L.cover}
        <p class="cv-t">${letters(c.title)}</p>
        <p class="cv-k"><span>Кейс ${pad(i + 1)}</span><span>${c.field}</span></p>
      </div>
    </article>`;
  }).join('');

  const cards = [...track.children];
  const parts = cards.map((el) => ({
    el, head: el.querySelector('.cs-head'), win: el.querySelector('.cs-win'), foot: el.querySelector('.cs-foot'),
    screen: el.querySelector('.cs-screen'), shot: el.querySelector('.cs-shot'), glare: el.querySelector('.cs-glare'), cover: el.querySelector('.cs-cover'),
    played: false, y: 0, dist: 0, loaded: false
  }));
  const fills = [...bars.querySelectorAll('i')];

  let W = 0, active = 0, visible = false, held = false, liveOpen = false, pos = 0;

  // ---------- Геометрия окна для схлопывания обложки ----------
  function layout() {
    W = track.clientWidth;
    parts.forEach((p) => {
      const c = p.el.getBoundingClientRect(), w = p.win.getBoundingClientRect();
      const x = c.left; // карточки сдвинуты лентой: считаем от левого края карточки
      p.el.style.setProperty('--wt', (w.top - c.top) + 'px');
      p.el.style.setProperty('--wb', (c.bottom - w.bottom) + 'px');
      p.el.style.setProperty('--wl', (w.left - x) + 'px');
      p.el.style.setProperty('--wr', (c.right - w.right) + 'px');
      p.dist = 0;
    });
  }

  // ---------- Ленивая загрузка скриншотов: текущий и соседи ----------
  function ensure(i) {
    const p = parts[i];
    if (!p || p.loaded) return;
    p.loaded = true;
    p.shot.src = p.shot.dataset.src;
  }

  // ---------- Автопрокрутка скриншота ----------
  // за историю окно проезжает примерно три экрана сайта; дальше — медленно обратно
  function stepShot(p, dt, on) {
    if (!p.shot.naturalHeight) return;
    const h = p.shot.offsetHeight, wh = p.screen.clientHeight;
    const max = Math.min(h - wh, wh * 3.2);
    if (!p.dist) p.dist = max;
    if (on) p.y = Math.min(max, p.y + dt * max / (DUR - 1.6));
    p.shot.style.transform = `translate3d(0,${(-p.y).toFixed(1)}px,0)`;
  }

  // ---------- Активная история ----------
  function setActive(i, force) {
    i = clamp(i, 0, N - 1);
    if (i === active && !force) return;
    active = i;
    ensure(i); ensure(i + 1); ensure(i - 1);
    fills.forEach((f, k) => {
      f.classList.remove('is-run');
      f.style.transform = k < i ? 'scaleX(1)' : 'scaleX(0)';
    });
    const f = fills[i];
    void f.offsetWidth; // перезапуск анимации полоски
    f.style.transform = '';
    f.classList.add('is-run');
    parts[i].y = 0;
    play(i);
    sec.dataset.tone = cards[i].dataset.nav;
    sync();
  }
  function play(i) {
    const p = parts[i];
    if (p.played || !visible) return;
    p.played = true;
    if (RM) { p.el.classList.add('is-shut', 'is-gone'); p.el.dataset.nav = p.el.dataset.tone; return; }
    p.el.classList.add('is-on');
    setTimeout(() => p.el.classList.add('is-shut'), 900);
    setTimeout(() => { p.el.classList.add('is-gone'); p.el.dataset.nav = p.el.dataset.tone; if (i === active) sec.dataset.tone = p.el.dataset.tone; if (window.RBNav) window.RBNav.check(); }, 1750);
    p.y = 0; p.hold = 1.9; // скриншот трогается, когда окно открылось
  }
  function sync() {
    const paused = !visible || held || liveOpen;
    sec.classList.toggle('is-paused', paused);
    if (!paused) play(active);
  }
  fills.forEach((f, i) => f.addEventListener('animationend', () => {
    if (i !== active) return;
    if (active < N - 1) go(active + 1);
  }));
  function go(i) {
    track.scrollTo({ left: i * W, behavior: RM ? 'auto' : 'smooth' });
  }
  [...bars.children].forEach((b, i) => b.addEventListener('click', () => go(i)));

  // ---------- Прокрутка ленты ----------
  track.addEventListener('scroll', () => {
    pos = track.scrollLeft / Math.max(1, W);
    const i = Math.round(pos);
    if (Math.abs(pos - i) < 0.02) setActive(i); // история сменилась, когда карточка встала
    if (window.RBNav) window.RBNav.check();
    api.wake();
  }, { passive: true });
  track.addEventListener('touchstart', () => { held = true; sync(); }, { passive: true });
  const release = () => { held = false; sync(); };
  track.addEventListener('touchend', release, { passive: true });
  track.addEventListener('touchcancel', release, { passive: true });

  new IntersectionObserver(([e]) => { visible = e.intersectionRatio >= 0.6; sync(); }, { threshold: [0, 0.6, 1] }).observe(sec);
  if (window.RBLive) window.RBLive.onChange((o) => { liveOpen = o; sync(); });

  // ---------- Открыть вживую ----------
  parts.forEach((p, i) => {
    const open = () => {
      const h = p.shot.offsetHeight || 1;
      window.RBLive && window.RBLive.open(list[i], p.shot.currentSrc || p.shot.dataset.src, { from: p.screen, shotY: p.y / h });
    };
    p.screen.addEventListener('click', open);
    p.el.querySelector('.cs-open').addEventListener('click', open);
  });

  // ---------- Кадр: параллакс при свайпе, наклон окна, автопрокрутка ----------
  function frame(dt) {
    const tx = tilt.x, ty = tilt.y;
    const paused = sec.classList.contains('is-paused');
    parts.forEach((p, i) => {
      const o = i - pos;
      if (Math.abs(o) > 1.3) return;
      const a = Math.abs(o);
      p.head.style.transform = `translate3d(${(o * W * 0.32).toFixed(1)}px,0,0)`;
      p.foot.style.transform = `translate3d(${(o * W * 0.18).toFixed(1)}px,0,0)`;
      p.foot.style.opacity = (1 - Math.min(1, a * 1.4)).toFixed(3);
      p.win.style.transform = `translate3d(${(o * W * -0.06).toFixed(1)}px,0,0) scale(${(1 - a * 0.1).toFixed(4)}) rotateY(${(tx * 7 - o * 14).toFixed(2)}deg) rotateX(${(-ty * 5).toFixed(2)}deg)`;
      p.glare.style.transform = `translate3d(${((tx - o) * 40).toFixed(1)}%,0,0)`;
      if (p.hold > 0) { p.hold -= paused ? 0 : dt; stepShot(p, 0, false); }
      else stepShot(p, dt, i === active && !paused);
    });
    return visible || Math.abs(pos - Math.round(pos)) > 0.001;
  }
  const api = register(sec, frame);

  const relayout = () => { layout(); track.scrollLeft = active * W; pos = active; api.wake(); };
  let lw = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== lw) { lw = innerWidth; relayout(); } });
  if (document.fonts) document.fonts.ready.then(relayout);
  layout();
  setActive(0, true);
})();
