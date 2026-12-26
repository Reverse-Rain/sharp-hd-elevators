# Run by film.py with --shapes tools/live_parts.py: writes the "How we work" lift for the live 3D page, test-3d/lift.bin, plus colours and swatches. No frames are rendered.
#   tools/live_parts.sh
# lift.bin, gzipped: uint32 length of the JSON, the JSON padded to 4 bytes, then the parts it lists. Units are metres, z is up.
import numpy as np, struct, gzip
DIR = opt('--to', 'test-3d'); TMP = opt('--tmp', '.render/live'); os.makedirs(DIR, exist_ok=True); os.makedirs(TMP, exist_ok=True)
own = dict(zip(pose.__code__.co_freevars, (c.cell_contents for c in pose.__closure__)))
pose(.7); bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
owner = {v[0]: k for k, v in own['G'].items()}; owner.update({own[k]: k for k in ('rails', 'mach', 'sheave', 'cw', 'scan')}); lines = set(own['E']); skip = {own['blade']} | set(own['ropes'])
def local(o):                                                  # where an object sits inside its moving part
    M = Matrix()
    while o and o not in owner: M = o.matrix_local @ M; o = o.parent
    return M, owner.get(o)
def soften(P, T, limit=math.cos(math.radians(42))):            # smooth across small angles, weighted by area: flat faces stay flat, bevels look round
    a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]; A = np.cross(b-a, c-a); U = A/np.maximum(np.linalg.norm(A, axis=1), 1e-12)[:, None]; key = np.unique(P.round(5), axis=0, return_inverse=True)[1].reshape(-1); near = {}
    for f, t in enumerate(T):
        for v in t: near.setdefault(key[v], []).append(f)
    out = np.empty((len(T), 3, 3))
    for f, t in enumerate(T):
        for k, v in enumerate(t): q = np.array(near[key[v]]); q = q[U[q] @ U[f] > limit]; s = A[q].sum(0); out[f, k] = s/max(1e-12, np.linalg.norm(s))
    return out, U
sets = {}
for o in sc.objects:
    if o.type not in ('MESH', 'FONT') or o in lines or o in skip or (o.type == 'MESH' and max(o.dimensions) > 20): continue
    M, part_ = local(o)
    if part_ is None: print('left out', o.name, o.material_slots[0].material.name if o.material_slots else ''); continue
    me = o.evaluated_get(dg).to_mesh(); me.calc_loop_triangles(); P = np.array([(M @ v.co)[:] for v in me.vertices]); T = np.array([t.vertices[:] for t in me.loop_triangles])
    if not len(T): continue
    if np.linalg.det(np.array(M)[:3, :3]) < 0: T = T[:, ::-1]
    N_, U = soften(P, T); X = P[T]; ax = np.abs(U).argmax(1); uv = np.stack([X[f][:, {0: (1, 2), 1: (0, 2), 2: (0, 1)}[ax[f]]] for f in range(len(T))])
    sets.setdefault((part_, o.material_slots[0].material.name), []).append(np.concatenate([X, N_, uv], 2).reshape(-1, 8))
body = b''; head = dict(sets=[], lines=[])
for (part_, m), v in sets.items():
    u, i = np.unique(np.concatenate(v).round(5), axis=0, return_inverse=True); i = i.reshape(-1); a, b = u.astype('<f4').tobytes(), i.astype('<u4').tobytes(); head['sets'].append(dict(part=part_, material=m, at=len(body), corners=len(u), index=len(i))); body += a+b
for o in own['E']:
    P = np.array([(o.matrix_world @ v.co)[:] for v in o.data.vertices]); lo, hi = P.min(0), P.max(0); k = int((hi-lo).argmax()); a = (lo+hi)/2; b = a.copy(); a[k], b[k] = lo[k], hi[k]; head['lines'].append([round(float(x), 4) for x in (*a, *b)])
j = json.dumps(head, separators=(',', ':')).encode(); j += b' '*(-len(j) % 4); z = gzip.compress(struct.pack('<I', len(j))+j+body, 9, mtime=0); open(f'{DIR}/lift.bin', 'wb').write(z)
print('SHAPES live', sum(s['index'] for s in head['sets'])//3, 'triangles,', len(head['sets']), 'pieces,', len(lines), 'lines,', round(len(z)/1e6, 2), 'MB', flush=True)
for k in ('key', 'rim', 'top', 'fill', 'inner'):               # the lights, as the page needs them
    o = own[k]; q = np.array(o.matrix_world); print('LIGHT', k, 'at', q[:3, 3].round(3).tolist(), 'x', q[:3, 0].round(4).tolist(), 'y', q[:3, 1].round(4).tolist(), 'size', o.data.size, o.data.size_y, 'watts', o.data.energy, 'colour', [round(c, 4) for c in o.data.color])

# ---------- the film's colours as a table: scene light in, screen colour out
S = 33; LOW, HIGH = .002, 64.; ramp_ = LOW*((HIGH+LOW)/LOW)**np.linspace(0, 1, S)-LOW; r_, g_, b_ = np.meshgrid(ramp_, ramp_, ramp_, indexing='ij'); px = np.ones((S, S*S, 4), np.float32)
for i, c in enumerate((r_, g_, b_)): px[:, :, i] = c.transpose(1, 2, 0).reshape(S, S*S)     # rows green, columns blue then red
im = bpy.data.images.new('lut', S*S, S, float_buffer=True, is_data=False); im.colorspace_settings.name = 'Linear Rec.709'; im.pixels.foreach_set(px.reshape(-1)); im.update(); r.image_settings.file_format = 'PNG'; r.image_settings.color_depth = '16'; r.image_settings.color_mode = 'RGB'; im.save_render(f'{TMP}/lut.png', scene=sc)

# ---------- swatches: wood, marble, worn laminate, and how bright one lamp is
def swatch(name, m, corners, w, h, out='Base Color'):
    s2 = bpy.data.scenes.new(name); s2.world = bpy.data.worlds.new(name); s2.render.engine = 'CYCLES'; s2.cycles.device = 'GPU'; s2.cycles.samples = 16; s2.cycles.use_denoising = False; s2.view_settings.view_transform = 'Standard'; s2.render.resolution_x, s2.render.resolution_y = w, h; s2.render.image_settings.file_format = 'PNG'; s2.render.filepath = f'{TMP}/{name}.png'
    c = m.copy(); t = c.node_tree; e = t.nodes.new('ShaderNodeEmission'); src = t.nodes['Principled BSDF'].inputs[out].links[0].from_socket
    if name == 'worn': src = next(n for n in t.nodes if n.type == 'MIX').inputs[6].links[0].from_socket
    t.links.new(src, e.inputs[0]); t.links.new(e.outputs[0], next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL').inputs[0]); a, b, d = map(Vector, corners); me = bpy.data.meshes.new(name); me.from_pydata([a, b, b+d-a, d], [], [(0, 1, 2, 3)]); me.materials.append(c); s2.collection.objects.link(bpy.data.objects.new(name, me))
    k = bpy.data.objects.new(name+'c', bpy.data.cameras.new(name)); k.data.type = 'ORTHO'; x, y = (b-a), (d-a); k.data.ortho_scale = max(x.length, y.length); z_ = x.normalized().cross(y.normalized()); k.matrix_world = Matrix.Translation((b+d)/2+z_*3) @ Matrix((x.normalized(), y.normalized(), z_)).transposed().to_4x4(); s2.collection.objects.link(k); s2.camera = k; bpy.ops.render.render(write_still=True, scene=name)
M_ = bpy.data.materials; swatch('walnut', M_['walnut'], ((-.29, .8, 0), (.29, .8, 0), (-.29, .8, 2.42)), 256, 1068); swatch('marble', M_['m3'], ((-.86, -.8, 0), (.86, -.8, 0), (-.86, .8, 0)), 512, 476); swatch('worn', M_['panels'], ((-.9, -.82, 0), (.9, -.82, 0), (-.9, -.82, 2.42)), 512, 688)
s3 = bpy.data.scenes.new('cal'); s3.world = bpy.data.worlds.new('cal'); s3.render.engine = 'CYCLES'; s3.cycles.samples = 4; s3.cycles.use_denoising = False; s3.render.resolution_x = s3.render.resolution_y = 8; l = bpy.data.lights.new('cal', 'AREA'); l.energy = 100; l.shape = 'RECTANGLE'; l.size, l.size_y = 2, 1; o = bpy.data.objects.new('cal', l); s3.collection.objects.link(o); k = bpy.data.objects.new('calc', bpy.data.cameras.new('calc')); k.location = (0, 0, -1); k.rotation_euler = (math.pi, 0, 0); s3.collection.objects.link(k); s3.camera = k; s3.render.image_settings.file_format = 'OPEN_EXR'; s3.render.filepath = f'{TMP}/cal.exr'; bpy.ops.render.render(write_still=True, scene='cal'); q = bpy.data.images.load(os.path.abspath(f'{TMP}/cal.exr')); print('RADIANCE of 100 W over 2 m2:', list(q.pixels)[:3], '; 100/(2*pi) =', 100/2/math.pi, flush=True)
