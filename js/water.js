/* Two moving wave fields share a periodic map of surface slopes. */
(() => {
  'use strict';
  const cover = document.querySelector('.ct-cover');
  if (!cover) return;
  const type = cover.querySelector('.ct-type');
  let water = cover.querySelector('.ct-water');
  const ink = type.getContext('2d');
  if (!ink) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const N = 256, count = 6, tau = Math.PI * 2;
  const drops = new Float32Array(count * 4);
  let next = 0, near = false, entered = false, raf = 0, renderer, map;
  let lastX = -1e4, lastY = -1e4, lastTime = -1;
  let width = 0, height = 0, ratio = 0, shore = 0;
  const clock = () => performance.now() * .001;
  const clamp = x => Math.max(0, Math.min(1, x));

  // One panoramic reflection, prepared once from the same artwork as the page.
  const echoes = document.createElement('canvas');
  echoes.width=2048; echoes.height=512;
  const sky = echoes.getContext('2d');
  let preparing=false;
  function prepareSky(){
    if (preparing) return;
    preparing=true;
    sky.fillStyle='#061121';
    sky.fillRect(0,0,2048,512);
    const corona=sky.createRadialGradient(1650,262,0,1650,262,370);
    for(const [at,color] of [[0,'#030914'],[.411,'#050813'],[.417,'#ffffff'],[.44,'#c4efff'],[.55,'#3977ac'],[1,'#061121']]) corona.addColorStop(at,color);
    sky.fillStyle=corona;
    sky.fillRect(1280,0,768,512);
    const panels=[
      ['cases/morpho/assets/art/morpho-wing-left',8,54,208,372],
      ['cases/morpho/assets/art/morpho-wing-right',216,54,208,372],
      ['img/cases/morpho',432,72,304,190],
      ['img/cases/versana',594,232,318,199],
      ['img/sergey',868,54,260,404],['img/bogdan',1090,54,260,404]
    ];
    Promise.all(panels.map(async ([src,x,y,w,h])=>{
      const img=new Image();
      img.src=src+'.webp';
      try { await img.decode(); return [img,x,y,w,h]; } catch { return null; }
    })).then(parts=>{
      for (const part of parts) if (part) sky.drawImage(...part);
      renderer?.upload?.();
      if (still.matches && entered) renderer?.draw(0);
    });
  }

  // Integer frequencies give a seamless tile. The two pairs of channels are
  // independent derivatives, so waves can cross without sliding in unison.
  function slopes() {
    const lut = Float32Array.from({length:N}, (_,i) => Math.sin(i*tau/N));
    const data = new Uint8Array(N*N*4);
    const waves = [[1,3],[2,5],[-3,7],[1,8],[-1,4],[4,9],[-4,11],[3,13],[-5,8],[6,14],[-2,17],[2,10]];
    let seed = 472;
    for (let pair=0; pair<2; pair++) {
      const field = new Float32Array(N*N*2);
      for (const [dx,dy] of waves) {
        seed = (seed*16807)%2147483647;
        const amp = 1/Math.hypot(dx,dy);
        for (let y=0,i=0;y<N;y++) {
          const phase = y*dy+seed;
          for (let x=0;x<N;x++) {
            const v = lut[(phase+x*dx)&255]*amp;
            field[i++] += v*dx;
            field[i++] += v*dy;
          }
        }
      }
      for(let i=0;i<N*N;i++) {
        data[i*4+pair*2] = 255*clamp(.5+field[i*2]*.147);
        data[i*4+pair*2+1] = 255*clamp(.5+field[i*2+1]*.059);
      }
    }
    return data;
  }

  const fragment = `
    precision highp float;
    uniform sampler2D letters, slopes, memories;
    uniform vec2 size;
    uniform float time;
    uniform vec4 drops[6];
    void main(){
      vec2 uv = gl_FragCoord.xy / size;
      float y = 1. - uv.y, aspect = size.x / size.y;
      // Foreshortening increases towards the far shore.
      float perspective = 1. / (.48 + y);
      vec2 p = vec2((uv.x-.5)*aspect*.32, -1.72)*perspective;
      vec2 wind = time*vec2(.042,.073);
      vec2 a = texture2D(slopes,p+wind).rg-.5;
      vec2 b = texture2D(slopes,p*1.93-wind*1.28+a*.033).ba-.5;
      vec2 c = texture2D(slopes,p*4.65+wind*1.7+b*.072).rg-.5;
      vec2 n = a*.68 + b*.41 + c*.24;
      vec2 rings = vec2(0.);
      for(int i=0;i<6;i++) {
        vec4 drop = drops[i];
        float age = time - drop.z;
        if(age <= 0. || age >= 2.45 || drop.w == 0.) continue;
        vec2 delta = (vec2(uv.x,y)-drop.xy)*vec2(aspect,2.4-.85*drop.y);
        float radius = age*.49;
        if(abs(delta.x)>radius+.16 || abs(delta.y)>radius+.16) continue;
        float dist = length(delta);
        float front = dist-radius;
        if(front > .12 || front < -.32) continue;
        float phase = front*(67.+front*46.) + n.y*.64;
        float fade = smoothstep(0.,.09,age)*(1.-smoothstep(.0,2.45,age));
        float w = (1.-smoothstep(.0,.22,abs(front+.045)))*fade*drop.w;
        rings += delta/max(.015,dist)*sin(phase)*w;
      }
      n += rings*vec2(.6,.5);
      float depth = smoothstep(.0,1.,y);
      float distortion = .012 + .56*y + .16*depth;
      vec2 offset = n * vec2(.36/aspect,.96)*distortion;
      vec2 reflected = vec2(uv.x,1.-y*.99) + offset;
      float m = texture2D(letters,clamp(reflected,.001,.999)).r;
      float sky = smoothstep(.0,.94,y-n.y*.27);
      vec3 light = mix(vec3(.972,.974,.96),vec3(.22,.41,.59),sky);
      vec3 dark = mix(vec3(.033,.039,.047),vec3(.035,.106,.177),sky);
      vec3 col = mix(dark,light,m);
      // Only crests facing the light pick up a silver reflection.
      float tilt = n.y+.26*n.x;
      float glint = smoothstep(.22,.42,tilt-.36*rings.y-.11*rings.x) * (.6+.4*c.y);
      col += (vec3(.12,.165,.20)*tilt + vec3(.88,.94,1.)*glint)*smoothstep(.0,.18,y);
      col = mix(col,vec3(10.,20.,34.)/255.,smoothstep(.26,1.,y-.22*n.y*(1.-depth)));
      vec2 echoUV = vec2(uv.x,1.14-y*1.35) + offset*vec2(.52,.26);
      vec3 echo = texture2D(memories,clamp(echoUV,.001,.999)).rgb;
      float sweep = .5+.5*cos(6.283*uv.x-time*.71);
      float strength = smoothstep(.19,.62,y)*(1.-smoothstep(.74,1.,y));
      col += vec3(.56,.82,1.)*dot(echo,vec3(.23,.61,.16))*strength*(.27+.5*sweep);
      gl_FragColor = vec4(col,1.);
    }`;

  function gpu() {
    const options = {alpha:false, antialias:false, depth:false, preserveDrawingBuffer:still.matches};
    const gl = water.getContext('webgl2',options) || water.getContext('webgl',options);
    if (!gl) return null;
    const program = gl.createProgram();
    const vertex = 'attribute vec2 pos; void main(){gl_Position=vec4(pos,0.,1.);}';
    for (const [kind,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
      console.warn('Rebis water', gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      return null;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    const pos = gl.getAttribLocation(program,'pos');
    gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
    gl.enableVertexAttribArray(pos);
    const loc = name => gl.getUniformLocation(program,name);
    const size = loc('size'), time = loc('time'), sources = loc('drops[0]');
    if (!map) map=slopes();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,N,N,0,gl.RGBA,gl.UNSIGNED_BYTE,map);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.uniform1i(loc('slopes'),1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.uniform1i(loc('memories'),2);
    function upload(){
      gl.activeTexture(gl.TEXTURE2);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,echoes);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.activeTexture(gl.TEXTURE0);
    }
    upload();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    return {
      upload, limit:gl.getParameter(gl.MAX_TEXTURE_SIZE),
      resize(){
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,type);
        gl.viewport(0,0,water.width,water.height);
        gl.uniform2f(size,water.width,water.height);
      },
      draw(t){
        gl.uniform1f(time,t);
        gl.uniform4fv(sources,drops);
        gl.drawArrays(gl.TRIANGLES,0,3);
      }
    };
  }

  function fallback() {
    // A canvas cannot switch context types after WebGL initialization.
    const copy = water.cloneNode(false);
    water.replaceWith(copy);
    water = copy;
    const ctx = water.getContext('2d',{alpha:false});
    if (!ctx) return null;
    let tint;
    return {
      limit:8192,
      resize() {
        tint = ctx.createLinearGradient(0,0,0,water.height);
        tint.addColorStop(0,'rgba(160,199,226,.03)');
        tint.addColorStop(.47,'rgba(68,109,151,.47)');
        tint.addColorStop(.86,'rgba(13,31,53,.94)');
        tint.addColorStop(1,'#0a1422');
      },
      draw(t) {
        const w=water.width,h=water.height;
        ctx.fillStyle='#f4f4f2';
        ctx.fillRect(0,0,w,h);
        for(let row=0; row<h; row++){
          const y=row/h, phase=36*Math.log(1+y*4);
          const wave=Math.sin(phase+t*1.1)+.52*Math.sin(phase*2.7-t*1.8)+.24*Math.sin(phase*5.7+t*2);
          const shift=(.012+y)*wave;
          const sy=clamp(1-y+shift*.07)*(type.height-1);
          ctx.drawImage(type,0,sy,w,1,shift*h*.054,row,w,1);
          if(y>.2 && y<.93) {
            ctx.globalAlpha=.48*Math.sin((y-.2)*Math.PI/.73);
            ctx.drawImage(echoes,0,clamp(1.14-y*1.35+shift*.04)*511,2048,1,shift*h*.05,row,w,1);
            ctx.globalAlpha=1;
          }
        }
        for(let i=0;i<drops.length;i+=4){
          const age=t-drops[i+2];
          if (!drops[i+3] || age<=0 || age>2.45) continue;
          const x=w*drops[i], y=h*drops[i+1];
          for(let j=0;j<4;j++){
            const r=h*(age*.49-j*.047);
            if(r<=0) break;
            ctx.globalAlpha=.46*drops[i+3]*(1-age/2.45)*(1-j*.19);
            ctx.beginPath();
            ctx.ellipse(x,y,r,r*.49,0,0,tau);
            ctx.lineWidth=Math.max(1,h*.012);
            ctx.strokeStyle='#173653';
            ctx.stroke();
            ctx.lineWidth=Math.max(1,h*.005);
            ctx.strokeStyle='#f9ffff';
            ctx.stroke();
          }
        }
        ctx.globalAlpha=1;
        ctx.fillStyle=tint;
        ctx.fillRect(0,0,w,h);
      }
    };
  }

  function resize() {
    if (!renderer) return;
    const w=cover.clientWidth, h=water.clientHeight;
    if (!w || !h) return;
    const dpr=Math.min(devicePixelRatio,renderer.limit/Math.max(w,h));
    if (w===width && h===height && dpr===ratio) return;
    width=w; height=h; ratio=dpr;
    type.width=water.width=Math.round(w*dpr);
    type.height=Math.round(type.width*.27);
    water.height=Math.round(h*dpr);
    ink.font='400 300px "Bodoni Moda", serif';
    const m=ink.measureText('AM03.');
    const scale=type.width*.935/((m.actualBoundingBoxLeft+m.actualBoundingBoxRight)||m.width);
    ink.fillStyle='#f4f4f2';
    ink.fillRect(0,0,type.width,type.height);
    ink.translate(type.width*.0325+(m.actualBoundingBoxLeft||0)*scale,type.height-(m.actualBoundingBoxDescent||0)*scale-1);
    ink.scale(scale,scale);
    ink.fillStyle=ink.strokeStyle='#161616';
    ink.lineWidth=.95;
    ink.fillText('AM03.',0,0);
    ink.strokeText('AM03.',0,0);
    shore=type.clientHeight;
    renderer.resize();
    renderer.draw(still.matches ? 0 : clock());
  }
  // Position each falling star in the same coordinates as the ripple shader.
  const rain = [.31,.73,.16,.56,.87,.41].map((x,i)=>{
    const el=document.createElement('i');
    el.className='ct-drop';
    el.style.left=(x*100)+'%';
    cover.append(el);
    return {el,x,y:[.28,.42,.18,.32,.23,.35][i],delay:[0,.43,.83,1.12,1.54,2.03][i]};
  });
  let rainStart = -10;
  function fall(t) {
    if (t-rainStart>4) return;
    let complete=true;
    for (const star of rain) {
      if (star.done) continue;
      const age=t-rainStart-star.delay;
      if (age<0) { complete=false; continue; }
      const k=clamp(age/1.18);
      const top=shore+height*star.y;
      const y=top*(.1*k+.9*k*k);
      star.el.style.transform='translate3d(-50%,'+y+'px,0) scaleY('+(1+k*1.7)+')';
      star.el.style.opacity=String(Math.min(1,k*6));
      if (k===1) {
        star.el.style.opacity='0';
        star.done=true;
        drop(star.x,star.y,t,.74);
      } else complete=false;
    }
    if (complete) rainStart=-10;
  }
  // на 120 Гц вода рисуется через кадр (perf.fpsCap в js/config.js)
  let painted=0;
  function loop(now) {
    raf=requestAnimationFrame(loop);
    const cap=window.PENUMBRA_UI.quality?.capMs||0;
    if (now-painted<cap) return;
    painted=now;
    fall(now*.001);
    renderer.draw(now*.001);
  }
  function drop(x,y,t,k) {
    drops.set([x,y,t,k],next*4);
    next=(next+1)%count;
  }
  function pointer(e) {
    if (!entered || still.matches) return;
    const now=clock(), move=e.type==='pointermove';
    if (move && (now-lastTime<.078 || Math.hypot(lastX-e.clientX,lastY-e.clientY)<14)) return;
    const r=water.getBoundingClientRect();
    drop((e.clientX-r.left)/r.width,Math.max(.055,(e.clientY-r.top)/r.height),now,move ? .38 : 1);
    lastX=e.clientX; lastY=e.clientY; lastTime=now;
  }
  function sync() {
    cancelAnimationFrame(raf);
    for (const star of rain) star.el.style.opacity='0';
    if (!renderer || window.PENUMBRA_UI.paused || !entered) return;
    resize();
    if (still.matches) { drops.fill(0); renderer.draw(0); return; }
    rainStart=clock();
    drops.fill(0);
    for(const star of rain) star.done=false;
    raf=requestAnimationFrame(loop);
  }
  const viewport = new IntersectionObserver(([entry])=>{
    entered=entry.isIntersecting;
    sync();
  });
  function mount(cpu=false) {

    renderer=(!cpu && gpu()) || fallback();
    if (!renderer) {
      cover.classList.remove('is-water');
      return;
    }
    width=0;
    cover.classList.add('is-water');
    resize();
    viewport.observe(water);
  }
  water.addEventListener('webglcontextlost',()=>{
    cancelAnimationFrame(raf);
    viewport.disconnect();
    entered=false;
    mount(true);
  },{once:true});
  cover.addEventListener('pointermove',pointer,{passive:true});
  cover.addEventListener('pointerdown',pointer,{passive:true});
  document.addEventListener('rebis:visibility',sync);
  still.addEventListener?.('change',sync);
  document.fonts.ready.then(()=>{
    new IntersectionObserver(([entry])=>{
      near=entry.isIntersecting;
      if (!near) return;
      prepareSky();
      if (!renderer) mount();
      else resize();
    },{rootMargin:'100% 0px'}).observe(cover);
    new ResizeObserver(()=>{ if(near) resize(); }).observe(cover);
    addEventListener('resize',()=>{ if(near) resize(); });
  });
})();

