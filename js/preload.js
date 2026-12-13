/*
  Rebis — подготовка ресурсов для загрузчика (js/hero.js) и фоновый прогрев.

  Счётчик 0…100 честный: это доля веса уже готовых обязательных задач. Обязательные — то, без чего
  первый экран и ближайшие сцены будут дёргаться: портреты и атлас мозаики (загружены и декодированы),
  шрифты, картинки, которые видны в первом экране, и готовность модулей (шейдеры собраны, первый
  кейс смонтирован — их обещания модули кладут в PENUMBRA_UI.preparation).
  У каждой задачи свой таймаут: задача, которая не успела, считается пройденной для счётчика
  и продолжает грузиться дальше — поэтому счётчик не может застрять на 99. Искусственных пауз нет.
  Картинки ниже первого экрана не декодируем: их грузит браузер, когда до них дойдёт прокрутка.

  Всё необязательное (прогрев сайтов-кейсов: их скрипты, стили и первая картинка) идёт после
  загрузчика, в простое браузера (requestIdleCallback), через тот же пул с ограничением
  параллельных запросов — чтобы не отнимать сеть у того, что человек видит сейчас.

  API: REBIS_PRELOAD.pool(n) → run(fn) | timeout(promise, ms) | image(src, pool) | idle(fn) |
       prepare(tasks, onProgress) → Promise<результаты> (задачи: { weight, run, timeout, required }).
*/
(() => {
  'use strict';

  // очередь с ограничением одновременных задач
  function pool(limit) {
    let active = 0;
    const queue = [];
    const next = () => {
      while (active < limit && queue.length) {
        const { fn, resolve, reject } = queue.shift();
        active++;
        Promise.resolve().then(fn).then(resolve, reject).finally(() => { active--; next(); });
      }
    };
    return { run: (fn) => new Promise((resolve, reject) => { queue.push({ fn, resolve, reject }); next(); }) };
  }

  // таймаут не отменяет загрузку — только перестаёт её ждать
  function timeout(promise, ms) {
    let t;
    return Promise.race([promise, new Promise((_, reject) => { t = setTimeout(() => reject(new Error('timeout')), ms); })])
      .finally(() => clearTimeout(t));
  }

  // загрузка и декодирование: картинка готова к отрисовке без паузы на первом кадре
  function image(src, via) {
    const load = () => {
      const im = new Image();
      im.decoding = 'async';
      im.src = src;
      return (im.decode ? im.decode() : new Promise((res, rej) => { im.onload = res; im.onerror = rej; })).then(() => im);
    };
    return via ? via.run(load) : load();
  }

  const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 200));

  // Обязательные задачи: прогресс = доля веса готовых. required: true — без неё не стартуем
  // (её сбой или таймаут отклоняет общий результат); остальные при сбое просто считаются пройденными.
  function prepare(tasks, onProgress) {
    const total = tasks.reduce((s, t) => s + t.weight, 0) || 1;
    let done = 0;
    const tick = (w) => { done += w; onProgress(Math.min(1, done / total)); };
    return Promise.all(tasks.map((t) => {
      const p = timeout(Promise.resolve().then(t.run), t.timeout || 8000);
      const counted = p.finally(() => tick(t.weight));
      return t.required ? counted : counted.catch(() => null);
    }));
  }

  window.REBIS_PRELOAD = { pool, timeout, image, idle, prepare };
})();
