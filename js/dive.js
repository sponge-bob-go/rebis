/*
  Rebis — избранные работы.
  Каждый проект — отдельная глава на весь экран:
  1. Глава наезжает на предыдущую, предыдущая уходит вглубь (уменьшается, темнеет).
  2. Обложка с названием на весь экран схлопывается в окно браузера.
  3. В окне живёт настоящий сайт: он прокручивается вместе со страницей,
     рядом телефон с мобильной версией идёт в том же ритме.
  4. Слои двигаются с разной скоростью (параллакс), окно поворачивается за курсором.
  Внизу — полосы прогресса по всем проектам, по ним можно перейти к любому.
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
  const travel = { morpho: 4.25, versana: 4.7, sds: 3.15, 'calypso-studio': 3.4, 'tandem-site': 4.6 };
  const letters = (t) => [...t].map((ch, i) => ch === ' ' ? ' ' : `<span style="--i:${i}">${ch}</span>`).join('');
  const total = projects.length;

  // ---------- Разметка ----------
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
            <button type="button" class="dp-open" data-magnet><span data-magnet-in>Открыть сайт вживую</span><i aria-hidden="true">↗</i></button>
          </div>
          <div class="dp-win">
            <div class="dp-tilt">
              <div class="dp-screen" data-cursor="Открыть ↗">
                <div class="dp-bar" aria-hidden="true"><i></i><i></i><i></i><span>${project.title.toLowerCase().replace(/\s+/g, '-')}.ru</span></div>
                <div class="dp-view" aria-hidden="true">
                  <picture>
                    <source media="(max-aspect-ratio:1/1)" srcset="img/cases/full/${project.slug}-m.webp">
                    <img alt="" decoding="async" loading="lazy" src="img/cases/${project.slug}.webp">
                  </picture>
                </div>
                <i class="dp-glare" aria-hidden="true"></i>
              </div>
            </div>
            <div class="dp-phone" aria-hidden="true"><i style="background-image:url('img/cases/full/${project.slug}-m.webp')"></i></div>
          </div>
          <div class="dp-cover" aria-hidden="true">
            <i class="dp-cover-bg"></i>
            <p class="dp-cover-t">${letters(project.title)}</p>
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
      glare: q('.dp-glare'), phone: q('.dp-phone'), phoneImg: q('.dp-phone i'),
      cover: q('.dp-cover'), coverBg: q('.dp-cover-bg'), coverT: q('.dp-cover-t'),
      coverLetters: [...article.querySelectorAll('.dp-cover-t span')],
      coverK: q('.dp-cover-k'), coverS: q('.dp-cover-s'),
      progress: 0, enter: reduced ? 1 : 0, exit: 0, position: 0, y: null,
      frame: null, ready: false, height: 0, maxScroll: 0, rect: null, on: false, visible: false, dirty: true
    };
    scene.observer = new ResizeObserver(() => measure(scene));
    const open = () => window.PENUMBRA_UI.openLive(project, scene.y || 0);
    const button = q('.dp-open');
    button.setAttribute('aria-label', `Открыть сайт ${project.title} вживую`);
    button.addEventListener('click', open);
    scene.screen.addEventListener('click', open);
    return scene;
  });

  // ---------- Живой сайт в окне ----------
  function fit(scene) {
    const width = scene.view.clientWidth;
    const height = scene.view.clientHeight;
    if (!width || !height) return;
    const mobile = width / height < 0.94;
    const baseWidth = mobile ? 390 : Math.max(1280, width);
    const scale = width / baseWidth;
    scene.height = Math.round(height / scale);
    if (scene.frame) {
      scene.frame.style.width = baseWidth + 'px';
      scene.frame.style.height = scene.height + 'px';
      scene.frame.style.transform = `scale(${scale})`;
    }
    scene.y = null;
  }
  function scrollSite(scene) {
    if (!scene.ready) return;
    const distance = Math.min(scene.maxScroll, scene.height * (travel[scene.project.slug] || 3));
    const y = Math.round(scene.position * distance);
    if (scene.y === y) return;
    scene.y = y;
    scene.frame.contentWindow.scrollTo({ top: y, behavior: 'instant' });
  }
  function measure(scene) {
    if (!scene.ready) return;
    const doc = scene.frame.contentDocument;
    scene.maxScroll = Math.max(0, doc.scrollingElement.scrollHeight - scene.height);
    scrollSite(scene);
  }
  function mount(scene) {
    if (scene.frame) return;
    const frame = document.createElement('iframe');
    scene.frame = frame;
    frame.tabIndex = -1;
    frame.title = scene.project.title;
    fit(scene);
    frame.addEventListener('load', async () => {
      if (scene.frame !== frame) return;
      const doc = frame.contentDocument;
      if (!doc?.body || !doc.body.childElementCount) return;
      await doc.fonts.ready;
      if (scene.frame !== frame || frame.contentDocument !== doc) return;
      doc.documentElement.style.scrollBehavior = 'auto';
      scene.observer.observe(doc.body);
      scene.observer.observe(doc.documentElement);
      scene.ready = true;
      measure(scene);
      scene.view.classList.add('is-ready');
    }, { once: true });
    frame.src = scene.project.path + '#preview';
    scene.view.append(frame);
  }
  function unload(scene) {
    if (!scene.frame) return;
    scene.observer.disconnect();
    scene.view.classList.remove('is-ready');
    scene.frame.remove();
    scene.frame = null;
    scene.y = null;
    scene.ready = false;
  }

  // Положение окна внутри листа (без трансформаций) — к нему схлопывается обложка.
  function layout(scene) {
    const w = scene.win, s = scene.sheet;
    const l = w.offsetLeft, t = w.offsetTop;
    scene.rect = { l, t, r: s.clientWidth - l - w.offsetWidth, b: s.clientHeight - t - w.offsetHeight, w: w.offsetWidth, h: w.offsetHeight };
    scene.radius = parseFloat(getComputedStyle(scene.screen).borderTopLeftRadius) || 14;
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
    const inn = scene.enter;
    const R = (1 - inn) * (mobile ? 28 : 56);

    // 2. Уход: лист уменьшается и темнеет под следующей главой
    const ex = scene.exit;
    if (ex > 0 || R > 0) {
      const round = Math.max(R, ex * 36);
      scene.sheet.style.clipPath = R > 0 ? `inset(0 round ${R}px ${R}px 0 0)` : `inset(0 round ${round}px)`;
      scene.sheet.style.transform = ex > 0 ? `translate3d(0,${-ex * 6}%,0) scale(${1 - ex * 0.12})` : '';
    } else {
      scene.sheet.style.clipPath = '';
      scene.sheet.style.transform = '';
    }
    scene.sheet.style.setProperty('--shade', (ex * 0.62).toFixed(3));

    // 3. Обложка схлопывается в окно
    const c = inOut(range(0.015, 0.17, p));
    const fade = range(0.15, 0.215, p);
    if (fade >= 1) {
      if (scene.cover.style.visibility !== 'hidden') scene.cover.style.visibility = 'hidden';
    } else {
      scene.cover.style.visibility = 'visible';
      const r = rect;
      scene.cover.style.clipPath = `inset(${(r.t * c).toFixed(1)}px ${(r.r * c).toFixed(1)}px ${(r.b * c).toFixed(1)}px ${(r.l * c).toFixed(1)}px round ${(scene.radius * c + R * (1 - c)).toFixed(1)}px)`;
      scene.cover.style.opacity = (1 - fade).toFixed(3);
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
      scene.coverT.style.transform = `translate3d(${mx * -1.5}vw,${my * -1}vh,0) scale(${1 - c * 0.3})`;
      scene.coverK.style.opacity = scene.coverS.style.opacity = (inn * (1 - range(0, 0.06, p))).toFixed(3);
    }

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
    const lift = -Math.max(0, p - 0.2) * (mobile ? 3 : 7);
    scene.tilt.style.transform = `translate3d(${(mx * 10 * tiltK).toFixed(1)}px,${lift.toFixed(2)}vh,0) rotateX(${rx}deg) rotateY(${ry}deg)`;
    scene.glare.style.background = `radial-gradient(60% 70% at ${50 + mx * 40}% ${30 + my * 40}%,rgba(255,255,255,${(0.16 * tiltK).toFixed(3)}),transparent 70%)`;

    // 6. Телефон: быстрый передний слой, мобильная версия листается синхронно
    const ph = range(0.16, 0.3, p);
    scene.phone.style.opacity = ph.toFixed(3);
    scene.phone.style.transform = `translate3d(${(mx * 26 + (1 - ph) * 40 * (scene.index % 2 ? -1 : 1)).toFixed(1)}px,${((0.55 - p) * 22 + my * 1.8).toFixed(2)}vh,0) rotate(${((scene.index % 2 ? -1 : 1) * (4 - 3 * ph) + mx * 2).toFixed(2)}deg)`;
    scene.phoneImg.style.backgroundPosition = `50% ${(scene.position * 62).toFixed(2)}%`;

    // 7. Подписи: ведут себя как средний слой
    scene.copy.style.transform = `translate3d(${(mx * -8).toFixed(1)}px,${((0.5 - p) * 6 + my * -0.6).toFixed(2)}vh,0)`;

    // 8. Сайт в окне
    scene.position = clamp((p - 0.2) / 0.7);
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
    if (window.lenis) window.lenis.scrollTo(y, { duration: 1.6, easing: (t) => 1 - Math.pow(1 - t, 4) }); else scrollTo(0, y);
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
    // видимость: только видимые главы пересчитываются каждый кадр
    ScrollTrigger.create({
      trigger: scene.article, start: 'top bottom', end: last || reduced ? 'bottom top' : 'bottom -100%',
      onToggle: (self) => { scene.visible = self.isActive; scene.dirty = true; },
      onRefresh: (self) => { scene.visible = self.isActive; }
    });
    // iframe живёт, пока глава рядом с кадром
    function sync(self) { if (self.isActive) mount(scene); else unload(scene); }
    ScrollTrigger.create({
      trigger: scene.article,
      start: index === 0 ? 'top 150%' : reduced ? 'top bottom' : 'top 40%',
      end: last || reduced ? 'bottom top' : 'bottom -12%',
      onToggle: sync, onRefresh: sync
    });
  });
  ScrollTrigger.create({
    trigger: section, start: 'top 60%', end: 'bottom 40%',
    onToggle: (self) => hud.classList.toggle('is-in', self.isActive)
  });

  function frame() {
    mouse.x += (mouse.tx - mouse.x) * 0.075;
    mouse.y += (mouse.ty - mouse.y) * 0.075;
    const moving = Math.abs(mouse.tx - mouse.x) + Math.abs(mouse.ty - mouse.y) > 0.0005;
    for (const s of scenes) {
      if (!s.visible) continue;
      if (s.dirty || moving) { s.dirty = false; render(s); }
    }
    hudUpdate();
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
  window.PENUMBRA_UI.watchSection(section, frame);
})();
