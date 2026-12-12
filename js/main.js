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
    // страховка: если первый экран не сообщил о готовности
    setTimeout(() => lenis.start(), 9000);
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
    if (lenis) lenis.scrollTo(target, { duration: 1.8, easing: (t) => 1 - Math.pow(1 - t, 4) });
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
  const live = $('#live'), liveIn = $('.live-in'), liveFrame = $('#live-frame');
  let liveOpen = false, lastFocus = null;
  function openLive(c, y = 0) {
    if (liveOpen) return;
    liveOpen = true; lastFocus = document.activeElement;
    $('#live-t').textContent = c.title;
    $('#live-f').textContent = `${c.field}, ${c.city}`;
    $('#live-ext').href = c.path;
    liveFrame.title = `Сайт ${c.title}`;
    liveFrame.onload = () => { try { liveFrame.contentWindow.scrollTo({ top: y, behavior: 'instant' }); } catch (e) { /* другой домен */ } };
    liveFrame.src = c.path;
    live.hidden = false;
    if (lenis) lenis.stop();
    root.style.overflow = 'hidden';
    gsap.fromTo(liveIn, { clipPath: 'inset(8% 6% 8% 6% round 18px)', opacity: 0.2 }, { clipPath: 'inset(0% 0% 0% 0% round 18px)', opacity: 1, duration: 1, ease: 'expo.out' });
    gsap.fromTo(live, { backgroundColor: 'rgba(0,0,0,0)' }, { backgroundColor: 'rgba(0,0,0,.72)', duration: 0.6 });
    $('#live-x').focus();
  }
  function closeLive() {
    if (!liveOpen) return;
    liveOpen = false;
    gsap.to(liveIn, { clipPath: 'inset(6% 5% 6% 5% round 18px)', opacity: 0, duration: 0.45, ease: 'power2.in', onComplete() {
      live.hidden = true; liveFrame.src = 'about:blank'; gsap.set(liveIn, { clearProps: 'all' });
    } });
    if (lenis) lenis.start();
    root.style.overflow = '';
    if (lastFocus) lastFocus.focus({ preventScroll: true });
  }
  $('#live-x').addEventListener('click', closeLive);
  live.addEventListener('click', (e) => { if (e.target === live) closeLive(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLive(); });

  // кейсы (js/dive.js) и все работы (js/names.js) открывают живой сайт через это окно
  // Не читаем геометрию скрытых разделов на каждом кадре.
  function watchSection(section, frame) {
    if (!window.IntersectionObserver) {
      gsap.ticker.add(frame);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        gsap.ticker.add(frame);
      } else {
        gsap.ticker.remove(frame);
        frame();
      }
    }, { rootMargin: '100px 0px' });
    observer.observe(section);
  }
  window.PENUMBRA_UI = { openLive, watchSection };

  // ---------- Финал ----------
  const acts = $('#ct-actions');
  if (acts) {
    const ok = C.contacts.filter((c) => c.href);
    acts.innerHTML = ok.length
      ? ok.map((c, i) => `<a class="ct-btn${i === 0 ? ' main' : ''}" href="${c.href}" target="_blank" rel="noopener">${c.label}</a>`).join('')
      : C.contacts.map((c, i) => `<a class="ct-btn${i === 0 ? ' main' : ''}" href="#contact" data-todo>${c.label}</a>`).join('');
    // заглушка: пока ссылок нет, кнопка честно говорит об этом
    $$('[data-todo]', acts).forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      if (a.dataset.busy) return;
      const t = a.textContent; a.dataset.busy = 1;
      a.textContent = 'Ссылка появится совсем скоро';
      setTimeout(() => { a.textContent = t; delete a.dataset.busy; }, 2200);
    }));
  }
  // за курсором остаётся след из плиток наших работ
  const trail = $('#ct-trail'), ct = $('.contact');
  if (trail && ct) {
    const pool = Array.from({ length: 18 }, () => { const e = document.createElement('i'); e.className = 'ct-t'; trail.appendChild(e); return e; });
    let pi = 0, lx = -1e3, ly = -1e3;
    if (!RM) ct.addEventListener('pointermove', (e) => {
      const r = ct.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (Math.hypot(x - lx, y - ly) < 70) return;
      lx = x; ly = y;
      const t = tile(pool[pi++ % pool.length], pick());
      gsap.killTweensOf(t);
      gsap.set(t, { x, y, rotate: (Math.random() - 0.5) * 16 });
      gsap.timeline()
        .fromTo(t, { scale: 0.2, opacity: 1 }, { scale: 1, duration: 0.5, ease: 'expo.out' })
        .to(t, { scale: 0.6, opacity: 0, duration: 0.7, ease: 'power2.in' }, 0.35);
    });
    if (!RM) gsap.from('.ct-word', { yPercent: 40, ease: 'none', scrollTrigger: { trigger: ct, start: 'top bottom', end: 'bottom bottom', scrub: true } });
  }

  addEventListener('load', () => ScrollTrigger.refresh());
  if (document.fonts) document.fonts.ready.then(() => ScrollTrigger.refresh());
})();
