// The "How we work" lift, drawn live with three.js. There are no film frames here: every screen refresh is its own picture.
// Models, lights, camera and movements are the ones of the film (tools/film.py, parts), so both can be compared. Units are metres, z is up.
import * as T from '../shared/vendor/three.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
const rgb = h => [0, 2, 4].map(i => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }), times = (c, k) => c.map(x => x * k);
const W = .86, D = .8, H = 2.42, FOCUS = .66, LENS = 39 / 36, CROP = 680 / 1600;

/* ---------- lights: rectangles, as in the film. place, two half sides, strength in watts, colour ---------- */
const LAMPS = [
  { at: [-5.2, -3.6, 4.4], x: [.5692, -.8222, 0], y: [.3328, .2304, .9144], size: [1.4, 6], watts: 900, colour: [.624, .7913, .9131], shadow: 1 },
  { at: [9.5, 4.2, 5.4], x: [-.4044, .9146, 0], y: [-.3142, -.1389, .9391], size: [1.4, 5], watts: 3000, colour: [1, .4851, .1878], shadow: 1 },
  { at: [0, .8, 8], x: [-1, 0, 0], y: [0, -.9935, .1135], size: [4, .8], watts: 620, colour: [.7084, .8228, .8879], shadow: 1 },
  { at: [2.5, -9, 3.2], x: [.9635, .2676, 0], y: [-.0397, .1428, .989], size: [5, 3], watts: 330, colour: [.3467, .5271, .6584] },
];
const CELL = 1024, REACH = 3.5; // shadow picture for each lamp, and how far from the lift's middle it has to see

/* ---------- shaders ---------- */
const COLOUR = `
uniform sampler3D film;uniform float raw;
const float LOW=.002,HIGH=64.;
vec3 toned(vec3 c){vec3 s=log((clamp(c,0.,HIGH)+LOW)/LOW)/log((HIGH+LOW)/LOW);return texture(film,(s*32.+.5)/33.).rgb;} // scene light to screen colour, the film's own table
vec3 haze(vec3 p){float v=max(0.,1.-length(vec2(.085*p.x,.15*p.z-.42)));return vec3(.0782,.2122,.2874)*.42*pow(v,1.6);}`; // the glow on the wall behind
const VERT = `precision highp float;
in vec3 position,normal;in vec2 uv;uniform mat4 modelMatrix,viewMatrix,projectionMatrix;uniform float flip;out vec3 vW,vN;out vec2 vU;
void main(){vec4 w=modelMatrix*vec4(position,1.);gl_Position=projectionMatrix*viewMatrix*w;vW=vec3(w.xy,w.z*flip);vN=mat3(modelMatrix)*normal;vN.z*=flip;vU=uv;}`;
const LIGHT = `
uniform vec3 eye,corner[24],power[6],ring;uniform sampler2D ltc1,ltc2;uniform highp sampler2DShadow shade;uniform mat4 sun[3];uniform vec3 soft;uniform vec4 room;
#ifndef TAPS
#define TAPS 12
#endif

const vec2 DISK[12]=vec2[](vec2(-.326,-.406),vec2(-.840,-.074),vec2(-.696,.457),vec2(-.203,.621),vec2(.962,-.195),vec2(.473,-.480),vec2(.519,.767),vec2(.185,-.893),vec2(.507,.064),vec2(.896,.412),vec2(-.322,-.933),vec2(-.092,.112));
float lit(int i,vec3 p,vec3 n){
  mat4 m=sun[i];vec4 q=m*vec4(p+n*.012,1.);if(q.w<=0.)return 1.;vec3 c=q.xyz/q.w;if(min(c.x,c.y)<0.||max(c.x,c.y)>1.)return 1.;
  vec3 t=normalize(abs(n.z)<.9?vec3(-n.y,n.x,0.):vec3(1.,0.,-n.x)),k=cross(n,t);vec4 e=m*vec4(t,0.),f=m*vec4(k,0.);vec3 g=(e.xyz-c*e.w)/q.w,h=(f.xyz-c*f.w)/q.w; // how depth changes across the surface, as the lamp sees it
  float det=g.x*h.y-g.y*h.x;vec2 lean=abs(det)<1e-9?vec2(0.):vec2(g.z*h.y-h.z*g.y,h.z*g.x-g.z*h.x)/det;float s=0.,r=soft[i]*.5,most=.012;
  int most_=raw>.5?4:TAPS;for(int j=0;j<most_;j++){vec2 w=DISK[j]*r,u=clamp(c.xy+w,.002,.998);s+=texture(shade,vec3((u.x+float(i))/3.,u.y,c.z+clamp(dot(lean,w),-most,most)-.0004));}return s/float(most_);}
vec3 side(vec3 a,vec3 b){float x=dot(a,b),y=abs(x),v=(.8543985+(.4965155+.0145206*y)*y)/(3.4175940+(4.1616724+y)*y);return cross(a,b)*(x>0.?v:.5*inversesqrt(max(1.-x*x,1e-7))-v);}
// how much of what a surface sees is filled by lamp i (linearly transformed cosines, Heitz and others 2016)
float seen(mat3 m,vec3 p,int i,bool turned){vec3 a=normalize(m*(corner[i*4]-p)),b=normalize(m*(corner[i*4+1]-p)),c=normalize(m*(corner[i*4+2]-p)),d=normalize(m*(corner[i*4+3]-p));if(turned){vec3 q=b;b=d;d=q;}vec3 f=side(a,b)+side(b,c)+side(c,d)+side(d,a);float l=length(f);return max((l*l+f.z)/(l+1.),0.);}
bool ahead(vec3 p,int i){vec3 a=corner[i*4];return dot(cross(corner[i*4+1]-a,corner[i*4+3]-a),p-a)>0.;}
vec3 wall(vec3 p,vec3 r,float rough){if(r.y<=.01)return vec3(0.);float d=(12.-p.y)/r.y,w=max(.05,d*rough*.9);vec3 q=p+r*d;float k=mix(.12,1.,smoothstep(-w,w,q.z));q.z=mix(abs(q.z),2.8,clamp(rough*1.1,0.,.8));return haze(q)*k*smoothstep(.01,.2,r.y)*mix(1.,.75,clamp(rough*2.,0.,1.));}
vec3 shine(vec3 p,vec3 n,vec3 v,vec3 base,float metal,float rough,int from,int to,float cut){
  vec3 f0=mix(vec3(.04),base,metal),tint=base*(1.-metal);float nv=clamp(dot(n,v),0.,1.);
  vec2 k=vec2(rough,sqrt(1.-nv))*63./64.+.5/64.;vec4 t1=textureLod(ltc1,k,0.),t2=textureLod(ltc2,k,0.);vec3 x=v-n*dot(v,n);x=dot(x,x)<1e-6?normalize(cross(n,vec3(.3,.9,.1))):normalize(x);vec3 y=-cross(n,x);
  mat3 plain=transpose(mat3(x,y,n)),bent=mat3(vec3(t1.x,0.,t1.y),vec3(0.,1.,0.),vec3(t1.z,0.,t1.w))*plain;vec3 fr=f0*t2.x+(1.-f0)*t2.y,sum=vec3(0.);
  for(int i=from;i<to;i++){if(power[i].r+power[i].b<=0.)continue;bool turned=!ahead(p,i);if(turned&&i<5)continue;float s=i<3?lit(i,p,n):1.;if(s<=0.)continue;vec3 e=fr*seen(bent,p,i,turned);if(metal<1.)e+=tint*seen(plain,p,i,turned);sum+=power[i]*e*s;}
  vec3 r=reflect(-v,n);sum+=wall(p,r,rough)*fr*cut+tint*haze(vec3(0.,0.,2.))*max(0.,n.y)*.35;
  if(room.w>0.&&n.z*n.z<.5&&dot(n.xy,p.xy)<0.)sum+=(fr*.8+tint)*room.w*vec3(.85,.9,1.)*smoothstep(3.6,1.2,p.z);
  vec3 far3=abs(vec3(p.xy,p.z-room.z))-vec3(.875,.815,1.24);if(room.x>0.&&max(far3.x,max(far3.y,far3.z))<0.&&dot(n.xy,p.xy)<.3)sum+=(fr*.8+tint)*room.x*mix(vec3(.62,.78,.86),vec3(.9,.7,.5),room.y)*(.55+.45*clamp((p.z-room.z)/1.2,-1.,1.));
  // the scanning ring: a thin bright circle, seen in the surface where the mirrored view passes closest to it
  if(ring.x>0.&&dot(n.xy,p.xy)>.05){float h=ring.y-p.z,f=max(1e-4,dot(r.xy,r.xy)),e=dot(p.xy,r.xy),t=clamp((-e+sqrt(max(0.,e*e-f*(dot(p.xy,p.xy)-ring.z*ring.z))))/f,0.,4.);vec2 q=p.xy+r.xy*t;vec3 l=vec3(normalize(q+1e-4)*ring.z,ring.y)-p;float d=length(l);l/=d;float nl=max(0.,dot(n,l)),nh=max(0.,dot(n,normalize(l+v))),a=max(.02,rough*rough),g=a*a/max(1e-5,(nh*nh*(a*a-1.)+1.));g*=g/(a*a);
    vec3 m=vec3(normalize(p.xy+1e-4)*ring.z,ring.y)-p;float b=length(m);sum+=ring.x*.055*smoothstep(1.7,.5,abs(h))*vec3(1.,.3515,.0232)*(fr*g*smoothstep(0.,.15,nl)*.012/(d*4.*a)+tint*max(0.,dot(n,m)/b)*.0076/b);}
  return sum;}`;
const LIFT = `precision highp float;precision highp sampler3D;
in vec3 vW,vN;in vec2 vU;out vec4 o;${COLOUR}${LIGHT}
uniform vec3 base;uniform float metal,rough,wipe,rise;uniform sampler2D grain;
#if defined(MAP)||defined(WIPE)
uniform sampler2D map;uniform vec4 fit;
#endif
void main(){
  #ifdef RISE
  if(vW.z>rise)discard;
  #endif
  vec3 n=normalize(vN),v=normalize(eye-vW),c=base;float m=metal,r=rough,g=0.;
  #ifdef GRAIN
  g=mix(.5,texture(grain,vU*vec2(.5,.45)).r,.6);float q=clamp((g-.3)/.4,0.,1.);r=mix(r-.07,r+.1,q);
  #endif
  #ifdef MAP
  c=texture(map,(vU-fit.xy)/fit.zw).rgb;
  #endif
  #ifdef WIPE
  g=mix(.5,texture(grain,vU*vec2(.5,.45)).r,.55);float old=smoothstep(.004,-.004,vW.x-wipe);r=mix(.17+.25*g,.62+.25*g,old);m=1.-old;c=mix(c,texture(map,(vU-fit.xy)/fit.zw).rgb,old);
  #endif
  vec3 dn=max(abs(dFdx(n)),abs(dFdy(n)));r=clamp(r+min(.2,.6*max(dn.x,max(dn.y,dn.z))),.05,1.);
  vec3 s=shine(vW,n,v,c,m,r,0,6,1.);
  #ifdef RISE
  s+=vec3(.35,.8,.95)*5.*exp(-max(0.,rise-vW.z)*26.);
  #endif
  o=raw>.5?vec4(s,vW.z):vec4(toned(s),1.);}`;
const GLOW = `precision highp float;precision highp sampler3D;
in vec3 vW,vN;in vec2 vU;out vec4 o;${COLOUR}uniform vec3 light;uniform float rise;
void main(){
  #ifdef RISE
  if(vW.z>rise)discard;
  #endif
  o=raw>.5?vec4(min(light,vec3(9.))*.12,vW.z):vec4(toned(light),1.);}`;
const WALL = `precision highp float;precision highp sampler3D;
in vec3 vW,vN;in vec2 vU;out vec4 o;${COLOUR}
void main(){vec3 c=haze(vW)+vec3(.0002,.0004,.0006);o=raw>.5?vec4(c,min(vW.z+3.,9.)):vec4(toned(c),1.);}`;
// the floor mirrors the lift. The further a thing is above the floor, the more its mirror picture is drawn out, mostly up and down
const FLOOR = `precision highp float;precision highp sampler3D;
in vec3 vW,vN;in vec2 vU;out vec4 o;${COLOUR}${LIGHT}uniform sampler2D mirror;uniform vec2 screen;uniform float zoom,levels;uniform vec3 ray[3];
void main(){
  vec3 n=vec3(0.,0.,1.),v=eye-vW;float far=length(v);v/=far;float nv=max(.02,v.z);vec3 s=shine(vW,n,v,vec3(.0018,.0027,.0033),0.,.24,0,4,0.);
  vec2 uv=gl_FragCoord.xy/screen;float reach=0.,all=0.;vec3 sum=vec3(0.);
  float here=length(v.xy)*far,high=eye.z,h=max(max(textureLod(mirror,uv,3.).a,textureLod(mirror,uv-vec2(0.,.03),4.).a),.03),k0=.085*zoom,hop=min(h,4.)/nv,most=hop*k0/(far+hop),lod=clamp(log2(most*.3*levels),0.,6.);
  for(int i=0;i<17;i++){float x=(float(i)-8.)/8.*2.2*most;vec2 q=uv+vec2(0.,x);vec4 m=textureLod(mirror,q,lod);vec3 d=ray[0]+ray[1]*q.x+ray[2]*q.y;float cross_=d.z<-1e-3?high*length(d.xy)/-d.z:400.,gone=cross_*(1.+m.a/high)-here; // how far behind this spot the mirrored thing stands
    float w0=max(max(gone,.05)*k0/(far+max(gone,.05)),most*.14),w=exp(-x*x*.5/(w0*w0))/w0;sum+=min(m.rgb,vec3(12.))*w*smoothstep(-.05,.35,gone);all+=w;}
  vec2 ab=vec2(-1.04,1.04)*(min((1.-.24)*(1.-.24),exp2(-9.28*nv))*(1.-.24)+.0425)+vec2(1.04-.24*.572,-.04+.24*.022);sum/=max(all,1e-6);
  s+=sum*(.04*ab.x+ab.y);o=raw>.5?vec4(s,0.):vec4(toned(s),1.);}`;
const LINE_V = `precision highp float;in vec3 position,to;in vec2 way;uniform mat4 viewMatrix,projectionMatrix;uniform float height,flip,least;uniform vec2 screen;out float vD,vR,vZ;
void main(){vec3 a=position,b=to;bool up=b.z-a.z>.01;if(up){b.z=min(b.z,height);}else b=mix(a,b,smoothstep(0.,.3,height-a.z));
  bool gone=up?a.z>=height:a.z>=height;vZ=way.x<.5?a.z:b.z;a.z*=flip;b.z*=flip;mat4 m=projectionMatrix*viewMatrix;vec4 p=m*vec4(a,1.),q=m*vec4(b,1.);vec2 d=(q.xy/q.w-p.xy/p.w)*screen;d=length(d)<1e-3?vec2(1.,0.):normalize(d);
  vec4 c=way.x<.5?p:q;float r=max(least,.0062*projectionMatrix[1][1]*screen.y*.5/c.w);vec2 e=vec2(-d.y,d.x)*way.y*(r+1.)+d*(way.x*2.-1.)*r;c.xy+=e*2./screen*c.w;vD=way.y*(r+1.);vR=r;gl_Position=gone?vec4(2.,2.,2.,1.):c;}`;
const LINE_F = `precision highp float;precision highp sampler3D;in float vD,vR,vZ;out vec4 o;${COLOUR}uniform float strength;
void main(){float a=clamp(vR-abs(vD)+.5,0.,1.)*clamp(strength/2.5,0.,1.);vec3 c=vec3(.3467,.7913,.8963)*strength;if(raw>.5){if(a<.05)discard;o=vec4(c*a*.42,vZ);}else o=vec4(toned(c*1.6)*a,a);}`;
const FULL = `precision highp float;in vec3 position;out vec2 uv;void main(){uv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`;
const HOT = `precision highp float;in vec2 uv;out vec4 o;uniform sampler2D a;uniform vec2 px;void main(){vec3 c=vec3(0.);for(int i=0;i<4;i++)c+=max(vec3(0.),texture(a,uv+px*vec2(float(i&1)*2.-1.,float(i>>1)*2.-1.)).rgb-.659)*2.931;o=vec4(c*.25,1.);}`;
const BLUR = `precision highp float;in vec2 uv;out vec4 o;uniform sampler2D a;uniform vec2 way;uniform float wide;void main(){vec3 c=vec3(0.);float n=0.;for(int i=-6;i<=6;i++){float x=float(i)*wide*.42,w=exp(-x*x/(2.*wide*wide));c+=texture(a,uv+way*x).rgb*w;n+=w;}o=vec4(c/n,1.);}`;
// glow round bright things and the film's colour grade (tools/grade.py), then shade for the words, darker corners and a little grain (v2/js/film.js)
const FINAL = `precision highp float;in vec2 uv;out vec4 o;uniform sampler2D a,g1,g2,g3;uniform vec2 px;uniform float time,tall,sharp;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec3 c=texture(a,uv).rgb;
  if(sharp>0.){vec3 n=(texture(a,uv+vec2(px.x,0.)).rgb+texture(a,uv-vec2(px.x,0.)).rgb+texture(a,uv+vec2(0.,px.y)).rgb+texture(a,uv-vec2(0.,px.y)).rgb)*.25;c=clamp(c+(c-n)*sharp,0.,1.);}
  vec3 warm=vec3(1.,.84,.64);c=1.-(1.-c)*(1.-min(vec3(1.),texture(g1,uv).rgb)*.30*warm)*(1.-min(vec3(1.),texture(g2,uv).rgb)*.26*warm)*(1.-min(vec3(1.),texture(g3,uv).rgb)*.20*warm);
  c=vec3(1.03*pow(max(0.,(c.r-.004)/.996),1.02),1.01*max(0.,(c.g-.002)/.998),pow(c.b,.965));float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,1.05);
  if(tall>.5)c=mix(c,vec3(.012,.022,.03),smoothstep(.62,.97,1.-uv.y));else c*=mix(.13,1.,smoothstep(.12,.56,uv.x));
  vec2 q=uv-.5;c*=1.-dot(q,q)*.62;l=dot(c,vec3(.3,.6,.1));c+=(h(gl_FragCoord.xy*.71+fract(time)*91.)-.5)*mix(.016,.008,l);o=vec4(c,1.);}`;

/* ---------- files ---------- */
const plain = async path => { const r = await fetch(new URL(path, import.meta.url)); if (!r.ok) throw new Error(`${path}: ${r.status}`); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); };
const picture = path => new Promise((yes, no) => { const i = new Image(); i.onload = () => { const t = new T.Texture(i); t.colorSpace = T.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = 8; t.wrapS = t.wrapT = T.RepeatWrapping; t.needsUpdate = true; yes(t); }; i.onerror = no; i.src = new URL(path, import.meta.url); });
// brushed metal: fine streaks that run up and down. Repeats every 2 m across and 2.2 m up
function brushed() {
  const w = 2048, h = 64, out = new Uint8Array(w * h), smooth = t => t * t * (3 - 2 * t); let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; const sum = new Float32Array(w * h);
  for (const [nx, ny, k] of [[512, 5, .55], [1024, 10, .3], [2048, 20, .15]]) { const g = Float32Array.from({ length: nx * ny }, rnd); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = x / w * nx, v = y / h * ny, i = Math.floor(u), j = Math.floor(v), a = smooth(u - i), b = smooth(v - j), at = (p, q) => g[(q % ny) * nx + p % nx]; sum[y * w + x] += k * mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b); } }
  sum.forEach((v, i) => { out[i] = clamp(v) * 255; }); const t = new T.DataTexture(out, w, h, T.RedFormat, T.UnsignedByteType); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

export async function createLift(canvas) {
  const [file, table, walnut, marble, worn] = await Promise.all([plain('lift.bin'), plain('colour.bin'), picture('walnut.webp'), picture('marble.webp'), picture('worn.webp')]);
  const gl = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' }); gl.outputColorSpace = T.LinearSRGBColorSpace; gl.autoClear = false; gl.info.autoReset = false;
  T.RectAreaLightTexturesLib.init(); const film = new T.Data3DTexture(new Uint8Array(table), 33, 33, 33); film.minFilter = film.magFilter = T.LinearFilter; film.unpackAlignment = 1; film.needsUpdate = true;
  const u = {}, uniform = (k, value) => (u[k] = { value }), pick = o => ({ ...u, ...Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }])) });
  uniform('film', film); uniform('raw', 0); uniform('flip', 1); uniform('eye', new T.Vector3()); uniform('corner', Array.from({ length: 24 }, () => new T.Vector3())); uniform('power', Array.from({ length: 6 }, () => new T.Vector3())); uniform('ring', new T.Vector3());
  uniform('ltc1', T.RectAreaLightTexturesLib.LTC_HALF_1); uniform('ltc2', T.RectAreaLightTexturesLib.LTC_HALF_2); uniform('shade', null); uniform('sun', [0, 1, 2].map(() => new T.Matrix4())); uniform('soft', new T.Vector3()); uniform('grain', brushed()); uniform('wipe', -9); uniform('rise', 99); uniform('height', 0); uniform('strength', 0); uniform('least', .8); uniform('screen', new T.Vector2()); uniform('mirror', null); uniform('zoom', 1); uniform('levels', 1); uniform('ray', [0, 1, 2].map(() => new T.Vector3())); uniform('room', new T.Vector4());

  /* materials: the numbers of the film */
  const raw = (fragmentShader, uniforms, defines = {}, more = {}) => new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: VERT, fragmentShader, uniforms, defines, ...more });
  const both = make => ({ whole: make({}), rising: make({ RISE: 1 }) }); // rising: while the solid parts grow out of the drawing
  const metal = (hex, rough, grain = true) => both(d => raw(LIFT, pick({ base: new T.Vector3(...rgb(hex)), metal: 1, rough }), grain ? { ...d, GRAIN: 1 } : d)), paint = (hex, rough) => both(d => raw(LIFT, pick({ base: new T.Vector3(...rgb(hex)), metal: 0, rough }), d));
  const mapped = (map, fit, rough) => both(d => raw(LIFT, pick({ base: new T.Vector3(), metal: 0, rough, map, fit: new T.Vector4(...fit) }), { ...d, MAP: 1 })), glow = c => both(d => raw(GLOW, pick({ light: new T.Vector3(...c) }), d));
  const lampLight = glow([0, 0, 0]), scanLight = glow([0, 0, 0]);
  const M = { steel: metal('b9bfc0', .27), steelh: metal('aeb5b7', .3), dark: metal('3a4145', .34), bronze: metal('9d7d5a', .27), blackm: metal('15191b', .38), chrome: metal('d5dadb', .07, false), rubber: paint('0b0d0e', .42), ink: paint('0b1013', .6), amber: glow(times(rgb('ff9d1c'), 5)), rope: metal('ffffff', .42, false), rail: metal('d8dfe2', .32, false), drum: metal('3a4145', .3, false), lampp: lampLight, scan: scanLight,
    walnut: mapped(walnut, [-.29, 0, .58, 2.42], .3), m3: mapped(marble, [-.86, -.8, 1.72, 1.6], .12), panels: both(d => raw(LIFT, pick({ base: new T.Vector3(...rgb('b9bfc0')), metal: 1, rough: .3, map: worn, fit: new T.Vector4(-.9, 0, 1.8, 2.42) }), { ...d, WIPE: 1 })) };

  /* models */
  const length = new DataView(file).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, length))), from = 4 + length;
  const scene = new T.Scene(), world = new T.Group(), root = new T.Group(), G = {}; scene.add(world); world.add(root); scene.matrixAutoUpdate = false;
  for (const k of ['floor', 'left', 'right', 'back', 'front', 'panel', 'roof', 'operator', 'doorL', 'doorR', 'sling']) root.add(G[k] = new T.Group()); for (const k of ['rails', 'mach', 'cw', 'scan']) world.add(G[k] = new T.Group()); G.mach.add(G.sheave = new T.Group());
  const add = (geometry, m, to) => { const o = new T.Mesh(geometry, m.whole); o.frustumCulled = false; o.userData.m = m; to.add(o); return o; }, meshes = [];
  for (const s of head.sets) { const v = new Float32Array(file, from + s.at, s.corners * 8), g = new T.BufferGeometry(), cut = (at, n) => { const a = new Float32Array(s.corners * n); for (let i = 0; i < s.corners; i++) for (let k = 0; k < n; k++) a[i * n + k] = v[i * 8 + at + k]; return new T.BufferAttribute(a, n); };
    g.setAttribute('position', cut(0, 3)); g.setAttribute('normal', cut(3, 3)); g.setAttribute('uv', cut(6, 2)); g.setIndex(new T.BufferAttribute(new Uint32Array(file, from + s.at + s.corners * 32, s.index), 1)); const own = { rails: { steel: 'rail' }, mach: { dark: 'drum', blackm: 'blackm' } }, o = add(g, M[own[s.part]?.[s.material] || s.material], G[s.part]); meshes.push(o); }
  const ropes = [-.045, -.015, .015, .045].map(x => { const g = new T.CylinderGeometry(.007, .007, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, -.5), o = add(g, M.rope, world); o.position.x = x; return o; });
  const blade = add(new T.BoxGeometry(.008, 2.5, 3.1).translate(0, 0, 1.55), glow(times(rgb('ffb861'), 4)), world);
  const ground = add(new T.PlaneGeometry(60, 42).translate(0, 9, 0), { whole: raw(FLOOR, u, { TAPS: 6 }) }, world), back = add(new T.PlaneGeometry(80, 25).rotateX(Math.PI / 2).translate(0, 11.95, 12), { whole: raw(WALL, u) }, world);
  /* outline of the design stage: flat strips that always face the viewer */
  const n = head.lines.length, lg = new T.BufferGeometry(), a = [], b = [], way = [], ix = []; head.lines.forEach((l, i) => { for (const [e, s] of [[0, -1], [0, 1], [1, -1], [1, 1]]) { a.push(...l.slice(0, 3)); b.push(...l.slice(3)); way.push(e, s); } const k = i * 4; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); });
  lg.setAttribute('position', new T.BufferAttribute(new Float32Array(a), 3)); lg.setAttribute('to', new T.BufferAttribute(new Float32Array(b), 3)); lg.setAttribute('way', new T.BufferAttribute(new Float32Array(way), 2)); lg.setIndex(ix);
  const drawn = more => new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: LINE_V, fragmentShader: LINE_F, uniforms: u, side: T.DoubleSide, ...more }), inPicture = drawn({ transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor }), inMirror = drawn({ blending: T.NoBlending });
  const lines = new T.Mesh(lg, inPicture); lines.frustumCulled = false; lines.renderOrder = 5; scene.add(lines);

  /* ---------- targets ---------- */
  const shadows = new T.WebGLRenderTarget(CELL * 3, CELL, { depthBuffer: true, stencilBuffer: false, magFilter: T.NearestFilter, minFilter: T.NearestFilter }); shadows.depthTexture = new T.DepthTexture(CELL * 3, CELL, T.UnsignedIntType); shadows.depthTexture.compareFunction = T.LessEqualCompare; shadows.depthTexture.minFilter = shadows.depthTexture.magFilter = T.LinearFilter; u.shade.value = shadows.depthTexture;
  const casting = d => new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: VERT, fragmentShader: `precision highp float;in vec3 vW;out vec4 o;uniform float rise;void main(){if(vW.z>rise)discard;o=vec4(1.);}`, uniforms: u, side: T.DoubleSide, defines: d }), cast = casting({});
  const full = new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))); full.frustumCulled = false; const stage = new T.Scene(); stage.add(full);
  const pass = (fragmentShader, uniforms) => new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: FULL, fragmentShader, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])), depthTest: false, depthWrite: false, blending: T.NoBlending });
  const hot = pass(HOT, { a: null, px: new T.Vector2() }), blur = pass(BLUR, { a: null, way: new T.Vector2(), wide: 1 }), final = pass(FINAL, { a: null, g1: null, g2: null, g3: null, px: new T.Vector2(), time: 0, tall: 0, sharp: 0 });
  const cam = new T.Camera(), still = new T.Camera(); cam.matrixAutoUpdate = false; let shot = null, mirror = null, bloom = [], SW = 1, SH = 1, CW = 1, CH = 1, quality = 1;
  const target = (w, h, o) => new T.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), { depthBuffer: false, stencilBuffer: false, ...o });
  function size(w, h, ratio, share = quality) {
    quality = share; CW = w; CH = h; gl.setPixelRatio(ratio); gl.setSize(w, h, false); SW = Math.round(w * ratio * share); SH = Math.round(h * ratio * share); shot?.dispose(); mirror?.dispose(); bloom.flat().forEach(t => t.dispose());
    shot = target(SW, SH, { depthBuffer: true, samples: 4 }); const k = Math.min(.5, 520 / SH); mirror = target(SW * k, SH * k, { depthBuffer: true, samples: 4, type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }); u.mirror.value = mirror.texture; bloom = [4, 8, 16].map(d => [0, 1].map(() => target(SW / d, SH / d, { type: T.HalfFloatType })));
  }

  /* ---------- the movements of the film, at any moment t from 0 to 1 ---------- */
  const OUT = { floor: [0, 0, -.2], left: [-1, 0, 0], right: [1, 0, 0], back: [0, 1.35, 0], front: [0, -.75, 0], panel: [.62, -.5, .1], roof: [0, 0, .72], operator: [0, -1, .62], doorL: [-.25, -1.6, 0], doorR: [.25, -1.6, 0], sling: [0, .25, 1.35] }, eye = new T.Vector3(), aim = new T.Vector3();
  function pose(t, look) {
    const draw = ease(-.05, .13, t), lit = ease(.15, .24, t), k = ease(.17, .32, t) * (1 - ease(.42, .57, t)), run = ease(.82, .95, t), half = ease(.61, .67, t) * (1 - ease(.75, .81, t)), up = ease(.135, .235, t);
    u.height.value = mix(.05, 6, draw); u.strength.value = 7 * (1 - ease(.17, .3, t)); lines.visible = t < .3; u.rise.value = up < 1 ? mix(-.1, 5, up) : 99;
    root.position.z = mix(.32, .5, ease(.42, .6, t)) + run * .55; root.visible = up > 0; const open = run * .9; for (const q in OUT) G[q].position.set(...OUT[q]).multiplyScalar(k);
    G.doorL.position.x += -.275 - .5 * open; G.doorR.position.x += .275 + .5 * open; G.doorL.position.y -= D + .055; G.doorR.position.y -= D + .055;
    const on = ease(.5, .62, t), warm = lit * mix(.35, 1, on); ['whole', 'rising'].forEach(q => lampLight[q].uniforms.light.value.set(...times(rgb('ffdcae'), 12 * warm)));
    const r = ease(.4, .56, t), m = ease(.46, .6, t); G.rails.scale.z = Math.max(.001, r); G.rails.visible = r >= .001; G.mach.position.z = mix(7.4, 4.75, m); G.cw.position.set(0, 1.25, mix(5, 2.6, m) - run * .55); G.sheave.rotation.x = -run * 2.2; G.sheave.position.set(-.3, 0, .52); G.mach.visible = G.cw.visible = m > 0;
    const low = root.position.z + H + .6, grown = ease(.56, .62, t); for (const o of ropes) { o.position.z = 5.2; o.scale.z = Math.max(.001, (5.2 - low) * grown); o.visible = grown > .001; }
    const X = mix(-1.4, 0, half), tallB = ease(0, .07, half); u.wipe.value = half > 0 ? X : -9; blade.visible = half > 0; blade.position.set(X, 0, root.position.z - .1); blade.scale.z = Math.max(.001, tallB);
    const s2 = ease(.84, 1, t), ringUp = ease(0, .12, run); G.scan.visible = run > 0; G.scan.position.z = mix(.3, 3.2, s2); G.scan.scale.setScalar(mix(.55, 1, ringUp)); ['whole', 'rising'].forEach(q => scanLight[q].uniforms.light.value.set(...times(rgb('ffa02a'), 26 * ringUp))); u.ring.value.set(26 * ringUp, G.scan.position.z, 1.75 * G.scan.scale.x);
    const fade = mix(.12, 1, lit); let i = 0; const lamp = (at, x, y, sx, sy, c) => { const C = u.corner.value, h = (a, b, j) => C[i * 4 + j].set(...at.map((v, q) => v + x[q] * sx / 2 * a + y[q] * sy / 2 * b)); h(1, -1, 0); h(-1, -1, 1); h(-1, 1, 2); h(1, 1, 3); u.power.value[i++].set(...c); };
    for (const l of LAMPS) lamp(l.at, l.x, l.y, ...l.size, times(l.colour, l.watts * fade / (Math.PI * l.size[0] * l.size[1])));
    u.room.value.set(.8 * lit * (1 - k) * mix(.2, 1, open), .12, root.position.z + 1.21, .1 * lit * k);
    lamp([0, 0, root.position.z + H - .05 + G.roof.position.z], [1, 0, 0], [0, 1, 0], 1.2, 1.1, times([1, .6939, .4233], 48 * lit * mix(.3, 1, on) / (Math.PI * 1.32)));
    // the golden blade is a lamp too, and shines to both sides
    lamp([X, 0, root.position.z - .1 + 1.55 * tallB], [0, 1, 0], [0, 0, 1], 2.5, 3.1 * Math.max(.001, tallB), times(rgb('ffb861'), half > 0 ? 2.9 : 0));
    const angle = (mix(-34, 24, t) + look.x * 1.6) * Math.PI / 180, d = mix(9.6, 12.2, ease(.12, .3, t)); eye.set(Math.sin(angle) * d, -Math.cos(angle) * d, mix(1.5, 3, ease(.1, .5, t)) - look.y * .12); aim.set(0, 0, mix(1.55, 1.85, ease(.1, .3, t)) + m);
  }
  /* the camera of the film. r: where the whole 16:9 film picture would lie on the screen, so words and lift keep their places */
  function rect() {
    if (CW / CH <= 1) { const ih = Math.max(CH * .7, CW / 680 * 900) * 1.03, w = ih * 16 / 9; return [CW / 2 - FOCUS * w, 0, w, ih]; }
    const s = Math.max(CW / 1600, CH / 900) * 1.03, w = 1600 * s, h = 900 * s; return [clamp(CW * .67 - FOCUS * w, CW - w, 0), (CH - h) / 2, w, h];
  }
  const near = .1, reach = 60;
  function lens(r) { const e = cam.projectionMatrix.elements; e.fill(0); e[0] = 2 * r[2] * LENS / CW; e[5] = 2 * r[3] * LENS * 16 / 9 / CH; e[8] = -((r[0] + FOCUS * r[2]) / CW * 2 - 1); e[9] = -(1 - 2 * (r[1] + .5 * r[3]) / CH); e[10] = -(reach + near) / (reach - near); e[11] = -1; e[14] = -2 * reach * near / (reach - near); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); u.zoom.value = r[3] * LENS * 16 / 9 / CH; }
  const upward = new T.Vector3(0, 0, 1), aimAt = (c, at, to) => { c.matrix.lookAt(at, to, upward); c.matrix.setPosition(at); c.matrixWorld.copy(c.matrix); c.matrixWorldInverse.copy(c.matrixWorld).invert(); };

  /* lamps look at the lift: their view is the shadow picture */
  const middle = new T.Vector3(0, 0, 2.3), eyes = LAMPS.slice(0, 3).map((l, i) => { const c = new T.Camera(), at = new T.Vector3(...l.at), d = at.distanceTo(middle), f = d / REACH, n = Math.max(.5, d - 5.5), q = d + 6, e = c.projectionMatrix.elements; e.fill(0); e[0] = e[5] = f; e[10] = -(q + n) / (q - n); e[11] = -1; e[14] = -2 * q * n / (q - n); c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.matrixAutoUpdate = c.matrixWorldAutoUpdate = false; if (i === 2) at.y += .01; aimAt(c, at, middle); u.sun.value[i].makeScale(.5, .5, .5).setPosition(.5, .5, .5).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); u.soft.value.setComponent(i, [.028, .022, .034][i]); return c; });
  cam.matrixWorldAutoUpdate = false; const hidden = [ground, back, lines, blade];
  const run = (material, uniforms, to) => { full.material = material; for (const k in uniforms) { const v = material.uniforms[k]; if (v.value?.set && Array.isArray(uniforms[k])) v.value.set(...uniforms[k]); else v.value = uniforms[k]; } gl.setRenderTarget(to); gl.render(stage, still); };
  let was = null; const turn = new T.Matrix4();
  function draw({ t, time = 0, look = { x: 0, y: 0 }, sharp = 0 }) {
    gl.info.reset(); pose(t, look); const r = rect(); lens(r); world.scale.z = 1; u.flip.value = 1; world.updateMatrixWorld(true); const rising = u.rise.value < 90; if (rising !== was) { was = rising; world.traverse(o => { if (o.userData.m?.rising) o.material = rising ? o.userData.m.rising : o.userData.m.whole; }); }
    // 1. shadows
    const seen = hidden.map(o => o.visible); hidden.forEach(o => { o.visible = false; }); const ringOn = G.scan.visible; G.scan.visible = false; scene.overrideMaterial = cast; gl.setRenderTarget(shadows); shadows.scissorTest = false; shadows.viewport.set(0, 0, CELL * 3, CELL); gl.setRenderTarget(shadows); gl.clear(true, true, false);
    if (root.visible) eyes.forEach((c, i) => { shadows.viewport.set(i * CELL, 0, CELL, CELL); shadows.scissor.set(i * CELL, 0, CELL, CELL); shadows.scissorTest = true; gl.setRenderTarget(shadows); gl.render(scene, c); }); shadows.scissorTest = false;
    scene.overrideMaterial = null; hidden.forEach((o, i) => { o.visible = seen[i]; }); G.scan.visible = ringOn;
    // 2. the mirror picture for the floor
    aimAt(cam, eye, aim); { const e = cam.projectionMatrix.elements, at = (x, y) => new T.Vector3((x * 2 - 1 + e[8]) / e[0], (y * 2 - 1 + e[9]) / e[5], -1).applyMatrix4(turn.extractRotation(cam.matrixWorld)), o = at(0, 0); u.ray.value[0].copy(o); u.ray.value[1].copy(at(1, 0)).sub(o); u.ray.value[2].copy(at(0, 1)).sub(o); } u.raw.value = 1; u.flip.value = -1; u.eye.value.set(eye.x, eye.y, -eye.z); u.screen.value.set(mirror.width, mirror.height); u.least.value = .5; world.scale.z = -1; world.updateMatrixWorld(true); ground.visible = false; lines.material = inMirror; gl.setRenderTarget(mirror); gl.setClearColor(0, 0); gl.clear(true, true, false); gl.render(scene, cam);
    // 3. the picture itself
    u.raw.value = 0; u.flip.value = 1; u.eye.value.copy(eye); u.screen.value.set(SW, SH); u.levels.value = mirror.height; u.least.value = Math.max(.75, SH / 1300); world.scale.z = 1; world.updateMatrixWorld(true); ground.visible = true; lines.material = inPicture; gl.setRenderTarget(shot); gl.setClearColor(0, 1); gl.clear(true, true, false); gl.render(scene, cam);
    // 4. glow, colour, grain
    run(hot, { a: shot.texture, px: [1 / SW, 1 / SH] }, bloom[0][0]); let source = bloom[0][0]; const k = SH / 720;
    bloom.forEach(([p, q], i) => { const wide = [3, 8.5, 26][i] * k / [4, 8, 16][i]; if (i) { run(blur, { a: source.texture, way: [1 / p.width, 0], wide }, p); } else { run(blur, { a: p.texture, way: [1 / p.width, 0], wide }, q); run(blur, { a: q.texture, way: [0, 1 / p.height], wide }, p); source = p; return; } run(blur, { a: p.texture, way: [0, 1 / p.height], wide }, q); source = q; });
    run(final, { a: shot.texture, g1: bloom[0][0].texture, g2: bloom[1][1].texture, g3: bloom[2][1].texture, px: [1 / SW, 1 / SH], time: time % 60, tall: CW / CH <= 1 ? 1 : 0, sharp }, null); return r;
  }
  const spot = new T.Vector3(); // where a point of a moving part is on the screen, in points
  const where = (part, p) => { spot.set(...p).applyMatrix4(G[part].matrixWorld).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix); return [(spot.x + 1) / 2 * CW, (1 - spot.y) / 2 * CH]; };
  return { size, draw, where, get quality() { return quality; }, info: () => ({ calls: gl.info.render.calls, triangles: gl.info.render.triangles, screen: `${SW}x${SH}` }), warm() { for (const t of [0, .2, .64, .9]) draw({ t }); } };
}
