/*
  Rebis — меню.
  1) Знак: по ходу прокрутки страницы освещённая часть круга проходит фазы Луны.
     Вверху страницы — левая половина, как на иконке вкладки; к концу страницы круг делает полный цикл.
  2) Пункты: дублируем слово для прокатки при наведении (дубль скрыт от чтения с экрана).
  3) Текущий раздел: под пунктом стоит диск и переезжает между пунктами.
*/
(() => {
  'use strict';
  const nav = document.getElementById('nav');
  if (!nav) return;
  const links = [...nav.querySelectorAll('.nav-links a')];
  const lit = nav.querySelector('.nm-lit');

  // прокатка: <span>Слово</span><span aria-hidden>Слово</span>
  const roll = (a) => {
    const t = a.textContent.trim();
    a.textContent = '';
    a.append(Object.assign(document.createElement('span'), { textContent: t }));
    const b = Object.assign(document.createElement('span'), { textContent: t });
    b.setAttribute('aria-hidden', 'true');
    a.append(b);
  };
  links.forEach(roll);
  const cta = nav.querySelector('.nav-cta');
  if (cta) roll(cta);

  // фаза Луны: p 0…1 → освещённая часть круга радиуса 8
  function phase(p) {
    const r = 8, k = Math.cos(p * Math.PI * 2);
    const s1 = p < 0.5 ? 1 : 0;
    const s2 = p < 0.5 ? (k > 0 ? 0 : 1) : (k < 0 ? 0 : 1);
    return `M0 ${-r}A${r} ${r} 0 0 ${s1} 0 ${r}A${(Math.abs(k) * r).toFixed(2)} ${r} 0 0 ${s2} 0 ${-r}Z`;
  }

  // какой раздел сейчас на экране: «Работы» начинаются с кейсов
  const map = { '#work': '#cases' };
  const secs = links.map((a) => document.querySelector(map[a.getAttribute('href')] || a.getAttribute('href')));
  const dot = document.createElement('i');
  dot.className = 'nav-dot';
  dot.setAttribute('aria-hidden', 'true');
  nav.querySelector('.nav-links').append(dot);

  let active = -2, lastP = -1;
  function update() {
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    const prog = Math.min(1, Math.max(0, scrollY / max));
    if (lit && Math.abs(prog - lastP) > 0.001) { lastP = prog; lit.setAttribute('d', phase((0.75 + prog) % 1)); }
    let idx = -1;
    secs.forEach((s, i) => { if (s && s.getBoundingClientRect().top <= innerHeight * 0.45) idx = i; });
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
  addEventListener('resize', () => { place(); update(); });
  if (document.fonts) document.fonts.ready.then(place);
  update();
})();
