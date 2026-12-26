"""Cleans the grain out of the light pictures, turns them and the swatches into WebP, and writes everything into v2/models. Run by tools/live.sh"""
import sys, glob, os, json, gzip, struct, numpy as np
from PIL import Image, ImageFilter
s = sys.argv[1]; T, O = '.render/live', 'v2/models'; b = gzip.open(f'{T}/{s}.bin').read(); n = struct.unpack('<I', b[:4])[0]; head = json.loads(b[4:4+n]); body = b[4+n:]
def blur(a, r):                                     # box blur along both ways, twice: close to a soft round one
    for _ in range(2):
        for ax in (0, 1): c = np.cumsum(np.insert(np.pad(a, [(r+1, r) if i == ax else (0, 0) for i in range(a.ndim)], 'edge').astype(np.float64), 0, 0, ax), ax); k = 2*r+1; a = (np.take(c, range(k+1, c.shape[ax]), ax)-np.take(c, range(1, c.shape[ax]-k), ax))/k if ax == 0 else (c[:, k+1:]-c[:, 1:-k])/k
    return a.astype(np.float32)
def clean(a, r=3, eps=.05):                         # smooths noise but keeps edges of shadows (guided filter on the logarithm), only inside each island
    on = (a.sum(2) > 0).astype(np.float32); l = np.log(a+.004); g = l.mean(2); w = np.maximum(blur(on, r), 1e-4); m = lambda x: blur(x*(on if x.ndim == 2 else on[..., None]), r)/(w if x.ndim == 2 else w[..., None])
    mg = m(g); var = m(g*g)-mg*mg; out = np.empty_like(l)
    for i in range(3): p = l[..., i]; mp = m(p); k = (m(g*p)-mg*mp)/(var+eps); q = mp-k*mg; out[..., i] = m(k)*g+m(q)
    return np.where(on[..., None] > 0, np.maximum(0, np.exp(out)-.004), a)
head['light'] = []
for i, f in enumerate(sorted(glob.glob(f'{T}/{s}_light?.npy'))[:head['states']]):
    q = f[:-4]+'_clean.npy'; a = np.load(q).astype(np.float32) if os.path.exists(q) and os.path.getmtime(q) >= os.path.getmtime(f) else clean(np.load(f).astype(np.float32)); on = a.sum(2) > 0; lum = a[on].max(1); top = float(np.percentile(lum, 99.9))*1.05; low = max(.002, float(np.percentile(lum, 30))*.5); e = np.clip(np.log(a/low+1)/np.log(top/low+1), 0, 1); Image.fromarray((e[::-1]*255+.5).astype(np.uint8)).save(f'{O}/{s}_light{i}.webp', 'WEBP', quality=92, method=5); head['light'].append([round(low, 5), round(top, 4)]); print('  light', i, 'from', round(low, 4), 'to', round(top, 2), round(os.path.getsize(f'{O}/{s}_light{i}.webp')/1e3), 'kB')
head['bright'] = {}                                 # the lightest tone of every pattern: rough and smooth spots follow it
for k in head['swatches']: a = np.asarray(Image.open(f'{T}/{s}_{k}.png').convert('RGB'))/255.; a = np.where(a <= .04045, a/12.92, ((a+.055)/1.055)**2.4).mean(2); head['bright'][k] = round(float(np.percentile(a, 97)), 5)
for k in head['swatches']: Image.open(f'{T}/{s}_{k}.png').convert('RGB').save(f'{O}/{s}_{k}.webp', 'WEBP', quality=84, method=5); print('  swatch', k, round(os.path.getsize(f'{O}/{s}_{k}.webp')/1e3), 'kB')
j = json.dumps(head, separators=(',', ':')).encode(); j += b' '*(-len(j) % 4); open(f'{O}/{s}.bin', 'wb').write(gzip.compress(struct.pack('<I', len(j))+j+body, 9, mtime=0))
