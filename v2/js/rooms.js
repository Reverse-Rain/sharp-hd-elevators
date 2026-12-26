// The rooms of the page, drawn live. Shapes, movements, lamps and the light on every wall come from tools/live.sh (v2/models).
// Walls take their light from pictures made once in Blender. Metal, glass and polished floors are worked out at every refresh, so they answer to the camera.
import { T, clamp, mix, ease, rgb, COLOUR, AREA, unzip, picture } from './stage.js';

const LAMPS = 8, LEVELS = 6;
/* What the files do not say about each room.
   ride: the moving part that is the cabin; its box is then counted from that part.
   open: how far its doors are open, 0 to 1. cabin: the box inside the lift. A, B: a place to stand in the room and in the cabin, with the walls round it, for reflections */
const ROOMS = {
  doors: { last: 43, open: t => ease(.03, .52, t), cabin: [[-.88, .3, -1], [.88, 2.05, 2.46]], A: { at: [0, -2.6, 1.5], box: [[-9, -9, -3.5], [9, -.02, 3.5]] }, B: { at: [0, .95, 1.35], box: [[-.875, .32, -2.45], [.875, 1.94, 2.45]] }, recess: [-.06, .3, 2.2], gap: o => [0, .6 * o, 0, Math.min(1, o * 2.5)], floor: 1, probe: .5 },
  hospital: { last: 19, open: t => ease(0, .55, t), cabin: [[-1.01, .3, -1], [1.01, 3.25, 2.52]], A: { at: [-.6, -2.6, 1.5], box: [[-12, -9, 0], [7, -.01, 3]] }, B: { at: [0, 1.5, 1.6], box: [[-1, .3, 0], [1, 3.2, 2.5]] }, floor: 1, probe: .75, clear: 'bed', sheen: .95, shade: ['bed', .5, .34, [0, 0, .4, .98]], recess: [0, .3, 2.3], gap: o => [.98 * (1 - o), .98 * o, 0, Math.min(1, o * 2.5)] },
  goods: { last: 19, open: t => ease(0, .58, t), cabin: [[-1.71, .4, -1], [1.71, 3.62, 3.02]], A: { at: [-.6, -3, 2], box: [[-12, -9, 0], [9, -.01, 5.2]] }, B: { at: [0, 1, 2.3], box: [[-1.7, .4, 0], [1.7, 3.6, 3]] }, floor: 1, probe: .8, clear: 'load', shade: ['load', .1, .13, [0, 0, .58, .43], [0, -1.02, .27, .6]], recess: [-.04, .4, 2.7], gap: o => [0, 1.55, 0, o] },
  home: { last: 19, open: () => 0, A: { at: [-1, -1.8, 2.2], box: [[-9, -7, 0], [9, 5, 6.2]] }, recess: [5.05, 5.05, 9], gap: () => [-2.8, 1.6, 0, 1], cabin: [[-.78, -.78, -.02], [.78, .78, 2.3]], ride: 'car', outside: true, floor: 1, probe: .6, matt: .45 },
  tower: { last: 19, open: () => 0, A: { at: [-2.4, -2.4, 2.5], box: null }, B: { at: [-.15, -.1, 1.3], box: [[-.82, -.84, 0], [.82, .84, 2.45]] }, cabin: [[-.835, -.855, -.01], [.835, .855, 2.46]], ride: 'car', enter: .8, follow: true, probe: .5, far: 90 },
  escalator: { last: 19, open: () => 0, A: { at: [0, 2.6, 2.6], box: null }, probe: .5, black: /^sidew/, hazy: .3, steps: true },
  shaft: { last: 35, open: () => 0, A: { at: [.1, -.1, -9.4], box: [[-1.5, -1.5, -100], [1.5, 1.5, 100]] }, floors: 5.2, probe: .5, far: 130, bands: [6.02, .08] },
};
const FOCUS = { escalator: .655, shaft: .6 };

/* ---------- shaders ---------- */
const VERT = `precision highp float;
in vec3 position,normal;in vec2 uv,luv;uniform mat4 modelMatrix,viewMatrix,projectionMatrix;uniform float flip;out vec3 vW,vN;out vec2 vU,vL;
#ifdef STEPS
in vec3 shift;
#endif
#ifdef BANDS
uniform float smear;
#endif
void main(){vec4 w=modelMatrix*vec4(position,1.);
#ifdef BANDS
w.z+=luv.x*smear;
#endif
#ifdef STEPS
w.xyz+=shift;
#endif
gl_Position=projectionMatrix*viewMatrix*w;vW=vec3(w.xy,w.z*flip);vN=mat3(modelMatrix)*normal;vN.z*=flip;vU=uv;vL=luv;}`;
const HEAD = `precision highp float;precision highp sampler3D;precision highp samplerCube;
in vec3 vW,vN;in vec2 vU,vL;out vec4 o;uniform vec3 eye;${COLOUR}`;
const SKY = `uniform vec3 low,high;vec3 sky(vec3 d){return mix(low,high,clamp(d.z/.42,0.,1.));}`;
const LIGHT = `
uniform vec3 corner[${LAMPS * 4}],power[${LAMPS}];uniform vec3 reach[${LAMPS}];uniform int lamps;${AREA}
uniform samplerCube roomA,roomB;uniform vec3 atA,loA,hiA,atB,loB,hiB,in0,in1;uniform float floors,sheen;uniform vec3 recess;uniform vec4 gap;uniform float outside;float sky_=1.;
bool within(vec3 p){return all(greaterThan(p,in0))&&all(lessThan(p,in1));}
// the room as it is seen in a surface at p: the picture taken from the middle of the room, moved to where p really is
vec3 look_(vec3 p,vec3 r,float rough,bool inner){
  vec3 at=inner?atB:atA,lo=inner?loB:loA,hi=inner?hiB:hiA,w=r;float k=rough;if(hi.x-lo.x<900.){vec3 q=(mix(lo,hi,step(vec3(0.),r))-p)/(r+vec3(equal(r,vec3(0.)))*1e-5);float d=max(.02,min(q.x,min(q.y,q.z)));w=p+r*d-at;k=rough*mix(clamp(d/max(.05,length(w)),0.,1.),1.,.4+rough);}
  float l=clamp(k,0.,1.)*${(LEVELS - 1).toFixed(1)};vec3 c=inner?textureLod(roomB,w,l).rgb:textureLod(roomA,w,l).rgb;return inner||r.z>0.?c:c*(1.-sheen*pow(1.+r.z,4.)*smoothstep(0.,-.35,r.z));} // sheen: seen from a low angle, a polished floor shows the dark end of the room
// every floor of the shaft looks the same: one picture serves them all, and fades into itself from floor to floor
vec3 around(vec3 p,vec3 r,float rough,bool inner){if(floors<=0.)return look_(p,r,rough,inner);float a=mod(p.z-atA.z,floors);p.z=atA.z+a;vec3 c=look_(p,r,rough,inner);p.z-=floors;return mix(c,look_(p,r,rough,inner),a/floors);}
mat3 plain_,bent_;vec3 fr_;
vec3 n_;bool risen(vec3 p,int i){return max(max(dot(corner[i*4]-p,n_),dot(corner[i*4+1]-p,n_)),max(dot(corner[i*4+2]-p,n_),dot(corner[i*4+3]-p,n_)))>0.;} // a lamp wholly behind a surface cannot show in it
void prepare(vec3 n,vec3 v,vec3 f0,float rough){n_=n;float nv=clamp(dot(n,v),0.,1.);vec2 k=vec2(rough,sqrt(1.-nv))*63./64.+.5/64.;vec4 t1=textureLod(ltc1,k,0.),t2=textureLod(ltc2,k,0.);vec3 x=v-n*dot(v,n);x=dot(x,x)<1e-6?normalize(cross(n,vec3(.3,.9,.1))):normalize(x);vec3 y=-cross(n,x);
  plain_=transpose(mat3(x,y,n));bent_=mat3(vec3(t1.x,0.,t1.y),vec3(0.,1.,0.),vec3(t1.z,0.,t1.w))*plain_;fr_=f0*t2.x+(1.-f0)*t2.y;}
// how much of a lamp gets to the cabin, the doorway and the room. Through the open doors the cabin's lamp also shines on the floor outside
float where(vec3 p,int i,bool inner){if(inner)return reach[i].y<.9&&n_.z>.9?reach[i].y*.08:reach[i].y;if(p.y>recess.x&&p.y<recess.y)return reach[i].z;float k=reach[i].x;if(k<=0.&&p.z<.05&&gap.w>0.){vec3 l=.5*(corner[i*4]+corner[i*4+2]);float x=abs(mix(p.x,l.x,(recess.x-p.y)/(l.y-p.y))-gap.x);k=gap.w*smoothstep(gap.y+.25,gap.y-.25,x)*mix(1.,sky_,outside);}return k;}
vec3 lampShine(vec3 p,bool inner){vec3 s=vec3(0.);for(int i=0;i<lamps;i++){float k=where(p,i,inner);if(k<=0.||!ahead(p,i)||!risen(p,i))continue;s+=power[i]*k*seen(bent_,p,i,false);}return s;}
vec3 lampSpread(vec3 p,bool inner){vec3 s=vec3(0.);for(int i=0;i<lamps;i++){float k=where(p,i,inner);if(k<=0.||!ahead(p,i))continue;s+=power[i]*k*seen(plain_,p,i,false);}return s;}`;
// polished floors: the mirror picture, drawn out the more a thing stands away from the floor. Every ray is followed to the thing it meets
const MIRROR = `
uniform sampler2D mirror;uniform vec2 screen,origin;uniform float zoom,levels,floored;uniform vec3 ray[3];float near_=0.; // how much of what the floor mirrors here stands right on it: that also keeps lamplight away
vec3 mirrored(vec3 p,vec3 v,float far,float rough){
  vec2 uv=(gl_FragCoord.xy-origin)/screen;float nv=max(.02,v.z),here=length(v.xy)*far,high=eye.z,h=max(max(textureLod(mirror,uv,2.).a,textureLod(mirror,uv-vec2(0.,.03),4.).a),.03),k0=(rough*rough*1.5+.0007)*zoom,hop=min(h,4.)/nv,most=hop*k0/(far+hop),lod=clamp(log2(most*.42*levels),0.,6.),all=0.,close=0.,air=0.;vec3 sum=vec3(0.);
  for(int i=0;i<11;i++){float x=(float(i)-5.)/5.*2.1*most;vec2 q=uv+vec2(0.,x);vec4 m=textureLod(mirror,q,lod);vec3 d=ray[0]+ray[1]*q.x+ray[2]*q.y;float meet=d.z<-1e-3?high*length(d.xy)/-d.z:400.,gone=meet*(1.+m.a/high)-here,g=max(gone,.05),w0=max(g*k0/(far+g),most*.2),w=exp(-x*x*.5/(w0*w0))/w0;sum+=min(m.rgb,vec3(16.))*w*smoothstep(-.05,.2,gone);close+=w*smoothstep(.45,.02,gone);air+=w*smoothstep(4.,8.,m.a);all+=w;}
  near_=close/max(all,1e-6);sky_=air/max(all,1e-6);return sum/max(all,1e-6);}`;
const THING = `${HEAD}${LIGHT}${MIRROR}
uniform vec3 base,way;uniform float rough,span,coat,coatRough,state;uniform vec4 under[2];uniform vec2 dim;uniform vec4 light;uniform sampler2D grain;
#ifdef MAP
uniform sampler2D map;uniform vec4 fit;
#endif
#ifdef BAKED
uniform sampler2D light0,light1;
vec3 stored(sampler2D s,vec2 k){return k.x*(exp(texture(s,vL).rgb*k.y)-1.);}
#endif
void main(){
  vec3 n=normalize(vN),v=eye-vW,c=base,s=vec3(0.);float far=length(v),r=rough;v/=far;float lean=dot(n,v);if(lean<.01)n=normalize(n+v*(.01-lean));bool inner=within(vW+n*.02);
  #ifdef MAP
  c=texture(map,(vU-fit.xy)/fit.zw).rgb;
  #endif
  #ifdef METAL
  vec3 along=way-n*dot(n,way);float run_=dot(along,along); // which way the brushing runs on this face. Faces across it look even
  if(span>0.&&run_>.2){float g=texture(grain,vU*vec2(.5,.45)).r;r+=span*(clamp((mix(.5,g,.55)-.3)/.4,0.,1.)-.5);}
  #else
  if(span>0.)r+=span*(smoothstep(.45,.95,dot(c,vec3(.33))/max(.001,dot(base,vec3(.33))))-.5);
  #endif
  vec3 dn=max(abs(dFdx(n)),abs(dFdy(n)));r=clamp(r+min(.2,.6*max(dn.x,max(dn.y,dn.z))),.05,1.);
  #ifdef METAL
  prepare(n,v,c,r);
  #else
  prepare(n,v,vec3(.04),r);
  #endif
  float shade=1.;if(dim.y>0.&&n.z>.9&&abs(vW.z)<.02)for(int i=0;i<2;i++){vec2 q=abs(vW.xy-under[i].xy)-under[i].zw;shade*=mix(dim.x,1.,smoothstep(-dim.y,dim.y,length(max(q,0.))+min(0.,max(q.x,q.y))));} // the shadow under the load, which moves with it
  vec3 d=reflect(-v,n);bool level=floored>.5&&n.z>.9&&abs(vW.z)<.02;vec3 seen_=level?mirrored(vW,v,far,r):around(vW,d,r,inner);if(inner&&n.z<-.9)seen_*=.5;
  #ifdef METAL
  if(run_>.2&&!level){vec3 t=cross(n,along/sqrt(run_))*r*r*1.6;float q=r*.84;seen_=around(vW,d,q,inner)*.4+.3*(around(vW,reflect(-v,normalize(n+t)),q,inner)+around(vW,reflect(-v,normalize(n-t)),q,inner));prepare(n,v,c,q);}else if(level&&run_>.2){prepare(n,v,c,min(1.,r*1.35));near_*=.4;} // brushed metal blurs more across its lines than along them
  #endif

  #if defined(METAL)||defined(POLISHED)
  seen_+=lampShine(vW,inner)*(1.-.85*near_)*shade;
  #endif
  #ifdef METAL
  seen_*=mix(1.,shade,.7);
  #endif
  if(vW.y>recess.x&&vW.y<recess.y&&!inner)seen_*=mix(.12,1.,smoothstep(-.02,.2,recess.z-vW.z)); // set back behind the frame: little light gets in at the top
  #ifdef SLOPE
  seen_*=smoothstep(5.8,2.8,abs(vW.x)); // the dark side walls stand in the way of the lights
  #endif
  #ifdef SKIRT
  if(abs(vN.x)>.7){float y=vW.y,k=.57735,up=vW.z-(y<0.?0.:y<.95?k*y*y/1.9:k*(y-.475));seen_*=mix(.06,1.,smoothstep(-.02,.075,up));} // the narrow gap beside the steps is dark
  #endif
  s=seen_*fr_;
  #ifndef METAL
    #ifdef BAKED
    s+=c*mix(stored(light0,light.xy),stored(light1,light.zw),state)*(1.-.3*near_)*shade;
    #else
    s+=c*(lampSpread(vW,inner)+textureLod(roomA,n,${(LEVELS - 1).toFixed(1)}).rgb);
    #endif
    #ifdef POLISHED
    if(coat>0.){prepare(n,v,vec3(.04),max(.05,coatRough));vec3 q=level?mirrored(vW,v,far,coatRough):around(vW,d,coatRough,inner);q+=lampShine(vW,inner)*(1.-.85*near_);s=s*(1.-coat*fr_)+q*coat*fr_;}
    #endif
  #endif
  o=raw>.5?vec4(min(s,vec3(30.)),vW.z):vec4(toned(s),1.);}`;
const GLOW = `${HEAD}uniform vec3 base;void main(){o=raw>.5?vec4(min(base,vec3(30.)),vW.z):vec4(toned(base),1.);}`;
// architectural glass: clear straight through, mirror-like at the edges. First it dims what is behind it, then its reflections are laid over, where they are the stronger of the two
const EDGE = `float edge(vec3 n,vec3 v){return min(1.,(1.-pow(clamp(abs(dot(n,v)),0.,1.),.64))*.5+.07);}`;
const VEIL = `${HEAD}${EDGE}uniform vec3 base,fade;void main(){vec3 c=base*(1.-edge(normalize(vN),normalize(eye-vW)));o=vec4(raw>.5?c:pow(c,fade),1.);}`; // fade: how strongly each colour of the finished picture follows the light that is lost. Warm light turns deeper as it dims
const GLASS = `${HEAD}${LIGHT}${EDGE}uniform float least;
#ifdef CITY
uniform sampler2D beside;
#endif
void main(){vec3 n=normalize(vN),v=normalize(eye-vW);if(dot(n,v)<0.)n=-n;bool inner=within(vW+n*.04);float f=edge(n,v);prepare(n,v,vec3(1.),.06);
  vec3 d=reflect(-v,n),c=around(vW,d,least,inner);
  #ifdef CITY
  float w=dot(d,vec3(-.3746,.9272,0.));vec2 q=vec2(dot(d,vec3(.9272,.3746,0.)),d.z)/(max(w,.01)*.52);float in_=step(.1,w)*smoothstep(1.,.9,max(abs(q.x),abs(q.y)));if(in_>0.)c=mix(c,textureLod(beside,q*.5+.5,0.).rgb,in_);
  #endif
  c=(c+lampShine(vW,inner))*f;o=vec4(raw>.5?min(c,vec3(30.)):toned(c),0.);}`;
const BACK = `${HEAD}${SKY}
#ifdef CITY
uniform sampler2D city;uniform vec2 screen,origin;
#endif
void main(){vec3 c=sky(normalize(vW-eye));
#ifdef CITY
if(raw<.5)c=textureLod(city,(gl_FragCoord.xy-origin)/screen,0.).rgb;
#endif
o=raw>.5?vec4(c,9.):vec4(toned(c),1.);}`;
// towers of the city at night: every window is dark or lit for itself. Far away, windows melt into each other instead of flickering
const CITY = `${HEAD}${SKY}
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float band(float x,float a,float b){float w=max(fwidth(x),1e-4),f=fract(x);return clamp((f-a)/w+.5,0.,1.)*clamp((b-f)/w+.5,0.,1.);}
void main(){vec3 n=normalize(vN);vec2 c=vec2((vW.x+vW.y*1.07)/1.5,vW.z/3.3),k=floor(c);vec3 s=vec3(.003,.005,.007)*(.3+.7*max(0.,n.z));
  if(abs(n.z)<.5){float w=h(k+17.),on=step(.78,w)*band(c.x,.14,.86)*band(c.y,.2,.82);vec3 t=w<.88?mix(vec3(1.,.456,.141),vec3(1.,.694,.392),(w-.78)/.1):w<.967?mix(vec3(1.,.694,.392),vec3(.521,.745,1.),(w-.88)/.087):mix(vec3(.521,.745,1.),vec3(1.,.539,.205),(w-.967)/.033);vec2 q=fwidth(c);s+=mix(t*on*w*3.,vec3(.12,.08,.055),smoothstep(.3,.8,max(q.x,q.y)));}
  o=vec4(s,9.);}`;
// a lens that is focused on the lift: every light in the distance becomes a small disc
const DISC = `precision highp float;in vec2 uv;out vec4 o;uniform sampler2D a;uniform vec2 wide;void main(){vec2 n=wide*vec2(textureSize(a,0));float lod=max(0.,.5*log2(3.14159*n.x*n.y/72.)+.6);vec3 c=vec3(0.);for(int i=0;i<72;i++){float t=float(i)*2.3999632,r=sqrt((float(i)+.5)/72.);c+=textureLod(a,uv+vec2(cos(t),sin(t))*r*wide,lod).rgb;}o=vec4(c/72.,1.);}`;
// softer and softer versions of what stands around, for rougher and rougher surfaces
const SOFTEN = `precision highp float;precision highp samplerCube;in vec2 uv;out vec4 o;uniform samplerCube a;uniform vec3 f,r,u;uniform float rough;
void main(){vec2 q=uv*2.-1.;vec3 n=normalize(f+r*q.x+u*q.y),t=normalize(abs(n.z)<.9?cross(vec3(0.,0.,1.),n):cross(vec3(1.,0.,0.),n)),b=cross(n,t),s=vec3(0.);if(rough<.01){o=vec4(textureLod(a,n,0.).rgb,1.);return;}
  float k=rough*rough,w=0.;for(int i=0;i<96;i++){float x=(float(i)+.5)/96.,p=float(i)*2.3999632,c=sqrt((1.-x)/(1.+(k*k-1.)*x)),d=sqrt(1.-c*c);vec3 h=t*cos(p)*d+b*sin(p)*d+n*c,l=2.*dot(n,h)*h-n;float nl=dot(n,l);if(nl>0.){float e=(c*c*(k*k-1.)+1.),pdf=k*k/(3.14159*e*e)*.25,lod=max(0.,.5*log2(6.*128.*128./(4.*3.14159*96.*max(pdf,1e-4)))+.5);s+=textureLod(a,l,lod).rgb*nl;w+=nl;}}o=vec4(s/w,1.);}`;

const FACES = [[[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[-1, 0, 0], [0, 0, 1], [0, -1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, -1]], [[0, 0, 1], [1, 0, 0], [0, -1, 0]], [[0, 0, -1], [-1, 0, 0], [0, -1, 0]]];
const climb = y => { const r = .95, k = Math.tan(Math.PI / 6); return y < 0 ? 0 : y < r ? k * y * y / (2 * r) : k * (y - r / 2); }; // the escalator: flat at the foot, then up at 30 degrees

export async function createRoom(stage, name, base, small = false) {
  const { gl, common } = stage, R = ROOMS[name], file = p => new URL(p, base), buffer = await unzip(file(`${name}.bin`));
  const size = new DataView(buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))), from = 4 + size;
  const [maps, lights] = await Promise.all([Promise.all(Object.keys(head.swatches).map(async k => [k, await picture(file(`${name}_${k}.webp`), { wrap: T.MirroredRepeatWrapping })])).then(Object.fromEntries), Promise.all(head.light.map((_, i) => picture(file(`${name}_light${i}.webp`), { colour: false, wrap: T.ClampToEdgeWrapping })))]);

  /* ---------- numbers every shader of this room shares ---------- */
  const V3 = (n, f = () => new T.Vector3()) => Array.from({ length: n }, f), u = { ...common }, uniform = (k, value) => (u[k] = { value }), S = head.sky, lift = ([a, b]) => [new T.Vector3(...a), new T.Vector3(...b)];
  for (const [k, v] of Object.entries({ raw: 0, flip: 1, eye: new T.Vector3(), corner: V3(LAMPS * 4), power: V3(LAMPS), reach: V3(LAMPS), lamps: 0, roomA: null, roomB: null, floors: R.floors || 0, sheen: R.sheen || 0, recess: new T.Vector3(...(R.recess || [9, 9, 9])), gap: new T.Vector4(), outside: R.outside ? 1 : 0, mirror: null, screen: new T.Vector2(1, 1), origin: new T.Vector2(), zoom: 1, levels: 1, floored: 0, ray: V3(3), state: 0, beside: null, smear: 0, dim: new T.Vector2(...(R.shade ? [R.shade[1], R.shade[2]] : [1, 0])), under: V3(2, () => new T.Vector4(0, 0, -9, -9)), light: new T.Vector4(), low: new T.Vector3(...S.low).multiplyScalar(S.strength), high: new T.Vector3(...S.high).multiplyScalar(S.strength), city: null })) uniform(k, v);
  head.light.forEach(([a, b], i) => { u.light.value.setComponent(i * 2, a); u.light.value.setComponent(i * 2 + 1, Math.log(b / a + 1)); }); if (lights[0]) uniform('light0', lights[0]); uniform('light1', lights[1] || lights[0]);
  const huge = [[-1e3, -1e3, -1e3], [1e3, 1e3, 1e3]], none = [[9e3, 9e3, 9e3], [9e3, 9e3, 9e3]]; for (const [k, v] of [['A', R.A], ['B', R.B || R.A]]) { uniform('at' + k, new T.Vector3(...v.at)); const [a, b] = lift(v.box || huge); uniform('lo' + k, a); uniform('hi' + k, b); } { const [a, b] = lift(R.cabin || none); uniform('in0', a); uniform('in1', b); }

  /* ---------- materials ---------- */
  const raw = (fragmentShader, own = {}, defines = {}, more = {}) => new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: VERT, fragmentShader, uniforms: { ...u, ...Object.fromEntries(Object.entries(own).map(([k, value]) => [k, { value }])) }, defines, ...more }), made = new Map(), clear = { side: T.DoubleSide, transparent: true, depthWrite: false, blending: T.CustomBlending };
  const material = (k, steps) => {
    const id = k + (steps ? '+' : ''); if (made.has(id)) return made.get(id); const m = head.materials[k], d = steps ? { STEPS: 1 } : {}; let o;
    if (m.kind === 'glow') o = raw(GLOW, { base: new T.Vector3(...m.light) }, R.bands && k === 'lamp' ? { BANDS: 1 } : d, { transparent: true, blending: T.NoBlending });
    else if (R.black?.test(k)) o = raw(GLOW, { base: new T.Vector3(.0006, .0006, .0008) }); // too dark to see anything in
    else if (m.kind === 'city') o = raw(CITY);
    else if (m.kind === 'glass') o = [raw(VEIL, { base: new T.Vector3(...m.tint), fade: new T.Vector3(...(name === 'tower' ? [.35, .42, .56] : [.42, .42, .42])) }, {}, { ...clear, blendSrc: T.ZeroFactor, blendDst: T.SrcColorFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor }), raw(GLASS, { least: name === 'tower' ? .3 : R.hazy || .06 }, name === 'tower' ? { CITY: 1 } : {}, { ...clear, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendEquation: T.MaxEquation })];
    else { const own = { base: new T.Vector3(...m.base), rough: m.rough, span: m.span, coat: m.coat, coatRough: m.coatRough, way: new T.Vector3(...(!m.brushed ? [0, 0, 0] : /^(steelh|ribs)/.test(k) ? [1, 0, 0] : /^sidew/.test(k) ? [0, 1, 0] : [0, 0, 1])) }; if (R.steps && k === 'steelh') d.SKIRT = 1; if (/^clad/.test(k)) d.SLOPE = 1; if (k === 'ribs') own.span *= .3; if (m.kind === 'metal') d.METAL = 1; else { if (!steps && lights.length) d.BAKED = 1; if (m.coat || m.rough < (R.matt || .62)) d.POLISHED = 1; }
      if (m.swatch) { d.MAP = 1; own.map = maps[m.swatch]; const f = head.swatches[m.swatch]; own.fit = new T.Vector4(...f); own.base.setScalar(head.bright?.[m.swatch] ?? .8); } o = raw(THING, own, d); }
    made.set(id, o); return o;
  };

  /* ---------- shapes ---------- */
  const scene = new T.Scene(), root = new T.Group(), far = R.far || 70; scene.add(root); scene.matrixAutoUpdate = false; const movers = head.movers.map(() => { const g = new T.Group(); g.matrixAutoUpdate = false; root.add(g); return g; }), signs = {}, city = new T.Scene(); let runs = null;
  for (const s of head.sets) {
    const v = new Float32Array(buffer, from + s.at, s.corners * 10), steps = s.part === 'step', g = steps ? new T.InstancedBufferGeometry() : new T.BufferGeometry(), cut = (at, n) => { const a = new Float32Array(s.corners * n); for (let i = 0; i < s.corners; i++) for (let k = 0; k < n; k++) a[i * n + k] = v[i * 10 + at + k]; return new T.BufferAttribute(a, n); };
    g.setAttribute('position', cut(0, 3)); g.setAttribute('normal', cut(3, 3)); g.setAttribute('uv', cut(6, 2)); g.setAttribute('luv', cut(8, 2)); g.setIndex(new T.BufferAttribute(new Uint32Array(buffer, from + s.at + s.corners * 40, s.index), 1));
    if (steps) { runs ||= new T.InstancedBufferAttribute(new Float32Array(88 * 3), 3); runs.setUsage?.(35048); g.setAttribute('shift', runs); g.instanceCount = 88; }
    if (R.bands && s.material === 'lamp') { const l = g.attributes.luv, z = g.attributes.position; for (let i = 0; i < s.corners; i++) l.setX(i, (((z.getZ(i) - R.bands[0] + .01) % 5.2) + 5.2) % 5.2 > .02 ? 1 : -1); } // the light bands of the shaft: which edge is the upper one
    const kinds = [material(s.material, steps)].flat(); const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9]; for (let i = 0; i < s.corners; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[i * 10 + k]); hi[k] = Math.max(hi[k], v[i * 10 + k]); }
    // small things first: they hide parts of the big walls behind them, which then need no work. Glass last
    kinds.forEach((m, i) => { const o = new T.Mesh(g, m); o.frustumCulled = false; o.renderOrder = head.materials[s.material].kind === 'glow' ? 51 : m.transparent ? 50 + i * 2 : Math.min(40, Math.hypot(...hi.map((x, k) => x - lo[k])));
      if (head.materials[s.material].kind === 'city') city.add(o); else (typeof s.part === 'number' && s.part >= 0 ? movers[s.part] : root).add(o); if (s.part === 'R' || s.part === 'G') signs[s.part] = o; });
  }
  const night = city.children.length > 0, dome = new T.Mesh(new T.BoxGeometry(far, far, far), raw(BACK, {}, night ? { CITY: 1 } : {}, { side: T.DoubleSide, depthWrite: false })); dome.frustumCulled = false; dome.renderOrder = 45; root.add(dome);
  if (night) { const o = new T.Mesh(new T.BoxGeometry(1800, 1800, 1800), raw(BACK, {}, {}, { side: T.DoubleSide, depthWrite: false })); o.frustumCulled = false; o.renderOrder = 45; city.add(o); }

  /* ---------- lamps: only those that show in metal and polish ---------- */
  const inside = p => R.cabin && p.every((v, k) => v > R.cabin[0][k] && v < R.cabin[1][k]), lamps = head.lights.filter(l => l.kind === 'AREA' && !(name === 'tower' && l.part < 0 && l.at[0] > 3)).sort((a, b) => b.light[1] * b.size[0] * b.size[1] - a.light[1] * a.size[0] * a.size[1]).slice(0, LAMPS); u.lamps.value = lamps.length;
  const spot = new T.Vector3(); function light(open) { lamps.forEach((l, i) => { const M = l.part >= 0 ? movers[l.part].matrix : null; [[1, -1], [-1, -1], [-1, 1], [1, 1]].forEach(([a, b], j) => { const c = u.corner.value[i * 4 + j].set(...l.at.map((v, k) => v + l.x[k] * l.size[0] / 2 * a + l.y[k] * l.size[1] / 2 * b)); if (M) c.applyMatrix4(M); }); u.power.value[i].set(...l.light); u.reach.value[i].set(...(inside(l.at) ? [0, 1, open] : R.ride ? (R.gap && l.at[1] > R.recess[0] ? [0, 0, 0] : [1, R.enter ?? 1, 1]) : R.cabin ? [1, l.at[1] < -2 ? open : 0, 1] : [1, 1, 1])); }); }

  /* ---------- movements: 161 moments, joined by smooth curves ---------- */
  const wide = 12 * (1 + movers.length), path = new Float32Array(buffer, from + head.path, wide * head.samples), now = new Float32Array(wide), cam = stage.camera(), bent = stage.camera(), eye = new T.Vector3(), row = (o, m) => m.set(now[o], now[o + 1], now[o + 2], now[o + 3], now[o + 4], now[o + 5], now[o + 6], now[o + 7], now[o + 8], now[o + 9], now[o + 10], now[o + 11], 0, 0, 0, 1);
  const between = (get, x, n) => { const i = Math.min(n - 2, Math.floor(x)), k = x - i, a = get(Math.max(0, i - 1)), b = get(i), c = get(i + 1), d = get(Math.min(n - 1, i + 2)); return b + .5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - d + k * (3 * (b - c) + d - a))); };
  let lens = head.lens, clock = 0, high = null, rush = 0; const X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3(), aim = new T.Vector3();
  function pose(t, look = { x: 0, y: 0 }, time = 0) {
    const x = clamp(t) * (head.samples - 1); for (let k = 0; k < wide; k++) now[k] = between(i => path[i * wide + k], x, head.samples); lens = head.lensPath ? [0, 1].map(k => between(i => head.lensPath[i][k], x, head.samples)) : head.lens;
    // the pointer moves the camera a little round the thing it looks at, so near and far slide past each other
    row(0, cam.matrix).extractBasis(X, Y, Z); eye.setFromMatrixPosition(cam.matrix); const d = name === 'shaft' ? 6 : name === 'escalator' ? 5 : Math.max(1.2, Math.hypot(eye.x, eye.y)), sway = d * .012; aim.copy(eye).addScaledVector(Z, -d); eye.addScaledVector(X, look.x * sway).addScaledVector(Y, -look.y * sway * .7); Z.subVectors(eye, aim).normalize(); X.crossVectors(Y, Z).normalize(); Y.crossVectors(Z, X); cam.matrix.makeBasis(X, Y, Z).setPosition(eye);
    movers.forEach((g, i) => row(12 * (i + 1), g.matrix)); u.state.value = lights.length > 1 ? R.open(t) : 0; light(R.open(t)); if (R.gap) u.gap.value.set(...R.gap(R.open(t)));
    if (R.bands) { const dt = Math.min(.1, time - clock); if (dt > 0) { const v = high === null ? 0 : Math.abs(eye.z - high) / dt; rush += (Math.min(.26, v * .012) - rush) * Math.min(1, dt * 10); high = eye.z; } else if (dt < 0 || !time) { rush = 0; high = null; } clock = time; u.smear.value = R.bands[1] + rush; } // they draw out as you fall past them
    if (R.shade) { const e = movers[head.movers.indexOf(R.shade[0])].matrix.elements; R.shade.slice(3).forEach(([x, y, a, b], i) => u.under.value[i].set(x + e[12], y + e[13], a, b)); }
    if (R.follow) u.atA.value.z = eye.z;
    if (R.ride) { const z = movers[head.movers.indexOf(R.ride)].matrix.elements[14], put = (k, v) => { u[k].value.z = v + z; }; put('in0', R.cabin[0][2]); put('in1', R.cabin[1][2]); if (R.B) { put('atB', R.B.at[2]); put('loB', R.B.box[0][2]); put('hiB', R.B.box[1][2]); } }
    if (runs) { const a = runs.array, p = ((t * 4 + time * .9) % 1 + 1) % 1; for (let i = 0; i < 46; i++) { const y = -1.2 + (i + p) * .4; a.set(y < -.4 ? [0, 0, -99] : [0, y, climb(y + .2)], i * 3); } for (let i = 0; i < 42; i++) { const y = (i + 1 - p) * .4 - .4; a.set([-2.05, y, climb(y + .2)], (46 + i) * 3); } runs.needsUpdate = true; }
  }
  const place = (c, m) => { c.matrix.copy(m); c.matrixWorld.copy(m); c.matrixWorldInverse.copy(m).invert(); };

  /* ---------- what stands around, for reflections ---------- */
  const disc = night ? stage.pass(DISC, { a: null, wide: new T.Vector2() }) : null;
  const pause = () => new Promise(r => setTimeout(r)); // lets the page draw between two steps, so loading never holds up the scroll
  async function surroundings() {
    const cube = (n, more) => new T.WebGLCubeRenderTarget(n, { type: T.HalfFloatType, depthBuffer: true, generateMipmaps: false, minFilter: T.LinearMipmapLinearFilter, ...more }), sharp = cube(128, { generateMipmaps: true }), soften = stage.pass(SOFTEN, { a: null, f: new T.Vector3(), r: new T.Vector3(), u: new T.Vector3(), rough: 0 }), eye4 = stage.camera(), P = eye4.projectionMatrix.elements, N = .05;
    const show = Object.values(signs).map(o => [o, o.visible]); u.raw.value = 1; u.flip.value = 1; u.floored.value = 0; root.scale.z = 1; root.updateMatrixWorld(true); const spots = R.B ? ['A', 'B'] : ['A'], blank = cube(1); u.roomA.value = u.roomB.value = blank.texture; for (let i = 0; i < 6; i++) { gl.setRenderTarget(blank, i); gl.setClearColor(0, 0); gl.clear(true, true, false); }
    const out = Object.fromEntries(spots.map(k => { const pair = [0, 1].map(() => { const c = cube(128, { depthBuffer: false }); c.texture.mipmaps = Array.from({ length: LEVELS }, () => ({})); return c; }); return [k, pair]; }));
    for (let round = 0; round < 2; round++) { for (const k of spots) { pose(R.B && k === 'A' ? 0 : R.probe); if (R.clear) movers.forEach((g, i) => { g.visible = k !== 'B' || head.movers[i] !== R.clear; }); root.updateMatrixWorld(true); const at = u['at' + k].value; eye.copy(at); u.eye.value.copy(at);
      FACES.forEach(([f, r, up], i) => { const m = new T.Matrix4().makeBasis(new T.Vector3(...r), new T.Vector3(...up), new T.Vector3(...f).negate()).setPosition(at); place(eye4, m); const set = F => { P.fill(0); P[0] = P[5] = 1; P[10] = -(F + N) / (F - N); P[11] = -1; P[14] = -2 * F * N / (F - N); eye4.projectionMatrixInverse.copy(eye4.projectionMatrix).invert(); }; gl.setRenderTarget(sharp, i); gl.setClearColor(0, 1); gl.clear(true, true, false); if (night) { set(2000); dome.visible = false; gl.render(city, eye4); gl.clear(false, true, false); } set(far * 2); gl.render(scene, eye4); dome.visible = true; }); await pause();
      for (let l = 0; l < LEVELS; l++) { FACES.forEach(([f, r, up], i) => { const t = out[k][round], n = 128 >> l; t.viewport.set(0, 0, n, n); stage.run(soften, { a: sharp.texture, f, r, u: up, rough: l / (LEVELS - 1) }, t, i, l); }); await pause(); } }
      for (const k of spots) u['room' + k].value = out[k][round].texture; if (!R.B) u.roomB.value = u.roomA.value; }
    if (night) { // the lights of the city as the glass on the left side shows them, through the same lens
      const [a, b] = [1, 2].map(() => stage.target(1024, 1024, { type: T.HalfFloatType, depthBuffer: true, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter })), k = 1 / .52; place(eye4, new T.Matrix4().makeBasis(new T.Vector3(.9272, .3746, 0), new T.Vector3(0, 0, 1), new T.Vector3(.3746, -.9272, 0)).setPosition(-2, -2, 3)); P.fill(0); P[0] = P[5] = k; P[10] = -1.004; P[11] = -1; P[14] = -4.008; eye4.projectionMatrixInverse.copy(eye4.projectionMatrix).invert(); eye.set(-2, -2, 3); u.eye.value.copy(eye); u.raw.value = 1; gl.setRenderTarget(a); gl.clear(true, true, false); gl.render(city, eye4); stage.run(disc, { a: a.texture, wide: [.0074 * k / 2, .0074 * k / 2] }, b); u.beside.value = b.texture; a.dispose(); }
    for (const k of spots) out[k][0].dispose(); sharp.dispose(); blank.dispose(); soften.dispose(); u.raw.value = 0; movers.forEach(g => { g.visible = true; }); show.forEach(([o, v]) => { o.visible = v; });
  }

  /* ---------- drawing ---------- */
  const middle = () => .5 - lens[1]; let blurred = null, crisp = null; const focus = FOCUS[name] || .66;
  // everything that is needed before the picture itself: movements, the city through the lens, the mirror picture of the floor
  function prepare(v) {
    const { t, look, time, sign } = v; pose(t, look, time); if (signs.R) { signs.R.visible = sign !== 'G'; signs.G.visible = sign === 'G'; } const r = stage.rect(focus);
    if (night) { const w = Math.round(stage.SW / 2), h = Math.round(stage.SH / 2); if (!crisp || crisp.width !== w || crisp.height !== h) { crisp?.dispose(); blurred?.dispose(); crisp = stage.target(w, h, { depthBuffer: true, samples: 4, type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }); /* fine enough that the lights do not flicker as they move */ blurred = stage.target(w * .7, h * .7, { type: T.HalfFloatType }); } stage.lens(bent, r, lens[0], middle(), 2, 2500); place(bent, cam.matrix); u.eye.value.copy(eye); u.raw.value = 1; u.flip.value = 1; gl.setRenderTarget(crisp); gl.setClearColor(0, 1); gl.clear(true, true, false); gl.render(city, bent); const c = r[2] / 1600 * 12.4; stage.run(disc, { a: crisp.texture, wide: [c / stage.W, c / stage.H] }, blurred); u.city.value = blurred.texture; }
    const zoom = stage.lens(cam, r, lens[0], middle(), .06, far * 2); place(cam, cam.matrix); if (!R.floor) return;
    const m = stage.mirrors[v.slot]; stage.rays(cam, u.ray.value); u.zoom.value = zoom; u.raw.value = 1; u.flip.value = -1; u.floored.value = 0; u.eye.value.set(eye.x, eye.y, -eye.z); root.scale.z = -1; root.updateMatrixWorld(true); gl.setRenderTarget(m); gl.setClearColor(0, 0); gl.clear(true, true, false); gl.render(scene, cam); u.mirror.value = m.texture; u.levels.value = m.height;
  }
  function paint(v) { u.raw.value = 0; u.flip.value = 1; u.floored.value = R.floor ? 1 : 0; u.eye.value.copy(eye); u.screen.value.set(stage.SW, stage.SH); u.origin.value.set(0, v.shift); root.scale.z = 1; root.updateMatrixWorld(true); gl.render(scene, cam); }
  await gl.compileAsync(scene, cam); if (night) await gl.compileAsync(city, cam); await stage.ready; for (const t of [...Object.values(maps), ...lights]) { gl.initTexture(t); await pause(); } await surroundings();
  return { name, prepare, paint, u, head, last: R.last, dispose() { scene.traverse(o => o.geometry?.dispose()); [...made.values()].flat().forEach(m => m.dispose()); Object.values(maps).concat(lights).forEach(t => t.dispose()); } };
}
