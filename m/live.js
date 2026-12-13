/*
  Rebis, мобильная версия — окно живого сайта на весь экран.
  Это единственное место, где грузится сайт кейса (iframe): в лентах — только скриншоты.
  Окно вырастает из места на странице (from — элемент), пока летит — в нём скриншот;
  сайт начинает грузиться, когда окно встало, и проявляется поверх скриншота, когда готовы шрифты.
  Если скриншот был прокручен (shotY — доля высоты страницы), сайт откроется на том же месте.
*/
(() => {
  'use strict';
  const { RM } = window.RB;
  const lv = document.querySelector('.lv');
  if (!lv) return;
  const view = lv.querySelector('.lv-view'), frame = lv.querySelector('.lv-frame'), poster = lv.querySelector('.lv-poster');
  const tEl = lv.querySelector('.lv-t b'), fEl = lv.querySelector('.lv-t span'), ext = lv.querySelector('.lv-ext'), closeBtn = lv.querySelector('.lv-x');
  let open = false, from = null, cur = null, lastFocus = null, anim = null, lastShotY = 0;
  const subs = new Set();

  const ease = 'cubic-bezier(.7,0,.2,1)';
  // полёт: рамка (clip-path) идёт от прямоугольника источника к окну, скриншот — только сдвиг и равномерный масштаб
  function flight(el, shotY) {
    const r = el && el.getBoundingClientRect();
    if (!r || r.width < 4 || r.bottom < 0 || r.top > innerHeight) return null;
    const b = view.getBoundingClientRect(), s0 = r.width / b.width, h = poster.offsetHeight || b.width * 13;
    return {
      clip: [`inset(${(r.top - b.top).toFixed(1)}px ${(b.right - r.right).toFixed(1)}px ${(b.bottom - r.bottom).toFixed(1)}px ${(r.left - b.left).toFixed(1)}px round 20px)`, 'inset(0px 0px 0px 0px round 0px)'],
      img: [`translate3d(${(r.left - b.left).toFixed(1)}px,${(r.top - b.top - shotY * h * s0).toFixed(1)}px,0) scale(${s0.toFixed(5)})`, `translate3d(0,${(-shotY * h).toFixed(1)}px,0) scale(1)`]
    };
  }

  function show(c, src, opts = {}) {
    if (open) return;
    open = true; cur = c; from = opts.from || null; lastFocus = document.activeElement;
    subs.forEach((f) => f(true));
    tEl.textContent = c.title; fEl.textContent = `${c.field}, ${c.city}`; ext.href = c.path;
    poster.src = src; poster.style.transform = ''; poster.hidden = false; poster.style.opacity = 1;
    frame.hidden = true;
    lv.hidden = false;
    document.documentElement.classList.add('is-live');
    // скриншот в окне стоит там же, где был в карточке
    const shotY = opts.shotY || 0;
    lastShotY = shotY;
    poster.style.transform = `translate3d(0,${(-shotY * (poster.offsetHeight || 0)).toFixed(1)}px,0)`;
    const fl = !RM && flight(from, shotY);
    lv.animate([{ backgroundColor: 'rgba(0,0,0,0)' }, { backgroundColor: 'rgba(0,0,0,.9)' }], { duration: 500, fill: 'forwards' });
    const boot = () => {
      if (!open || cur !== c) return;
      frame.hidden = false; frame.style.opacity = 0;
      frame.onload = () => {
        let doc = null;
        try {
          const w = frame.contentWindow;
          doc = w.document;
          const y = shotY * doc.documentElement.scrollHeight;
          if (y > 2) w.scrollTo({ top: y, behavior: 'instant' });
        } catch (e) { /* другой источник */ }
        const reveal = () => { if (open && cur === c) frame.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450, fill: 'forwards' }).onfinish = () => { poster.hidden = true; }; };
        if (doc && doc.fonts) doc.fonts.ready.then(reveal); else reveal();
      };
      frame.src = c.path;
    };
    if (fl) {
      view.animate({ clipPath: fl.clip }, { duration: 760, easing: ease });
      anim = poster.animate({ transform: fl.img }, { duration: 760, easing: ease, fill: 'forwards' });
      anim.onfinish = () => { anim = null; boot(); };
    } else {
      view.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
      boot();
    }
    closeBtn.focus({ preventScroll: true });
  }

  function hide() {
    if (!open) return;
    open = false;
    if (anim) { anim.cancel(); anim = null; }
    const end = () => {
      lv.hidden = true;
      frame.onload = null; frame.src = 'about:blank'; frame.hidden = true;
      poster.hidden = true; poster.removeAttribute('src');
      document.documentElement.classList.remove('is-live');
      subs.forEach((f) => f(false));
      if (lastFocus) lastFocus.focus({ preventScroll: true });
    };
    lv.animate([{ backgroundColor: 'rgba(0,0,0,.9)' }, { backgroundColor: 'rgba(0,0,0,0)' }], { duration: 450, fill: 'forwards' });
    const fl = !RM && flight(from, lastShotY);
    const done = () => view.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }).onfinish = () => {
      view.getAnimations().forEach((a) => a.cancel()); poster.getAnimations().forEach((a) => a.cancel()); end();
    };
    if (fl) {
      poster.hidden = false;
      frame.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
      view.animate({ clipPath: fl.clip.slice().reverse() }, { duration: 600, easing: ease, fill: 'forwards' });
      poster.animate({ transform: fl.img.slice().reverse() }, { duration: 600, easing: ease, fill: 'forwards' }).onfinish = done;
    } else done();
  }

  closeBtn.addEventListener('click', hide);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
  window.RBLive = { open: show, close: hide, onChange: (f) => subs.add(f), get isOpen() { return open; } };
})();
