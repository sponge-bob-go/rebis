// Стеклянная линза над манифестом. Текст в DOM остаётся доступным без WebGL.
(() => {
  'use strict';
  const section = document.querySelector('.manifest');
  if (!section || document.documentElement.classList.contains('rm')) return;
  const canvas = section.querySelector('.mf-glass');
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: false });
  if (!gl) return;

  const vertex = `#version 300 es
    void main() {
      vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
      gl_Position = vec4(p * 2. - 1., 0., 1.);
    }`;
  const fragment = `#version 300 es
    precision highp float;
    uniform vec2 size, center;
    uniform float radius, reveal;
    uniform sampler2D typeMap, landscape;
    out vec4 color;

    void main() {
      vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
      vec2 v = (p - center) / radius;
      float r = length(v);
      float edge = (1. - r) * radius;
      float shade = length(v - vec2(.07,.135));
      if (edge < -1.) {
        float shadow = .32 * exp(-max(0.,shade-.83)*6.);
        float caustic = exp(-abs(shade-1.08)*24.)*max(0.,v.y);
        shadow *= 1.-.85*caustic;
        color = vec4(.12,.15,.18, shadow * (1.-reveal));
        return;
      }

      // Сферическая поверхность сильнее преломляет свет у фаски.
      float z = sqrt(max(0.,1.-r*r));
      vec2 dir = v / max(.001,r);
      vec2 ray = refract(vec3(0.,0.,-1.),vec3(v,z),1./1.51).xy;
      vec2 uv = (p + ray * radius * (.39 - .22*pow(r,6.))) / size;
      vec2 split = ray * (.7 + 2.8*pow(r,8.)) / size;
      vec3 glass = vec3(texture(typeMap,uv-split).r,
                        texture(typeMap,uv).g,texture(typeMap,uv+split).b);
      float light = dot(dir,normalize(vec2(-.8,-1.) + .8*(center/size-.5)));
      vec3 reflection = texture(landscape, .5 + vec2(.47,-.47)*dir*(1.-2.*z)).rgb;
      glass *= mix(vec3(1.),vec3(.70,.81,.88),pow(r,5.));
      glass = mix(glass,reflection,.02 + .86*pow(r,9.));
      glass += .22 * pow(max(light,0.),5.) * smoothstep(.5,.95,r);
      glass += .48 * pow(abs(light),7.) * exp(-abs(r-.926)*92.);
      glass *= 1. - .67 * smoothstep(.956,.99,r);
      // Световые полосы на полированной кромке и отражение софтбокса.
      float angle = atan(dir.y,dir.x) + center.x/size.x;
      float stripes = .5 + .5*cos(132.*r + 3.*sin(angle*3.));
      glass *= 1. - .48*stripes*smoothstep(.86,.97,r);
      glass += (.25 + .7*pow(abs(sin(angle*2.)),8.))*exp(-abs(r-.965)*210.);
      glass += .62*exp(-abs(r-.855)*55.)*pow(max(light,0.),13.);
      glass += .84 * smoothstep(.985,.999,r) * (.55+.45*light);
      float rim = smoothstep(.90,.99,r);
      color = vec4(glass,smoothstep(-1.,1.,edge)*mix(1.,rim,reveal));
    }`;

  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER, vertex);
  attach(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  const uniform = name => gl.getUniformLocation(program, name);
  const size = uniform('size'), center = uniform('center');
  const radius = uniform('radius'), reveal = uniform('reveal');
  function upload(name, unit) {
    const texture = gl.createTexture();
    gl.uniform1i(uniform(name), unit);
    return source => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    };
  }
  const setText = upload('typeMap', 0);
  const setArt = upload('landscape', 1);
  const stage = section.querySelector('.mf-stage');
  const work = section.querySelector('.work-intro');
  const sheet = section.querySelector('.mf-sheet');
  const anchor = section.querySelector('.mf-anchor');
  const lines = section.querySelectorAll('.mf-text span');
  const butterfly = document.createElement('div');
  butterfly.className = 'mf-morpho';
  butterfly.setAttribute('aria-hidden','true');
  for (const part of ['wing-left','wing-right','body']) {
    const piece = new Image();
    piece.alt = '';
    piece.src = 'cases/morpho/assets/art/morpho-' + part + '.webp';
    butterfly.append(piece);
  }
  const paper = document.createElement('canvas');
  const ctx = paper.getContext('2d');
  let width, height, scale, progress = 0;
  let mouseX = 0, mouseY = 0, targetX = 0, targetY = 0, frame = 0;

  function resize() {
    width = stage.clientWidth;
    height = stage.clientHeight;
    scale = Math.min(devicePixelRatio, 1.65, 2300 / Math.max(width,height));
    canvas.width = paper.width = Math.round(width * scale);
    canvas.height = paper.height = Math.round(height * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(size, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#f9f9f5';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#161616';
    ctx.textAlign = 'left';
    const style = getComputedStyle(lines[0]);
    ctx.font = style.fontSize + ' ' + style.fontFamily;
    ctx.letterSpacing = style.letterSpacing;
    const top = stage.getBoundingClientRect().top;
    for (const line of lines) {
      ctx.fillText(line.textContent, line.getBoundingClientRect().left, line.lastElementChild.getBoundingClientRect().top - top);
    }
    setText(paper);
    draw();
  }

  function smooth(a, b) {
    const t = Math.max(0, Math.min(1, (progress-a)/(b-a)));
    return t*t*(3-2*t);
  }

  function draw() {
    const portrait = width <= height;
    const travel = smooth(0,.42);
    const open = smooth(.68,1);
    const fade = smooth(.35,.64);
    const small = portrait ? Math.min(width*.32,height*.18) : Math.min(width*.21,height*.34);
    const lens = small + (Math.hypot(width,height)*.58-small)*open;
    const startX = portrait ? .66 - .2*travel : .79 - .16*travel;
    const startY = portrait ? .71 - .10*travel : .39 + .16*travel;
    const x = width*(.5 + (startX-.5 + mouseX)*(1-open));
    const y = height*(.5 + (startY-.5 + mouseY)*(1-open));

    // Бабочка из Morpho сначала видна через стекло, затем поднимается над ним.
    const lift = smooth(.49,.91);
    const wing = small*(1.05 + .32*fade - .65*lift);
    const angle = 15 + 40*Math.pow(Math.sin(progress*17), 4);
    const bx = x + small*(.29*(1-fade) + .43*lift) - mouseX*width*.3;
    const by = y - small*(.21 + .45*lift) - mouseY*height*.3;
    butterfly.style.width = small + 'px';
    butterfly.style.setProperty('--fold', angle+'deg');
    butterfly.style.transform = `translate3d(${bx}px,${by}px,0) translate(-50%,-50%) scale(${wing/small}) rotate(${-24+46*travel-32*lift}deg)`;
    butterfly.style.opacity = 1-smooth(.91,1);
    work.style.clipPath = fade === 0 ? 'circle(0)' :
      `circle(${lens}px at ${x}px ${y}px)`;
    work.style.opacity = fade;
    sheet.style.setProperty('--exit', smooth(.39,.66));
    work.style.setProperty('--entry', smooth(.83,.99));
    gl.uniform2f(center, x*scale, y*scale);
    gl.uniform1f(radius, lens*scale);
    gl.uniform1f(reveal, fade);
    // Вне границ стекла и его тени фрагментный шейдер не нужен.
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (open === 1) return;
    const extent = Math.ceil(lens * scale * 1.8);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(Math.floor(x*scale)-extent, Math.floor((height-y)*scale)-extent, extent*2, extent*2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
  }

  function follow() {
    mouseX += (targetX-mouseX)*.12;
    mouseY += (targetY-mouseY)*.12;
    draw();
    frame = Math.abs(targetX-mouseX)+Math.abs(targetY-mouseY) > .0003
      ? requestAnimationFrame(follow) : 0;
  }
  function move(x, y) {
    targetX = x;
    targetY = y;
    if (!frame) frame = requestAnimationFrame(follow);
  }

  const image = new Image();
  image.src = 'cases/morpho/assets/art/morpho-painted-valley.webp';
  Promise.all([image.decode(), document.fonts.ready]).then(() => {
    setArt(image);
    stage.append(butterfly);
    work.removeAttribute('id');
    anchor.id = 'work';
    section.classList.add('is-optical');
    for (const line of lines) line.append(document.createElement('i'));
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    stage.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse' && progress < .99) {
        move((e.clientX/width-.5)*.24, (e.clientY/height-.5)*.24);
      }
    });
    stage.addEventListener('pointerleave', () => move(0,0));
    const update = self => {
      progress = self.progress;
      if (!frame) draw();
    };
    const trigger = ScrollTrigger.create({
      trigger: section, start: 'top top', end: 'bottom bottom',
      onUpdate: update, onRefresh: update
    });
    canvas.addEventListener('webglcontextlost', () => {
      butterfly.remove();
      trigger.kill();
      observer.disconnect();
      section.classList.remove('is-optical');
      work.removeAttribute('style');
      sheet.style.removeProperty('--exit');
      anchor.removeAttribute('id');
      work.id = 'work';
      ScrollTrigger.refresh();
    });
    ScrollTrigger.refresh();
  }).catch(error => console.warn('Rebis lens', error));
})();
