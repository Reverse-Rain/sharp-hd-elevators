// The stage every live scene is drawn on: three.js, the film's colours, lamps, picture buffers, glow and finish.
// Units are metres, z is up. Scenes work in real light; toned() turns it into the colours of the film.
import * as T from '../../shared/vendor/three.js';
export { T };

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, times = (c, k) => c.map(x => x * k);
export const ease = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
export const rgb = h => [0, 2, 4].map(i => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
export const SLAB = .2; // the floor between two scenes, as a share of the screen height

/* ---------- shader parts ---------- */
export const COLOUR = `
uniform sampler3D film;uniform float raw;
const float LOW=.002,HIGH=64.;
vec3 toned(vec3 c){vec3 s=log((clamp(c,0.,HIGH)+LOW)/LOW)/log((HIGH+LOW)/LOW);return texture(film,(s*32.+.5)/33.).rgb;}`;
// how much of what a surface sees is filled by a rectangular lamp (linearly transformed cosines, Heitz and others 2016)
export const AREA = `
uniform sampler2D ltc1,ltc2;
vec3 side(vec3 a,vec3 b){float x=dot(a,b),y=abs(x),v=(.8543985+(.4965155+.0145206*y)*y)/(3.4175940+(4.1616724+y)*y);return cross(a,b)*(x>0.?v:.5*inversesqrt(max(1.-x*x,1e-7))-v);}
float seen(mat3 m,vec3 p,int i,bool turned){vec3 a=normalize(m*(corner[i*4]-p)),b=normalize(m*(corner[i*4+1]-p)),c=normalize(m*(corner[i*4+2]-p)),d=normalize(m*(corner[i*4+3]-p));if(turned){vec3 q=b;b=d;d=q;}vec3 f=side(a,b)+side(b,c)+side(c,d)+side(d,a);float l=length(f);return max((l*l+f.z)/(l+1.),0.);}
bool ahead(vec3 p,int i){vec3 a=corner[i*4];return dot(cross(corner[i*4+1]-a,corner[i*4+3]-a),p-a)>0.;}`;
const FULL = `precision highp float;in vec3 position;out vec2 uv;void main(){uv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`;
const HOT = `precision highp float;in vec2 uv;out vec4 o;uniform sampler2D a;uniform vec2 px;void main(){vec3 c=vec3(0.);for(int i=0;i<4;i++)c+=max(vec3(0.),texture(a,uv+px*vec2(float(i&1)*2.-1.,float(i>>1)*2.-1.)).rgb-.659)*2.931;o=vec4(c*.25,1.);}`;
const BLUR = `precision highp float;in vec2 uv;out vec4 o;uniform sampler2D a;uniform vec2 way;uniform float wide;void main(){vec3 c=vec3(0.);float n=0.;for(int i=-6;i<=6;i++){float x=float(i)*wide*.42,w=exp(-x*x/(2.*wide*wide));c+=texture(a,uv+way*x).rgb*w;n+=w;}o=vec4(c/n,1.);}`;
// glow round bright things, the film's colour grade (tools/grade.py), the floor slab between two scenes, blur of a fast move, shade behind the words, darker corners, a little grain
const FINAL = `precision highp float;in vec2 uv;out vec4 o;uniform sampler2D a,g1,g2,g3;uniform vec2 px,size;uniform float time,tall,sharp,travel,blur;
const float SLAB=${SLAB.toFixed(2)};
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float place(float y){return 1.-y+travel*(1.+SLAB);} // how far down, counted in screens from the top of the first scene
vec4 at(vec2 q){float y=place(q.y)-1.;if(travel>0.&&y>0.&&y<SLAB){float d=min(y,SLAB-y)*size.y;vec3 c=vec3(.013,.018,.022)+.012*h(floor(vec2(q.x*size.x*.5,y*size.y*.5)));return vec4(c+vec3(1.,.74,.42)*(exp(-d*.55)*1.1+exp(-d*.045)*.16),1.);}return vec4(textureLod(a,q,0.).rgb,0.);}
void main(){
  vec3 c,m=vec3(0.);
  if(blur<.5){vec4 s=at(uv);c=s.rgb;m=vec3(s.a);if(sharp>0.&&s.a<.5){vec3 n=(texture(a,uv+vec2(px.x,0.)).rgb+texture(a,uv-vec2(px.x,0.)).rgb+texture(a,uv+vec2(0.,px.y)).rgb+texture(a,uv-vec2(0.,px.y)).rgb)*.25;c=clamp(c+(c-n)*sharp,0.,1.);}}
  else{c=vec3(0.);vec3 w=vec3(0.);float j=h(gl_FragCoord.xy+fract(time));for(int i=0;i<11;i++){float t=(float(i)+j)/11.-.5;vec3 k=vec3(1.+t*.7,1.,1.-t*.7);vec4 s=at(clamp(uv+vec2(0.,t*blur/size.y),0.,1.));c+=s.rgb*k;m+=s.a*k;w+=k;}c/=w;m/=w;}
  vec3 plain=c,warm=vec3(1.,.84,.64);c=1.-(1.-c)*(1.-min(vec3(1.),texture(g1,uv).rgb)*.30*warm)*(1.-min(vec3(1.),texture(g2,uv).rgb)*.26*warm)*(1.-min(vec3(1.),texture(g3,uv).rgb)*.20*warm);
  c=vec3(1.03*pow(max(0.,(c.r-.004)/.996),1.02),1.01*max(0.,(c.g-.002)/.998),pow(c.b,.965));float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,1.05);
  float y=place(uv.y);if(y>1.)y=max(0.,y-1.-SLAB);
  if(tall>.5)c=mix(c,vec3(.012,.022,.03),smoothstep(.62,.97,y));else c*=mix(.13,1.,smoothstep(.12,.56,uv.x));
  c=mix(c,plain,m);vec2 q=uv-.5;c*=1.-dot(q,q)*.62;l=dot(c,vec3(.3,.6,.1));c+=(h(gl_FragCoord.xy*.71+fract(time)*91.)-.5)*mix(.016,.008,l);o=vec4(c,1.);}`;
const DUST_V = `precision highp float;in vec4 d;uniform float time,fall,dpr;uniform vec2 size,look;out float a;
void main(){float z=d.z;vec2 p=vec2(d.x+sin(time*.07*z+d.w*6.)*.05,fract(d.y-time*.006*z-fall*(.5+z*.8)));p+=look*.012*z;gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0.,1.);gl_PointSize=(2.+z*z*13.)*dpr*size.y/900.;a=(.05+.16*(1.-z))*(.55+.45*sin(time*(.3+d.w*.5)+d.w*30.));}`;
const DUST_F = `precision mediump float;in float a;out vec4 o;void main(){float r=length(gl_PointCoord-.5)*2.;o=vec4(vec3(1.,.86,.66)*a*smoothstep(1.,.35,r),0.);}`;

/* ---------- files ---------- */
// a dropped connection is tried again after a short wait; a file that does not exist is not
const get = (url, tries = 4) => fetch(url).then(r => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r; }).catch(e => { if (!(e instanceof TypeError) || tries < 2) throw e; return new Promise(r => setTimeout(r, 1200 / tries)).then(() => get(url, tries - 1)); });
export const unzip = async url => new Response((await get(url)).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
// light pictures hold numbers, not colours to look at: the browser must hand them over untouched
export async function picture(url, { colour = true, wrap = T.RepeatWrapping, flip = true } = {}) {
  const image = await createImageBitmap(await (await get(url)).blob(), { imageOrientation: flip ? 'flipY' : 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), t = new T.Texture(image);
  t.flipY = false; t.colorSpace = colour ? T.SRGBColorSpace : T.NoColorSpace; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = 8; t.wrapS = t.wrapT = wrap; t.needsUpdate = true; return t;
}
// brushed metal: fine streaks that run up and down. Repeats every 2 m across and 2.2 m up
function brushed() {
  const w = 2048, h = 64, out = new Uint8Array(w * h), smooth = t => t * t * (3 - 2 * t); let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; const sum = new Float32Array(w * h);
  for (const [nx, ny, k] of [[512, 5, .55], [1024, 10, .3], [2048, 20, .15]]) { const g = Float32Array.from({ length: nx * ny }, rnd); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = x / w * nx, v = y / h * ny, i = Math.floor(u), j = Math.floor(v), a = smooth(u - i), b = smooth(v - j), at = (p, q) => g[(q % ny) * nx + p % nx]; sum[y * w + x] += k * mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b); } }
  sum.forEach((v, i) => { out[i] = clamp(v) * 255; }); const t = new T.DataTexture(out, w, h, T.RedFormat, T.UnsignedByteType); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

export function createStage(canvas) {
  const gl = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' }); gl.outputColorSpace = T.LinearSRGBColorSpace; gl.autoClear = false; gl.info.autoReset = false; gl.debug.checkShaderErrors = false;
  T.RectAreaLightTexturesLib.init(); const film = new T.Data3DTexture(new Uint8Array(33 ** 3 * 4), 33, 33, 33); film.minFilter = film.magFilter = T.LinearFilter; film.unpackAlignment = 1;
  const ready = unzip(new URL('../models/colour.bin', import.meta.url)).then(b => { film.image.data.set(new Uint8Array(b)); film.needsUpdate = true; });
  const common = { film: { value: film }, ltc1: { value: T.RectAreaLightTexturesLib.LTC_HALF_1 }, ltc2: { value: T.RectAreaLightTexturesLib.LTC_HALF_2 }, grain: { value: brushed() } };

  const full = new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))); full.frustumCulled = false; const flat = new T.Scene(), still = new T.Camera(); flat.add(full);
  const pass = (fragmentShader, uniforms) => new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: FULL, fragmentShader, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])), depthTest: false, depthWrite: false, blending: T.NoBlending });
  const run = (material, uniforms, to, face, level) => { full.material = material; for (const k in uniforms) { const v = material.uniforms[k]; if (v.value?.set && Array.isArray(uniforms[k])) v.value.set(...uniforms[k]); else v.value = uniforms[k]; } gl.setRenderTarget(to, face, level); gl.render(flat, still); };
  const hot = pass(HOT, { a: null, px: new T.Vector2() }), blur = pass(BLUR, { a: null, way: new T.Vector2(), wide: 1 }), final = pass(FINAL, { a: null, g1: null, g2: null, g3: null, px: new T.Vector2(), size: new T.Vector2(), time: 0, tall: 0, sharp: 0, travel: 0, blur: 0 });
  const motes = new T.Points(new T.BufferGeometry().setAttribute('d', new T.BufferAttribute(Float32Array.from({ length: 64 * 4 }, Math.random), 4)), new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: DUST_V, fragmentShader: DUST_F, uniforms: { time: { value: 0 }, fall: { value: 0 }, dpr: { value: 1 }, size: { value: new T.Vector2() }, look: { value: new T.Vector2() } }, depthTest: false, depthWrite: false, transparent: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor })); motes.geometry.setDrawRange(0, 64); motes.frustumCulled = false; const air = new T.Scene(); air.add(motes);

  const s = { gl, common, ready, run, pass, W: 1, H: 1, SW: 1, SH: 1, ratio: 1, share: 1, tall: false, shot: null, mirrors: [], T };
  let bloom = []; const target = (w, h, o) => new T.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), { depthBuffer: false, stencilBuffer: false, ...o }); s.target = target;
  s.size = (w, h, ratio, share = s.share) => {
    s.share = share; s.W = w; s.H = h; s.ratio = ratio; s.tall = w / h <= 1; gl.setPixelRatio(ratio); gl.setSize(w, h, false); s.SW = Math.round(w * ratio * share); s.SH = Math.round(h * ratio * share); s.shot?.dispose(); s.mirrors.forEach(t => t.dispose()); bloom.flat().forEach(t => t.dispose());
    s.shot = target(s.SW, s.SH, { depthBuffer: true, samples: 4 }); const k = Math.min(.5, 540 / s.SH); s.mirrors = [0, 1].map(() => target(s.SW * k, s.SH * k, { depthBuffer: true, samples: 4, type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter })); bloom = [4, 8, 16].map(d => [0, 1].map(() => target(s.SW / d, s.SH / d, { type: T.HalfFloatType })));
  };
  // Where the film's whole 16:9 picture would lie on the screen, so words and subject keep their places. focus: where the subject sits across it
  s.rect = (focus = .66) => { const { W, H } = s; if (s.tall) { const h = Math.max(H * .7, W / 680 * 900) * 1.03, w = h * 16 / 9; return [W / 2 - focus * w, 0, w, h]; } const k = Math.max(W / 1600, H / 900) * 1.03, w = 1600 * k, h = 900 * k; return [clamp(W * .67 - .66 * w, W - w, 0), (H - h) / 2, w, h]; };
  // a camera with a given lens (mm on a 36 mm wide picture) whose straight-ahead point lies at `middle` across the film's picture
  s.lens = (cam, r, mm, middle, near, far) => { const k = mm / 36, e = cam.projectionMatrix.elements; e.fill(0); e[0] = 2 * r[2] * k / s.W; e[5] = 2 * r[3] * k * 16 / 9 / s.H; e[8] = -((r[0] + middle * r[2]) / s.W * 2 - 1); e[9] = -(1 - 2 * (r[1] + .5 * r[3]) / s.H); e[10] = -(far + near) / (far - near); e[11] = -1; e[14] = -2 * far * near / (far - near); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); return r[3] * k * 16 / 9 / s.H; };
  // the three corner rays of the picture, so a shader can follow what it sees
  const turn = new T.Matrix4(); s.rays = (cam, out) => { const e = cam.projectionMatrix.elements, at = (x, y) => new T.Vector3((x * 2 - 1 + e[8]) / e[0], (y * 2 - 1 + e[9]) / e[5], -1).applyMatrix4(turn), o = (turn.extractRotation(cam.matrixWorld), at(0, 0)); out[0].copy(o); out[1].copy(at(1, 0)).sub(o); out[2].copy(at(0, 1)).sub(o); };
  s.camera = () => { const c = new T.Camera(); c.matrixAutoUpdate = c.matrixWorldAutoUpdate = false; return c; };
  s.into = (to, x, y, w, h, cut) => { to.viewport.set(x, y, w, h); if (cut) { to.scissor.set(...cut); to.scissorTest = true; } else to.scissorTest = false; gl.setRenderTarget(to); };

  /* scenes: [{ draw, shift, cut }]. Both are drawn into one picture, each only where it can be seen */
  s.draw = ({ scenes, travel = 0, time = 0, look = { x: 0, y: 0 }, sharp = 0, speed = 0, calm = false }) => {
    gl.info.reset(); const { SW, SH, shot } = s, up = Math.round(travel * (1 + SLAB) * SH), gap = Math.round(SLAB * SH), views = scenes.map((q, i) => { const shift = i ? up - SH - gap : up, low = clamp(shift, 0, SH), high = clamp(shift + SH, 0, SH); return { ...q, slot: i, shift, cut: high - low > 0 ? [0, low, SW, high - low] : null }; }).filter(v => v.cut);
    views.forEach(v => v.scene.prepare(v)); s.into(shot, 0, 0, SW, SH); gl.setClearColor(0, 1); gl.clear(true, true, false);
    views.forEach(v => { s.into(shot, 0, v.shift, SW, SH, views.length > 1 || v.shift ? v.cut : null); v.scene.paint(v); }); shot.scissorTest = false;
    run(hot, { a: shot.texture, px: [1 / SW, 1 / SH] }, bloom[0][0]); let source = bloom[0][0]; const k = SH / 720;
    bloom.forEach(([p, q], i) => { const wide = [3, 8.5, 26][i] * k / [4, 8, 16][i], from = i ? source : p, [x, y] = i ? [p, q] : [q, p]; run(blur, { a: from.texture, way: [1 / p.width, 0], wide }, x); run(blur, { a: x.texture, way: [0, 1 / p.height], wide }, y); source = y; });
    run(final, { a: shot.texture, g1: bloom[0][0].texture, g2: bloom[1][1].texture, g3: bloom[2][1].texture, px: [1 / SW, 1 / SH], size: [s.W, s.H], time: time % 60, tall: s.tall ? 1 : 0, sharp, travel, blur: speed }, null);
    if (!calm) { const v = motes.material.uniforms; v.time.value = time; v.fall.value = travel; v.dpr.value = s.ratio; v.size.value.set(s.W, s.H); v.look.value.set(look.x, look.y); gl.setRenderTarget(null); gl.render(air, still); }
  };
  s.info = () => ({ calls: gl.info.render.calls, triangles: gl.info.render.triangles, screen: `${s.SW}x${s.SH}`, textures: gl.info.memory.textures });
  return s;
}
