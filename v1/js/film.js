// Plays the film on a full-screen canvas, driven by scroll position.
// Between two rendered frames every point slides along its true path from the 3D scene (film/motion), so the picture keeps moving at any scroll speed.
// Frames are kept compressed in memory and only the few near the playhead are decoded. When the page stands still, a larger picture of the same frame fades in.

export const SHOTS = { doors: 44, parts: 54, tower: 20, home: 20, hospital: 20, goods: 20, escalator: 20, shaft: 36, ground: 24 };
const MOVES = { ground: 'doors' }; // the ground floor is the opening doors with another letter: same movement
const FOCUS = .66, CENTRE = { shaft: .60, escalator: .655 }, CROP = 680 / 1600; // where the subject sits in each frame, and the share of its width that phones get (same as tools/grade.py)
const SLAB = .2, LIMIT = 18, MAPS = 10; // slab height as a share of the screen; pictures and motion maps kept on the graphics card
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

const VERT = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
// first pass: the picture at time t between frames a and b. "move" holds, for each point halfway, the way back to frame a and on to frame b
const MOVE = `#version 300 es
precision highp float;precision highp sampler2D;
uniform sampler2D a,b,move,seen;uniform float t,known;uniform vec2 size,crop;out vec4 o;
vec2 pic(vec2 q){return vec2((q.x-crop.x)/crop.y,q.y);}
float inside(vec2 u){vec2 d=min(u,1.-u);return smoothstep(-.004,0.,min(d.x,d.y));}
void main(){
  vec2 uv=gl_FragCoord.xy/size;vec3 plain=mix(texture(a,uv).rgb,texture(b,uv).rgb,t);
  if(known<.5||t<=0.){o=vec4(plain,1.);return;}
  vec2 q=vec2(crop.x+uv.x*crop.y,uv.y),m=q,g;float k=abs(1.-2.*t);bool back=t<.5;
  for(int i=0;i<8;i++){vec4 v=texture(move,m);g=back?v.xy:v.zw;if(i<7)m+=(q-g*k-m)*.8;}
  float good=exp(-max(0.,length((m+g*k-q)*vec2(1.,.5625))-.0015)*220.);
  vec4 v=texture(move,m);vec2 s=texture(seen,m).rg,ua=pic(m+v.xy),ub=pic(m+v.zw);
  float wa=(1.-t)*(s.r*inside(ua)+.001),wb=t*(s.g*inside(ub)+.001);
  o=vec4(mix(plain,(texture(a,ua).rgb*wa+texture(b,ub).rgb*wb)/(wa+wb),good),1.);}`;
// second pass: one or two scenes with the floor slab between them, blur, shade and a little grain
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D s0,s1,still;uniform float crisp,travel,blur,time,dpr,tall;uniform vec2 size;uniform vec4 r;out vec4 o;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec3 shade(vec3 c,vec2 uv,vec2 s){
  if(tall>.5)return mix(c,vec3(.012,.022,.03),smoothstep(.62,.97,uv.y));
  c*=mix(.13,1.,smoothstep(.12,.56,s.x));return c;}
vec3 scene(vec2 p){
  float slab=size.y*${SLAB.toFixed(2)},y=p.y+travel*(size.y+slab);
  if(y<size.y){vec2 uv=(vec2(p.x,y)-r.xy)/r.zw;vec3 c=textureLod(s0,uv,0.).rgb;if(crisp>0.)c=mix(c,textureLod(still,uv,0.).rgb,crisp);return shade(c,uv,vec2(p.x,y)/size);}
  y-=size.y;
  if(y<slab){float d=min(y,slab-y);vec3 c=vec3(.013,.018,.022)+.012*h(floor(vec2(p.x*.5,y*.5)));return c+vec3(1.,.74,.42)*(exp(-d*.55)*1.1+exp(-d*.045)*.16);}
  y-=slab;vec2 uv=(vec2(p.x,y)-r.xy)/r.zw;return shade(textureLod(s1,uv,0.).rgb,uv,vec2(p.x,y)/size);}
void main(){
  vec2 p=vec2(gl_FragCoord.x,size.y*dpr-gl_FragCoord.y)/dpr;vec3 c=vec3(0.);
  if(blur<1.)c=scene(p);
  else{vec3 w=vec3(0.);float j=h(gl_FragCoord.xy+time);for(int i=0;i<9;i++){float t=(float(i)+j)/9.-.5;vec3 k=vec3(1.+t*.9,1.,1.-t*.9);c+=scene(p+vec2(0.,t*blur))*k;w+=k;}c/=w;}
  vec2 q=p/size-.5;c*=1.-dot(q,q)*.62;
  float l=dot(c,vec3(.3,.6,.1));c+=(h(gl_FragCoord.xy*.71+fract(time)*91.)-.5)*mix(.016,.008,l);
  o=vec4(c,1.);}`;
const DUST_V = `#version 300 es
in vec4 d;uniform float time,fall,dpr;uniform vec2 size,look;out float a;
void main(){float z=d.z;vec2 p=vec2(d.x+sin(time*.07*z+d.w*6.)*.05,fract(d.y-time*.006*z-fall*(.5+z*.8)));p+=look*.012*z;
gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0.,1.);gl_PointSize=(2.+z*z*13.)*dpr*size.y/900.;a=(.05+.16*(1.-z))*(.55+.45*sin(time*(.3+d.w*.5)+d.w*30.));}`;
const DUST_F = `#version 300 es
precision mediump float;in float a;out vec4 o;void main(){float r=length(gl_PointCoord-.5)*2.;o=vec4(vec3(1.,.86,.66)*a*smoothstep(1.,.35,r),0.);}`;

export function createFilm(canvas, base) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL 2 is not available');
  const program = (v, f) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); }
    gl.bindAttribLocation(p, 0, v === DUST_V ? 'd' : 'p'); gl.linkProgram(p); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u };
  };
  const move = program(VERT, MOVE), main = program(VERT, FRAG), dust = program(DUST_V, DUST_F);
  gl.useProgram(move.p); ['a', 'b', 'move', 'seen'].forEach((n, i) => gl.uniform1i(move.u[n], i)); gl.useProgram(main.p); ['s0', 's1', 'still'].forEach((n, i) => gl.uniform1i(main.u[n], i));
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const MOTES = 64, motes = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, motes); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(Array.from({ length: MOTES * 4 }, Math.random)), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const texture = (w, h, format) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h); for (const [a, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, a, v); return t; };
  const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };

  /* ---------- frames: network → compressed blob → texture ---------- */
  let tall = matchMedia('(max-aspect-ratio: 1/1)').matches, W = 1, H = 1, dpr = 1, tick = 0, late = 0, blended = 0, worst = 0;
  const blobs = new Map(), waiting = new Map(), tex = new Map(), decoding = new Set(), uploads = [];
  const blank = texture(1, 1, gl.RGBA8); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([4, 7, 10, 255]));
  const id = (shot, n) => `${tall ? 'tall' : 'wide'}/${shot}_${String(n).padStart(3, '0')}`, last = shot => SHOTS[shot] - 1;
  // a dropped connection is tried again after a short wait; a file that does not exist is not
  const get = (path, tries = 4) => fetch(`${base}/${path}`).then(r => { if (!r.ok) throw new Error(`${path}: ${r.status}`); return r; }).catch(e => { if (!(e instanceof TypeError) || tries < 2) throw e; return new Promise(r => setTimeout(r, 1200 / tries)).then(() => get(path, tries - 1)); });
  function fetchFrame(shot, n) {
    const k = id(shot, n); if (blobs.has(k)) return Promise.resolve(); if (waiting.has(k)) return waiting.get(k);
    const p = get(`${k}.webp`).then(r => r.blob()).then(b => { blobs.set(k, b); }).finally(() => waiting.delete(k));
    waiting.set(k, p); return p;
  }
  async function load(shot, { from = 0, to = last(shot), lanes = 6, onFrame } = {}) {
    // every eighth frame first, so a fast scroll always finds something close
    const all = []; for (const s of [8, 4, 2, 1]) for (let i = from; i <= to; i += s) if (!all.includes(i)) all.push(i);
    const run = async () => { while (all.length) { const n = all.shift(); await fetchFrame(shot, n).catch(() => {}); onFrame?.(); } };
    await Promise.all([fetchMoves(MOVES[shot] || shot), ...Array.from({ length: lanes }, run)]);
  }
  // two helpers unpack pictures and motion maps away from the page's own thread, in turn
  const answers = new Map(), helpers = [0, 1].map(() => { const w = new Worker(new URL('unpack.js', import.meta.url)); w.onmessage = ({ data }) => { const f = answers.get(data.k); answers.delete(data.k); f?.(data); }; return w; }); let turn = 0;
  const unpacked = (job, move = []) => new Promise((yes, no) => { answers.set(job.k, d => d.failed ? no(new Error(d.failed)) : yes(d)); helpers[turn++ % 2].postMessage(job, move); });
  function decode(k) {
    if (tex.has(k) || decoding.has(k) || !blobs.has(k) || decoding.size > 7) return; decoding.add(k);
    unpacked({ k, blob: blobs.get(k) }).then(d => uploads.push(d), () => decoding.delete(k));
  }
  // copies pixels into v's texture, or into a new one if the size differs
  function fill(v, d) { if (!v || v.w !== d.w || v.h !== d.h) { if (v) gl.deleteTexture(v.t); v = { t: texture(d.w, d.h, gl.RGBA8), w: d.w, h: d.h }; } bind(0, v.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, d.w, d.h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(d.data)); return v; }
  // the least recently shown entry makes room, and its texture is used again
  function room(map, limit) { if (map.size < limit) return null; let old = null; for (const e of map) if (!old || e[1].used < old[1].used) old = e; map.delete(old[0]); return old[1]; }
  function upload() {
    // one picture per screen refresh, unless the one needed right now is waiting too
    uploads.sort((a, b) => urgent.has(b.k) - urgent.has(a.k));
    for (let i = 0; uploads.length && (i < 1 || (i < 2 && urgent.has(uploads[0].k))); i++) { const d = uploads.shift(), v = fill(room(tex, LIMIT), d); decoding.delete(d.k); v.used = tick; tex.set(d.k, v); }
  }

  /* ---------- motion maps: one small compressed block for every pair of frames (made by tools/pack_motion.py) ---------- */
  const files = new Map(), maps = new Map(), unpacking = new Set(), ready = [];
  function fetchMoves(shot) {
    if (!files.has(shot)) files.set(shot, get(`motion/${shot}.bin`).then(r => r.arrayBuffer()).then(b => { const d = new DataView(b), n = d.getUint16(4, true); files.set(shot, { b, n, w: d.getUint16(6, true), h: d.getUint16(8, true), at: Array.from({ length: n + 1 }, (_, i) => d.getUint32(12 + i * 4, true)) }); }, e => { files.delete(shot); console.warn('No motion data, blending instead.', e); }));
    return files.get(shot);
  }
  function unpack(shot, i) {
    const f = files.get(shot), k = `${shot}/${i}`; if (!f?.b || i < 0 || i >= f.n || maps.has(k) || unpacking.has(k)) return; unpacking.add(k);
    const block = f.b.slice(f.at[i], f.at[i + 1]); unpacked({ k, block, w: f.w, h: f.h }, [block]).then(m => ready.push(m), () => unpacking.delete(k));
  }
  function uploadMap() {
    const m = ready.shift(); if (!m) return; const v = room(maps, MAPS) || { go: texture(m.w, m.h, gl.RGBA16F), seen: texture(m.w, m.h, gl.RG8) };
    bind(0, v.go); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, m.w, m.h, gl.RGBA, gl.HALF_FLOAT, m.go); bind(0, v.seen); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, m.w, m.h, gl.RG, gl.UNSIGNED_BYTE, m.seen); v.used = tick; maps.set(m.k, v); unpacking.delete(m.k);
  }

  /* ---------- which pictures the playhead needs ---------- */
  const urgent = new Set();
  function nearest(shot, n) { for (let d = 0; d < SHOTS[shot]; d++) for (const q of [n - d, n + d]) { const v = tex.get(id(shot, q)); if (v) { v.used = tick; return v; } } return { t: blank, w: 1, h: 1 }; }
  function pick(shot, f, dir) {
    const end = last(shot), x = clamp(f, 0, end), i = Math.min(end - 1, Math.floor(x)), t = x - i, key = `${MOVES[shot] || shot}/${i}`; urgent.add(id(shot, i)).add(id(shot, i + 1));
    for (const n of [i, i + 1, ...(dir > 0 ? [i + 2, i + 3, i + 4] : [i - 1, i - 2, i - 3]), dir > 0 ? i - 1 : i + 2]) if (n >= 0 && n <= end) decode(id(shot, n));
    for (const n of [i, i + dir, i + 2 * dir]) unpack(MOVES[shot] || shot, n);
    // the exact frame has not arrived yet: show the closest one that has
    if (!blobs.has(id(shot, i))) for (let d = 1; d <= end; d++) { const n = [i - d, i + d].find(q => q >= 0 && q <= end && blobs.has(id(shot, q))); if (n !== undefined) { decode(id(shot, n)); break; } }
    const exact = tex.has(id(shot, i)) && tex.has(id(shot, i + 1)), map = maps.get(key); if (map) map.used = tick; if (!exact) late++; else if (!map && t > 0 && t < 1) blended++;
    const near = t < .5 ? i : i + 1; return { shot, a: nearest(shot, exact ? i : near), b: nearest(shot, exact ? i + 1 : near), t: exact ? t : 0, map: exact ? map : null };
  }

  // the scene that comes next gets its first pictures ready before it slides in
  function warm({ shot, frame }) { const back = frame === last(shot), step = back ? -1 : MOVES[shot] ? -1 : 1; for (let d = 0; d < 4; d++) decode(id(shot, frame + d * step)); for (let d = 0; d < 3; d++) unpack(MOVES[shot] || shot, frame + d * step - (step < 0 ? 1 : 0)); }

  /* ---------- first pass: each visible scene, at the size of its frames ---------- */
  const targets = [null, null];
  function moved(slot, p) {
    const { w, h } = p.a; let g = targets[slot]; if (!g || g.w !== w || g.h !== h) { if (g) { gl.deleteTexture(g.t); gl.deleteFramebuffer(g.f); } g = targets[slot] = { w, h, t: texture(w, h, gl.RGBA8), f: gl.createFramebuffer() }; gl.bindFramebuffer(gl.FRAMEBUFFER, g.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, g.t, 0); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, g.f); gl.viewport(0, 0, w, h); gl.useProgram(move.p); bind(0, p.a.t); bind(1, p.b.t); bind(2, p.map?.go || blank); bind(3, p.map?.seen || blank);
    const u = move.u; gl.uniform1f(u.t, p.t); gl.uniform1f(u.known, p.map ? 1 : 0); gl.uniform2f(u.size, w, h); gl.uniform2f(u.crop, tall ? clamp((CENTRE[p.shot] || FOCUS) - CROP / 2, 0, 1 - CROP) : 0, tall ? CROP : 1); gl.drawArrays(gl.TRIANGLES, 0, 3); return g.t;
  }

  /* ---------- standing still: a larger picture of the same frame ---------- */
  const still = { k: '', want: '', since: 0, on: 0, v: null, next: null };
  function sharpen(k, time, dt, calm) {
    if (k !== still.want) { still.want = k; still.since = time; still.next = null; }
    const here = !!k && still.k === k; still.on = clamp(still.on + (here ? dt / (calm ? .01 : .4) : -dt / .09));
    if (k && !here && !still.next && time - still.since > .1) { const n = still.next = { k }; get(`sharp_${k}.webp`).then(r => r.blob()).then(blob => still.next === n && unpacked({ k: `sharp_${k}`, blob })).then(d => { if (d && still.next === n) n.d = d; }).catch(() => {}); }
    if (still.next?.d && !still.on) { still.v = fill(still.v, still.next.d); still.k = k; still.next = null; }
    const o = still.on; return o * o * (3 - 2 * o);
  }

  /* ---------- where a frame lands on the screen ---------- */
  function rect(t, look, calm) {
    const z = calm ? 1.01 : 1.035 + .007 * Math.sin(t * .22);
    if (tall) { const ih = Math.max(H * .7, W / 680 * 900) * z, iw = ih * 680 / 900; return [(W - iw) / 2 - look.x * 5, -(ih - Math.max(H * .7, W / 680 * 900)) / 2, iw, ih]; }
    const s = Math.max(W / 1600, H / 900) * z, w = 1600 * s, h = 900 * s; return [clamp(W * .67 - FOCUS * w - look.x * 9, W - w, 0), clamp((H - h) / 2 - look.y * 5, H - h, 0), w, h];
  }

  return {
    SLAB, load, get tall() { return tall; }, stats: () => ({ late, blended, worst: +worst.toFixed(1), blobs: blobs.size, textures: tex.size, maps: maps.size, still: still.on, mb: +([...blobs.values()].reduce((a, b) => a + b.size, 0) / 1e6).toFixed(1) }),
    has: (shot, n) => blobs.has(id(shot, n)), rect,
    resize(w, h, ratio) { W = w; H = h; dpr = ratio; const now = w / h <= 1, changed = now !== tall; tall = now; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); return changed; },
    /* a, b: { shot, frame }. travel 0 → 1 slides from a to b. next: the scene to get ready. idle: nothing is moving, so the larger picture may come in. */
    draw({ a, b, next, travel, speed, time, dt, look, dir, calm, idle }) {
      const began = performance.now(); tick++; upload(); uploadMap(); urgent.clear(); const A = pick(a.shot, a.frame, dir), B = b ? pick(b.shot, b.frame, dir) : null, r = rect(time, look, calm); if (next) warm(next);
      const whole = Math.round(a.frame), crisp = sharpen(idle && Math.abs(a.frame - whole) < .004 ? id(a.shot, whole) : '', time, dt, calm);
      gl.disable(gl.BLEND); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const s0 = crisp < 1 || !targets[0] ? moved(0, A) : targets[0].t, s1 = B ? moved(1, B) : s0;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.useProgram(main.p); bind(0, s0); bind(1, s1); bind(2, still.v?.t || blank);
      const u = main.u; gl.uniform1f(u.crisp, crisp); gl.uniform1f(u.travel, travel); gl.uniform1f(u.blur, calm ? 0 : Math.min(H * .16, speed)); gl.uniform1f(u.time, time % 60); gl.uniform1f(u.dpr, dpr); gl.uniform1f(u.tall, tall ? 1 : 0); gl.uniform2f(u.size, W, H); gl.uniform4f(u.r, ...r); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!calm) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(dust.p); const v = dust.u; gl.uniform1f(v.time, time); gl.uniform1f(v.fall, travel); gl.uniform1f(v.dpr, dpr); gl.uniform2f(v.size, W, H); gl.uniform2f(v.look, look.x, look.y); gl.bindBuffer(gl.ARRAY_BUFFER, motes); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.POINTS, 0, MOTES); }
      worst = Math.max(worst, performance.now() - began); return r;
    },
  };
}
