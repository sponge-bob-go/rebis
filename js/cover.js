/*
  Rebis — проявление заголовков.
  [data-ink="l"] — буквы выезжают из-под маски по одной (короткие крупные заголовки).
  [data-ink="w"] — слова выезжают строками: строка за строкой, внутри строки слева направо.
  Всё занимает около секунды и запускается, когда заголовок появился на экране.
  data-manual — проявление ведёт сама секция (манифест — по прокрутке).
  .co — выноска, прочерчивается при появлении.
*/
(() => {
  'use strict';
  const root = document.documentElement;
  const RM = root.classList.contains('rm');

  // разбить текст на слова (и буквы), не трогая вложенные теги
  function split(el, mode) {
    if (el._pieces) return el._pieces;
    el.dataset.split = '1';
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    const pieces = [];
    const masks = [];
    const walk = (node) => {
      for (const n of [...node.childNodes]) {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          // неразрывный пробел не делит слова: «и&nbsp;мы» выезжает и переносится как одно слово
          n.textContent.split(/([^\S ]+)/).forEach((part) => {
            if (!part) return;
            if (/^[^\S ]+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
            const m = document.createElement('span');
            m.className = 'ink-m';
            m.setAttribute('aria-hidden', 'true');
            if (mode === 'w') {
              const w = document.createElement('span');
              w.className = 'ink ink-wd';
              w.textContent = part;
              m.appendChild(w); pieces.push(w);
            } else {
              for (const ch of part) { const l = document.createElement('span'); l.className = 'ink ink-l'; l.textContent = ch; m.appendChild(l); pieces.push(l); }
            }
            masks.push(m);
            frag.appendChild(m);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1 && n.tagName !== 'BR') walk(n);
      }
    };
    walk(el);
    el.classList.add('ink-wrap', mode === 'w' ? 'ink-words' : 'ink-letters');
    el._pieces = pieces;
    el._masks = masks;
    el._mode = mode;
    return pieces;
  }

  // задержки считаются в момент появления, когда шрифты уже загружены и строки известны
  function stagger(el) {
    const ps = el._pieces || [];
    if (el._mode === 'w') {
      let line = -1, lastTop = null, k = 0;
      ps.forEach((p) => {
        const top = Math.round(p.parentNode.offsetTop);
        if (lastTop === null || Math.abs(top - lastTop) > 4) { line++; k = 0; lastTop = top; }
        p.style.setProperty('--d', (Math.min(line, 8) * 0.075 + Math.min(k, 12) * 0.016).toFixed(3) + 's');
        k++;
      });
    } else {
      const step = Math.min(0.034, 0.42 / Math.max(1, ps.length));
      ps.forEach((p, i) => p.style.setProperty('--d', (i * step).toFixed(3) + 's'));
    }
  }

  function show(el) {
    if (el._pieces) stagger(el);
    el.classList.add('is-in');
  }

  let io = null;
  function watch(scope = document) {
    scope.querySelectorAll('[data-ink]').forEach((el) => split(el, el.dataset.ink));
    const els = [...scope.querySelectorAll('[data-ink]:not([data-manual]),.co:not([data-manual])')];
    if (RM || !('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('is-in')); return; }
    if (!io) io = new IntersectionObserver((list) => {
      for (const en of list) if (en.isIntersecting) { show(en.target); io.unobserve(en.target); }
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.01 });
    els.forEach((e) => io.observe(e));
  }
  // перезапуск проявления (например, когда сменилось название)
  function replay(el) {
    el.classList.add('ink-reset');
    el.classList.remove('is-in');
    void el.offsetWidth;
    el.classList.remove('ink-reset');
    requestAnimationFrame(() => show(el));
  }

  window.PENUMBRA_COVER = { watch, split, replay, show };
  watch();
})();
