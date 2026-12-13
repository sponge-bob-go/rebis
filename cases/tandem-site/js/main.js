/* ТандеМ — режиссура скролла. GSAP 3 + ScrollTrigger (локально, js/vendor).
   Без JS и при prefers-reduced-motion страница остаётся статичной и полностью читаемой. */
(() => {
  const html = document.documentElement;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  html.classList.add('js');

  /* ── Навигация: светлая/тёмная тема по тому, что под шапкой ── */
  const nav = $('.nav');
  const NAV_MAP = [
    ['.hero__media', 'light'], ['.hero', 'dark'], ['.detail', 'light'], ['.craft', 'dark'],
    ['.studio', 'dark'], ['.expand__frame', 'light'], ['.footer', 'dark'], ['.menu', 'dark'],
  ];
  let navTicking = false;
  function updateNav() {
    navTicking = false;
    const y = (parseFloat(getComputedStyle(html).getPropertyValue('--nav-h')) || 64) / 2;
    const hits = document.elementsFromPoint(Math.max(8, innerWidth * 0.5), y);
    let theme = 'light';
    for (const el of hits) {
      if (nav.contains(el)) continue;
      const m = NAV_MAP.find(([sel]) => el.closest(sel));
      theme = m ? m[1] : 'light';
      break;
    }
    if (nav.dataset.theme !== theme) nav.dataset.theme = theme;
  }
  const requestNav = () => { if (!navTicking) { navTicking = true; requestAnimationFrame(updateNav); } };
  addEventListener('scroll', requestNav, { passive: true });
  addEventListener('resize', requestNav);
  updateNav();

  /* ── Мобильное меню: открытие, Escape, ловушка фокуса, возврат фокуса ── */
  const menu = $('#menu');
  const menuBtn = $('.nav__menu');
  function openMenu() {
    menu.hidden = false; menu.classList.add('is-open');
    menuBtn.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    $('.menu__close', menu).focus();
  }
  function closeMenu(returnFocus = true) {
    menu.hidden = true; menu.classList.remove('is-open');
    menuBtn.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
    if (returnFocus) menuBtn.focus();
  }
  menuBtn.addEventListener('click', openMenu);
  $('.menu__close', menu).addEventListener('click', () => closeMenu());
  $$('a[href^="#"]', menu).forEach(a => a.addEventListener('click', () => closeMenu(false)));
  menu.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); closeMenu(); return; }
    if (e.key !== 'Tab') return;
    const f = $$('a, button', menu);
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  matchMedia('(min-width: 900px)').addEventListener('change', e => { if (e.matches && !menu.hidden) closeMenu(false); });

  /* ── Мобильная панель записи: после обложки, прячется у контактов ── */
  const mcta = $('.mcta');
  if (mcta && 'IntersectionObserver' in window) {
    const seen = new Map();
    const setMcta = () => {
      const show = !seen.get('hero') && !seen.get('footer');
      mcta.classList.toggle('is-visible', show);
      mcta.inert = !show;
      mcta.setAttribute('aria-hidden', String(!show));
      $$('a', mcta).forEach(a => show ? a.removeAttribute('tabindex') : a.setAttribute('tabindex', '-1'));
    };
    const io = new IntersectionObserver(entries => {
      entries.forEach(en => seen.set(en.target.dataset.watch, en.isIntersecting));
      setMcta();
    }, { threshold: 0 });
    $('.hero__cover').dataset.watch = 'hero';
    $('.footer').dataset.watch = 'footer';
    seen.set('hero', true);
    io.observe($('.hero__cover')); io.observe($('.footer'));
  }

  /* ── Сцены ── */
  if (!window.gsap || !window.ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });
  const nativeHeroMotion = CSS.supports('(animation-timeline: scroll(root block)) and (animation-range: 0px 60svh)');

  const mm = gsap.matchMedia();
  mm.add({
    desk: '(min-width: 900px) and (prefers-reduced-motion: no-preference)',
    mob: '(max-width: 899px) and (prefers-reduced-motion: no-preference)',
  }, ctx => {
    const { desk, mob } = ctx.conditions;
    if (!desk && !mob) return;
    html.classList.add(desk ? 'm-desk' : 'm-mob');
    const cleanups = [];

    /* 01 · Мобильная обложка использует CSS-таймлайн там, где он поддерживается. */
    if (desk || !nativeHeroMotion) {
      const section = $('.hero');
      const stage = $('.hero__stage', section);
      const hero = gsap.timeline({
        scrollTrigger: desk
          ? { trigger: section, start: 'top top', end: '+=100%', pin: true, scrub: true, anticipatePin: 1, onUpdate: requestNav }
          : { trigger: section, start: 'top top', end: () => '+=' + (section.offsetHeight - stage.offsetHeight), scrub: true, invalidateOnRefresh: true },
      });
      const revealStart = () => parseFloat(getComputedStyle(section).getPropertyValue('--hero-reveal-start'));
      if (desk) {
        hero.fromTo('.hero__media', { clipPath: 'inset(78% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', ease: 'none' }, 0);
      } else {
        hero.fromTo('.hero__media', { yPercent: revealStart }, { yPercent: 0, ease: 'none' }, 0);
      }
      hero.fromTo('.hero__img img', { scale: 1.16, yPercent: desk ? 5 : () => 5 - revealStart() }, { scale: 1, yPercent: 0, ease: 'none' }, 0)
        .to('.hero__title', { yPercent: desk ? -90 : -70, ease: 'none' }, 0)
        .fromTo('.hero__meta, .hero__kicker', { yPercent: 0, autoAlpha: 1 }, { yPercent: -60, autoAlpha: 0, ease: 'none', duration: 0.35, immediateRender: false }, 0)
        .fromTo('.hero__title', { autoAlpha: 1 }, { autoAlpha: 0, ease: 'none', duration: 0.3, immediateRender: false }, 0.25);
    }

    /* 05 · Typography reveal — каждая строка выходит из своей маски */
    $$('.manifest .line__in').forEach(el => {
      gsap.fromTo(el, { yPercent: 108 }, {
        yPercent: 0, ease: 'none',
        scrollTrigger: { trigger: el.parentNode, start: desk ? 'top 90%' : 'top 96%', end: desk ? 'top 64%' : 'top 78%', scrub: true },
      });
    });
    gsap.from('.manifest__aside', { autoAlpha: 0, y: 24, ease: 'none', scrollTrigger: { trigger: '.manifest__aside', start: 'top 92%', end: 'top 70%', scrub: true } });

    /* 03 · Image within image — макро растёт из рамки и становится полотном */
    gsap.timeline({
      scrollTrigger: { trigger: '.detail', start: 'top top', end: 'bottom bottom', scrub: true, onUpdate: requestNav }, // длину задаёт CSS sticky
    })
      .fromTo('.detail__inner', { clipPath: desk ? 'inset(22% 12% 20% 58%)' : 'inset(34% 10% 26% 38%)' }, { clipPath: 'inset(0% 0% 0% 0%)', ease: 'power1.inOut' }, 0)
      .fromTo('.detail__inner-img img', { scale: 1.32 }, { scale: 1, ease: 'power1.inOut' }, 0)
      .fromTo('.detail__wide img', { scale: 1 }, { scale: 1.12, ease: 'none' }, 0);

    /* 04 · Horizontal storytelling (desktop) / вертикальная лента (mobile) */
    if (desk) {
      const pin = $('.works__pin'), vp = $('.works__viewport'), track = $('.works__track');
      const dist = () => Math.max(0, track.scrollWidth - vp.clientWidth);
      const tw = gsap.to(track, {
        x: () => -dist(), ease: 'none',
        scrollTrigger: { trigger: pin, start: 'top top', end: () => '+=' + dist(), pin: true, scrub: true, invalidateOnRefresh: true, anticipatePin: 1 },
      });
      // клавиатура: фокус на карточке за кадром прокручивает страницу к ней
      const onFocus = e => {
        const card = e.target.closest('.card');
        if (!card) return;
        vp.scrollLeft = 0;
        const st = tw.scrollTrigger, d = dist();
        if (!d) return;
        const target = gsap.utils.clamp(0, d, card.offsetLeft - (vp.clientWidth - card.offsetWidth) / 2);
        window.scrollTo({ top: st.start + (target / d) * (st.end - st.start), behavior: 'auto' });
      };
      track.addEventListener('focusin', onFocus);
      cleanups.push(() => track.removeEventListener('focusin', onFocus));
    } else {
      $$('.card').forEach(card => {
        gsap.from(card.querySelector('img'), { scale: 1.08, ease: 'none', scrollTrigger: { trigger: card, start: 'top bottom', end: 'top 45%', scrub: true } });
      });
    }

    /* 06 · Sticky storytelling — только desktop; на телефоне три эпизода в потоке */
    if (desk) {
      const steps = $$('.craft__step'), bars = $$('.craft__bars i');
      let current = -1;
      const setStep = i => {
        if (i === current) return; current = i;
        steps.forEach((s, k) => { s.classList.toggle('is-active', k === i); s.setAttribute('aria-hidden', String(k !== i)); });
        bars.forEach((b, k) => b.classList.toggle('is-on', k === i));
      };
      setStep(0);
      gsap.timeline({
        scrollTrigger: {
          trigger: '.craft', start: 'top top', end: 'bottom bottom', scrub: true,
          onUpdate: self => setStep(Math.min(2, Math.floor(self.progress * 3 + 0.08))),
        },
      })
        .fromTo('.craft__img[data-step="1"]', { clipPath: 'inset(100% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', ease: 'power2.inOut', duration: 0.16 }, 0.25)
        .fromTo('.craft__img[data-step="1"] img', { yPercent: 8 }, { yPercent: 0, ease: 'none', duration: 0.16 }, 0.25)
        .fromTo('.craft__img[data-step="2"]', { clipPath: 'inset(100% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', ease: 'power2.inOut', duration: 0.16 }, 0.58)
        .fromTo('.craft__img[data-step="2"] img', { yPercent: 8 }, { yPercent: 0, ease: 'none', duration: 0.16 }, 0.58)
        .to({}, { duration: 0.26 }, 0.74);
      cleanups.push(() => steps.forEach(s => { s.classList.remove('is-active'); s.removeAttribute('aria-hidden'); }));
    }

    /* 02 · Deep parallax — три плана с разной амплитудой (доля высоты сцены) */
    const studio = $('.studio');
    const amp = desk ? { bg: 0.08, main: 0.16, detail: 0.28, text: 0.06 } : { bg: 0.04, main: 0, detail: 0.09, text: 0 };
    const H = () => studio.offsetHeight;
    const st = { trigger: studio, start: 'top bottom', end: 'bottom top', scrub: true, invalidateOnRefresh: true };
    [['.studio__bg', amp.bg], ['.studio__main', amp.main], ['.studio__detail', amp.detail], ['.studio__text', amp.text]].forEach(([sel, a]) => {
      if (!a) return;
      gsap.fromTo(sel, { y: () => H() * a / 2 }, { y: () => -H() * a / 2, ease: 'none', scrollTrigger: st });
    });

    /* 07 · Image expansion — оболочка фиксирована, меняется только clip-path */
    if (desk) {
      gsap.timeline({ scrollTrigger: { trigger: '.expand', start: 'top top', end: 'bottom bottom', scrub: true, onUpdate: requestNav } })
        .fromTo('.expand__frame', { clipPath: 'inset(42% 30% 10% 30%)' }, { clipPath: 'inset(0% 0% 0% 0%)', ease: 'power1.inOut' }, 0)
        .fromTo('.expand__img img', { scale: 1.3 }, { scale: 1, ease: 'power1.inOut' }, 0)
        .fromTo('.expand__title, .expand__label', { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -40, ease: 'none', duration: 0.3, immediateRender: false }, 0.05);
    } else {
      gsap.timeline({ scrollTrigger: { trigger: '.expand__stage', start: 'top 55%', end: 'top top', scrub: true, onUpdate: requestNav } })
        .fromTo('.expand__frame', { clipPath: 'inset(40% 14% 10% 14%)' }, { clipPath: 'inset(0% 0% 0% 0%)', ease: 'none' }, 0)
        .fromTo('.expand__img img', { scale: 1.2 }, { scale: 1, ease: 'none' }, 0)
        .fromTo('.expand__title, .expand__label', { autoAlpha: 1 }, { autoAlpha: 0, ease: 'none', duration: 0.4, immediateRender: false }, 0.5);
    }

    /* 08 · Footer reveal — wordmark поднимается из нижней части */
    gsap.fromTo('.footer__wm', { yPercent: 55 }, { yPercent: 0, ease: 'none', scrollTrigger: { trigger: '.footer', start: 'top bottom', end: 'bottom bottom', scrub: true } });
    gsap.from('.footer__grid', { y: desk ? 80 : 32, ease: 'none', scrollTrigger: { trigger: '.footer', start: 'top bottom', end: 'top 40%', scrub: true } });

    requestAnimationFrame(() => { ScrollTrigger.refresh(); requestNav(); });
    return () => { cleanups.forEach(fn => fn()); html.classList.remove('m-desk', 'm-mob'); requestNav(); };
  });

  // Переизмерение после шрифтов и картинок, которые меняют геометрию
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => ScrollTrigger.refresh());
  addEventListener('load', () => ScrollTrigger.refresh());
})();
