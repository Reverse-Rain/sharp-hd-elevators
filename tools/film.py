"""The film behind v2. Each shot is a short camera move that the page plays as you scroll.

  blender -b --factory-startup -P tools/film.py -- --shot doors --out DIR [--frames 0,10,20 | --all]
  shots: doors parts tower home hospital goods escalator shaft
  options: --w 1280 --h 720 --spp 12 --fonts DIR (wide.ttf, dots.ttf)
           --part i/n  render only every n-th frame, starting at i (one part per graphics card)
           --limit N   stop after N new frames, so memory is handed back often
           --rest S    pause S seconds after each frame, so the computer stays usable

Use tools/render.sh for the whole film. It runs one small batch at a time.

Units are metres. x = right, y = away from the camera, z = up.
"""
import bpy, bmesh, sys, os, math, random, json
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view

A = sys.argv[sys.argv.index('--') + 1:]
opt = lambda n, d: A[A.index(n) + 1] if n in A else d
SHOT, OUT = opt('--shot', 'doors'), opt('--out', '/tmp/film')
RW, RH, SPP = int(opt('--w', 1280)), int(opt('--h', 720)), int(opt('--spp', 12))
FONTS = opt('--fonts', '')
COUNT = dict(doors=44, parts=54, tower=20, home=20, hospital=20, goods=20, escalator=20, shaft=36)
random.seed(SHOT)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
clamp = lambda v, a=0., b=1.: max(a, min(b, v))
def ease(a, b, v): t = clamp((v-a)/(b-a)); return t*t*t*(t*(t*6-15)+10)
mix = lambda a, b, t: a+(b-a)*t

# ------------------------------------------------------------------ materials
def rgb(hx): return tuple((c/12.92 if c <= .04045 else ((c+.055)/1.055)**2.4) for c in (int(hx[i:i+2], 16)/255 for i in (0, 2, 4)))
class N:
    """Small helper for building node trees."""
    def __init__(s, name):
        s.m = bpy.data.materials.new(name); s.m.use_nodes = True; s.t = s.m.node_tree; s.b = s.t.nodes['Principled BSDF']; s.out = s.t.nodes['Material Output']
    def new(s, kind, **kw):
        n = s.t.nodes.new('ShaderNode'+kind)
        for k, v in kw.items(): setattr(n, k, v)
        return n
    def link(s, a, b): s.t.links.new(a, b)
    def coord(s, scale=(1, 1, 1), kind='Object'):
        c, m = s.new('TexCoord'), s.new('Mapping'); m.inputs['Scale'].default_value = scale; s.link(c.outputs[kind], m.inputs[0]); return m.outputs[0]
    def noise(s, vec, scale=1, detail=4, rough=.55, dist=0):
        n = s.new('TexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough; n.inputs['Distortion'].default_value = dist; s.link(vec, n.inputs['Vector']); return n.outputs[0]
    def ramp(s, fac, stops):
        r = s.new('ValToRGB'); e = r.color_ramp.elements
        while len(e) < len(stops): e.new(.5)
        for q, (p, c) in zip(e, stops): q.position = p; q.color = (*c, 1) if isinstance(c, tuple) else (c, c, c, 1)
        s.link(fac, r.inputs[0]); return r.outputs[0]
    def bump(s, hgt, strength, dist=.002):
        b = s.new('Bump'); b.inputs['Strength'].default_value = strength; b.inputs['Distance'].default_value = dist; s.link(hgt, b.inputs['Height']); s.link(b.outputs[0], s.b.inputs['Normal'])
    def math(s, op, a, b=None):
        n = s.new('Math', operation=op)
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: s.link(v, n.inputs[i])
        return n.outputs[0]
    def set(s, **kw):
        for k, v in kw.items(): s.b.inputs[k.replace('_', ' ')].default_value = (*v, 1) if isinstance(v, tuple) and len(v) == 3 else v
        return s

def metal(name, col, rough=.27, grain=(260, 260, 2.2), aniso=.55):
    n = N(name).set(Base_Color=rgb(col), Metallic=1., Anisotropic=aniso); f = n.noise(n.coord(grain), 1, 3)
    n.link(n.ramp(f, [(.3, rough-.07), (.7, rough+.1)]), n.b.inputs['Roughness']); n.bump(f, .05, .0006); return n.m
def plain(name, col, rough=.5, metallic=0., **kw): return N(name).set(Base_Color=rgb(col), Roughness=rough, Metallic=metallic, **kw).m
def glow(name, col, power):
    n = N(name); e = n.new('Emission'); e.inputs[0].default_value = (*rgb(col), 1); e.inputs[1].default_value = power; n.link(e.outputs[0], n.out.inputs[0]); n.m['e'] = 1; return n.m
def power(m, v): next(x for x in m.node_tree.nodes if x.type == 'EMISSION').inputs[1].default_value = v
def marble(name, base, vein, rough=.09, scale=.34, amount=.42):
    n = N(name).set(Roughness=rough, Coat_Weight=.3, Coat_Roughness=.03); v = n.coord((1, 1, 1)); w = n.noise(v, scale*1.3, 8, .58, .7)
    band = n.math('ABSOLUTE', n.math('SUBTRACT', w, .5)); c = n.ramp(band, [(0, tuple(mix(b, q, amount) for b, q in zip(rgb(base), rgb(vein)))), (.0035, tuple(mix(b, q, amount*.3) for b, q in zip(rgb(base), rgb(vein)))), (.016, rgb(base)), (.4, tuple(x*.6 for x in rgb(base)))])
    n.link(c, n.b.inputs['Base Color']); return n.m
def stone(name, a, b, rough=.55, layers=9.):
    n = N(name).set(Roughness=rough); f = n.noise(n.coord((.5, .5, layers)), 1, 8, .62, .6); n.link(n.ramp(f, [(.28, rgb(b)), (.5, rgb(a)), (.72, tuple(min(1, x*1.12) for x in rgb(a)))]), n.b.inputs['Base Color']); n.bump(f, .25, .008); return n.m
def wood(name, a, b, rough=.34, along=(14, 14, .7)):
    n = N(name).set(Roughness=rough, Coat_Weight=.25, Coat_Roughness=.15); f = n.noise(n.coord(along), 1.4, 9, .66, 1.1); n.link(n.ramp(f, [(.3, rgb(b)), (.52, rgb(a)), (.75, tuple(x*.75 for x in rgb(a)))]), n.b.inputs['Base Color']); n.bump(f, .08, .001); return n.m
def concrete(name, a, rough=.75):
    n = N(name); v = n.coord(); f = n.noise(v, .9, 10, .68); g = n.noise(v, 34, 5); n.link(n.ramp(f, [(.25, tuple(x*.45 for x in rgb(a))), (.7, rgb(a))]), n.b.inputs['Base Color']); n.link(n.ramp(f, [(.3, rough-.35), (.62, rough)]), n.b.inputs['Roughness']); n.bump(g, .18, .003); return n.m
def glass(name, tint='f3f8f8', refl=.07):
    """Architectural glass: clear straight through, mirror-like at the edges."""
    n = N(name); t, g, m = n.new('BsdfTransparent'), n.new('BsdfGlossy'), n.new('MixShader'); t.inputs[0].default_value = (*rgb(tint), 1); g.inputs['Roughness'].default_value = .015
    l = n.new('LayerWeight'); l.inputs[0].default_value = .32; n.link(n.math('ADD', n.math('MULTIPLY', l.outputs['Facing'], .5), refl), m.inputs[0]); n.link(t.outputs[0], m.inputs[1]); n.link(g.outputs[0], m.inputs[2]); n.link(m.outputs[0], n.out.inputs[0]); return n.m

STEEL = metal('steel', 'b9bfc0'); STEELH = metal('steelh', 'aeb5b7', .3, (2.2, 260, 260)); DARK = metal('dark', '3a4145', .34); BRONZE = metal('bronze', '9d7d5a', .27); BLACKM = metal('blackm', '15191b', .38); CHROME = plain('chrome', 'd5dadb', .07, 1.)
RUBBER = plain('rubber', '0b0d0e', .42); INK = plain('ink', '0b1013', .6); LAMP = glow('lamp', 'ffdcae', 11); LAMPS = glow('lamps', 'ffd2a0', 5); COOL = glow('cool', 'e6f4ff', 9); AMBER = glow('amber', 'ff9d1c', 9); GLASS = glass('glass')
MARBLE = marble('marble', '0c1012', 'b8a288'); WALNUT = wood('walnut', '5a4131', '291a13')

# ------------------------------------------------------------------ geometry
def obj(bm, m, smooth=False, parent=None):
    me = bpy.data.meshes.new('m'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('o', me); sc.collection.objects.link(o); me.materials.append(m)
    if smooth: me.shade_smooth() if hasattr(me, 'shade_smooth') else [setattr(p, 'use_smooth', True) for p in me.polygons]
    o.parent = parent; return o
def box(x0, x1, y0, y1, z0, z1, m, bev=.004, parent=None):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); s = [abs(x1-x0), abs(y1-y0), abs(z1-z0)]
    bmesh.ops.transform(bm, matrix=Matrix.Translation(((x0+x1)/2, (y0+y1)/2, (z0+z1)/2)) @ Matrix.Diagonal((*s, 1)), verts=bm.verts)
    if bev: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bev, min(s)*.45), segments=2, affect='EDGES', profile=.6)
    return obj(bm, m, False, parent)
def rod(a, b, r, m, seg=24, parent=None, r2=None):
    a, b = Vector(a), Vector(b); d = b-a; bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=d.length)
    bmesh.ops.transform(bm, matrix=Matrix.Translation((a+b)/2) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4(), verts=bm.verts); caps = [f for f in bm.faces if len(f.verts) > 4]
    for f in bm.faces: f.smooth = f not in caps
    return obj(bm, m, False, parent)
def ring(c, R, sec, m, axis='z', parent=None, seg=96):
    """Closed ring. sec: list of (radius offset, height) points."""
    bm = bmesh.new(); L = [[bm.verts.new(((R+a)*math.cos(i*2*math.pi/seg), (R+a)*math.sin(i*2*math.pi/seg), b)) for i in range(seg)] for a, b in sec]
    for k in range(len(sec)):
        for i in range(seg): bm.faces.new((L[k][i], L[k][(i+1) % seg], L[(k+1) % len(sec)][(i+1) % seg], L[(k+1) % len(sec)][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); M = Matrix.Translation(c) @ (Matrix.Rotation(math.pi/2, 4, 'X') if axis == 'y' else Matrix()); bmesh.ops.transform(bm, matrix=M, verts=bm.verts); return obj(bm, m, False, parent)
def tube(c, r, h, m, parent=None, seg=96):
    bm = bmesh.new(); L = [[bm.verts.new((c[0]+r*math.cos(i*2*math.pi/seg), c[1]+r*math.sin(i*2*math.pi/seg), c[2]+k*h)) for i in range(seg)] for k in (0, 1)]
    for i in range(seg): bm.faces.new((L[0][i], L[0][(i+1) % seg], L[1][(i+1) % seg], L[1][i])).smooth = True
    return obj(bm, m, False, parent)
def flutes(x0, x1, y, z0, z1, m, pitch=.11, depth=.045):
    bm = bmesh.new(); n = int(round((x1-x0)/pitch)); pts = []
    for i in range(n):
        for k in range(8): a = k/8*math.pi; pts.append((x0+(i+(1-math.cos(a))/2)*(x1-x0)/n, y-depth*math.sin(a)))
    pts.append((x1, y)); L = [[bm.verts.new((x, q, z)) for x, q in pts] for z in (z0, z1)]
    for i in range(len(pts)-1): bm.faces.new((L[0][i], L[0][i+1], L[1][i+1], L[1][i])).smooth = i % 8 != 7
    return obj(bm, m)
def text(s, x, y, z, size, m, font='wide', align='CENTER', depth=.004, parent=None):
    c = bpy.data.curves.new('t', 'FONT'); c.body = s; c.size = size; c.align_x = align; c.extrude = depth
    if FONTS: c.font = bpy.data.fonts.load(os.path.join(FONTS, font+'.ttf'), check_existing=True)
    o = bpy.data.objects.new('t', c); sc.collection.objects.link(o); o.rotation_euler = (math.pi/2, 0, 0); o.location = (x, y, z); c.materials.append(m); o.parent = parent; return o
def light(kind, loc, power, col='ffd9ae', size=(1, 1), aim=None, spread=math.pi, hide=True, parent=None):
    l = bpy.data.lights.new('l', kind); l.energy = power; l.color = rgb(col)
    if kind == 'AREA': l.shape = 'RECTANGLE'; l.size, l.size_y = size; l.spread = spread
    if kind == 'SPOT': l.spot_size = spread; l.spot_blend = .8; l.shadow_soft_size = size[0]
    o = bpy.data.objects.new('l', l); o.location = loc; sc.collection.objects.link(o); o.parent = parent; o.visible_camera = not hide
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = ((Vector(aim)-Vector(loc)) if aim else Vector((0, 0, -1))).to_track_quat('-Z', 'Y'); return o
def world(top, hor, k=1.):
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; t = w.node_tree; bg = t.nodes.get('Background') or t.nodes.new('ShaderNodeBackground'); g = t.nodes.new('ShaderNodeTexCoord'); s = t.nodes.new('ShaderNodeSeparateXYZ'); r = t.nodes.new('ShaderNodeValToRGB')
    r.color_ramp.elements[0].position = .0; r.color_ramp.elements[0].color = (*rgb(hor), 1); r.color_ramp.elements[1].position = .42; r.color_ramp.elements[1].color = (*rgb(top), 1)
    t.links.new(g.outputs['Generated'], s.inputs[0]); t.links.new(s.outputs[2], r.inputs[0]); t.links.new(r.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = k
def empty(loc=(0, 0, 0), parent=None):
    o = bpy.data.objects.new('e', None); o.location = loc; sc.collection.objects.link(o); o.parent = parent; return o
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.rotation_mode = 'QUATERNION'
def view(loc, at, lens=35, shift=0., f=2.8, focus=None, vshift=0.):
    d = Vector(at)-Vector(loc); cam.location = loc; cam.rotation_quaternion = d.to_track_quat('-Z', 'Y'); c = cam.data; c.lens = lens; c.shift_x = -shift; c.shift_y = vshift; c.dof.use_dof = f < 20; c.dof.aperture_fstop = f; c.dof.focus_distance = focus or d.length; c.clip_start = .02
def door_leaf(w, h, m=STEEL, parent=None, x=0, y=0, seam=1):
    g = empty((x, y, 0), parent); box(-w/2, w/2, -.02, .02, .006, h, m, .005, g); box(seam*w/2-.012*(seam > 0), seam*w/2+.012*(seam < 0), -.024, -.018, .006, h, DARK, .002, g); return g

def cabin(y0, w=1.7, d=1.6, h=2.42, back=None, side=STEEL, floor=None, lamp=LAMP, light_power=70, lightcol='ffe4c6', parent=None):
    """Lift interior behind an opening; y0 is the door line."""
    W = w/2; y1 = y0+d; box(-W, W, y0, y1, -.05, 0, floor or MARBLE, 0, parent); box(-W-.03, -W, y0, y1, 0, h, side, 0, parent); box(W, W+.03, y0, y1, 0, h, side, 0, parent); box(-W, W, y1, y1+.03, 0, h, back or WALNUT, 0, parent); box(-W, W, y0, y1, h, h+.04, BLACKM, 0, parent)
    for s in (-1, 1):
        for q in (.55, 1.08): box(s*W-s*.004, s*W-s*.001, y0+q-.004, y0+q+.004, 0, h, BLACKM, 0, parent)
        box(s*(W-.16)-.02, s*(W-.16)+.02, y0+.14, y1-.14, h-.012, h-.002, lamp, 0, parent)
    box(-W+.14, W-.14, y1-.18, y1-.14, h-.012, h-.002, lamp, 0, parent); box(-W+.14, W-.14, y0+.14, y0+.18, h-.012, h-.002, lamp, 0, parent)
    rod((-W+.12, y1-.07, .94), (W-.12, y1-.07, .94), .019, CHROME, parent=parent)
    for x in (-W+.3, W-.3): rod((x, y1-.07, .94), (x, y1, .94), .01, CHROME, parent=parent)
    box(-W+.02, W-.02, y1-.012, y1-.002, .02, .1, DARK, .002, parent)
    light('AREA', (0, (y0+y1)/2, h-.05), light_power, lightcol, (w-.4, d-.4), parent=parent)
def panel(x, y, z, parent=None, side=1):  # car operating panel
    box(x-.012, x+.012, y-.11, y+.11, z-.55, z+.55, BLACKM, .003, parent)
    for i in range(10): rod((x-side*.012, y-.035+.07*(i % 2), z-.3+.09*(i//2)), (x-side*.02, y-.035+.07*(i % 2), z-.3+.09*(i//2)), .017, AMBER if i == 7 else CHROME, 20, parent)
    box(x-side*.014, x-side*.013, y-.07, y+.07, z+.28, z+.42, INK, 0, parent)

# ------------------------------------------------------------------ shots: build once, then pose per frame (t from 0 to 1)
def doors():
    fl = metal('flute', '3d342b', .36, (200, 200, 1.5), .3); H = 3.5
    box(-9, 9, -9, .2, -.1, 0, MARBLE, 0)
    for x0, x1 in ((-7.04, -.92), (.92, 7.04)): flutes(x0, x1, .1, 0, H, fl)
    flutes(-.92, .92, .1, 2.62, H, fl)
    box(-9, 9, -9, .2, H, H+.1, INK, 0); box(-7, 7, -.24, -.18, H-.02, H-.005, LAMPS, 0)                       # grazing light above
    light('AREA', (0, -.32, H-.04), 330, 'ffc68a', (13, .1), (0, .1, 0), 2.4); light('AREA', (0, -7.6, 3.0), 150, 'cfe0ec', (5.5, .9), (0, .2, 1.2)); light('AREA', (3.6, -5.5, 2.6), 60, 'ffcf9a', (.6, 2.2), (0, .2, 1.1))
    for s in (-1, 1): box(s*.62, s*.92, -.1, .32, 0, 2.62, BRONZE, .006); box(s*.93, s*.945, -.075, -.065, 0, 2.63, LAMPS, 0)
    box(-.618, .618, -.1, .32, 2.2, 2.62, BRONZE, .006); box(-.945, .945, -.075, -.065, 2.63, 2.645, LAMPS, 0)
    box(-.27, .27, -.115, -.1, 2.3, 2.52, INK, .004); box(-.92, .92, -.12, .4, -.004, .006, STEELH, .001)
    text('R', .06, -.12, 2.335, .2, AMBER, 'dots', depth=.001); tri = bmesh.new(); tri.faces.new([tri.verts.new(v) for v in ((-.16, -.121, 2.47), (-.21, -.121, 2.37), (-.11, -.121, 2.37))]); obj(tri, AMBER)
    box(1.12, 1.2, .02, .06, 1.0, 1.3, BRONZE, .004); rod((1.16, .02, 1.15), (1.16, .012, 1.15), .017, AMBER)
    L, R = door_leaf(.62, 2.2, STEEL, None, -.31, .2, 1), door_leaf(.62, 2.2, STEEL, None, .31, .2, -1)
    lamp = glow('car', 'ffdcae', 14); mir = None
    cabin(.32, 1.75, 1.65, 2.45, DARK, WALNUT, marble('m2', '2a2b2a', 'c9b08c', .1, .6), lamp, 85); flutes(-.8, .8, 1.95, .1, 2.4, metal('champagne', 'a3978a', .3), .1, .03); panel(.86, .62, 1.28)
    for x in (3.6,): box(x-.3, x+.3, -.9, -.3, 0, .62, BRONZE, .01)
    world('0a1016', '141c22', .5)
    def pose(t):
        o = ease(.03, .52, t); L.location.x = -.31-.585*o; R.location.x = .31+.585*o
        a = ease(0, .62, t); b = ease(.52, 1.0, t); y = mix(mix(-6.6, -4.9, a), -.42, b)
        view((0, y, mix(1.32, 1.5, b)), (0, 2, mix(1.32, 1.5, b)), mix(32, 26, b), mix(.17, 0, ease(.5, .85, t)), 2.2, max(.9, -y+.2+b*1.6))
    return pose

def parts():
    world('04070a', '070c10', .25)
    box(-30, 30, -12, 30, -.02, 0, plain('floorp', '06090b', .24), 0)
    # finish: worn laminate on one side of a moving plane, new steel on the other
    n = N('panels'); n.set(Metallic=1., Anisotropic=.5); f = n.noise(n.coord((260, 260, 2.2)), 1, 3); wipe = n.new('Value'); g = n.new('NewGeometry'); s = n.new('SeparateXYZ'); n.link(g.outputs['Position'], s.inputs[0]); side = n.math('GREATER_THAN', s.outputs[0], wipe.outputs[0])
    old = n.ramp(n.noise(n.coord((3, 3, 3)), 1, 8, .7), [(.3, rgb('5d4c33')), (.65, rgb('a08d68'))]); mx = n.new('Mix', data_type='RGBA'); n.link(side, mx.inputs[0]); n.link(old, mx.inputs[6]); mx.inputs[7].default_value = (*rgb('b9bfc0'), 1); n.link(mx.outputs[2], n.b.inputs['Base Color']); n.link(side, n.b.inputs['Metallic']); n.link(n.math('SUBTRACT', n.math('ADD', n.math('MULTIPLY', f, .25), .62), n.math('MULTIPLY', side, .45)), n.b.inputs['Roughness']); P = n.m
    root = empty((0, 0, .32)); G = {}; W, D, H = .86, .8, 2.42
    def part(k, out): G[k] = (empty((0, 0, 0), root), Vector(out)); return G[k][0]
    p = part('floor', (0, 0, -.2)); box(-W, W, -D, D, -.05, 0, marble('m3', '14181a', 'c9b08c', .12, 1.1), .004, p); box(-W-.05, W+.05, -D-.05, D+.05, -.15, -.055, DARK, .008, p)
    for x in (-.5, .5): box(x-.05, x+.05, -D, D, -.24, -.155, BLACKM, .006, p)
    p = part('left', (-1.0, 0, 0)); [box(-W-.03, -W, -D+k*.535+.003, -D+(k+1)*.535-.003, 0, H, P, .004, p) for k in range(3)]; [box(-W-.075, -W-.03, y-.02, y+.02, .02, H-.02, DARK, .004, p) for y in (-.55, 0, .55)]
    p = part('right', (1.0, 0, 0)); [box(W, W+.03, -D+k*.535+.003, -D+(k+1)*.535-.003, 0, H, P, .004, p) for k in range(3)]; [box(W+.03, W+.075, y-.02, y+.02, .02, H-.02, DARK, .004, p) for y in (-.55, 0, .55)]
    p = part('back', (0, 1.35, 0)); [box(-W+k*.575+.003, -W+(k+1)*.575-.003, D, D+.03, 0, H, WALNUT if k == 1 else P, .004, p) for k in range(3)]; rod((-W+.12, D-.07, .94), (W-.12, D-.07, .94), .02, CHROME, parent=p); [rod((x, D-.07, .94), (x, D, .94), .011, CHROME, parent=p) for x in (-.5, .5)]
    p = part('front', (0, -.75, 0)); [box(x0, x1, -D-.03, -D, 0, H, P, .004, p) for x0, x1 in ((-W, -.55), (.55, W))]; box(-.547, .547, -D-.03, -D, 2.16, H, P, .004, p); box(-.2, .2, -D-.04, -D-.03, 2.21, 2.36, INK, .003, p); text('6', 0, -D-.043, 2.225, .13, AMBER, 'dots', depth=.001, parent=p)
    p = part('panel', (.62, -.5, .1)); panel(W-.02, -.45, 1.25, p)
    lamp = glow('lampp', 'ffdcae', 0); p = part('roof', (0, 0, .72)); box(-W, W, -D, D, H, H+.05, BLACKM, .006, p); [box(s*(W-.16)-.02, s*(W-.16)+.02, -D+.14, D-.14, H-.012, H-.002, lamp, 0, p) for s in (-1, 1)]; [box(-W+.14, W-.14, s*(D-.16)-.02, s*(D-.16)+.02, H-.012, H-.002, lamp, 0, p) for s in (-1, 1)]; inner = light('AREA', (0, 0, H-.05), 0, 'ffd9ae', (1.2, 1.1), parent=p)
    box(-.62, -.22, .1, .5, H+.05, H+.2, DARK, .01, p); ring((-.42, .3, H+.21), .12, [(0, 0), (.02, 0), (.02, .02), (0, .02)], CHROME, parent=p)
    p = part('operator', (0, -1.0, .62)); box(-.75, .75, -D-.16, -D-.05, H-.2, H-.02, DARK, .006, p); box(-.72, .72, -D-.19, -D-.16, H-.17, H-.13, STEELH, .003, p); [rod((x, -D-.2, H-.08), (x, -D-.15, H-.08), .055, CHROME, parent=p) for x in (-.6, .6)]; box(-.6, .6, -D-.19, -D-.17, H-.028, H-.022, RUBBER, 0, p); rod((.1, -D-.17, H+.06), (.42, -D-.17, H+.06), .07, BLACKM, parent=p)
    dl, dr = part('doorL', (-.25, -1.6, 0)), part('doorR', (.25, -1.6, 0)); [(box(-.27, .27, -.02, .02, 0, 2.15, P, .005, q), box(s*.27-.006, s*.27+.006, -.024, .02, 0, 2.15, DARK, .002, q)) for q, s in ((dl, 1), (dr, -1))]
    p = part('sling', (0, .25, 1.35)); box(-W-.28, W+.28, -.07, .07, H+.2, H+.36, BLACKM, .008, p); [box(s*(W+.16)-.05, s*(W+.16)+.05, -.08, .08, -.2, H+.2, BLACKM, .008, p) for s in (-1, 1)]; ring((0, 0, H+.46), .2, [(-.03, -.05), (0, -.05), (-.015, -.02), (0, 0), (-.015, .02), (0, .05), (-.03, .05), (-.12, .03), (-.12, -.03)], CHROME, 'y', p)
    [ring((s*(W+.16), y, H+.3), .06, [(-.03, -.025), (0, -.025), (0, .025), (-.03, .025)], RUBBER, 'y', p) for s in (-1, 1) for y in (-.12, .12)]
    rails = empty(); [(box(s*(W+.36)-.008, s*(W+.36)+.075, -.06, .06, 0, 5.6, STEEL, .003, rails) if False else (box(s*(W+.4)-.006, s*(W+.4)+.006, -.065, .065, 0, 5.6, STEEL, .002, rails), box(min(s*(W+.4), s*(W+.33)), max(s*(W+.4), s*(W+.33)), -.009, .009, 0, 5.6, CHROME, .002, rails))) for s in (-1, 1)]; [box(s*(W+.4)-.01, s*(W+.4)+.16, -.12, .12, z-.03, z+.03, DARK, .004, rails) for s in (-1, 1) for z in (.6, 2.2, 3.8, 5.2)]
    mach = empty(); box(-1.35, 1.35, -.18, .18, 0, .12, BLACKM, .008, mach); rod((-.05, 0, .52), (.62, 0, .52), .3, DARK, 48, mach); [ring((.05+i*.07, 0, .52), .3, [(0, -.012), (.03, -.012), (.03, .012), (0, .012)], BLACKM, parent=None) .__setattr__('hide_render', True) for i in range(0)]
    sheave = empty((-.3, 0, .52), mach); w = ring((0, 0, 0), .34, [(-.05, -.09), (0, -.09), (0, -.07), (-.02, -.05), (0, -.03), (-.02, -.01), (0, .01), (-.02, .03), (0, .05), (0, .09), (-.05, .09), (-.27, .05), (-.27, -.05)], BRONZE, 'z', sheave); w.rotation_euler = (0, math.pi/2, 0); box(-.75, -.6, -.14, .14, .12, .86, DARK, .01, mach); box(.62, .78, -.2, .2, .12, .9, DARK, .01, mach)
    ropes = [rod((x, 0, 0), (x, 0, 1), .007, STEEL, 8) for x in (-.045, -.015, .015, .045)]
    cw = empty((0, 1.25, 0)); [box(-.42, .42, -.07, .07, i*.135, i*.135+.125, DARK, .006, cw) for i in range(8)]; [box(s*.46-.02, s*.46+.02, -.08, .08, -.05, 1.35, BLACKM, .004, cw) for s in (-1, 1)]
    # glowing outline for the design stage
    line = N('line'); e, tr, ms = line.new('Emission'), line.new('BsdfTransparent'), line.new('MixShader'); e.inputs[0].default_value = (*rgb('9fd8e6'), 1); lp = e.inputs[1]; hgt = line.new('Value'); gg, ss = line.new('NewGeometry'), line.new('SeparateXYZ'); line.link(gg.outputs['Position'], ss.inputs[0]); line.link(line.math('LESS_THAN', ss.outputs[2], hgt.outputs[0]), ms.inputs[0]); line.link(tr.outputs[0], ms.inputs[1]); line.link(e.outputs[0], ms.inputs[2]); line.link(ms.outputs[0], line.out.inputs[0])
    wires = empty((0, 0, .32)); E = []
    def frame(x0, x1, y0, y1, z0, z1):
        V = [Vector((x, y, z)) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
        for i in range(8):
            for j in range(i+1, 8):
                if sum(abs(V[i][k]-V[j][k]) > 1e-6 for k in range(3)) == 1: E.append(rod(V[i], V[j], .0045, line.m, 6, wires))
    frame(-W, W, -D, D, 0, H); frame(-W-.05, W+.05, -D-.05, D+.05, -.15, -.05); frame(-.55, 0, -D-.03, -D, 0, 2.15); frame(0, .55, -D-.03, -D, 0, 2.15); frame(-W-.28, W+.28, -.07, .07, H+.2, H+.36); frame(-.62, -.22, .1, .5, H+.05, H+.2); [frame(s*(W+.4)-.06, s*(W+.4)+.06, -.06, .06, -.3, 4.6) for s in (-1, 1)]; frame(W-.06, W-.03, -.56, -.34, .7, 1.8); [E.append(rod((-.53, D, z), (.53, D, z), .0045, line.m, 6, wires)) for z in (.94,)]
    scan = ring((0, 0, 0), 1.75, [(0, -.006), (.012, -.006), (.012, .006), (0, .006)], glow('scan', 'ffa02a', 26)); blade = box(-.004, .004, -1.25, 1.25, 0, 3.1, glow('blade', 'ffb861', 4), 0)
    key = light('AREA', (-5.2, -3.6, 4.4), 900, 'cfe6f5', (1.4, 6), (0, 0, 1.6)); rim = light('AREA', (9.5, 4.2, 5.4), 3000, 'ffb978', (1.4, 5), (0, 0, 1.6)); top = light('AREA', (0, .8, 8), 620, 'dbeaf2', (4, .8), (0, 0, 1)); fill = light('AREA', (2.5, -9, 3.2), 330, '9fc0d4', (5, 3), (0, 0, 1.8))
    back = N('haze'); bc = back.new('TexCoord'); bg = back.new('TexGradient', gradient_type='SPHERICAL'); bmp = back.new('Mapping'); bmp.inputs['Scale'].default_value = (.085, 1, .15); bmp.inputs['Location'].default_value = (0, 0, -.42); back.link(bc.outputs['Object'], bmp.inputs[0]); back.link(bmp.outputs[0], bg.inputs[0]); be = back.new('Emission'); be.inputs[0].default_value = (*rgb('4f7f92'), 1); back.link(back.math('MULTIPLY', back.math('POWER', bg.outputs[1], 1.6), .42), be.inputs[1]); back.link(be.outputs[0], back.out.inputs[0]); wallb = box(-40, 40, -.05, .05, -1, 24, back.m, 0); wallb.location = (0, 12, 0)
    seen = [o for k in G for o in G[k][0].children_recursive]
    anchors = dict(operator=('operator', (.75, -D-.12, H-.05)), roof=('roof', (W, -D, H)), panel=('panel', (W-.02, -.45, 1.7)), doors=('doorL', (-.27, 0, 1.5)), floor=('floor', (-W, -D, -.05)), sling=('sling', (-W-.28, 0, H+.28)))
    def pose(t):
        # 0-.18 design, .18-.42 supply, .42-.6 install, .6-.8 modernise, .8-1 maintain
        draw = ease(-.05, .13, t); solid = ease(.15, .24, t); k = ease(.17, .32, t)*(1-ease(.42, .57, t)); run = ease(.82, .95, t); half = ease(.61, .67, t)*(1-ease(.75, .81, t))
        hgt.outputs[0].default_value = mix(.05, 6, draw); lp.default_value = 7*(1-ease(.17, .3, t)); [setattr(o, 'hide_render', t > .3) for o in E]; [setattr(o, 'hide_render', t < .165) for o in seen]
        root.location.z = mix(.32, .5, ease(.42, .6, t))+run*.55; opened = run*.9
        for q, (o, v) in G.items(): o.location = v*k
        G['doorL'][0].location += Vector((-.275-.5*opened, -D-.055, 0)); G['doorR'][0].location += Vector((.275+.5*opened, -D-.055, 0))
        on = ease(.5, .62, t); power(lamp, 12*solid*mix(.35, 1, on)); inner.data.energy = 48*solid*mix(.3, 1, on)
        r = ease(.4, .56, t); rails.scale.z = max(.001, r); [setattr(o, 'hide_render', r < .01) for o in rails.children]; m = ease(.46, .6, t); mach.location = (0, 0, mix(7.4, 4.75, m)); cw.location.z = mix(5, 2.6, m)-run*.55; cw.location.y = 1.25; sheave.rotation_euler.x = -run*2.2
        for o in mach.children_recursive+cw.children_recursive: o.hide_render = m < .02
        base = root.location.z+H+.6
        for o in ropes: o.scale.z = max(.01, 5.2-base); o.location.z = base; o.hide_render = m < .97
        wipe.outputs[0].default_value = mix(-1.4, .0, half); blade.hide_render = half < .02; blade.location = (wipe.outputs[0].default_value, 0, root.location.z-.1); s2 = ease(.84, 1.0, t); scan.hide_render = run < .05; scan.location.z = mix(.3, 3.2, s2)
        fade = mix(.12, 1, solid); key.data.energy = 900*fade; rim.data.energy = 3000*fade; top.data.energy = 620*fade; fill.data.energy = 330*fade
        a = math.radians(mix(-34, 24, t)); d = mix(9.6, 12.2, ease(.12, .3, t)); view((math.sin(a)*d, -math.cos(a)*d, mix(1.5, 3.0, ease(.1, .5, t))), (0, 0, mix(1.55, 1.85, ease(.1, .3, t))+1.0*m), 39, .16, 4, d-.6)
        bpy.context.view_layer.update(); out = {}
        for name, (q, at) in anchors.items(): v = world_to_camera_view(sc, cam, G[q][0].matrix_world @ Vector(at)); out[name] = [round(v.x, 4), round(1-v.y, 4)]
        return out
    return pose

def windows(name, sx=2.4, sz=3.3, lit=.55, strength=3.2, dark='0a1015'):
    n = N(name).set(Base_Color=rgb(dark), Roughness=.25); c = n.new('NewGeometry'); s = n.new('SeparateXYZ'); n.link(c.outputs['Position'], s.inputs[0]); u = n.math('DIVIDE', n.math('ADD', s.outputs[0], n.math('MULTIPLY', s.outputs[1], 1.07)), sx); v = n.math('DIVIDE', s.outputs[2], sz)
    cell = n.new('CombineXYZ'); n.link(n.math('FLOOR', u), cell.inputs[0]); n.link(n.math('FLOOR', v), cell.inputs[1]); w = n.new('TexWhiteNoise', noise_dimensions='3D'); n.link(cell.outputs[0], w.inputs['Vector'])
    fu, fv = n.math('FRACT', u), n.math('FRACT', v); inside = n.math('MULTIPLY', n.math('MULTIPLY', n.math('GREATER_THAN', fu, .14), n.math('LESS_THAN', fu, .86)), n.math('MULTIPLY', n.math('GREATER_THAN', fv, .2), n.math('LESS_THAN', fv, .82)))
    on = n.math('MULTIPLY', inside, n.math('GREATER_THAN', w.outputs[0], 1-lit)); col = n.ramp(w.outputs[0], [(1-lit, rgb('ffb469')), (1-lit*.45, rgb('ffd9a8')), (1-lit*.15, rgb('bfe0ff')), (1, rgb('ffc27d'))]); n.link(col, n.b.inputs['Emission Color']); n.link(n.math('MULTIPLY', on, n.math('MULTIPLY', w.outputs[0], strength)), n.b.inputs['Emission Strength']); return n.m
def skyline(m, count=260, near=70, far=420, span=1.25, zlow=-60, hmax=95):
    bm = bmesh.new()
    for _ in range(count):
        a = random.uniform(-span, span); r = mix(near, far, random.random()**.7); w, d = random.uniform(9, 24), random.uniform(9, 24); hh = random.uniform(14, 40)+random.random()**4*hmax
        bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation((math.sin(a)*r, math.cos(a)*r, zlow+hh/2)) @ Matrix.Diagonal((w, d, hh, 1)))
    obj(bm, m); box(-900, 900, -100, 900, zlow-1, zlow, plain('land', '06090c', .5), 0)

def tower():
    world('0b1a30', '7a5a58', .6); skyline(windows('city', 1.5, 3.3, .22, 3), 420, 130, 680, 1.25, -70, 130); FH = 4.0
    fac = windows('rooms', 1.6, FH, .62, 1.6, '0b1216')
    # building face on the right, glass shaft on its corner
    for k in range(-4, 6):
        z = k*FH; box(1.35, 14, .1, 9, z-.32, z, plain('slab', '1a2125', .35), .01); box(1.35, 14, .2, .24, z, z+FH-.32, GLASS, 0); box(1.5, 14, 4.2, 4.3, z, z+FH-.32, stone('room', 'b08b62', '6d4c30', .6) if k % 2 else plain('room2', '86705a', .7), 0); box(2, 13, 1.2, 1.26, z+FH-.36, z+FH-.33, LAMPS, 0); light('AREA', (6, 2, z+FH-.5), 260 if k % 3 else 90, 'ffd2a0', (9, 3))
        for x in range(10): box(1.35+x*1.45-.03, 1.35+x*1.45+.03, .08, .26, z, z+FH-.32, BLACKM, .004)
        ringz = z-.16; [box(-1.12, 1.35, y-.05, y+.05, ringz-.06, ringz+.06, BLACKM, .008) for y in (-1.1, 1.1)]; box(-1.17, -1.07, -1.1, 1.1, ringz-.06, ringz+.06, BLACKM, .008); box(-1.05, 1.2, -1.05, -1.04, ringz+.075, ringz+.085, LAMPS, 0)
    for x, y in ((-1.12, -1.1), (-1.12, 1.1), (1.25, -1.1), (1.25, 1.1)): box(x-.055, x+.055, y-.055, y+.055, -16, 22, BLACKM, .008)
    box(-1.12, 1.25, -1.1, -1.09, -16, 22, GLASS, 0); box(-1.125, -1.115, -1.1, 1.1, -16, 22, GLASS, 0)
    for y in (-.75, .75): box(1.0, 1.07, y-.02, y+.02, -16, 22, CHROME, .003)
    car = empty(); W, D, H = .82, .84, 2.45; box(-W, W, -D, D, -.12, 0, marble('m5', 'b9ad9c', '6b5a45', .14, .8), .01, car); box(-W-.03, W+.03, -D-.03, D+.03, -.2, -.12, BRONZE, .01, car); box(-W-.03, W+.03, -D-.03, D+.03, H, H+.14, BRONZE, .01, car); box(-W+.05, W-.05, -D+.05, D-.05, H-.01, H, BLACKM, 0, car); lamp = glow('tl', 'ffdcae', 16)
    for s in (-1, 1): box(s*(W-.1)-.02, s*(W-.1)+.02, -D+.1, D-.1, H-.02, H-.01, lamp, 0, car); box(-W+.1, W-.1, s*(D-.1)-.02, s*(D-.1)+.02, H-.02, H-.01, lamp, 0, car)
    box(-W, W, -D-.01, -D, 0, H, GLASS, 0, car); box(-W-.01, -W, -D, D, 0, H, GLASS, 0, car); [rod((x, y, 0), (x, y, H), .022, BRONZE, parent=car) for x in (-W, W) for y in (-D, D)]; rod((-W+.08, -D+.07, .95), (W-.1, -D+.07, .95), .018, CHROME, parent=car); rod((-W+.07, -D+.08, .95), (-W+.07, D-.1, .95), .018, CHROME, parent=car); box(W-.02, W, -D, -.5, 0, H, WALNUT, 0, car); box(W-.02, W, .5, D, 0, H, WALNUT, 0, car); [box(W-.012, W, a, b, 0, H, metal('cardoor', 'b7a894', .3), .003, car) for a, b in ((-.497, -.002), (.002, .497))]; box(-W+.02, W-.02, D-.02, D-.01, 0, .95, WALNUT, 0, car); panel(W-.03, -.66, 1.3, car); light('AREA', (0, 0, H-.05), 190, 'ffdcb4', (1.3, 1.3), parent=car); light('AREA', (0, 0, -.24), 60, 'ffb978', (1.2, 1.2), parent=car); [rod((x, 0, H+.14), (x, 0, H+26), .008, STEEL, 8, car) for x in (-.06, -.02, .02, .06)]
    light('AREA', (-9, -8, 9), 1300, '9cc4ee', (5, 5), (0, 0, 2)); light('AREA', (-7, 4, 3), 500, '7fa8dc', (.8, 9), (0, 0, 2))
    def pose(t):
        z = mix(5.2, -1.6, ease(-.25, 1.25, t)); car.location.z = z; a = math.radians(mix(-36, -20, t)); d = mix(9.2, 8.0, t); view((math.sin(a)*d, -math.cos(a)*d, z+mix(.3, 1.9, t)), (0, 0, z+1.25), 38, .17, .3, d-.3)
    return pose

def home():
    world('2b3a58', 'c99a80', .8); tr = stone('trav', 'cfc3b0', '9c8c76', .5, 5); fl = wood('oakf', '6f563e', '3f2d20', .2, (1.2, 16, 16)); H = 6.2
    box(-9, 9, -7, 6, -.1, 0, fl, 0); box(-9, -4.4, 5, 5.3, 0, H, tr, 0); box(-1.2, 9, 5, 5.3, 0, H, tr, 0); box(-4.4, -1.2, 5, 5.3, 5.2, H, tr, 0)                       # opening for the tall window
    for x in (-4.4, -2.8, -1.2): box(x-.03, x+.03, 5.05, 5.15, 0, 5.2, BLACKM, .004)
    box(-4.4, -1.2, 5.08, 5.12, 2.6, 2.65, BLACKM, .003); box(-9, 9, -7, 6, H, H+.1, plain('ceil', '6a5a48', .8), 0); box(9, 9.2, -7, 6, 0, H, tr, 0); box(-9.2, -9, -7, 6, 0, H, tr, 0)
    box(1.35, 9, .2, 6, 2.86, 3.14, plain('slabh', 'b7a48a', .6), .01); box(1.35, 9, .19, .2, 2.84, 2.86, LAMPS, 0); box(1.45, 9, .24, .26, 3.14, 4.1, GLASS, 0); box(1.4, 9, .22, .28, 4.1, 4.14, BRONZE, .004)
    R = .82; [ring((0, 0, z), R, [(-.02, -.05), (.045, -.05), (.045, .05), (-.02, .05)], BRONZE) for z in (.05, 3.0, 6.05)]; tube((0, 0, 0), R, H, GLASS); [rod((R*math.cos(a), R*math.sin(a), 0), (R*math.cos(a), R*math.sin(a), H), .022, BRONZE) for a in (.7, 2.45, 3.85, 5.6)]; ring((0, 0, .012), R+.12, [(0, 0), (.03, 0), (.03, .012), (0, .012)], LAMPS)
    car = empty(); rod((0, 0, 0), (0, 0, .07), R-.07, WALNUT, 64, car); rod((0, 0, -.1), (0, 0, 0), R-.05, BRONZE, 64, car); rod((0, 0, 2.25), (0, 0, 2.42), R-.05, BRONZE, 64, car); lamp = glow('hl', 'ffd9a6', 15); ring((0, 0, 2.235), R-.2, [(0, 0), (.05, 0), (.05, .012), (0, .012)], lamp, parent=car); light('AREA', (0, 0, 2.2), 48, 'ffd2a0', (1, 1), parent=car); bw = bmesh.new(); L = [[bw.verts.new(((R-.08)*math.cos(math.radians(40+i*5)), (R-.08)*math.sin(math.radians(40+i*5)), .07+q*2.18)) for i in range(21)] for q in (0, 1)]; [setattr(bw.faces.new((L[0][i], L[0][i+1], L[1][i+1], L[1][i])), 'smooth', True) for i in range(20)]; obj(bw, WALNUT, parent=car); ring((0, 0, .95), R-.12, [(-.014, -.014), (.014, -.014), (.014, .014), (-.014, .014)], CHROME, parent=car)
    # sitting corner
    cl = N('boucle').set(Base_Color=rgb('b9a68c'), Roughness=.95); cl.bump(cl.noise(cl.coord(), 60, 4), .9, .02); box(-5.2, -2.6, 1.8, 2.9, .12, .44, cl.m, .1); box(-5.2, -2.6, 2.65, 2.98, .3, .86, cl.m, .12); box(-5.4, -5.05, 1.8, 2.95, .12, .64, cl.m, .1); box(-2.75, -2.4, 1.8, 2.95, .12, .64, cl.m, .1); rod((-3.6, .75, .28), (-3.6, .75, .33), .55, WALNUT, 64); rod((-3.6, .75, 0), (-3.6, .75, .28), .2, BLACKM, 40); box(-6, -1.7, -.3, 3.1, 0, .018, plain('rugh', '6f6353', .97), .004)
    rod((-5.7, 3.3, 0), (-5.7, 3.3, 1.55), .012, BRONZE); rod((-5.7, 3.3, 1.5), (-5.7, 3.3, 1.82), .24, glow('shade', 'ffca8c', 3.2), 48, r2=.16); light('POINT', (-5.7, 3.3, 1.4), 40, 'ffc185', (.1, .1))
    for x in (4.2, 6.4): box(x-.5, x+.5, 4.93, 4.99, .7, 2.2, plain('art', '2c3a3c' if x < 5 else '8a4d33', .7), .01); light('AREA', (x, 4.4, 2.7), 14, 'ffcf9a', (.8, .1), (x, 5, 1.4))
    light('AREA', (-2.8, 9, 5.2), 900, 'ffc59c', (4, 4), (-1, 0, .6)); light('AREA', (3.5, 4.4, 2.8), 70, 'ffdcb6', (4, .2), (3.5, 5, 0)); light('AREA', (-2, -5, 6), 190, 'dfe8f2', (5, 3), (-1, 2, 0)); light('AREA', (4, 4.6, 6.0), 110, 'ffdcb6', (6, .2), (4, 5.0, 3)); light('AREA', (-6.8, 4.6, 6.0), 90, 'ffdcb6', (4, .2), (-6.8, 5.0, 2))
    def pose(t):
        car.location.z = mix(3.05, .07, ease(-.05, .95, t)); a = math.radians(mix(17, 6, t)); d = mix(9.4, 7.9, t); view((math.sin(a)*d, -math.cos(a)*d, mix(2.5, 1.45, ease(0, 1, t))), (0, 0, mix(2.45, 1.65, ease(0, 1, t))), 34, .16, 2.0, d-.6)
    return pose

def hospital():
    world('0a1114', '0e181c', .4); wl = plain('wallw', 'b9c8c6', .5); vin = N('vinyl').set(Base_Color=rgb('5c7273'), Coat_Weight=.6, Coat_Roughness=.06); vin.link(vin.ramp(vin.noise(vin.coord(), 5, 6), [(.3, .14), (.7, .24)]), vin.b.inputs['Roughness']); H = 3.0
    box(-12, 7, -9, .3, -.1, 0, vin.m, 0); box(-12, 7, -9, .3, H, H+.1, plain('cw', '8a9a99', .7), 0); w2 = .98
    for x0, x1 in ((-12, -w2-.14), (w2+.14, 7)):
        box(x0, x1, .0, .3, 0, H, wl, 0); box(x0, x1, -.012, 0, 0, 1.12, plain('dado', '1f4a4c', .35), .003); rod((x0, -.09, .95), (x1, -.09, .95), .024, WALNUT); box(x0, x1, -.02, -.012, 1.14, 1.155, glow('mint', '9ff0dc', 3.4), 0)
    box(-w2-.14, w2+.14, 0, .3, 2.36, H, wl, 0); [box(s*w2-(.14 if s < 0 else 0), s*w2+(.14 if s > 0 else 0), -.03, .3, 0, 2.46, STEEL, .005) for s in (-1, 1)]; box(-w2+.002, w2-.002, -.03, .3, 2.3, 2.46, STEELH, .005); box(-.24, .24, -.04, -.028, 2.55, 2.75, INK, .003); text('3', 0, -.044, 2.575, .17, AMBER, 'dots', depth=.001)
    for x in range(-11, 7, 3): box(x-.05, x+.05, -8, -.8, H-.012, H-.002, COOL, 0)
    light('AREA', (1, -3, H-.05), 60, 'dff2f5', (7, 5)); dA, dB = door_leaf(1.0, 2.3, STEEL, None, -.49, .12, 1), door_leaf(1.0, 2.3, STEEL, None, .49, .19, 1)
    lamp = glow('hc', 'eaf7ff', 13); cabin(.3, 2.0, 2.9, 2.5, STEEL, STEEL, vin.m, lamp, 150, 'e4f4fb'); panel(.99, .75, 1.3)
    bed = empty(); lin = N('linen').set(Base_Color=rgb('dfe6e6'), Roughness=.9, Sheen_Weight=.4); lin.bump(lin.noise(lin.coord((2.2, 1.3, 2)), 2.4, 5, .5, .8), .55, .05); teal = N('blanket').set(Base_Color=rgb('2b6b6d'), Roughness=.92, Sheen_Weight=.5); teal.bump(teal.noise(teal.coord((2, 1.4, 2)), 2.8, 6, .55, 1.1), .6, .06); wht = plain('bedw', 'd9dfde', .3)
    box(-.46, .46, -1.0, 1.0, .42, .5, wht, .02, bed); box(-.45, .45, -.98, .98, .5, .68, lin.m, .05, bed); box(-.485, .485, -.96, .3, .6, .74, teal.m, .05, bed); box(-.3, .3, .55, .93, .68, .82, lin.m, .06, bed); [box(-.47, .47, y-.02, y+.02, .5, z, wht, .02, bed) for y, z in ((-1.03, .88), (1.03, 1.1))]; [rod((s*.36, -1.055, .7), (s*.12, -1.055, .7), .012, CHROME, parent=bed) for s in (-1, 1)]
    for sx in (-.38, .38):
        for sy in (-.85, .85): rod((sx, sy, .12), (sx, sy, .42), .025, CHROME, parent=bed); rod((sx-.025, sy, .07), (sx+.025, sy, .07), .07, RUBBER, parent=bed); rod((sx-.03, sy, .07), (sx+.03, sy, .07), .03, CHROME, parent=bed)
        for z in (.86, .98): rod((sx*1.28, -.45, z), (sx*1.28, .5, z), .011, CHROME, parent=bed)
        for y in (-.45, .02, .5): rod((sx*1.28, y, .55), (sx*1.28, y, .98), .011, CHROME, parent=bed)
    rod((.52, .95, .4), (.52, .95, 2.0), .011, CHROME, parent=bed); rod((.4, .95, 2.0), (.64, .95, 2.0), .009, CHROME, parent=bed); box(.58, .68, .93, .97, 1.68, 1.95, glass('bag', 'd9f2f2', .2), .015, bed)
    def pose(t):
        o = ease(0, .55, t); dA.location.x = mix(-.49, -1.47-.98, o); dB.location.x = mix(.49, -1.45, o); bed.location = (0, mix(1.85, .35, ease(.3, 1.05, t)), 0); d = mix(6.4, 5.2, t); x = mix(-1.5, -.9, t); view((x, -d, mix(1.15, 1.3, t)), (0, 0, 1.28), 31, .16, 2.4, d+.2)
    return pose

def goods():
    world('07090b', '0b0f12', .3); con = concrete('con', '6d6f6c'); H = 5.2; cf = concrete('conf', '55585a', .5)
    box(-12, 9, -9, .4, -.1, 0, cf, 0); w2, dh = 1.55, 2.7
    for x0, x1 in ((-12, -w2-.22), (w2+.22, 9)): box(x0, x1, 0, .4, 0, H, con, 0)
    box(-w2-.22, w2+.22, 0, .4, dh+.2, H, con, 0); box(-12, 9, -9, .4, H, H+.1, plain('cdark', '15181a', .9), 0)
    hz = N('hazard').set(Roughness=.5); co = hz.new('TexCoord'); sp = hz.new('SeparateXYZ'); hz.link(co.outputs['Object'], sp.inputs[0]); hz.link(hz.ramp(hz.math('FRACT', hz.math('MULTIPLY', hz.math('ADD', sp.outputs[0], sp.outputs[2]), 3.2)), [(.49, rgb('d99a12')), (.51, rgb('111314'))]), hz.b.inputs['Base Color'])
    [box(s*w2-(.22 if s < 0 else 0), s*w2+(.22 if s > 0 else 0), -.08, .4, 0, dh+.22, DARK, .008) for s in (-1, 1)]; box(-w2, w2, -.08, .4, dh, dh+.22, DARK, .008); [box(s*(w2+.11)-.07, s*(w2+.11)+.07, -.09, -.078, .02, 1.2, hz.m, 0) for s in (-1, 1)]; box(-.3, .3, -.1, -.08, dh+.28, dh+.5, INK, .004); text('2', 0, -.105, dh+.3, .19, AMBER, 'dots', depth=.001)
    up, dn = empty(), empty()
    for g, z0, z1 in ((up, dh/2, dh), (dn, 0, dh/2)):
        box(-w2, w2, .1, .15, z0+.004, z1-.004, STEELH, .004, g); [box(-w2, w2, .06, .1, z-.035, z+.035, DARK, .006, g) for z in (z0+.08, (z0+z1)/2, z1-.08)]; [box(x-.03, x+.03, .065, .1, z0, z1, DARK, .006, g) for x in (-1, 0, 1)]
    box(-w2, w2, .055, .1, dh/2-.02, dh/2+.05, hz.m, 0, up)
    lamp = glow('gl', 'fff0d8', 15); box(-1.7, 1.7, .4, 3.6, -.05, 0, STEELH, 0); [box(s*1.7-.03, s*1.7+.03, .4, 3.6, 0, 3, DARK, 0) for s in (-1, 1)]; box(-1.7, 1.7, 3.6, 3.65, 0, 3, STEELH, 0); [box(-1.7, 1.7, 3.55, 3.6, z-.08, z+.08, WALNUT, .01) for z in (.4, 1.0)]; box(-1.7, 1.7, .4, 3.6, 3, 3.05, BLACKM, 0); [box(x-.06, x+.06, .7, 3.3, 2.97, 2.995, lamp, 0) for x in (-.9, .9)]; light('AREA', (0, 2, 2.9), 260, 'ffe6c4', (2.8, 2.6))
    crate = wood('crate', 'a5794a', '6b4726', .7, (2, 14, 14)); card = plain('card', '9c7348', .85)
    def pallet(x, y, g=None, tall=1):
        [box(x-.6, x+.6, y-.4+k*.2-.045, y-.4+k*.2+.045, .12, .14, crate, .003, g) for k in range(5)]; [box(x+q-.05, x+q+.05, y-.45, y+.45, 0, .12, crate, .004, g) for q in (-.55, 0, .55)]
        for k in range(tall):
            z = .145+k*.55
            for q in (-.29, .29): jx = random.uniform(-.015, .015); box(x+q-.28+jx, x+q+.28+jx, y-.4, y+.4, z, z+.54, card, .006, g); box(x+q-.03+jx, x+q+.03+jx, y-.402, y+.402, z-.001, z+.542, plain('tape', 'c7a878', .35), 0, g)
        [box(x-.585, x+.585, y+q-.012, y+q+.012, .13, .145+tall*.55+.003, RUBBER, 0, g) for q in (-.2, .2)]
    load = empty(); pallet(0, 0, load, 3); pallet(-3.4, -.9, None, 2); pallet(3.3, -.75, None, 3); pallet(4.75, -.8, None, 2); yel = plain('yel', 'c98a0c', .35)
    [box(s*.2-.08, s*.2+.08, -1.35, .5, .04, .11, yel, .01, load) for s in (-1, 1)]; box(-.3, .3, -1.65, -1.32, .06, .62, yel, .03, load); rod((0, -1.6, .6), (0, -1.95, 1.2), .022, BLACKM, parent=load); rod((-.16, -1.96, 1.22), (.16, -1.96, 1.22), .024, RUBBER, parent=load)
    for y in (-2.5, -5.5): box(-6, 6, y-.05, y+.05, H-.5, H-.47, glow('tubeg', 'dcecf5', 3), 0)
    light('AREA', (-6, -4, 4.6), 130, 'a9cbe2', (3, 1), (-1, 0, .6)); light('AREA', (6, -3, 4.4), 90, 'ffbe82', (2, 1), (2, 0, .6)); [box(a, b, -.012, 0, 1.3, 1.36, plain('stripe', 'c98a0c', .6), 0) for a, b in ((-12, -1.78), (1.78, 9))]
    def pose(t):
        o = ease(0, .58, t); up.location.z = 1.33*o; dn.location.z = -1.36*o; load.location = (0, mix(2.3, 1.25, ease(.35, 1.1, t)), 0); d = mix(7.6, 6.2, t); view((mix(1.2, .5, t), -d, mix(.85, 1.1, t)), (0, 0, 1.55), 29, .16, 2.4, d+.2)
    return pose

def escalator():
    world('080c10', '10181f', .4); ang = math.radians(30); P, RISE = .4, .4*math.tan(ang); N_ = 46; ribs = metal('ribs', 'aab0b2', .36, (3, 200, 200)); H = 14
    def zat(y):  # flat at the comb plate, then a smooth climb at 30 degrees
        r = .95; k = math.tan(ang); return 0 if y < 0 else k*y*y/(2*r) if y < r else k*(y-r/2)
    st = bmesh.new(); w = .5; g = .0125; n = int(2*w/g)
    for i in range(n):  # ribbed tread and riser, one mesh reused for every step
        x = -w+i*g; zt = 0 if i % 2 else -.011
        q = [(x, 0, zt), (x+g, 0, zt), (x+g, P, zt), (x, P, zt)]; st.faces.new([st.verts.new(v) for v in q]); yr = 0 if i % 2 else .009
        st.faces.new([st.verts.new(v) for v in ((x, yr, -.34), (x+g, yr, -.34), (x+g, yr, zt), (x, yr, zt))])
        if i: x0 = x; st.faces.new([st.verts.new(v) for v in ((x0, 0, 0), (x0, P, 0), (x0, P, -.011), (x0, 0, -.011))])
    me = bpy.data.meshes.new('step'); st.to_mesh(me); st.free(); me.materials.append(ribs); yl = plain('yl', 'e0a200', .42); steps = []
    for i in range(N_):
        o = bpy.data.objects.new('s', me); sc.collection.objects.link(o); steps.append(o); box(-w, w, -.004, .028, -.004, .0025, yl, 0, o); [box(s*w-(.03 if s > 0 else 0), s*w+(.03 if s < 0 else 0), 0, P, -.004, .0025, yl, 0, o) for s in (-1, 1)]
    ys = [-3+i*.12 for i in range(170)]
    def strip(x0, x1, a, b, m):  # vertical band following the climb
        bm = bmesh.new(); L = [[bm.verts.new((x, y, zat(y)+q)) for y in ys] for x, q in ((x0, a), (x0, b), (x1, b), (x1, a))]
        for k in range(4):
            for i in range(len(ys)-1): bm.faces.new((L[k][i], L[k][i+1], L[(k+1) % 4][i+1], L[(k+1) % 4][i])).smooth = True
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); obj(bm, m)
    led = glow('led', 'ffcf98', 9)
    for off in (0, -2.05):
        for s in (-1, 1): strip(off+s*.52, off+s*.535, -.4, .16, STEELH); strip(off+s*.535, off+s*.70, .15, .17, STEELH); strip(off+s*.612, off+s*.622, .17, .95, GLASS); strip(off+s*.575, off+s*.66, .97, 1.03, RUBBER); strip(off+s*.60, off+s*.634, .94, .972, CHROME); strip(off+s*.519, off+s*.5195, .06, .085, led)
        if off:
            for i in range(N_-4): o = bpy.data.objects.new('s2', me); sc.collection.objects.link(o); y = i*P; o.location = (off, y, zat(y+P*.5)); box(-w, w, -.004, .028, -.004, .0025, yl, 0, o)
        else: box(-.52, .52, -3, -.02, -.02, .003, STEELH, .002)
    strip(-1.36, -.70, .1, .165, DARK); strip(.70, 9, -.3, .165, plain('clad', '23292c', .3)); strip(-9, -2.75, -.3, .165, plain('clad2', '23292c', .3)); box(-14, 14, -9, -.2, -.1, -.002, MARBLE, 0)
    top = zat(17); box(-14, 14, 17, 30, top-.5, top, MARBLE, 0); box(-14, 14, 26, 26.3, top, top+7, stone('far', '8a7358', '4a3a2a', .5), 0)
    for i in range(13): y = 1+i*1.9; box(-5.5, 5.5, y-.045, y+.045, zat(y)*.8+5.6, zat(y)*.8+5.68, COOL if i % 4 == 1 else LAMPS, 0)      # ceiling blades of light
    for s in (-1, 1): bm = bmesh.new(); V = [bm.verts.new((s*6, y, z)) for y, z in ((-9, -1), (30, 8), (30, 24), (-9, 9))]; bm.faces.new(V); obj(bm, metal('sidew', '4a3c2f', .4, (200, 3, 200)))
    light('AREA', (0, 7, 9.5), 1000, 'ffe2c2', (8, 12)); light('AREA', (0, 23, top+6), 2600, 'ffd2a2', (12, 3), (0, 26, top+1)); light('AREA', (-1, -4.5, 4.4), 330, 'cfe2f0', (4, 2), (0, 2.5, .8)); light('AREA', (0, 1.6, 4.6), 160, 'fff0dc', (2.6, 3), (0, 2.2, 0))
    def pose(t):
        for i, o in enumerate(steps): y = -1.2+i*P+(t*4 % 1)*P; o.location = (0, y, zat(y+P*.5)); o.hide_render = y < -.4
        view((mix(.05, -.05, t), mix(-2.5, -1.75, t), mix(1.02, 1.28, t)), (0, 5, 2.95), 26, .15, 2.8, 3.2)
    return pose

def shaft():
    world('030506', '030506', .1); con = concrete('sc', '5b5f60'); S = 1.5; G = 5.2; n = 7; top = 3.6; depth = n*G+8; wall = [(-S-.3, -S, -S, S), (S, S+.3, -S, S), (-S, S, S, S+.3), (-S, S, -S-.3, -S)]
    for k in range(n+3):
        z1 = top+4-k*G; z0 = z1-G+.02
        for i, (x0, x1, y0, y1) in enumerate(wall):
            if i == 1:   # landing side: door opening with light spilling through
                box(x0, x1, y0, -.62, z0, z1, con, 0); box(x0, x1, .62, y1, z0, z1, con, 0); box(x0, x1, -.62, .62, z0+2.3, z1, con, 0); box(S-.02, S+.04, -.7, -.62, z0, z0+2.38, BRONZE, .004); box(S-.02, S+.04, .62, .7, z0, z0+2.38, BRONZE, .004); box(S-.02, S+.04, -.7, .7, z0+2.3, z0+2.38, BRONZE, .004); box(S-.09, S+.04, -.75, .75, z0-.05, z0, STEELH, .004); box(S+.32, S+.34, -.62, .62, z0, z0+2.3, glow(f'land{k}', 'ffc88c', 7), 0)
            else: box(x0, x1, y0, y1, z0, z1, con, 0)
        for a, b, c, d in ((-S, S, S-.014, S), (-S, S, -S, -S+.014), (-S, -S+.014, -S, S), (S-.014, S, -S, S)): box(a, b, c, d, z0+3.6, z0+3.62, LAMP, 0)
        [box(x-.12, x+.12, y-.1, y+.1, z0+q, z0+q+.05, DARK, .004) for q in (.9, 3.0) for x, y in ((-.9, S-.1), (.9, S-.1))]
    zb = top-depth-6
    for x in (-.9, .9): box(x-.06, x+.06, S-.16, S-.145, zb, top+5, STEEL, 0); box(x-.009, x+.009, S-.23, S-.16, zb, top+5, CHROME, 0)
    [rod((x, .25, zb), (x, .25, top+5), .009, STEEL, 8) for x in (-.09, -.03, .03, .09)]; [rod((x, -S+.12, zb), (x, -S+.12, top+5), .014, RUBBER, 8) for x in (-1.2, -1.12)]
    zend = top+4-(n+1)*G; car = empty((0, 0, zend-1.6)); box(-1.15, 1.15, -1.1, 1.1, 0, .12, BLACKM, .01, car); box(-1.2, 1.2, .18, .32, .3, .48, DARK, .01, car); box(-.9, -.3, -.8, -.3, .12, .42, DARK, .02, car); ring((-.6, -.55, .43), .16, [(0, 0), (.025, 0), (.025, .02), (0, .02)], CHROME, parent=car); [box(s*1.05-.02, s*1.05+.02, -1, 1, .12, .15, LAMPS, 0, car) for s in (-1, 1)]; ring((.45, -.4, .125), .3, [(0, 0), (.03, 0), (.03, .01), (0, .01)], AMBER, parent=car)
    sc.render.use_motion_blur = True; sc.render.motion_blur_shutter = .55
    K = COUNT['shaft']; zs = [mix(top+1.6, zend+1.2, .5*(i/(K-1))+.5*ease(0, 1, i/(K-1))) for i in range(-1, K+2)]
    view((0, 0, 0), (0, 0, -1), 20, 0, 22)
    for i, z in enumerate(zs):
        f = i-1; q = Matrix.Rotation(math.radians(mix(-7, 9, i/K)), 4, 'Z') @ Matrix.Rotation(math.radians(mix(16, 5, i/K)), 4, 'X'); cam.location = (mix(-.35, -.1, i/K), mix(-.75, -.35, i/K), z); cam.rotation_quaternion = q.to_quaternion(); cam.keyframe_insert('location', frame=f); cam.keyframe_insert('rotation_quaternion', frame=f)
    def pose(t): v = round(t*(COUNT['shaft']-1), 4); sc.frame_set(int(v), subframe=v % 1)
    return pose

# ------------------------------------------------------------------ render
r = sc.render; r.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences; 
for kind in ('METAL', 'OPTIX', 'CUDA'):   # Mac, then NVIDIA cards
    try: pr.compute_device_type = kind
    except TypeError: continue
    pr.get_devices()
    if any(d.type == kind for d in pr.devices): break
print('GPU', kind, [d.name for d in pr.devices if d.type == kind], flush=True)
if hasattr(pr, 'kernel_optimization_level'): pr.kernel_optimization_level = 'OFF'   # no background compiler eating memory
if kind == 'METAL': r.threads_mode = 'FIXED'; r.threads = 3
for d in pr.devices: d.use = d.type == kind
c = sc.cycles; c.device = 'GPU'; c.samples = SPP; c.use_adaptive_sampling = True; c.adaptive_threshold = .04; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
c.max_bounces = 7; c.diffuse_bounces = 2; c.glossy_bounces = 4; c.transmission_bounces = 3; c.transparent_max_bounces = 10; c.sample_clamp_indirect = 3; c.caustics_reflective = c.caustics_refractive = False; c.blur_glossy = .6
try: c.denoising_use_gpu = True
except Exception: pass
if opt('--engine', 'cycles') == 'eevee':
    r.engine = 'BLENDER_EEVEE'; ev = sc.eevee; ev.taa_render_samples = SPP; ev.use_raytracing = True; ev.use_shadows = True
r.use_persistent_data = True; r.resolution_x, r.resolution_y, r.resolution_percentage = RW, RH, 100
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGB'; r.image_settings.compression = 15
os.makedirs(OUT, exist_ok=True)
pose = globals()[SHOT](); n = COUNT[SHOT]; notes = {}
if '--shapes' in A: exec(compile(open(opt('--shapes', '')).read(), 'shapes', 'exec')); sys.exit()   # tools/shapes.py: the 3D shapes for the page, without rendering
todo = range(n) if '--all' in A else [int(v) for v in opt('--frames', '0').split(',')]
import time
PI, PN = map(int, opt('--part', '0/1').split('/')); mine = lambda f: f % PN == PI
LIMIT, REST = int(opt('--limit', 0)), float(opt('--rest', 0)); done = 0
for f in todo:
    path = os.path.join(OUT, f'{SHOT}_{f:03d}.png')
    if SHOT != 'parts' and (not mine(f) or '--all' in A and os.path.exists(path) or LIMIT and done >= LIMIT): continue
    note = pose(f/(n-1))
    if note: notes[f] = note
    if not mine(f) or '--all' in A and os.path.exists(path) or LIMIT and done >= LIMIT: continue
    t0 = time.time(); r.filepath = path; bpy.ops.render.render(write_still=True); print('FRAME', SHOT, f, round(time.time()-t0, 1), 's', flush=True); done += 1; time.sleep(REST)
if notes: json.dump(notes, open(os.path.join(OUT, f'{SHOT}.json'), 'w'))
