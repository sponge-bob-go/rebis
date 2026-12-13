/*
  Rebis — три вида «Всех работ»: Список, Сетка, Пространство.

  Переключатель — строка из трёх слов внизу раздела (прилипает к низу экрана, пока раздел виден).
  Список — js/names.js. Сетка — редакционная раскладка: карточки разной ширины и пропорций со сдвигом
  по вертикали. Пространство — бесконечное поле поверх страницы: его тянут мышью или пальцем
  (с инерцией), масштабируют щипком, Ctrl + колесом или кнопками; ближние карточки крупнее и
  двигаются быстрее дальних. Выход — «Закрыть», Esc или любое другое слово переключателя.

  Переход между видами (FLIP с «призраками»): перед сменой запоминаем, где на экране стоит
  картинка и название каждой работы, меняем вид, измеряем новые места и пускаем поверх страницы
  копии, которые перелетают из старого места в новое. Настоящие элементы на это время скрыты.
  Если переключить вид посреди перехода, старт берётся из текущего положения копий, поэтому
  переход можно развернуть в любой момент без скачка.

  Пространство виртуальное: поле повторяется с периодом PX × PY (каждый второй ряд сдвинут на
  полпериода, чтобы повтор не читался), а в DOM живут только карточки, которые сейчас на экране.
  Карточка не масштабируется трансформацией (иначе картинка мылится при приближении):
  при смене масштаба меняется её ширина, при движении — только translate.
*/
(() => {
  'use strict';
  const C = window.PENUMBRA || { cases: [] };
  const UI = window.PENUMBRA_UI;
  const sec = document.getElementById('index');
  const list = document.getElementById('nm-list');
  if (!sec || !list || !UI || !C.cases.length) return;

  const root = document.documentElement;
  const RM = root.classList.contains('rm');
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const cases = C.cases;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const pad = (k) => String(k).padStart(2, '0');
  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const cover = (c) => `img/cases/${c.slug}.webp`;
  const label = (c) => `${esc(c.title)}: ${esc(c.field)}, ${esc(c.city)}. Открыть сайт вживую`;
  // буквы названия для прокатки при наведении (каждая со своей задержкой)
  const chars = (t) => [...t].map((ch, k) => `<span class="gl-ch" style="--i:${k}">${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`).join('');

  // ---------- Переключатель ----------
  const MODES = [['index', 'Список'], ['grid', 'Сетка'], ['explore', 'Пространство']];
  const bar = document.createElement('div');
  bar.className = 'gl-bar';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Как показать работы');
  bar.innerHTML = MODES.map(([m, t], k) =>
    `<button class="gl-m" type="button" data-mode="${m}" aria-pressed="${k === 0}"><sup>${pad(k + 1)}</sup><span>${t}</span></button>`
  ).join('<i class="gl-sl" aria-hidden="true">/</i>') + '<i class="gl-u" aria-hidden="true"></i>';
  sec.appendChild(bar);
  const btns = [...bar.querySelectorAll('.gl-m')];
  const under = bar.querySelector('.gl-u');

  // ---------- Сетка ----------
  const grid = document.createElement('div');
  grid.className = 'gl-grid';
  grid.hidden = true;
  grid.innerHTML = cases.map((c, i) => `
    <article class="gl-c" data-i="${i}">
      <button class="gl-b" type="button" data-i="${i}" data-cursor="Открыть" aria-label="${label(c)}">
        <span class="gl-img"><img alt="" width="1600" height="1000" decoding="async" data-src="${cover(c)}"></span>
        <span class="gl-cap" aria-hidden="true"><span class="gl-no">${pad(i + 1)}</span><span class="gl-t">${chars(c.title)}</span><span class="gl-f">${esc(c.field)}<br>${esc(c.city)}</span></span>
      </button>
    </article>`).join('');
  list.after(grid);
  const cards = [...grid.children].map((el) => ({ el, img: el.querySelector('.gl-img'), pic: el.querySelector('img'), t: el.querySelector('.gl-t') }));
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('.gl-b');
    if (b) UI.openLive(cases[+b.dataset.i], 0, cards[+b.dataset.i].img);
  });
  let gridLoaded = false;
  function loadGrid() {
    if (gridLoaded) return;
    gridLoaded = true;
    cards.forEach((c) => { c.pic.src = c.pic.dataset.src; });
  }
  // карточки, которых не было на экране при переключении, проявляются, когда до них доходит прокрутка
  const reveal = window.IntersectionObserver
    ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); reveal.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' })
    : null;
  cards.forEach((c) => (reveal ? reveal.observe(c.el) : c.el.classList.add('is-in')));

  // ---------- Пространство ----------
  const ex = document.createElement('div');
  ex.className = 'ex';
  ex.hidden = true;
  ex.setAttribute('role', 'dialog');
  ex.setAttribute('aria-modal', 'true');
  ex.setAttribute('aria-label', 'Пространство работ');
  ex.innerHTML = `
    <div class="ex-dots" aria-hidden="true"></div>
    <div class="ex-plane" data-cursor="Тяните"></div>
    <header class="ex-top">
      <p class="ex-k"><b>Пространство</b><span>Все ${cases.length} работ на бесконечном поле</span></p>
      <p class="ex-xy" aria-hidden="true"></p>
      <button class="ex-x" type="button">Закрыть<kbd aria-hidden="true">Esc</kbd></button>
    </header>
    <p class="ex-hint">${fine ? 'Тяните мышью или прокручивайте. Ctrl + колесо — масштаб, стрелки и +/− тоже работают' : 'Ведите пальцем, щипок — масштаб'}</p>
    <div class="ex-zoom"><button type="button" data-z="-1" aria-label="Отдалить">−</button><button type="button" data-z="1" aria-label="Приблизить">+</button></div>`;
  document.body.appendChild(ex);
  const exClose = ex.querySelector('.ex-x');

  const EX = (() => {
    const plane = ex.querySelector('.ex-plane'), dots = ex.querySelector('.ex-dots'), xy = ex.querySelector('.ex-xy');
    // мир: сетка 4 × 3 ячейки, в одиннадцати по работе, одна пустая — дыра в ритме
    const BW = 300, CW = 480, CH = 410, COLS = 4, ROWS = 3, PX = CW * COLS, PY = CH * ROWS;
    const CELL = [5, 0, 2, 7, 9, 3, 10, 1, 8, 4, 6];
    const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
    const items = cases.map((c, j) => {
      const cell = CELL[j % CELL.length] + COLS * ROWS * Math.floor(j / CELL.length);
      // f — глубина: 0.78 (дальше, мельче, медленнее) … 1.22 (ближе)
      const f = 0.78 + 0.44 * hash(j + 3);
      return {
        c, j, f,
        wx: ((cell % COLS) + 0.5) * CW + (hash(j) - 0.5) * 90 - PX / 2,
        wy: (Math.floor(cell / COLS) % ROWS + 0.5) * CH + (hash(j + 9) - 0.5) * 80 - PY / 2
      };
    });
    const cam = { x: 0, y: 0, z: 1 }, vel = { x: 0, y: 0 };
    let zt = 1, ax = 0, ay = 0, W = innerWidth, H = innerHeight, on = false, dirty = true, frozen = false, idle = 0, glide = null;
    const zMin = () => (W < 700 ? 0.4 : 0.5), zMax = () => (W < 700 ? 1.5 : 2.2);
    const pool = new Map(), free = cases.map(() => []);

    function take(j, key) {
      let rec = free[j].pop();
      if (!rec) {
        const it = items[j], el = document.createElement('button');
        el.type = 'button';
        el.className = 'ex-c';
        el.dataset.cursor = 'Открыть';
        el.dataset.j = j;
        el.setAttribute('aria-label', label(it.c));
        el.style.zIndex = Math.round(it.f * 100);
        el.style.setProperty('--dim', ((1.22 - it.f) * 0.6).toFixed(3));
        el.innerHTML = `<span class="ex-in"><span class="ex-img"><img src="${cover(it.c)}" alt="" draggable="false" decoding="async"></span><span class="ex-cap" aria-hidden="true"><span class="ex-no">${pad(j + 1)}</span><span class="ex-t">${esc(it.c.title)}</span><span class="ex-f">${esc(it.c.field)}</span></span></span>`;
        plane.appendChild(el);
        rec = { el, j, inn: el.firstChild, img: el.querySelector('.ex-img'), t: el.querySelector('.ex-t'), x: -1e9, y: -1e9, w: -1 };
      }
      rec.el.hidden = false;
      rec.key = key;
      pool.set(key, rec);
      return rec;
    }

    let lastZ = 0;
    function render() {
      const z = cam.z, used = new Set();
      for (const it of items) {
        const w = BW * it.f * z, h = w * 0.625 + 40;
        const px = it.wx - cam.x * it.f, py = it.wy - cam.y * it.f;
        // какие копии работы попадают на экран: экран в мировых координатах с запасом на размер карточки
        const Ly = (H / 2 + h / 2) / z, Lx = (W / 2 + w / 2) / z;
        const n0 = Math.ceil((-Ly - py) / PY), n1 = Math.floor((Ly - py) / PY);
        for (let n = n0; n <= n1; n++) {
          const bx = (n & 1) ? PX / 2 : 0;
          const m0 = Math.ceil((-Lx - px - bx) / PX), m1 = Math.floor((Lx - px - bx) / PX);
          for (let m = m0; m <= m1; m++) {
            const key = `${it.j}|${m}|${n}`;
            const rec = pool.get(key) || take(it.j, key);
            used.add(key);
            rec.m = m; rec.n = n;
            const x = W / 2 + (px + m * PX + bx) * z - w / 2, y = H / 2 + (py + n * PY) * z - h / 2;
            if (Math.abs(w - rec.w) > 0.25) { rec.w = w; rec.el.style.width = w.toFixed(1) + 'px'; }
            if (Math.abs(x - rec.x) > 0.05 || Math.abs(y - rec.y) > 0.05) {
              rec.x = x; rec.y = y;
              rec.el.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`;
            }
          }
        }
      }
      for (const [key, rec] of pool) {
        // карточку с фокусом не отдаём в пул, даже если она ушла за край
        if (used.has(key) || rec.el === document.activeElement) continue;
        pool.delete(key);
        rec.el.hidden = true;
        free[rec.j].push(rec);
      }
      // точки фона — самый дальний слой, сдвигаются вдвое медленнее карточек
      const S = 34 * z;
      if (z !== lastZ) { lastZ = z; dots.style.backgroundSize = `${S.toFixed(2)}px ${S.toFixed(2)}px`; }
      const dx = (((-cam.x * 0.5 * z) % S) + S) % S, dy = (((-cam.y * 0.5 * z) % S) + S) % S;
      dots.style.transform = `translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}px,0)`;
      xy.textContent = `x ${Math.round(cam.x)}  y ${Math.round(-cam.y)}  ${z.toFixed(2)}×`;
    }

    // масштаб с опорой: точка мира под (sx, sy) остаётся под ней
    function zoomAt(nz, sx, sy) {
      const wx = cam.x + (sx - W / 2) / cam.z, wy = cam.y + (sy - H / 2) / cam.z;
      cam.z = nz;
      cam.x = wx - (sx - W / 2) / nz;
      cam.y = wy - (sy - H / 2) / nz;
    }
    function setZoom(z, sx = W / 2, sy = H / 2) { zt = clamp(z, zMin(), zMax()); ax = sx; ay = sy; idle = 0; }

    function tick(time, dtMs) {
      const dt = Math.min(dtMs, 50) / 1000;
      if (!frozen && !ptrs.size && !glide) {
        if (Math.abs(vel.x) + Math.abs(vel.y) > 1) {
          cam.x += vel.x * dt; cam.y += vel.y * dt;
          const k = Math.exp(-dt * 3.6);
          vel.x *= k; vel.y *= k;
          dirty = true;
        } else { vel.x = vel.y = 0; }
        idle += dt;
        // в покое поле медленно дрейфует, чтобы пространство не казалось картинкой
        if (!RM && idle > 2.5) {
          const a = Math.min(1, (idle - 2.5) / 2);
          cam.x += 14 * a * dt; cam.y += 5 * a * dt;
          dirty = true;
        }
      }
      if (Math.abs(zt - cam.z) > 1e-4) {
        zoomAt(RM ? zt : cam.z + (zt - cam.z) * (1 - Math.exp(-dt * 12)), ax, ay);
        dirty = true;
      }
      if (dirty) { dirty = false; render(); }
    }

    // ---- жесты: перетаскивание, инерция, щипок ----
    const ptrs = new Map();
    let moved = 0, lastT = 0, pinch = null;
    const mid = () => { const p = [...ptrs.values()]; return { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2, d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) }; };
    function stopGlide() { if (glide) { glide.kill(); glide = null; } }
    ex.addEventListener('pointerdown', (e) => {
      if (!on || frozen || e.target.closest('.ex-top, .ex-zoom, .gl-bar')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      stopGlide();
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 1) { moved = 0; vel.x = vel.y = 0; lastT = performance.now(); }
      if (ptrs.size === 2) { const q = mid(); pinch = { d: q.d, z: cam.z, x: q.x, y: q.y }; }
      idle = 0;
      ex.classList.add('is-drag');
    });
    addEventListener('pointermove', (e) => {
      const p = ptrs.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (pinch && ptrs.size >= 2) {
        const q = mid();
        zt = clamp(pinch.z * q.d / Math.max(1, pinch.d), zMin(), zMax());
        zoomAt(zt, q.x, q.y);
        cam.x -= (q.x - pinch.x) / cam.z; cam.y -= (q.y - pinch.y) / cam.z;
        pinch.x = q.x; pinch.y = q.y;
        moved += 10;
      } else {
        cam.x -= dx / cam.z; cam.y -= dy / cam.z;
        // скорость для инерции: сглаженная по последним движениям, в единицах мира в секунду
        const now = performance.now(), sdt = Math.max(1, now - lastT) / 1000;
        lastT = now;
        vel.x += (-dx / cam.z / sdt - vel.x) * 0.35;
        vel.y += (-dy / cam.z / sdt - vel.y) * 0.35;
        moved += Math.abs(dx) + Math.abs(dy);
      }
      idle = 0;
      dirty = true;
    });
    const up = (e) => {
      if (!ptrs.delete(e.pointerId)) return;
      if (ptrs.size < 2) pinch = null;
      if (!ptrs.size) {
        ex.classList.remove('is-drag');
        // палец/мышь остановились перед отпусканием — инерции нет
        if (performance.now() - lastT > 90 || RM) vel.x = vel.y = 0;
      }
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    // после перетаскивания отпускание над карточкой не открывает сайт
    ex.addEventListener('click', (e) => { if (moved > 6 && e.target.closest('.ex-plane')) { e.preventDefault(); e.stopPropagation(); } }, true);
    plane.addEventListener('click', (e) => {
      const b = e.target.closest('.ex-c');
      if (b) UI.openLive(cases[+b.dataset.j], 0, b.querySelector('.ex-img'));
    });
    ex.addEventListener('wheel', (e) => {
      if (!on) return;
      e.preventDefault();
      stopGlide();
      const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? H : 1;
      if (e.ctrlKey || e.metaKey) setZoom(zt * Math.exp(-e.deltaY * k * 0.0085), e.clientX, e.clientY);
      else {
        // колесо добавляет скорость: шаг колеса мыши превращается в плавный доезд, тачпад — в обычную прокрутку
        vel.x += e.deltaX * k / cam.z * 3.6;
        vel.y += e.deltaY * k / cam.z * 3.6;
        idle = 0;
      }
    }, { passive: false });
    ex.querySelector('.ex-zoom').addEventListener('click', (e) => {
      const b = e.target.closest('[data-z]');
      if (b) setZoom(zt * (+b.dataset.z > 0 ? 1.35 : 1 / 1.35));
    });
    // клавиатура: фокус на карточке подвозит её к центру
    plane.addEventListener('focusin', (e) => {
      const el = e.target.closest('.ex-c');
      if (!el || !el.matches(':focus-visible')) return;
      const rec = [...pool.values()].find((r) => r.el === el);
      if (!rec) return;
      const it = items[rec.j], bx = (rec.n & 1) ? PX / 2 : 0;
      stopGlide();
      vel.x = vel.y = 0;
      glide = gsap.to(cam, { x: (it.wx + rec.m * PX + bx) / it.f, y: (it.wy + rec.n * PY) / it.f, duration: RM ? 0 : 0.9, ease: 'expo.out',
        onUpdate: () => { dirty = true; }, onComplete: () => { glide = null; } });
      idle = 0;
    });
    function key(e) {
      const step = 520 / cam.z;
      if (e.key === 'ArrowLeft') vel.x -= step * 2.4;
      else if (e.key === 'ArrowRight') vel.x += step * 2.4;
      else if (e.key === 'ArrowUp') vel.y -= step * 2.4;
      else if (e.key === 'ArrowDown') vel.y += step * 2.4;
      else if (e.key === '+' || e.key === '=') setZoom(zt * 1.35);
      else if (e.key === '-' || e.key === '_') setZoom(zt / 1.35);
      else if (e.key === '0') { stopGlide(); vel.x = vel.y = 0; setZoom(W < 700 ? 0.62 : 1); glide = gsap.to(cam, { x: 0, y: 0, duration: RM ? 0 : 1, ease: 'expo.inOut', onUpdate: () => { dirty = true; }, onComplete: () => { glide = null; } }); }
      else return false;
      if (e.key.startsWith('Arrow') && RM) { cam.x += vel.x / 3.6; cam.y += vel.y / 3.6; vel.x = vel.y = 0; dirty = true; }
      idle = 0;
      return true;
    }
    addEventListener('resize', () => { W = innerWidth; H = innerHeight; dirty = true; if (on) render(); });

    return {
      // показ (см. «Раздел сам показывает виды»): камера медленно проплывает по полю; любое касание её перехватывает
      tour() {
        stopGlide();
        vel.x = vel.y = 0;
        glide = gsap.to(cam, { x: cam.x + Math.min(W, 900) * 0.5 / cam.z, y: cam.y + Math.min(H, 700) * 0.22 / cam.z, duration: 3.4, ease: 'sine.inOut',
          onUpdate: () => { dirty = true; idle = 0; }, onComplete: () => { glide = null; } });
      },
      start() {
        W = innerWidth; H = innerHeight;
        // каждый раз открываемся в обычном масштабе; место на поле запоминаем
        cam.z = zt = W < 700 ? 0.62 : 1;
        vel.x = vel.y = 0; idle = 0;
        on = true; dirty = false;
        render();
        // если перед камерой пустая ячейка — подвинуть к ближайшей работе
        if (!cases.some((c, i) => this.nearest(i))) {
          let best = items[0], bd = Infinity;
          for (const it of items) {
            const dx = ((it.wx / it.f - cam.x) % PX + PX * 1.5) % PX - PX / 2, dy = ((it.wy / it.f - cam.y) % PY + PY * 1.5) % PY - PY / 2;
            const d = Math.hypot(dx, dy);
            if (d < bd) { bd = d; best = { dx, dy }; }
          }
          cam.x += best.dx; cam.y += best.dy;
          render();
        }
        gsap.ticker.add(tick);
      },
      stop() { on = false; ptrs.clear(); pinch = null; stopGlide(); ex.classList.remove('is-drag'); gsap.ticker.remove(tick); },
      freeze(v) { frozen = v; idle = 0; },
      key,
      // видимая копия работы i, ближайшая к центру экрана — для перелёта
      nearest(i) {
        let best = null, bd = Infinity;
        for (const rec of pool.values()) {
          if (rec.j !== i) continue;
          const w = rec.w, h = w * 0.625;
          if (rec.x + w < 0 || rec.x > W || rec.y + h < 0 || rec.y > H) continue;
          const d = Math.hypot(rec.x + w / 2 - W / 2, rec.y + h / 2 - H / 2);
          if (d < bd) { bd = d; best = rec; }
        }
        return best;
      },
      visible() { return [...pool.values()]; }
    };
  })();

  // ---------- Перелёты между видами ----------
  const layer = document.createElement('div');
  layer.className = 'gl-ghosts';
  layer.setAttribute('aria-hidden', 'true');
  document.body.appendChild(layer);
  const ghosts = cases.map((c) => {
    const gi = document.createElement('img');
    gi.className = 'gl-gi'; gi.alt = ''; gi.decoding = 'async';
    gi.dataset.src = cover(c);
    const gt = document.createElement('span');
    gt.className = 'gl-gt'; gt.textContent = c.title;
    layer.append(gi, gt);
    return { gi, gt, on: false };
  });
  const rowsT = [...list.querySelectorAll('.nm-t')];
  const rowsLine = [...list.querySelectorAll('.nm-line')];

  let base = 'index', mode = 'index', tl = null, held = [], appeared = [], refreshPending = false;
  sec.dataset.view = 'index';

  // где у работы i в виде m картинка и название (элементы)
  function nodes(m, i) {
    if (m === 'grid') return { img: cards[i].img, t: cards[i].t, box: cards[i].el };
    if (m === 'explore') { const r = EX.nearest(i); return r ? { img: r.img, t: r.t, box: r.inn } : {}; }
    const N = window.REBIS_NAMES;
    return { img: N && N.active() === i ? N.preview() : null, t: rowsT[i], box: rowsLine[i] };
  }
  const onScreen = (r) => r.width > 1 && r.height > 1 && r.bottom > -60 && r.top < innerHeight + 60 && r.right > -60 && r.left < innerWidth + 60;
  // снимок: прямоугольники на экране; летящая копия важнее настоящего элемента — с неё и продолжаем
  function snap(m) {
    return cases.map((c, i) => {
      const g = ghosts[i], n = nodes(m, i), s = { i, n };
      if (g.on && g.gi.style.display !== 'none') {
        s.img = { r: g.gi.getBoundingClientRect(), o: +gsap.getProperty(g.gi, 'opacity'), rad: parseFloat(g.gi.style.borderRadius) || 0 };
      } else if (n.img) {
        const r = n.img.getBoundingClientRect();
        if (onScreen(r)) s.img = { r, o: 1, rad: parseFloat(getComputedStyle(n.img).borderTopLeftRadius) || 0, el: n.img };
      }
      if (g.on && g.gt.style.display !== 'none') {
        const cs = getComputedStyle(g.gt);
        s.t = { r: g.gt.getBoundingClientRect(), fs: parseFloat(cs.fontSize) * +gsap.getProperty(g.gt, 'scale'), color: cs.color, o: +gsap.getProperty(g.gt, 'opacity') };
      } else if (n.t) {
        const r = n.t.getBoundingClientRect();
        if (onScreen(r)) {
          const cs = getComputedStyle(n.t);
          s.t = { r, fs: parseFloat(cs.fontSize), color: cs.color, o: 1, el: n.t, cs };
        }
      }
      return s;
    });
  }
  const hide = (el) => { if (el && el.style.visibility !== 'hidden') { el.style.visibility = 'hidden'; held.push(el); } };
  function settle() {
    held.forEach((el) => { el.style.visibility = ''; });
    held = [];
    if (appeared.length) gsap.set(appeared, { clearProps: 'opacity,transform' });
    appeared = [];
  }
  function landGhosts() {
    ghosts.forEach((g) => { g.on = false; g.gi.style.display = 'none'; g.gt.style.display = 'none'; });
  }
  // картинка-призрак без пары рождается из названия (или в нём растворяется)
  const fromTitle = (r) => { const h = r.height * 0.9; return { left: r.left, top: r.top + r.height * 0.05, width: h * 1.6, height: h }; };

  function setButtons(m) {
    btns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
    placeUnder();
  }
  function placeUnder() {
    const b = btns.find((x) => x.dataset.mode === mode);
    if (!b) return;
    const s = b.querySelector('span');
    under.style.setProperty('--x', (b.offsetLeft + s.offsetLeft).toFixed(1) + 'px');
    under.style.setProperty('--w', s.offsetWidth.toFixed(1) + 'px');
  }

  let exFade = null, exReturn = null;
  function openEx() {
    exReturn = document.activeElement;
    if (exFade) exFade.kill();
    ex.hidden = false;
    ex.classList.remove('is-out');
    root.classList.add('is-explore');
    if (window.lenis) window.lenis.stop();
    root.style.overflow = 'hidden';
    ex.appendChild(bar);
    EX.start();
    exFade = gsap.to(ex, { opacity: 1, duration: RM ? 0.2 : 0.55, ease: 'power2.out' });
  }
  function closeEx() {
    EX.stop();
    ex.classList.add('is-out');
    root.classList.remove('is-explore');
    sec.appendChild(bar);
    if (window.lenis) window.lenis.start();
    root.style.overflow = '';
    if (exFade) exFade.kill();
    exFade = gsap.to(ex, { opacity: 0, duration: RM ? 0.2 : 0.6, ease: 'power2.inOut', onComplete: () => { ex.hidden = true; } });
  }

  function scrollBy(dy) {
    if (Math.abs(dy) < 1) return;
    const L = window.lenis;
    if (L) { L.resize(); L.scrollTo(L.animatedScroll + dy, { immediate: true, force: true }); }
    else scrollTo(0, scrollY + dy);
  }

  // quiet: переключает показ (см. ниже) — фокус не трогаем, человек ничего не нажимал
  function go(m, quiet = false) {
    if (m === mode) return;
    dispatchEvent(new CustomEvent('rebis:sound', { detail: 'whoosh' }));
    const prev = mode;
    const from = snap(prev);
    if (tl) { tl.kill(); tl = null; }
    settle();

    // какую работу держать на месте при смене Список ↔ Сетка: ближайшую к середине экрана
    let anchor = null;
    const baseChange = m !== 'explore' && m !== base;
    if (baseChange && prev !== 'explore' && sec.getBoundingClientRect().top < 0) {
      let bd = Infinity;
      from.forEach((s) => {
        const r = (s.img || s.t || {}).r;
        if (!r) return;
        const d = Math.abs(r.top + r.height / 2 - innerHeight / 2);
        if (d < bd) { bd = d; anchor = { i: s.i, cy: r.top + r.height / 2 }; }
      });
    }

    if (prev === 'explore') closeEx();
    if (baseChange) {
      base = m;
      list.hidden = m !== 'index';
      grid.hidden = m !== 'grid';
      sec.dataset.view = m;
      if (m === 'grid') loadGrid();
    }
    mode = m;
    setButtons(m);
    if (m === 'explore') { openEx(); EX.freeze(true); }

    if (baseChange) {
      if (anchor) {
        const n = nodes(m, anchor.i), el = n.img || n.t;
        if (el) { const r = el.getBoundingClientRect(); scrollBy(r.top + r.height / 2 - anchor.cy); }
      } else if (prev === 'explore') {
        const top = sec.getBoundingClientRect().top;
        if (top < 0) scrollBy(top);
      }
      if (m === 'index' && window.REBIS_NAMES) window.REBIS_NAMES.sync();
      if (m === 'grid') cards.forEach((c) => { if (onScreen(c.el.getBoundingClientRect())) c.el.classList.add('is-in', 'is-now'); });
      refreshPending = true;
    }
    const to = snap(m);

    const done = () => {
      settle();
      landGhosts();
      tl = null;
      cards.forEach((c) => c.el.classList.remove('is-now'));
      if (mode === 'explore') EX.freeze(false);
      if (refreshPending) { refreshPending = false; ScrollTrigger.refresh(); }
    };
    if (quiet) { /* фокус остаётся, где был */ } else if (m === 'explore') exClose.focus({ preventScroll: true });
    else if (prev === 'explore') { const b = btns.find((x) => x.dataset.mode === m); (b || exReturn || bar).focus({ preventScroll: true }); }

    if (RM) {
      landGhosts();
      const box = m === 'grid' ? grid : m === 'index' ? list : null;
      if (box && baseChange) gsap.fromTo(box, { opacity: 0 }, { opacity: 1, duration: 0.3, clearProps: 'opacity' });
      done();
      return;
    }

    tl = gsap.timeline({ onComplete: done });
    const D = 1.05, E = 'expo.inOut';
    // порядок вылета: сверху вниз по старому положению, небольшой разнобой
    const order = from.map((s) => s).sort((a, b) => ((a.img || a.t || { r: { top: 1e5 } }).r.top) - ((b.img || b.t || { r: { top: 1e5 } }).r.top));
    let k = 0;
    order.forEach((a) => {
      const i = a.i, b = to[i], g = ghosts[i];
      const has = !!(a.img || a.t), will = !!(b.img || b.t);
      if (!has && !will) return;
      const delay = Math.min(0.28, k++ * 0.035);
      if (!has) {
        // работы не было на экране — настоящий элемент просто проявляется на новом месте
        const box = b.n.box;
        if (box) {
          appeared.push(box);
          tl.fromTo(box, { opacity: 0, y: 46 }, { opacity: 1, y: 0, duration: 0.9, ease: 'expo.out' }, 0.32 + delay);
        }
        return;
      }
      g.on = true;
      // картинка
      const s0 = a.img ? a.img.r : a.t ? fromTitle(a.t.r) : null;
      const s1 = b.img ? b.img.r : b.t ? fromTitle(b.t.r) : null;
      if (s0) {
        if (!g.gi.src) g.gi.src = g.gi.dataset.src;
        g.gi.style.display = 'block';
        const end = s1 || { left: s0.left + s0.width * 0.1, top: s0.top + s0.height * 0.1 - 30, width: s0.width * 0.8, height: s0.height * 0.8 };
        tl.fromTo(g.gi,
          { x: s0.left, y: s0.top, width: s0.width, height: s0.height, opacity: a.img ? a.img.o : 0, borderRadius: a.img ? a.img.rad : 4 },
          { x: end.left, y: end.top, width: end.width, height: end.height, opacity: b.img ? 1 : 0, borderRadius: b.img ? b.img.rad : 4,
            duration: s1 ? D : 0.5, ease: s1 ? E : 'power2.in', immediateRender: true }, s1 ? delay : 0);
        if (a.img && a.img.el) hide(a.img.el);
        if (b.img && b.img.el) hide(b.img.el);
      } else g.gi.style.display = 'none';
      // название: шрифт и цвет конечного места, старт — через масштаб от старого размера
      if (a.t) {
        const tgt = b.t || a.t, cs = tgt.cs || getComputedStyle(g.gt);
        if (tgt.cs) {
          Object.assign(g.gt.style, { fontFamily: cs.fontFamily, fontWeight: cs.fontWeight, fontStyle: cs.fontStyle, fontSize: cs.fontSize, letterSpacing: cs.letterSpacing, lineHeight: cs.lineHeight });
        }
        g.gt.style.display = 'block';
        const fs1 = parseFloat(g.gt.style.fontSize) || tgt.fs;
        if (b.t) {
          tl.fromTo(g.gt,
            { x: a.t.r.left, y: a.t.r.top, scale: a.t.fs / fs1, color: a.t.color, opacity: a.t.o },
            { x: b.t.r.left, y: b.t.r.top, scale: 1, color: b.t.color, opacity: 1, duration: D, ease: E, immediateRender: true }, delay);
          hide(b.t.el);
        } else {
          tl.fromTo(g.gt,
            { x: a.t.r.left, y: a.t.r.top, scale: a.t.fs / fs1, color: a.t.color, opacity: a.t.o },
            { y: a.t.r.top - 30, opacity: 0, duration: 0.45, ease: 'power2.in', immediateRender: true }, 0);
        }
        if (a.t.el) hide(a.t.el);
      } else {
        g.gt.style.display = 'none';
        if (b.t && b.t.el) {
          appeared.push(b.n.box);
          tl.fromTo(b.n.box, { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'power2.out' }, 0.4 + delay);
        }
      }
    });
    // в Пространстве и карточки без пары, и копии, которых нет в снимке, проявляются из глубины
    if (m === 'explore') {
      EX.visible().forEach((rec) => {
        if (to[rec.j].n.box === rec.inn) return; // эту копию уже ведёт основной цикл
        appeared.push(rec.inn);
        const d = Math.hypot(rec.x - innerWidth / 2, rec.y - innerHeight / 2) / Math.max(innerWidth, innerHeight);
        tl.fromTo(rec.inn, { opacity: 0, scale: 0.86, y: 30 }, { opacity: 1, scale: 1, y: 0, duration: 0.9, ease: 'expo.out' }, 0.25 + d * 0.5);
      });
    }
  }

  // ---------- Раздел сам показывает виды ----------
  // Переключатель внизу легко не заметить, поэтому один раз, когда человек дошёл до списка и остановился,
  // раздел сам проходит по видам: Сетка, Пространство (поле само проплывает), обратно в Список — с подписью
  // над переключателем. Любое действие человека сразу останавливает показ: в Сетке он в ней и остаётся,
  // в Пространстве касание поля оставляет его там, а прокрутка или клавиша возвращают к странице.
  // Показ не запускается при «уменьшить движение» и у тех, кто ходит по странице клавиатурой.
  const TOUR_KEY = 'rebis-views-shown';
  let shown = false;
  try { shown = localStorage.getItem(TOUR_KEY) === '1'; } catch (e) { shown = false; }
  let tourState = RM || shown ? 'done' : 'wait', tourTimers = [], seenAt = 0, checkedAt = 0, movedAt = 0, ptrAt = 0, keyboard = false;
  const cap = document.createElement('p');
  cap.className = 'gl-say';
  cap.setAttribute('role', 'status');
  bar.appendChild(cap);
  const say = (t) => { if (t) cap.textContent = t; cap.classList.toggle('on', !!t); };
  function endTour() {
    if (tourState !== 'run') return;
    tourState = 'done';
    tourTimers.forEach(clearTimeout);
    tourTimers = [];
    bar.classList.remove('is-tour');
    say('');
  }
  function startTour() {
    tourState = 'run';
    try { localStorage.setItem(TOUR_KEY, '1'); } catch (e) { /* приватный режим */ }
    bar.classList.add('is-tour');
    const steps = [
      [0, () => say('Работы можно смотреть по-разному')],
      [1600, () => { go('grid', true); say('Сетка — все работы картинками'); }],
      [5200, () => { go('explore', true); say('Пространство — тяните в любую сторону'); }],
      [6300, () => EX.tour()],
      // назад тем же путём (через Сетку), чтобы человек вернулся ровно к тому месту списка, где был
      [10000, () => { go('grid', true); say('Вид выбирается здесь'); }],
      [11500, () => go('index', true)],
      [14600, endTour]
    ];
    tourTimers = steps.map(([at, fn]) => setTimeout(() => { if (tourState === 'run') fn(); }, at));
  }
  if (tourState === 'wait') {
    if (window.lenis) window.lenis.on('scroll', () => { movedAt = performance.now(); });
    else addEventListener('scroll', () => { movedAt = performance.now(); }, { passive: true });
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') ptrAt = performance.now(); }, { passive: true });
    const interrupt = (e) => {
      if (e.type === 'keydown' && e.key === 'Tab') keyboard = true;
      if (tourState !== 'run') return;
      const wasEx = mode === 'explore';
      endTour();
      const onPlane = e.target && e.target.closest && e.target.closest('.ex-plane');
      const onBar = e.target && e.target.closest && e.target.closest('.gl-bar, .ex-top, .ex-zoom');
      // колесо — человек листал страницу, а не выбирал Пространство: возвращаем его к странице
      const stay = (onPlane && e.type !== 'wheel') || onBar || (e.type === 'keydown' && e.key === 'Escape');
      if (wasEx && !stay) go(base, true);
    };
    for (const t of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(t, interrupt, { capture: true, passive: true });
    UI.watchSection(sec, () => {
      if (tourState !== 'wait') return;
      const now = performance.now();
      // проверка четыре раза в секунду: чтение геометрии на каждом кадре не нужно
      if (now - checkedAt < 250) return;
      checkedAt = now;
      const r = list.getBoundingClientRect();
      const ready = mode === 'index' && !keyboard && !root.classList.contains('is-live') && r.top < innerHeight * 0.35 && r.bottom > innerHeight * 0.85;
      if (!ready) { seenAt = 0; return; }
      if (!seenAt) seenAt = now;
      if (now - seenAt > 1600 && now - movedAt > 1200 && now - ptrAt > 900) startTour();
    });
  }

  bar.addEventListener('click', (e) => {
    const b = e.target.closest('.gl-m');
    if (!b) return;
    // человек сам нашёл переключатель — показывать больше нечего
    if (tourState === 'wait') tourState = 'done';
    go(b.dataset.mode);
  });
  exClose.addEventListener('click', () => go(base));
  addEventListener('keydown', (e) => {
    if (mode !== 'explore') return;
    const live = document.getElementById('live');
    if (live && !live.hidden) return; // поверх открыт живой сайт: Esc закрывает его, а не пространство
    if (e.key === 'Escape') { e.preventDefault(); go(base); return; }
    if (e.key === 'Tab') {
      // фокус не уходит из пространства
      const f = [...ex.querySelectorAll('button:not([hidden])')].filter((b) => b.offsetParent !== null || b === exClose);
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      if (i < 0) { e.preventDefault(); f[0].focus(); }
      else if (e.shiftKey && i === 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      return;
    }
    if (e.target.closest && e.target.closest('.gl-bar, .ex-top, .ex-zoom') && (e.key === 'Enter' || e.key === ' ')) return;
    if (EX.key(e)) e.preventDefault();
  });

  // параллакс картинок в сетке: картинка чуть отстаёт от карточки
  let lastY = -1;
  UI.watchSection(sec, () => {
    if (base !== 'grid' || scrollY === lastY) return;
    lastY = scrollY;
    const H = innerHeight;
    for (const c of cards) {
      const r = c.el.getBoundingClientRect();
      if (r.bottom < -50 || r.top > H + 50) continue;
      const y = ((r.top + r.height / 2) - H / 2) / H;
      c.pic.style.transform = `translate3d(0,${(y * -5).toFixed(2)}%,0)`;
    }
  });

  addEventListener('resize', placeUnder);
  if (document.fonts) document.fonts.ready.then(placeUnder);
  placeUnder();
})();
