/*
  AM03. — звёздочка ✱ из слогана «Never Stop F✱cking Working.»
  Шесть тонких лучей разной длины (не симметричная «снежинка» и не солнышко), точка в центре.
  Знак медленно поворачивается (раз в 24 с), иногда по лучам пробегает радужный отблеск, при наведении —
  тоже. Без мигания: отблеск плавный и не чаще раза в 9 с. При reduced motion — неподвижен (css/site.css).

  В разметке: <i class="am-star-slot"></i> — заменяется знаком при загрузке.
  Из скриптов: window.AM03_STAR() → строка SVG.
*/
(() => {
  'use strict';
  // угол (градусы от «12 часов» по часовой) и длина луча в единицах viewBox (±12)
  const RAYS = [[0, 11], [58, 7.2], [119, 9.8], [180, 6.4], [241, 10.4], [302, 8.1]];
  const ray = ([deg, len]) => {
    const a = (deg - 90) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return `M${(c * 2).toFixed(2)} ${(s * 2).toFixed(2)}L${(c * len).toFixed(2)} ${(s * len).toFixed(2)}`;
  };
  const D = RAYS.map(ray).join('');
  window.AM03_STAR = (cls = '') =>
    `<svg class="am-star ${cls}" viewBox="-12 -12 24 24" aria-hidden="true" focusable="false">` +
    `<g class="s-base"><path d="${D}"/><circle r="1.15"/></g>` +
    `<g class="s-irid"><path d="${D}"/><circle r="1.15"/></g></svg>`;

  // общий радужный градиент (один на страницу)
  if (!document.getElementById('am-irid')) {
    document.body.insertAdjacentHTML('afterbegin',
      '<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>' +
      '<linearGradient id="am-irid" x1="-12" y1="-12" x2="12" y2="12" gradientUnits="userSpaceOnUse">' +
      '<stop offset="0" stop-color="#7cf3ff"/><stop offset=".3" stop-color="#b48cff"/><stop offset=".55" stop-color="#ff8fd0"/>' +
      '<stop offset=".8" stop-color="#ffd27a"/><stop offset="1" stop-color="#8affc1"/></linearGradient></defs></svg>');
  }
  for (const slot of document.querySelectorAll('.am-star-slot')) slot.outerHTML = window.AM03_STAR(slot.dataset.cls || '');
})();
