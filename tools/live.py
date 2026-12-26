# Run by film.py with --shapes tools/live.py: writes one scene for the live 3D page. No film frames are rendered.
#   tools/live.sh <scene ...>
# <scene>.bin, gzipped: uint32 length of the JSON, the JSON padded to 4 bytes, then the parts it lists. Units are metres, z is up.
#   sets   triangles by moving part and material: 10 floats a corner (place, normal, uv in metres, uv in the light picture), then uint32 indices
#   path   camera and moving parts at 161 moments, 3 x 4 matrices by rows
# <scene>_light0.webp, _light1.webp   the light that falls on every wall, floor and thing, bounces included, with doors shut and open
import numpy as np, struct, gzip
TMP = opt('--tmp', '.render/live'); BAKE = int(opt('--bake', 2048)); SPB = int(opt('--spb', 96)); os.makedirs(TMP, exist_ok=True); S = 161; vl = bpy.context.view_layer
STATES = dict(doors=(0, .5), tower=(.5,), home=(.6,), hospital=(0, .75), goods=(0, .8), escalator=(.5,), shaft=(.5,))[SHOT]
# swatches of patterned materials: plane, where it starts and ends (metres), width in dots
SWATCH = dict(doors=dict(marble=('xy', -7.5, 4.5, -7, .4, 0, 1536), m2=('xy', -.9, .9, .3, 2, 0, 512), walnut=('yz', .2, 2.1, 0, 2.5, .87, 512)), tower=dict(m5=('xy', -.82, .82, -.84, .84, 0, 512), room=('xz', 1.4, 12, -8, 14, 4.2, 768), walnut=('xz', -.9, .9, 0, 2.5, .83, 384)),
    home=dict(trav=('xz', -9, 9, 0, 6.2, 5, 1536), oakf=('xy', -7, 5, -7, 5, 0, 1536), walnut=('xz', -.8, .8, 0, 2.3, .74, 512)), hospital=dict(walnut=('xz', -3, 1, .8, 1.1, -.1, 512)), goods=dict(con=('xz', -10, 7, 0, 5.2, 0, 1280), conf=('xy', -8, 7, -8, .4, 0, 1280), hazard=('xz', -1.8, 1.8, 0, 2.95, -.09, 640), crate=('xz', -4, -2.8, 0, .14, -.5, 256), walnut=('xz', -1.7, 1.7, .3, 1.1, 3.55, 512)),
    escalator=dict(far=('xz', -6, 6, 9, 16, 26, 768), marble=('xy', -4, 4, -9, 0, 0, 512)), shaft=dict(sc=('xz', -1.5, 1.5, -9, 3.6, 1.5, 512)))[SHOT]
FLOOR = SHOT in ('doors', 'home', 'hospital', 'goods'); GRAIN = dict(steelh=0, ribs=0, sidew=1)                            # the way the brushing runs: 0 x, 1 y, 2 z
def nodes(m): return {n.type: n for n in m.node_tree.nodes}
def describe(m):
    q = nodes(m); name = m.name.split('.')[0]
    if name == 'city': return dict(kind='city')                    # the page lights its windows itself
    if 'BSDF_TRANSPARENT' in q: return dict(kind='glass', tint=list(q['BSDF_TRANSPARENT'].inputs[0].default_value)[:3])
    if m.get('e'): e = q['EMISSION'].inputs; return dict(kind='glow', light=[round(c*e[1].default_value, 4) for c in e[0].default_value[:3]])
    b = q['BSDF_PRINCIPLED'].inputs; v = lambda k: b[k].default_value; rough = v('Roughness'); span = 0
    if b['Roughness'].is_linked: s = b['Roughness'].links[0].from_node; e = [x.color[0] for x in s.color_ramp.elements]; rough, span = (e[0]+e[-1])/2, e[-1]-e[0]
    return dict(kind='metal' if v('Metallic') > .5 else 'lit', base=[round(c, 4) for c in v('Base Color')[:3]], rough=round(rough, 3), span=round(span, 3), coat=v('Coat Weight'), coatRough=v('Coat Roughness'), brushed='BUMP' in q and v('Metallic') > .5, swatch=name if name in SWATCH else None)
# ---------- movements
own = dict(zip(pose.__code__.co_freevars, (c.cell_contents for c in pose.__closure__ or ()))); names = {}
for k, v in own.items():
    if isinstance(v, bpy.types.Object): names[v] = k
step = lambda o: o and (o.name.split('.')[0] in ('s', 's2') or step(o.parent)); every = [o for o in sc.objects if o.type in ('MESH', 'FONT', 'LIGHT', 'EMPTY')]; SIGN = {}
if SHOT == 'doors': SIGN[next(o for o in sc.objects if o.type == 'FONT')] = 'R'; every.append(text('G', .06, -.12, 2.335, .2, AMBER, 'dots', depth=.001)); SIGN[every[-1]] = 'G'
track = {o: np.empty((S, 4, 4)) for o in every if not step(o)}; cams = np.empty((S, 3, 4)); lens = np.empty((S, 2))
for s in range(S):
    pose(s/(S-1)); vl.update(); cams[s] = np.array(cam.matrix_world)[:3]; lens[s] = cam.data.lens, cam.data.shift_x
    for o in track: track[o][s] = o.matrix_world
moving = {o for o in track if np.abs(track[o]-track[o][0]).max() > 1e-6}; heads = [o for o in moving if o.parent not in moving]
def head_of(o):
    while o and o not in heads: o = o.parent
    return heads.index(o) if o else -1
eyes = np.concatenate([cams[::16, :, 3], cams[::16, :, 3]*[1, 1, -1]])
# ---------- surfaces
dg = bpy.context.evaluated_depsgraph_get(); sets = {}; mats = {}; lit = []; hide = []
def soften(P, T, limit=math.cos(math.radians(42))):            # smooth across small angles, weighted by area: flat faces stay flat, bevels look round
    a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]; A = np.cross(b-a, c-a); U = A/np.maximum(np.linalg.norm(A, axis=1), 1e-12)[:, None]; key = np.unique(P.round(5), axis=0, return_inverse=True)[1].reshape(-1); near = {}
    for f, t in enumerate(T):
        for v in t: near.setdefault(key[v], []).append(f)
    out = np.empty((len(T), 3, 3))
    for f, t in enumerate(T):
        for k, v in enumerate(t): q = np.array(near[key[v]]); q = q[U[q] @ U[f] > limit]; s = A[q].sum(0); out[f, k] = s/max(1e-12, np.linalg.norm(s))
    return out, U
pose(0); vl.update(); first = None
for o in list(sc.objects):
    if o.type not in ('MESH', 'FONT') or not o.material_slots: continue
    if step(o):                                                  # the page places every step of the escalator itself: one is enough
        r_ = o if o.name.split('.')[0] in ('s', 's2') else o.parent
        if first is None and r_.name.split('.')[0] == 's': first = r_
        if r_ is not first: continue
        M, part_ = (Matrix() if o is first else o.matrix_local), 'step'
    elif max(o.dimensions) > 150 and o.material_slots[0].material.name != 'city': continue
    elif o in SIGN: part_, M = SIGN[o], o.matrix_world
    else:
        i = head_of(o); part_ = i; M = Matrix(track[heads[i]][0]).inverted() @ Matrix(track[o][0]) if i >= 0 else o.matrix_world
    m = o.material_slots[0].material; d = mats.setdefault(m.name, describe(m)); me = o.evaluated_get(dg).to_mesh(); me.calc_loop_triangles(); P = np.array([(M @ v.co)[:] for v in me.vertices]); T = np.array([t.vertices[:] for t in me.loop_triangles])
    if not len(T): continue
    N_, U = soften(P, T); X = P[T]; round_ = np.array([me.polygons[t.polygon_index].use_smooth for t in me.loop_triangles])
    if round_.any(): c_ = np.array([v.vector[:] for v in me.corner_normals]) @ np.array(M.to_3x3().inverted()); l_ = np.array([t.loops[:] for t in me.loop_triangles]); N_[round_] = c_[l_[round_]]; N_ /= np.maximum(np.linalg.norm(N_, axis=2, keepdims=True), 1e-9)   # shapes that Blender draws round stay round
    if d['kind'] not in ('glass', 'city') and not isinstance(part_, str):                 # faces that never turn towards the camera, or its mirror picture, are left out
        seen = np.zeros(len(T), bool); real = seen.copy()                                  # real: seen by the camera itself, not only in the floor
        for q in range(0, S, 16): W_ = track[heads[part_]][q] if part_ not in (-1, 'R', 'G') else np.eye(4); c_ = X.mean(1) @ W_[:3, :3].T+W_[:3, 3]; n_ = U @ W_[:3, :3].T; e_ = eyes[[q//16, q//16+len(eyes)//2]]; g_ = np.einsum('fk,efk->ef', n_, e_[:, None]-c_[None]) > 0; real |= g_[0]; seen |= g_.any(0) if FLOOR else g_[0]
        pair, uses = np.unique(np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1), axis=0, return_counts=True)
        if o.type == 'MESH' and (uses == 1).any(): turn = ~real; X[turn] = X[turn][:, ::-1]; N_[turn] = -N_[turn][:, ::-1]; U[turn] *= -1; seen[:] = True      # an open sheet shows both sides: turn it to the camera
        if FLOOR and part_ == -1: seen &= ~((X[:, :, 2] < 5e-4).all(1) & (U[:, 2] < .5))                                                                    # nothing below the floor may stand in the way of its mirror picture
        if not seen.any(): continue
        X, N_, U = X[seen], N_[seen], U[seen]
    ax = np.abs(U).argmax(1); g = GRAIN.get(m.name.split('.')[0], 2) if d.get('brushed') else 2; two = {0: (1, 2), 1: (0, 2), 2: (0, 1)}
    order = {a: ((p, q) if q == g or not d.get('brushed') or p != g else (q, p)) for a, (p, q) in two.items()}; uv = np.stack([X[f][:, order[ax[f]]] for f in range(len(X))]); rec = np.concatenate([X, N_, uv, np.zeros((len(X), 3, 2))], 2)
    sets.setdefault((part_, m.name), []).append(rec)
    if d['kind'] == 'lit' and part_ != 'step': lit.append((rec, part_, m)); hide.append(o)
# ---------- one flat plan of everything that takes light, larger where the camera comes close
if lit:
    n_ = [len(r_) for r_, _, _ in lit]; X = np.concatenate([r_[:, :, :3] for r_, _, _ in lit]); F = len(X); me = bpy.data.meshes.new('plan'); vtx, back = np.unique(np.c_[X.reshape(-1, 3).round(5), np.repeat(np.arange(len(lit)), n_).repeat(3)], axis=0, return_inverse=True); face = back.reshape(-1, 3)
    me.from_pydata(vtx[:, :3].tolist(), [], face.tolist()); plan = bpy.data.objects.new('plan', me); sc.collection.objects.link(plan); slots = {}; idx = []
    for (r_, _, m), k in zip(lit, n_):
        if m.name not in slots: slots[m.name] = len(slots); me.materials.append(m)
        idx += [slots[m.name]]*k
    me.polygons.foreach_set('material_index', idx); me.uv_layers.new(name='lm'); assert len(me.polygons) == F
    [x.select_set(False) for x in vl.objects]; plan.select_set(True); vl.objects.active = plan; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=0, scale_to_bounds=False); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    uvs = np.empty(F*6, np.float32); lay = me.uv_layers['lm'].data; lay.foreach_get('uv', uvs); uvs = uvs.reshape(F, 3, 2); at = 0
    for (r_, p_, m), k in zip(lit, n_):
        W_ = track[heads[p_]][S//2] if p_ != -1 else np.eye(4); c_ = r_[:, :, :3].reshape(-1, 3) @ W_[:3, :3].T+W_[:3, 3]; far = min(np.linalg.norm(np.maximum(0, np.maximum(c_.min(0)-e_, e_-c_.max(0)))) for e_ in eyes[:len(eyes)//2]); uvs[at:at+k] *= 1/max(1.2, far)**.75*min(20, max(.12, np.ptp(c_, axis=0).max()))**-.35*(1.6 if m.name.split('.')[0] in ('linen', 'blanket', 'boucle') else 1); at += k
    lay.foreach_set('uv', uvs.reshape(-1)); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.0022, rotate=True); bpy.ops.object.mode_set(mode='OBJECT'); lay = me.uv_layers['lm'].data; uvs = np.empty(F*6, np.float32); lay.foreach_get('uv', uvs); uvs = uvs.reshape(F, 3, 2); at = 0
    for (r_, _, _), k in zip(lit, n_): r_[:, :, 8:10] = uvs[at:at+k]; at += k
    tri = np.abs(np.cross(uvs[:, 1]-uvs[:, 0], uvs[:, 2]-uvs[:, 0])).sum()/2; print('SHAPES plan', F, 'faces,', round(100*tri), '% of the picture used', flush=True)
# ---------- write
body = b''; head = dict(sets=[], materials=mats, lights=[], samples=S, movers=[names.get(o, o.name) for o in heads], swatches={}, states=len(STATES))
def put(a): global body; at = len(body); body += a.tobytes(); return at
for (p_, m), v in sets.items():
    u, i = np.unique(np.concatenate(v).reshape(-1, 10).round(5), axis=0, return_inverse=True); head['sets'].append(dict(part=p_, material=m, at=put(u.astype('<f4')), corners=len(u), index=i.size)); put(i.reshape(-1).astype('<u4'))
head['path'] = put(np.concatenate([cams.reshape(S, -1)]+[track[o][:, :3].reshape(S, -1) for o in heads], 1).astype('<f4')); head['lens'] = lens[0].round(4).tolist(); head['lensPath'] = lens.round(4).tolist() if np.ptp(lens, axis=0).max() > 1e-6 else None
for o in every:
    if o.type != 'LIGHT': continue
    q = track[o]; l = o.data; i = head_of(o); w_, h_ = (l.size, l.size_y) if l.type == 'AREA' else (.2, .2); M_ = np.linalg.inv(track[heads[i]][0]) @ q[0] if i >= 0 else q[0]
    head['lights'].append(dict(kind=l.type, part=i, at=M_[:3, 3].round(4).tolist(), x=M_[:3, 0].round(4).tolist(), y=M_[:3, 1].round(4).tolist(), size=[w_, h_], light=[round(c*l.energy/(math.pi*w_*h_ if l.type == 'AREA' else 4*math.pi**2*.01), 4) for c in l.color]))
w = sc.world.node_tree.nodes; e_ = next(n for n in w if n.type == 'VALTORGB').color_ramp.elements; head['sky'] = dict(low=list(e_[0].color)[:3], high=list(e_[1].color)[:3], strength=next(n for n in w if n.type == 'BACKGROUND').inputs[1].default_value)
# ---------- swatches
PLANE = dict(xy=lambda a, b, c: (a, b, c), xz=lambda a, b, c: (a, c, b), yz=lambda a, b, c: (c, a, b)); by = {m.name.split('.')[0]: m for m in bpy.data.materials if m.users}
for name, (pl, a0, a1, b0, b1, c_, wide) in SWATCH.items():
    if name not in by: continue
    s2 = bpy.data.scenes.new(name); s2.world = bpy.data.worlds.new(name); s2.render.engine = 'CYCLES'; s2.cycles.device = 'GPU'; s2.cycles.samples = 8; s2.cycles.use_denoising = False; s2.view_settings.view_transform = 'Standard'; s2.render.resolution_x, s2.render.resolution_y = wide, max(8, round(wide*(b1-b0)/(a1-a0))); s2.render.image_settings.file_format = 'PNG'; s2.render.filepath = f'{TMP}/{SHOT}_{name}.png'
    c = by[name].copy(); t = c.node_tree; e = t.nodes.new('ShaderNodeEmission'); t.links.new(t.nodes['Principled BSDF'].inputs['Base Color'].links[0].from_socket, e.inputs[0]); t.links.new(e.outputs[0], next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL').inputs[0]); a, b, d = (Vector(PLANE[pl](*v)) for v in ((a0, b0, c_), (a1, b0, c_), (a0, b1, c_)))
    me = bpy.data.meshes.new(name); me.from_pydata([a, b, b+d-a, d], [], [(0, 1, 2, 3)]); me.materials.append(c); s2.collection.objects.link(bpy.data.objects.new(name, me)); k = bpy.data.objects.new(name+'c', bpy.data.cameras.new(name)); k.data.type = 'ORTHO'; k.data.clip_end = 100; x, y = (b-a), (d-a); k.data.ortho_scale = max(x.length, y.length); z_ = x.normalized().cross(y.normalized()); k.matrix_world = Matrix.Translation((b+d)/2+z_*3) @ Matrix((x.normalized(), y.normalized(), z_)).transposed().to_4x4(); s2.collection.objects.link(k); s2.camera = k; bpy.ops.render.render(write_still=True, scene=name); head['swatches'][name] = [a0, b0, a1-a0, b1-b0]
# ---------- light pictures
if lit and '--nobake' not in A:
    for o in hide: o.hide_render = True
    c = sc.cycles; c.samples = SPB; c.use_adaptive_sampling = False; c.use_denoising = False; c.diffuse_bounces = 4; c.max_bounces = 8; sc.render.bake.margin = 6; sc.render.bake.margin_type = 'EXTEND'; sc.render.bake.use_clear = True; sc.render.bake.target = 'IMAGE_TEXTURES'; part_of = np.concatenate([np.full(k, p_) for (_, p_, _), k in zip(lit, n_)]); vp = np.empty(len(vtx), int); vp[face.reshape(-1)] = part_of.repeat(3); pics = []; import time
    im = bpy.data.images.new('light', BAKE, BAKE, float_buffer=True, alpha=False, is_data=True)
    for m in plan.data.materials:
        n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = im; [setattr(x, 'select', False) for x in m.node_tree.nodes]; n.select = True; m.node_tree.nodes.active = n
    for k, t in enumerate(STATES):
        pose(t); vl.update(); q = vtx[:, :3].copy()
        for i, o in enumerate(heads): s = vp == i; W_ = np.array(o.matrix_world); q[s] = q[s] @ W_[:3, :3].T+W_[:3, 3]
        plan.data.vertices.foreach_set('co', q.reshape(-1)); plan.data.update(); vl.update(); [x.select_set(False) for x in vl.objects]; plan.select_set(True); vl.objects.active = plan; plan.data.uv_layers.active = plan.data.uv_layers['lm']; t0 = time.time()
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}); a = np.empty(BAKE*BAKE*4, np.float32); im.pixels.foreach_get(a); a = a.reshape(BAKE, BAKE, 4)[:, :, :3].copy(); np.save(f'{TMP}/{SHOT}_light{k}.npy', a.astype(np.float16)); pics.append(a); print('SHAPES light', k, 'in', round(time.time()-t0), 's, typical', round(float(np.median(a[a.sum(2) > 0])), 3), flush=True)
j = json.dumps(head, separators=(',', ':')).encode(); j += b' '*(-len(j) % 4); z = gzip.compress(struct.pack('<I', len(j))+j+body, 9, mtime=0); open(f'{TMP}/{SHOT}.bin', 'wb').write(z)
print('SHAPES', SHOT, sum(s['index'] for s in head['sets'])//3, 'triangles,', len(head['sets']), 'pieces,', len(heads), 'moving parts,', len(head['lights']), 'lamps,', round(len(z)/1e6, 2), 'MB', flush=True)
