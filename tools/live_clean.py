# Takes the grain out of baked light pictures with Blender's own denoiser. Run by tools/live.sh:  blender -b --factory-startup -P tools/live_clean.py -- file.npy ...
# file.npy (height, width, 3) stays as it is, file_clean.npy is written beside it
import bpy, sys, os, numpy as np
for f in sys.argv[sys.argv.index('--')+1:]:
    a = np.load(f).astype(np.float32); h, w = a.shape[:2]; on = a.sum(2) > 0; b = a.copy(); known = on.copy()
    for _ in range(12):                                # grow every island a little, so its rim is not mixed with black
        s = np.zeros_like(b); n = np.zeros((h, w), np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)): k = np.roll(known, (dy, dx), (0, 1)); s += np.roll(b, (dy, dx), (0, 1))*k[..., None]; n += k
        new = ~known & (n > 0); b[new] = s[new]/n[new][:, None]; known |= new
    im = bpy.data.images.new('a', w, h, float_buffer=True, alpha=False, is_data=True); im.pixels.foreach_set(np.concatenate([b, np.ones((h, w, 1), np.float32)], 2).reshape(-1)); im.update()
    sc = bpy.data.scenes.new('clean'); sc.render.engine = 'BLENDER_WORKBENCH'; r = sc.render; r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, 100; r.use_compositing = True; r.use_sequencer = False
    k = bpy.data.objects.new('k', bpy.data.cameras.new('k')); sc.collection.objects.link(k); sc.camera = k; sc.view_settings.view_transform = 'Raw' if 'Raw' in [i.identifier for i in sc.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Standard'
    t = bpy.data.node_groups.new('clean', 'CompositorNodeTree'); sc.compositing_node_group = t; t.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    i, d, o = t.nodes.new('CompositorNodeImage'), t.nodes.new('CompositorNodeDenoise'), t.nodes.new('NodeGroupOutput'); i.image = im
    t.links.new(i.outputs[0], d.inputs[0]); t.links.new(d.outputs[0], o.inputs[0]); r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_depth = '32'; r.image_settings.color_mode = 'RGB'; r.filepath = f[:-4]+'_clean.exr'
    bpy.ops.render.render(write_still=True, scene='clean'); e = bpy.data.images.load(os.path.abspath(r.filepath)); e.colorspace_settings.name = 'Non-Color'; c = np.empty(w*h*e.channels, np.float32); e.pixels.foreach_get(c); c = c.reshape(h, w, e.channels)[..., :3]
    print('CLEAN', os.path.basename(f), 'mean before', round(float(a[on].mean()), 4), 'after', round(float(c[on].mean()), 4), 'grain before', round(float(np.abs(np.diff(a, axis=1))[on[:, 1:] & on[:, :-1]].mean()), 5), 'after', round(float(np.abs(np.diff(c, axis=1))[on[:, 1:] & on[:, :-1]].mean()), 5), flush=True)
    np.save(f[:-4]+'_clean.npy', np.where(known[..., None], np.maximum(c, 1e-5), 0).astype(np.float16)); os.remove(r.filepath); bpy.data.scenes.remove(sc)
