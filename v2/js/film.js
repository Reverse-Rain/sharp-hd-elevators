// Plays the film on a full-screen canvas, driven by scroll position.
// The page also holds the 3D shapes of every scene (film/shapes). Between two rendered frames it draws the shapes where they really are at that moment
// and lays the two frames over them, so edges stay exact and one frame never shows through the other.
// Frames are kept compressed in memory and only the few near the playhead are decoded. When the page stands still, a larger picture of the same frame fades in.

export const SHOTS = { doors: 44, parts: 54, tower: 20, home: 20, hospital: 20, goods: 20, escalator: 20, shaft: 36, ground: 24 };
const MOVES = { ground: 'doors' }; // the ground floor is the opening doors with another letter: same movement
const FOCUS = .66, CENTRE = { shaft: .60, escalator: .655 }, CROP = 680 / 1600; // where the subject sits in each frame, and the share of its width that phones get (same as tools/grade.py)
const SLAB = .2, LIMIT = 15; // slab height as a share of the screen; pictures kept on the graphics card
const NEAR = .02, FAR = 600;   // metres
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

const VERT = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
// first pass: the shapes at time t. Each spot also knows where it was in frame a and will be in frame b
const SHAPE_V = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0) in vec3 p;layout(location=1) in float g;
uniform sampler2D path;uniform mat4 now,va,vb;uniform vec3 at;uniform vec2 ends,use,nudge;
centroid out vec4 ca,cb;flat out vec2 shown;
vec4 row(int k,float m){return texelFetch(path,ivec2(int(g)*4+k,int(m)),0);}
vec3 place(float m){vec4 q=vec4(p,1.);return vec3(dot(row(0,m),q),dot(row(1,m),q),dot(row(2,m),q));}
void main(){
  float sa=row(3,ends.x).x,sb=row(3,ends.y).x;vec3 q=mix(place(at.x),place(at.y),at.z);
  ca=va*vec4(place(ends.x),1.);cb=vb*vec4(place(ends.y),1.);shown=vec2(sa,sb);
  gl_Position=dot(shown,use)>0.?now*vec4(q,1.):vec4(2.,2.,2.,1.);gl_Position.xy+=nudge*gl_Position.w;}`;
const DEPTH_F = `#version 300 es
precision mediump float;void main(){}`;
const METRES = `const float N=${NEAR.toFixed(2)},F=${FAR.toFixed(1)};float metres(sampler2D d,vec2 uv){return 2.*F*N/(F+N-(textureLod(d,uv,0.).r*2.-1.)*(F-N));}`;
// worked out once for every whole frame. Close to an edge a frame holds a mix of both sides, so: which way to step to read clean colour, and how far to trust the spot
const EDGE_F = `#version 300 es
precision highp float;precision highp sampler2D;uniform sampler2D a;uniform vec2 size;out vec4 o;${METRES}
void main(){
  vec2 px=1./size,uv=gl_FragCoord.xy*px,push=vec2(0.);float w=metres(a,uv),bad=0.,rim=0.,thin=0.,far[8];
  vec4 n=abs(vec4(metres(a,uv+vec2(px.x,0.)),metres(a,uv-vec2(px.x,0.)),metres(a,uv+vec2(0.,px.y)),metres(a,uv-vec2(0.,px.y)))-w);float tol=.012*w+.01+4.*(min(n.x,n.y)+min(n.z,n.w));
  for(int i=0;i<8;i++){float q=float(i)*.7853982;vec2 k=vec2(cos(q),sin(q));float m=metres(a,uv+k*px*2.2)-w,l=metres(a,uv+k*px*5.5)-w;if(abs(m)>tol){push-=k;bad=1.;}if(l<-tol*1.6)rim=1.;far[i]=step(tol*1.6,l);}
  for(int i=0;i<4;i++)thin=max(thin,far[i]*far[i+4]); // a rope or a rail has no inside to step to
  o=vec4((thin>.5?vec2(0.):push*.3)*.5+.5,(bad>0.&&thin<.5?.25:1.)*(rim>0.?.3:1.),1.);}`;
const SHAPE_F = `#version 300 es
precision highp float;precision highp sampler2D;
uniform sampler2D a,b,da,db,ea,eb;uniform vec2 size,use;centroid in vec4 ca,cb;flat in vec2 shown;out vec4 o;${METRES}
// where to read a frame, and how far to trust it: 0 if something stood in front of this spot
vec3 look(sampler2D d,sampler2D edge,vec4 c,float slope,float there){
  if(there<.5||c.w<N)return vec3(.5,.5,0.);
  vec2 px=1./size,uv=c.xy/c.w*.5+.5,e=min(uv,1.-uv);if(min(e.x,e.y)<-.002)return vec3(clamp(uv,0.,1.),0.);
  // the four nearest spots of the frame: is this one among them, and is something nearer mixed in
  float w=c.w,off=.004+.004*w+slope*1.5,best=1e9,front=1e9;ivec2 at,base=ivec2(floor(uv*size-.5)),top=ivec2(size)-1;
  for(int i=0;i<4;i++){ivec2 v=clamp(base+ivec2(i&1,i>>1),ivec2(0),top);float m=2.*F*N/(F+N-(texelFetch(d,v,0).r*2.-1.)*(F-N)),k=abs(m-w);front=min(front,m);if(m>w-off&&k<best){best=k;at=v;}}
  if(best>1e8)return vec3(uv,0.);
  // frames differ a little in light: hand over gently towards the border of the picture
  vec4 k=texelFetch(edge,at,0);return vec3(uv+(k.xy*2.-1.)*px*2.,k.z*(front<w-off*2.5?.3:1.)*smoothstep(-.01,.14,min(e.x,e.y))+.002);}
// a spot neither frame can see: what lies as deep around it
vec4 around(sampler2D pic,sampler2D d,vec4 c){
  if(c.w<N)return vec4(0.);vec2 uv=c.xy/c.w*.5+.5,px=1./size;vec4 sum=vec4(0.);float tol=.02*c.w+.02;
  for(int j=1;j<7;j++)for(int i=0;i<12;i++){float q=(float(i)+.5*float(j&1))*.5235988,r=float(j*j)*1.6;vec2 v=uv+vec2(cos(q),sin(q))*px*r;float m=metres(d,v)-c.w;if(m>-tol)sum+=vec4(textureLod(pic,v+(v-uv)/r*2.5,0.).rgb,1.)*(m<tol*2.?1.:.01)/(r*r);} // the same surface first, anything behind it if there is none
  return sum;}
void main(){
  float fa=fwidth(ca.w),fb=fwidth(cb.w);vec3 x=look(da,ea,ca,fa,shown.x),y=look(db,eb,cb,fb,shown.y);
  float wa=use.x*x.z,wb=use.y*y.z*clamp(pow(ca.w/max(cb.w,N),3.),.05,20.); // the closer view has more detail
  if(wa+wb<1e-6){vec4 m=around(a,da,ca)*use.x+around(b,db,cb)*use.y;if(m.a>1e-7){o=vec4(m.rgb/m.a,1.);return;}wa=use.x;wb=use.y+1e-5;}
  o=vec4((textureLod(a,x.xy,0.).rgb*wa+textureLod(b,y.xy,0.).rgb*wb)/(wa+wb),1.);}`;
const COPY_F = `#version 300 es
precision highp float;uniform sampler2D a;uniform vec2 size;out vec4 o;void main(){o=vec4(textureLod(a,gl_FragCoord.xy/size,0.).rgb,1.);}`;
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
    if (v !== SHAPE_V) gl.bindAttribLocation(p, 0, v === DUST_V ? 'd' : 'p'); gl.linkProgram(p); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u };
  };
  const shape = program(SHAPE_V, SHAPE_F), edge = program(VERT, EDGE_F), depth = program(SHAPE_V, DEPTH_F), copy = program(VERT, COPY_F), main = program(VERT, FRAG), dust = program(DUST_V, DUST_F);
  gl.useProgram(shape.p); ['a', 'b', 'da', 'db', 'path', 'ea', 'eb'].forEach((n, i) => gl.uniform1i(shape.u[n], i)); gl.useProgram(edge.p); gl.uniform1i(edge.u.a, 0); gl.useProgram(depth.p); gl.uniform1i(depth.u.path, 4); gl.useProgram(copy.p); gl.uniform1i(copy.u.a, 0); gl.useProgram(main.p); ['s0', 's1', 'still'].forEach((n, i) => gl.uniform1i(main.u[n], i));
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const MOTES = 64, motes = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, motes); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(Array.from({ length: MOTES * 4 }, Math.random)), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const texture = (w, h, format, filter = gl.LINEAR) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h); for (const [a, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter]]) gl.texParameteri(gl.TEXTURE_2D, a, v); return t; };
  const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };

  /* ---------- frames: network → compressed blob → texture ---------- */
  let tall = matchMedia('(max-aspect-ratio: 1/1)').matches, W = 1, H = 1, dpr = 1, tick = 0, filled = 0, late = 0, waits = 0, worst = 0;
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
    await Promise.all([fetchShapes(MOVES[shot] || shot), ...Array.from({ length: lanes }, run)]);
  }
  // two helpers unpack pictures and shapes away from the page's own thread, in turn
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
    for (let i = 0; uploads.length && (i < 1 || (i < 2 && urgent.has(uploads[0].k))); i++) { filled = tick; const d = uploads.shift(), v = fill(room(tex, LIMIT), d); decoding.delete(d.k); v.used = tick; tex.set(d.k, v); }
  }

  /* ---------- shapes: triangles, the path of every moving part and of the camera (made by tools/shapes.py) ---------- */
  const shapes = new Map();
  function fetchShapes(shot) {
    if (!shapes.has(shot)) shapes.set(shot, get(`shapes/${shot}.bin`).then(r => r.blob()).then(file => unpacked({ k: `shapes_${shot}`, file })).then(({ head, buffer }) => {
      const part = (k, T) => new T(buffer, head.base + head.parts[k][0], head.parts[k][1]), vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const put = (kind, data) => { gl.bindBuffer(kind, gl.createBuffer()); gl.bufferData(kind, data, gl.STATIC_DRAW); };
      put(gl.ARRAY_BUFFER, part('place', Float32Array)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); put(gl.ARRAY_BUFFER, part('group', Uint16Array)); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.UNSIGNED_SHORT, false, 0, 0); put(gl.ELEMENT_ARRAY_BUFFER, part('index', Uint32Array)); gl.bindVertexArray(null);
      // one line of the texture for every moment, four texels for every moving part
      const w = head.groups * 4, all = part('path', Float32Array), rows = new Float32Array(w * head.moments * 4); for (let g = 0; g < head.groups; g++) for (let m = 0; m < head.moments; m++) rows.set(all.subarray((g * head.moments + m) * 16, (g * head.moments + m + 1) * 16), (m * w + g * 4) * 4);
      const path = texture(w, head.moments, gl.RGBA32F, gl.NEAREST); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, head.moments, gl.RGBA, gl.FLOAT, rows);
      const flips = new Set(); for (let g = 0; g < head.groups; g++) for (let m = head.steps; m < head.moments; m += head.steps) if (all[(g * head.moments + m) * 16 + 12] !== all[(g * head.moments + m - head.steps) * 16 + 12]) flips.add(m / head.steps - 1);
      shapes.set(shot, { vao, path, flips, count: head.triangles * 3, moments: head.moments, steps: head.steps, view: part('view', Float32Array).slice() });
    }).catch(e => { shapes.delete(shot); console.warn('No shapes, showing whole frames only.', e); }));
    return shapes.get(shot);
  }
  // the camera at moment m as a matrix, top of the picture at row 0, cut to the part that phones show
  function camera(q, m, shot) {
    const i = Math.min(q.moments - 1, Math.floor(m)), j = Math.min(q.moments - 1, i + 1), k = m - i, v = c => q.view[i * 12 + c] * (1 - k) + q.view[j * 12 + c] * k, o = new Float32Array(16), x0 = tall ? clamp((CENTRE[shot] || FOCUS) - CROP / 2, 0, 1 - CROP) : 0, s = tall ? 1 / CROP : 1, e = (1 - 2 * x0) * s - 1;
    for (let c = 0; c < 4; c++) { const w = v(8 + c); o[c * 4] = v(c) * s + w * e; o[c * 4 + 1] = -v(4 + c); o[c * 4 + 2] = w * (FAR + NEAR) / (FAR - NEAR) - (c === 3 ? 2 * FAR * NEAR / (FAR - NEAR) : 0); o[c * 4 + 3] = w; }
    return o;
  }

  /* ---------- which pictures the playhead needs ---------- */
  const urgent = new Set();
  function nearest(shot, n) { for (let d = 0; d < SHOTS[shot]; d++) for (const q of [n - d, n + d]) { const v = tex.get(id(shot, q)); if (v) { v.used = tick; return v; } } return { t: blank, w: 1, h: 1 }; }
  function pick(shot, f, dir) {
    const end = last(shot), x = clamp(f, 0, end), i = Math.min(end - 1, Math.floor(x)), t = x - i, q = shapes.get(MOVES[shot] || shot); urgent.add(id(shot, i)).add(id(shot, i + 1));
    for (const n of [i, i + 1, ...(dir > 0 ? [i + 2, i + 3, i + 4] : [i - 1, i - 2, i - 3]), dir > 0 ? i - 1 : i + 2]) if (n >= 0 && n <= end) decode(id(shot, n));
    // the exact frame has not arrived yet: show the closest one that has
    if (!blobs.has(id(shot, i))) for (let d = 1; d <= end; d++) { const n = [i - d, i + d].find(q => q >= 0 && q <= end && blobs.has(id(shot, q))); if (n !== undefined) { decode(id(shot, n)); break; } }
    const exact = tex.has(id(shot, i)) && tex.has(id(shot, i + 1)); if (!exact) late++; else if (!q?.vao) waits++;
    return { shot, i, a: nearest(shot, exact ? i : Math.round(x)), b: exact ? nearest(shot, i + 1) : null, t, shapes: exact && q?.vao ? q : null };
  }

  // the scene that comes next gets its first pictures ready before it slides in
  function warm({ shot, frame }) { const back = frame === last(shot), step = back ? -1 : MOVES[shot] ? -1 : 1; for (let d = 0; d < 4; d++) decode(id(shot, frame + d * step)); }

  /* ---------- first pass: each visible scene, at the size of its frames ---------- */
  const targets = [null, null, null], depths = new Map(); let soft = null, built = 0;
  function depthOf(p, n, w, h) { // how far away everything is in one whole frame. Kept for as long as the frame is in use
    const k = `${tall}/${MOVES[p.shot] || p.shot}/${n}`; let v = depths.get(k); if (v) { v.used = tick; return v; }
    built = tick; v = room(depths, 7); if (v && (v.w !== w || v.h !== h)) { gl.deleteTexture(v.t); gl.deleteFramebuffer(v.f); gl.deleteTexture(v.e); gl.deleteFramebuffer(v.g); v = null; }
    if (!v) { v = { w, h, t: texture(w, h, gl.DEPTH_COMPONENT24, gl.NEAREST), f: gl.createFramebuffer() }; gl.bindFramebuffer(gl.FRAMEBUFFER, v.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, v.t, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); v.e = texture(w, h, gl.RGBA8); v.g = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, v.g); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, v.e, 0); }
    const q = p.shapes, m = n * q.steps, c = camera(q, m, p.shot), u = depth.u; gl.bindFramebuffer(gl.FRAMEBUFFER, v.f); gl.viewport(0, 0, w, h); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(depth.p); bind(4, q.path);
    gl.uniformMatrix4fv(u.now, false, c); gl.uniform3f(u.at, m, m, 0); gl.uniform2f(u.ends, m, m); gl.uniform2f(u.use, 1, 0); gl.bindVertexArray(q.vao);
    // drawn five times a hair apart, keeping what is nearest: things thinner than a pixel stay whole, and blended rims count as covered
    for (const [x, y] of [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { gl.uniform2f(u.nudge, x * 1.3 / w, y * 1.3 / h); gl.drawElements(gl.TRIANGLES, q.count, gl.UNSIGNED_INT, 0); }
    gl.bindVertexArray(null); gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, v.g); gl.useProgram(edge.p); bind(0, v.t); gl.uniform2f(edge.u.size, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); v.used = tick; depths.set(k, v); return v;
  }
  function target(slot, w, h) { let g = targets[slot]; if (!g || g.w !== w || g.h !== h) { if (g) { gl.deleteTexture(g.t); gl.deleteFramebuffer(g.f); } g = targets[slot] = { w, h, t: texture(w, h, gl.RGBA8), f: gl.createFramebuffer() }; gl.bindFramebuffer(gl.FRAMEBUFFER, g.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, g.t, 0); } return g; }
  function moved(slot, p) {
    const { w, h } = p.a, g = target(slot, w, h), flat = t => { gl.bindFramebuffer(gl.FRAMEBUFFER, g.f); gl.viewport(0, 0, w, h); gl.useProgram(copy.p); bind(0, t); gl.uniform2f(copy.u.size, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    if (!p.shapes || !p.b) { flat(p.a.t); return g.t; }
    const q = p.shapes, A = depthOf(p, p.i, w, h), B = depthOf(p, p.i + 1, w, h), m = (p.i + p.t) * q.steps, m0 = Math.min(q.moments - 1, Math.floor(m)), u = shape.u;
    if (!soft || soft.w !== w || soft.h !== h) { // four samples a pixel, so edges come out smooth
      if (soft) { gl.deleteRenderbuffer(soft.c); gl.deleteRenderbuffer(soft.d); gl.deleteFramebuffer(soft.f); } soft = { w, h, f: gl.createFramebuffer(), c: gl.createRenderbuffer(), d: gl.createRenderbuffer() }; gl.bindFramebuffer(gl.FRAMEBUFFER, soft.f);
      for (const [r, format, spot] of [[soft.c, gl.RGBA8, gl.COLOR_ATTACHMENT0], [soft.d, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) { gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, format, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, spot, gl.RENDERBUFFER, r); }
    }
    const build = (out, ua, ub) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, soft.f); gl.viewport(0, 0, w, h); gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(shape.p); [p.a.t, p.b.t, A.t, B.t, q.path, A.e, B.e].forEach((t, i) => bind(i, t));
      gl.uniformMatrix4fv(u.now, false, camera(q, m, p.shot)); gl.uniformMatrix4fv(u.va, false, camera(q, p.i * q.steps, p.shot)); gl.uniformMatrix4fv(u.vb, false, camera(q, (p.i + 1) * q.steps, p.shot)); gl.uniform3f(u.at, m0, Math.min(q.moments - 1, m0 + 1), m - m0); gl.uniform2f(u.ends, p.i * q.steps, (p.i + 1) * q.steps); gl.uniform2f(u.use, ua, ub); gl.uniform2f(u.size, w, h);
      gl.bindVertexArray(q.vao); gl.drawElements(gl.TRIANGLES, q.count, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null); gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, soft.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, out.f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    };
    if (!q.flips.has(p.i) || p.t <= 0 || p.t >= 1) { build(g, 1 - p.t, p.t); return g.t; }
    // parts come or go between these two frames: draw the scene with each set of parts, both at this very moment, and fade from one to the other
    const other = target(2, w, h); build(g, 1, 0); build(other, 0, 1); gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, p.t); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); flat(other.t); gl.disable(gl.BLEND); return g.t;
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
    SLAB, load, get tall() { return tall; }, stats: () => ({ late, waits, worst: +worst.toFixed(1), blobs: blobs.size, textures: tex.size, still: still.on, mb: +([...blobs.values()].reduce((a, b) => a + b.size, 0) / 1e6).toFixed(1) }),
    has: (shot, n) => blobs.has(id(shot, n)), rect,
    resize(w, h, ratio) { W = w; H = h; dpr = ratio; const now = w / h <= 1, changed = now !== tall; tall = now; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); return changed; },
    /* a, b: { shot, frame }. travel 0 → 1 slides from a to b. next: the scene to get ready. idle: nothing is moving, so the larger picture may come in. */
    draw({ a, b, next, travel, speed, time, dt, look, dir, calm, idle }) {
      const began = performance.now(); tick++; upload(); urgent.clear(); const A = pick(a.shot, a.frame, dir), B = b ? pick(b.shot, b.frame, dir) : null, r = rect(time, look, calm); if (next) warm(next);
      const whole = Math.round(a.frame), crisp = sharpen(idle && Math.abs(a.frame - whole) < .004 ? id(a.shot, whole) : '', time, dt, calm);
      gl.disable(gl.BLEND); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const s0 = crisp < 1 || !targets[0] ? moved(0, A) : targets[0].t, s1 = B ? moved(1, B) : s0;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.useProgram(main.p); bind(0, s0); bind(1, s1); bind(2, still.v?.t || blank);
      const u = main.u; gl.uniform1f(u.crisp, crisp); gl.uniform1f(u.travel, travel); gl.uniform1f(u.blur, calm ? 0 : Math.min(H * .16, speed)); gl.uniform1f(u.time, time % 60); gl.uniform1f(u.dpr, dpr); gl.uniform1f(u.tall, tall ? 1 : 0); gl.uniform2f(u.size, W, H); gl.uniform4f(u.r, ...r); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!calm) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(dust.p); const v = dust.u; gl.uniform1f(v.time, time); gl.uniform1f(v.fall, travel); gl.uniform1f(v.dpr, dpr); gl.uniform2f(v.size, W, H); gl.uniform2f(v.look, look.x, look.y); gl.bindBuffer(gl.ARRAY_BUFFER, motes); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.POINTS, 0, MOTES); }
      // on a quiet refresh, work out the edges of the frame that comes next
      if (built !== tick && filled !== tick && !idle) for (const [n, p] of [[A.i + (dir > 0 ? 2 : -1), A], ...(B ? [[B.i + (dir > 0 ? 2 : -1), B]] : next ? [[next.frame, next], [next.frame + (dir > 0 && next.shot !== 'ground' ? 1 : -1), next]] : [])]) { const q = shapes.get(MOVES[p.shot] || p.shot); if (n >= 0 && n <= last(p.shot) && q?.vao && A.a.w > 1) { depthOf({ shot: p.shot, shapes: q }, n, A.a.w, A.a.h); if (built === tick) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); break; } } }
      worst = Math.max(worst, performance.now() - began); return r;
    },
  };
}
