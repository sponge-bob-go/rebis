/*
  Rebis — «гость» превью. Подключается первым скриптом в сайты кейсов.
  Работает только когда сайт открыт внутри главной страницы как превью (адрес …#preview во фрейме
  того же сайта). Отдельно открытый сайт кейса этот файл не трогает.

  Главная страница сообщает фрейму, виден ли он: { rebis: 'preview', state: 'pause' | 'play' }.
  На паузе: кадры requestAnimationFrame откладываются (GSAP и собственные циклы сайта засыпают),
  CSS-анимации и видео останавливаются. При продолжении отложенные кадры запускаются одним кадром,
  поэтому ни один цикл не теряется и не дублируется.
*/
(() => {
  'use strict';
  if (location.hash !== '#preview' || window === window.top) return;
  try { if (window.top.location.origin !== location.origin) return; } catch (error) { return; }

  const raf = window.requestAnimationFrame.bind(window);
  const caf = window.cancelAnimationFrame.bind(window);
  const waiting = new Map();
  let paused = false, next = 0x40000000;
  window.requestAnimationFrame = (callback) => {
    if (!paused) return raf(callback);
    const id = ++next;
    waiting.set(id, callback);
    return id;
  };
  window.cancelAnimationFrame = (id) => { if (!waiting.delete(id)) caf(id); };

  const freeze = document.createElement('style');
  freeze.textContent = '*,*::before,*::after{animation-play-state:paused!important}';
  const stopped = new Set();

  function set(pause) {
    if (pause === paused) return;
    paused = pause;
    if (pause) {
      document.head.append(freeze);
      for (const video of document.querySelectorAll('video')) if (!video.paused) { video.pause(); stopped.add(video); }
      return;
    }
    freeze.remove();
    for (const video of stopped) video.play().catch(() => {});
    stopped.clear();
    if (!waiting.size) return;
    const callbacks = [...waiting.values()];
    waiting.clear();
    raf((time) => { for (const callback of callbacks) callback(time); });
  }
  addEventListener('message', (event) => {
    const data = event.data;
    if (event.origin !== location.origin || !data || data.rebis !== 'preview') return;
    set(data.state === 'pause');
  });
})();
