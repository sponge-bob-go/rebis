/*
  Rebis — избранные работы.
  Каждый проект — отдельная глава на весь экран:
  1. Глава наезжает на предыдущую, предыдущая уходит вглубь (уменьшается, темнеет).
  2. Обложка с названием на весь экран схлопывается в окно браузера.
  3. В окне живёт настоящий сайт: он прокручивается вместе со страницей,
     рядом телефон с мобильной версией идёт в том же ритме.
  4. Слои двигаются с разной скоростью (параллакс), окно поворачивается за курсором.
  Внизу — полосы прогресса по всем проектам, по ним можно перейти к любому.

  Скорость. Сайт кейса того же адреса живёт в потоке главной, поэтому во время прокрутки его не трогаем:
  в окне едет лёгкий длинный снимок (img/cases/shot/<slug>.webp, сдвиг transform), сайт стоит на паузе;
  через ~¼ с покоя сайт прокручивается на то же место и проявляется поверх снимка (perf.caseShots).
  Если кейсы вынесены на другой домен (casesOrigin), сайт работает в своём процессе: прокрутку передаём
  сообщением каждый кадр, снимок не нужен. Протокол — в js/main.js (PENUMBRA_UI.cases) и js/preview-guest.js.
  Каждый кадр стиль пишется только если значение изменилось (put); фон листа — отдельный слой,
  поэтому скругление листа при въезде не перерисовывает весь экран.
*/
(() => {
  'use strict';
  const stage = document.getElementById('dp-stage');
  const section = document.getElementById('cases');
  if (!stage || !section) return;
  const projects = window.PENUMBRA.cases.filter((p) => p.featured);
  const reduced = document.documentElement.classList.contains('rm');
  const fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (v) => { const t = clamp(v); return t * t * (3 - 2 * t); };
  const range = (a, b, v) => ease((v - a) / (b - a));
  const expo = (v) => { const t = clamp(v); return t === 1 ? 1 : 1 - Math.pow(2, -10 * t); };
  const inOut = (v) => { const t = clamp(v); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  const pad = (n) => String(n).padStart(2, '0');
  // запись стиля только при изменении: одинаковые значения не трогают стиль и не будят перерисовку
  const put = (el, prop, v) => { if (el['_' + prop] !== v) { el['_' + prop] = v; el.style[prop] = v; } };
  const travel = { morpho: 4.25, versana: 4.7, sds: 3.15, 'calypso-studio': 3.4, 'tandem-site': 4.6 };
  const letters = (t) => [...t].map((ch, i) => ch === ' ' ? ' ' : `<span style="--i:${i}">${ch}</span>`).join('');
  const total = projects.length;
  const FX = window.REBIS_CASE_FX || {};
  const CASES = window.PENUMBRA_UI.cases || { remote: false, url: (c) => c.path, tell() {}, listen() {}, forget() {} };
  const REMOTE = CASES.remote;
  const SHOTS = !reduced && !REMOTE && window.PENUMBRA.perf?.caseShots !== false;
  // высота сайта при ширине 1440 — на ней сняты снимки; по отношению к живой высоте находим то же место
  const SITE_H = { morpho: 15136, versana: 18703, sds: 11450, 'calypso-studio': 4950, 'tandem-site': 13587 };

  // Разбираем разметку без запуска приложений. У каждого проекта своя
  // последовательная очередь, поэтому быстрый проект не ждёт медленный.
  function localUrl(path, base) {
    if (!path) return '';
    const url = new URL(path, base);
    return url.origin === location.origin && url.protocol === location.protocol ? url.href : '';
  }
  async function preparePicture(node, base) {
    // Позволяем браузеру выбрать поддерживаемый формат и размер для текущего DPR.
    const picture = document.createElement('picture');
    const sources = node.parentElement?.matches('picture') ? node.parentElement.querySelectorAll('source') : [];
    const image = new Image();
    image.fetchPriority = 'low';
    for (const original of [...sources, node]) {
      const item = original === node ? image : document.createElement('source');
      for (const key of ['media', 'type', 'sizes']) {
        if (original.hasAttribute(key)) item.setAttribute(key, original.getAttribute(key));
      }
      const set = original.getAttribute('srcset');
      if (set) {
        item.srcset = set.split(',').map(candidate => {
          const [path, width] = candidate.trim().split(/\s+/);
          const url = localUrl(path, base);
          return url ? [url, width].filter(Boolean).join(' ') : '';
        }).filter(Boolean).join(', ');
      }
      picture.append(item);
    }
    const src = localUrl(node.getAttribute('src'), base);
    if (src) image.src = src;
    await image.decode();
  }
  async function warmProject(project) {
    const base = localUrl(project.path, location.href);
    if (!base) return;
    const options = { priority: 'low' };
    const response = await fetch(base, options);
    if (!response.ok) return;
    const template = document.createElement('template');
    template.innerHTML = await response.text();
    const urls = new Set();
    const selector = 'script[src], link[rel="stylesheet"], link[rel="modulepreload"], link[rel="preload"]:not([as="image"])';
    for (const node of template.content.querySelectorAll(selector)) {
      const url = localUrl(node.getAttribute('src') || node.getAttribute('href'), base);
      if (url) urls.add(url);
    }
    for (const url of urls) {
      try {
        const asset = await fetch(url, options);
        await asset.blob();
      } catch (error) { console.warn('Rebis preload', url, error); }
    }
    // только первая картинка сайта (её видно сразу при открытии); остальные сайт догрузит сам
    const first = template.content.querySelector('img[src]');
    if (first) {
      try { await preparePicture(first, base); }
      catch (error) { console.warn('Rebis image', project.slug, error); }
    }
  }
  // Прогрев остальных кейсов не задерживает загрузчик: после старта страницы, в простое браузера,
  // по два сайта одновременно (js/preload.js).
  if (!reduced && !REMOTE && location.protocol !== 'file:' && !navigator.connection?.saveData && window.REBIS_PRELOAD) {
    const warm = window.REBIS_PRELOAD.pool(2);
    document.addEventListener('penumbra:ready', () => window.REBIS_PRELOAD.idle(() => {
      for (const project of projects.slice(1)) warm.run(() => warmProject(project)).catch(error => console.warn('Rebis preload', project.slug, error));
    }), { once: true });
  }

  // ---------- Разметка ----------
  const plates = {
    morpho: ['cases/morpho/assets/art/morpho-valley-canopy.webp'],
    versana: ['cases/versana/img/kitchen.png', 'cases/versana/img/wardrobe.png'],
    sds: Array(2).fill('img/cases/full/sds-m.webp'),
    'calypso-studio': ['cases/calypso-studio/img/calla.jpg', 'cases/calypso-studio/img/editorial-1024.jpg'],
    'tandem-site': ['chrome-wide-1500', 'kiwi-420', 'summer-640', 'lemon-640', 'coral-wide-960'].map(n => 'cases/tandem-site/img/' + n + '.webp')
  };
  function scenery(slug) {
    return (plates[slug] || []).map(src =>
      '<img alt="" decoding="async" loading="lazy" src="' + src + '">').join('');
  }

  const scenes = projects.map((project, index) => {
    const article = document.createElement('article');
    article.className = `dp-p dp-${project.slug}${index % 2 ? ' dp-flip' : ''}`;
    article.style.setProperty('--bg-c', project.bg);
    article.innerHTML = `
      <div class="dp-track">
        <div class="dp-sheet">
          <div class="dp-backdrop" aria-hidden="true"><i class="dp-bg"></i></div>
          <p class="dp-ghost" aria-hidden="true"><span>${project.title}</span><span>${project.title}</span></p>
          <div class="dp-copy">
            <p class="dp-idx"><span>${pad(index + 1)}</span><i></i><span>${pad(total)}</span></p>
            <p class="dp-field"><span>${project.field}</span><span>${project.city}</span></p>
            <h3 aria-label="${project.title}"><span class="dp-letters" aria-hidden="true">${letters(project.title)}</span></h3>
            <p class="dp-note">${project.note || ''}</p>
            <button type="button" class="dp-open" data-magnet><span data-depth=".05">Открыть сайт вживую</span><i aria-hidden="true"><b data-depth=".2">↗</b></i></button>
          </div>
          <div class="dp-win">
            <div class="dp-tilt">
              <div class="dp-screen" data-cursor="Открыть ↗">
                <div class="dp-view" aria-hidden="true">
                  <picture>
                    <source media="(max-aspect-ratio:1/1)" srcset="img/cases/full/${project.slug}-m.webp">
                    <img alt="" decoding="async" loading="lazy" src="img/cases/${project.slug}.webp">
                  </picture>
                  ${SHOTS && SITE_H[project.slug] ? '<div class="dp-shot"><img alt="" decoding="async"></div>' : ''}
                </div>
                <i class="dp-glare" aria-hidden="true"></i>
              </div>
            </div>
            <div class="dp-art" aria-hidden="true">${scenery(project.slug)}</div>
          </div>
          <i class="dp-shade" aria-hidden="true"></i>
          <div class="dp-cover" aria-hidden="true">
            <i class="dp-cover-bg"></i>
            ${reduced || !FX[project.slug] ? '' : FX[project.slug].markup({ project })}
            <p class="dp-cover-t" style="--n:${[...project.title].length}">${letters(project.title)}</p>
            <p class="dp-cover-k"><span>Кейс ${pad(index + 1)}</span><span>${project.field}</span></p>
            <p class="dp-cover-s">Листайте</p>
          </div>
        </div>
      </div>`;
    stage.append(article);
    const q = (s) => article.querySelector(s);
    const scene = {
      project, index, article,
      sheet: q('.dp-sheet'), backdrop: q('.dp-bg'), ghost: q('.dp-ghost'), copy: q('.dp-copy'),
      win: q('.dp-win'), tilt: q('.dp-tilt'), screen: q('.dp-screen'), view: q('.dp-view'),
      glare: q('.dp-glare'), art: q('.dp-art'),
      shade: q('.dp-shade'), cover: q('.dp-cover'), coverBg: q('.dp-cover-bg'), coverT: q('.dp-cover-t'),
      coverLetters: [...article.querySelectorAll('.dp-cover-t > span:not(.cx-band)')],
      coverK: q('.dp-cover-k'), coverS: q('.dp-cover-s'),
      shot: q('.dp-shot'), shotImg: q('.dp-shot img'), shotLoaded: false, shotOn: false, vw: 0,
      fx: {}, scenario: reduced ? null : FX[project.slug] || null,
      progress: 0, enter: reduced ? 1 : 0, exit: 0, position: 0, y: null,
      frame: null, ready: false, height: 0, maxScroll: 0, rect: null, on: false, visible: false, dirty: true
    };
    if (!reduced) {
      scene.covered = true;
      scene.sheet.classList.add('covered');
    }
    scene.observer = new ResizeObserver(() => measure(scene));
    // живой сайт главы переезжает в окно «вживую» без перезапуска (js/main.js) и возвращается обратно
    const lend = () => (scene.ready && scene.frame ? {
      frame: scene.frame, ready: true, screen: scene.screen, view: scene.view,
      take() { if (scene.shotOn) shotOut(scene); setPlay(scene, true); scene.lent = true; },
      targetY: () => targetY(scene),
      give() { scene.lent = false; fit(scene); scene.dirty = true; }
    } : null);
    const open = () => window.PENUMBRA_UI.openLive(project, scene.y || 0, scene.screen || scene.win, lend());
    const button = q('.dp-open');
    button.setAttribute('aria-label', `Открыть сайт ${project.title} вживую`);
    button.addEventListener('click', open);
    scene.screen.addEventListener('click', open);
    return scene;
  });

  // ---------- Живой сайт в окне ----------
  // Сайт в окне свёрстан ровно под размер окна «Открыть вживую» (у окна главы та же пропорция, --live-ar):
  // показываем его уменьшенным, а при открытии он только увеличивается — без новой раскладки.
  const liveSize = window.PENUMBRA_UI.liveSize;
  function fit(scene) {
    const width = scene.view.clientWidth;
    const height = scene.view.clientHeight;
    if (!width || !height || scene.lent) return;
    const baseWidth = liveSize && liveSize.w > 0 ? liveSize.w : width / height < 0.94 ? 390 : Math.max(1280, width);
    const scale = width / baseWidth;
    scene.vw = width;
    scene.height = Math.max(liveSize && liveSize.h > 0 ? liveSize.h : 0, Math.ceil(height / scale));
    if (scene.frame) {
      scene.frame.style.width = baseWidth + 'px';
      scene.frame.style.height = scene.height + 'px';
      scene.frame.style.transform = `scale(${scale})`;
    }
    scene.y = null;
  }
  const targetY = (scene) => Math.round(scene.position * Math.min(scene.maxScroll, scene.height * (travel[scene.project.slug] || 3)));
  function scrollSite(scene) {
    if (!scene.ready || scene.lent) return;
    const y = targetY(scene);
    if (scene.shotOn) {
      // снимок вместо сайта: то же место страницы, только сдвиг картинки
      const full = scene.maxScroll + scene.height;
      const off = y * (SITE_H[scene.project.slug] / full) * (scene.vw / 1440);
      const t = `translate3d(0,${(-off).toFixed(1)}px,0)`;
      if (scene.shotT !== t) { scene.shotT = t; scene.shot.style.transform = t; }
      return;
    }
    if (scene.y === y) return;
    scene.y = y;
    if (REMOTE) CASES.tell(scene.frame, { rebis: 'scroll', y });
    else scene.frame.contentWindow.scrollTo({ top: y, behavior: 'instant' });
  }
  function measure(scene, scrollHeight) {
    if (!scene.ready) return;
    if (REMOTE) { if (scrollHeight) scene.siteHeight = scrollHeight; }
    else scene.siteHeight = scene.frame.contentDocument.scrollingElement.scrollHeight;
    scene.maxScroll = Math.max(0, (scene.siteHeight || 0) - scene.height);
    scrollSite(scene);
  }
  // Снимок на время прокрутки: показываем сразу (без перехода), убираем плавно, когда сайт уже на месте.
  function loadShot(scene) {
    if (!scene.shotImg || scene.shotImg.src) return;
    scene.shotImg.src = 'img/cases/shot/' + scene.project.slug + '.webp';
    scene.shotImg.decode().then(() => { scene.shotLoaded = true; }, () => {});
  }
  function shotIn(scene) {
    scene.shotOn = true;
    scene.shotT = null;
    scene.view.classList.add('is-shot');
    setPlay(scene, false);
    scrollSite(scene);
  }
  function shotOut(scene) {
    scene.shotOn = false;
    scene.y = null;
    scrollSite(scene);
    setPlay(scene, true);
    // два кадра: сайт успевает перерисоваться на новом месте до того, как снимок начнёт таять
    requestAnimationFrame(() => requestAnimationFrame(() => { if (!scene.shotOn) scene.view.classList.remove('is-shot'); }));
  }
  function shouldMount(scene) {
    const route = window.lenis?.isScrolling && window.lenis.userData;
    return !route?.skipPreviews && (route?.preview == null || route.preview === scene.index);
  }
  function mount(scene, prepared = () => {}) {
    if (scene.frame) return;
    const frame = document.createElement('iframe');
    scene.frame = frame;
    frame.tabIndex = -1;
    frame.title = scene.project.title;
    fit(scene);
    loadShot(scene);
    if (REMOTE) {
      // другой процесс: документ недоступен, о готовности и высоте сайт сообщает сам
      frame.addEventListener('load', () => {
        CASES.listen(frame, (d) => {
          if (scene.frame !== frame) return;
          if (d.rebis === 'ready' && !scene.ready) {
            scene.ready = true;
            measure(scene, d.scrollHeight);
            scene.view.classList.add('is-ready');
            scene.playing = null;
            setPlay(scene, scene.visible && !scene.covered);
            prepared();
          } else if (d.rebis === 'metrics') measure(scene, d.scrollHeight);
        });
      }, { once: true });
      setTimeout(() => { if (scene.frame === frame && !scene.ready) prepared(); }, 8000);
      frame.src = CASES.url(scene.project) + '#preview';
      scene.view.append(frame);
      return;
    }
    frame.addEventListener('load', async () => {
      if (scene.frame !== frame) return prepared();
      const doc = frame.contentDocument;
      if (!doc?.body || !doc.body.childElementCount) return prepared();
      await doc.fonts.ready;
      if (scene.frame !== frame || frame.contentDocument !== doc) return prepared();
      doc.documentElement.style.scrollBehavior = 'auto';
      scene.observer.observe(doc.body);
      scene.observer.observe(doc.documentElement);
      scene.ready = true;
      measure(scene);
      scene.view.classList.add('is-ready');
      // сайт в окне сразу засыпает, если глава не на экране (например, первая грузится ещё под загрузчиком)
      scene.playing = null;
      setPlay(scene, scene.visible && !scene.covered);
      prepared();
    }, { once: true });
    frame.src = scene.project.path + '#preview';
    scene.view.append(frame);
  }
  // Пауза превью: сайт в невидимом или закрытом обложкой окне не крутит свои анимации (js/preview-guest.js)
  function setPlay(scene, play) {
    if (scene.lent) return;
    play = play && !window.PENUMBRA_UI.paused;
    if (!scene.frame || !scene.ready || scene.playing === play) return;
    scene.playing = play;
    try { scene.frame.contentWindow.postMessage({ rebis: 'preview', state: play ? 'play' : 'pause' }, CASES.origin || location.origin); } catch (error) { scene.playing = null; }
  }

  // Очередь загрузки. Сайт кейса живёт в том же потоке, что и страница, и его запуск (разбор, скрипты,
  // раскладка) занимает этот поток на десятки–сотни миллисекунд. Плавная прокрутка (Lenis) идёт в том же
  // потоке, поэтому запуск в движении — это рывок прокрутки. Сайты запускаются по одному и только когда
  // прокрутка стоит; пока сайт не запущен, в окне — снимок его первого экрана.
  // Выгрузка — так же: тяжёлая сборка мусора не попадает на движение.
  const mountQueue = [], unloadQueue = new Set();
  let mounting = null, unloadPlanned = false, movedAt = 0;
  if (window.lenis) window.lenis.on('scroll', () => { movedAt = performance.now(); });
  const resting = () => !window.lenis?.isScrolling && performance.now() - movedAt > 260;
  const calm = (f) => {
    const wait = () => {
      if (!resting()) { setTimeout(wait, 120); return; }
      if (window.requestIdleCallback) requestIdleCallback(() => (resting() ? f() : wait()), { timeout: 300 }); else f();
    };
    wait();
  };
  // критический момент: какая-то видимая глава въезжает или её обложка схлопывается
  const critical = () => scenes.some((s) => s.visible && ((s.enter > 0.02 && s.enter < 1) || (s.progress > 0.002 && s.progress < 0.24)));
  function requestMount(scene) {
    unloadQueue.delete(scene);
    if (scene.frame || mountQueue.includes(scene)) return;
    prefetch(scene);
    mountQueue.push(scene);
    pump();
  }
  function pump() {
    if (mounting || !mountQueue.length || window.PENUMBRA_UI.paused) return;
    calm(() => {
      if (mounting || window.PENUMBRA_UI.paused) return;
      const scene = mountQueue.shift();
      if (!scene) return;
      if (scene.frame || !scene.near || !shouldMount(scene)) { pump(); return; }
      // невидимую главу не начинаем грузить во время перехода — подождём
      if (!scene.visible && critical()) { mountQueue.unshift(scene); setTimeout(pump, 160); return; }
      mounting = scene;
      const done = () => { if (mounting === scene) { mounting = null; pump(); } };
      setTimeout(done, 8000);
      mount(scene, done);
    });
  }
  // Страница сайта скачивается заранее, пока прокрутка ещё идёт (сеть не занимает основной поток):
  // в покое запуск начинается сразу из кэша и успевает закончиться до следующего движения.
  const fetched = new Set();
  function prefetch(scene) {
    if (fetched.has(scene) || location.protocol === 'file:' || REMOTE) return;
    fetched.add(scene);
    fetch(scene.project.path).then((r) => r.blob()).catch(() => fetched.delete(scene));
  }
  function requestUnload(scene) {
    const i = mountQueue.indexOf(scene);
    if (i >= 0) mountQueue.splice(i, 1);
    if (scene.frame) unloadQueue.add(scene);
  }
  function flushUnloads() {
    if (!unloadQueue.size || unloadPlanned || critical()) return;
    unloadPlanned = true;
    calm(() => {
      unloadPlanned = false;
      if (critical()) return;
      for (const scene of unloadQueue) if (!scene.near) unload(scene);
      unloadQueue.clear();
    });
  }
  function unload(scene) {
    if (!scene.frame || scene.lent) return;
    scene.observer.disconnect();
    CASES.forget(scene.frame);
    scene.shotOn = false;
    scene.view.classList.remove('is-ready', 'is-shot');
    scene.frame.remove();
    scene.frame = null;
    scene.y = null;
    scene.ready = false;
  }

  // Положение окна внутри листа (без трансформаций) — к нему схлопывается обложка.
  function layout(scene) {
    const w = scene.win, s = scene.sheet;
    const l = w.offsetLeft, t = w.offsetTop;
    const SW = s.clientWidth, SH = s.clientHeight;
    // SW/SH — размер листа: сценарии берут его отсюда, а не читают в кадре
    scene.rect = { l, t, r: SW - l - w.offsetWidth, b: SH - t - w.offsetHeight, w: w.offsetWidth, h: w.offsetHeight, SW, SH };
    scene.radius = parseFloat(getComputedStyle(scene.screen).borderTopLeftRadius) || 0;
    if (scene.scenario?.layout) scene.scenario.layout(scene);
    scene.dirty = true;
  }

  // ---------- Курсор и параллакс ----------
  const mouse = { x: 0, y: 0, tx: 0, ty: 0, gx: 0.5, gy: 0.3 };
  if (fine && !reduced) {
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      mouse.tx = e.clientX / innerWidth * 2 - 1;
      mouse.ty = e.clientY / innerHeight * 2 - 1;
    }, { passive: true });
    document.addEventListener('mouseleave', () => { mouse.tx = 0; mouse.ty = 0; });
  }

  // ---------- Кадр ----------
  function render(scene) {
    const p = scene.progress;
    const { rect } = scene;
    if (!rect) return;
    const mx = mouse.x, my = mouse.y;
    const mobile = innerWidth / innerHeight < 1;

    // 1. Въезд: лист приходит со скруглёнными углами, картинка обложки отстаёт
    const inn = scene.project.slug === 'morpho' && document.querySelector('.manifest.is-optical') ? 1 : scene.enter;
    const R = scene.project.slug === 'morpho' ? 0 : (1 - inn) * (mobile ? 28 : 56);

    // 2. Уход: лист уменьшается и темнеет под следующей главой
    const ex = scene.exit;
    // фон листа — отдельный слой (::before в css/dive.css), поэтому скругление меняет только обрезку, без перерисовки
    if (ex > 0 || R > 0) {
      const round = Math.max(R, ex * 36);
      put(scene.sheet, 'borderRadius', R > 0 ? `${R.toFixed(1)}px ${R.toFixed(1)}px 0 0` : `${round.toFixed(1)}px`);
      put(scene.sheet, 'transform', ex > 0 ? `translate3d(0,${(-ex * 6).toFixed(3)}%,0) scale(${(1 - ex * 0.12).toFixed(4)})` : '');
    } else {
      put(scene.sheet, 'borderRadius', '');
      put(scene.sheet, 'transform', '');
    }
    put(scene.shade, 'opacity', (ex * 0.62).toFixed(3));

    // 3. Обложка схлопывается в окно
    const c = inOut(range(0.015, 0.17, p));
    const fade = range(0.15, 0.215, p);
    if (fade >= 1) {
      put(scene.cover, 'visibility', 'hidden');
    } else {
      put(scene.cover, 'visibility', 'visible');
      const r = rect, fx = scene.scenario;
      // у каждого кейса своя форма маски (js/case-transitions.js); по умолчанию — сжатие к окну
      put(scene.cover, 'clipPath', c === 0 ? 'none' : fx?.clip ? fx.clip(scene, c, R) : `inset(${(r.t * c).toFixed(1)}px ${(r.r * c).toFixed(1)}px ${(r.b * c).toFixed(1)}px ${(r.l * c).toFixed(1)}px round ${(scene.radius * c + R * (1 - c)).toFixed(1)}px)`);
      put(scene.cover, 'opacity', (1 - fade).toFixed(3));
      // картинка обложки: отстаёт при въезде и мягко отдаляется при схлопывании
      const lag = (1 - inn) * 32;
      scene.coverBg.style.transform = `translate3d(${-mx * 1.2}%,${-lag + -my * 1.2}%,0) scale(${1.28 - c * 0.18})`;
      // буквы названия поднимаются из-под маски по очереди, затем уходят вверх и тают
      const n = scene.coverLetters.length;
      scene.coverLetters.forEach((el, i) => {
        const k = n > 1 ? i / (n - 1) : 0;
        const up = expo((inn - 0.15 - k * 0.32) / 0.5);
        const away = range(0.0 + k * 0.035, 0.11 + k * 0.035, p);
        el.style.transform = `translate3d(0,${((1 - up) * 105 - away * 60).toFixed(2)}%,0) rotate(${((1 - up) * 8).toFixed(2)}deg)`;
        el.style.opacity = (1 - away).toFixed(3);
      });
      const k = { c, p, inn, fade, mx, my, vel: velocity, time: performance.now() / 1000 };
      if (fx?.render) fx.render(scene, k);
      scene.coverT.style.transform = `translate3d(${(mx * -1.5).toFixed(3)}vw,${(my * -1).toFixed(3)}vh,0) scale(${(1 - c * 0.3).toFixed(4)})${fx?.title ? fx.title(scene) : ''}`;
      if (fx?.after) fx.after(scene, k);
      scene.coverK.style.opacity = scene.coverS.style.opacity = (inn * (1 - range(0, 0.06, p))).toFixed(3);
    }

    // Непрозрачная обложка полностью закрывает окно до начала сжатия.
    const covered = c === 0;
    // Morpho's rectangular mask encloses the entire iframe until the crossfade.
    scene.covered = covered || (scene.project.slug === 'morpho' && fade === 0);
    scene.sheet.classList.toggle('covered', covered);
    if (covered && !scene.on && scene.position === 0) return;

    // 4. Фон: медленный слой (параллакс по прокрутке и курсору)
    const depth = p - 0.5;
    scene.backdrop.style.transform = `translate3d(${(-mx * 1.6).toFixed(2)}%,${(-depth * 14 - (1 - inn) * 14 - my * 1.6).toFixed(2)}%,0) scale(1.2)`;
    // огромное контурное название позади окна едет вбок
    scene.ghost.style.transform = `translate3d(${(12 - p * 52 + mx * 2).toFixed(2)}%,${(-50 + my * 3).toFixed(2)}%,0)`;

    // 5. Окно: поднимается к центру, затем остаётся; наклон за курсором
    // пока обложка видна, окно стоит ровно под ней; потом оживает
    const live = fade;
    const tiltK = mobile ? 0 : live * (1 - ex);
    const rx = (-my * 5 * tiltK).toFixed(2), ry = (mx * 7 * tiltK).toFixed(2);
    const lift = -Math.max(0, p - 0.2) * (mobile ? 0 : 7);
    scene.glare.style.transform = `translate3d(${mx * 40}%,${my * 40}%,0)`;
    scene.glare.style.opacity = (0.16 * tiltK).toFixed(3);

    scene.position = clamp((p - 0.2) / 0.7);
    const t = scene.position, reveal = range(.16, .29, p);
    const strength = mobile ? .35 : 1;
    const arrival = (1 - inOut(range(.16,.36,p))) * fade * strength;
    let camera = '', art = '';
    switch (scene.project.slug) {
      case 'morpho':
        camera = `rotateX(${-12 * arrival}deg) scale(${1 + .085 * Math.sin(Math.PI * t) * strength})`;
        art = `translate3d(${-mx * 2}%,${18 - 24 * t}%,0)`;
        break;
      case 'versana':
        camera = `rotateY(${(t - .5) * 13 * reveal * strength + 23 * arrival}deg)`;
        art = `translate3d(0,${(t - .5) * 16}%,0)`;
        break;
      case 'sds':
        camera = `translateX(${-10 * arrival}%) rotate(${-3 * reveal * Math.cos(t * Math.PI)}deg)`;
        art = `rotate(${5 - t * 10}deg)`;
        scene.art.firstElementChild.style.transform = `translateY(${-t * 65}%)`;
        scene.art.lastElementChild.style.transform = `translateY(${(t - 1) * 65}%)`;
        break;
      case 'calypso-studio':
        camera = `rotate(${-7 * arrival}deg) scale(${1 - .16 * arrival}) translate3d(${(t - .5) * 6 * reveal * strength}%,0,0)`;
        art = `translate3d(0,${(t - .5) * -18}%,0) rotate(${-5 + t * 8}deg)`;
        break;
      case 'tandem-site':
        camera = `translateY(${12 * arrival}%) rotateX(${18 * arrival}deg) scale(${1 + .04 * Math.sin(t * Math.PI)})`;
        art = `translate3d(${-36 * t}%,0,0)`;
        break;
    }
    scene.art.style.opacity = reveal.toFixed(3);
    scene.art.style.transform = art;
    scene.tilt.style.transform = `translate3d(${mx * 10 * tiltK}px,${lift}vh,0) ${camera} rotateX(${rx}deg) rotateY(${ry}deg)`;

    // 7. Подписи: ведут себя как средний слой
    scene.copy.style.transform = `translate3d(${(mx * -8).toFixed(1)}px,${((0.5 - p) * 6 + my * -0.6).toFixed(2)}vh,0)`;

    // 8. Сайт в окне
    scrollSite(scene);

    // подписи проявляются, когда обложка почти схлопнулась; при возврате назад — снова прячутся
    const on = p > 0.13;
    if (on !== scene.on) { scene.on = on; scene.article.classList.toggle('is-on', on); }
  }

  // ---------- Полосы прогресса ----------
  const hud = document.createElement('nav');
  hud.className = 'dp-hud';
  hud.setAttribute('aria-label', 'Избранные работы');
  hud.innerHTML = scenes.map((s, i) => `
    <button type="button" data-i="${i}" aria-label="${s.project.title}"><span class="dp-hud-t"><b>${pad(i + 1)}</b>${s.project.title}</span><i><u></u></i></button>`).join('');
  section.append(hud);
  const hudBars = [...hud.querySelectorAll('u')];
  const hudBtns = [...hud.querySelectorAll('button')];
  let active = -1;
  hud.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const s = scenes[+b.dataset.i];
    const top = s.article.getBoundingClientRect().top + scrollY;
    const len = s.article.offsetHeight - innerHeight;
    const y = top + len * (reduced ? 0 : 0.24);
    if (window.lenis) window.lenis.scrollTo(y, { userData: { preview: s.index }, duration: 1.6, easing: (t) => 1 - Math.pow(1 - t, 4) }); else scrollTo(0, y);
  });
  function hudUpdate() {
    let cur = 0;
    scenes.forEach((s, i) => {
      hudBars[i].style.transform = `scaleX(${s.progress.toFixed(4)})`;
      if (s.progress > 0 || s.enter > 0.5) cur = i;
    });
    if (cur !== active) {
      active = cur;
      hudBtns.forEach((b, i) => b.classList.toggle('on', i === cur));
      hud.dataset.tone = projects[cur].theme;
    }
  }

  if (reduced) {
    scenes.forEach((s) => { s.article.classList.add('is-on'); });
  }

  // ---------- Прокрутка ----------
  scenes.forEach((scene, index) => {
    const last = index === scenes.length - 1;
    if (!reduced) {
      ScrollTrigger.create({
        trigger: scene.article, start: 'top bottom', end: 'top top',
        onUpdate: (self) => { scene.enter = self.progress; scene.dirty = true; },
        onRefresh: (self) => { scene.enter = self.progress; scene.dirty = true; }
      });
      ScrollTrigger.create({
        trigger: scene.article, start: 'top top', end: 'bottom bottom',
        onUpdate: (self) => { scene.progress = self.progress; scene.dirty = true; },
        onRefresh: (self) => { scene.progress = self.progress; scene.dirty = true; }
      });
      if (!last) {
        ScrollTrigger.create({
          trigger: scene.article, start: 'bottom bottom', end: 'bottom top',
          onUpdate: (self) => { scene.exit = self.progress; scene.dirty = true; },
          onRefresh: (self) => { scene.exit = self.progress; scene.dirty = true; }
        });
      }
    }
    function visibility(self) {
      scene.visible = self.isActive;
      scene.article.classList.toggle('in-view', scene.visible);
      if (!scene.visible) setPlay(scene, false);
      scene.dirty = true;
    }
    ScrollTrigger.create({
      trigger: scene.article, start: 'top bottom', end: 'bottom top',
      onToggle: visibility, onRefresh: visibility
    });
    function sync(self) {
      scene.near = self.isActive;
      if (!reduced && scene.project.slug === 'morpho') {
        scene.article.classList.toggle('prepare-cover', scene.near);
        if (scene.near && !scene.visible && self.direction > 0) render(scene);
      }
      // Первая глава остаётся загруженной, пока страница выше неё: к ней приходят чаще всего.
      if (!scene.near) {
        if (index !== 0 || reduced || self.progress === 1) { if (reduced) unload(scene); else requestUnload(scene); }
      } else if (shouldMount(scene)) { if (reduced) mount(scene); else requestMount(scene); }
    }
    ScrollTrigger.create({
      trigger: scene.article,
      // Окно готовится заранее (за ¾ экрана до главы) и держится ещё экран после неё.
      start: reduced ? 'top bottom' : 'top 175%',
      end: reduced ? 'bottom top' : 'bottom -110%',
      onToggle: sync, onRefresh: sync
    });
  });
  ScrollTrigger.create({
    trigger: section, start: 'top -20%', end: 'bottom 40%',
    onToggle: (self) => hud.classList.toggle('is-in', self.isActive)
  });

  let velocity = 0;
  const root = document.documentElement;
  document.addEventListener('rebis:visibility', () => {
    if (!window.PENUMBRA_UI.paused) pump();
    for (const s of scenes) setPlay(s, s.visible && !s.covered);
  });
  function frame() {
    // открыт живой сайт (js/main.js): страница под окном неподвижна, главы не пересчитываем
    if (root.classList.contains('is-live')) return;
    mouse.x += (mouse.tx - mouse.x) * 0.075;
    mouse.y += (mouse.ty - mouse.y) * 0.075;
    velocity += ((window.lenis?.velocity || 0) - velocity) * 0.2;
    const moving = Math.abs(mouse.tx - mouse.x) + Math.abs(mouse.ty - mouse.y) > 0.0005;
    // Lenis сбрасывает userData и при завершении, и при ручном перехвате.
    // При навигации через несколько глав показываем их обложки без запуска приложений.

    let changed = false;
    for (const s of scenes) {
      if (s.near && !s.frame && shouldMount(s)) requestMount(s);
      if (!s.visible) continue;
      // живые сценарии обложки (пыльца, блик) — каждый кадр, пока обложка на экране
      const liveCover = s.scenario?.live && s.cover.style.visibility !== 'hidden' && s.enter > 0;
      if (liveCover && !s.scenario.animate) s.dirty = true;
      if (s.dirty) changed = true;
      // прокрутка идёт по этой главе — снимок; встали — живой сайт (проверяем до кадра: он сам двигает сайт)
      if (SHOTS && s.ready && !s.lent && s.shotLoaded) {
        if (!s.shotOn && !s.covered && !resting() && s.y !== null && (s.dirty || targetY(s) !== s.y)) { s.position = clamp((s.progress - 0.2) / 0.7); if (targetY(s) !== s.y) shotIn(s); }
        else if (s.shotOn && (resting() || s.covered)) shotOut(s);
      }
      if (s.dirty || moving) { s.dirty = false; render(s); }
      if (s.scenario?.animate && s.cover.style.visibility !== 'hidden' && s.enter > 0) {
        s.scenario.animate(s, performance.now() / 1000);
      }
      setPlay(s, !s.covered && !s.shotOn && !document.hidden);
    }
    if (changed) hudUpdate();
    flushUnloads();
  }

  function relayout() {
    for (const s of scenes) { layout(s); fit(s); measure(s); }
  }
  const resize = new ResizeObserver(() => relayout());
  scenes.forEach((s) => resize.observe(s.view));
  addEventListener('resize', relayout);
  if (document.fonts) document.fonts.ready.then(relayout);
  relayout();

  if (reduced) {
    scenes.forEach((s) => { s.visible = true; s.progress = 0.5; s.position = 0; });
    return;
  }
  if (scenes.length && !scenes[0].frame && location.protocol !== 'file:') {
    window.PENUMBRA_UI.preparation.push(new Promise(resolve => mount(scenes[0], resolve)));
  }
  window.PENUMBRA_UI.watchSection(section, frame);
})();
