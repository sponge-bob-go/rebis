/*
  Rebis — «гость» превью. Подключается первым скриптом в сайты кейсов.
  Работает только внутри главной страницы: адрес …#preview (окно главы) или …#live (окно «Открыть
  вживую», когда кейсы лежат на другом адресе). Отдельно открытый сайт кейса этот файл не трогает.

  Протокол (тот же, что в js/main.js и js/dive.js):
    главная → кейс: { rebis: 'preview', state: 'pause' | 'play' } — только в #preview;
                     { rebis: 'scroll', y } — прокрутить сайт (когда главная на другом адресе
                     и не может сделать это сама);
    кейс → главная: { rebis: 'ready', scrollHeight } — сайт собран, шрифты готовы;
                     { rebis: 'metrics', scrollHeight } — изменилась высота страницы;
                     { rebis: 'key', key: 'Escape' } — Esc внутри сайта закрывает окно.
  Сообщения принимаются только от своего адреса и от адресов из HOSTS (event.origin проверяется),
  и отправляются только туда же.

  На паузе: кадры requestAnimationFrame откладываются (GSAP и собственные циклы сайта засыпают),
  CSS-анимации и видео останавливаются. При продолжении отложенные кадры запускаются одним кадром,
  поэтому ни один цикл не теряется и не дублируется.
*/
(() => {
  'use strict';
  // Адреса главной страницы, которой разрешено управлять превью, если кейсы живут на другом домене.
  // Пример: ['https://am03.studio', 'https://am03-studio.github.io']. Свой адрес разрешён всегда.
  const HOSTS = [];

  const mode = location.hash === '#preview' ? 'preview' : location.hash === '#live' ? 'live' : '';
  if (!mode || window === window.top) return;
  // адрес главной: у того же источника читаем напрямую, у другого — из ancestorOrigins (Chrome, Safari)
  let host = '';
  try { host = window.top.location.origin; } catch (error) {
    host = (location.ancestorOrigins && location.ancestorOrigins[location.ancestorOrigins.length - 1]) || (document.referrer ? new URL(document.referrer).origin : '');
  }
  const allowed = (origin) => origin === location.origin || HOSTS.includes(origin);
  if (!allowed(host)) return;
  const say = (msg) => { try { window.top.postMessage(msg, host); } catch (error) { /* главная ушла */ } };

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
    if (event.source !== window.top || !allowed(event.origin) || !data || typeof data.rebis !== 'string') return;
    if (data.rebis === 'preview' && mode === 'preview') set(data.state === 'pause');
    else if (data.rebis === 'scroll' && Number.isFinite(data.y)) {
      document.documentElement.style.scrollBehavior = 'auto';
      window.scrollTo({ top: data.y, behavior: 'instant' });
    }
  });

  // Esc внутри сайта закрывает окно на главной
  addEventListener('keydown', (event) => { if (event.key === 'Escape') say({ rebis: 'key', key: 'Escape' }); });

  // готовность и высота страницы — главная по ним считает, докуда листать
  const height = () => (document.scrollingElement || document.documentElement).scrollHeight;
  let last = 0;
  function metrics() {
    const h = height();
    if (h === last) return;
    last = h;
    say({ rebis: 'metrics', scrollHeight: h });
  }
  function ready() {
    const done = () => {
      last = height();
      say({ rebis: 'ready', scrollHeight: last });
      if (window.ResizeObserver) {
        const watch = new ResizeObserver(metrics);
        watch.observe(document.documentElement);
        if (document.body) watch.observe(document.body);
      }
    };
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(done, done);
  }
  if (document.readyState === 'complete') ready(); else addEventListener('load', ready, { once: true });
})();
