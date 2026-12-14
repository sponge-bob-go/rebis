/*
  Rebis — первый экран.
  Сцена рисуется в WebGL2:
  — фото: бумага, большое слово, вырезанные портреты с мягкой тенью;
  — мозаика: там, где прошёл курсор, лица собраны из плиток — кусочков наших сайтов
    (атлас img/atlas.webp: 256 плиток, отсортированы по яркости). Крупные плитки на фоне,
    мелкие на лицах; цвет плитки подгоняется под цвет лица, сама плитка остаётся видна;
  — край мозаики: плитки вырастают из точек, по кромке — мягкий радужный перелив;
  — объём: каждая плитка — отдельный квад (инстансинг в том же контексте). Под курсором плитки
    приподнимаются волной («мембрана» в маленькой float-текстуре: пружина + связь с соседями),
    наклоняются, отбрасывают мягкую тень; свет идёт от курсора, у поднятых — хроматическая фаска.
    Зажатая кнопка: короткое напряжение в точке нажатия, затем волна разлёта — плитки расходятся
    в облако, часть выходит далеко вперёд и поворачивается, облако следует за курсором.
    Отпустили — у каждой плитки своя пружина, облако собирается вразнобой; можно перебить в любой момент.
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

  // ---------- Часы загрузчика: «00:00» → «03:00» из плиток наших сайтов ----------
  // Минуты = round(доля готовых задач × 180) — часы идут ровно с загрузкой, без задержек «для красоты».
  // Цифра — 5×7 клеток; клетка — табло с двумя гранями: при смене поворачивается вперёд, на обороте
  // уже новая плитка. Повторный заход в той же вкладке начинается сразу с 03:00.
  const tileBg = (k) => `${(k % 16) / 15 * 100}% ${Math.floor(k / 16) / 15 * 100}%`;
  const ldClock = $('#ld-clock');
  const DIGITS = ['01110100011001110101110011000101110', '00100011000010000100001000010001110', '01110100010000100010001000100011111',
    '11111000100010000010000011000101110', '00010001100101010010111110001000010', '11111100001111000001000011000101110',
    '00110010001000011110100011000101110', '11111000010001000100010000100001000', '01110100011000101110100011000101110',
    '01110100011000101111000010001001100'];
  // атлас отсортирован по яркости: для цифр берём светлую половину — на чёрном фоне форма читается
  const pool = [...Array(256).keys()].filter((k) => k > 118 && k < 250).sort(() => Math.random() - 0.5);
  const clock = { cells: [], colon: [], minutes: -1, repeat: false };
  try { clock.repeat = sessionStorage.getItem('am03:seen') === '1'; } catch (e) { /* приватный режим */ }
  if (ldClock) {
    // 25 колонок: Ч Ч : М М (по 5), между ними пустые колонки; двоеточие — колонка 12
    const digitCol = [0, 6, 14, 20];
    for (let r = 0; r < 7; r++) for (let c = 0; c < 25; c++) {
      const el = document.createElement('i');
      el.className = 'ld-c';
      el.innerHTML = '<b></b><b></b>';
      el.style.setProperty('--d', (c * 0.014).toFixed(3) + 's');
      const cell = { el, faces: [...el.children], rot: 0, key: '', r, c, d: -1, x: -1 };
      const di = digitCol.findIndex((x) => c >= x && c < x + 5);
      if (di >= 0) { cell.d = di; cell.x = c - digitCol[di]; clock.cells.push(cell); }
      if (c === 12) { el.classList.add('colon'); if (r === 2 || r === 4) { cell.faces[0].className = 'lit'; cell.faces[0].style.backgroundPosition = tileBg(pool[(60 + r) % pool.length]); clock.colon.push(cell); } }
      ldClock.appendChild(el);
    }
    const atlas = new Image();
    atlas.onload = () => loader && loader.classList.add('has-atlas');
    atlas.src = 'img/atlas.webp';
  }
  function setClock(minutes) {
    minutes = Math.max(0, Math.min(180, minutes));
    if (minutes === clock.minutes) return;
    clock.minutes = minutes;
    const h = Math.floor(minutes / 60), m = minutes % 60;
    const ds = [0, h, Math.floor(m / 10), m % 10];
    for (const cell of clock.cells) {
      const v = ds[cell.d], on = DIGITS[v][cell.r * 5 + cell.x] === '1';
      // плитка зависит и от клетки, и от цифры: при смене цифры на обороте — другая картинка
      const key = on ? String(pool[(cell.r * 25 + cell.c + v * 37) % pool.length]) : '';
      if (key === cell.key) continue;
      const first = cell.key === '' && cell.rot === 0 && !cell.faces[0].className;
      cell.key = key;
      if (first) { paint(cell.faces[0], key); continue; }
      cell.rot += 180;
      paint(cell.faces[(cell.rot / 180) % 2], key);
      cell.el.style.transform = `rotateX(${-cell.rot}deg)`;
    }
  }
  function paint(face, key) {
    face.className = key ? 'lit' : '';
    face.style.backgroundPosition = key ? tileBg(+key) : '';
  }
  // без перелистывания: сразу нужное время (повторный заход, reduced motion)
  function setClockNow(minutes) {
    for (const cell of clock.cells) { cell.el.style.transition = 'none'; }
    setClock(minutes);
    ldClock && ldClock.offsetWidth;
    for (const cell of clock.cells) { cell.el.style.transition = ''; }
  }
  setClockNow(clock.repeat ? 180 : 0);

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

  // ---------- Поле взаимодействия (1/4 разрешения, две текстуры, пинг-понг) ----------
  // R — след курсора: где мозаика проявлена (затухает медленно, как раньше).
  // G, B — «мембрана» под плитками: высота подъёма h (1 = uLift css px) и её скорость.
  //        Каждый тексель тянется пружиной к цели (горб под курсором) и связан с соседями
  //        (дискретное волновое уравнение): так появляется плавная волна и мягкое возвращение
  //        с небольшим перелётом. Затухание подобрано, чтобы рябь гасла меньше чем за секунду.
  // A, второй буфер R — «разлёт» σ при зажатой кнопке и его скорость. Цель — фронт, который
  //        расходится от точки нажатия; у каждого текселя своя жёсткость (из стабильного хеша),
  //        поэтому после отпускания плитки возвращаются вразнобой и с пружинкой, а не «назад по плёнке».
  // Шаг симуляции фиксированный (1/60 с), JS делает 0–3 шага за кадр — одинаково при 60 и 120 к/с.
  // Без float-буферов (редкие устройства) поле не симулируется: h и σ просто равны своим целям.
  const FS_SIM = `#version 300 es
  precision highp float; precision highp sampler2D;
  in vec2 vUv;
  layout(location=0) out vec4 o0;
  layout(location=1) out vec4 o1;
  uniform sampler2D uPrev; uniform sampler2D uPrev1;
  uniform vec2 uA; uniform vec2 uB; uniform float uRad; uniform float uStr;
  uniform float uDecay; uniform float uSub; uniform float uAspect; uniform float uTime;
  uniform vec4 uPush;     // горб под курсором: xy — курсор (uv), z — радиус (доля высоты), w — высота цели
  uniform vec4 uPress;    // xy — точка нажатия (uv), z — радиус фронта разлёта, w — 1 пока кнопка зажата
  uniform float uDent;    // короткая вмятина в точке нажатия: «напряжение поверхности»
  uniform float uDt; uniform float uSimOn; uniform float uStep;
  ${NOISE}
  float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  float seg(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-7),0.,1.); return length(pa-ba*h); }
  void main(){
    vec4 P=texture(uPrev, vUv); vec4 Q=texture(uPrev1, vUv);
    vec2 asp=vec2(uAspect,1.);
    float d=seg(vUv*asp, uA*asp, uB*asp);
    // след (только на первом шаге кадра — затухание рассчитано на кадр)
    float R=P.r;
    if(uStep<.5){
      R=max(R*uDecay-uSub,0.);
      float s=0.;
      if(d<uRad*1.5){ float wob=1.+.3*snoise(vec3(vUv*6.,uTime*.5)); s=smoothstep(uRad*wob, uRad*.5, d)*uStr; }
      R=clamp(R + s*(1.-R*.5),0.,1.);
    }
    float dp=length((vUv-uPress.xy)*asp);
    float dq=length((vUv-uPush.xy)*asp);
    float bump=uPush.w*exp(-dq*dq/(uPush.z*uPush.z)) - uDent*exp(-dp*dp/.0036);
    float front=uPress.w*smoothstep(uPress.z, uPress.z-.12, dp);
    if(uSimOn<.5){ o0=vec4(R, clamp(bump,0.,1.), 0., front); o1=vec4(0.,0.,0.,1.); return; }
    vec2 px=1./vec2(textureSize(uPrev,0));
    float h=P.g, hv=P.b;
    float lap=texture(uPrev,vUv+vec2(px.x,0.)).g+texture(uPrev,vUv-vec2(px.x,0.)).g
             +texture(uPrev,vUv+vec2(0.,px.y)).g+texture(uPrev,vUv-vec2(0.,px.y)).g-4.*h;
    // пружина к цели 70/с², связь с соседями 820 текселей²/с², вязкость 9/с
    float acc=70.*(bump-h)+820.*lap-9.*hv;
    hv+=acc*uDt; h+=hv*uDt;
    // разлёт: недодемпфированная пружина, жёсткость и затухание свои у каждого текселя
    vec2 cell=floor(vUv/px);
    float k=mix(24.,64.,hash(cell*.37+.11));
    float c=2.*sqrt(k)*mix(.34,.62,hash(cell*.53+2.7));
    float sig=P.a, sv=Q.r;
    sv+=(k*(front-sig)-c*sv)*uDt; sig+=sv*uDt;
    o0=vec4(R, clamp(h,-1.5,2.), clamp(hv,-60.,60.), clamp(sig,-.6,1.8));
    o1=vec4(clamp(sv,-30.,30.),0.,0.,1.);
  }`;

  // Общие функции сцены: портреты, слово, проявление мозаики. Используются в вершинном
  // шейдере плиток и во фрагментных шейдерах фона и плиток.
  const COMMON = `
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
  float lum(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
  vec3 film(float t){ return .55+.45*cos(6.2831*(t+vec3(0.,.33,.67))); }
  // слово: R — заливка, G — контур, B — номер буквы.
  // Буквы появляются по очереди: тонкий контур прорисовывается снизу вверх,
  // затем букву заполняют чернила с радужной кромкой, и она чуть поднимается на место.
  // Возвращает: x — заливка, y — контур, z — кромка чернил, w — доля незалитого (контур виден на бумаге)
  vec4 wordAt(vec2 p){
    vec2 uv=(p-uRW.xy)/uRW.zw;
    if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.) return vec4(0.);
    if(uWordIn>=1.){ vec4 t=textureLod(uW, uv, 0.); return vec4(t.r, t.g, 0., 0.); }
    float li=floor(textureLod(uW, vec2(uv.x,.5), 0.).b*8.);
    float k=clamp((uWordIn - li*.075)/.475, 0., 1.);
    float e=1.-pow(1.-k,3.);
    vec2 q=vec2(uv.x, uv.y - (1.-e)*.18);
    if(q.y<0.) return vec4(0.);
    vec4 t=textureLod(uW, q, 0.);
    float up=1.-q.y;
    float o=smoothstep(0.,.5,k)*1.15;
    float line=t.g*smoothstep(o, o-.06, up);
    float f=smoothstep(.32,1.,k);
    float fy=f*1.12 + sin(uv.x*46.+uTime*2.2)*.018*(1.-f)*step(.001,f);
    float fill=t.r*smoothstep(fy, fy-.05, up);
    float front=t.r*exp(-abs(up-fy)*34.)*step(.001,f)*(1.-f);
    return vec4(fill, line, front, 1.-f);
  }
  float revealAt(vec2 c, float h){
    float m=textureLod(uMask, vec2(c.x/uView.x, 1.-c.y/uView.y), 0.).r;
    m=max(m, smoothstep(uHold.z+uCell*2., uHold.z-uCell*2., length(c-uHold.xy)));
    float sweep = uAll.y<.5 ? 1.-c.y/uView.y : length(c/uView-vec2(.5,.45))*1.3;
    float g = .62*sweep + .38*h;
    m=max(m, smoothstep(g, g+.3, uAll.x*1.3));
    return m;
  }
  float sdBox(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
  `;
  const FS_HEAD = `#version 300 es
  precision highp float; precision highp sampler2D;
  in vec2 vUv; out vec4 o;
  `;

  // Один выбор размера на блок 2×2. В R8 хранятся точные значения 1, 2 или 4.
  const FS_SIZES = FS_HEAD + COMMON + `
    void main(){
      vec2 b1=floor(gl_FragCoord.xy), b2=floor(b1/2.);
      float cs=uCell, hb=hash(b2+.37);
      vec2 b2c=(b2*4.+2.)*cs;
      float size=1.;
      float aBig=0.;
      for(int i=0;i<5;i++){ vec2 o=i==0?vec2(0.):vec2(i<3?-1.:1., (i==1||i==3)?-1.:1.)*1.7*cs; aBig=max(aBig, people(b2c+o, 5.).a); }
      if(aBig<.03 && hb>.28){ size=4.; }
      else {
        vec2 b1c=(b1*2.+1.)*cs;
        float lodC=log2(cs*2.*float(textureSize(uS,0).x)/uRS.z);
        float lmin=9., lmax=-9., amin=9., amax=0.;
        for(int i=0;i<4;i++){
          vec2 o=vec2(i==0||i==2?-.5:.5, i<2?-.5:.5)*cs;
          vec4 q=people(b1c+o, lodC);
          float l=lum(q.rgb); lmin=min(lmin,l); lmax=max(lmax,l); amin=min(amin,q.a); amax=max(amax,q.a);
        }
        float h1=hash(b1+.71);
        if((amin>.97 && lmax-lmin<.05 && h1>.35) || (amax<.03 && h1>.3)){ size=2.; }
      }
      o=vec4(size/255.,0.,0.,1.);
    }`;

  // Фон: бумага, слово, портреты с мягкой тенью; под проявленными плитками — тёмный шов.
  const FS_BG = FS_HEAD + COMMON + `
  uniform highp sampler2D uSizes;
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
  void main(){
    vec2 p=vec2(gl_FragCoord.x/uDpr, uView.y-gl_FragCoord.y/uDpr);
    float cs=uCell;
    vec2 c1=floor(p/cs);
    vec2 b2=floor(c1/4.), b2c=(b2*4.+2.)*cs;
    float hb=hash(b2+.37);
    float pre=max(revealAt(b2c,hb), revealAt((c1+.5)*cs, 0.));
    // где мозаика проявлена полностью, под плитками только шов: фото там не считаем
    float k=0.;
    if(pre>.002){
      float size=round(texelFetch(uSizes,ivec2(floor(c1/2.)),0).r*255.);
      vec2 tc=(floor(c1/size)+.5)*size*cs;
      float h=hash(tc*.013+.5), h2=hash(tc*.021+1.3);
      float v=revealAt(tc, h);
      if(v-h2*.22>.0006) k=smoothstep(.55,1.,v);
    }
    vec3 grout=vec3(.03,.032,.04);
    vec3 col=k>.999 ? grout : mix(dayAt(p), grout, k);
    col*=1.-uFade;
    col+=(hash(p+fract(uTime*7.))-.5)*.018;
    o=vec4(col,1.);
  }`;

  // ---------- Плитки: один инстанс на ячейку сетки ----------
  // Вершинный шейдер читает размер плитки из карты размеров: ячейка, которая не является
  // углом своей плитки (или плитка ещё не проявилась), схлопывается в точку и не рисуется.
  // Высота, наклон и разлёт берутся из поля взаимодействия, проекция — перспектива
  // из точки над курсором. Два прохода тем же шейдером: тени на «пол», затем лицевые стороны.
  const VS_TILE = `#version 300 es
  precision highp float; precision highp sampler2D;
  in vec2 aPos;
  ${COMMON}
  uniform highp sampler2D uSizes;
  uniform ivec2 uGrid;          // ячеек по горизонтали и вертикали
  uniform vec3 uCam;            // xy — точка схода (css px), z — фокусное расстояние
  uniform vec3 uLight;          // источник света над курсором: xy (css px), высота
  uniform vec4 uBurst;          // xy — точка нажатия, zw — смещение курсора от неё (облако следует за мышью)
  uniform float uFlight;
  uniform float uLift;          // высота «мембраны» 1.0 в css px
  uniform float uPass;          // 0 — тени, 1 — плитки
  uniform float uSpeed;         // скорость курсора 0..1: сила бликов
  out vec2 vLoc;                // координата внутри плитки в долях её стороны (лицо — −.5….5)
  flat out vec4 vT;             // цвет портрета в центре плитки, доля «человека»
  flat out vec4 vTile;          // номер плитки в атласе, хеши, сторона плитки на экране (css px)
  flat out vec4 vState;         // рост, проявление, высота (px), разлёт
  flat out vec4 vGeo;           // центр плитки (css px), масштаб перспективы, полная сторона ячейки
  flat out vec3 vN;             // нормаль лицевой стороны
  out float vShadow;            // для тени: непрозрачность
  mat3 rot(vec3 a){
    float cx=cos(a.x), sx=sin(a.x), cy=cos(a.y), sy=sin(a.y), cz=cos(a.z), sz=sin(a.z);
    mat3 X=mat3(1.,0.,0., 0.,cx,sx, 0.,-sx,cx);
    mat3 Y=mat3(cy,0.,-sy, 0.,1.,0., sy,0.,cy);
    mat3 Z=mat3(cz,sz,0., -sz,cz,0., 0.,0.,1.);
    return Z*Y*X;
  }
  void cull(){ gl_Position=vec4(2.,2.,2.,1.); vLoc=vec2(0.); vShadow=0.; }
  void main(){
    ivec2 c=ivec2(gl_InstanceID % uGrid.x, gl_InstanceID / uGrid.x);
    float size=round(texelFetch(uSizes, c/2, 0).r*255.);
    int si=max(1,int(size));
    if(c.x % si != 0 || c.y % si != 0){ cull(); return; }
    float cs=uCell, tsz=size*cs;
    vec2 tc=(floor(vec2(c)/size)+.5)*tsz;
    float h=hash(tc*.013+.5), h2=hash(tc*.021+1.3);
    float v=revealAt(tc, h);
    float s=clamp((v-h2*.22)/.55, 0., 1.);
    s=s*s*(3.-2.*s);
    if(s<.001){ cull(); return; }

    // содержимое плитки (как в прежней версии): цвет лица в центре и номер кусочка сайта
    float texScale=float(textureSize(uS,0).x)/uRS.z;
    vec4 T=people(tc, log2(tsz*texScale)+.3);
    float person=smoothstep(.25,.85,T.a);
    float idx = person>.5 ? clamp(floor(lum(T.rgb)*255.+(h-.5)*14.),0.,255.) : floor(h2*256.);

    // поле взаимодействия в центре плитки и его наклон
    vec2 mu=vec2(tc.x/uView.x, 1.-tc.y/uView.y);
    vec2 px=1./vec2(textureSize(uMask,0));
    vec4 F=textureLod(uMask, mu, 0.);
    float hx=textureLod(uMask,mu+vec2(px.x,0.),0.).g-textureLod(uMask,mu-vec2(px.x,0.),0.).g;
    float hy=textureLod(uMask,mu-vec2(0.,px.y),0.).g-textureLod(uMask,mu+vec2(0.,px.y),0.).g;
    float texel=uView.x*px.x;                       // сторона текселя поля в css px
    float lift=F.g*uLift;
    float sig=F.a;
    float h3=hash(tc*.017+2.1), h4=hash(tc*.029+3.7), h5=hash(tc*.011+5.3);
    // наклон по склону мембраны (до ~5°) плюс свой небольшой наклон у каждой плитки
    vec3 ang=vec3(atan(hy*uLift/(2.*texel)), -atan(hx*uLift/(2.*texel)), 0.);
    ang.xy=clamp(ang.xy,-.09,.09) + (vec2(h4,h5)-.5)*.05*clamp(abs(F.g),0.,1.);
    // разлёт: промежутки растут от точки нажатия, немного плиток выходит далеко вперёд,
    // плитки поворачиваются; облако чуть следует за курсором (дальние слои — сильнее)
    float depth=.12+.88*h3*h3*h3;
    float sg=max(sig,0.);
    vec2 off=(tc-uBurst.xy)*sig*.085 + (vec2(h4,h5)-.5)*tsz*.6*sig + uBurst.zw*sg*(.08+.3*depth);
    float z=lift + sig*(26.+300.*depth);
    ang+=vec3((h4-.5)*1.3, (h3-.5)*1.3, (h5-.5)*.5)*sig;
    float sc=s*(1.-.18*clamp(sig,0.,1.));
    if(uFlight>0.){
      vec2 ray=tc-uView*.5;
      float travel=uFlight*(.46+.96*depth);
      z+=uCam.z*travel;
      if(z>=uCam.z*.94){ cull(); return; }
      off+=travel*(ray*.11+vec2(-ray.y,ray.x)*.22+(vec2(h4,h5)-.5)*tsz*2.);
      ang+=travel*vec3((h4-.5)*2.6,(h5-.5)*2.3,.24);
      sc*=1.-smoothstep(.76,.94,z/uCam.z);
      if(sc<.005){ cull(); return; }
    }
    mat3 R=rot(ang);
    vec3 n=R*vec3(0.,0.,1.);

    vec2 q=aPos*.5;
    if(uPass<.5){
      // тень на «пол»: отпечаток плитки, отнесённый от света, мягче и слабее с высотой
      float zz=max(z,0.);
      // у лежащих плиток и у далеко улетевших тени нет: такие квады не растеризуем вовсе
      float sa=.34*smoothstep(.4,7.,zz)/(1.+zz/90.)*smoothstep(.0,.3,s)*(1.-smoothstep(50.,140.,zz));
      if(sa<.004){ cull(); return; }
      vec2 ld=normalize(tc-uLight.xy+vec2(.01));
      float blur=1.5+min(zz,60.)*.2;
      vec2 so=ld*min(zz,60.)*.55 + vec2(.6,1.)*zz*.12;
      float ext=tsz*sc*.5+blur*2.;
      vec2 p=tc+off+so+q*2.*ext;
      vLoc=q*2.*ext/(tsz*sc);
      vShadow=sa;
      vGeo=vec4(tc, 1., tsz);
      vTile=vec4(idx, blur, 0., tsz*sc);
      gl_Position=vec4(p.x/uView.x*2.-1., 1.-p.y/uView.y*2., 0., 1.);
      return;
    }
    // лицевая сторона: квадрат с запасом 2 px под сглаживание и радужную кромку
    float side=tsz*sc;
    vec2 lp=q*(side+4.);
    vec3 w3=R*vec3(lp,0.);
    vec3 P=vec3(tc+off+w3.xy, z+w3.z);
    // перспектива из точки (uCam.xy, uCam.z) над экраном: делим на w в растеризаторе,
    // поэтому текстура на повёрнутой плитке интерполируется без искажений
    float wq=(uCam.z-P.z)/uCam.z;
    vec2 ndc=vec2((uCam.x*wq+P.x-uCam.x)/uView.x*2.-wq, wq-(uCam.y*wq+P.y-uCam.y)/uView.y*2.);
    gl_Position=vec4(ndc, clamp(-P.z/2400.,-.99,.99)*wq, wq);
    vLoc=lp/side;
    vT=vec4(T.rgb, person);
    vTile=vec4(idx, h, h2, side);
    vState=vec4(s, v, z, sig);
    vGeo=vec4(tc, uCam.z/(uCam.z-z), tsz);
    vN=vec3(n.x, -n.y, n.z);   // в экранных координатах ось y смотрит вниз
    vShadow=0.;
  }`;

  const FS_TILE = FS_HEAD.replace('in vec2 vUv; out vec4 o;', 'out vec4 o;') + COMMON + `
  uniform vec3 uLight; uniform float uLift; uniform float uSpeed; uniform float uPass;
  in vec2 vLoc; flat in vec4 vT; flat in vec4 vTile; flat in vec4 vState; flat in vec4 vGeo; flat in vec3 vN; in float vShadow;
  void main(){
    if(uPass<.5){
      // мягкая тень: скруглённый квадрат, размытый по высоте плитки
      float side=vTile.w, blur=vTile.y;
      float d=sdBox(vLoc*side, vec2(side*.5), min(3., side*.12));
      float a=vShadow*(1.-smoothstep(-blur, blur, d));
      o=vec4(0.,0.,.02, a*(1.-uFade));
      return;
    }
    float s=vState.x, v=vState.y, z=vState.z, sig=vState.w;
    float side=vTile.w, tsz=vGeo.w, h=vTile.y, h2=vTile.z, idx=vTile.x;
    vec2 tc=vGeo.xy;
    // плитка показывает тот кусочек кадра, под которым она лежала: при подъёме и разлёте
    // фрагмент портрета летит вместе с ней, поэтому лица узнаются и в облаке
    vec2 p0=tc+vLoc*side;
    vec2 loc=vLoc*side/tsz+.5;
    float texScale=float(textureSize(uS,0).x)/uRS.z;
    vec2 tile=vec2(mod(idx,16.), floor(idx/16.));
    float px=side*uDpr*vGeo.z;
    float lod=max(0., log2(128./px));
    vec3 X=textureLod(uAt, (tile+clamp(loc,.002,.998))/16., lod).rgb;
    vec3 M=textureLod(uAt, (tile+.5)/16., 7.).rgb;
    vec4 Pl=people(p0, log2(tsz*texScale/5.));
    float person=vT.a;
    float dl=lum(X-M);
    vec3 face=clamp(mix(vT.rgb, Pl.rgb, .86) * (1.+dl*.9) + (X-M)*.08, 0., 1.);
    // при разлёте кусочки сайтов проступают отчётливее, но цвет лица остаётся
    float site=clamp(sig,0.,1.);
    face=mix(face, clamp(X*(lum(vT.rgb)/max(lum(M),.06)),0.,1.)*mix(vec3(1.), vT.rgb/max(lum(vT.rgb),.05), .55), site*.38);
    vec3 bg=X*(.16+.24*h2+.5*site) + vec3(.012,.013,.017);
    vec3 col=mix(bg, face, person);
    vec4 w=wordAt(p0);
    col=mix(col, vec3(.86,.88,.94), w.y*.85*(1.-person));

    // свет: точечный источник над курсором. Меняется только относительно ровной плитки,
    // поэтому лежащие плитки выглядят как раньше, а наклонённые светлеют к свету и темнеют от него
    vec3 Ld=normalize(vec3(uLight.xy-p0, uLight.z));
    vec3 n=normalize(vN);
    float lam=dot(n,Ld)-Ld.z;
    col*=1.+lam*1.15;
    vec3 Hh=normalize(Ld+vec3(0.,0.,1.));
    float spec=pow(max(dot(n,Hh),0.),90.)*(.05+.25*clamp(z/12.,0.,1.));
    col+=spec*vec3(1.,.98,.95);

    // контактная тень: если мембрана рядом (со стороны света) выше этой плитки, на неё ложится полутень
    vec2 l2=normalize(uLight.xy-p0+vec2(.01));
    float hN=textureLod(uMask, vec2((p0.x+l2.x*7.)/uView.x, 1.-(p0.y+l2.y*7.)/uView.y), 0.).g*uLift;
    col*=1.-.22*clamp((hN-z)/5.,0.,1.)*(1.-site);

    // форма: скруглённый квадрат со швом в 1 px
    float g=.5/uDpr+.25;
    float d=sdBox(vLoc*side, vec2(.5*side-g), min(3., side*.12));
    float inside=clamp(.5-d*uDpr*vGeo.z, 0., 1.);
    if(inside<.004) discard;   // прозрачный запас вокруг плитки не должен закрывать соседей в буфере глубины
    // кромка: радужный перелив у растущих плиток (как раньше) и тонкая хроматическая
    // фаска у поднятых — с той стороны, что обращена к свету; сильнее при быстром курсоре
    float edge=exp(-abs(d)*uDpr*.9)*4.*s*(1.-s);
    vec3 iri=film(h*.7 + v*.9 + uTime*.07 + p0.x/uView.x*.35);
    col+=iri*edge*.32;
    vec2 en=normalize(vLoc+vec2(1e-4));
    float facing=clamp(dot(en, l2)*.8+.2,0.,1.);
    float rim=exp(-abs(d+.6)*uDpr*1.1)*facing*clamp(z/10.,0.,1.2)*(.18+.5*uSpeed);
    col+=film(h*1.3+en.x*.25+en.y*.15+uTime*.05)*rim*.42;
    col*=1.-uFade;
    col+=(hash(p0+fract(uTime*7.))-.5)*.018;
    o=vec4(col, inside);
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
  function program(fs, vs = VS) {
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, vs)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(p)); throw new Error('link'); }
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
    return { p, u };
  }
  let P;
  try { P = { sim: program(FS_SIM), sizes: program(FS_SIZES), bg: program(FS_BG), tile: program(FS_TILE, VS_TILE), down: program(FS_DOWN) }; }
  catch (e) { root.classList.add('no-gl'); finishLoaderStatic(); return; }

  const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  // ---------- Текстуры и буферы ----------
  function makeTex(w, h, opts = {}) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    const f = opts.float && floatFB;
    if (opts.rgba) gl.texImage2D(gl.TEXTURE_2D, 0, f ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, f ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, f ? gl.R16F : opts.red ? gl.R8 : gl.RGBA8, w, h, 0, f || opts.red ? gl.RED : gl.RGBA, f ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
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
  // буфер поля: две текстуры (MRT), см. FS_SIM
  function makeField(w, h) {
    const tex = makeTex(w, h, { float: true, rgba: true }), tex1 = makeTex(w, h, { float: true, rgba: true });
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, tex1, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, tex1, fb, w, h };
  }
  function disposeFB(target) {
    if (!target) return;
    gl.deleteFramebuffer(target.fb);
    gl.deleteTexture(target.tex);
    if (target.tex1) gl.deleteTexture(target.tex1);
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

  let W = 0, H = 0, DPR = 1, mask = [null, null], down = null, maskW = 0, maskH = 0;
  const DW = 48, DH = 30; const downPx = new Uint8Array(DW * DH * 4);
  let sizes, sizesKey, texS, texB, texW, texA, wordCanvas;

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
    const cols = Math.ceil(W / (2 * L.cell)) + 1, rows = Math.ceil(H / (2 * L.cell)) + 1;
    if (!sizes || sizes.w !== cols || sizes.h !== rows) {
      disposeFB(sizes);
      sizes = makeFB(cols, rows, { red: true });
    }
    sizesKey = null;
    buildWord(land);
  }

  function buildWord(land) {
    const target = W * (land ? 0.94 : 0.92);
    const c = wordCanvas || (wordCanvas = document.createElement('canvas'));
    const ctx = c.getContext('2d');
    const word = 'AM03.';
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
  let qScale = 1;
  function setCanvasSize() {
    const d = Math.max(1, DPR * qScale);
    const cw = Math.round(W * d), ch = Math.round(H * d);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  }
  function resize() {
    const r = stage.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    mob = matchMedia('(max-width: 820px)').matches;
    DPR = Math.min(window.devicePixelRatio || 1, mob ? 1.5 : 1.75);
    setCanvasSize();
    const mw = Math.max(120, Math.round(W / 4)), mh = Math.max(80, Math.round(H / 4));
    if (mw !== maskW || mh !== maskH) {
      maskW = mw; maskH = mh;
      mask.forEach(disposeFB);
      mask = [makeField(mw, mh), makeField(mw, mh)];
      if (!down) down = makeFB(DW, DH, {});
    }
    if (fontsReady) layout();
    dirty = 2;
  }

  // ---------- Ввод ----------
  const ptr = { x: -9999, y: -9999, px: -9999, py: -9999, has: false, lastMove: -1e9, down: false, inside: false, touched: false, downAt: 0, bx: 0, by: 0 };
  const ghost = { t: 0, until: 0 };
  let touch = false;
  const cursorEl = $('#cursor'), curL = $('#cur-l');
  function localPos(e) { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  stage.addEventListener('pointermove', (e) => {
    touch = e.pointerType === 'touch';
    const [x, y] = localPos(e);
    if (!ptr.has) { ptr.px = x; ptr.py = y; }
    ptr.x = x; ptr.y = y; ptr.has = true; ptr.inside = true; ptr.lastMove = now; ptr.touched = true;
    simUntil = now + 2.5;
    // курсор ведёт js/cursor.js
    wake();
  }, { passive: true });
  stage.addEventListener('pointerleave', () => { ptr.inside = false; wake(); });
  stage.addEventListener('pointerdown', (e) => {
    const [x, y] = localPos(e); ptr.x = ptr.px = x; ptr.y = ptr.py = y; ptr.has = true; ptr.lastMove = now; ptr.touched = true;
    // зажатая кнопка: точка, от которой мозаика разлетается в облако (на телефоне не мешаем прокрутке)
    if (e.pointerType !== 'touch') { ptr.down = true; ptr.downAt = now; ptr.bx = x; ptr.by = y; cursorEl.classList.add('down'); }
    simUntil = now + 3;
    wake();
  });
  window.addEventListener('pointerup', () => { if (ptr.down) simUntil = now + 3; ptr.down = false; cursorEl.classList.remove('down'); wake(); });
  window.addEventListener('blur', () => { ptr.down = false; });

  // ---------- Состояние ----------
  const st = { wordIn: 0, introDone: false, all: 0, allMode: 1, hold: 0, scroll: 0, scrollS: 0, par: [0, 0], sun: [0, 0], cover: 0,
    cam: [0, 0], speed: 0, push: 0 };
  let now = 0, last = performance.now(), frame = 0, cur = 0, fontsReady = false, running = false, dirty = 2, simUntil = 0;
  function wake() { dirty = Math.max(dirty, 1); }

  // ---------- Загрузка (js/preload.js) ----------
  // Счётчик — доля готовых обязательных задач; задержек «для красоты» нет, у каждой задачи таймаут.
  const ldN = $('#ld-n');
  const PL = window.REBIS_PRELOAD;
  const loadState = { p: 0, shown: 0 };
  const net = PL.pool(4);
  // картинки первого экрана (дальние браузер догрузит сам, когда до них дойдёт прокрутка)
  const firstScreen = [...document.images].filter((im) => {
    if (!(im.currentSrc || im.src) || im.loading === 'lazy') return false;
    const r = im.getBoundingClientRect();
    return r.width > 0 && r.top < innerHeight * 1.2;
  });
  const tasks = [
    { weight: 3, required: true, timeout: 20000, run: () => PL.image('img/sergey.webp', net) },
    { weight: 3, required: true, timeout: 20000, run: () => PL.image('img/bogdan.webp', net) },
    { weight: 3, required: true, timeout: 20000, run: () => PL.image('img/atlas.webp', net) },
    { weight: 1.5, timeout: 10000, run: () => document.fonts.load('400 100px "Bodoni Moda"', 'REBIS').then(() => document.fonts.ready) },
    ...firstScreen.map((im) => ({ weight: 0.5, timeout: 6000, run: () => im.decode() })),
    // модули: шейдеры собраны, первый кейс смонтирован и т. п.
    ...window.PENUMBRA_UI.preparation.splice(0).map((p) => ({ weight: 1, timeout: 10000, run: () => p }))
  ];
  window.PENUMBRA_UI.heroStarted = true;
  (function tick() {
    if (loadState.done) return;
    const target = loadState.ready ? 100 : loadState.p * 100;
    // число только догоняет реальный прогресс (сглаживание на 3–4 кадра), вперёд не убегает
    loadState.shown = Math.min(target, lerp(loadState.shown, target, 0.3) + 0.2);
    ldN.textContent = Math.round(loadState.shown);
    if (!clock.repeat) setClock(Math.round(loadState.shown / 100 * 180));
    requestAnimationFrame(tick);
  })();

  // Без портретов и атласа мозаику не собрать — тогда статичная версия первого экрана.
  PL.prepare(tasks, (p) => { loadState.p = p; }).then(([s, b, a]) => {
    texS = imgTex(s); texB = imgTex(b); texA = imgTex(a);
    fontsReady = true;
    resize();
    loadState.ready = true;
    return new Promise((r) => { (function w() { if (loadState.shown > 99.4) r(); else requestAnimationFrame(w); })(); });
  }).then(() => {
    // 03:00: последние клетки докручиваются, двоеточие мигает один раз, короткая пауза
    setClock(180);
    try { sessionStorage.setItem('am03:seen', '1'); } catch (e) { /* приватный режим */ }
    return new Promise((r) => setTimeout(() => { ldClock && ldClock.classList.add('blink'); setTimeout(r, 600); }, clock.repeat ? 0 : 480));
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
    // горящие плитки часов улетают в лица — там их подхватывает мозаика из наших сайтов, она складывается в фото
    const lit = [...ldClock.querySelectorAll('.ld-c')].filter((el) => {
      const cell = clock.cells.find((c) => c.el === el) || clock.colon.find((c) => c.el === el);
      return cell && (cell.key || clock.colon.includes(cell));
    });
    // клетки, стоящие «оборотом», разворачиваем лицом без анимации: полёт задаёт свой transform
    for (const cell of clock.cells) {
      if (cell.rot % 360 === 0) continue;
      cell.el.style.transition = 'none';
      paint(cell.faces[0], cell.key); paint(cell.faces[1], '');
      cell.rot = 0; cell.el.style.transform = '';
    }
    const faceRect = (r, base) => (r && r[2] > 0 ? r : base ? rectFrom(base, 0, 0, 0, 1) : null);
    const faces = [faceRect(L.S, L.baseS), faceRect(L.B, L.baseB)].filter(Boolean);
    const fly = lit.map((el, i) => {
      const r = el.getBoundingClientRect();
      const f = faces[i % faces.length] || [W * 0.3, H * 0.2, W * 0.4, H * 0.6];
      // точка внутри лица (верхние ⅔ рамки портрета — там глаза и лицо)
      const tx = f[0] + f[2] * (0.25 + 0.5 * Math.random()), ty = f[1] + f[3] * (0.18 + 0.42 * Math.random());
      const s = Math.max(1, (L.cell || 24) / Math.max(1, r.width));
      return { el, x: tx - (r.left + r.width / 2), y: ty - (r.top + r.height / 2), s };
    });
    tl.to(loader, { backgroundColor: 'rgba(11,11,12,0)', duration: 0.9, ease: 'power2.inOut' })
      .to('.ld-count', { opacity: 0, duration: 0.3 }, '<')
      .to(ldClock.querySelectorAll('.ld-c:not(.colon) b:not(.lit)'), { opacity: 0, duration: 0.3 }, '<')
      .to(fly.map((f) => f.el), {
        x: (i) => fly[i].x, y: (i) => fly[i].y, scale: (i) => fly[i].s, rotation: () => (Math.random() - 0.5) * 30,
        opacity: 0, duration: 1.05, ease: 'expo.inOut', stagger: { each: 0.004, from: 'center' }
      }, '<')
      .add(() => { loader.style.display = 'none'; }, '>-0.05')
      .to(st, { all: 0, duration: 1.7, ease: 'power2.inOut' }, '<-0.55')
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

  const introLabels = document.querySelectorAll('[data-in]');
  const hintA = $('#hint-a'), hintB = $('#hint-b');
  let usedHold = false, painted = 0;

  function rectFrom(base, parX, parY, spread, scale) {
    const w = base.w * scale, h = base.h * scale;
    const ex = base.ex + spread + parX, ey = L.eyeY + (base.ey - L.eyeY) + parY - (scale - 1) * L.F * 0.1;
    return [ex - base.fx * w, ey - base.fy * h, w, h];
  }

  let heroHeight = heroEl.offsetHeight;
  addEventListener('resize', () => { heroHeight = heroEl.offsetHeight; });

  function loop(t) {
    if (st.introDone && (scrollY > heroHeight + 10 || window.PENUMBRA_UI.paused)) {
      running = false;
      return;
    }
    requestAnimationFrame(loop);
    // на 120 Гц — через кадр (perf.fpsCap); при смене ступени качества пересобираем размер холста
    const Q = window.PENUMBRA_UI && window.PENUMBRA_UI.quality;
    if (Q && Q.capMs && t - last < Q.capMs) return;
    if (Q && Q.scale !== qScale) { qScale = Q.scale; setCanvasSize(); dirty = 2; }
    now = t / 1000;
    const dtRaw = (t - last) / 1000; last = t;
    const dt = Math.min(0.05, dtRaw);
    if (!texS) return;
    pollRead();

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
    // после отпускания мозаика гаснет медленнее, чем пружины возвращают плитки: видно, как облако собирается
    st.hold = lerp(st.hold, ptr.down && st.introDone ? 1 : 0, 1 - Math.pow(ptr.down ? 0.25 : 0.35, dt));
    if (st.hold < 1e-3 && !ptr.down) st.hold = 0;
    if (ptr.down) usedHold = true;

    const moving = (ptr.has && idle < 0.4) || ghostOn;
    // рисуем, только если что-то меняется
    const busy = !st.introDone || st.wordIn < 1 || moving || ptr.down || st.hold > 0 || Math.abs(st.hold - hOld) > 1e-4 ||
      Math.abs(sOld - st.scrollS) > 1e-5 || Math.abs(pOld - st.par[0] - st.par[1]) > 2e-4 || (sp <= .05 && st.cover > 0.0015) || now < simUntil || dirty > 0;
    if (!busy) return;
    if (dirty > 0) dirty--;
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

    // ---- поле: след, мембрана под плитками, разлёт ----
    const toUv = (q) => [q[0] / W, 1 - q[1] / H];
    const a = A ? toUv(A) : [-9, -9], b = B ? toUv(B) : [-9, -9];
    // горб под курсором: выше при быстром движении; подсказывающий курсор поднимает плитки слабее
    const sp0 = ptr.has && idle < 0.12 ? Math.hypot(ptr.x - (st.lx ?? ptr.x), ptr.y - (st.ly ?? ptr.y)) / Math.max(dt, 1 / 240) : 0;
    st.lx = ptr.x; st.ly = ptr.y;
    st.speed = lerp(st.speed, clamp(sp0 / 2200, 0, 1), 1 - Math.pow(0.02, dt));
    const hoverOn = st.introDone && ((ptr.has && ptr.inside && !touch) || ghostOn);
    st.push = lerp(st.push, hoverOn ? 0.55 + 0.45 * st.speed : 0, 1 - Math.pow(0.004, dt));
    const pushAt = ptr.has && ptr.inside ? toUv([ptr.x, ptr.y]) : (ghostOn ? toUv([ax, ay]) : [-9, -9]);
    const pressT = ptr.down ? now - ptr.downAt : 0;
    const pressUv = toUv([ptr.bx, ptr.by]);
    const steps = clamp(Math.ceil(dt * 60 - 0.001), 1, 3);
    gl.useProgram(P.sim.p); const um = P.sim.u;
    gl.uniform2f(um.uA, a[0], a[1]); gl.uniform2f(um.uB, b[0], b[1]);
    gl.uniform1f(um.uRad, rad / H); gl.uniform1f(um.uStr, str);
    gl.uniform1f(um.uDecay, decay); gl.uniform1f(um.uSub, sub);
    gl.uniform1f(um.uAspect, W / H); gl.uniform1f(um.uTime, now);
    gl.uniform4f(um.uPush, pushAt[0], pushAt[1], (L.mobile ? 70 : 105) / H, st.push);
    gl.uniform4f(um.uPress, pressUv[0], pressUv[1], Math.max(0, pressT - 0.1) * 1.6, ptr.down && st.introDone ? 1 : 0);
    gl.uniform1f(um.uDent, ptr.down && pressT < 0.16 ? 1.1 : 0);
    gl.uniform1f(um.uDt, Math.min(dt / steps, 1 / 60)); gl.uniform1f(um.uSimOn, floatFB ? 1 : 0);
    gl.uniform1i(um.uPrev, 0); gl.uniform1i(um.uPrev1, 6);
    for (let i = 0; i < steps; i++) {
      const src = mask[cur], dst = mask[1 - cur];
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb); gl.viewport(0, 0, dst.w, dst.h);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, src.tex1);
      gl.uniform1f(um.uStep, i);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      cur = 1 - cur;
    }
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, null);

    const diag = Math.hypot(W, H);
    const holdR = Math.pow(st.hold, 1.6) * diag * 1.15;
    // при скролле мозаика поднимается снизу и закрывает весь кадр, потом кадр уходит в темноту
    let all = st.all, mode = st.allMode;
    if (st.introDone) { all = smooth(0.06, 0.8, sp); mode = 0; }
    const fade = smooth(0.82, 1, sp) * 0.92;

    // ---- сцена ----
    // При неподвижных портретах карта остаётся валидной даже при изменении маски.
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texS);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texB);
    if (!sizesKey || sizesKey.x !== st.par[0] || sizesKey.y !== st.par[1] || sizesKey.k !== spreadK) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, sizes.fb);
      gl.viewport(0, 0, sizes.w, sizes.h);
      gl.useProgram(P.sizes.p);
      const us = P.sizes.u;
      gl.uniform1i(us.uS, 1); gl.uniform1i(us.uB, 2);
      gl.uniform2f(us.uView, W, H); gl.uniform1f(us.uCell, L.cell);
      gl.uniform4f(us.uEye, ...L.eye);
      gl.uniform4f(us.uRS, ...L.S); gl.uniform4f(us.uRB, ...L.B);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      sizesKey = { x: st.par[0], y: st.par[1], k: spreadK };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, mask[cur].tex);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, sizes.tex);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texW);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, texA);
    const common = (u) => {
      gl.uniform1i(u.uMask, 0); gl.uniform1i(u.uS, 1); gl.uniform1i(u.uB, 2); gl.uniform1i(u.uW, 3); gl.uniform1i(u.uAt, 4); gl.uniform1i(u.uSizes, 5);
      gl.uniform2f(u.uView, W, H); gl.uniform1f(u.uDpr, canvas.width / W); gl.uniform1f(u.uTime, now);
      gl.uniform4f(u.uEye, ...L.eye); gl.uniform4f(u.uRS, ...L.S); gl.uniform4f(u.uRB, ...L.B); gl.uniform4f(u.uRW, ...L.Wd);
      gl.uniform2f(u.uSun, st.sun[0], st.sun[1]);
      gl.uniform3f(u.uHold, ptr.x, ptr.y, holdR);
      gl.uniform2f(u.uAll, all, mode);
      gl.uniform1f(u.uCell, L.cell);
      gl.uniform1f(u.uWordIn, st.wordIn);
      gl.uniform1f(u.uFade, fade);
    };
    // 1) бумага, слово, портреты и тёмный шов под проявленными плитками
    gl.useProgram(P.bg.p); common(P.bg.u);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // 2) плитки инстансами: сначала мягкие тени на «пол», затем лицевые стороны с буфером глубины
    const ut = P.tile.u;
    gl.useProgram(P.tile.p); common(ut);
    const camT = ptr.has && ptr.inside ? [ptr.x, ptr.y] : [W * 0.5, H * 0.45];
    st.cam[0] = lerp(st.cam[0] || camT[0], camT[0], 1 - Math.pow(0.05, dt));
    st.cam[1] = lerp(st.cam[1] || camT[1], camT[1], 1 - Math.pow(0.05, dt));
    gl.uniform2i(ut.uGrid, sizes.w * 2, sizes.h * 2);
    gl.uniform3f(ut.uCam, st.cam[0], st.cam[1], 1400);
    gl.uniform3f(ut.uLight, st.sun[0], st.sun[1], 220);
    gl.uniform4f(ut.uBurst, ptr.bx, ptr.by, st.cam[0] - ptr.bx, st.cam[1] - ptr.by);
    const flight = smooth(.18, .99, sp);
    gl.uniform1f(ut.uFlight, flight);
    gl.uniform1f(ut.uLift, L.mobile ? 9 : 12);
    gl.uniform1f(ut.uSpeed, st.speed);
    const n = sizes.w * 2 * sizes.h * 2;
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    // Even the lowest tile clears the shadow cutoff at this depth.
    if (flight < .45) {
      gl.uniform1f(ut.uPass, 0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    }
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.uniform1f(ut.uPass, 1);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);

    // ---- маленькая маска: подписи и «спит ли сцена» ----
    if (!fence && sp <= .05 && frame % 5 === 0) {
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

    if (st.introDone && (sp !== sOld || dirty > 0)) {
      const opacity = (1 - smooth(.05,.35,sp)).toFixed(3);
      introLabels.forEach(el => { if (el.style.opacity !== opacity) el.style.opacity = opacity; });
    }
    if (frame % 10 === 0) {
      hintA.style.opacity = painted > 900 ? '.45' : '1';
      // вторая подсказка — только после первого движения курсора по сцене
      hintB.style.opacity = usedHold || painted === 0 ? '0' : (painted > 600 ? '.9' : '.6');
      curL.style.opacity = painted > 400 || sp > 0.02 ? '0' : '1';
    }
  }

  function resume() {
    if (scrollY > heroHeight + 10) return;
    wake();
    if (!running && st.introDone) {
      running = true;
      requestAnimationFrame(loop);
    }
  }
  window.addEventListener('resize', () => { resize(); resume(); });
  document.addEventListener('rebis:visibility', () => { if (!window.PENUMBRA_UI.paused) resume(); });
  window.addEventListener('scroll', resume, { passive: true });
  resize();
})();
