"""Finishes rendered frames: glow around lamps, a light colour grade, then small WebP files.

  python tools/grade.py [shot ...]      needs Pillow. Reads .render/sharp, writes v1/film.

wide/ holds full frames, tall/ the crop phones use, centred on the subject. The page plays these while it moves.
sharp_wide/ and sharp_tall/ hold the same frames larger. The page fetches one when it stands still.
"""
import sys, glob, os, json
from PIL import Image, ImageChops, ImageFilter, ImageEnhance, ImageDraw

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); SRC, DST = os.environ.get('FRAMES', os.path.join(ROOT, '.render/sharp')), os.environ.get('FILM', os.path.join(ROOT, 'v1/film'))
FOCUS = {'shaft': .60, 'escalator': .655}                       # subject position across the frame, .66 unless listed
SIZES = {'wide': ((1920, 1080), 86), 'tall': ((816, 1080), 85), 'sharp_wide': ((2560, 1440), 88), 'sharp_tall': ((1088, 1440), 88)}  # size, WebP quality
for d in SIZES: os.makedirs(os.path.join(DST, d), exist_ok=True)

def curve(lo, gamma, gain): return [max(0, min(255, round(255*gain*max(0, (i/255-lo)/(1-lo))**gamma))) for i in range(256)]
GRADE = curve(.004, 1.02, 1.03)+curve(.002, 1.0, 1.01)+curve(0, .965, 1.0)  # warm lamps, slightly blue shadows
BRIGHT = [max(0, round((i-168)*255/87)) for i in range(256)]*3

def finish(path):
    im = Image.open(path).convert('RGB'); w, h = im.size; hot = im.point(BRIGHT).resize((w//4, h//4), Image.BILINEAR); out = im
    for r, k in ((3*h/720, .30), (11*h/720, .26), (34*h/720, .20)):
        g = hot.filter(ImageFilter.GaussianBlur(r)).resize((w, h), Image.BICUBIC); g = ImageChops.multiply(g, Image.new('RGB', (w, h), tuple(round(255*k*c) for c in (1, .84, .64)))); out = ImageChops.screen(out, g)
    out = ImageEnhance.Color(out.point(GRADE)).enhance(1.05)
    return out.filter(ImageFilter.UnsharpMask(h/32, 10, 0)).filter(ImageFilter.UnsharpMask(h/900, 80, 1))  # a little depth, then crisp edges and grain

shots = sys.argv[1:] or ['doors', 'parts', 'tower', 'home', 'hospital', 'goods', 'escalator', 'shaft', 'ground']
for shot in shots:
    for p in sorted(glob.glob(f'{SRC}/{shot}_*.png')):
        name = os.path.basename(p)[:-4]; out = {k: f'{DST}/{k}/{name}.webp' for k in SIZES}; done = out['sharp_tall']
        if os.path.exists(done) and os.path.getmtime(done) > os.path.getmtime(p) and '--force' not in sys.argv: continue
        im = finish(p); W, H = im.size; cw = round(H*680/900); x = round(min(W-cw, max(0, W*FOCUS.get(shot, .66)-cw/2))); crop = im.crop((x, 0, x+cw, H))
        for k, (size, q) in SIZES.items():
            pic = crop if 'tall' in k else im; pic = pic if pic.size == size else pic.resize(size, Image.LANCZOS); pic.save(out[k]+'.part', 'WEBP', quality=q, method=4); os.replace(out[k]+'.part', out[k])
notes = {}
for f in glob.glob(os.path.join(ROOT, '.render/frames/parts*.json')): notes.update(json.load(open(f)))
if notes: json.dump([notes.get(str(i)) for i in range(max(map(int, notes))+1)], open(f'{DST}/parts.json', 'w'), separators=(',', ':'))
for d in SIZES: fs = glob.glob(f'{DST}/{d}/*.webp'); print(d, len(fs), 'frames', round(sum(map(os.path.getsize, fs))/1e6, 1), 'MB')
