/*
  Rebis — переход от затмения к финалу.
  Финал наезжает на последний экран закреплённого раздела «Как мы работаем» (margin-top: -100lvh в CSS).
  Его верхний край — дуга: свет, который вернулся после четвёртого контакта, раскрывается вверх
  и распрямляется, пока финал не встанет на место. Сцену затмения за дугой чуть притеняем,
  чтобы светлый край читался на бумаге.

  Дуга — квадратичная кривая M0,h Q W/2,−h W,h: её вершина ровно на верхнем крае финала (середина
  кривой Безье = (h − 2h + h) / 4 = 0), а края опущены на h. h уменьшается с ходом q до нуля.
  Тот же контур режет финал (clip-path: path), а поверх него рисуется свечение: три штриха
  разной ширины на фиксированном слое — без фильтров размытия, чтобы кадр стоил дёшево.
*/
(() => {
  'use strict';
  const ct = document.getElementById('contact');
  const stage = document.querySelector('#approach .pr-stage');
  if (!ct || !stage || document.documentElement.classList.contains('rm') || !window.PENUMBRA_UI) return;
  if (!(window.CSS && CSS.supports('clip-path', "path('M0 0L1 0L1 1Z')"))) return;

  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'ct-arc');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<defs><linearGradient id="ct-arc-g" x1="0" x2="1"><stop offset="0" stop-color="#ffb35c" stop-opacity="0"/><stop offset=".22" stop-color="#ffc37a"/><stop offset=".5" stop-color="#fff2d9"/><stop offset=".78" stop-color="#ffc37a"/><stop offset="1" stop-color="#ffb35c" stop-opacity="0"/></linearGradient></defs>
    <path class="ct-arc-w"/><path class="ct-arc-m"/><path class="ct-arc-c"/>`;
  document.body.appendChild(svg);
  const paths = [...svg.querySelectorAll('path')];

  const ease = (t) => 1 - Math.pow(1 - t, 3);
  let last = -1, W = 0, H = 0;
  function frame() {
    const r = ct.getBoundingClientRect();
    W = innerWidth; H = innerHeight;
    const q = Math.min(1, Math.max(0, 1 - r.top / H));
    const key = Math.round(r.top * 2) + W * 1e4;
    if (key === last) return;
    last = key;
    if (q <= 0 || q >= 1) {
      ct.style.clipPath = '';
      svg.style.opacity = '0';
      stage.style.setProperty('--shade', '0');
      return;
    }
    const h = Math.min(H * 0.36, W * 0.2) * (1 - ease(q));   // на узком экране изгиб мельче, иначе дуга становится шпилем
    const y = r.top;
    // контур финала в его собственных координатах
    ct.style.clipPath = `path('M0 ${h.toFixed(1)}Q${(W / 2).toFixed(1)} ${(-h).toFixed(1)} ${W} ${h.toFixed(1)}L${W} ${ct.offsetHeight}L0 ${ct.offsetHeight}Z')`;
    // свечение — в координатах экрана; к концу перехода гаснет вместе с изгибом
    const d = `M0 ${(y + h).toFixed(1)}Q${(W / 2).toFixed(1)} ${(y - h).toFixed(1)} ${W} ${(y + h).toFixed(1)}`;
    paths.forEach((p) => p.setAttribute('d', d));
    svg.style.opacity = (Math.min(1, q * 6) * (1 - Math.pow(q, 3))).toFixed(3);
    stage.style.setProperty('--shade', (0.5 * Math.sin(Math.PI * Math.min(1, q * 1.4) * 0.5)).toFixed(3));
  }
  window.PENUMBRA_UI.watchSection(ct, frame);
  addEventListener('resize', () => { last = -1; });
})();
