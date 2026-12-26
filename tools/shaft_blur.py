"""Repairs the in-between frames of the shaft ride. The walls move too fast there for the Mac's frame maker,
so wherever its result shows something neither neighbour has, a motion blur of the two real frames takes over.

  python tools/shaft_blur.py [frame ...]      works on .render/smooth, needs Pillow
"""
import os, sys
from PIL import Image, ImageChops, ImageFilter
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); D = '.render/smooth/shaft_%03d.png'; STEPS = 22
def pad(im):                                                    # stretched copy behind the picture, so shrinking never lets black in
    w, h = im.size; big = im.resize((w*3//2, h*3//2)); big.paste(im, (w//4, h//4)); return big
def zoom(im, k, cx, cy): w, h = im.size[0]*2//3, im.size[1]*2//3; return im.transform((w, h), Image.AFFINE, (1/k, 0, cx-cx/k+w//4, 0, 1/k, cy-cy/k+h//4), Image.BILINEAR)
def streak(im, k0, k1, cx, cy):                                 # average of growing copies: blur that runs away from the vanishing point
    out = zoom(im, k0, cx, cy)
    for i in range(1, STEPS): out = Image.blend(out, zoom(im, k0+(k1-k0)*i/(STEPS-1), cx, cy), 1/(i+1))
    return out
for i in [int(a) for a in sys.argv[1:]] or range(1, 71, 2):
    a, b, m = (Image.open(D % n).convert('RGB') for n in (i-1, i+1, i)); W, H = a.size; cx, cy = W*.505, H*(.77-.12*min(1, i/60)); half = (W//2, H//2); f = 1-.5*i/70
    soft = Image.blend(streak(pad(a.resize(half)), 1.0, 1+.22*f, cx/2, cy/2), streak(pad(b.resize(half)), 1-.17*f, 1.0, cx/2, cy/2), .5).resize((W, H), Image.BICUBIC)
    s = [x.resize((W//4, H//4), Image.BILINEAR) for x in (a, m, b)]
    hi, lo = ImageChops.lighter(s[0], s[2]).filter(ImageFilter.MaxFilter(5)), ImageChops.darker(s[0], s[2]).filter(ImageFilter.MinFilter(5))
    odd = ImageChops.lighter(ImageChops.subtract(s[1], hi), ImageChops.subtract(lo, s[1])).convert('L').point(lambda v: 255 if v > 5 else 0)
    # the outer walls are never reliable, the depth of the shaft always is
    far = Image.new('L', (W//4, H//4)); px = far.load()
    for y in range(H//4):
        for x in range(W//4): px[x, y] = max(0, min(255, round(((max(abs(x*4-cx)/W, abs(y*4-cy)/H*.62))-.13)/.10*255)))
    mask = ImageChops.lighter(odd.filter(ImageFilter.MaxFilter(13)).filter(ImageFilter.GaussianBlur(9)), far).resize((W, H), Image.BICUBIC)
    Image.composite(soft, m, mask).save((D % i)+'.new', 'PNG', compress_level=1); os.replace((D % i)+'.new', D % i)
print('ok')
