# Run by film.py with --shapes tools/shapes.py: writes the 3D shapes of a scene for the page, v2/film/shapes/<shot>.bin. Nothing is rendered.
# The page lays the finished frames over these shapes, so every edge stays exact at any moment between two frames.
#
# File, gzipped: uint32 length of the JSON, the JSON padded to 4 bytes, then the parts it lists:
#   place   float32 x y z of every corner, in the scene, as at the group's own reference moment
#   group   uint16 for every corner: which moving part it belongs to
#   index   uint32, three corners for each triangle
#   path    float32, groups x moments x 16: rows of a 3 x 4 matrix, then (1 shown or 0 hidden, 0, 0, 0). STEPS moments for every frame
#   view    float32, moments x 12: rows x, y and w (distance) of the camera
import numpy as np, struct, gzip
STEPS = 4; DIR = opt('--to', 'v2/film/shapes'); os.makedirs(DIR, exist_ok=True); FAR = 60; SKY = 250; RIM = .07; tubes = 0
def clear(o): return any(s.material and ('glass' in s.material.name.lower() or s.material.name.lower().startswith('bag')) for s in o.material_slots)
mesh = [o for o in sc.objects if o.type == 'MESH' and not clear(o)]; S = STEPS*(n-1)+1; mats = np.empty((len(mesh), S, 4, 4)); shown = np.empty((len(mesh), S), bool); views = np.empty((S, 3, 4)); eyes = np.empty((S, 3))
for s in range(S):
    pose(s/(S-1)); bpy.context.view_layer.update(); mats[:, s] = [o.matrix_world for o in mesh]; shown[:, s] = [not o.hide_render for o in mesh]
    V = np.array(cam.calc_matrix_camera(bpy.context.evaluated_depsgraph_get(), x=1600, y=900)) @ np.linalg.inv(np.array(cam.matrix_world)); views[s] = V[[0, 1, 3]]; eyes[s] = cam.matrix_world.translation
eye = np.array(cam.matrix_world.translation)
if SHOT == 'escalator':                                       # the steps start over every quarter of the shot: follow each real step instead
    own = {}; [own.setdefault((o if o.name.startswith('s') and not o.name.startswith('s2') else o.parent).name, []).append(i) for i, o in enumerate(mesh) if (o.name.split('.')[0] == 's') or (o.parent and o.parent.name.split('.')[0] == 's')]
    rows = [own[k] for k in sorted(own, key=lambda k: int(k.split('.')[1]) if '.' in k else 0)]; turn = [int(4*s/(S-1)+1e-6) for s in range(S)]; keep = [i for i in range(len(mesh)) if not any(i in r for r in rows)]; m2, s2, o2 = [mats[keep]], [shown[keep]], [mesh[i] for i in keep]
    for k in range(-4, len(rows)):
        for j in range(len(rows[0])):
            at = [min(len(rows)-1, max(0, k+q)) for q in turn]; m2.append(np.array([mats[rows[a][j], s] for s, a in enumerate(at)])[None]); s2.append(np.array([0 <= k+q < len(rows) and shown[rows[a][0], s] for s, (q, a) in enumerate(zip(turn, at))])[None]); o2.append(mesh[rows[0][j]])
            hid = [s for s, q in enumerate(turn) if not 0 <= k+q < len(rows)]; good = [s for s in range(S) if s not in hid]
            for s in hid: m2[-1][0, s] = m2[-1][0, min(good, key=lambda g: abs(g-s))] if good else m2[-1][0, s]
    mats, shown, mesh = np.concatenate(m2), np.concatenate(s2), o2
if SHOT == 'shaft':                                           # ropes and rails look the same all along: let them travel with the camera, so their shine holds still
    for i, o in enumerate(mesh):
        if max(o.dimensions) > 15 and sorted(o.dimensions)[1] < .2: mats[i][:, 2, 3] += eyes[:, 2]-eyes[0, 2]
groups = {}; place, group, index, paths = [], [], [], []; base = 0; far = 0
for i, o in enumerate(mesh):
    if not shown[i].any(): continue
    ref = int(np.argmax(np.where(shown[i], np.abs(np.linalg.det(mats[i][:, :3, :3])), -1))); M = mats[i][ref]; me = o.data; me.calc_loop_triangles(); v = np.empty(len(me.vertices)*3, np.float32); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3) @ M[:3, :3].T+M[:3, 3]
    t = np.empty(len(me.loop_triangles)*3, np.int32); me.loop_triangles.foreach_get('vertices', t)
    if me.name.startswith('step'):                              # the ribs are in the picture already: a flat tread and riser carry them
        v = np.array([(x, y, z) for y, z in ((0, -.34), (0, 0), (.4, 0)) for x in (-.5, .5)]) @ M[:3, :3].T+M[:3, 3]; t = np.array([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4])
    if len(v) == 0 or len(t) == 0: continue
    if np.linalg.norm(v-eye, axis=1).min() > FAR: far += 1; continue       # a skyline far away and out of focus moves as one: it belongs to the sky
    if abs(np.linalg.det(M[:3, :3])) < 1e-9: continue
    R = mats[i] @ np.linalg.inv(M); still = np.abs(R-np.eye(4)).max() < 1e-5
    if still: R = np.repeat(np.eye(4)[None], S, 0)
    key = (R[:, :3].round(4)+0.).tobytes()+shown[i].tobytes()
    if key not in groups: groups[key] = len(groups); paths.append(np.concatenate([R[:, :3].reshape(S, 12), shown[i][:, None], np.zeros((S, 3))], 1))
    place.append(v); group.append(np.full(len(v), groups[key])); index.append(t+base); base += len(v)
# glass tubes: their bright outline is not a place on the glass, it follows the camera round. Two thin strips stand for it
for o in [o for o in sc.objects if o.type == 'MESH' and clear(o) and len(o.data.polygons) == 96 and len(o.data.vertices) == 192]:
    co = np.array([v.co[:] for v in o.data.vertices]); mid, r_ = (co.max(0)+co.min(0))/2, (co[:, 0].max()-co[:, 0].min())/2; h_ = (co[:, 2].max()-co[:, 2].min())/2
    for side in (-1, 1):
        R = np.repeat(np.eye(4)[None], S, 0); on = np.ones(S, bool)
        for s in range(S):
            pose(s/(S-1)); bpy.context.view_layer.update(); c = np.array(o.matrix_world @ Vector(mid)); e = np.array(cam.matrix_world.translation)-c; d_ = np.hypot(e[0], e[1]); on[s] = not o.hide_render; a_ = np.arctan2(e[1], e[0])+side*np.arccos(min(1, r_/d_)); out_ = np.array([np.cos(a_), np.sin(a_), 0]); across = np.array([out_[1], -out_[0], 0])*side
            look_ = c+out_*r_-np.array(cam.matrix_world.translation); look_[2] = 0; look_ /= np.linalg.norm(look_); R[s, :3, 0] = out_; R[s, :3, 1] = look_; R[s, :3, 3] = c+out_*r_
        v = np.array([(x, 0, z) for x in (-RIM*r_, .004*r_) for z in (-h_, h_)], np.float32); place.append(v); group.append(np.full(4, len(paths))); index.append(np.array([0, 1, 2, 1, 3, 2])+base); base += 4; paths.append(np.concatenate([R[:, :3].reshape(S, 12), on[:, None], np.zeros((S, 3))], 1)); tubes += 1
# the sky: a ball around the scene
u, w = np.meshgrid(np.linspace(0, 2*np.pi, 33), np.linspace(-np.pi/2, np.pi/2, 17)); v = np.stack([np.cos(w)*np.cos(u), np.cos(w)*np.sin(u), np.sin(w)], -1).reshape(-1, 3)*SKY+eye; q = (np.arange(16)[:, None]*33+np.arange(32)).reshape(-1); t = np.stack([q, q+1, q+33, q+1, q+34, q+33], 1).reshape(-1)
R = np.repeat(np.eye(4)[None], S, 0); place.append(v); group.append(np.full(len(v), len(paths))); index.append(t+base); paths.append(np.concatenate([R[:, :3].reshape(S, 12), np.ones((S, 1)), np.zeros((S, 3))], 1))
P, G_, I = np.concatenate(place).round(4), np.concatenate(group), np.concatenate(index); u, back = np.unique(np.c_[P, G_], axis=0, return_inverse=True); I = back.reshape(-1)[I]; t = I.reshape(-1, 3); t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
parts = dict(place=u[:, :3].astype('<f4'), group=u[:, 3].astype('<u2'), index=t.astype('<u4'), path=np.array(paths).astype('<f4'), view=views.astype('<f4')); head = dict(corners=len(u), triangles=len(t), groups=len(paths), moments=S, steps=STEPS, parts={}); body = b''
for k, a in parts.items(): head['parts'][k] = [len(body), a.size]; body += a.tobytes(); body += b'\0'*(-len(body) % 4)
j = json.dumps(head, separators=(',', ':')).encode(); j += b' '*(-len(j) % 4); z = gzip.compress(struct.pack('<I', len(j))+j+body, 9, mtime=0); open(f'{DIR}/{SHOT}.bin', 'wb').write(z)
print('SHAPES', SHOT, len(t), 'triangles,', len(u), 'corners,', len(paths), 'groups,', S, 'moments,', far, 'far,', tubes, 'glass rims,', round(len(z)/1e6, 2), 'MB', flush=True)
