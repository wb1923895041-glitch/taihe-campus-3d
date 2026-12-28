import math, glob, os
from PIL import Image
import numpy as np
D='/home/claude/work/osm/z13'
S=1527/1920; Z=13
def merc(lat,lon,z=Z):
    n=256*2**z; x=(lon+180)/360*n
    y=(1-math.log(math.tan(math.radians(lat))+1/math.cos(math.radians(lat)))/math.pi)/2*n
    return x*S,y*S
tiles=[(f,merc(*map(float,os.path.basename(f)[:-4].split('_')))) for f in sorted(glob.glob(D+'/3*.png'))]
CX,CY=763.5,417.0
xs=[c[0] for _,c in tiles]; ys=[c[1] for _,c in tiles]
x0=min(xs)-CX; y0=min(ys)-CY
W=int(max(xs)-min(xs)+1527)+1; H=int(max(ys)-min(ys)+789)+1
out=np.zeros((H,W,3),np.uint8); have=np.zeros((H,W),bool)
for f,(cx,cy) in tiles:
    im=np.asarray(Image.open(f).convert('RGB')); ox=int(round(cx-CX-x0)); oy=int(round(cy-CY-y0))
    m=np.ones(im.shape[:2],bool); m[:46,:]=False; m[:85,:280]=False; m[:340,1490:]=False; m[750:,:90]=False; m[770:,1175:]=False
    sub=out[oy:oy+789,ox:ox+1527]; hv=have[oy:oy+789,ox:ox+1527]; put=m&~hv; sub[put]=im[put]; hv[put]=True
Image.fromarray(out).save(D+'/../mosaic13.png'); np.save(D+'/../mosaic13_meta.npy',np.array([x0,y0,S]))
print(W,H)
Image.fromarray(out).resize((W//2,H//2)).save(D+'/../mosaic13_small.png')
