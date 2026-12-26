#!/bin/bash
# Writes the models, colours and swatches of the live 3D test page (test-3d). No film frames are rendered.
cd "$(dirname "$0")/.." || exit 1; mkdir -p .render/live; PY=.render/venv/bin/python
nice -n 10 blender -b --factory-startup -P tools/film.py -- --shot parts --out .render/tmp --fonts .render/fonts --shapes tools/live_parts.py > .render/live/log.txt 2>&1
grep -E "^(SHAPES|LIGHT|RADIANCE|left out)" .render/live/log.txt || { grep -A8 Traceback .render/live/log.txt; exit 1; }
grep -A8 Traceback .render/live/log.txt
$PY - <<'P'
from PIL import Image
import numpy as np, gzip, struct, zlib
# the colour table arrives as a 16 bit PNG, which Pillow cuts to 8: read it by hand
b=open('.render/live/lut.png','rb').read(); i=8; d=b''; w=h=0
while i<len(b):
    n,k=struct.unpack('>I4s',b[i:i+8])
    if k==b'IHDR': w,h,dep,ct=struct.unpack('>IIBB',b[i+8:i+18])
    if k==b'IDAT': d+=b[i+8:i+8+n]
    i+=12+n
bp=3*dep//8 if ct==2 else 4*dep//8; raw=bytearray(zlib.decompress(d)); L=w*bp; out=np.zeros((h,L),np.uint8); prev=np.zeros(L,np.int32)
for y in range(h):
    f=raw[y*(L+1)]; row=np.frombuffer(bytes(raw[y*(L+1)+1:(y+1)*(L+1)]),np.uint8).astype(np.int32)
    if f in (0,2): row=(row+(prev if f==2 else 0))&255
    else:
        r=row.tolist(); p=prev.tolist()
        for x in range(L):
            a=r[x-bp] if x>=bp else 0; u=p[x]; c=p[x-bp] if x>=bp else 0
            if f==1: v=a
            elif f==3: v=(a+u)//2
            else: e=a+u-c; pa,pb,pc=abs(e-a),abs(e-u),abs(e-c); v=a if pa<=pb and pa<=pc else u if pb<=pc else c
            r[x]=(r[x]+v)&255
        row=np.array(r)
    out[y]=row; prev=row
v=out.reshape(h,w,-1); v=(v[...,0::2].astype(np.uint16)<<8|v[...,1::2]) if dep==16 else v.astype(np.uint16)*257
v=v[::-1,:,:3]; S=33; t=v.reshape(S,S,S,3).transpose(2,0,1,3)          # file: rows green (bottom up), columns blue then red -> blue... stored as [red][green][blue]
q=np.ones((S,S,S,4),np.uint8)*255; q[...,:3]=np.round(t.transpose(2,1,0,3)/257).astype(np.uint8)   # 3D texture order: blue, green, red
open('test-3d/colour.bin','wb').write(gzip.compress(q.tobytes(),9,mtime=0)); print('table', dep,'bit', 'black',q[0,0,0,:3],'white',q[-1,-1,-1,:3],'red',q[0,0,20,:3],'blue',q[20,0,0,:3])
for n,qual in (('walnut',84),('marble',84),('worn',80)): Image.open(f'.render/live/{n}.png').convert('RGB').save(f'test-3d/{n}.webp','WEBP',quality=qual)
P
ls -la test-3d
