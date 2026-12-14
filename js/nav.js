/*
  Rebis — меню.
  1) Знак: по ходу прокрутки страницы освещённая часть круга проходит фазы Луны.
     Вверху страницы — левая половина, как на иконке вкладки; к концу страницы круг делает полный цикл.
     Иконка вкладки идёт той же фазой (8 состояний), при наведении знак пробегает полный цикл.
  2) Пункты: дублируем слово для прокатки при наведении (дубль скрыт от чтения с экрана).
  3) Текущий раздел: под пунктом стоит диск и переезжает между пунктами.
*/
(() => {
  'use strict';
  const nav = document.getElementById('nav');
  if (!nav) return;
  const links = [...nav.querySelectorAll('.nav-links a')];
  const lit = nav.querySelector('.nm-lit');

  // прокатка по буквам: <span>С л о в о</span><span aria-hidden>С л о в о</span>;
  // каждая буква уезжает вверх со своей задержкой (--i), высоту шага задаёт --h (расстояние между копиями)
  const chars = (t) => [...t].map((ch, i) => `<i class="ch" style="--i:${i}">${ch === ' ' ? '&nbsp;' : ch}</i>`).join('');
  const rolled = [];
  const roll = (a) => {
    const t = a.textContent.trim();
    a.innerHTML = `<span class="rl"><span class="sr-only">${t}</span><span aria-hidden="true">${chars(t)}</span></span><span class="rl" aria-hidden="true">${chars(t)}</span>`;
    rolled.push(a);
  };
  links.forEach(roll);
  const cta = nav.querySelector('.nav-cta');
  if (cta) roll(cta);
  const step = () => rolled.forEach((a) => { const [p, q] = a.querySelectorAll('.rl'); a.style.setProperty('--h', (q.offsetTop - p.offsetTop).toFixed(1) + 'px'); });

  // фаза Луны: p 0…1 → освещённая часть круга радиуса r
  function phase(p, r = 8) {
    const k = Math.cos(p * Math.PI * 2);
    const s1 = p < 0.5 ? 1 : 0;
    const s2 = p < 0.5 ? (k > 0 ? 0 : 1) : (k < 0 ? 0 : 1);
    return `M0 ${-r}A${r} ${r} 0 0 ${s1} 0 ${r}A${(Math.abs(k) * r).toFixed(1)} ${r} 0 0 ${s2} 0 ${-r}Z`;
  }

  // какой раздел сейчас на экране: «Работы» начинаются с кейсов
  const map = { '#work': '#cases' };
  const secs = links.map((a) => document.querySelector(map[a.getAttribute('href')] || a.getAttribute('href')));
  const dot = document.createElement('i');
  dot.className = 'nav-dot';
  dot.setAttribute('aria-hidden', 'true');
  nav.querySelector('.nav-links').append(dot);

  // Иконка вкладки повторяет знак: восемь заранее собранных фаз (SVG в data URI), меняется только
  // когда фаза переходит в следующую восьмую — не на каждом кадре прокрутки.
  const icon = document.querySelector('link[rel="icon"]');
  const ICONS = Array.from({ length: 8 }, (_, i) => 'data:image/svg+xml,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-16 -16 32 32"><rect x="-16" y="-16" width="32" height="32" rx="7" fill="#111"/>` +
    `<path d="${phase(i / 8, 9.5)}" fill="#F4F4F2"/><circle r="9.1" fill="none" stroke="#F4F4F2" stroke-width="1.4"/></svg>`));
  let iconI = -1;

  // знак при наведении проходит полный цикл фаз — две половины (свет и тень) меняются местами и возвращаются
  let sweep = 0, sweepT = null;
  const logo = nav.querySelector('.nav-logo');
  if (logo && window.gsap && !document.documentElement.classList.contains('rm')) {
    logo.addEventListener('pointerenter', () => {
      if (sweepT && sweepT.isActive()) return;
      const o = { v: 0 };
      sweepT = gsap.to(o, { v: 1, duration: 1.3, ease: 'power3.inOut', onUpdate: () => { sweep = o.v; lastP = -1; update(); }, onComplete: () => { sweep = 0; } });
    });
  }

  let active = -2, lastP = -1, litD = '';
  // Высота страницы и верх каждого раздела запоминаются и пересчитываются только при изменении размеров:
  // чтение геометрии на каждом событии прокрутки заставляло браузер пересчитывать раскладку в каждом кадре.
  const geo = { max: 1, tops: [] };
  function measure() {
    geo.max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    geo.tops = secs.map((s) => (s ? s.getBoundingClientRect().top + scrollY : Infinity));
  }
  let planned = false;
  const remeasure = () => {
    if (planned) return;
    planned = true;
    requestAnimationFrame(() => { planned = false; measure(); update(); });
  };
  if (window.ResizeObserver) new ResizeObserver(remeasure).observe(document.body);
  function update() {
    const prog = Math.min(1, Math.max(0, scrollY / geo.max));
    // фаза пишется в DOM, только если строка пути реально изменилась
    if (lit && Math.abs(prog - lastP) > 0.001) {
      lastP = prog;
      const d = phase((0.75 + prog + sweep) % 1);
      if (d !== litD) { litD = d; lit.setAttribute('d', d); }
    }
    const ii = Math.round(((0.75 + prog) % 1) * 8) % 8;
    if (icon && ii !== iconI) { iconI = ii; icon.href = ICONS[ii]; }
    let idx = -1;
    geo.tops.forEach((top, i) => { if (top - scrollY <= innerHeight * 0.45) idx = i; });
    // финал короткий: в самом низу страницы активны «Контакты»
    if (prog > 0.985) idx = links.length - 1;
    if (idx !== active) {
      active = idx;
      links.forEach((a, i) => (i === idx ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
      place();
    }
  }
  function place() {
    if (active < 0) { dot.classList.remove('on'); return; }
    const a = links[active];
    dot.style.setProperty('--x', (a.offsetLeft + a.offsetWidth / 2).toFixed(1) + 'px');
    dot.classList.add('on');
  }
  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', () => { measure(); place(); update(); step(); });
  addEventListener('load', remeasure);
  if (window.ScrollTrigger) ScrollTrigger.addEventListener('refresh', remeasure);
  step();
  if (document.fonts) document.fonts.ready.then(() => { place(); step(); remeasure(); });
  measure();
  update();
})();
