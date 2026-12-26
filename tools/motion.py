# Run by film.py with --motion DIR: writes where everything moves between each two frames, exactly, from the 3D scene.
# Each map belongs to the moment halfway between two frames: how far every spot is from its place in the frame before (x y) and after (x y),
# and whether that frame can see it at all.
# Nothing is rendered. Rays find what each spot of the picture shows, then the scene says where that spot is one frame later and earlier.
import numpy as np, time as _t
GW, GH = 240, 135; DIR = opt('--motion', '.render/motion'); os.makedirs(DIR, exist_ok=True); t0 = _t.time(); LIMITED = int(opt('--limit', 0))
def clear(o): return any(s.material and ('glass' in s.material.name.lower() or s.material.name.lower().startswith('bag')) for s in o.material_slots)
mesh = [o for o in sc.objects if o.type == 'MESH']; see_through = {o for o in mesh if clear(o)}; num = {o.name: i for i, o in enumerate(mesh)}
for o in sc.objects:
    if o.type != 'MESH': o.hide_viewport = o.type not in ('EMPTY', 'CAMERA')
if SHOT == 'shaft': see_through |= {o for o in mesh if max(o.dimensions) > 15 and sorted(o.dimensions)[1] < .2}   # ropes and rails run along the walls: let them slide with what is behind
def lines(o):                                                   # thin rods fall between the rays: remember points along them
    b = np.array([c[:] for c in o.bound_box]); size = b.max(0)-b.min(0); k = int(size.argmax()); s = np.repeat(((b.max(0)+b.min(0))/2)[None], 90, 0); s[:, k] = np.linspace(b[:, k].min(), b[:, k].max(), 90); return s
thin = {o.name: lines(o) for o in mesh if sorted(o.dimensions)[1] < .03 and max(o.dimensions) > .3 and o not in see_through}
frames = []; uu, vv = np.meshgrid((np.arange(GW)+.5)/GW, (np.arange(GH)+.5)/GH); N_ = min(n, LIMITED) if LIMITED else n; ALL = [i/2 for i in range(2*N_-1)]
for f in ALL:
    pose(f/(n-1)); changed = False
    for o in mesh:
        h = o.hide_render or o in see_through
        if o.hide_viewport != h: o.hide_viewport = h
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); Mw = cam.matrix_world.copy(); tr, br, bl, tl = [np.array(c) for c in cam.data.view_frame(scene=sc)]
    d = (tl+(tr-tl)*uu.reshape(-1, 1)+(bl-tl)*vv.reshape(-1, 1)) @ np.array(Mw.to_3x3()).T; d /= np.linalg.norm(d, axis=1, keepdims=True); o0 = Mw.translation
    at = np.empty((GW*GH, 3)); who = np.full(GW*GH, -1); cast = sc.ray_cast
    for i, v in enumerate(d.tolist()):
        ok, p, _, _, ob, _ = cast(dg, o0, v)
        if ok: at[i] = p; who[i] = num.get(ob.name, -1)
    sky = who < 0; at[sky] = np.array(o0)+d[sky]*5000
    M = np.array([o.matrix_world for o in mesh]); V = np.array(cam.calc_matrix_camera(dg, x=1600, y=900)) @ np.linalg.inv(np.array(Mw)); frames.append((at, who, M, V, {k: s for k, s in thin.items() if not mesh[num[k]].hide_viewport}))
    if f == 0: print('first', round(_t.time()-t0, 1), 's,', len(mesh), 'objects,', len(thin), 'thin', flush=True)
def project(V, P):
    c = np.c_[P, np.ones(len(P))] @ V.T; w = np.maximum(c[:, 3], .04); return np.c_[c[:, 0]/w*.5+.5, .5-c[:, 1]/w*.5], c[:, 3]
def depths(a): at, who, M, V, th = a; return (np.c_[at, np.ones(len(at))] @ V.T)[:, 3].reshape(GH, GW)
def move(a, b, zb):                                             # from the halfway moment a to the frame b
    at, who, M, V, th = a; P = at.copy(); k = who >= 0; go = b[2] @ np.linalg.inv(M); P[k] = np.einsum('nij,nj->ni', go[who[k], :3, :3], at[k])+go[who[k], :3, 3]
    q, w = project(b[3], P); out = (q-np.c_[uu.reshape(-1), vv.reshape(-1)]).reshape(GH, GW, 2)
    x, y = (q[:, 0]*GW-.5).round().astype(int), (q[:, 1]*GH-.5).round().astype(int); inside = (w > .05) & (q[:, 0] > 0) & (q[:, 0] < 1) & (q[:, 1] > 0) & (q[:, 1] < 1); far = np.full(len(q), -1.)
    for dy in (-1, 0, 1):                                       # seen if any neighbouring ray of that frame reached as deep
        for dx in (-1, 0, 1): far = np.maximum(far, zb[np.clip(y+dy, 0, GH-1), np.clip(x+dx, 0, GW-1)])
    seen = (inside & (w < far*1.03+.03)).astype(np.float32).reshape(GH, GW)
    for name, s in th.items():
        m = num[name]; p0, c = project(V, s @ M[m, :3, :3].T+M[m, :3, 3]); p1, _ = project(b[3], s @ b[2][m, :3, :3].T+b[2][m, :3, 3]); x, y = (p0[:, 0]*GW).astype(int), (p0[:, 1]*GH).astype(int); za = move.z
        for i in np.flatnonzero((x >= 0) & (y >= 0) & (x < GW) & (y < GH) & (c > .05)):
            if za[y[i], x[i]] > c[i]-.02: out[max(0, y[i]-1):y[i]+2, max(0, x[i]-1):x[i]+2] = p1[i]-p0[i]; seen[max(0, y[i]-1):y[i]+2, max(0, x[i]-1):x[i]+2] = 1
    return np.clip(out, -1.2, 1.2), seen
Z = [depths(a) for a in frames]; all_ = []
for i in range(1, len(frames), 2): move.z = Z[i]; (a, sa), (b, sb) = move(frames[i], frames[i-1], Z[i-1]), move(frames[i], frames[i+1], Z[i+1]); all_.append(np.concatenate([a, b, sa[..., None], sb[..., None]], -1))
all_ = np.array(all_, np.float32); np.save(f'{DIR}/{SHOT}.npy', all_)
print('MOTION', SHOT, all_.shape, 'largest %.3f' % np.abs(all_[..., :4]).max(), 'seen by both %.2f' % (all_[..., 4]*all_[..., 5]).mean(), round(_t.time()-t0, 1), 's', flush=True)
