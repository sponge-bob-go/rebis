/*
  Rebis — у каждого избранного кейса свой сценарий: как обложка на весь экран собирается в окно с живым сайтом.
  js/dive.js строит общую сцену и спрашивает здесь:
    markup(scene)        — дополнительные слои обложки (HTML внутри .dp-cover);
    layout(scene)        — пересчёт геометрии (окно, кадр картинки) после изменения размеров;
    clip(scene, c, R)    — форма маски обложки при схлопывании, c: 0 → 1;
    render(scene, k)     — движение слоёв; k = { c, p, inn, fade, mx, my, vel, time };
    title(scene, k)      — добавка к transform названия;
    after(scene, k)      — после того как название и буквы встали (копии букв повторяют их движение);
    live                 — сценарию нужен кадр и без прокрутки (пыльца, блики).

  Morpho   — природа и погружение: слои долины (холмы, кроны), пыльца, лучи света.
  Versana  — архитектура: строительные и размерные линии, плоскости, маска собирается сначала по вертикали.
  SDS      — кинетическая типографика: скорость прокрутки толкает буквы и бегущие строки, маска сжимается в ритме.
  Calypso  — контур лепестка каллы становится маской и перетекает в окно; мягкий тёплый свет.
  ТандеМ   — хромовый блик проходит по буквам и проявляет название, по фону — блик с цветной кромкой.

  AM03.: вид тот же, но всё, что движется каждый кадр, двигается через transform и opacity, без перерисовки:
  лучи Morpho — картинка, нарисованная один раз (раньше filter: blur каждый кадр); тени SDS — слои букв
  (раньше text-shadow перерисовывал огромное название); блик ТандеМ — светлая копия букв в окне-полосе,
  которое едет transform (раньше перерисовывался градиент букв); плоскости Versana не трогают раскладку.
*/
(() => {
  'use strict';
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const ease = (v) => { const t = clamp(v); return t * t * (3 - 2 * t); };
  const range = (a, b, v) => ease((v - a) / (b - a));
  const lerp = (a, b, t) => a + (b - a) * t;
  const inset = (r, t, rr, b, l, rad) => `inset(${(r.t * t).toFixed(1)}px ${(r.r * rr).toFixed(1)}px ${(r.b * b).toFixed(1)}px ${(r.l * l).toFixed(1)}px round ${rad.toFixed(1)}px)`;
  const seeded = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

  const FX = {};
  const spans = (t) => [...t].map((ch, i) => ch === ' ' ? ' ' : `<span style="--i:${i}">${ch}</span>`).join('');
  // копии букв повторяют движение настоящих: тот же transform и прозрачность (строки — без пересчёта)
  function mirror(src, dst, cache) {
    for (let i = 0; i < dst.length; i++) {
      const a = src[i], b = dst[i];
      if (!a || !b) continue;
      const t = a.style.transform, o = a.style.opacity;
      if (cache[i * 2] !== t) { cache[i * 2] = t; b.style.transform = t; }
      if (cache[i * 2 + 1] !== o) { cache[i * 2 + 1] = o; b.style.opacity = o; }
    }
  }
  const put = (el, prop, v) => { if (el['_' + prop] !== v) { el['_' + prop] = v; el.style[prop] = v; } };

  // ---------- Morpho ----------
  const AR = 1672 / 941;
  FX.morpho = {
    live: true,
    markup() {
      let pollen = '';
      for (let i = 0; i < 26; i++) {
        pollen += `<i style="--x:${(seeded(i, 1) * 100).toFixed(1)}%;--y:${(seeded(i, 2) * 100).toFixed(1)}%;--s:${(2 + seeded(i, 3) * 4).toFixed(1)}px;--z:${(0.4 + seeded(i, 4) * 1.2).toFixed(2)}"></i>`;
      }
      return `<i class="cx-rays" aria-hidden="true"></i><div class="cx-pollen" aria-hidden="true">${pollen}</div>`;
    },
    // слои холмов и крон кладём внутрь картинки обложки — ровно по кадру картины (как background-size: cover)
    layout(scene) {
      const bg = scene.coverBg;
      if (!scene.fx.layers) {
        scene.fx.layers = ['valley-hills', 'valley-canopy'].map((n) => {
          const el = document.createElement('i');
          el.className = 'cx-layer';
          el.style.backgroundImage = `url('cases/morpho/assets/art/morpho-${n}.webp')`;
          bg.append(el);
          return el;
        });
        scene.fx.pollen = [...scene.cover.querySelectorAll('.cx-pollen i')].map((el, i) => ({
          el, z: 0.4 + seeded(i, 4) * 1.2, speed: 0.21 + seeded(i, 5) * 0.2, offset: seeded(i, 6) * 400
        }));
        scene.fx.rays = scene.cover.querySelector('.cx-rays');
      }
      bakeRays(scene.fx.rays);
      const bw = bg.offsetWidth, bh = bg.offsetHeight;
      const iw = Math.max(bw, bh * AR), ih = iw / AR, il = (bw - iw) / 2, it = (bh - ih) / 2;
      const strips = [320, 283];
      scene.fx.layers.forEach((el, i) => {
        const h = ih * strips[i] / 941;
        Object.assign(el.style, { left: il + 'px', top: (it + ih - h) + 'px', width: iw + 'px', height: h + 'px' });
      });
    },
    render(scene, k) {
      const f = scene.fx;
      if (!f.layers) return;
      // погружение: кроны уходят вниз быстрее холмов (камера летит над лесом), курсор раздвигает слои
      const dive = k.c + (1 - k.inn) * 0.4;
      f.layers[0].style.transform = `translate3d(${(-k.mx * 0.6).toFixed(2)}%,${(dive * 4).toFixed(2)}%,0) scale(${(1 + k.c * 0.04).toFixed(4)})`;
      f.layers[1].style.transform = `translate3d(${(-k.mx * 1.8).toFixed(2)}%,${(dive * 26).toFixed(2)}%,0) scale(${(1 + k.c * 0.16).toFixed(4)})`;
      put(f.rays, 'opacity', (0.55 * k.inn * (1 - k.c)).toFixed(3));
      put(f.rays, 'transform', `rotate(${(-8 + k.p * 30 + k.mx * 3).toFixed(2)}deg)`);
      f.motion = k;
    },
    // В покое движется только пыльца.
    animate(scene, t) {
      const k = scene.fx.motion;
      if (!k) return;
      scene.fx.pollen.forEach(({el, z, speed, offset}, i) => {
        const x = Math.sin(t * speed + i) * 26 * z - k.mx * 30 * z;
        const y = -((t * 14 * z + offset) % 420) + 210 - k.my * 18 * z - k.c * 120 * z;
        el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      });
    }
  };

  // Лучи Morpho: размытый веер рисуется один раз в холст вполовину разрешения (размытие всё равно мягкое),
  // дальше слой только поворачивается и гаснет — без filter: blur на каждом кадре.
  function bakeRays(el) {
    if (!el || typeof CanvasRenderingContext2D === 'undefined' || !CanvasRenderingContext2D.prototype.createConicGradient) return;
    const w = Math.round(el.offsetWidth / 2), h = Math.round(el.offsetHeight / 2);
    if (!w || !h || (el._rw === w && el._rh === h)) return;
    el._rw = w; el._rh = h;
    let cv = el.querySelector('canvas');
    if (!cv) { cv = document.createElement('canvas'); el.append(cv); el.classList.add('is-baked'); }
    cv.width = w; cv.height = h;
    const x = cv.getContext('2d');
    const g = x.createConicGradient((200 - 90) * Math.PI / 180, w * 0.7, 0);
    // repeating-conic-gradient(from 200deg at 70% 0, #fff4d600 0 7deg, #fff4d633 9deg 11deg, #fff4d600 14deg 22deg)
    for (let a = 0; a < 360; a += 22) {
      const st = (d) => Math.min(1, (a + d) / 360);
      g.addColorStop(st(0), 'rgba(255,244,214,0)'); g.addColorStop(st(7), 'rgba(255,244,214,0)');
      g.addColorStop(st(9), 'rgba(255,244,214,.2)'); g.addColorStop(st(11), 'rgba(255,244,214,.2)');
      g.addColorStop(st(14), 'rgba(255,244,214,0)');
    }
    x.filter = 'blur(3px)';
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.filter = 'none';
    x.globalCompositeOperation = 'destination-in';
    const m = x.createLinearGradient(0, 0, 0, h);
    m.addColorStop(0.1, '#000'); m.addColorStop(0.75, 'rgba(0,0,0,0)');
    x.fillStyle = m; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = 'source-over';
  }

  // ---------- Versana ----------
  FX.versana = {
    markup() {
      return '<svg class="cx-arch" aria-hidden="true"></svg><i class="cx-plane cx-plane-a" aria-hidden="true"></i><i class="cx-plane cx-plane-b" aria-hidden="true"></i>';
    },
    layout(scene) {
      const r = scene.rect;
      if (!r) return;
      const W = scene.sheet.clientWidth, H = scene.sheet.clientHeight;
      const x0 = r.l, x1 = W - r.r, y0 = r.t, y1 = H - r.b;
      const svg = scene.cover.querySelector('.cx-arch');
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const dy = Math.max(18, y0 * 0.45), dx = Math.max(18, x0 * 0.35);
      const tick = (x, y) => `M${x - 5} ${y + 5}L${x + 5} ${y - 5}`;
      // строительные линии по граням окна, диагонали, размерные линии с засечками
      svg.innerHTML = `
        <g class="cx-con">
          <path pathLength="1" d="M0 ${y0}H${W}"/><path pathLength="1" d="M${W} ${y1}H0"/>
          <path pathLength="1" d="M${x0} 0V${H}"/><path pathLength="1" d="M${x1} ${H}V0"/>
          <path pathLength="1" d="M${x0} ${y0}L${x1} ${y1}"/><path pathLength="1" d="M${x1} ${y0}L${x0} ${y1}"/>
        </g>
        <g class="cx-dim">
          <path pathLength="1" d="M${x0} ${y0 - dy}H${x1}"/><path d="${tick(x0, y0 - dy)}${tick(x1, y0 - dy)}"/>
          <path pathLength="1" d="M${x0 - dx} ${y0}V${y1}"/><path d="${tick(x0 - dx, y0)}${tick(x0 - dx, y1)}"/>
          <text x="${(x0 + x1) / 2}" y="${y0 - dy - 8}" text-anchor="middle">${Math.round(r.w)}</text>
          <text x="${x0 - dx - 8}" y="${(y0 + y1) / 2}" text-anchor="end" dominant-baseline="middle">${Math.round(r.h)}</text>
        </g>`;
      scene.fx.con = svg.querySelector('.cx-con');
      scene.fx.dim = svg.querySelector('.cx-dim');
      scene.fx.svg = svg;
      scene.fx.planes = [...scene.cover.querySelectorAll('.cx-plane')];
      scene.fx.box = { x0, x1, y0, y1, W, H };
      // рамка плоскостей — один раз на раскладку; в кадре меняются только transform и opacity
      for (const p of scene.fx.planes) Object.assign(p.style, { left: x0 + 'px', top: y0 + 'px', width: (x1 - x0) + 'px', height: (y1 - y0) + 'px' });
    },
    // маска: сначала сходятся верх и низ, затем бока — как сборка по осям
    clip(scene, c, R) {
      const r = scene.rect, v = range(0, 0.66, c), h = range(0.34, 1, c);
      return inset(r, v, h, v, h, scene.radius * c + R * (1 - c));
    },
    render(scene, k) {
      const f = scene.fx;
      if (!f.svg) return;
      const draw = range(0.0, 0.42, k.c) * k.inn, out = 1 - range(0.82, 1, k.c);
      f.con.style.strokeDashoffset = (1 - draw).toFixed(4);
      f.con.style.opacity = (0.55 * out).toFixed(3);
      const d = range(0.25, 0.6, k.c);
      f.dim.style.strokeDashoffset = (1 - d).toFixed(4);
      f.dim.style.opacity = (d * out).toFixed(3);
      // две полупрозрачные плоскости въезжают с разных сторон и встают в проём окна
      const b = f.box, s1 = range(0.1, 0.7, k.c), s2 = range(0.25, 0.85, k.c);
      const fadeP = (1 - range(0.85, 1, k.c));
      put(f.planes[0], 'transform', `translate3d(${((1 - s1) * -(b.x1 + 40)).toFixed(1)}px,0,0) skewY(${((1 - s1) * -6).toFixed(2)}deg)`);
      put(f.planes[0], 'opacity', (0.5 * s1 * fadeP).toFixed(3));
      put(f.planes[1], 'transform', `translate3d(0,${((1 - s2) * (b.H - b.y0 + 40)).toFixed(1)}px,0) skewX(${((1 - s2) * 8).toFixed(2)}deg)`);
      put(f.planes[1], 'opacity', (0.35 * s2 * fadeP).toFixed(3));
    }
  };

  // ---------- SDS ----------
  FX.sds = {
    markup(scene) {
      const word = (scene.project.title + ' · ').repeat(8);
      return `<p class="cx-run cx-run-a" aria-hidden="true">${word}</p><p class="cx-run cx-run-b" aria-hidden="true">${word}</p>`;
    },
    layout(scene) {
      scene.fx.runs = [...scene.cover.querySelectorAll('.cx-run')];
      // розовая и белая тени буквы — её ::before/::after (см. css): сдвиг (--kick) двигает только эти слои,
      // а не перерисовывает огромное название, как text-shadow
      for (const el of scene.coverLetters) el.dataset.ch = el.textContent;
    },
    // ритм: маска сжимается четырьмя мягкими «ударами» — пауза, рывок, пауза (без мигания)
    clip(scene, c, R) {
      const beats = 4, q = c * beats, i = Math.floor(q), e = q >= beats ? beats : i + ease((q - i) * 1.25);
      const cc = clamp(e / beats);
      return inset(scene.rect, cc, cc, cc, cc, scene.radius * cc + R * (1 - cc));
    },
    render(scene, k) {
      const f = scene.fx;
      if (!f.runs) return;
      // бегущие строки: позиция от прокрутки, толчок — от скорости
      const v = clamp(k.vel / 40, -1, 1);
      f.kick = lerp(f.kick || 0, v, 0.2);
      const base = k.p * 900 + (1 - k.inn) * 300;
      f.runs[0].style.transform = `translate3d(${(-base - f.kick * 60).toFixed(1)}px,0,0) skewX(${(-f.kick * 14).toFixed(2)}deg)`;
      f.runs[1].style.transform = `translate3d(${(base - 600 + f.kick * 60).toFixed(1)}px,0,0) skewX(${(f.kick * 14).toFixed(2)}deg)`;
      const o = (k.inn * (1 - range(0.6, 1, k.c))).toFixed(3);
      f.runs[0].style.opacity = f.runs[1].style.opacity = o;
      // тени-дубли названия раздвигаются от скорости
      const kick = Math.round((1 + Math.abs(f.kick) * 1.6) * 50) / 50;
      if (kick !== f.lastKick) { f.lastKick = kick; scene.coverT.style.setProperty('--kick', kick); }
      if (Math.abs(f.kick) > 0.002) scene.dirty = true;
    },
    title(scene) {
      const kk = scene.fx.kick || 0;
      return ` skewX(${(-kk * 10).toFixed(2)}deg) scaleY(${(1 + Math.abs(kk) * 0.08).toFixed(3)})`;
    }
  };

  // ---------- Calypso ----------
  // Лепесток каллы (покрывало соцветия): капля с острым кончиком, отогнутой губой и асимметрией.
  // Точки берём по углу от центра; окно (скруглённый прямоугольник) — по тем же углам, поэтому форму
  // можно плавно перетекать точка в точку.
  const N = 72;
  function petal(i) {
    const th = i / N * Math.PI * 2;
    // капля: острие вверху; губа справа отогнута
    const r = Math.pow(Math.sin(th / 2), 1.6);
    let x = Math.sin(th) * r * 0.62 + 0.1 * Math.sin(2 * th) * r;
    let y = -Math.cos(th) * 0.95 + 0.06 * Math.sin(3 * th);
    // наклон лепестка
    const a = -0.42, cx = x * Math.cos(a) - y * Math.sin(a), cy = x * Math.sin(a) + y * Math.cos(a);
    return [cx, cy + 0.12];
  }
  const PETAL = Array.from({ length: N }, (_, i) => petal(i));
  function rectPoint(ang, hw, hh, rad) {
    // луч из центра под углом ang до границы скруглённого прямоугольника
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const t = Math.min(hw / Math.abs(dx || 1e-6), hh / Math.abs(dy || 1e-6));
    let x = dx * t, y = dy * t;
    const ix = hw - rad, iy = hh - rad;
    if (Math.abs(x) > ix && Math.abs(y) > iy) {
      // угол: проецируем на дугу скругления
      const cx = Math.sign(x) * ix, cy = Math.sign(y) * iy;
      const vx = x - cx, vy = y - cy, l = Math.hypot(vx, vy) || 1;
      x = cx + vx / l * rad; y = cy + vy / l * rad;
    }
    return [x, y];
  }
  FX['calypso-studio'] = {
    markup() { return '<i class="cx-glow" aria-hidden="true"></i>'; },
    layout(scene) { scene.fx.glow = scene.cover.querySelector('.cx-glow'); },
    clip(scene, c, R) {
      if (c <= 0) return 'none';
      const r = scene.rect, W = r.SW, H = r.SH;
      const wx = r.l + r.w / 2, wy = r.t + r.h / 2;
      // 1) лепесток огромный (больше экрана) и сжимается к окну; 2) перетекает в прямоугольник окна
      const s = range(0, 0.62, c), m = range(0.42, 1, c);
      const big = Math.hypot(W, H) * 1.25, small = Math.max(r.w * 0.62, r.h * 0.72);
      const S = big * Math.pow(small / big, s);
      const cx = lerp(W / 2, wx, s), cy = lerp(H / 2, wy, s);
      const rad = scene.radius;
      const pts = PETAL.map(([px, py]) => {
        const a = Math.atan2(py, px);
        const [qx, qy] = rectPoint(a, r.w / 2, r.h / 2, rad);
        return `${lerp(cx + px * S, wx + qx, m).toFixed(1)}px ${lerp(cy + py * S, wy + qy, m).toFixed(1)}px`;
      });
      return `polygon(${pts.join(',')})`;
    },
    render(scene, k) {
      const g = scene.fx.glow;
      if (!g) return;
      put(g, 'opacity', (k.inn * (0.75 - 0.55 * k.c)).toFixed(3));
      put(g, 'transform', `translate3d(${(k.mx * 3).toFixed(2)}%,${(k.my * 3 - k.c * 8).toFixed(2)}%,0) scale(${(1 + k.c * 0.3).toFixed(3)})`);
    }
  };

  // ---------- ТандеМ ----------
  FX['tandem-site'] = {
    live: true,
    markup() { return '<i class="cx-sheen" aria-hidden="true"></i>'; },
    // Хромовый блик: буквы тёмные, в окне-полосе .cx-band лежит белая копия букв; маска полосы повторяет
    // прежний градиент блика (#262626 → #7c7c7c → #fff → #4f4f4f → #bdbdbd → #262626, 54 % ширины).
    // Полоса едет transform, копия внутри — навстречу: буквы стоят, свет бежит, ничего не перерисовывается.
    layout(scene) {
      const f = scene.fx;
      f.sheen = scene.cover.querySelector('.cx-sheen');
      if (!f.band) {
        f.band = document.createElement('span');
        f.band.className = 'cx-band';
        f.band.setAttribute('aria-hidden', 'true');
        f.band.innerHTML = `<span class="cx-chrome">${spans(scene.project.title)}</span>`;
        scene.coverT.append(f.band);
        f.chrome = f.band.firstElementChild;
        f.copies = [...f.chrome.children];
        f.cache = [];
      }
    },
    render(scene, k) {
      const f = scene.fx;
      if (!f.sheen) return;
      // положение блика: проходит по названию при въезде и дальше со скроллом; курсор слегка ведёт его
      const sweep = -30 + k.inn * 80 + k.c * 70 + k.mx * 10 + Math.sin(k.time * 0.6) * 3;
      // полоса — от sweep − 26 % до sweep + 28 % ширины названия
      const x = sweep - 26;
      put(f.band, 'transform', `translate3d(${(x / 0.54).toFixed(2)}%,0,0)`);
      put(f.chrome, 'transform', `translate3d(${(-x).toFixed(2)}%,0,0)`);
      put(f.sheen, 'transform', `translate3d(${(sweep - 50).toFixed(2)}%,0,0) skewX(-18deg)`);
      put(f.sheen, 'opacity', (0.9 * k.inn * (1 - range(0.5, 1, k.c))).toFixed(3));
    },
    after(scene) { const f = scene.fx; if (f.copies) mirror(scene.coverLetters, f.copies, f.cache); }
  };

  window.REBIS_CASE_FX = FX;
})();
