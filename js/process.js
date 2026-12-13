/*
  Rebis — «Как мы работаем».
  Четыре этапа — четыре контакта полного солнечного затмения, на астрономических схемах их
  подписывают римскими цифрами. Раздел закреплён на экране, прокрутка ведёт Луну по её пути:
    I   Разбираемся — первый контакт: Луна касается Солнца, дальше частная фаза, вокруг ещё бумага;
    II  Проектируем — от Солнца остаётся серп, небо темнеет, серп рассыпается на чётки Бейли;
    III Делаем      — полная фаза: жемчужная корона и розовые протуберанцы у края;
    IV  Запускаем   — третий контакт, вспышка «бриллиантового кольца»; свет возвращается,
                      к четвёртому контакту снова бумага.
  Линии схемы — SVG в разностном режиме: на бумаге тёмные, ночью и на диске Луны — светлые.
  Свет — js/eclipse.js (WebGL2, без него — canvas 2D). При reduced motion — неподвижная полная фаза
  и все четыре этапа раскрыты.
  Атмосфера: по мере того как Солнце закрывается, свет холодеет (cool), ночью проступают звёзды,
  а в полной фазе вокруг Солнца прорисовываются орбиты — их дальняя половина уходит за диск Луны,
  точки на них движутся вместе с прокруткой. Под каждым этапом — черта его хода, у активного
  номера — маленький знак той же фазы, что на схеме. Последний экран раздела перекрывает финал
  (js/finale.js), поэтому ход Луны заканчивается, когда край финала появляется снизу.
*/
(() => {
  'use strict';
  const section = document.getElementById('approach');
  const E = window.REBIS_ECLIPSE;
  if (!section || !E) return;
  const RM = document.documentElement.classList.contains('rm');
  const stage = section.querySelector('.pr-stage');
  const fig = section.querySelector('.pr-fig');
  const canvas = section.querySelector('.pr-gl');
  const svg = section.querySelector('.pr-chart');
  const buttons = [...section.querySelectorAll('.pr-b')];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // Луна чуть крупнее Солнца: полная фаза настоящая, а контакты II и III не сливаются на схеме
  const K = 1.15;
  const TILT = -7 * Math.PI / 180;                       // путь Луны слегка поднимается вправо
  const DIR = [Math.cos(TILT), Math.sin(TILT)];
  const UP = [DIR[1], -DIR[0]];
  const CONTACTS = [-(K + 1), -(K - 1), K - 1, K + 1];   // центр Луны в момент контакта, в радиусах Солнца
  const BOUNDS = [0.26, 0.5, 0.75];                      // где начинается следующий этап
  const STOPS = [0.13, 0.472, 0.625, 0.777];             // куда ведут кнопки этапов
  const STILL = 0.625;                                   // кадр для reduced motion

  // Положение Луны вдоль пути от прокрутки: медленно у второго и третьего контактов,
  // чтобы чётки Бейли и вспышка не проскакивали за один оборот колеса.
  const moonAt = monotone(
    [0, 0.03, 0.26, 0.4, 0.45, 0.475, 0.5, 0.625, 0.75, 0.778, 0.81, 0.87, 0.97, 1],
    [-2.18, -2.14, -1.1, -0.42, -0.22, -0.158, -0.133, 0, 0.133, 0.152, 0.185, 0.5, 2.14, 2.18]
  );

  // ---------- схема ----------
  const NS = 'http://www.w3.org/2000/svg';
  const make = (name, attrs = {}, parent = svg) => {
    const el = document.createElementNS(NS, name);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    parent.appendChild(el);
    return el;
  };
  svg.textContent = '';
  const defs = make('defs');
  const fade = make('linearGradient', { id: 'pr-fade', gradientUnits: 'userSpaceOnUse' }, defs);
  make('stop', { offset: '0', 'stop-color': '#fff', 'stop-opacity': '0' }, fade);
  make('stop', { offset: '1', 'stop-color': '#fff', 'stop-opacity': '1' }, fade);
  const gLines = make('g', { class: 'pr-lines', fill: 'none', stroke: '#fff' });
  const path = make('line', { class: 'pr-path', stroke: 'url(#pr-fade)' }, gLines);
  const ticks = make('path', { class: 'pr-ticks' }, gLines);
  const ghosts = CONTACTS.map(() => make('circle', { class: 'pr-ghost' }, gLines));
  // орбиты полной фазы: дальняя половина под маской диска Луны, ближняя — поверх
  const orbMask = make('mask', { id: 'pr-omask', maskUnits: 'userSpaceOnUse' }, defs);
  const omRect = make('rect', { fill: '#fff' }, orbMask);
  const omMoon = make('circle', { fill: '#000' }, orbMask);
  const gOrb = make('g', { class: 'pr-orbits', fill: 'none', stroke: '#fff' });
  const gOrbBack = make('g', { mask: 'url(#pr-omask)' }, gOrb);
  const ORBITS = [[1.75, 0.3, 0.6, 0.9], [2.45, 0.27, 2.2, -0.62], [3.2, 0.24, 4.1, 0.41]]; // a, b/a, фаза точки, обороты за раздел
  const orbits = ORBITS.map(() => ({
    back: make('path', { pathLength: 1 }, gOrbBack),
    front: make('path', { pathLength: 1 }, gOrb),
    dot: make('circle', { r: 2.6, fill: '#fff', stroke: 'none' }, gOrbBack)
  }));
  const gSun = make('g', { class: 'pr-sunline', fill: 'none', stroke: '#fff' });
  const sunLine = make('circle', {}, gSun);
  const gLab = make('g', { class: 'pr-labels', fill: '#fff' });
  const labels = ['I', 'II', 'III', 'IV'].map((t) => { const el = make('text', {}, gLab); el.textContent = t; return el; });

  const renderer = E.create(canvas);
  stage.classList.add(renderer ? 'is-' + renderer.kind : 'is-lines');

  let G = null, dirty = true, lastP = -1, active = -1, night = false, totality = false;

  function layout() {
    const W = stage.clientWidth, H = stage.clientHeight;
    if (!W || !H) return;
    const sr = stage.getBoundingClientRect(), fr = fig.getBoundingClientRect();
    const bx = fr.left - sr.left, by = fr.top - sr.top, bw = fr.width, bh = fr.height;
    const tall = W / H < 1;
    const half = (K + 1) * DIR[0] + K;                     // полуширина схемы в радиусах Солнца
    const rs = tall
      ? Math.max(28, Math.min(W / (2 * half - 0.25), bh / 3.55))
      : Math.max(36, Math.min(bw / (2 * half + 0.3), bh / 3.9));
    const sx = bx + bw / 2, sy = by + bh / 2 + rs * (tall ? 0.18 : 0.2);
    const at = (c, u = 0) => [sx + (DIR[0] * c + UP[0] * u) * rs, sy + (DIR[1] * c + UP[1] * u) * rs];
    G = { W, H, rs, sx, sy, at, tall, bx, by, bw, bh };

    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const [x0, y0] = at(-30), [x1, y1] = at(30);
    Object.entries({ x1: x0, y1: y0, x2: x1, y2: y1 }).forEach(([k, v]) => path.setAttribute(k, v.toFixed(1)));
    // путь гаснет перед колонкой текста
    const f0 = tall ? -40 : bx - rs * 0.35, f1 = tall ? 0 : bx + rs * 0.75;
    fade.setAttribute('x1', f0.toFixed(1)); fade.setAttribute('x2', f1.toFixed(1));
    fade.setAttribute('y1', 0); fade.setAttribute('y2', 0);
    let t = '';
    CONTACTS.forEach((c, i) => {
      const [cx, cy] = at(c);
      ghosts[i].setAttribute('cx', cx.toFixed(1)); ghosts[i].setAttribute('cy', cy.toFixed(1));
      ghosts[i].setAttribute('r', (K * rs).toFixed(1));
      const [ax, ay] = at(c, -0.06), [bx2, by2] = at(c, 0.06);
      t += `M${ax.toFixed(1)} ${ay.toFixed(1)}L${bx2.toFixed(1)} ${by2.toFixed(1)}`;
      const [lx, ly] = at(c, K + 0.36);
      labels[i].setAttribute('x', lx.toFixed(1)); labels[i].setAttribute('y', ly.toFixed(1));
    });
    ticks.setAttribute('d', t);
    sunLine.setAttribute('cx', sx.toFixed(1)); sunLine.setAttribute('cy', sy.toFixed(1)); sunLine.setAttribute('r', rs.toFixed(1));
    gLab.style.fontSize = clamp(rs * 0.21, 17, 30).toFixed(1) + 'px';
    omRect.setAttribute('width', W); omRect.setAttribute('height', H);
    omMoon.setAttribute('r', (K * rs + 1.5).toFixed(1));
    const deg = (TILT * 180 / Math.PI).toFixed(2);
    ORBITS.forEach(([a, ry], k) => {
      const A = a * rs, B = A * ry;
      const R = [sx + DIR[0] * A, sy + DIR[1] * A], L = [sx - DIR[0] * A, sy - DIR[1] * A];
      const arc = (p0, p1) => `M${p0[0].toFixed(1)} ${p0[1].toFixed(1)}A${A.toFixed(1)} ${B.toFixed(1)} ${deg} 0 1 ${p1[0].toFixed(1)} ${p1[1].toFixed(1)}`;
      orbits[k].front.setAttribute('d', arc(R, L));   // через низ — ближняя половина
      orbits[k].back.setAttribute('d', arc(L, R));    // через верх — за Солнцем
      orbits[k].A = A; orbits[k].B = B;
    });
    // планета, которую видно только при полной фазе — в небе над схемой, в стороне от текста
    G.planet = tall ? [W * 0.86, by + bh * 0.08] : [bx + bw * 0.2, by + bh * 0.06];

    if (renderer) renderer.resize(W, H, rs);
    dirty = true;
  }

  // ---------- состояние сцены ----------
  const beads = new Float32Array(32);

  // Доля видимого диска Солнца: Солнце радиуса 1, Луна радиуса K, центры на расстоянии d
  function visible(d) {
    if (d >= 1 + K) return 1;
    if (d <= K - 1) return 0;
    const a = Math.acos((d * d + 1 - K * K) / (2 * d)), b = Math.acos((d * d + K * K - 1) / (2 * d * K));
    const A = a + K * K * b - 0.5 * Math.sqrt((-d + 1 + K) * (d + 1 - K) * (d - 1 + K) * (d + 1 + K));
    return 1 - A / Math.PI;
  }

  // Где свет просачивается между неровным краем Луны и краем Солнца (координаты в радиусах Солнца)
  function leaks(mx, my, rug) {
    const pc = Math.atan2(-my, -mx), runs = [];
    let run = null, wx = 0, wy = 0, ws = 0;
    for (let i = -160; i <= 160; i++) {
      const ph = pc + i * 0.004, R = K - rug * Math.exp(-(i * 0.004) * (i * 0.004) * 4) * E.valley(ph);
      const x = mx + R * Math.cos(ph), y = my + R * Math.sin(ph), rr = Math.hypot(x, y);
      const leak = 1 - rr;
      if (leak > 0) {
        const m = (rr + 1) / 2 / rr, w4 = leak * leak * leak * leak;
        wx += x * m * w4; wy += y * m * w4; ws += w4;
        if (!run) run = { n: 0, best: 0, x: 0, y: 0 };
        run.n++;
        if (leak > run.best) { run.best = leak; run.x = x * m; run.y = y * m; }
      } else if (run) { runs.push(run); run = null; }
    }
    if (run) runs.push(run);
    return { runs, centre: ws > 0 ? [wx / ws, wy / ws] : null };
  }

  function compute(p, time) {
    const { rs, sx, sy, at } = G;
    const d = moonAt(p), ad = Math.abs(d);
    const w = 1 + ad - K;                                  // толщина серпа; меньше нуля — полная фаза
    const f = visible(ad);
    const nightAmt = Math.min(sm(0.37, 0.475, p), 1 - sm(0.79, 0.9, p));
    const cool = sm(0.08, 0.9, 1 - f);
    const light = Math.min(sm(0.36, 0.45, p), 1 - sm(0.84, 0.93, p));
    const corona = 1 - sm(-0.008, 0.02, w);
    const rug = 1 - sm(0.025, 0.05, Math.abs(w));         // неровный край Луны нужен только у контактов II и III
    const glare = light * sm(-0.004, 0.02, w) * (0.35 + 0.65 * Math.sqrt(f));
    const flash = sm(-0.016, -0.002, w) * (1 - sm(0.004, 0.05, w)) * (d > 0 ? 1 : 0.4) * light;
    const mx = d * DIR[0], my = d * DIR[1];
    beads.fill(0);
    let fpos = [sx - mx / (ad || 1) * rs, sy - my / (ad || 1) * rs];
    if (w > -0.02 && w < 0.06) {
      const { runs, centre } = leaks(mx, my, rug);
      if (centre) fpos = [sx + centre[0] * rs, sy + centre[1] * rs];
      const fadeOut = 1 - sm(0.004, 0.014, w);
      if (fadeOut > 0) {
        runs.sort((a, b) => b.best - a.best).slice(0, 8).forEach((r, i) => {
          if (r.n > 140) return;                            // это уже серп, а не чётки
          const tw = 0.88 + 0.12 * Math.sin(time * (9 + i * 3.7) + i * 2.1);
          const amp = Math.pow(Math.min(1, r.best / 0.008), 0.6) * fadeOut * light * tw;
          beads.set([sx + r.x * rs, sy + r.y * rs, amp, 0], i * 4);
        });
      }
    }
    const moon = at(d);
    return {
      p, d, w, f, sun: [sx, sy], moon, rs, km: K, rug, rugAng: Math.atan2(-my, -mx),
      night: nightAmt, light, corona, glare, cool, stars: sm(0.55, 1, nightAmt), flash: flash * (0.96 + 0.04 * Math.sin(time * 13)),
      fpos, beads, time,
      planet: [G.planet[0], G.planet[1], sm(0.75, 1, nightAmt) * (0.85 + 0.15 * Math.sin(time * 2.3))],
      animated: flash > 0.01 || beads[2] > 0
    };
  }

  function stepOf(p) { return p < BOUNDS[0] ? 0 : p < BOUNDS[1] ? 1 : p < BOUNDS[2] ? 2 : 3; }

  function setActive(i) {
    if (i === active) return;
    active = i;
    markBusy = true;
    buttons.forEach((b, k) => b.setAttribute('aria-expanded', String(k === i)));
    labels.forEach((l, k) => l.classList.toggle('on', k === i));
  }

  function apply(st) {
    const sky = E.sky(st.night, 0.2, st.cool);
    stage.style.setProperty('--sky', `rgb(${sky.join(',')})`);
    const isNight = st.night > 0.53;
    if (isNight !== night) { night = isNight; stage.classList.toggle('is-night', night); }
    // гравированный контур Солнца уступает место настоящему свету
    const sunOp = RM ? 0.22 : clamp(1 - sm(0.38, 0.46, st.p) + sm(0.84, 0.93, st.p), 0, 1);
    gSun.style.opacity = (sunOp * (1 - 0.6 * st.night)).toFixed(3);
    gLines.style.opacity = (1 - 0.5 * st.night).toFixed(3);
    const inner = (1 - st.night).toFixed(3);                // контакты II и III совпадают с диском Луны — ночью их не видно
    ghosts[1].style.opacity = inner; ghosts[2].style.opacity = inner; ticks.style.opacity = (0.7 * (1 - 0.6 * st.night)).toFixed(3);
    if (!RM) setActive(stepOf(st.p));

    // орбиты прорисовываются с наступлением полной фазы, каждая следующая — чуть позже
    const tot = RM ? 1 : st.corona;
    // звук (js/micro.js, если включён): колокол при входе в полную фазу
    if (!RM && tot > 0.9 && !totality) dispatchEvent(new CustomEvent('rebis:sound', { detail: 'chime' }));
    totality = tot > 0.9 ? true : tot < 0.5 ? false : totality;
    gOrb.style.opacity = (tot * 0.9).toFixed(3);
    omMoon.setAttribute('cx', st.moon[0].toFixed(1)); omMoon.setAttribute('cy', st.moon[1].toFixed(1));
    orbits.forEach((o, k) => {
      const t = clamp(tot * 1.5 - k * 0.22, 0, 1);
      const off = (1 - t * t * (3 - 2 * t)).toFixed(4);
      o.front.style.strokeDashoffset = off; o.back.style.strokeDashoffset = off;
      // точка: угол по эллипсу растёт с прокруткой; в локальных осях эллипса, затем поворот на наклон пути
      const th = ORBITS[k][2] + st.p * ORBITS[k][3] * Math.PI * 2, lx = Math.cos(th) * o.A, ly = Math.sin(th) * o.B;
      o.dot.setAttribute('cx', (G.sx + lx * DIR[0] - ly * DIR[1]).toFixed(1));
      o.dot.setAttribute('cy', (G.sy + lx * DIR[1] + ly * DIR[0]).toFixed(1));
      o.dot.style.opacity = t.toFixed(3);
    });

    // ход этапов: черта под этапом растёт вместе с прокруткой; у активного номера — знак фазы
    if (!RM) {
      const edges = [0, BOUNDS[0], BOUNDS[1], BOUNDS[2], 1];
      buttons.forEach((b, i) => {
        const k = clamp((st.p - edges[i]) / (edges[i + 1] - edges[i]), 0, 1);
        if (Math.abs(k - (b._k ?? -1)) > 0.002) { b._k = k; b.style.setProperty('--k', k.toFixed(3)); }
      });
      mark.style.setProperty('--mx', clamp(st.d * 4.2, -9, 9).toFixed(2) + 'px');
    }
  }

  // знак фазы у активного этапа: доезжает до своего номера пружиной (кнопки при раскрытии сдвигаются)
  const mark = document.createElement('i');
  mark.className = 'pr-mark';
  mark.setAttribute('aria-hidden', 'true');
  buttons[0].closest('.pr-steps').appendChild(mark);
  buttons.forEach((b) => { const pg = document.createElement('i'); pg.className = 'pr-pg'; pg.setAttribute('aria-hidden', 'true'); b.appendChild(pg); });
  let markY = null, markV = 0;
  function moveMark(dt) {
    const b = buttons[Math.max(0, active)], n = b.querySelector('.pr-n');
    const y = b.parentNode.offsetTop + n.offsetTop + n.offsetHeight * 0.5;
    if (markY === null) markY = y;
    // пружина 120/22: быстро, без колебаний
    markV += ((y - markY) * 120 - markV * 22) * dt;
    markY += markV * dt;
    if (Math.abs(y - markY) < 0.05 && Math.abs(markV) < 0.05) { markY = y; markV = 0; }
    mark.style.transform = `translate3d(0,${markY.toFixed(2)}px,0)`;
    return markV !== 0;
  }

  // ---------- прокрутка ----------
  let trigger = null;
  if (!RM) {
    const finale = document.getElementById('contact');
    // ход Луны заканчивается, когда снизу показывается финал (он наезжает на закреплённую сцену)
    const span = () => {
      if (!finale || getComputedStyle(finale).marginTop === '0px') return section.offsetHeight - stage.offsetHeight;
      return finale.getBoundingClientRect().top - section.getBoundingClientRect().top - innerHeight;
    };
    trigger = ScrollTrigger.create({
      trigger: section,
      start: 'top top',
      end: () => '+=' + Math.max(1, span()),
      invalidateOnRefresh: true,
      onRefresh: () => { dirty = true; }
    });
  }

  let lastT = 0, markBusy = true;
  function frame() {
    if (!G) return;
    const p = RM ? STILL : trigger ? trigger.progress : 0;
    const time = performance.now() / 1000;
    const dt = Math.min(0.05, Math.max(0.001, time - (lastT || time)));
    lastT = time;
    if (!RM && (markBusy || dirty)) markBusy = moveMark(dt) || dirty;
    const moving = Math.abs(p - lastP) > 1e-5;
    if (moving) markBusy = true;
    if (!moving && !dirty && !(G.animated && !RM)) return;
    lastP = p; dirty = false;
    const st = compute(p, RM ? 0 : time);
    G.animated = st.animated;
    apply(st);
    if (renderer) renderer.draw(st);
  }

  buttons.forEach((b, i) => b.addEventListener('click', () => {
    if (!trigger) {                                      // reduced motion: обычный аккордеон
      b.setAttribute('aria-expanded', String(b.getAttribute('aria-expanded') !== 'true'));
      return;
    }
    const y = trigger.start + STOPS[i] * (trigger.end - trigger.start);
    if (window.lenis) window.lenis.scrollTo(y, { duration: 1.6, easing: (t) => 1 - Math.pow(1 - t, 3) });
    else window.scrollTo({ top: y, behavior: 'smooth' });
  }));

  if (RM) {
    buttons.forEach((b) => b.setAttribute('aria-expanded', 'true'));
    labels.forEach((l) => l.classList.add('on'));
  }

  layout();
  frame();
  new ResizeObserver(() => { layout(); frame(); }).observe(stage);
  if (document.fonts) document.fonts.ready.then(() => { dirty = true; frame(); });
  if (!RM && window.PENUMBRA_UI && window.PENUMBRA_UI.watchSection) window.PENUMBRA_UI.watchSection(section, frame);
  else if (!RM) gsap.ticker.add(frame);

  // монотонная кубическая интерполяция (Фрич — Карлсон): без перелётов между опорными точками
  function monotone(xs, ys) {
    const n = xs.length, dk = [], m = new Array(n);
    for (let i = 0; i < n - 1; i++) dk[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
    m[0] = dk[0]; m[n - 1] = dk[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = dk[i - 1] * dk[i] <= 0 ? 0 : (dk[i - 1] + dk[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (!dk[i]) { m[i] = m[i + 1] = 0; continue; }
      const a = m[i] / dk[i], b = m[i + 1] / dk[i], s = a * a + b * b;
      if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * dk[i]; m[i + 1] = t * b * dk[i]; }
    }
    return (x) => {
      x = clamp(x, xs[0], xs[n - 1]);
      let i = 0;
      while (i < n - 2 && x > xs[i + 1]) i++;
      const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
    };
  }
})();
