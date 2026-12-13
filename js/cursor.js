/*
  Rebis — курсор как на iPad.
  Мягкий полупрозрачный кружок. Над кнопкой или ссылкой он перетекает в её форму и «прилипает»:
  подложка повторяет размер и скругление элемента, чуть тянется за мышью, а сам элемент
  слегка сдвигается следом. Внутри подложки за мышью ходит блик.
  Над текстом, который можно выделить, — каретка. Над кейсами (data-cursor="Текст") — круг с подписью.
  Над окном с живым сайтом курсор прячется, там работает системный.
*/
(() => {
  'use strict';
  const root = document.documentElement;
  const el = document.getElementById('cursor');
  if (!el) return;
  const fine = matchMedia('(hover:hover) and (pointer:fine)');
  if (!fine.matches || root.classList.contains('rm')) return;

  root.classList.add('has-cursor');
  // #cursor (разностный режим): подпись «Проведите» с первого экрана и каретка
  const label = el.querySelector('.cur-l') || el.appendChild(Object.assign(document.createElement('span'), { className: 'cur-l' }));
  el.querySelector('.cur-ring')?.remove();
  el.insertAdjacentHTML('afterbegin', '<span class="cur-beam"></span>');
  const beam = el.querySelector('.cur-beam');

  // подложка — отдельный слой в обычном режиме: внутри разностного размытие и серый не работают
  const ptr = document.createElement('div');
  ptr.className = 'cur-ptr';
  ptr.setAttribute('aria-hidden', 'true');
  ptr.innerHTML = '<span class="cur-gl"></span><span class="cur-txt"></span>';
  el.after(ptr);
  const txt = ptr.querySelector('.cur-txt');

  const STICK = 'a,button,[role="button"],summary,label,[data-stick]';
  const m = { x: innerWidth / 2, y: innerHeight / 2 };
  // текущая форма подложки (центр, размер, скругление) — догоняет цель пружинкой
  const c = { x: m.x, y: m.y, w: 20, h: 20, r: 10 };
  let shown = false, mode = '', target = null, lastHit = null, raf = 0, pressed = false;

  function setMode(next, text) {
    if (next !== mode) { mode = next; el.dataset.mode = next; ptr.dataset.mode = next; }
    if (txt.textContent !== (text || '')) txt.textContent = text || '';
  }

  // сдвиг элемента за мышью («поднятая» кнопка)
  const lifted = new Map();
  // Внутри кнопки слои с data-depth (текст, стрелка) сдвигаются сильнее самой кнопки — каждый
  // со своей амплитудой (доля смещения мыши от центра), поэтому стрелка «тянется» дальше текста.
  function lift(node, dx, dy) {
    let q = lifted.get(node);
    if (!q) {
      if (!window.gsap) return;
      const to = (n, p) => gsap.quickTo(n, p, { duration: 0.45, ease: 'power3.out' });
      q = { x: to(node, 'x'), y: to(node, 'y'),
        inner: [...node.querySelectorAll('[data-depth]')].map((n) => ({ k: parseFloat(n.dataset.depth) || 0, x: to(n, 'x'), y: to(n, 'y'), n })) };
      lifted.set(node, q);
    }
    q.x(dx); q.y(dy);
    for (const c of q.inner) { c.x(dx * c.k); c.y(dy * c.k * 0.8); }
  }
  function drop(node) {
    if (!node || !lifted.has(node)) return;
    const q = lifted.get(node);
    gsap.to([node, ...q.inner.map((c) => c.n)], { x: 0, y: 0, duration: 0.7, ease: 'elastic.out(1,.5)', overwrite: 'auto' });
    lifted.delete(node);
  }
  // сдвигать можно только то, что само не двигается трансформом
  const movable = (node) => node.hasAttribute('data-magnet') || getComputedStyle(node).transform === 'none' || lifted.has(node);

  function resolve(hit) {
    if (hit === lastHit) return;
    lastHit = hit;
    let next = null, nm = '', text = '';
    if (!hit || !hit.closest) nm = '';
    else if (hit.closest('.live')) nm = 'hide';
    else if (hit.closest('.hero-stage') && !hit.closest('a,button')) nm = 'hint';
    else if (hit.closest('[data-cursor]')) { nm = 'view'; text = hit.closest('[data-cursor]').dataset.cursor; }
    else if (hit.closest(STICK)) {
      const t = hit.closest(STICK), r = t.getBoundingClientRect();
      // крупные ссылки (строки списка, карточки) не обнимаем — только кружок побольше
      if (r.width > 560 || r.height > 150) nm = 'big';
      else { nm = 'stick'; next = t; }
    } else if (hit.closest('p,h1,h2,h3,h4,li,dd,dt,blockquote')) {
      const s = getComputedStyle(hit);
      if (s.userSelect !== 'none' && hit.closest('.st-h,.ct-h,.dp-note,.wi-lead,.pr-steps p')) nm = 'text';
    }
    if (target && target !== next) drop(target);
    target = next;
    setMode(nm, text);
    wake();
  }

  const show = (on) => { shown = on; el.classList.toggle('on', on); ptr.classList.toggle('on', on); };
  const press = (on) => { pressed = on; el.classList.toggle('down', on); ptr.classList.toggle('down', on); };
  const wake = () => { if (!raf) raf = requestAnimationFrame(tick); };

  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    m.x = e.clientX; m.y = e.clientY;
    if (!shown) { c.x = m.x; c.y = m.y; show(true); }
    resolve(e.target);
    wake();
  }, { passive: true });
  addEventListener('scroll', () => { if (shown) { lastHit = null; resolve(document.elementFromPoint(m.x, m.y)); } }, { passive: true });
  document.addEventListener('pointerleave', () => { show(false); if (target) { drop(target); target = null; } });
  document.addEventListener('mouseleave', () => show(false));
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') press(true); });
  addEventListener('pointerup', () => press(false));
  addEventListener('blur', () => press(false));
  // первый экран (js/hero.js) сам ставит .down на #cursor
  new MutationObserver(() => ptr.classList.toggle('down', el.classList.contains('down'))).observe(el, { attributes: true, attributeFilter: ['class'] });

  function tick() {
    raf = 0;
    let tx = m.x, ty = m.y, tw = 20, th = 20, tr = 10, k = 0.32, kk = 0.24;
    if (mode === 'stick' && target && target.isConnected) {
      const r = target.getBoundingClientRect();
      const cs = getComputedStyle(target);
      const filled = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(cs.borderTopWidth) > 0;
      const pad = filled ? 5 : 9;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const dx = m.x - cx, dy = m.y - cy;
      tw = r.width + pad * 2; th = r.height + pad * 2;
      const br = parseFloat(cs.borderTopLeftRadius) || 0;
      tr = Math.min(th / 2, br ? br + pad : 12);
      // подложка тянется к мыши, элемент — чуть меньше: возникает объём
      tx = cx + dx * 0.16; ty = cy + dy * 0.2;
      if (movable(target)) lift(target, dx * 0.1, dy * 0.14);
      // блик внутри подложки идёт за мышью
      ptr.style.setProperty('--gx', ((m.x - (c.x - c.w / 2)) / c.w * 100).toFixed(1) + '%');
      ptr.style.setProperty('--gy', ((m.y - (c.y - c.h / 2)) / c.h * 100).toFixed(1) + '%');
      k = 0.24; kk = 0.2;
    } else if (mode === 'big') { tw = th = 40; tr = 20; }
    else if (mode === 'view') { tw = th = 104; tr = 52; k = 0.22; }
    else if (mode === 'text') { tw = 4; th = 4; tr = 2; }

    c.x += (tx - c.x) * k; c.y += (ty - c.y) * k;
    c.w += (tw - c.w) * kk; c.h += (th - c.h) * kk; c.r += (tr - c.r) * kk;
    const s = pressed ? (mode === 'stick' ? 0.95 : 0.8) : 1;
    ptr.style.transform = `translate3d(${(c.x - c.w / 2).toFixed(2)}px,${(c.y - c.h / 2).toFixed(2)}px,0) scale(${s})`;
    ptr.style.width = c.w.toFixed(2) + 'px';
    ptr.style.height = c.h.toFixed(2) + 'px';
    ptr.style.borderRadius = c.r.toFixed(2) + 'px';
    beam.style.transform = `translate3d(${m.x}px,${m.y}px,0)`;
    label.style.transform = `translate3d(${c.x}px,${c.y}px,0)`;

    const moving = Math.abs(tx - c.x) + Math.abs(ty - c.y) + Math.abs(tw - c.w) + Math.abs(th - c.h) > 0.15;
    if (moving || mode === 'stick') raf = requestAnimationFrame(tick);
  }

  // магнитные кнопки: data-magnet разрешает сдвиг даже элементу с собственным transform (см. movable)

  window.PENUMBRA_CURSOR = { refresh() { lastHit = null; resolve(document.elementFromPoint(m.x, m.y)); } };
})();
