// Two swept, rounded arcs. The studio reflections are calculated in view space.
const vertex = `#version 300 es
in vec3 arc;
uniform vec3 view;
out vec3 normal, position;
out vec2 uv;
flat out float side;
mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
void main(){
 float u=arc.x,v=arc.y,s=arc.z;
 float a=clamp(u,.69,5.593185);
 float cap=(u-a)*3.65;
 vec3 radial=vec3(cos(a),sin(a),0.);
 vec3 tangent=vec3(-sin(a),cos(a),0.);
 vec3 n=cos(cap)*(radial*cos(v)+vec3(0,0,sin(v)))+sin(cap)*tangent;
 vec3 p=radial+n*.312;
 p.z*=1.23;
 n.z/=1.23;
 p.yz=turn(-s*.59+.08)*p.yz;
 n.yz=turn(-s*.59+.08)*n.yz;
 p.x+=s*.726;
 p.xz=turn(view.x)*p.xz;
 n.xz=turn(view.x)*n.xz;
 p.yz=turn(view.y)*p.yz;
 n.yz=turn(view.y)*n.yz;
 p.xy=turn(view.z)*p.xy;
 n.xy=turn(view.z)*n.xy;
 normal=n;position=p;uv=vec2(u,v);side=s;
 gl_Position=vec4(p.x/2.37,p.y/1.76,-p.z*.5,1.-p.z*.084);
}`;
const fragment = `#version 300 es
precision highp float;
in vec3 normal,position;
in vec2 uv;
flat in float side;
out vec4 color;
uniform float light;
float band(float x,float w){return exp(-x*x/(w*w));}
void main(){
 vec3 n=normalize(normal);
 vec3 eye=normalize(vec3(0.,0.,11.)-position);
 float f=1.-clamp(dot(n,eye),0.,1.);
 float u=uv.x, v=uv.y;
 float ridges=sin(63.*v+3.*sin(u*2.))*.5+.5;
 vec3 r=reflect(-eye,n);
 float d=r.y+.34*r.x+.145*sin(r.x*3.+light)+.14*position.x;
 float k=r.z+.42*r.x-.13*sin(3.*u+light);
 bool blue=side<0.;
 vec3 base=blue?vec3(.045,.095,.64):vec3(.91,.07,.018);
 vec3 tint=blue?vec3(.05,.62,1.):vec3(1.,.425,.075);
 vec3 edge=blue?vec3(.64,.46,1.):vec3(1.,.16,.44);
 vec3 c=base*(.43+.54*smoothstep(-.6,.5,d)+.45*cos(v*4.+u));
 c+=tint*(.5*band(k-.56,.28)+.37*band(d+.7,.27)+.45*band(r.x-.7,.23));
 c+=edge*(.5*band(k+.61,.23)+.55*band(d+.28,.24));
 c*=.61+.39*smoothstep(-.37,.54,position.z);
 float strip=band(d-.63,.095)+.8*band(k-.8,.056)+.86*band(k+.75,.047)+.85*band(d+1.,.045);
 c+=mix(tint,vec3(1.),.52)*strip*.84;
 c+=.37*vec3(1.,.98,1.)*(band(d-.78,.016)+band(k-.29,.012)+band(d+.53,.022));
 c+=tint*.7*pow(f,2.)+vec3(.78,.88,1.)*pow(f,8.);
 c+=mix(tint,vec3(1.),.34)*pow(ridges,6.)*(.11+.43*f+.24*band(d,.55));
 c+=vec3(1.)*pow(max(0.,dot(r,normalize(vec3(-.56,.68,.42)))),48.);
 color=vec4(c,1.);
}`;
export function sculpture(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!gl) return;
  const program = gl.createProgram();
  for (const [kind, src] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const vertices = [],
    indices = [],
    slices = 96,
    steps = 48;
  for (const side of [-1, 1]) {
    for (let i = 0; i <= slices; i++)
      for (let j = 0; j <= steps; j++) {
        const index = vertices.length / 3,
          b = index + steps + 1;
        vertices.push(0.26 + (i * (Math.PI * 2 - 0.52)) / slices, (j * Math.PI * 2) / steps, side);
        if (i < slices && j < steps) indices.push(index, index + 1, b, b, index + 1, b + 1);
      }
  }
  const buffer = (type, data) => {
    gl.bindBuffer(type, gl.createBuffer());
    gl.bufferData(type, data, gl.STATIC_DRAW);
  };
  buffer(gl.ARRAY_BUFFER, new Float32Array(vertices));
  buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices));
  const arc = gl.getAttribLocation(program, 'arc');
  gl.enableVertexAttribArray(arc);
  gl.vertexAttribPointer(arc, 3, gl.FLOAT, false, 0, 0);
  gl.enable(gl.DEPTH_TEST);
  const view = gl.getUniformLocation(program, 'view'),
    light = gl.getUniformLocation(program, 'light');
  return (x = 0, y = 0, t = 0) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform3f(
      view,
      0.16 + x * 0.32 + 0.08 * Math.sin(t),
      -0.04 + y * 0.34 + 0.08 * Math.sin(t * 0.8),
      0.25 + 0.075 * Math.sin(t * 0.67) + x * 0.06,
    );
    gl.uniform1f(light, t * 0.85 + x);
    gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
  };
}

export function mountMonogram(container) {
  const canvas = container.querySelector('canvas');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  if (motion.matches || navigator.connection?.saveData) return;
  const width = Math.min(760, Math.round(canvas.clientWidth * Math.min(1.5, devicePixelRatio)));
  canvas.width = width;
  canvas.height = Math.round((width * 1.76) / 2.25);
  const draw = sculpture(canvas);
  if (!draw) return;
  let x = 0,
    y = 0,
    targetX = 0,
    targetY = 0,
    frame = 0,
    last = 0,
    time = 0,
    visible = false,
    scrolling = false,
    scrollTimer = 0;
  function animate(now) {
    frame = 0;
    if (!container.isConnected) return dispose();
    if (
      !visible ||
      scrolling ||
      motion.matches ||
      document.hidden ||
      document.querySelector('dialog[open]:not(.talk-panel)')
    )
      return;
    frame = requestAnimationFrame(animate);
    if (last && now - last < 15) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    time += dt * 0.72;
    const ease = 1 - Math.exp(-5.4 * dt);
    x += (targetX - x) * ease;
    y += (targetY - y) * ease;
    draw(x, y, time);
    if (!canvas.hasAttribute('data-live')) {
      canvas.dataset.live = '';
      canvas.style.opacity = '1';
    }
  }
  function onScroll() {
    scrolling = true;
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      scrolling = false;
      last = 0;
      refresh();
    }, 110);
  }
  function still() {
    canvas.removeAttribute('data-live');
    canvas.style.opacity = '0';
  }
  function refresh() {
    if (!container.isConnected) return dispose();
    if (motion.matches) still();
    if (!frame && !scrolling) frame = requestAnimationFrame(animate);
  }
  function dispose() {
    cancelAnimationFrame(frame);
    clearTimeout(scrollTimer);
    window.removeEventListener('scroll', onScroll);
    observer.disconnect();
    dialogs.disconnect();
    document.removeEventListener('visibilitychange', refresh);
    document.removeEventListener('pagerendered', refresh);
    motion.removeEventListener('change', refresh);
    still();
    canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  }

  window.addEventListener('scroll', onScroll, { passive: true });

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  });
  const dialogs = new MutationObserver(refresh);
  dialogs.observe(document.body, { childList: true });
  observer.observe(container);
  motion.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);
  document.addEventListener('pagerendered', refresh);
  canvas.addEventListener('webglcontextlost', () => {
    still();
    visible = false;
  });
  container.onpointermove = (e) => {
    const rect = container.getBoundingClientRect();
    targetX = (2 * (e.clientX - rect.left)) / rect.width - 1;
    targetY = (2 * (e.clientY - rect.top)) / rect.height - 1;
  };
  container.onpointerleave = () => {
    targetX = targetY = 0;
  };
}
