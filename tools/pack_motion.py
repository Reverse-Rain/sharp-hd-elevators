"""Packs the motion maps for the page: v1/film/motion/<shot>.bin

  python tools/pack_motion.py [shot ...]      reads .render/motion/<shot>.npy (made by tools/film.py --motion). Needs numpy.

File: "MOVE", then uint16 pairs, width, height, 0, then pairs + 1 uint32 offsets, then one gzip block per pair of frames.
Block: six planes, each stored as the difference from its left, upper and upper-left neighbours.
  4 x int16 (low bytes, then high bytes): move to the frame before x, y and to the frame after x, y, in 1/6400 of the picture. The "after" planes hold after + before.
  2 x uint8: how well the point is seen in the frame before and after, 0 to 15
"""
import sys, os, gzip, struct
import numpy as np
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); OUT = 'v1/film/motion'; os.makedirs(OUT, exist_ok=True)
STEP = 6400
def delta(p): q = np.pad(p, ((1, 0), (1, 0))); return p-q[1:, :-1]-q[:-1, 1:]+q[:-1, :-1]
total = 0
for shot in sys.argv[1:] or ['doors', 'parts', 'tower', 'home', 'hospital', 'goods', 'escalator', 'shaft']:
    F = np.load(f'.render/motion/{shot}.npy'); n, h, w, _ = F.shape; blocks = []
    for f in F:
        v = np.clip(np.nan_to_num(f[..., :4]), -2, 2); v = np.rint(v*STEP).astype(np.int32); v[..., 2:] += v[..., :2]; d = b''
        for c in range(4): p = (delta(v[..., c]) & 0xffff).astype(np.uint16); d += (p & 255).astype(np.uint8).tobytes()+(p >> 8).astype(np.uint8).tobytes()
        for c in (4, 5): d += (delta(np.rint(np.clip(f[..., c], 0, 1)*15).astype(np.int32)) & 255).astype(np.uint8).tobytes()
        blocks.append(gzip.compress(d, 9, mtime=0))
    at = 12+4*(n+1); offsets = [at]
    for b in blocks: at += len(b); offsets.append(at)
    open(f'{OUT}/{shot}.bin', 'wb').write(b'MOVE'+struct.pack('<4H', n, w, h, 0)+struct.pack(f'<{n+1}I', *offsets)+b''.join(blocks)); total += at
    print(shot, n, 'pairs', round(at/1e6, 2), 'MB, largest pair', max(map(len, blocks))//1000, 'KB')
print('all', round(total/1e6, 1), 'MB')
