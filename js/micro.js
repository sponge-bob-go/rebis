/*
  AM03. — мелочи: звук интерфейса и пасхалка на знаке.

  ЗВУК. По умолчанию выключен; включается кнопкой в меню, выбор хранится в localStorage.
  Всё синтезируется Web Audio — файлов нет. AudioContext создаётся только после нажатия на кнопку
  (браузеры не дают звучать без жеста). Звуки тихие и короткие:
    tick   — наведение на кнопку или ссылку: короткий синус;
    tap    — нажатие: две ноты квинтой, как две половины знака;
    whoosh — смена вида работ, открытие сайта: шум через полосовой фильтр с проходом частоты;
    chime  — полная фаза затмения и пасхалка: колокол из негармоничных обертонов;
    drone  — тишина перед 03:00: низкий гул двух близких синусов (биения), медленно нарастает и уходит;
    boom   — 03:00, взрыв: мягкий низкий удар с падением высоты и глухой шум (без щелчка, без резкой атаки).
  Ограничение частоты: у каждого звука свой минимальный интервал, плюс не больше восьми звуков
  в секунду всего. Другие модули зовут звук событием: dispatchEvent(new CustomEvent('rebis:sound',
  { detail: 'whoosh' })) — если звук выключен, событие просто ничего не делает.

  ПАСХАЛКА. Долгое нажатие на знак AM03. (0,9 с, вокруг знака заполняется кольцо) — короткое
  затмение на весь экран и расшифровка названия. Обычный щелчок по знаку работает как раньше.
*/
(() => {
  'use strict';
  const root = document.documentElement;
  const RM = root.classList.contains('rm');
  const KEY = 'rebis-sound';

  // ---------- Звук ----------
  const btn = document.getElementById('nav-snd');
  let ctx = null, master = null, on = false;
  const store = (v) => { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch (e) { /* приватный режим */ } };
  const stored = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };

  function audio() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    return ctx;
  }
  function setOn(v, save = true) {
    on = v && !!audio();
    if (btn) {
      btn.setAttribute('aria-pressed', String(on));
      btn.setAttribute('aria-label', on ? 'Выключить звук интерфейса' : 'Включить звук интерфейса');
    }
    if (save) store(on);
    if (on && ctx.state === 'suspended') ctx.resume();
  }

  // огибающая: быстрая атака, экспоненциальный спад к тишине
  function env(g, t, peak, a, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  function tone(freq, type, peak, a, d, t, to) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + a + d);
    env(g, t, peak, a, d);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + a + d + 0.02);
  }
  let noiseBuf = null;
  function noise(t, dur, f0, f1, peak) {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.8, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf;
    f.type = 'bandpass'; f.Q.value = 1.4;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g, t, peak, dur * 0.35, dur * 0.65);
    s.connect(f).connect(g).connect(master);
    s.start(t); s.stop(t + dur + 0.02);
  }
  const SOUNDS = {
    tick: { gap: 0.06, play: (t) => tone(2100, 'sine', 0.018, 0.004, 0.03, t, 1700) },
    tap: { gap: 0.09, play: (t) => { tone(520, 'triangle', 0.05, 0.004, 0.14, t); tone(780, 'triangle', 0.035, 0.004, 0.16, t + 0.03); } },
    whoosh: { gap: 0.35, play: (t) => noise(t, 0.5, 380, 2400, 0.05) },
    drone: { gap: 6, play: (t) => { tone(55, 'sine', 0.05, 1.4, 2.6, t); tone(55.6, 'sine', 0.04, 1.6, 2.4, t); tone(110.3, 'sine', 0.012, 1.8, 2.2, t); } },
    boom: { gap: 3, play: (t) => { tone(96, 'sine', 0.16, 0.02, 1.6, t, 34); tone(48, 'sine', 0.12, 0.03, 2.2, t, 30); noise(t, 1.2, 700, 90, 0.06); } },
    chime: { gap: 1.5, play: (t) => { [[660, 0.045, 2.6], [1043, 0.025, 1.9], [1650, 0.012, 1.2], [2310, 0.006, 0.8]].forEach(([f, p, d]) => tone(f, 'sine', p, 0.01, d, t)); } }
  };
  const lastAt = {}, recent = [];
  function play(name) {
    const s = SOUNDS[name];
    if (!on || !s || !ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    if (t - (lastAt[name] || -9) < s.gap) return;
    while (recent.length && t - recent[0] > 1) recent.shift();
    if (recent.length >= 8) return;
    lastAt[name] = t; recent.push(t);
    s.play(t + 0.005);
  }
  addEventListener('rebis:sound', (e) => play(e.detail));

  if (btn) {
    if (!(window.AudioContext || window.webkitAudioContext)) btn.hidden = true;
    btn.addEventListener('click', () => { setOn(btn.getAttribute('aria-pressed') !== 'true'); if (on) play('tap'); });
    // выбор из прошлого визита: контекст создадим по первому жесту на странице
    if (stored()) {
      btn.setAttribute('aria-pressed', 'true');
      const arm = (e) => {
        removeEventListener('pointerdown', arm, true); removeEventListener('keydown', arm, true);
        if (!btn.contains(e.target)) setOn(true, false);   // нажатие на саму кнопку решит её обработчик
      };
      addEventListener('pointerdown', arm, true);
      addEventListener('keydown', arm, true);
    }
    document.addEventListener('visibilitychange', () => { if (ctx) (document.hidden ? ctx.suspend() : on && ctx.resume()); });
    const STICK = 'a,button,[role="button"],summary';
    let hovered = null;
    document.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse') return;
      const t = e.target.closest && e.target.closest(STICK);
      if (t && t !== hovered) play('tick');
      hovered = t;
    });
    document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest(STICK) && e.target.closest(STICK) !== btn) play('tap'); });
  }

  // ---------- Пасхалка: долгое нажатие на знак ----------
  const logo = document.querySelector('.nav-logo');
  if (!logo) return;
  const HOLD = 900;
  let timer = 0, fired = false, egg = null;
  logo.insertAdjacentHTML('beforeend', '<svg class="nav-hold" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" pathLength="1"/></svg>');
  const cancel = () => { clearTimeout(timer); timer = 0; logo.classList.remove('is-holding'); };
  logo.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    fired = false;
    logo.classList.add('is-holding');
    timer = setTimeout(() => { timer = 0; fired = true; logo.classList.remove('is-holding'); show(); }, HOLD);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => logo.addEventListener(t, cancel));
  logo.addEventListener('contextmenu', (e) => { if (timer || fired) e.preventDefault(); });
  // после долгого нажатия щелчок не уводит наверх страницы
  logo.addEventListener('click', (e) => { if (fired) { e.preventDefault(); e.stopImmediatePropagation(); fired = false; } }, true);

  function show() {
    if (egg) return;
    egg = document.createElement('div');
    egg.className = 'egg';
    egg.setAttribute('role', 'dialog');
    egg.setAttribute('aria-label', 'Что значит AM03.');
    egg.innerHTML = `<div class="egg-sky"></div>
      <div class="egg-sun" aria-hidden="true"><i class="egg-cor"></i><i class="egg-disc"></i><i class="egg-moon"></i></div>
      <p class="egg-t"><b>AM03.</b><span>Три часа ночи. Город спит, почта молчит, Луна закрывает Солнце — а у нас горит свет.</span><span>Never Stop F${window.AM03_STAR ? window.AM03_STAR() : '*'}cking Working.</span></p>
      <button class="egg-x" type="button">Вернуться</button>`;
    document.body.appendChild(egg);
    const back = document.activeElement;
    const close = () => {
      if (!egg) return;
      const el = egg; egg = null;
      removeEventListener('keydown', key);
      el.classList.add('out');
      setTimeout(() => el.remove(), RM ? 50 : 700);
      if (back && back.focus) back.focus({ preventScroll: true });
    };
    const key = (e) => { if (e.key === 'Escape') close(); };
    addEventListener('keydown', key);
    egg.querySelector('.egg-x').addEventListener('click', close);
    egg.addEventListener('click', (e) => { if (e.target === egg || e.target.classList.contains('egg-sky')) close(); });
    requestAnimationFrame(() => egg && egg.classList.add('in'));
    egg.querySelector('.egg-x').focus({ preventScroll: true });
    setTimeout(() => play('chime'), RM ? 0 : 1300);
  }
})();
