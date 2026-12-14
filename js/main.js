/*
  Rebis — всё, что ниже первого экрана.
  Плавный скролл, манифест, индекс, окно «Открыть сайт», студия, подход и финал.
  Кейсы — в js/dive.js, процесс — в js/process.js, все работы — в js/names.js, студия — в js/studio.js.
*/
(() => {
  'use strict';
  const root = document.documentElement;
  const RM = root.classList.contains('rm');
  const C = window.PENUMBRA || { cases: [], contacts: [] };
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const ioCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const oExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
  const isMob = () => innerWidth <= 820;

  // открыто двойным кликом по файлу: живые кейсы так не работают
  if (location.protocol === 'file:') {
    const n = document.createElement('div');
    n.setAttribute('style', 'position:fixed;left:16px;right:16px;bottom:16px;z-index:999;padding:14px 18px;border-radius:12px;background:#161616;color:#fff;font:14px/1.45 "Golos Text",sans-serif');
    n.textContent = 'Сайт открыт как файл, поэтому кейсы внутри не листаются. Закройте вкладку и запустите start.bat (Windows) или start.command (Mac) — подробности в README.txt.';
    document.body.appendChild(n);
  }

  gsap.registerPlugin(ScrollTrigger);

  // ---------- Плавный скролл ----------
  let lenis = null;
  if (!RM && window.Lenis) {
    lenis = new Lenis({ lerp: 0.085, smoothWheel: true });
    window.lenis = lenis;
    lenis.stop();
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
    // Статический режим при сбое загрузки скрипта первого экрана.
    window.addEventListener('load', () => {
      if (!root.classList.contains('no-gl') && !window.PENUMBRA_UI.heroStarted) {
        root.classList.add('no-gl', 'no-loader');
        lenis.start();
      }
    }, { once: true });
  }
  // шапка прячется, когда листают вниз, и возвращается при движении вверх
  const nav = $('.nav');
  if (nav) {
    let lastY = scrollY;
    const onY = (y) => {
      const d = y - lastY;
      if (Math.abs(d) > 4) { nav.classList.toggle('nav--away', d > 0 && y > innerHeight * 0.9); lastY = y; }
    };
    if (lenis) lenis.on('scroll', (l) => onY(l.scroll)); else addEventListener('scroll', () => onY(scrollY), { passive: true });
  }
  document.addEventListener('penumbra:ready', () => { if (lenis) lenis.start(); ScrollTrigger.refresh(); });

  function goTo(target) {
    if (lenis) lenis.scrollTo(target, { userData: { skipPreviews: true }, duration: 1.8, easing: (t) => 1 - Math.pow(1 - t, 4) });
    else if (typeof target === 'number') scrollTo(0, target); else target.scrollIntoView();
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute('href');
    if (id === '#top') { e.preventDefault(); goTo(0); return; }
    const el = id.length > 1 && $(id);
    if (el) { e.preventDefault(); goTo(el); }
  });

  // ---------- Плитки из атласа работ (16×16) ----------
  const tile = (el, k) => {
    const n = k == null ? (Math.random() * 256) | 0 : k % 256;
    el.style.backgroundPosition = `${((n % 16) / 15 * 100).toFixed(3)}% ${(((n / 16) | 0) / 15 * 100).toFixed(3)}%`;
    return el;
  };
  // плитки со смыслом: не самые тёмные и не самые светлые (атлас отсортирован по яркости)
  const pick = () => 40 + ((Math.random() * 190) | 0);

  // ---------- Работы: вступление ----------
  const feats = C.cases.filter((c) => c.featured);
  const wiN = $('#wi-n'), wiAll = $('#wi-all');
  if (wiN) wiN.textContent = feats.length;
  if (wiAll) wiAll.textContent = C.cases.length;

  // ---------- Окно с живым сайтом ----------
  // Окно раскрывается из того места, где работа была на странице (from — элемент или DOMRect), и при
  // закрытии сворачивается туда же, если источник ещё виден.
  // Сайты работ живут в том же потоке, что и страница: запуск сайта (разбор, скрипты, раскладка) — это
  // сотни миллисекунд, в которые не идут ни прокрутка, ни анимация. Поэтому запуск никогда не попадает
  // на полёт окна:
  //  • глава кейса (js/dive.js) одалживает окну уже запущенный сайт: кадр переезжает в окно без перезагрузки
  //    (Element.moveBefore) и растёт из окна главы. Сайт в главе свёрстан ровно под размер этого окна
  //    (пропорция --live-ar), поэтому меняется только масштаб — без новой раскладки и без второго запуска;
  //  • где одалживать нечего (все работы, браузер без moveBefore), во время полёта в окне снимок первого экрана,
  //    а сайт запускается, когда окно уже стоит, и проявляется поверх снимка.
  const live = $('#live'), liveIn = $('.live-in'), liveFrame = $('#live-frame'), liveBar = $('.live-bar');
  const poster = document.createElement('img');
  poster.className = 'live-poster';
  poster.alt = '';
  poster.hidden = true;
  liveIn.append(poster);
  const canLend = 'moveBefore' in Element.prototype;
  const liveSize = { w: 0, h: 0, bar: 52 };
  let liveOpen = false, lastFocus = null, liveFrom = null, lent = null, flight = null, liveCase = null;

  // размер области сайта в окне; окна глав берут ту же пропорцию (css/dive.css)
  function measureLive() {
    const shut = live.hidden;
    if (shut) { live.style.visibility = 'hidden'; live.hidden = false; }
    liveSize.bar = liveBar.offsetHeight;
    liveSize.w = liveIn.clientWidth;
    liveSize.h = liveIn.clientHeight - liveSize.bar;
    if (shut) { live.hidden = true; live.style.visibility = ''; }
    if (liveSize.w > 0 && liveSize.h > 0) root.style.setProperty('--live-ar', (liveSize.w / liveSize.h).toFixed(4));
    if (lent) Object.assign(lent.frame.style, { width: liveSize.w + 'px', height: liveSize.h + 'px' });
  }
  measureLive();
  addEventListener('resize', measureLive);

  // ---------- Кейсы на другом адресе (casesOrigin в js/config.js) ----------
  // Сайты кейсов на другом регистрируемом домене браузер запускает в отдельном процессе: их скрипты,
  // раскладка и прокрутка больше не делят поток с главной. Общение — только сообщениями (js/preview-guest.js):
  //   главная → кейс: { rebis: 'preview', state: 'play' | 'pause' }, { rebis: 'scroll', y }
  //   кейс → главная: { rebis: 'ready', scrollHeight }, { rebis: 'metrics', scrollHeight }, { rebis: 'key', key: 'Escape' }
  // Пустой casesOrigin — кейсы лежат рядом (как раньше), тот же протокол плюс прямой доступ к документу.
  const CASES = (() => {
    try { return C.casesOrigin ? new URL(C.casesOrigin, location.href) : null; } catch (e) { return null; }
  })();
  const remote = !!CASES && CASES.origin !== location.origin;
  const guestOrigin = remote ? CASES.origin : location.origin;
  const caseUrl = (c) => (remote ? new URL(c.path, CASES.href.replace(/\/?$/, '/')).href : c.path);
  const guests = new Map();
  function tell(frame, msg) { try { frame.contentWindow.postMessage(msg, guestOrigin); } catch (e) { /* фрейм уже выгружен */ } }
  function listen(frame, handler) { if (frame.contentWindow) guests.set(frame.contentWindow, handler); }
  addEventListener('message', (e) => {
    if (e.origin !== guestOrigin) return;
    const d = e.data;
    if (!d || typeof d.rebis !== 'string') return;
    if (d.rebis === 'key' && d.key === 'Escape') { closeLive(); return; }
    const h = guests.get(e.source);
    if (h) h(d);
  });
  const cases = { remote, origin: guestOrigin, url: caseUrl, tell, listen, forget: (frame) => frame.contentWindow && guests.delete(frame.contentWindow) };

  const rectOf = (from) => {
    const r = from && (from.getBoundingClientRect ? from.getBoundingClientRect() : from);
    return r && r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight ? r : null;
  };
  const escHooked = new WeakSet();
  function hookEsc(frame) {
    try {
      const w = frame.contentWindow;
      if (!w || escHooked.has(w)) return;
      escHooked.add(w);
      // фокус может уйти внутрь сайта — Esc закрывает окно и оттуда (сайты наши, тот же источник)
      w.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLive(); });
    } catch (e) { /* другой источник */ }
  }
  // Полёт: рамка окна (clip-path) идёт от прямоугольника источника rs к полному окну, содержимое el
  // (кадр сайта или снимок) — от прямоугольника rv к своей области, только сдвиг и масштаб.
  // t: 0 — у источника, 1 — окно раскрыто. step(t) — добавка на каждом шаге.
  function fly(rs, rv, el, from, to, duration, ease, step, done) {
    const b = liveIn.getBoundingClientRect(), W = liveSize.w, H = liveSize.h;
    const s0 = Math.max(rv.width / W, rv.height / H);
    const x0 = rv.left + (rv.width - W * s0) / 2 - b.left, y0 = rv.top + (rv.height - H * s0) / 2 - b.top - liveSize.bar;
    const c0 = [rs.top - b.top, b.right - rs.right, b.bottom - rs.bottom, rs.left - b.left].map((v) => Math.max(0, v));
    const R = parseFloat(getComputedStyle(liveIn).borderTopLeftRadius) || 0;
    const p = { t: from };
    const set = () => {
      const t = p.t, u = 1 - t, s = s0 + (1 - s0) * t;
      liveIn.style.clipPath = `inset(${(c0[0] * u).toFixed(1)}px ${(c0[1] * u).toFixed(1)}px ${(c0[2] * u).toFixed(1)}px ${(c0[3] * u).toFixed(1)}px round ${(10 * u + R * t).toFixed(1)}px)`;
      el.style.transform = `translate3d(${(x0 * u).toFixed(2)}px,${(y0 * u).toFixed(2)}px,0) scale(${s.toFixed(5)})`;
      liveBar.style.transform = `translate3d(0,${(y0 * u).toFixed(2)}px,0)`;
      if (step) step(t);
    };
    set();
    flight = gsap.to(p, { t: to, duration, ease, onUpdate: set, onComplete: () => { flight = null; done(); } });
  }
  function settleFlight() {
    if (flight) { flight.kill(); flight = null; }
    gsap.killTweensOf([liveIn, live, poster]);
    liveIn.style.clipPath = '';
    liveBar.style.transform = '';
  }
  // снимок первого экрана: на телефоне — мобильная версия, если она есть
  const posterSrc = (c) => (innerWidth / innerHeight < 1 && c.featured ? `img/cases/full/${c.slug}-m.webp` : `img/cases/${c.slug}.webp`);
  function boot(c, y) {
    liveFrame.title = `Сайт ${c.title}`;
    liveFrame.onload = () => {
      if (remote) {
        // другой процесс: прокрутку передаём сообщением, снимок убираем, когда кейс сказал «готов»
        listen(liveFrame, (d) => { if (d.rebis === 'ready') { tell(liveFrame, { rebis: 'scroll', y }); if (liveCase === c && liveOpen) gsap.to(poster, { opacity: 0, duration: 0.45, onComplete: () => { poster.hidden = true; } }); } });
        return;
      }
      hookEsc(liveFrame);
      let doc = null;
      try {
        const w = liveFrame.contentWindow;
        w.scrollTo({ top: y, behavior: 'instant' });
        doc = w.document;
      } catch (e) { /* другой источник */ }
      // снимок уходит, когда у сайта готовы шрифты: без вспышки запасного шрифта
      const reveal = () => { if (liveCase === c && liveOpen) gsap.to(poster, { opacity: 0, duration: 0.45, onComplete: () => { poster.hidden = true; } }); };
      if (doc && doc.fonts) doc.fonts.ready.then(reveal); else reveal();
    };
    liveFrame.src = caseUrl(c) + (remote ? '#live' : '');
  }

  function openLive(c, y = 0, from = null, lend = null) {
    if (liveOpen) return;
    liveOpen = true; lastFocus = document.activeElement; liveFrom = from; liveCase = c;
    dispatchEvent(new CustomEvent('rebis:sound', { detail: 'whoosh' }));
    $('#live-t').textContent = c.title;
    $('#live-f').textContent = `${c.field}, ${c.city}`;
    $('#live-ext').href = caseUrl(c);
    settleFlight();
    const source = lend ? lend.screen : from;
    const r = rectOf(source);
    const frame = lend && lend.frame;
    // одалживаем, только если кадр главы уже свёрстан под размер окна
    const fits = frame && Math.abs(frame.offsetWidth - liveSize.w) < 2 && Math.abs(frame.offsetHeight - liveSize.h) < 2;
    const rv = r && (frame ? rectOf(frame) : r);
    lent = canLend && frame && lend.ready && fits && rv ? lend : null;
    live.hidden = false;
    root.classList.add('is-live');
    if (lenis) lenis.stop();
    root.style.overflow = 'hidden';
    gsap.fromTo(live, { backgroundColor: 'rgba(0,0,0,0)' }, { backgroundColor: 'rgba(0,0,0,.72)', duration: 0.6 });
    $('#live-x').focus();
    if (lent) {
      liveFrame.hidden = true;
      lent.take();
      liveIn.moveBefore(frame, liveFrame);
      frame.classList.add('live-lent');
      frame.tabIndex = 0;
      frame.title = `Сайт ${c.title}`;
      hookEsc(frame);
      fly(r, rv, frame, 0, 1, RM ? 0.2 : 1.05, 'expo.inOut', null, () => { frame.style.transform = ''; liveIn.style.clipPath = ''; liveBar.style.transform = ''; });
      return;
    }
    poster.hidden = false;
    poster.src = posterSrc(c);
    gsap.set(poster, { opacity: 1 });
    liveFrame.hidden = false;
    if (r && !RM) {
      // сайт запускается, когда окно встало (запуск занимает основной поток)
      fly(r, r, poster, 0, 1, 1.05, 'expo.inOut', null, () => { poster.style.transform = ''; liveIn.style.clipPath = ''; liveBar.style.transform = ''; if (liveOpen && liveCase === c) boot(c, y); });
    } else {
      gsap.fromTo(liveIn, { opacity: RM ? 0 : 0.2 }, { opacity: 1, duration: RM ? 0.2 : 0.6, ease: 'expo.out' });
      boot(c, y);
    }
  }

  function closeLive() {
    if (!liveOpen) return;
    liveOpen = false; liveCase = null;
    settleFlight();
    const L = lent; lent = null;
    const r = rectOf(L ? L.screen : liveFrom);
    const finish = () => {
      if (L) {
        L.frame.classList.remove('live-lent');
        L.frame.tabIndex = -1;
        L.frame.style.transform = '';
        L.view.moveBefore(L.frame, null);
        L.give();
        liveFrame.hidden = false;
      }
      live.hidden = true;
      root.classList.remove('is-live');
      liveFrame.onload = null;
      liveFrame.src = 'about:blank';
      poster.hidden = true;
      poster.removeAttribute('src');
      gsap.set([liveIn, live, liveFrame, poster, liveBar], { clearProps: 'all' });
    };
    gsap.to(live, { backgroundColor: 'rgba(0,0,0,0)', duration: 0.7 });
    const el = L ? L.frame : poster.hidden ? liveFrame : poster;
    const rv = r && (L ? rectOf(L.view) : r);
    if (rv && !RM) {
      // сайт главы возвращается к своему месту в прокрутке за время полёта
      let step = null;
      if (L && remote) {
        const y1 = L.targetY();
        step = (t) => { if (t < 0.02) tell(L.frame, { rebis: 'scroll', y: y1 }); };
      } else if (L) {
        try {
          const w = L.frame.contentWindow, y0 = w.scrollY, y1 = L.targetY();
          step = (t) => w.scrollTo({ top: Math.round(y1 + (y0 - y1) * t), behavior: 'instant' });
        } catch (e) { step = null; }
      }
      fly(r, rv, el, 1, 0, 0.8, 'expo.inOut', step, () => gsap.to(liveIn, { opacity: 0, duration: 0.2, onComplete: finish }));
    } else gsap.to(liveIn, { opacity: 0, duration: RM ? 0.2 : 0.4, ease: 'power2.in', onComplete: finish });
    // поверх Пространства работ (js/gallery.js) страница остаётся неподвижной
    const underExplore = root.classList.contains('is-explore');
    if (lenis && !underExplore) lenis.start();
    root.style.overflow = underExplore ? 'hidden' : '';
    if (lastFocus) lastFocus.focus({ preventScroll: true });
  }
  // фокус не уходит из открытого окна: всё, что получает фокус снаружи, возвращаем на «Закрыть»
  document.addEventListener('focusin', (e) => { if (liveOpen && !live.contains(e.target)) $('#live-x').focus(); });
  $('#live-x').addEventListener('click', closeLive);
  live.addEventListener('click', (e) => { if (e.target === live) closeLive(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLive(); });

  // кейсы (js/dive.js) и все работы (js/names.js) открывают живой сайт через это окно
  // Не читаем геометрию скрытых разделов на каждом кадре.
  const scenes = new Map(), active = new Set();
  const blocked = () => document.hidden || root.matches('.is-live, .is-explore');
  let paused = blocked(), ticking = false;
  // Общий темп сцен. На экранах 120 Гц тяжёлые (WebGL) сцены рисуются через кадр — не чаще ~60 раз в секунду
  // (прокрутка Lenis при этом идёт на полной частоте). По среднему интервалу между кадрами подбирается
  // качество: если кадры не успевают (больше 19 мс), разрешение сцен снижается на ступень; после 2,5 с
  // ровной работы — поднимается обратно, и каждое новое падение удваивает это ожидание.
  const PERF = C.perf || {};
  const capMs = PERF.fpsCap ? 1000 / PERF.fpsCap - 4.5 : 0;
  const LEVELS = [1, .85, .72, .6];
  const forced = parseFloat(new URLSearchParams(location.search).get('quality')) || 0;
  let level = 0, ema = 16.7, calm = 0, patience = 2500, lastPaint = 0;
  const quality = {
    get scale() { return forced || LEVELS[level]; },
    get idleMs() { return PERF.idleFps ? 1000 / PERF.idleFps - 4 : 0; },
    capMs,                                     // для сцен со своим циклом (первый экран, вода): пропуск кадра раньше этого срока
    get level() { return forced ? 0 : level; },
    dynamic: PERF.dynamicResolution !== false
  };
  const heavy = new WeakSet();                  // сцены на WebGL: им — потолок частоты; DOM-сценам — полная частота
  function paintScenes() {
    const now = performance.now(), dt = now - lastPaint;
    if (dt < capMs) { for (const draw of active) if (!heavy.has(draw)) draw(now); return; }
    lastPaint = now;
    if (dt < 120 && PERF.autoQuality !== false && !forced) {
      ema += (dt - ema) * 0.08;
      if (ema > 19 && level < LEVELS.length - 1) { level++; ema = 16.7; calm = 0; patience = Math.min(patience * 2, 20000); }
      else if (ema < 17.8 && level > 0) { if ((calm += dt) > patience) { level--; calm = 0; } }
      else calm = 0;
    }
    for (const draw of active) draw(now);
  }
  function schedule() {
    const run = !paused && active.size > 0;
    if (run === ticking) return;
    ticking = run;
    if (run) gsap.ticker.add(paintScenes);
    else gsap.ticker.remove(paintScenes);
  }
  function checkVisibility() {
    if (paused === blocked()) return;
    paused = !paused;
    schedule();
    document.dispatchEvent(new Event('rebis:visibility'));
  }
  document.addEventListener('visibilitychange', checkVisibility);
  new MutationObserver(checkVisibility).observe(root, { attributes:true, attributeFilter:['class'] });
  const visibility = window.IntersectionObserver && new IntersectionObserver(entries => {
    for (const e of entries) {
      const group = scenes.get(e.target);
      if (!group) continue;
      group.visible = e.isIntersecting;
      for (const draw of group.frames) {
        if (group.visible) active.add(draw);
        else if (active.delete(draw) && !paused) draw();
      }
    }
    schedule();
  });
  // opts.gl — сцена рисует WebGL: ей потолок частоты (perf.fpsCap)
  function watchSection(section, frame, opts) {
    if (opts && opts.gl) heavy.add(frame);
    if (!scenes.has(section)) {
      scenes.set(section, { visible: !visibility, frames: new Set() });
      visibility?.observe(section);
    }
    const group = scenes.get(section);
    group.frames.add(frame);
    if (group.visible) active.add(frame);
    schedule();
    return () => {
      active.delete(frame);
      group.frames.delete(frame);
      if (!group.frames.size) { visibility?.unobserve(section); scenes.delete(section); }
      schedule();
    };
  }
  window.PENUMBRA_UI = { openLive, watchSection, liveSize, quality, cases, preparation: [], get paused() { return paused; } };

  // ---------- Финал ----------
  const acts = $('#ct-actions');
  if (acts) {
    const ok = C.contacts.filter((c) => c.href);
    acts.innerHTML = ok.length
      ? ok.map((c, i) => {
        // почта: тема письма уже заполнена, адрес заодно копируется (js/details.js показывает тост)
        const mail = /^mailto:/i.test(c.href);
        const href = mail && !/[?&]subject=/i.test(c.href) ? c.href + (c.href.includes('?') ? '&' : '?') + 'subject=' + encodeURIComponent('Проект для AM03.') : c.href;
        return `<a class="ct-btn${i === 0 ? ' main' : ''}" href="${href}"${mail ? ' data-mail' : ' target="_blank" rel="noopener"'}><span data-depth=".05">${c.label}</span><i class="ct-arr" aria-hidden="true" data-depth=".18">↗</i></a>`;
      }).join('')
      : C.contacts.map((c, i) => `<a class="ct-btn${i === 0 ? ' main' : ''}" href="#contact" data-todo><span data-depth=".05">${c.label}</span><i class="ct-arr" aria-hidden="true" data-depth=".18">↗</i></a>`).join('');
    // заглушка: пока ссылок нет, кнопка честно говорит об этом
    $$('[data-todo]', acts).forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      if (a.dataset.busy) return;
      const span = a.querySelector('span'), t = span.textContent; a.dataset.busy = 1;
      span.textContent = 'Ссылка появится совсем скоро';
      setTimeout(() => { span.textContent = t; delete a.dataset.busy; }, 2200);
    }));
  }
  addEventListener('load', () => ScrollTrigger.refresh());
  if (document.fonts) document.fonts.ready.then(() => ScrollTrigger.refresh());
})();
