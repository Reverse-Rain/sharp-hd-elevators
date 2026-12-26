"""Makes the ground-floor version of the opening doors: the same frames, with G instead of R on the display.

  python tools/ground.py      reads .render/smooth/doors_000-046, writes ground_000-046 beside them. Needs Pillow.
"""
import os
from PIL import Image, ImageDraw, ImageFont, ImageStat
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); D = '.render/smooth/'
for i in range(47):
    im = Image.open(f'{D}doors_{i:03d}.png').convert('RGB'); W, H = im.size
    # the display is centred at two thirds of the width. Go down between its arrow and letter: light strip, metal frame, then the dark display
    px, cx = im.load(), round(W*.6694); col = cx-round(W*.012); metal = lambda x, y: max(px[x, y]) > 105
    y = next(y for y in range(H//2) if px[col, y][0] > 235 and px[col, y][1] > 205)+4; top = next(v for v in range(y, H//2) if all(max(px[col, v+d]) < 80 for d in range(round(H*.022)))); end = next(v for v in range(top+8, H//2) if metal(col, v))
    lit = [(x, v) for v in range(top+3, end-3) for x in range(cx-round(W*.004), cx+round((end-top)*1.05)) if px[x, v][0] > 125]
    L, R, T, B = min(p[0] for p in lit), max(p[0] for p in lit), min(p[1] for p in lit), max(p[1] for p in lit); m = max(2, round((B-T)*.08)); assert .5 < (B-T)/(end-top) < .85 and .4 < (R-L)/(B-T) < 1.1, (i, top, end, L, R, T, B)
    amber = tuple(round(v) for v in ImageStat.Stat(im.crop((L, T, R+1, B+1)), Image.eval(im.crop((L, T, R+1, B+1)).convert('L'), lambda v: 255 if v > 200 else 0)).median)
    # clear the letter with the display's own shade, taken from the strips just left and right of it
    for y in range(T-m, B+m+1):
        l, r = px[L-m-1, y], px[R+m+1, y]
        for x in range(L-m, R+m+1): k = (x-L+m)/(R-L+2*m); px[x, y] = tuple(round(p+(q-p)*k) for p, q in zip(l, r))
    k = 6; box = lambda s: ImageFont.truetype('.render/fonts/dots.ttf', s).getbbox('G'); s = 100*k; bb = box(s); s = round(s*(B-T+1)*k/(bb[3]-bb[1])); bb = box(s)
    mask = Image.new('L', ((R-L+1+2*m)*k, (B-T+1+2*m)*k)); ImageDraw.Draw(mask).text((m*k-bb[0]+((R-L+1)*k-(bb[2]-bb[0]))/2, m*k-bb[1]), 'G', 255, ImageFont.truetype('.render/fonts/dots.ttf', s), stroke_width=round(s*.012), stroke_fill=255)
    mask = mask.resize((R-L+1+2*m, B-T+1+2*m), Image.LANCZOS); im.paste(Image.new('RGB', mask.size, amber), (L-m, T-m), mask); im.save(f'{D}ground_{i:03d}.png', compress_level=1)
print('ground 47 frames')
