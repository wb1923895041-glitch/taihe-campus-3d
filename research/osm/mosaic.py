import math, glob, os, sys
from PIL import Image
import numpy as np
D='/home/claude/work/osm'
S=1527/1920
def merc(lat,lon,z=15):
    n=256*2**z
    x=(lon+180)/360*n
    y=(1-math.log(math.tan(math.radians(lat))+1/math.cos(math.radians(lat)))/math.pi)/2*n
    return x*S,y*S
tiles=[]
for f in sorted(glob.glob(D+'/3*.png')):
    lat,lon=map(float,os.path.basename(f)[:-4].split('_'))
    tiles.append((f,merc(lat,lon)))
CX,CY=763.5,417.0
xs=[c[0] for _,c in tiles]; ys=[c[1] for _,c in tiles]
x0=min(xs)-CX; y0=min(ys)-CY
W=int(max(xs)-min(xs)+1527)+1; H=int(max(ys)-min(ys)+789)+1
out=np.zeros((H,W,3),np.uint8); have=np.zeros((H,W),bool)
for f,(cx,cy) in tiles:
    im=np.asarray(Image.open(f).convert('RGB'))
    ox=int(round(cx-CX-x0)); oy=int(round(cy-CY-y0))
    m=np.ones(im.shape[:2],bool)
    m[:46,:]=False        # header
    m[:85,:280]=False     # search
    m[:340,1490:]=False   # controls
    m[750:,:70]=False     # scale bar
    m[770:,1175:]=False   # attribution
    sub=out[oy:oy+789,ox:ox+1527]; hv=have[oy:oy+789,ox:ox+1527]
    put=m&~hv
    sub[put]=im[put]; hv[put]=True
Image.fromarray(out).save(D+'/mosaic.png')
print(W,H,x0,y0, have.mean())
np.save(D+'/mosaic_meta.npy',np.array([x0,y0,S]))
