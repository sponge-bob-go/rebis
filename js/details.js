/*
  AM03. — мелкие детали, из которых складывается ощущение «сделано с любовью».
  — Часы студии в меню: время студии (PENUMBRA.studio.timezone), двоеточие мигает раз в секунду,
    зелёная точка — «на связи» (часы online из настроек). Без часового пояса не показываются: время не выдумываем.
    То же в финале: «У нас сейчас 02:14 — на связи».
  — Вкладка в фоне: «AM03. — мы всё ещё работаем»; вернулись — прежний заголовок.
  — Цвет панели браузера (theme-color) следует за разделом: бумага, ночь затмения, синий финал.
  — Почта в финале: по нажатию адрес ещё и копируется — короткий тост «Адрес скопирован».
  — Ночное приветствие: если у посетителя сейчас 02:00–04:00 — один раз тихий тост «Тоже не спите? Мы тоже.»
  — Сообщение в консоли для тех, кто заглянул под капот.
*/
(() => {
  'use strict';
  const root = document.documentElement;
  const C = window.PENUMBRA || {};
  const S = C.studio || {};
  const $ = (s) => document.querySelector(s);
  const two = (n) => String(n).padStart(2, '0');

  // ---------- Тост ----------
  let toastEl = null, toastTimer = 0;
  function toast(text, ms = 2600) {
    if (!toastEl) {
      toastEl = document.createElement('p');
      toastEl.className = 'toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = text;
    toastEl.classList.add('in');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('in'), ms);
  }
  window.AM03_TOAST = toast;

  // ---------- Время студии ----------
  function studioNow() {
    if (!S.timezone) return null;
    try {
      const parts = new Intl.DateTimeFormat('ru-RU', { timeZone: S.timezone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
      const get = (t) => +parts.find((p) => p.type === t).value;
      return { h: get('hour'), m: get('minute'), s: get('second') };
    } catch (e) { return null; }
  }
  function isOnline(h) {
    const [a, b] = S.online || [10, 4];
    return a <= b ? h >= a && h < b : h >= a || h < b;   // окно может переходить через полночь
  }
  const navTime = $('#nav-time'), navClock = $('#nav-clock'), navStatus = $('#nav-status'), ctNow = $('#ct-now');
  if (studioNow() && navTime) {
    navTime.hidden = false;
    if (ctNow) ctNow.hidden = false;
    let lastMin = -1;
    const tick = () => {
      const t = studioNow();
      if (!t) return;
      const on = isOnline(t.h);
      if (t.m !== lastMin) {
        lastMin = t.m;
        navClock.innerHTML = `${two(t.h)}<b class="nt-colon">:</b>${two(t.m)}`;
        navTime.classList.toggle('is-on', on);
        navStatus.textContent = on ? `У нас ${two(t.h)}:${two(t.m)}, мы на связи` : `У нас ${two(t.h)}:${two(t.m)}`;
        if (ctNow) ctNow.innerHTML = `<i class="nt-dot${on ? ' is-on' : ''}" aria-hidden="true"></i>У нас сейчас <span class="mono">${two(t.h)}:${two(t.m)}</span>${on ? ' — на связи' : ''}`;
      }
      navTime.classList.toggle('tock', t.s % 2 === 1);
    };
    tick();
    setInterval(tick, 1000);
  }

  // ---------- Вкладка в фоне ----------
  const title = document.title;
  document.addEventListener('visibilitychange', () => { document.title = document.hidden ? 'AM03. — мы всё ещё работаем' : title; });

  // ---------- Цвет панели браузера ----------
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && window.IntersectionObserver) {
    const PAPER = '#F4F4F2';
    const zones = [['#approach', '#04060c'], ['#contact', '#0a1422'], ['#studio', '#0b0b0c']];
    const seen = new Map();
    const pick = () => {
      // если ночь затмения — тёмная панель; иначе цвет раздела, занимающего середину экрана
      let color = PAPER;
      for (const [sel, c] of zones) if (seen.get(sel)) color = sel === '#approach' ? (document.querySelector('.pr-stage.is-night') ? c : PAPER) : c;
      if (meta.content !== color) meta.content = color;
    };
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) seen.set('#' + e.target.id, e.isIntersecting);
      pick();
    }, { rootMargin: '-50% 0px -50% 0px' });
    zones.forEach(([sel]) => { const el = document.querySelector(sel); if (el) io.observe(el); });
    const stage = document.querySelector('.pr-stage');
    if (stage) new MutationObserver(pick).observe(stage, { attributes: true, attributeFilter: ['class'] });
  }

  // ---------- Почта: копируем адрес ----------
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[data-mail]');
    if (!a) return;
    const address = decodeURIComponent(a.getAttribute('href').replace(/^mailto:/i, '').split('?')[0]);
    if (navigator.clipboard && address) navigator.clipboard.writeText(address).then(() => toast(`Адрес скопирован: ${address}`), () => {});
  });

  // ---------- Ночное приветствие ----------
  const h = new Date().getHours();
  if (h >= 2 && h < 4) {
    let shown = false;
    try { shown = sessionStorage.getItem('am03:night') === '1'; sessionStorage.setItem('am03:night', '1'); } catch (e) { /* приватный режим */ }
    if (!shown) document.addEventListener('penumbra:ready', () => setTimeout(() => toast('Тоже не спите? Мы тоже.', 4200), 2200), { once: true });
  }

  // ---------- Консоль ----------
  try {
    console.log('%cAM03.%c\nNever Stop F✱cking Working.\nСайт собран вручную Богданом и Сергеем: без конструкторов и сборщиков, всё — в js/ и css/.',
      'font:400 42px/1.1 "Bodoni Moda",Georgia,serif;color:#161616', 'font:13px/1.6 ui-monospace,Menlo,monospace;color:#666');
  } catch (e) { /* без консоли */ }
})();
