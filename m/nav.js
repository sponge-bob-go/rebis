/*
  Rebis, мобильная версия — шапка подстраивает цвет под то, что под ней (data-nav="ink" | "white"
  у ближайшего предка). Одна проверка точки под шапкой за кадр прокрутки.
*/
(() => {
  'use strict';
  const nav = document.querySelector('.nav');
  if (!nav) return;
  const root = document.documentElement;
  let raf = 0, tone = 'ink';
  function check() {
    raf = 0;
    const y = nav.offsetHeight * 0.55;
    const el = document.elementFromPoint(innerWidth / 2, y);
    const t = (el && el.closest('[data-nav]') && el.closest('[data-nav]').dataset.nav) || 'ink';
    if (t !== tone) { tone = t; root.dataset.nav = t; }
  }
  const req = () => { if (!raf) raf = requestAnimationFrame(check); };
  // при прокрутке вниз шапка уезжает, при движении вверх — возвращается
  let lastY = scrollY;
  addEventListener('scroll', () => {
    const y = scrollY, d = y - lastY;
    if (Math.abs(d) > 6) { nav.classList.toggle('is-away', d > 0 && y > innerHeight * 0.6); lastY = y; }
  }, { passive: true });
  addEventListener('scroll', req, { passive: true });
  addEventListener('resize', req);
  window.RBNav = { check: req };
  req();
})();
