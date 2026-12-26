// Plays rendered frames on a full-screen canvas, driven by scroll position.
// Frames are kept compressed in memory and only the few near the playhead are decoded.

// even frames are rendered, odd ones are made in between them so movement stays smooth
export const SHOTS = { doors: 87, parts: 107, tower: 39, home: 39, hospital: 39, goods: 39, escalator: 39, shaft: 71, ground: 47 };
const FOCUS = .66, SLAB = .2; // where the subject sits in each frame; slab height as a share of the screen
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAG = `precision highp float;
uniform sampler2D a0,b0,a1,b1;uniform float m0,m1,travel,blur,time,dpr,tall,ready;uniform vec2 size;uniform vec4 r0,r1;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec3 shade(vec3 c,vec2 uv,vec2 s){
  if(tall>.5)return mix(c,vec3(.012,.022,.03),smoothstep(.62,.97,uv.y));
  c*=mix(.13,1.,smoothstep(.12,.56,s.x));return c;}
vec3 scene(vec2 p){
  float slab=size.y*${SLAB.toFixed(2)},y=p.y+travel*(size.y+slab);
  if(y<size.y){vec2 uv=(vec2(p.x,y)-r0.xy)/r0.zw;return shade(mix(texture2D(a0,uv).rgb,texture2D(b0,uv).rgb,m0),uv,vec2(p.x,y)/size);}
  y-=size.y;
  if(y<slab){float d=min(y,slab-y);vec3 c=vec3(.013,.018,.022)+.012*h(floor(vec2(p.x*.5,y*.5)));return c+vec3(1.,.74,.42)*(exp(-d*.55)*1.1+exp(-d*.045)*.16);}
  y-=slab;vec2 uv=(vec2(p.x,y)-r1.xy)/r1.zw;return shade(mix(texture2D(a1,uv).rgb,texture2D(b1,uv).rgb,m1),uv,vec2(p.x,y)/size);}
void main(){
  vec2 p=vec2(gl_FragCoord.x,size.y*dpr-gl_FragCoord.y)/dpr;vec3 c=vec3(0.);
  if(blur<1.)c=scene(p);
  else{vec3 w=vec3(0.);float j=h(gl_FragCoord.xy+time);for(int i=0;i<9;i++){float t=(float(i)+j)/9.-.5;vec3 k=vec3(1.+t*.9,1.,1.-t*.9);c+=scene(p+vec2(0.,t*blur))*k;w+=k;}c/=w;}
  vec2 q=p/size-.5;c*=1.-dot(q,q)*.62;
  float l=dot(c,vec3(.3,.6,.1));c+=(h(gl_FragCoord.xy*.71+fract(time)*91.)-.5)*mix(.05,.022,l);
  gl_FragColor=vec4(c*ready,1.);}`;
const DUST_V = `attribute vec4 d;uniform float time,fall,dpr;uniform vec2 size,look;varying float a;
void main(){float z=d.z;vec2 p=vec2(d.x+sin(time*.07*z+d.w*6.)*.05,fract(d.y-time*.006*z-fall*(.5+z*.8)));p+=look*.012*z;
gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0.,1.);gl_PointSize=(2.+z*z*13.)*dpr*size.y/900.;a=(.05+.16*(1.-z))*(.55+.45*sin(time*(.3+d.w*.5)+d.w*30.));}`;
const DUST_F = 'precision mediump float;varying float a;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(1.,.86,.66)*a*smoothstep(1.,.35,r),0.);}';

export function createFilm(canvas, base) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL is not available');
  const program = (v, f) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); }
    gl.linkProgram(p); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u };
  };
  const main = program(VERT, FRAG), dust = program(DUST_V, DUST_F);
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const MOTES = 64, motes = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, motes); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(Array.from({ length: MOTES * 4 }, Math.random)), gl.STATIC_DRAW);
  const pa = gl.getAttribLocation(main.p, 'p'), da = gl.getAttribLocation(dust.p, 'd');
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);

  /* ---------- frames: network → compressed blob → texture ---------- */
  let tall = matchMedia('(max-aspect-ratio: 1/1)').matches, W = 1, H = 1, dpr = 1;
  const blobs = new Map(), waiting = new Map(), tex = new Map(), decoding = new Set(), uploads = []; let tick = 0;
  const LIMIT = 28, blank = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, blank); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([4, 7, 10]));
  const id = (shot, n) => `${tall ? 'tall' : 'wide'}/${shot}_${String(n).padStart(3, '0')}`;
  function fetchFrame(shot, n) {
    const k = id(shot, n); if (blobs.has(k)) return Promise.resolve(); if (waiting.has(k)) return waiting.get(k);
    const p = fetch(`${base}/${k}.webp`).then(r => { if (!r.ok) throw new Error(`${k}: ${r.status}`); return r.blob(); }).then(b => { blobs.set(k, b); }).finally(() => waiting.delete(k));
    waiting.set(k, p); return p;
  }
  async function load(shot, { from = 0, to = SHOTS[shot] - 1, step = 1, lanes = 6, onFrame } = {}) {
    // every eighth frame first, so a fast scroll always finds something close
    const all = []; for (const s of [8, 4, 2, 1].filter(s => s >= step)) for (let i = from; i <= to; i += s) if (!all.includes(i)) all.push(i); if (!all.includes(to)) all.splice(1, 0, to);
    const run = async () => { while (all.length) { const n = all.shift(); await fetchFrame(shot, n).catch(e => e instanceof TypeError ? fetchFrame(shot, n) : 0).catch(() => {}); onFrame?.(); } }; await Promise.all(Array.from({ length: lanes }, run));
  }
  function decode(k) {
    if (tex.has(k) || decoding.has(k) || !blobs.has(k) || decoding.size > 7) return; decoding.add(k);
    createImageBitmap(blobs.get(k)).then(b => uploads.push([k, b]), () => decoding.delete(k));
  }
  function upload() {
    for (let i = 0; i < 2 && uploads.length; i++) {
      const [k, b] = uploads.shift(); decoding.delete(k); let t;
      if (tex.size >= LIMIT) { let old = null; for (const [q, v] of tex) if (!old || v.used < old[1].used) old = [q, v]; t = old[1].t; tex.delete(old[0]); } else t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, b); b.close();
      for (const [a, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, a, v);
      tex.set(k, { t, used: tick });
    }
  }
  function nearest(shot, n) { for (let d = 0; d < SHOTS[shot]; d++) for (const q of [n - d, n + d]) { const v = tex.get(id(shot, q)); if (v) { v.used = tick; return v.t; } } return blank; }
  function pick(shot, f, dir) {
    const last = SHOTS[shot] - 1, x = clamp(f, 0, last), i = Math.floor(x), j = Math.min(last, i + 1);
    for (const n of [i, j, i + 2 * dir, i + 3 * dir, i + 4 * dir, i + 5 * dir, i + 6 * dir, i - dir]) if (n >= 0 && n <= last) decode(id(shot, n));
    // the exact frame has not arrived yet: show the closest one that has
    if (!blobs.has(id(shot, i))) for (let d = 1; d <= last; d++) { const n = [i - d, i + d].find(q => q >= 0 && q <= last && blobs.has(id(shot, q))); if (n !== undefined) { decode(id(shot, n)); break; } }
    const exact = tex.has(id(shot, i)) && tex.has(id(shot, j)); return { a: nearest(shot, i), b: nearest(shot, exact ? j : i), m: exact ? x - i : 0 };
  }

  /* ---------- where a frame lands on the screen ---------- */
  function rect(t, look, calm) {
    const z = calm ? 1.01 : 1.035 + .007 * Math.sin(t * .22);
    if (tall) { const ih = Math.max(H * .7, W / 680 * 900) * z, iw = ih * 680 / 900; return [(W - iw) / 2 - look.x * 5, -(ih - Math.max(H * .7, W / 680 * 900)) / 2, iw, ih]; }
    const s = Math.max(W / 1600, H / 900) * z, w = 1600 * s, h = 900 * s; return [clamp(W * .67 - FOCUS * w - look.x * 9, W - w, 0), clamp((H - h) / 2 - look.y * 5, H - h, 0), w, h];
  }

  return {
    SLAB, load, get tall() { return tall; }, stats: () => ({ blobs: blobs.size, textures: tex.size, mb: +([...blobs.values()].reduce((a, b) => a + b.size, 0) / 1e6).toFixed(1) }),
    has: (shot, n) => blobs.has(id(shot, n)), rect,
    resize(w, h, ratio) { W = w; H = h; dpr = ratio; const now = w / h <= 1, changed = now !== tall; tall = now; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); return changed; },
    /* a, b: { shot, frame }. travel 0 → 1 slides from a to b. */
    draw({ a, b, travel, speed, time, look, dir, calm }) {
      tick++; upload(); const A = pick(a.shot, a.frame, dir), B = b ? pick(b.shot, b.frame, dir) : A, r = rect(time, look, calm);
      gl.viewport(0, 0, canvas.width, canvas.height); gl.disable(gl.BLEND); gl.useProgram(main.p);
      [A.a, A.b, B.a, B.b].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); }); gl.activeTexture(gl.TEXTURE0);
      const u = main.u; gl.uniform1i(u.a0, 0); gl.uniform1i(u.b0, 1); gl.uniform1i(u.a1, 2); gl.uniform1i(u.b1, 3); gl.uniform1f(u.m0, A.m); gl.uniform1f(u.m1, B.m); gl.uniform1f(u.travel, travel); gl.uniform1f(u.blur, calm ? 0 : Math.min(H * .16, speed)); gl.uniform1f(u.time, time % 60); gl.uniform1f(u.dpr, dpr); gl.uniform1f(u.tall, tall ? 1 : 0); gl.uniform1f(u.ready, 1); gl.uniform2f(u.size, W, H); gl.uniform4f(u.r0, ...r); gl.uniform4f(u.r1, ...r);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(pa); gl.vertexAttribPointer(pa, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!calm) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(dust.p); const v = dust.u; gl.uniform1f(v.time, time); gl.uniform1f(v.fall, travel); gl.uniform1f(v.dpr, dpr); gl.uniform2f(v.size, W, H); gl.uniform2f(v.look, look.x, look.y); gl.bindBuffer(gl.ARRAY_BUFFER, motes); gl.enableVertexAttribArray(da); gl.vertexAttribPointer(da, 4, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.POINTS, 0, MOTES); }
      return r;
    },
  };
}
