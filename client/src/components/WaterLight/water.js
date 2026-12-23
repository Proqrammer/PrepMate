import { CELL, createSurface } from './surface';

/**
 * Caustics: a surface made of a few waves bends the sunlight; where the bent rays meet, the ground is bright.
 * The brightness is 1 / |det(I + depth · H)|, H = second derivatives of the surface. Red, green and blue bend a little
 * differently, which gives the coloured seams.
 * Waves of the surface (surface.js) are seen in two ways: the net looks bent through their slopes, and their crests gather light.
 */
const VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAGMENT = `
precision highp float;
uniform vec2 size,cells;uniform float time,scale,net;uniform vec3 shade,deep;uniform sampler2D surface;
const float calm=128./255.;
void wave(vec2 q,vec2 k,float speed,float a,inout vec2 g,inout vec3 h){
  float s=dot(q,k)+time*speed,c=cos(s)*a,n=-sin(s)*a;g+=k*c;h+=vec3(k.x*k.x,k.y*k.y,k.x*k.y)*n;
}
void main(){
  vec2 px=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y)/scale;
  vec2 at=(px/${CELL}.+1.)/cells;vec3 tide=texture2D(surface,at).xyz-calm;
  vec2 q=px/84.+.7*tide.xy;
  q+=.42*vec2(sin(q.y*.7+time*.11),cos(q.x*.6-time*.09));
  vec2 g=vec2(0.);vec3 h=vec3(0.);
  wave(q,vec2(1.10,.42),.62,.34,g,h);wave(q,vec2(-.55,1.24),.55,.30,g,h);wave(q,vec2(1.62,-1.08),.80,.135,g,h);
  wave(q,vec2(.48,2.05),-.72,.115,g,h);wave(q,vec2(-2.25,-.72),.92,.082,g,h);wave(q,vec2(2.05,2.20),-.98,.05,g,h);
  wave(q,vec2(-1.30,3.10),1.12,.034,g,h);
  vec3 d=vec3(1.2,1.25,1.3);
  vec3 det=(1.+d*h.x)*(1.+d*h.y)-d*d*h.z*h.z;
  vec3 light=.17/(abs(det)+.13);light=light*light*.46+light*.42;light=clamp(light-.12,0.,1.1);
  vec2 seam=1.2*tide.xy/cells;vec3 crest=vec3(texture2D(surface,at-seam).z-calm,tide.z,texture2D(surface,at+seam).z-calm);
  vec2 uv=gl_FragCoord.xy/size;
  vec3 ground=mix(deep,shade,smoothstep(-.1,.85,uv.y*.75+uv.x*.35))*(1.+.45*min(crest,0.));
  gl_FragColor=vec4(mix(ground,vec3(1.),clamp(light*net+1.7*sqrt(net)*max(crest,0.),0.,1.)),1.);
}`;

/** Any CSS colour as three numbers from 0 to 1. */
const rgb = (colour) => {
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  pen.fillStyle = colour;
  pen.fillRect(0, 0, 1, 1);
  return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => value / 255);
};

const FRAME_MS = 1000 / 30;
const MAX_PIXELS = 900_000; // more would not look better, only cost more
const JUMP_S = 1.12; // time between two jumps of the raft

/**
 * Draws the water into a canvas; the pointer moves it. `raft`: an element that lies on the water. It falls on it at the end of its
 * CSS animation, and the waves rock it. Returns null when WebGL is missing, otherwise { run(on), work(on), stop() }.
 */
export function startWater(canvas, raft) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(program, 0, 'p');
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const at = Object.fromEntries(['size', 'cells', 'time', 'scale', 'net', 'shade', 'deep'].map((name) => [name, gl.getUniformLocation(program, name)]));

  const surface = createSurface();
  const listeners = new AbortController();
  let time = 7;
  let last = 0;
  let frame = 0;
  let wanted = false;
  let seen = true;
  let running = false;
  let working = false;
  let jumped = 0;

  const showWaves = () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, ...surface.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, surface.read());
  const draw = () => {
    gl.uniform1f(at.time, time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const colours = () => {
    const style = getComputedStyle(canvas.parentElement);
    gl.uniform3fv(at.shade, rgb(style.color));
    gl.uniform3fv(at.deep, rgb(style.outlineColor));
    gl.uniform1f(at.net, Number(style.getPropertyValue('--pm-water-net')) || 1);
    draw();
  };
  const fit = () => {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const scale = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(MAX_PIXELS / (width * height)));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(at.size, canvas.width, canvas.height);
    gl.uniform1f(at.scale, scale);
    surface.fit(width, height);
    gl.uniform2f(at.cells, ...surface.size);
    showWaves();
    draw();
  };
  const placeRaft = () => {
    const pool = canvas.getBoundingClientRect();
    const box = raft.getBoundingClientRect();
    surface.place(box.left - pool.left, box.top - pool.top, box.width, box.height);
  };
  const rockRaft = () => {
    placeRaft();
    const { lift, x, y } = surface.rock();
    raft.style.transform = surface.awake ? `perspective(700px) scale(${1 + lift * 0.06}) rotateX(${x * 12}deg) rotateY(${y * -12}deg)` : '';
  };
  const jump = () => {
    placeRaft();
    surface.land();
    jumped = time;
  };
  const tick = (now) => {
    frame = requestAnimationFrame(tick);
    // The slow light is content with 30 pictures in a second, waves are not.
    if (now - last < (surface.awake ? FRAME_MS / 2 : FRAME_MS) - 4) return;
    const seconds = Math.min(now - last, 100) / 1000;
    time += seconds;
    last = now;
    if (working && time - jumped > JUMP_S) jump();
    if (surface.awake) {
      surface.run(seconds);
      showWaves();
      if (raft) rockRaft();
    }
    draw();
  };
  const sync = () => {
    cancelAnimationFrame(frame);
    running = wanted && seen && !document.hidden;
    if (running) frame = requestAnimationFrame(tick);
    else surface.leave();
  };

  const touch = (event) => {
    if (!running) return;
    const pool = canvas.getBoundingClientRect();
    surface.move(event.clientX - pool.left, event.clientY - pool.top);
    if (event.type === 'pointerdown') surface.drop();
  };
  const options = { passive: true, signal: listeners.signal };
  for (const type of ['pointermove', 'pointerdown']) canvas.parentElement.addEventListener(type, touch, options);
  for (const type of ['pointerleave', 'pointercancel']) canvas.parentElement.addEventListener(type, () => surface.leave(), options);
  raft?.addEventListener(
    'animationend',
    (event) => {
      if (event.target === raft && running) jump();
    },
    options,
  );

  const resize = new ResizeObserver(fit);
  resize.observe(canvas);
  const view = new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    sync();
  });
  view.observe(canvas);
  const theme = new MutationObserver(colours);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  document.addEventListener('visibilitychange', sync, options);
  fit();
  colours();

  return {
    run(on) {
      wanted = on;
      sync();
    },
    work(on) {
      working = on && Boolean(raft?.offsetWidth);
      if (working && running) jump();
    },
    stop() {
      wanted = false;
      cancelAnimationFrame(frame);
      resize.disconnect();
      view.disconnect();
      theme.disconnect();
      listeners.abort();
      if (raft) raft.style.transform = '';
    },
  };
}
