let THREE, RoundedBoxGeometry, RoomEnvironment;

const { gsap, ScrollTrigger, Lenis } = window;
gsap.registerPlugin(ScrollTrigger);

/* ---------------- helpers ---------------- */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const isMobile = matchMedia('(max-width: 760px)').matches;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let _s = 42; const rnd = () => { _s = (_s * 16807) % 2147483647; return (_s - 1) / 2147483646; };
const R = (a, b) => a + rnd() * (b - a);


/* ---------------- smooth scroll ---------------- */
const lenis = new Lenis({ lerp: 0.085, smoothWheel: true });
lenis.on('scroll', ScrollTrigger.update);
gsap.ticker.add(t => lenis.raf(t * 1000));
gsap.ticker.lagSmoothing(0);
document.querySelectorAll('[data-scroll-to]').forEach(a => a.addEventListener('click', e => {
  const id = a.getAttribute('href'); if (!id?.startsWith('#')) return;
  e.preventDefault(); lenis.scrollTo(id === '#top' ? 0 : id, { duration: 1.8 });
}));
lenis.on('scroll', ({ scroll }) => document.body.classList.toggle('scrolled', scroll > innerHeight * .45));

/* ---------------- wordmarks: split + fit to width ---------------- */
const marks = [...document.querySelectorAll('.wm')];
marks.forEach(el => { el.innerHTML = [...el.textContent].map(ch => `<span class="l">${ch}</span>`).join(''); });
function fitMarks() {
  marks.forEach(el => {
    el.style.fontSize = '100px';
    const w = el.getBoundingClientRect().width, target = el.parentElement.clientWidth;
    el.style.fontSize = (99.4 * target / w) + 'px';
  });
}

/* ---------------- word masks for big copy ---------------- */
function wrapWords(root) {
  [...root.childNodes].forEach(n => {
    if (n.nodeType === 3) {
      const frag = document.createDocumentFragment();
      n.textContent.split(/(\s+)/).forEach(part => {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.append(document.createTextNode(' ')); return; }
        const w = document.createElement('span'); w.className = 'mw';
        const i = document.createElement('span'); i.className = 'mi'; i.textContent = part;
        w.append(i); frag.append(w);
      });
      n.replaceWith(frag);
    } else if (n.nodeType === 1 && n.nodeName !== 'BR') {
      const w = document.createElement('span'); w.className = 'mw';
      n.replaceWith(w); n.classList.add('mi'); w.append(n);
    }
  });
}
document.querySelectorAll('.lines, .row2__l, .footer__slogan').forEach(wrapWords);

/* ---------------- REEL: 3D truck ---------------- */
let reel = null;
function setupReel() {
  const canvas = document.getElementById('reelCanvas');
  const st = makeStage(canvas, { fov: 20, env: .75 });
  const { scene, camera } = st;
  scene.add(new THREE.HemisphereLight('#ffffff', '#d6cbbd', 1.25));
  keyLight(scene, '#fff3e6', 2.5, [-7, 14, 9], 9);
  const rim = new THREE.DirectionalLight('#ffd9bf', 1.3); rim.position.set(10, 5, -12); scene.add(rim);
  shadowGround(scene, .17);

  const { truck, body, wheels } = buildTruck();
  const pivot = new THREE.Group(); pivot.add(truck); scene.add(pivot);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 11).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#3a2c20', alphaMap: blobTex(), transparent: true, opacity: .35, depthWrite: false }));
  blob.position.y = .01; truck.add(blob);

  const s = { drive: -26, prog: 0, yaw: 0, vel: 0, drag: false, lx: 0, mx: 0, my: 0, smx: 0, smy: 0, prevD: -26, speed: 0 };
  reel = { s };
  canvas.addEventListener('pointerdown', e => { s.drag = true; s.lx = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (s.drag) { s.vel = (e.clientX - s.lx) * .006; s.yaw += s.vel; s.lx = e.clientX; } });
  canvas.addEventListener('pointerup', () => { s.drag = false; });
  addEventListener('pointermove', e => { s.mx = e.clientX / innerWidth - .5; s.my = e.clientY / innerHeight - .5; });
  ScrollTrigger.create({ trigger: '#reel', start: 'top bottom', end: 'bottom top', scrub: true, onUpdate: self => { s.prog = self.progress; } });
  ScrollTrigger.create({ trigger: '#reel', start: 'top 70%', once: true, onEnter: () => gsap.to(s, { drive: 0, duration: reduce ? .01 : 2.8, ease: 'power3.out' }) });

  const look = new THREE.Vector3(0, 2.2, 0);
  st.update = (dt, time) => {
    if (!s.drag) { s.vel *= Math.pow(.02, dt); s.yaw += s.vel; s.yaw = damp(s.yaw, 0, .8, dt); }
    s.smx = damp(s.smx, s.mx, 3, dt); s.smy = damp(s.smy, s.my, 3, dt);
    // the truck turns as the page scrolls past it
    pivot.rotation.y = 2.35 + s.yaw + s.smx * .3 + (s.prog - .5) * 1.1;
    const d = s.drive;
    truck.position.z = .3 - d;
    const v = (d - s.prevD) / Math.max(dt, 1e-4); s.prevD = d;
    s.speed = damp(s.speed, v, 8, dt);
    wheels.forEach(w => { w.rotation.x -= (v * dt) / .52; });
    body.rotation.x = clamp(s.speed * .004, -.05, .05);
    const dist = isMobile ? 46 : 34;
    camera.position.set(Math.sin(.75) * dist - s.smx * 2, 8 + s.smy * 2 + (s.prog - .5) * 6, Math.cos(.75) * dist);
    camera.lookAt(look);
  };
}

/* ---------------- CASE: box stack ---------------- */
function setupBoxes() {
  const canvas = document.getElementById('boxCanvas');
  const st = makeStage(canvas, { fov: 28, env: .5 });
  const { scene, camera } = st;
  scene.add(new THREE.HemisphereLight('#ffffff', '#cdbfae', 1.1));
  keyLight(scene, '#fff1e2', 2.4, [-6, 12, 7], 6);
  const rim = new THREE.DirectionalLight('#ffb48a', 1.6); rim.position.set(5, 4, -8); scene.add(rim);
  shadowGround(scene, .22);
  const group = new THREE.Group(); scene.add(group);
  const tex = boxTex();
  const layout = [[-1.12, 0, .1], [0, 0, -.05], [1.12, 0, .12], [-.55, 0, -1.15], [.6, 0, -1.1], [-.56, 1, 0], [.56, 1, -.05], [0, 1, -1.1], [0, 2, -.3]];
  const items = layout.map(([x, layer, z]) => {
    const m = makeBoxMesh(tex, new THREE.Vector3(R(.98, 1.06), 1, R(.94, 1.04))); group.add(m); m.visible = false;
    return { x, z, ty: layer + .5, y: 20, rx: 0, rz: 0, ry: R(-.18, .18), m };
  });
  camera.position.set(6.2, 5.2, 9.5);
  const look = new THREE.Vector3(0, 1.3, -.4);
  const s = { mx: 0, smx: 0 };
  ScrollTrigger.create({ trigger: canvas, start: 'top 80%', once: true, onEnter: () => items.forEach((o, i) => {
    o.m.visible = true;
    gsap.fromTo(o, { y: o.ty + 9 + i * .6, rx: R(-1, 1), rz: R(-1, 1) }, { y: o.ty, rx: 0, rz: 0, duration: 1.3, ease: 'bounce.out', delay: .2 + i * .13 });
  }) });
  canvas.closest('.case').addEventListener('pointermove', e => { s.mx = e.clientX / innerWidth - .5; });
  st.update = (dt, time) => {
    s.smx = damp(s.smx, s.mx, 3, dt);
    group.rotation.y = s.smx * .8 + Math.sin(time * .3) * .1;
    items.forEach(o => { o.m.position.set(o.x, o.y, o.z); o.m.rotation.set(o.rx, o.ry, o.rz); });
    camera.lookAt(look);
  };
}

/* ---------------- loop ---------------- */
let time = 0, last = performance.now();
function loop(now) {
  const dt = Math.min((now - last) / 1000, 1 / 20); last = now; time += dt;
  for (const st of stages) { if (!st.visible) continue; st.update?.(dt, time); st.renderer.render(st.scene, st.camera); }
  requestAnimationFrame(loop);
}

/* ---------------- boot / intro ---------------- */
function boot() {
  fitMarks();
  setupScroll();
  document.fonts?.ready.then(() => {
    fitMarks();
    ScrollTrigger.refresh();
  });

  let modules;
  const scenes = { reelCanvas: setupReel, boxCanvas: setupBoxes };
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      modules ??= Promise.all([
        import('three'),
        import('three/addons/geometries/RoundedBoxGeometry.js'),
        import('three/addons/environments/RoomEnvironment.js'),
      ]).then(([three, boxes, room]) => {
        THREE = three;
        RoundedBoxGeometry = boxes.RoundedBoxGeometry;
        RoomEnvironment = room.RoomEnvironment;
      });
      modules.then(() => {
        requestAnimationFrame(() => {
          const firstStage = stages.length === 0;
          try {
            scenes[entry.target.id]();
          } catch (error) {
            console.warn('WebGL scene unavailable', error);
          }
          if (firstStage && stages.length) requestAnimationFrame(loop);
        });
      }).catch(error => console.warn('WebGL modules unavailable', error));
    }
  }, { rootMargin: '220px 0px' });
  for (const id of Object.keys(scenes)) observer.observe(document.getElementById(id));
}

/* ---------------- scroll choreography ---------------- */
function setupScroll() {
  // hero: wordmark leaves faster than the page (parallax)
  gsap.to('.wordmark--hero', { yPercent: -45, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
  gsap.to('.hero__foot', { y: -80, opacity: 0, ease: 'none', scrollTrigger: { trigger: '.hero', start: '30% top', end: 'bottom top', scrub: true } });

  // reel: opens from an inset frame to full-bleed
  gsap.fromTo('#reelFrame', { clipPath: 'inset(9% 6% 9% 6%)' }, { clipPath: 'inset(0% 0% 0% 0%)', ease: 'none', scrollTrigger: { trigger: '#reel', start: 'top bottom', end: 'top top', scrub: true } });
  gsap.fromTo('.reel__label', { y: 80 }, { y: -80, ease: 'none', scrollTrigger: { trigger: '#reel', start: 'top bottom', end: 'bottom top', scrub: true } });

  // copy: words rise out of masks
  gsap.utils.toArray('.lines, .row2__l, .footer__slogan').forEach(el => {
    gsap.from(el.querySelectorAll('.mi'), { yPercent: 110, duration: 1.2, ease: 'expo.out', stagger: .012, scrollTrigger: { trigger: el, start: 'top 85%' } });
  });
  gsap.utils.toArray('.row2__r').forEach(el => gsap.from(el.children, { y: 30, opacity: 0, duration: 1.2, ease: 'expo.out', stagger: .08, scrollTrigger: { trigger: el, start: 'top 85%' } }));

  // cases: background and inner card move at different speeds
  gsap.utils.toArray('[data-speed]').forEach(el => {
    const sp = +el.dataset.speed, card = el.classList.contains('case__card');
    const from = card ? { y: -sp * 7 } : { yPercent: -sp };
    const to = card ? { y: sp * 7 } : { yPercent: sp };
    gsap.fromTo(el, from, { ...to, ease: 'none', scrollTrigger: { trigger: el.closest('.case'), start: 'top bottom', end: 'bottom top', scrub: true } });
  });
  gsap.utils.toArray('.case').forEach(el => gsap.from(el, { clipPath: 'inset(12% 0 0 0)', duration: 1.5, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 90%' } }));

  // glance carousel: scroll drives it, drag nudges it
  const track = document.getElementById('track'), car = document.getElementById('carousel');
  const cs = { scroll: 0, drag: 0, x: 0, down: false, sx: 0, sd: 0 };
  const max = () => Math.max(0, track.scrollWidth - car.clientWidth);
  ScrollTrigger.create({ trigger: '.glance', start: 'top bottom', end: 'bottom top', scrub: true, onUpdate: self => { cs.scroll = self.progress; } });
  car.addEventListener('pointerdown', e => { cs.down = true; cs.sx = e.clientX; cs.sd = cs.drag; car.setPointerCapture(e.pointerId); });
  car.addEventListener('pointermove', e => { if (cs.down) cs.drag = cs.sd + (e.clientX - cs.sx); });
  car.addEventListener('pointerup', () => { cs.down = false; });
  gsap.ticker.add(() => {
    const m = max();
    cs.drag = clamp(cs.drag, -m, m);
    const target = clamp(-cs.scroll * m * .9 + cs.drag, -m, 0);
    cs.x = lerp(cs.x, target, .09);
    track.style.transform = `translate3d(${cs.x}px,0,0)`;
  });
  gsap.from('.gcard', { y: 80, opacity: 0, duration: 1.3, ease: 'expo.out', stagger: .07, scrollTrigger: { trigger: '.carousel', start: 'top 85%' } });

  // counter
  gsap.utils.toArray('[data-count]').forEach(el => {
    const o = { v: 0 }; gsap.to(o, { v: +el.dataset.count, duration: 1.6, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 90%' }, onUpdate: () => { el.textContent = Math.round(o.v); } });
  });

  // collage rows slide in opposite directions
  gsap.utils.toArray('.collage__row').forEach(row => gsap.fromTo(row, { xPercent: 0 }, { xPercent: +row.dataset.x, ease: 'none', scrollTrigger: { trigger: '.bigcta', start: 'top bottom', end: 'bottom top', scrub: true } }));

  // footer wordmark rises in, slightly slower than the page
  gsap.from('.wordmark--foot .l', { yPercent: 100, duration: 1.4, ease: 'expo.out', stagger: .05, scrollTrigger: { trigger: '.wordmark--foot', start: 'top 95%' } });
  gsap.fromTo('.wordmark--foot', { yPercent: -30 }, { yPercent: 0, ease: 'none', scrollTrigger: { trigger: '.footer', start: 'top bottom', end: 'bottom bottom', scrub: true } });

  // active nav link
  [['#top', '.hero'], ['#services', '.statement'], ['#about', '.glance'], ['#approach', '.approach'], ['#order', '.order']].forEach(([href, sec]) => {
    ScrollTrigger.create({ trigger: sec, start: 'top 50%', end: 'bottom 50%', onToggle: self => { if (self.isActive) document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('is-active', a.getAttribute('href') === href)); } });
  });

  addEventListener('resize', () => { fitMarks(); ScrollTrigger.refresh(); });
  ScrollTrigger.refresh();
}

/* ---------------- rolling list & clock ---------------- */
const roll = document.getElementById('roll');
let ri = 0;
setInterval(() => {
  const n = roll.children.length; ri = (ri + 1) % (n - 2);
  roll.style.transform = `translateY(${-ri * 1.2}em)`;
}, 1700);
const clock = document.getElementById('clock');
const tick = () => { clock.textContent = 'Сосновый Бор — ' + new Date().toLocaleTimeString('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit', second: '2-digit' }); };
tick(); setInterval(tick, 1000);

/* ---------------- cursor ---------------- */
const cursor = document.getElementById('cursor'), cLabel = document.getElementById('cursorLabel');
const c = { x: -100, y: -100, sx: -100, sy: -100 };
addEventListener('pointermove', e => { c.x = e.clientX; c.y = e.clientY; });
gsap.ticker.add(() => { c.sx = lerp(c.sx, c.x, .2); c.sy = lerp(c.sy, c.y, .2); cursor.style.transform = `translate(${c.sx}px,${c.sy}px)`; });
document.addEventListener('pointerover', e => {
  const lab = e.target.closest?.('[data-cursor]');
  cursor.classList.toggle('is-label', !!lab);
  cLabel.textContent = lab ? lab.dataset.cursor : '';
});
document.getElementById('reelFrame').dataset.cursor = 'Крутить';
/* ---------------- canvas textures ---------------- */
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function grain(g, w, h, n, a, light) {
  for (let i = 0; i < n; i++) { const v = light ? 255 : 0; g.fillStyle = `rgba(${v},${v},${v},${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
}
const sideTex = () => canvasTex(2048, 1024, (g, w, h) => {
  g.fillStyle = '#f6f3ee'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ff5a1f';
  g.beginPath(); g.moveTo(0, h); g.lineTo(0, 920); g.lineTo(w, 700); g.lineTo(w, h); g.fill();
  g.fillStyle = '#121212'; g.font = '900 220px Unbounded, Arial Black, sans-serif';
  g.fillText('ПЕРЕЕЗД', 110, 320);
  g.fillStyle = '#ff5a1f'; g.fillText('ОНЛАЙН', 110, 545);
  g.fillStyle = '#5a5650'; g.font = '600 58px Onest, Arial, sans-serif';
  g.fillText('грузоперевозки · вывоз · демонтаж', 118, 660);
  g.fillStyle = '#fff'; g.font = '700 80px Onest, Arial, sans-serif';
  g.fillText('+7 (953) 155-44-49', 1200, 930);
  g.font = '500 46px Onest, Arial, sans-serif'; g.fillText('vk.ru/pereezd_online', 1200, 995);
  g.save(); g.translate(1700, 300); g.strokeStyle = '#ff5a1f'; g.lineWidth = 30; g.lineJoin = 'round'; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-150, 0); g.lineTo(0, -125); g.lineTo(150, 0); g.lineTo(150, 170); g.lineTo(-150, 170); g.closePath(); g.stroke();
  g.beginPath(); g.moveTo(-70, 90); g.lineTo(70, 90); g.moveTo(25, 45); g.lineTo(70, 90); g.lineTo(25, 135); g.stroke(); g.restore();
});
const rearTex = () => canvasTex(1024, 1180, (g, w, h) => {
  g.fillStyle = '#f0ece5'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 6; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
  g.fillStyle = '#b9b5ae'; for (const x of [w * .3, w * .42, w * .58, w * .7]) g.fillRect(x - 6, 50, 12, h - 100);
  g.fillStyle = '#ff5a1f'; g.fillRect(0, h * .58, w, 100);
  g.fillStyle = '#121212'; g.font = '900 84px Unbounded, Arial Black, sans-serif'; g.textAlign = 'center';
  g.fillText('ПЕРЕЕЗД', w / 2, h * .3); g.fillStyle = '#ff5a1f'; g.fillText('ОНЛАЙН', w / 2, h * .3 + 96);
});
const boxTex = () => canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#c99a68'; g.fillRect(0, 0, w, h);
  grain(g, w, h, 9000, .1, false); grain(g, w, h, 5000, .08, true);
  g.fillStyle = 'rgba(232,206,170,.9)'; g.fillRect(w * .4, 0, w * .2, h);
  g.fillStyle = 'rgba(60,35,15,.7)'; g.font = '700 30px Onest, sans-serif'; g.fillText('ХРУПКОЕ', 30, 470);
  g.font = '700 46px Onest, sans-serif'; g.fillText('↑↑', 390, 76);
  g.fillStyle = '#ff5a1f'; g.fillRect(30, 30, 90, 14);
});
const blobTex = () => canvasTex(256, 256, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(.5, 'rgba(0,0,0,.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
});

/* ---------------- stage factory ---------------- */
const stages = [];
function makeStage(canvas, { fov = 24, env = .6 } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1 : 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = env;
  const camera = new THREE.PerspectiveCamera(fov, 1, .1, 200);
  const st = { renderer, scene, camera, visible: true, w: 1, h: 1, onResize: null, update: null };
  const resize = () => {
    const r = canvas.getBoundingClientRect(); st.w = Math.max(1, r.width); st.h = Math.max(1, r.height);
    renderer.setSize(st.w, st.h, false); camera.aspect = st.w / st.h; camera.updateProjectionMatrix();
    st.onResize?.();
  };
  new ResizeObserver(resize).observe(canvas); resize();
  new IntersectionObserver(([e]) => { st.visible = e.isIntersecting; }).observe(canvas);
  stages.push(st);
  return st;
}
function shadowGround(scene, opacity = .18) {
  const g = new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity }));
  g.receiveShadow = true; scene.add(g); return g;
}
function keyLight(scene, color, intensity, pos, size = 10) {
  const l = new THREE.DirectionalLight(color, intensity); l.position.set(...pos);
  l.castShadow = true; l.shadow.mapSize.set(2048, 2048);
  Object.assign(l.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 1, far: 60 });
  l.shadow.bias = -.0003; l.shadow.normalBias = .02; l.shadow.radius = 6;
  scene.add(l); return l;
}
const shadowAll = o => o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });

/* ---------------- truck model ---------------- */
function buildTruck() {
  const truck = new THREE.Group(), body = new THREE.Group(); truck.add(body);
  const paint = new THREE.MeshPhysicalMaterial({ color: '#ff5a1f', roughness: .36, metalness: .05, clearcoat: .9, clearcoatRoughness: .12 });
  const dark = new THREE.MeshStandardMaterial({ color: '#232323', roughness: .55, metalness: .2 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#e9e9e9', roughness: .22, metalness: 1 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#28303a', roughness: .06, metalness: .3, clearcoat: 1, envMapIntensity: 1.6 });
  const tire = new THREE.MeshStandardMaterial({ color: '#1b1b1b', roughness: .92 });
  const rimM = new THREE.MeshStandardMaterial({ color: '#f1ede6', roughness: .4, metalness: .3 });
  const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };

  add(new THREE.BoxGeometry(2.1, .4, 8.3), dark, 0, .86, -.15);
  add(new RoundedBoxGeometry(2.5, 2.25, 2.25, 5, .26), paint, 0, 2.18, -3.18);
  add(new RoundedBoxGeometry(2.42, .5, 1.6, 4, .2), paint, 0, 3.45, -2.85);
  const ws = add(new RoundedBoxGeometry(2.2, .95, .08, 2, .035), glass, 0, 2.72, -4.3); ws.rotation.x = -.08;
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(.06, .8, 1.05, 2, .025), glass, s * 1.26, 2.72, -3.45);
    add(new THREE.BoxGeometry(.3, .05, .05), dark, s * 1.42, 2.75, -4.05);
    add(new RoundedBoxGeometry(.1, .5, .26, 2, .04), dark, s * 1.6, 2.65, -4.05);
    add(new RoundedBoxGeometry(.48, .2, .06, 2, .03), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff4e0', emissiveIntensity: 1.2 }), s * .98, 1.42, -4.33);
    add(new THREE.BoxGeometry(.48, .14, .05), new THREE.MeshStandardMaterial({ color: '#ff3b2a', emissive: '#ff2a1a', emissiveIntensity: .8 }), s * 1.05, 1.0, 3.98);
  }
  add(new RoundedBoxGeometry(1.5, .62, .08, 2, .03), dark, 0, 1.6, -4.32);
  for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(1.36, .035, .035), chrome, 0, 1.4 + i * .13, -4.37);
  add(new RoundedBoxGeometry(2.62, .36, .34, 3, .1), dark, 0, .95, -4.36);

  const side = new THREE.MeshStandardMaterial({ map: sideTex(), roughness: .45 });
  const rear = new THREE.MeshStandardMaterial({ map: rearTex(), roughness: .5 });
  const plain = new THREE.MeshStandardMaterial({ color: '#f4f1ec', roughness: .5 });
  add(new THREE.BoxGeometry(2.6, 3.0, 6.0), [side, side, plain, plain, rear, plain], 0, 2.62, .95);
  const eg = new THREE.BoxGeometry(.08, 3.06, .08);
  for (const x of [-1.3, 1.3]) for (const z of [-2.05, 3.95]) add(eg, chrome, x, 2.62, z);
  const rg = new THREE.BoxGeometry(.08, .08, 6.06);
  for (const x of [-1.3, 1.3]) for (const y of [1.12, 4.12]) add(rg, chrome, x, y, .95);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(.05, .3, 3.2), dark, s * 1.15, .9, .2);

  const wheels = [];
  const tg = new THREE.CylinderGeometry(.52, .52, .42, 40).rotateZ(Math.PI / 2);
  const rmg = new THREE.CylinderGeometry(.3, .3, .44, 24).rotateZ(Math.PI / 2);
  const hub = new THREE.BoxGeometry(.46, .09, .42);
  for (const z of [-3.15, 1.6, 2.75]) for (const s of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(s * 1.08, .52, z);
    w.add(new THREE.Mesh(tg, tire), new THREE.Mesh(rmg, rimM), new THREE.Mesh(hub, dark));
    truck.add(w); wheels.push(w);
  }
  shadowAll(truck);
  return { truck, body, wheels };
}

function makeBoxMesh(tex, size) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(size.x, size.y, size.z, 3, .05), new THREE.MeshStandardMaterial({ map: tex, roughness: .82 }));
  m.castShadow = m.receiveShadow = true; return m;
}

/* ---------------- form ---------------- */
const form = document.getElementById('orderForm'), phone = document.getElementById('f-phone');
phone.addEventListener('input', () => {
  let d = phone.value.replace(/\D/g, '');
  if (d.startsWith('8')) d = '7' + d.slice(1);
  if (d && !d.startsWith('7')) d = '7' + d;
  const p = d.slice(1, 11);
  let out = d ? '+7' : '';
  if (p.length) out += ' (' + p.slice(0, 3);
  if (p.length >= 3) out += ') ' + p.slice(3, 6);
  if (p.length >= 6) out += '-' + p.slice(6, 8);
  if (p.length >= 8) out += '-' + p.slice(8, 10);
  phone.value = out;
});
form.addEventListener('submit', e => {
  e.preventDefault();
  const name = document.getElementById('f-name');
  let ok = true;
  [[name, name.value.trim().length > 1], [phone, phone.value.replace(/\D/g, '').length === 11]].forEach(([el, v]) => {
    el.classList.toggle('is-error', !v);
    if (!v) { ok = false; gsap.fromTo(el, { x: -8 }, { x: 0, duration: .6, ease: 'elastic.out(1,.3)' }); }
  });
  if (!ok) return;
  // TODO: отправить данные: fetch('/api/lead', { method: 'POST', body: new FormData(form) })
  form.classList.add('is-sent');
});

boot();
