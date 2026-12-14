/*
  AM03. — «03:00» из звёзд для раздела «Как мы работаем» (js/constellation.js, флаг eclipse.clockStars).
  Цифры — те же клетки 5 × 7, что у часов загрузчика (js/hero.js): одна и та же «азбука» на входе на сайт
  и в кульминации. В каждой горящей клетке звёзды лежат сеткой с небольшим разбросом, как светодиоды табло.

  window.REBIS_CLOCK_POINTS(n) → n точек [x, y, z] в долях радиуса Луны (y вниз, z — небольшая глубина).
*/
(() => {
  'use strict';
  const DIGITS = { 0: '01110100011001110101110011000101110', 3: '11111000100010000010000011000101110' };
  window.REBIS_CLOCK_POINTS = function (n) {
    // 25 колонок: 0 3 : 0 0 (как в загрузчике), двоеточие — колонка 12, строки 2 и 4
    const cells = [];
    const put = (digit, col) => { for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (DIGITS[digit][r * 5 + c] === '1') cells.push([col + c, r]); };
    put(0, 0); put(3, 6); put(0, 14); put(0, 20);
    cells.push([12, 2], [12, 4]);
    const size = 0.062;                                 // клетка в радиусах Луны: ширина надписи ≈ 1,55
    let seed = 2027;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const per = Math.ceil(n / cells.length), side = Math.ceil(Math.sqrt(per));
    const pts = [];
    cells.forEach(([c, r]) => {
      for (let k = 0; k < per; k++) {
        const gx = (k % side + 0.5) / side, gy = (Math.floor(k / side) + 0.5) / side;
        pts.push([
          (c - 12 + (gx - 0.5) * 0.78 + (rand() - 0.5) * 0.12) * size,
          (r - 3 + (gy - 0.5) * 0.78 + (rand() - 0.5) * 0.12) * size,
          (rand() - 0.5) * 0.09
        ]);
      }
    });
    // перемешиваем, чтобы при сборке звёзды прилетали со всего неба, а не по клеткам подряд
    for (let i = pts.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [pts[i], pts[j]] = [pts[j], pts[i]]; }
    return pts.slice(0, n);
  };
})();
