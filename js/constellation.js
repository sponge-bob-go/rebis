/* One set of stars, four shapes. Coordinates are fractions of the lunar radius. */
window.RebisConstellation = function (stage) {
  const canvas = document.createElement('canvas');
  canvas.className = 'pr-constellation';
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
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
  // Pre-render the luminous core and stellar halos once, not per particle.
  function sprite(stops) {
    const el = document.createElement('canvas');
    el.width = el.height = 192;
    const g = el.getContext('2d'), gradient = g.createRadialGradient(96,96,0,96,96,96);
    for (const [at,color] of stops) gradient.addColorStop(at,color);
    g.fillStyle = gradient;
    g.fillRect(0,0,192,192);
    return el;
  }
  const halo = sprite([[0,'#fff'],[.11,'#ebf7ffcc'],[.28,'#88bdff66'],[1,'#426cff00']]);
  const nucleus = sprite([[0,'#fff'],[.055,'#fff6d8'],[.16,'#ffc17eaa'],[.43,'#ff934538'],[1,'#ff754400']]);
  const haze = sprite([[0,'#c7e9ffad'],[.3,'#628bff55'],[1,'#2932cc00']]);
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
  function trace(points, alpha, fill) {
    if (alpha < .001) return;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    for (const [x,y] of points) ctx.lineTo(x,y);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    else ctx.stroke();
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
      last = -1;
    }
    radius = r;
    canvas.style.transform = 'translate3d('+(x-maxRadius)+'px,'+(y-maxRadius)+'px,0) scale('+(r/maxRadius)+')';
  }
  for (const star of stars) {
    star.sinPhase = Math.sin(star.phase);
    star.cosPhase = Math.cos(star.phase);
  }
  function draw(p,time) {
    if (!radius || (p===last && (p>=.95 || (p>=.74 && p<=.78)))) return;
    px += (pointer.x-px)*.085;
    py += (pointer.y-py)*.085;
    last = p;
    const R = canvas.width/2;
    ctx.setTransform(R,0,0,R,R,R);
    ctx.clearRect(-1,-1,2,2);
    ctx.strokeStyle = '#d7eaff';
    ctx.lineWidth = Math.max(.006,1/R);
    const map = smooth(.11,.25,p), build = smooth(.406,.535,p), launch = smooth(.78,.853,p);
    const galaxy = map*(1-build);
    const flight = smooth(.835,.95,p);
    const squeeze = smooth(.665,.74,p);
    const radiusScale = 1-squeeze+launch;
    if (squeeze>0) {
      const r = .085 + .14*(1-squeeze) + .62*launch;
      ctx.globalAlpha=squeeze*(1-flight);
      ctx.drawImage(halo,-r,-r,2*r,2*r);
      ctx.fillStyle='#fff';
      ctx.beginPath(); ctx.arc(0,0,.009+.04*launch,0,TAU); ctx.fill();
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
    ctx.save();
    ctx.scale(radiusScale,radiusScale);
    ctx.rotate(squeeze*(1-launch)*1.6);
    ctx.translate(px*.11*(1-map),py*.11*(1-map));
    ctx.scale(1+flight*.09,1+flight*.09);
    ctx.rotate((flight-.5)*launch*.27);
    if (galaxy > 0) {
      ctx.save();
      ctx.rotate(axis);
      ctx.scale(1,ct);
      ctx.globalAlpha = galaxy;
      ctx.drawImage(haze,-.96,-.96,1.92,1.92);
      ctx.drawImage(nucleus,-.46,-.46,.92,.92);
      ctx.restore();
    }
    for (const [i,j] of links) trace([nodes[i],nodes[j]], (1-map)*(.28+.5*drift));
    if (launch > 0) {
      const glow = ctx.createRadialGradient(0,0,0,0,0,.68);
      glow.addColorStop(0,'#fff'); glow.addColorStop(.13,'#bde6ff');
      glow.addColorStop(.45,'#367cd264'); glow.addColorStop(1,'#3064ff00');
      ctx.globalAlpha = launch*(1-flight);
      ctx.fillStyle = glow;
      ctx.fillRect(-.7,-.7,1.4,1.4);
      for (let k=0;k<8;k++) {
        const a = k*TAU/8, r = k%2 ? .38 : .78;
        trace([[0,0],[r*Math.cos(a),r*Math.sin(a)]],launch*.75*(1-flight));
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    const sw=Math.sin(time*.28), cw=Math.cos(time*.28);
    const sp=Math.sin(time*1.6), cp=Math.cos(time*1.6);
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
        // Trefoil knot, sampled as twelve fine strands, with a rotating depth axis.
        const r = o.base+.09*(o.tubeX*tubeC-o.tubeY*tubeS);
        const X = r*o.cos, Y = r*o.sin, Z = o.height+.09*(o.tubeY*tubeC+o.tubeX*tubeS);
        const depth = Y*sa + Z*ca;
        z = mix(z,depth,build);
        const scale = 1/(1-.36*depth);
        x = mix(x,X*scale,build);
        y = mix(y,(Y*ca-Z*sa)*scale,build);
      }
      x = mix(x,o.fx,launch); y = mix(y,o.fy,launch);
      const pulse = o.sinPhase*cp + o.cosPhase*sp;
      const size = o.size*(1+map*(1-launch)*(.55+z*.8));
      const brightness = (1-flight)*Math.min(1,Math.max(.06,mix(.32+.2*pulse,.74+z*.57+.12*pulse,map)));
      if (map > 0 && i%5 === 0) {
        const extent = size*(3.4+1.1*pulse);
        ctx.globalAlpha = brightness*map*.65;
        ctx.drawImage(halo,x-extent,y-extent,extent*2,extent*2);
      }
      ctx.globalAlpha = brightness;
      ctx.fillStyle = galaxy > .45 && o.radial < .28 && i%2 ? '#ffda9d' : i%4 ? '#f3faff' : '#81c5ff';
      if (size*R > 2.2) {
        ctx.beginPath();
        ctx.arc(x,y,size*.56,0,TAU);
        ctx.fill();
      } else ctx.fillRect(x-size/2,y-size/2,size,size);
    }
    ctx.restore();
    nodes.forEach(([x,y],i) => {
      const a = (1-map)*(.5+.5*smooth(0,.15,p+.08-i*.012));
      ctx.globalAlpha = a;
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(x,y,.019,0,TAU); ctx.fill();
      if (i%3===0) {
        trace([[x-.065,y],[x+.065,y]],a);
        trace([[x,y-.065],[x,y+.065]],a);
      }
    });
  }
  return {place,draw};
};
