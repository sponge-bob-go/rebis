/*
  Rebis — первый экран.
  Сцена рисуется в WebGL2:
  — фото: бумага, большое слово, вырезанные портреты с мягкой тенью;
  — мозаика: там, где прошёл курсор, лица собраны из плиток — кусочков наших сайтов
    (атлас img/atlas.webp: 256 плиток, отсортированы по яркости). Крупные плитки на фоне,
    мелкие на лицах; цвет плитки подгоняется под цвет лица, сама плитка остаётся видна;
  — край мозаики: плитки вырастают из точек, по кромке — мягкий радужный перелив.
  Экономия: рисуем только когда что-то меняется, разрешение подстраивается под скорость
  устройства, маленькая копия маски читается асинхронно (без остановки видеокарты).
*/
(() => {
  'use strict';
  const root = document.documentElement;
  const RM = root.classList.contains('rm');
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  const canvas = $('#gl');
  const stage = $('#stage');
  const heroEl = $('.hero');
  const loader = $('#loader');
  const lenis = window.lenis || null;

  // плитки-иконки в загрузчике и в подписи справа
  const tileBg = (k) => `${(k % 16) / 15 * 100}% ${Math.floor(k / 16) / 15 * 100}%`;
  const ldGrid = $('#ld-grid');
  const ldTiles = [];
  if (ldGrid) {
    const pool = [...Array(256).keys()].filter((k) => k > 40 && k < 236).sort(() => Math.random() - 0.5);
    for (let i = 0; i < 24; i++) { const e = document.createElement('i'); e.style.backgroundPosition = tileBg(pool[i]); ldGrid.appendChild(e); ldTiles.push(e); }
  }
  const hmIco = $('#hm-ico');
  if (hmIco) for (const k of [60, 130, 200, 95, 170, 30, 220, 150, 110]) { const e = document.createElement('i'); e.style.backgroundPosition = tileBg(k); hmIco.appendChild(e); }

  // ---------- Контекст ----------
  const gl = RM ? null : canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
  if (!gl) { root.classList.add('no-gl'); finishLoaderStatic(); return; }
  const floatFB = !!gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('OES_texture_float_linear');

  const VS = `#version 300 es
  in vec2 aPos; out vec2 vUv;
  void main(){ vUv = aPos*.5+.5; gl_Position = vec4(aPos,0.,1.); }`;

  const NOISE = `
  vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;}
  vec4 mod289(vec4 x){return x-floor(x*(1./289.))*289.;}
  vec4 permute(vec4 x){return mod289(((x*34.)+1.)*x);}
  vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-.85373472095314*r;}
  float snoise(vec3 v){
    const vec2 C=vec2(1./6.,1./3.); const vec4 D=vec4(0.,.5,1.,2.);
    vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
    vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
    vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
    i=mod289(i);
    vec4 p=permute(permute(permute(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
    float n_=.142857142857; vec3 ns=n_*D.wyz-D.xzx;
    vec4 j=p-49.*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.*x_);
    vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.-abs(x)-abs(y);
    vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
    vec4 s0=floor(b0)*2.+1.; vec4 s1=floor(b1)*2.+1.; vec4 sh=-step(h,vec4(0.));
    vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
    vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
    vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
    p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
    vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.); m=m*m;
    return 42.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
  }`;

  // След курсора: затухание + новый мазок отрезком (маска в 1/4 разрешения)
  const FS_MASK = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 o;
  uniform sampler2D uPrev; uniform vec2 uA; uniform vec2 uB; uniform float uRad; uniform float uStr;
  uniform float uDecay; uniform float uSub; uniform float uAspect; uniform float uTime;
  ${NOISE}
  float seg(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-7),0.,1.); return length(pa-ba*h); }
  void main(){
    float prev=texture(uPrev, vUv).r;
    prev=max(prev*uDecay-uSub,0.);
    vec2 asp=vec2(uAspect,1.);
    float d=seg(vUv*asp, uA*asp, uB*asp);
    float s=0.;
    if(d<uRad*1.5){ float wob=1.+.3*snoise(vec3(vUv*6.,uTime*.5)); s=smoothstep(uRad*wob, uRad*.5, d)*uStr; }
    o=vec4(clamp(prev + s*(1.-prev*.5),0.,1.),0.,0.,1.);
  }`;

  const FS_SCENE = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 o;
  uniform vec2 uView; uniform float uDpr; uniform float uTime;
  uniform sampler2D uMask; uniform sampler2D uS; uniform sampler2D uB; uniform sampler2D uW; uniform sampler2D uAt;
  uniform vec4 uRS; uniform vec4 uRB; uniform vec4 uRW;
  uniform vec4 uEye;            // x глаз Сергея, x глаз Богдана, линия глаз, масштаб
  uniform vec2 uSun;            // откуда падает мягкая тень
  uniform vec3 uHold;           // зажатая кнопка: центр, радиус
  uniform vec2 uAll;            // вся сцена мозаикой: x — сила, y — режим (0 снизу вверх, 1 россыпью)
  uniform float uCell;          // размер ячейки, css px
  uniform float uWordIn;
  uniform float uFade;          // уход в темноту в конце скролла

  float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }

  // side: -1 Сергей, +1 Богдан. За внешним краем кадра плечо продолжается с наклоном
  vec2 frameUv(vec4 r, vec2 p, float side, out float ext){
    vec2 uv=(p-r.xy)/r.zw; ext=0.;
    float dx = side<0. ? -uv.x : uv.x-1.;
    if(dx>0.){ ext=dx; uv.x = side<0. ? .003 : .997; uv.y -= dx*.42; }
    return uv;
  }
  vec4 tex(sampler2D t, vec4 r, vec2 p, float lod, float side){
    float ext; vec2 uv=frameUv(r,p,side,ext);
    if(uv.y>1.) return vec4(0.,0.,0.,1.);
    if(uv.y<0.||uv.x<0.||uv.x>1.) return vec4(0.);
    return textureLod(t, uv, ext>0. ? max(lod,2.5) : lod);
  }
  float seamK(vec2 p){ float x=(uEye.x+uEye.y)*.5, w=max(uView.x*.012,10.); return smoothstep(x-w,x+w,p.x); }
  vec4 pair(vec4 s, vec4 b, float k){
    float as=s.a*(1.-k*b.a), ab=b.a*(1.-(1.-k)*s.a);
    float t=as+ab;
    vec3 c=t>1e-4 ? (s.rgb*as+b.rgb*ab)/t : vec3(0.);
    return vec4(c, clamp(t,0.,1.));
  }
  vec4 people(vec2 p, float lod){ return pair(tex(uS,uRS,p,lod,-1.), tex(uB,uRB,p,lod,1.), seamK(p)); }
  vec3 film(float t){ return .55+.45*cos(6.2831*(t+vec3(0.,.33,.67))); }
  // слово: R — заливка, G — контур, B — номер буквы.
  // Буквы появляются по очереди: тонкий контур прорисовывается снизу вверх,
  // затем букву заполняют чернила с радужной кромкой, и она чуть поднимается на место.
  // Возвращает: x — заливка, y — контур, z — кромка чернил, w — доля незалитого (контур виден на бумаге)
  vec4 wordAt(vec2 p){
    vec2 uv=(p-uRW.xy)/uRW.zw;
    if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.) return vec4(0.);
    if(uWordIn>=1.){ vec4 t=texture(uW, uv); return vec4(t.r, t.g, 0., 0.); }
    float li=floor(texture(uW, vec2(uv.x,.5)).b*8.);
    float k=clamp((uWordIn - li*.075)/.475, 0., 1.);
    float e=1.-pow(1.-k,3.);
    vec2 q=vec2(uv.x, uv.y - (1.-e)*.18);
    if(q.y<0.) return vec4(0.);
    vec4 t=texture(uW, q);
    float up=1.-q.y;                                  // 0 у основания буквы, 1 у верха
    float o=smoothstep(0.,.5,k)*1.15;
    float line=t.g*smoothstep(o, o-.06, up);
    float f=smoothstep(.32,1.,k);
    float fy=f*1.12 + sin(uv.x*46.+uTime*2.2)*.018*(1.-f)*step(.001,f);
    float fill=t.r*smoothstep(fy, fy-.05, up);
    float front=t.r*exp(-abs(up-fy)*34.)*step(.001,f)*(1.-f);
    return vec4(fill, line, front, 1.-f);
  }
  vec3 dayAt(vec2 p){
    vec3 c=vec3(.957,.957,.949);
    vec2 dir = normalize(vec2(uView.x*.5, uView.y*.42) - uSun + vec2(1e-3));
    float far = clamp(length(vec2(uView.x*.5, uView.y*.42)-uSun)/uView.y, .15, 1.);
    float sh = people(p - dir*(22.+40.*far), 5.5).a;
    vec4 w=wordAt(p);
    c=mix(c, vec3(.086), max(w.x, w.y*w.w*.85));
    c=mix(c, film(p.x/uView.x*1.6 + uTime*.25)*vec3(.95,.97,1.), clamp(w.z*.7,0.,1.));
    c*=1.-sh*.14;
    vec4 pr=people(p, 0.);
    return mix(c, pr.rgb, pr.a);
  }
  float lum(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
  float revealAt(vec2 c, float h){
    float m=texture(uMask, vec2(c.x/uView.x, 1.-c.y/uView.y)).r;
    m=max(m, smoothstep(uHold.z+uCell*2., uHold.z-uCell*2., length(c-uHold.xy)));
    float sweep = uAll.y<.5 ? 1.-c.y/uView.y : length(c/uView-vec2(.5,.45))*1.3;
    float g = .62*sweep + .38*h;
    m=max(m, smoothstep(g, g+.3, uAll.x*1.3));
    return m;
  }
  float sdBox(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }

  void main(){
    vec2 p=vec2(gl_FragCoord.x/uDpr, uView.y-gl_FragCoord.y/uDpr);
    float cs=uCell;
    vec2 c1=floor(p/cs);
    // быстрый выход: вокруг нет ни следа, ни кнопки, ни общей мозаики
    vec2 b2=floor(c1/4.), b2c=(b2*4.+2.)*cs;
    float hb=hash(b2+.37);
    float pre=max(revealAt(b2c,hb), revealAt((c1+.5)*cs, 0.));
    vec3 day=dayAt(p);
    vec3 col=day;
    if(pre>.002){
      // выбираем размер плитки: 4×4 на пустом фоне, 2×2 на ровных местах, 1×1 на лицах
      float size=1.; vec2 tc=(c1+.5)*cs;
      float aBig=0.;
      for(int i=0;i<5;i++){ vec2 o=i==0?vec2(0.):vec2(i<3?-1.:1., (i==1||i==3)?-1.:1.)*1.7*cs; aBig=max(aBig, people(b2c+o, 5.).a); }
      if(aBig<.03 && hb>.28){ size=4.; tc=b2c; }
      else {
        vec2 b1=floor(c1/2.), b1c=(b1*2.+1.)*cs;
        float lodC=log2(cs*2.*float(textureSize(uS,0).x)/uRS.z);
        float lmin=9., lmax=-9., amin=9., amax=0.;
        for(int i=0;i<4;i++){
          vec2 o=vec2(i==0||i==2?-.5:.5, i<2?-.5:.5)*cs;
          vec4 q=people(b1c+o, lodC);
          float l=lum(q.rgb); lmin=min(lmin,l); lmax=max(lmax,l); amin=min(amin,q.a); amax=max(amax,q.a);
        }
        float h1=hash(b1+.71);
        if((amin>.97 && lmax-lmin<.05 && h1>.35) || (amax<.03 && h1>.3)){ size=2.; tc=b1c; }
      }
      float tsz=size*cs;
      float h=hash(tc*.013+.5), h2=hash(tc*.021+1.3);
      float v=revealAt(tc, h);
      // плитка растёт из точки, с небольшим разбросом по времени
      float s=clamp((v-h2*.22)/.55, 0., 1.);
      s=s*s*(3.-2.*s);
      if(s>.001){
        float texScale=float(textureSize(uS,0).x)/uRS.z;
        vec4 T=people(tc, log2(tsz*texScale)+.3);
        float person=smoothstep(.25,.85,T.a);
        float L=lum(T.rgb);
        float idx = person>.5 ? clamp(floor(L*255.+(h-.5)*14.),0.,255.) : floor(h2*256.);
        vec2 tile=vec2(mod(idx,16.), floor(idx/16.));
        vec2 loc=(p-(tc-tsz*.5))/tsz;                     // 0..1 внутри плитки
        float px=tsz*uDpr;
        float lod=max(0., log2(128./px));
        vec3 X=textureLod(uAt, (tile+clamp(loc,.002,.998))/16., lod).rgb;
        vec3 M=textureLod(uAt, (tile+.5)/16., 7.).rgb;
        // цвет лица берём из фото внутри плитки (чуть размытого), плитка ложится фактурой
        vec4 Pl=people(p, log2(tsz*texScale/5.));
        // на лице плитка даёт только светотень (без чужих оттенков), цвет остаётся живым
        float dl=lum(X-M);
        vec3 face=clamp(mix(T.rgb, Pl.rgb, .86) * (1.+dl*.9) + (X-M)*.08, 0., 1.);
        vec3 bg=X*(.16+.24*h2) + vec3(.012,.013,.017);
        vec3 tcol=mix(bg, face, person);
        // контур слова поверх фона мозаики
        vec4 w=wordAt(p);
        tcol=mix(tcol, vec3(.86,.88,.94), w.y*.85*(1.-person));
        // плитка-квадрат со скруглением и швом в 1 px
        float g=.5/uDpr+.25;
        float half_=.5*tsz*s - g;
        float d=sdBox(p-tc, vec2(half_), min(3., tsz*.12));
        float inside=clamp(.5-d*uDpr, 0., 1.);
        vec3 grout=vec3(.03,.032,.04);
        vec3 under=mix(day, grout, smoothstep(.55,1.,v));
        col=mix(under, tcol, inside);
        // мягкий радужный перелив на кромке растущих плиток
        float edge=exp(-abs(d)*uDpr*.9)*4.*s*(1.-s)*(1.-smoothstep(.0,1.5,d));
        vec3 iri=film(h*.7 + v*.9 + uTime*.07 + p.x/uView.x*.35);
        col+=iri*edge*.32;
      }
    }
    col*=1.-uFade;
    col+=(hash(p+fract(uTime*7.))-.5)*.018;
    o=vec4(col,1.);
  }`;

  // уменьшенная копия маски для подписей
  const FS_DOWN = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 o;
  uniform sampler2D uMask; uniform vec2 uView; uniform vec3 uHold; uniform float uAll;
  void main(){
    float m=texture(uMask,vUv).r;
    vec2 p=vec2(vUv.x*uView.x,(1.-vUv.y)*uView.y);
    m=max(m, smoothstep(uHold.z+40., uHold.z-40., length(p-uHold.xy)));
    m=max(m, uAll);
    o=vec4(m,0.,0.,1.);
  }`;

  function shader(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); throw new Error('shader'); }
    return s;
  }
  function program(fs) {
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, VS)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(p)); throw new Error('link'); }
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
    return { p, u };
  }
  let P;
  try { P = { mask: program(FS_MASK), scene: program(FS_SCENE), down: program(FS_DOWN) }; }
  catch (e) { root.classList.add('no-gl'); finishLoaderStatic(); return; }

  const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  // ---------- Текстуры и буферы ----------
  function makeTex(w, h, opts = {}) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    const f = opts.float && floatFB;
    gl.texImage2D(gl.TEXTURE_2D, 0, f ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, f ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function makeFB(w, h, opts) {
    const tex = makeTex(w, h, opts); const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fb, w, h };
  }
  function imgTex(img) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  let W = 0, H = 0, DPR = 1, quality = 1, mask = [null, null], down = null, maskW = 0, maskH = 0;
  const DW = 48, DH = 30; const downPx = new Uint8Array(DW * DH * 4);
  let texS, texB, texW, texA, wordCanvas;

  // ---------- Раскладка ----------
  const L = { S: [0, 0, 0, 0], B: [0, 0, 0, 0], Wd: [0, 0, 0, 0], baseS: null, baseB: null, mobile: false, cell: 18 };
  // Точки глаз в кадрах (доля ширины и высоты): середина между зрачками
  const EYE = { S: { x: 0.502, y: 0.330, d: 0.172 }, B: { x: 0.511, y: 0.366, d: 0.170 } };
  function layout() {
    const land = W / H > 0.9;
    L.mobile = !land;
    const F = land ? Math.min(H * 1.04, W * 0.68) : Math.max(H * 0.7, Math.min(H * 0.72, W * 1.6));
    const wS = F * 0.75, wB = wS * (EYE.S.d / EYE.B.d);
    const eyeY = land ? H * 0.46 : H * 0.6;
    const gap = land ? wS * 0.47 : W * 0.25;
    L.baseS = { ex: W / 2 - gap, ey: eyeY, w: wS, h: wS / 0.75, fx: EYE.S.x, fy: EYE.S.y };
    L.baseB = { ex: W / 2 + gap, ey: eyeY, w: wB, h: wB / 0.75, fx: EYE.B.x, fy: EYE.B.y };
    L.F = F; L.eyeY = eyeY;
    // ячейка: на лице помещается ~19 плиток по ширине
    L.cell = Math.round(clamp(wS * 0.43 / 19, 10, 22));
    buildWord(land);
  }

  function buildWord(land) {
    const target = W * (land ? 0.94 : 0.92);
    const c = wordCanvas || (wordCanvas = document.createElement('canvas'));
    const ctx = c.getContext('2d');
    const word = 'REBIS';
    let fs = 100;
    ctx.font = `400 ${fs}px "Bodoni Moda"`;
    const track = 0.012;
    const measure = () => { let w = 0; for (const ch of word) w += ctx.measureText(ch).width; return w + track * fs * (word.length - 1); };
    fs = fs * target / measure();
    ctx.font = `400 ${fs}px "Bodoni Moda"`;
    const cap = ctx.measureText('P').actualBoundingBoxAscent;
    const ww = measure();
    const pad = Math.ceil(fs * 0.06);
    const cw = Math.ceil(ww + pad * 2), ch = Math.ceil(cap + pad * 2);
    const k = Math.min(2, gl.getParameter(gl.MAX_TEXTURE_SIZE) / cw);
    c.width = Math.ceil(cw * k); c.height = Math.ceil(ch * k);
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.font = `400 ${fs}px "Bodoni Moda"`;
    ctx.textBaseline = 'alphabetic';
    // B — номер буквы (полосы на всю высоту), R — заливка, G — контур
    let x = pad;
    [...word].forEach((chr, i) => {
      const w = ctx.measureText(chr).width + track * fs;
      const x0 = i === 0 ? 0 : x - track * fs * 0.5, x1 = i === word.length - 1 ? cw : x + w - track * fs * 0.5;
      // шейдер читает номер буквы как слот 0…7 и задерживает по нему появление: растягиваем буквы на все 8 слотов
      const slot = word.length > 1 ? Math.round(i * 7 / (word.length - 1)) : 0;
      ctx.fillStyle = `rgb(0,0,${Math.round((slot + 0.5) / 8 * 255)})`;
      ctx.fillRect(x0, 0, x1 - x0, ch);
      x += w;
    });
    ctx.globalCompositeOperation = 'lighter';
    x = pad;
    ctx.fillStyle = 'rgb(255,0,0)';
    for (const chr of word) { ctx.fillText(chr, x, pad + cap); x += ctx.measureText(chr).width + track * fs; }
    // Укрепляем тонкие штрихи Bodoni в канале заливки до уменьшения текстуры.
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgb(255,0,0)';
    ctx.lineWidth = Math.max(1.15, fs * 0.006);
    x = pad;
    for (const chr of word) {
      ctx.strokeText(chr, x, pad + cap);
      x += ctx.measureText(chr).width + track * fs;
    }
    ctx.strokeStyle = 'rgb(0,255,0)'; ctx.lineWidth = Math.max(1, fs * 0.006);
    x = pad;
    for (const chr of word) { ctx.strokeText(chr, x, pad + cap); x += ctx.measureText(chr).width + track * fs; }
    ctx.globalCompositeOperation = 'source-over';
    if (!texW) texW = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texW);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const top = land ? H * 0.1 : H * 0.2;
    L.word = { x: (W - cw) / 2, y: top - pad, w: cw, h: ch };
  }

  let mob = false;
  function setCanvasSize() {
    const d = DPR * quality;
    const cw = Math.round(W * d), ch = Math.round(H * d);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  }
  function resize() {
    const r = stage.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    mob = matchMedia('(max-width: 820px)').matches;
    DPR = Math.min(window.devicePixelRatio || 1, mob ? 1.5 : 2);
    setCanvasSize();
    const mw = Math.max(120, Math.round(W / 4)), mh = Math.max(80, Math.round(H / 4));
    if (mw !== maskW || mh !== maskH) {
      maskW = mw; maskH = mh;
      mask = [makeFB(mw, mh, { float: true }), makeFB(mw, mh, { float: true })];
      for (const m of mask) { gl.bindFramebuffer(gl.FRAMEBUFFER, m.fb); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
      if (!down) down = makeFB(DW, DH, {});
    }
    if (fontsReady) layout();
    dirty = 2;
  }

  // ---------- Ввод ----------
  const ptr = { x: -9999, y: -9999, px: -9999, py: -9999, has: false, lastMove: -1e9, down: false, inside: false, touched: false };
  const ghost = { t: 0, until: 0 };
  let touch = false;
  const cursorEl = $('#cursor'), curL = $('#cur-l');
  function localPos(e) { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  stage.addEventListener('pointermove', (e) => {
    touch = e.pointerType === 'touch';
    const [x, y] = localPos(e);
    if (!ptr.has) { ptr.px = x; ptr.py = y; }
    ptr.x = x; ptr.y = y; ptr.has = true; ptr.inside = true; ptr.lastMove = now; ptr.touched = true;
    // курсор ведёт js/cursor.js
    wake();
  }, { passive: true });
  stage.addEventListener('pointerleave', () => { ptr.inside = false; wake(); });
  stage.addEventListener('pointerdown', (e) => {
    const [x, y] = localPos(e); ptr.x = ptr.px = x; ptr.y = ptr.py = y; ptr.has = true; ptr.lastMove = now; ptr.touched = true;
    if (e.pointerType !== 'touch') { ptr.down = true; cursorEl.classList.add('down'); }
    wake();
  });
  window.addEventListener('pointerup', () => { ptr.down = false; cursorEl.classList.remove('down'); wake(); });
  window.addEventListener('blur', () => { ptr.down = false; });

  // ---------- Состояние ----------
  const st = { wordIn: 0, introDone: false, all: 0, allMode: 1, hold: 0, scroll: 0, scrollS: 0, par: [0, 0], sun: [0, 0], cover: 0 };
  let now = 0, last = performance.now(), frame = 0, cur = 0, fontsReady = false, running = false, dirty = 2;
  function wake() { dirty = Math.max(dirty, 1); }

  // ---------- Загрузка ----------
  const ldN = $('#ld-n');
  const loadState = { p: 0, shown: 0 };
  function loadImg(src, w) {
    return new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => { loadState.p += w; res(i); }; i.onerror = rej; i.src = src; });
  }
  const tLoad = performance.now();
  (function tick() {
    if (loadState.done) return;
    const minT = clamp((performance.now() - tLoad) / 1100, 0, 1);
    const target = Math.min(loadState.p + 0.1, 1) * 100;
    loadState.shown = Math.min(lerp(loadState.shown, target, 0.12), minT * 100);
    ldN.textContent = Math.round(loadState.shown);
    const on = Math.round(loadState.shown / 100 * ldTiles.length);
    for (let i = 0; i < ldTiles.length; i++) ldTiles[i].classList.toggle('on', i < on);
    requestAnimationFrame(tick);
  })();

  Promise.all([
    loadImg('img/sergey.webp', 0.3), loadImg('img/bogdan.webp', 0.3), loadImg('img/atlas.webp', 0.25),
    document.fonts.load('400 100px "Bodoni Moda"', 'REBIS').then(() => document.fonts.ready).then(() => { loadState.p += 0.15; })
  ]).then(([s, b, a]) => {
    texS = imgTex(s); texB = imgTex(b); texA = imgTex(a);
    fontsReady = true;
    resize();
    return new Promise((r) => { (function w() { if (loadState.shown > 99.4) r(); else requestAnimationFrame(w); })(); });
  }).then(startIntro).catch((e) => { console.error(e); root.classList.add('no-gl'); finishLoaderStatic(); });

  function finishLoaderStatic() {
    // без WebGL сюда приходим раньше, чем объявлено состояние загрузки
    try { loadState.done = true; } catch (e) { /* ещё не создано: счётчик и не запускался */ }
    if (loader) loader.style.display = 'none';
    if (lenis) lenis.start();
    document.dispatchEvent(new Event('penumbra:ready'));
  }

  function startIntro() {
    loadState.done = true;
    ldN.textContent = '100';
    st.all = 1; st.allMode = 1; st.wordIn = 0;
    if (!running) { running = true; requestAnimationFrame(loop); }
    const tl = gsap.timeline({ defaults: { ease: 'power2.out' } });
    // плитки загрузчика разлетаются, под ними — мозаика из наших сайтов, она складывается в фото
    tl.to(ldTiles, { scale: 1.6, opacity: 0, duration: 0.5, stagger: { each: 0.012, from: 'random' }, ease: 'power2.in' })
      .to('.ld-count', { opacity: 0, duration: 0.3 }, '<')
      .to(loader, { opacity: 0, duration: 0.45, ease: 'power1.inOut', onComplete: () => { loader.style.display = 'none'; } }, '-=.25')
      .to(st, { all: 0, duration: 1.7, ease: 'power2.inOut' }, '-=.2')
      .to(st, { wordIn: 1, duration: 2.6, ease: 'power1.inOut' }, '<+.55')
      .fromTo('[data-in]', { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.9, stagger: 0.07, ease: 'power3.out' }, '<+1.3')
      .fromTo('#nav', { opacity: 0 }, { opacity: 1, duration: 0.9 }, '<')
      .add(() => { st.introDone = true; st.allMode = 0; ghost.until = now + 7; if (lenis) lenis.start(); document.dispatchEvent(new Event('penumbra:ready')); }, '>-0.3');
  }

  // ---------- Подписи ----------
  const tags = [
    { el: $('#tag-s'), who: 'S', ox: 0.15, oy: 0.03, dx: 1, m: { ox: -0.1, oy: -0.37, dx: 1 }, sh: 0 },
    { el: $('#tag-b'), who: 'B', ox: -0.15, oy: 0.16, dx: -1, m: { ox: 0.1, oy: -0.37, dx: -1 }, sh: 0 }
  ];
  tags.forEach((t) => { t.line = t.el.querySelector('.tag-line'); t.txt = t.el.querySelector('.tag-t'); });
  function sampleDown(x, y) {
    const gx = clamp(Math.floor(x / W * DW), 0, DW - 1), gy = clamp(Math.floor((1 - y / H) * DH), 0, DH - 1);
    let s = 0, n = 0;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const xx = clamp(gx + ox, 0, DW - 1), yy = clamp(gy + oy, 0, DH - 1);
      s += downPx[(yy * DW + xx) * 4]; n++;
    }
    return s / n / 255;
  }
  // асинхронное чтение маленькой маски: видеокарта не ждёт процессор
  const pbo = gl.createBuffer();
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, DW * DH * 4, gl.STREAM_READ); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  let fence = null;
  function pollRead() {
    if (!fence) return false;
    const r = gl.clientWaitSync(fence, 0, 0);
    if (r !== gl.ALREADY_SIGNALED && r !== gl.CONDITION_SATISFIED) return false;
    gl.deleteSync(fence); fence = null;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, downPx); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    let sum = 0; for (let i = 0; i < DW * DH; i++) sum += downPx[i * 4];
    st.cover = sum / (DW * DH * 255);
    return true;
  }

  const hintA = $('#hint-a'), hintB = $('#hint-b');
  let usedHold = false, painted = 0;

  function rectFrom(base, parX, parY, spread, scale) {
    const w = base.w * scale, h = base.h * scale;
    const ex = base.ex + spread + parX, ey = L.eyeY + (base.ey - L.eyeY) + parY - (scale - 1) * L.F * 0.1;
    return [ex - base.fx * w, ey - base.fy * h, w, h];
  }

  // подстройка разрешения под скорость устройства
  const perf = { acc: 0, n: 0 };
  function adapt(dt) {
    perf.acc += dt; perf.n++;
    if (perf.n < 40) return;
    const avg = perf.acc / perf.n; perf.acc = 0; perf.n = 0;
    const minQ = clamp(.8 / DPR, .55, 1);
    if (avg > 1 / 48 && quality > minQ) { quality = Math.max(minQ, quality * 0.85); setCanvasSize(); }
    else if (avg < 1 / 58 && quality < 1) { quality = Math.min(1, quality * 1.08); setCanvasSize(); }
  }

  let heroHeight = heroEl.offsetHeight;
  addEventListener('resize', () => { heroHeight = heroEl.offsetHeight; });
  let lastDraw = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    now = t / 1000;
    const dtRaw = (t - last) / 1000; last = t;
    const dt = Math.min(0.05, dtRaw);
    if (!texS) return;
    pollRead();

    // за пределами первого экрана не рисуем
    if (st.introDone && scrollY > heroHeight + 10) return;
    const hr = heroEl.getBoundingClientRect();
    heroHeight = hr.height;

    const span = Math.max(1, hr.height - H);
    st.scroll = clamp(-hr.top / span, 0, 1);
    const sOld = st.scrollS;
    st.scrollS = lerp(st.scrollS, st.scroll, 1 - Math.pow(0.0005, dt));
    if (Math.abs(st.scrollS - st.scroll) < 1e-4) st.scrollS = st.scroll;
    const sp = st.scrollS;

    // подсказывающий курсор: недолго после загрузки, пока человек не тронул сцену; на телефоне — в паузах
    const idle = now - ptr.lastMove;
    const ghostOn = st.introDone && sp < 0.05 && (touch ? idle > 2.2 && idle < 9 : (!ptr.touched && now < ghost.until));
    let ax = 0, ay = 0;
    if (ghostOn) {
      ghost.t += dt;
      const gt = ghost.t * 0.55;
      ax = W * 0.5 + W * (L.mobile ? 0.3 : 0.2) * Math.sin(gt);
      ay = H * (L.mobile ? 0.62 : 0.5) + H * 0.1 * Math.sin(gt * 1.7 + 1.2);
    }

    const tx = ptr.has && ptr.inside ? (ptr.x / W - 0.5) : 0, ty = ptr.has && ptr.inside ? (ptr.y / H - 0.5) : 0;
    const pOld = st.par[0] + st.par[1];
    st.par[0] = lerp(st.par[0], tx, 1 - Math.pow(0.02, dt));
    st.par[1] = lerp(st.par[1], ty, 1 - Math.pow(0.02, dt));
    const sunT = ptr.has && ptr.inside ? [ptr.x, ptr.y] : (ghostOn ? [ax, ay] : [W * 0.2, H * 0.1]);
    st.sun[0] = lerp(st.sun[0] || sunT[0], sunT[0], 1 - Math.pow(0.03, dt));
    st.sun[1] = lerp(st.sun[1] || sunT[1], sunT[1], 1 - Math.pow(0.03, dt));

    const hOld = st.hold;
    st.hold = lerp(st.hold, ptr.down && st.introDone ? 1 : 0, 1 - Math.pow(ptr.down ? 0.25 : 0.06, dt));
    if (st.hold < 1e-3 && !ptr.down) st.hold = 0;
    if (ptr.down) usedHold = true;

    const moving = (ptr.has && idle < 0.4) || ghostOn;
    // рисуем, только если что-то меняется
    const busy = !st.introDone || st.wordIn < 1 || moving || ptr.down || st.hold > 0 || Math.abs(st.hold - hOld) > 1e-4 ||
      Math.abs(sOld - st.scrollS) > 1e-5 || Math.abs(pOld - st.par[0] - st.par[1]) > 2e-4 || st.cover > 0.0015 || dirty > 0;
    if (!busy) { perf.acc = 0; perf.n = 0; return; }
    if (dirty > 0) dirty--;
    if (t - lastDraw < 150) adapt(dt);
    lastDraw = t;
    frame++;

    const spreadK = smooth(0.0, 0.75, sp);
    const s1 = 1 + 0.07 * spreadK;
    L.S = rectFrom(L.baseS, -st.par[0] * 22, -st.par[1] * 9, -W * 0.07 * spreadK, s1);
    L.B = rectFrom(L.baseB, -st.par[0] * 22, -st.par[1] * 9, W * 0.07 * spreadK, s1);
    const eyeLine = L.eyeY - st.par[1] * 9 - (s1 - 1) * L.F * 0.1;
    L.eye = [L.S[0] + L.baseS.fx * L.S[2], L.B[0] + L.baseB.fx * L.B[2], eyeLine, L.F * s1];
    const wd = L.word;
    L.Wd = [wd.x + st.par[0] * 10, wd.y + st.par[1] * 6 - H * (L.mobile ? 0.05 : 0.12) * spreadK, wd.w, wd.h];

    // ---- маска следа ----
    let A = null, B = null, rad = 0, str = 0;
    if (ptr.has && idle < 0.12 && st.introDone) {
      const d = Math.hypot(ptr.x - ptr.px, ptr.y - ptr.py);
      A = [ptr.px, ptr.py]; B = [ptr.x, ptr.y];
      rad = (touch ? 70 : clamp(75 + d * 1.2, 75, 150)) * (L.mobile ? 0.85 : 1);
      str = 0.9; painted += d;
    } else if (ghostOn) {
      A = [ghost.px ?? ax, ghost.py ?? ay]; B = [ax, ay]; rad = L.mobile ? 60 : 80; str = 0.75;
    }
    if (ghostOn) { ghost.px = ax; ghost.py = ay; } else { ghost.px = ghost.py = undefined; }
    ptr.px = ptr.x; ptr.py = ptr.y;
    // затухание следа по времени, а не по кадрам: одинаково при 30, 60 и 120 к/с
    const fk = Math.min(dt, 0.05) * 60;
    const decay = Math.pow(moving ? 0.996 : 0.985, fk), sub = (moving ? 0.0015 : 0.012) * fk;

    const src = mask[cur], dst = mask[1 - cur];
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb); gl.viewport(0, 0, dst.w, dst.h);
    gl.useProgram(P.mask.p); const um = P.mask.u;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex); gl.uniform1i(um.uPrev, 0);
    const toUv = (q) => [q[0] / W, 1 - q[1] / H];
    const a = A ? toUv(A) : [-9, -9], b = B ? toUv(B) : [-9, -9];
    gl.uniform2f(um.uA, a[0], a[1]); gl.uniform2f(um.uB, b[0], b[1]);
    gl.uniform1f(um.uRad, rad / H); gl.uniform1f(um.uStr, str);
    gl.uniform1f(um.uDecay, decay); gl.uniform1f(um.uSub, sub);
    gl.uniform1f(um.uAspect, W / H); gl.uniform1f(um.uTime, now);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    cur = 1 - cur;

    const diag = Math.hypot(W, H);
    const holdR = Math.pow(st.hold, 1.6) * diag * 1.15;
    // при скролле мозаика поднимается снизу и закрывает весь кадр, потом кадр уходит в темноту
    let all = st.all, mode = st.allMode;
    if (st.introDone) { all = smooth(0.06, 0.8, sp); mode = 0; }
    const fade = smooth(0.82, 1, sp) * 0.92;

    // ---- сцена ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(P.scene.p); const u = P.scene.u;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, mask[cur].tex); gl.uniform1i(u.uMask, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texS); gl.uniform1i(u.uS, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texB); gl.uniform1i(u.uB, 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texW); gl.uniform1i(u.uW, 3);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, texA); gl.uniform1i(u.uAt, 4);
    gl.uniform2f(u.uView, W, H); gl.uniform1f(u.uDpr, canvas.width / W); gl.uniform1f(u.uTime, now);
    gl.uniform4f(u.uEye, ...L.eye); gl.uniform4f(u.uRS, ...L.S); gl.uniform4f(u.uRB, ...L.B); gl.uniform4f(u.uRW, ...L.Wd);
    gl.uniform2f(u.uSun, st.sun[0], st.sun[1]);
    gl.uniform3f(u.uHold, ptr.x, ptr.y, holdR);
    gl.uniform2f(u.uAll, all, mode);
    gl.uniform1f(u.uCell, L.cell);
    gl.uniform1f(u.uWordIn, st.wordIn);
    gl.uniform1f(u.uFade, fade);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // ---- маленькая маска: подписи и «спит ли сцена» ----
    if (!fence && frame % 5 === 0) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, down.fb); gl.viewport(0, 0, DW, DH);
      gl.useProgram(P.down.p); const ud = P.down.u;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, mask[cur].tex); gl.uniform1i(ud.uMask, 0);
      gl.uniform2f(ud.uView, W, H); gl.uniform3f(ud.uHold, ptr.x, ptr.y, holdR); gl.uniform1f(ud.uAll, st.introDone ? 0 : all);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
      gl.readPixels(0, 0, DW, DH, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    }

    for (const tg of tags) {
      const ex = tg.who === 'S' ? L.eye[0] : L.eye[1];
      const o = L.mobile ? tg.m : tg;
      tg.x = ex + o.ox * L.eye[3]; tg.y = L.eye[2] + o.oy * L.eye[3]; tg.dir0 = o.dx;
      const sx = L.mobile ? ex : tg.x, sy = L.mobile ? L.eye[2] + 0.06 * L.eye[3] : tg.y;
      const target = sp > 0.05 ? 0 : smooth(0.42, 0.62, sampleDown(sx, sy));
      tg.sh = lerp(tg.sh, target, 1 - Math.pow(0.002, dt));
      if (tg.sh < 0.003 && target === 0) { if (tg.el.style.opacity !== '0') tg.el.style.opacity = '0'; continue; }
      const len = (L.mobile ? 26 : 70) * (0.4 + 0.6 * tg.sh);
      if (!tg.tw) tg.tw = tg.txt.offsetWidth || 90;
      let dir = tg.dir0;
      if (dir > 0 && tg.x + len + 12 + tg.tw > W - 12) dir = -1;
      if (dir < 0 && tg.x - len - 12 - tg.tw < 12) dir = 1;
      tg.el.style.opacity = tg.sh.toFixed(3);
      tg.el.style.transform = `translate3d(${tg.x.toFixed(1)}px,${tg.y.toFixed(1)}px,0)`;
      tg.line.style.width = len + 'px';
      tg.line.style.transform = dir < 0 ? 'rotate(180deg)' : 'none';
      tg.txt.style.transform = dir < 0 ? `translate(calc(-100% - ${len + 12}px), -50%)` : `translate(${len + 12}px, -50%)`;
      tg.txt.style.textAlign = dir < 0 ? 'right' : 'left';
    }

    if (frame % 10 === 0) {
      hintA.style.opacity = painted > 900 ? '.45' : '1';
      hintB.style.opacity = usedHold ? '0' : (painted > 600 ? '.9' : '.6');
      curL.style.opacity = painted > 400 || sp > 0.02 ? '0' : '1';
      const fadeUi = 1 - smooth(0.05, 0.35, sp);
      if (st.introDone) document.querySelectorAll('[data-in]').forEach((el) => { el.style.opacity = fadeUi.toFixed(3); });
    }
  }

  window.addEventListener('resize', () => { resize(); });
  window.addEventListener('scroll', wake, { passive: true });
  resize();
})();
