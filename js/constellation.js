﻿/*
  Rebis — созвездие внутри Луны (раздел «Как мы работаем», js/process.js).
  Одни и те же 1152 звезды принимают четыре формы: карта связей → галактика → узел → сжатие в точку,
  а на «Запускаем» разлетаются лучами. Координаты — доли радиуса Луны.

  Как рисуем. Вся геометрия считается здесь, в одном цикле, как раньше; меняется только способ вывода.
  Рисование идёт через маленький «холст» P с привычными командами (save/scale/rotate, sprite, circle,
  rect, line). Есть два исполнителя:
  — WebGL2 (основной): команды кадра копятся в один буфер, затем выводятся инстансингом — по одному
    вызову на каждый отрезок с одинаковым смешиванием (обычно три: подложка, звёзды «lighter», узлы).
    Раньше каждая звезда была отдельной командой Canvas 2D в потоке прокрутки — теперь кадр стоит
    один проход по массиву и одна загрузка буфера;
  — Canvas 2D (запасной, без WebGL2) — те же команды напрямую в контекст, как было.
  Холст остаётся отдельным слоем поверх затмения: он масштабируется вместе с Луной и не мылится
  при наезде камеры (у холста затмения при наезде плотность пикселей ниже).

  CFG.eclipse.clockStars — в стадии «узел» (этап III) звёзды складываются в «03:00».
*/
window.RebisConstellation = function (stage) {
  const canvas = document.createElement('canvas');
  canvas.className = 'pr-constellation';
  canvas.setAttribute('aria-hidden', 'true');
  const P = createGLPainter(canvas) || create2DPainter(canvas);
  if (!P) return null;
  stage.append(canvas);
  const TAU = Math.PI * 2;
  let seed = 127;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const mix = (a,b,t) => a + (b-a)*t;
  function smooth(a,b,p) {
    const t = Math.max(0, Math.min(1, (p-a)/(b-a)));
    return t*t*(3-2*t);
  }
  const nodes = [[-.65,.05],[-.44,-.38],[-.1,-.21],[.16,-.6],[.56,-.27],[.38,.21],[.65,.38],[.02,.58],[-.31,.27],[-.52,.5]];
  const links = [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[5,7],[7,8],[8,9],[8,0],[2,8],[2,5],[3,5]];
  const stars = Array.from({length: 1152}, (_,i) => {
    const theta = rand()*TAU, r = Math.sqrt(rand())*.86;
    const edge = links[i%links.length], a = nodes[edge[0]], b = nodes[edge[1]];
    const s = rand(), radial = .79 * rand()**.85;
    const arm = (i%3)*TAU/3 + 5.2*radial + (rand()+rand()-1)*(.36+.23*radial);
    const orbit = i%96/96*TAU, tube = Math.floor(i/96)/12*TAU + orbit*3;
    const ray = (i%32)*TAU/32;
    const reach = .07 + .8*rand()**2*(i%4 === 0 ? 1 : .63);
    return {
      x: r*Math.cos(theta), y: r*Math.sin(theta),
      nx: mix(a[0],b[0],s), ny: mix(a[1],b[1],s),
      radial, arm, dust: (rand()+rand()-1)*(.18-.12*radial),
      cos: Math.cos(orbit*2), sin: Math.sin(orbit*2),
      base: .48+.19*Math.cos(orbit*3), height: .28*Math.sin(orbit*3),
      tubeX: Math.cos(tube), tubeY: Math.sin(tube),
      fx: reach*Math.cos(ray), fy: reach*Math.sin(ray),
      phase: rand()*TAU, size: .004 + rand()*.009
    };
  });
  for (const star of stars) {
    star.sinPhase = Math.sin(star.phase);
    star.cosPhase = Math.cos(star.phase);
  }
  // «03:00» из звёзд: цели раздаются один раз (js/clock-stars.js кладёт точки цифр в REBIS_CLOCK_POINTS)
  const CFG = (window.PENUMBRA && window.PENUMBRA.eclipse) || {};
  const clockOn = CFG.clockStars !== false && typeof window.REBIS_CLOCK_POINTS === 'function';
  if (clockOn) {
    const pts = window.REBIS_CLOCK_POINTS(stars.length);
    stars.forEach((o, i) => { o.cx = pts[i][0]; o.cy = pts[i][1]; o.cz = pts[i][2]; });
  }

  const pointer = {x:0,y:0};
  stage.addEventListener('pointermove', e => {
    pointer.x = e.clientX/innerWidth-.5;
    pointer.y = e.clientY/innerHeight-.5;
  },{passive:true});
  stage.addEventListener('pointerleave',()=>{pointer.x=pointer.y=0;});
  let px=0, py=0;
  let radius = 0, last = -1, lastSize = 0;
  function place(x,y,r,maxRadius) {
    const size = Math.ceil(2*maxRadius*Math.min(devicePixelRatio,2));
    if (canvas.width !== size || lastSize !== maxRadius) {
      lastSize = maxRadius;
      canvas.width = canvas.height = size;
      canvas.style.width = canvas.style.height = 2*maxRadius+'px';
      P.resize(size);
      last = -1;
    }
    radius = r;
    canvas.style.transform = 'translate3d('+(x-maxRadius)+'px,'+(y-maxRadius)+'px,0) scale('+(r/maxRadius)+')';
  }
  // цвет: [r, g, b] для WebGL и та же строка для Canvas 2D
  const C_LINE = [.843,.918,1,'#d7eaff'], C_WHITE = [1,1,1,'#fff'], C_WARM = [1,.855,.616,'#ffda9d'], C_COOL = [.953,.98,1,'#f3faff'], C_BLUE = [.506,.773,1,'#81c5ff'];
  function trace(a, b, alpha) {
    if (alpha < .001) return;
    P.alpha = alpha;
    P.line(a[0], a[1], b[0], b[1], C_LINE);
  }
  function draw(p,time) {
    if (!radius || (p===last && (p>=.95 || (p>=.74 && p<=.78)))) return;
    px += (pointer.x-px)*.085;
    py += (pointer.y-py)*.085;
    last = p;
    const R = canvas.width/2;
    P.begin();
    body(p, time, R);
    P.end();
  }
  function body(p, time, R) {
    P.setTransform(R,0,0,R,R,R);
    P.lineWidth = Math.max(.006,1/R);
    const map = smooth(.11,.25,p), build = smooth(.406,.535,p), launch = smooth(.78,.853,p);
    const galaxy = map*(1-build);
    const flight = smooth(.835,.95,p);
    const squeeze = smooth(.665,.74,p);
    const radiusScale = 1-squeeze+launch;
    if (squeeze>0) {
      const r = .085 + .14*(1-squeeze) + .62*launch;
      P.alpha=squeeze*(1-flight);
      P.sprite(0,-r,-r,2*r,2*r);
      P.circle(0,0,.009+.04*launch,C_WHITE);
      if (radiusScale<=0) return;
    }
    if (flight>=1) return;
    const turn = time*.19 + p*7;
    const tilt = .87+.2*Math.sin(time*.28+p*5)+py*.28;
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const axis = -.48+px*.35+.23*Math.cos(time*.22+p*9), cx = Math.cos(axis), sx = Math.sin(axis);
    const tubeC = Math.cos(time*.45), tubeS = Math.sin(time*.45);
    const angle = time*.36 + p*6, ca = Math.cos(angle), sa = Math.sin(angle);
    const drift = smooth(0,.15,p);
    P.save();
    P.scale(radiusScale,radiusScale);
    P.rotate(squeeze*(1-launch)*1.6);
    P.translate(px*.11*(1-map),py*.11*(1-map));
    P.scale(1+flight*.09,1+flight*.09);
    P.rotate((flight-.5)*launch*.27);
    if (galaxy > 0) {
      P.save();
      P.rotate(axis);
      P.scale(1,ct);
      P.alpha = galaxy;
      P.sprite(2,-.96,-.96,1.92,1.92);
      P.sprite(1,-.46,-.46,.92,.92);
      P.restore();
    }
    for (const [i,j] of links) trace(nodes[i],nodes[j], (1-map)*(.28+.5*drift));
    if (launch > 0) {
      P.alpha = launch*(1-flight);
      P.glow(.68,.7);
      for (let k=0;k<8;k++) {
        const a = k*TAU/8, r = k%2 ? .38 : .78;
        trace([0,0],[r*Math.cos(a),r*Math.sin(a)],launch*.75*(1-flight));
      }
    }
    P.comp = 'lighter';
    const sw=Math.sin(time*.28), cw=Math.cos(time*.28);
    const sp=Math.sin(time*1.6), cp=Math.cos(time*1.6);
    // «03:00»: цифры медленно поворачиваются в глубину, курсор слегка наклоняет их
    const yaw = .32*Math.sin(time*.23) + px*.5, ys = Math.sin(yaw), yc = Math.cos(yaw);
    const pitch = .12*Math.sin(time*.17+1.3) + py*.3, ps = Math.sin(pitch), pc = Math.cos(pitch);
    for (let i=0; i<stars.length; i++) {
      const o = stars[i];
      const gather = i%5 === 0 ? drift : 0;
      let x = mix(o.x,o.nx,gather), y = mix(o.y,o.ny,gather), z = 0;
      if (map<1) {
        const depth = o.sinPhase;
        x += (px*.12+.022*(sw*o.cosPhase+cw*o.sinPhase))*depth;
        y += (py*.12+.022*(cw*o.cosPhase-sw*o.sinPhase))*depth;
      }
      if (galaxy > 0 && build < 1) {
        const a = o.arm + turn + .36*Math.sin(time*.41+o.radial*5);
        const X = o.radial*Math.cos(a), Y = o.radial*Math.sin(a);
        const h = Y*ct-o.dust*st;
        z = Y*st+o.dust*ct;
        const perspective = 1/(1-.28*z);
        x = mix(x,(X*cx-h*sx)*perspective,map);
        y = mix(y,(X*sx+h*cx)*perspective,map);
      }
      if (build > 0 && launch < 1) {
        let X, Y, depth;
        if (clockOn) {
          // точки цифр в плоскости, поворот по двум осям, лёгкое «дыхание» глубины у каждой звезды
          const lz = o.cz + .02*Math.sin(time*.9+o.phase);
          const x1 = o.cx*yc + lz*ys, z1 = -o.cx*ys + lz*yc;
          const y1 = o.cy*pc - z1*ps;
          depth = o.cy*ps + z1*pc;
          const scale = 1/(1-.36*depth);
          X = x1*scale; Y = y1*scale;
        } else {
          // Trefoil knot, sampled as twelve fine strands, with a rotating depth axis.
          const r = o.base+.09*(o.tubeX*tubeC-o.tubeY*tubeS);
          const KX = r*o.cos, KY = r*o.sin, KZ = o.height+.09*(o.tubeY*tubeC+o.tubeX*tubeS);
          depth = KY*sa + KZ*ca;
          const scale = 1/(1-.36*depth);
          X = KX*scale; Y = (KY*ca-KZ*sa)*scale;
        }
        z = mix(z,depth,build);
        x = mix(x,X,build);
        y = mix(y,Y,build);
      }
      x = mix(x,o.fx,launch); y = mix(y,o.fy,launch);
      const pulse = o.sinPhase*cp + o.cosPhase*sp;
      const size = o.size*(1+map*(1-launch)*(.55+z*.8));
      const brightness = (1-flight)*Math.min(1,Math.max(.06,mix(.32+.2*pulse,.74+z*.57+.12*pulse,map)));
      if (map > 0 && i%5 === 0) {
        const extent = size*(3.4+1.1*pulse);
        P.alpha = brightness*map*.65;
        P.sprite(0,x-extent,y-extent,extent*2,extent*2);
      }
      P.alpha = brightness;
      const color = galaxy > .45 && o.radial < .28 && i%2 ? C_WARM : i%4 ? C_COOL : C_BLUE;
      if (size*R > 2.2) P.circle(x,y,size*.56,color);
      else P.rect(x-size/2,y-size/2,size,size,color);
    }
    P.restore();
    nodes.forEach(([x,y],i) => {
      const a = (1-map)*(.5+.5*smooth(0,.15,p+.08-i*.012));
      P.alpha = a;
      P.circle(x,y,.019,C_WHITE);
      if (i%3===0) {
        trace([x-.065,y],[x+.065,y],a);
        trace([x,y-.065],[x,y+.065],a);
      }
    });
  }
  return {place,draw};

  // ---------- спрайты: ореол звезды, ядро и дымка галактики (рисуются один раз) ----------
  function sprite(stops) {
    const el = document.createElement('canvas');
    el.width = el.height = 192;
    const g = el.getContext('2d'), gradient = g.createRadialGradient(96,96,0,96,96,96);
    for (const [at,color] of stops) gradient.addColorStop(at,color);
    g.fillStyle = gradient;
    g.fillRect(0,0,192,192);
    return el;
  }
  function sprites() {
    return [
      sprite([[0,'#fff'],[.11,'#ebf7ffcc'],[.28,'#88bdff66'],[1,'#426cff00']]),               // 0 — ореол
      sprite([[0,'#fff'],[.055,'#fff6d8'],[.16,'#ffc17eaa'],[.43,'#ff934538'],[1,'#ff754400']]), // 1 — ядро
      sprite([[0,'#c7e9ffad'],[.3,'#628bff55'],[1,'#2932cc00']])                                // 2 — дымка
    ];
  }

  // ---------- исполнитель на Canvas 2D (запасной) ----------
  function create2DPainter(cv) {
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    const spr = sprites();
    let launchGlow = null;
    return {
      resize() {},
      begin() { ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,cv.width,cv.height); ctx.strokeStyle = '#d7eaff'; },
      end() {},
      set alpha(a) { ctx.globalAlpha = a; },
      set comp(c) { ctx.globalCompositeOperation = c; },
      set lineWidth(w) { ctx.lineWidth = w; },
      setTransform(a,b,c,d,e,f) { ctx.setTransform(a,b,c,d,e,f); },
      save() { ctx.save(); }, restore() { ctx.restore(); },
      scale(x,y) { ctx.scale(x,y); }, rotate(t) { ctx.rotate(t); }, translate(x,y) { ctx.translate(x,y); },
      sprite(k,x,y,w,h) { ctx.drawImage(spr[k],x,y,w,h); },
      circle(x,y,r,c) { ctx.fillStyle = c[3]; ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill(); },
      rect(x,y,w,h,c) { ctx.fillStyle = c[3]; ctx.fillRect(x,y,w,h); },
      line(x0,y0,x1,y1) { ctx.beginPath(); ctx.lineTo(x0,y0); ctx.lineTo(x1,y1); ctx.stroke(); },
      glow(r, half) {
        if (!launchGlow) {
          launchGlow = ctx.createRadialGradient(0,0,0,0,0,r);
          launchGlow.addColorStop(0,'#fff'); launchGlow.addColorStop(.13,'#bde6ff');
          launchGlow.addColorStop(.45,'#367cd264'); launchGlow.addColorStop(1,'#3064ff00');
        }
        ctx.fillStyle = launchGlow; ctx.fillRect(-half,-half,2*half,2*half);
      }
    };
  }

  // ---------- исполнитель на WebGL2 ----------
  function createGLPainter(cv) {
    const gl = cv.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, depth: false, stencil: false });
    if (!gl) return null;
    const VS = `#version 300 es
      in vec2 aCorner;
      in vec2 iC; in vec2 iU; in vec2 iV; in vec4 iCol; in float iKind;
      uniform vec2 uRes;
      out vec2 vL; out vec2 vLen; out vec4 vCol; flat out int vKind;
      void main(){
        float lu = length(iU), lv = length(iV);
        int k = int(iKind + .5);
        // у сплошных фигур квад шире на пиксель — под сглаженный край; спрайты и свечение рисуются в своих границах
        vec2 m = k >= 2 ? vec2(1.) : vec2(1. + 1. / max(lu, 1e-3), 1. + 1. / max(lv, 1e-3));
        vec2 l = aCorner * m;
        vec2 p = iC + iU * l.x + iV * l.y;
        vL = l; vLen = vec2(lu, lv); vCol = iCol; vKind = k;
        vec2 c = p / uRes * 2. - 1.;
        gl_Position = vec4(c.x, -c.y, 0., 1.);
      }`;
    const FS = `#version 300 es
      precision highp float;
      in vec2 vL; in vec2 vLen; in vec4 vCol; flat in int vKind;
      uniform sampler2D uSpr;
      out vec4 o;
      // доля пикселя, накрытая отрезком [-h, h] (коробочный фильтр в 1 px): точно и для фигур тоньше пикселя
      float cover(float x, float h){ return clamp(min(h, x + .5) - max(-h, x - .5), 0., 1.); }
      void main(){
        if (vKind == 0) { o = vCol * cover(vL.x * vLen.x, vLen.x) * cover(vL.y * vLen.y, vLen.y); return; }
        if (vKind == 1) { float d = length(vL) * vLen.x; o = vCol * clamp(vLen.x - d + .5, 0., 1.); return; }
        if (vKind <= 4) {
          vec2 uv = vL * .5 + .5;
          uv.x = (clamp(uv.x, .003, .997) + float(vKind - 2)) / 3.;
          o = texture(uSpr, uv) * vCol.a; return;
        }
        // свечение запуска: радиальный градиент радиуса r внутри квадрата half (как fillRect с градиентом)
        float t = length(vL) * vCol.r;
        vec4 c0 = vec4(1.), c1 = vec4(.741,.902,1.,1.), c2 = vec4(.212,.486,.824,.392), c3 = vec4(.188,.392,1.,0.);
        vec4 g = t < .13 ? mix(c0, c1, t / .13) : t < .45 ? mix(c1, c2, (t - .13) / .32) : mix(c2, c3, clamp((t - .45) / .55, 0., 1.));
        o = vec4(g.rgb * g.a, g.a) * vCol.a;
      }`;
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { console.warn('Rebis constellation', gl.getShaderInfoLog(sh)); return null; }
      gl.attachShader(prog, sh); gl.deleteShader(sh);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('Rebis constellation', gl.getProgramInfoLog(prog)); return null; }
    const U = { res: gl.getUniformLocation(prog, 'uRes'), spr: gl.getUniformLocation(prog, 'uSpr') };
    const A = ['aCorner', 'iC', 'iU', 'iV', 'iCol', 'iKind'].map((n) => gl.getAttribLocation(prog, n));
    const STRIDE = 11, MAX = 1152 * 2 + 128;
    const data = new Float32Array(MAX * STRIDE);
    let vao, corners, inst, tex, lost = false, size = 0;
    function init() {
      vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      corners = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, corners);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(A[0]);
      gl.vertexAttribPointer(A[0], 2, gl.FLOAT, false, 0, 0);
      inst = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
      for (let k = 1; k < A.length; k++) { gl.enableVertexAttribArray(A[k]); gl.vertexAttribDivisor(A[k], 1); }
      // три спрайта в одну строку атласа
      const atlas = document.createElement('canvas');
      atlas.width = 576; atlas.height = 192;
      const g = atlas.getContext('2d');
      sprites().forEach((s, k) => g.drawImage(s, k * 192, 0));
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    init();
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
    cv.addEventListener('webglcontextrestored', () => { lost = false; init(); });

    // текущее преобразование как у Canvas 2D: x' = a·x + c·y + e, y' = b·x + d·y + f
    let m = [1,0,0,1,0,0], alpha = 1, comp = 0, lw = 1, n = 0;
    const stack = [], runs = [];
    const lin = (x, y) => [m[0]*x + m[2]*y, m[1]*x + m[3]*y];
    // один экземпляр: центр, две полуоси (уже с текущим преобразованием), цвет с умноженной альфой, вид
    function push(cx, cy, ux, uy, vx, vy, r, g, b, a, kind) {
      if (n >= MAX || a <= 0) return;
      const pc = lin(cx, cy), pu = lin(ux, uy), pv = lin(vx, vy);
      const o = n * STRIDE;
      data[o] = pc[0] + m[4]; data[o+1] = pc[1] + m[5];
      data[o+2] = pu[0]; data[o+3] = pu[1]; data[o+4] = pv[0]; data[o+5] = pv[1];
      data[o+6] = r; data[o+7] = g; data[o+8] = b; data[o+9] = a;
      data[o+10] = kind;
      const run = runs[runs.length - 1];
      if (run && run.comp === comp) run.count++; else runs.push({ comp, start: n, count: 1 });
      n++;
    }
    return {
      resize(s) { size = s; },
      begin() { m = [1,0,0,1,0,0]; alpha = 1; comp = 0; n = 0; runs.length = 0; stack.length = 0; },
      end() {
        if (lost || !size) return;
        gl.viewport(0, 0, size, size);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (!n) return;
        gl.useProgram(prog);
        gl.uniform2f(U.res, size, size);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(U.spr, 0);
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, inst);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * STRIDE);
        gl.enable(gl.BLEND);
        for (const r of runs) {
          // source-over и lighter для заранее умноженной альфы
          gl.blendFunc(gl.ONE, r.comp ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
          const base = r.start * STRIDE * 4;
          gl.vertexAttribPointer(A[1], 2, gl.FLOAT, false, STRIDE * 4, base);
          gl.vertexAttribPointer(A[2], 2, gl.FLOAT, false, STRIDE * 4, base + 8);
          gl.vertexAttribPointer(A[3], 2, gl.FLOAT, false, STRIDE * 4, base + 16);
          gl.vertexAttribPointer(A[4], 4, gl.FLOAT, false, STRIDE * 4, base + 24);
          gl.vertexAttribPointer(A[5], 1, gl.FLOAT, false, STRIDE * 4, base + 40);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, r.count);
        }
        gl.disable(gl.BLEND);
      },
      set alpha(a) { alpha = a; },
      set comp(c) { comp = c === 'lighter' ? 1 : 0; },
      set lineWidth(w) { lw = w; },
      setTransform(a,b,c,d,e,f) { m = [a,b,c,d,e,f]; },
      save() { stack.push([m.slice(), alpha, comp]); },
      restore() { const s = stack.pop(); if (s) [m, alpha, comp] = s; },
      scale(x, y) { m[0]*=x; m[1]*=x; m[2]*=y; m[3]*=y; },
      rotate(t) {
        const c = Math.cos(t), s = Math.sin(t), [a, b, cc, d] = m;
        m[0] = a*c + cc*s; m[1] = b*c + d*s; m[2] = -a*s + cc*c; m[3] = -b*s + d*c;
      },
      translate(x, y) { m[4] += m[0]*x + m[2]*y; m[5] += m[1]*x + m[3]*y; },
      sprite(k, x, y, w, h) { push(x + w/2, y + h/2, w/2, 0, 0, h/2, 0, 0, 0, alpha, 2 + k); },
      circle(x, y, r, c) { push(x, y, r, 0, 0, r, c[0]*alpha, c[1]*alpha, c[2]*alpha, alpha, 1); },
      rect(x, y, w, h, c) { push(x + w/2, y + h/2, w/2, 0, 0, h/2, c[0]*alpha, c[1]*alpha, c[2]*alpha, alpha, 0); },
      line(x0, y0, x1, y1, c) {
        const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
        const hw = lw / 2;
        push((x0 + x1)/2, (y0 + y1)/2, dx/2, dy/2, -dy/len*hw, dx/len*hw, c[0]*alpha, c[1]*alpha, c[2]*alpha, alpha, 0);
      },
      // свечение запуска: в «красном» канале едет масштаб half / r, шейдер сам строит градиент
      glow(r, half) { push(0, 0, half, 0, 0, half, half / r, 0, 0, alpha, 5); }
    };
  }
};
