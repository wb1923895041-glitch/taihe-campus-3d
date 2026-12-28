import numpy as np, json, math
from scipy import ndimage as ndi
from geo import *
from trace import trace, dp
f=np.load(D+'town_fields.npz'); sk=f['sk']
from skimage.morphology import skeletonize
sk=skeletonize(sk)
lines,deg=trace(sk)
half=f['roadH']  # half width at nearest skeleton pixel
out=[]
for l in lines:
    if len(l)<2: continue
    L=len(l)*MPP
    end_free=(deg[l[0]]==1) or (deg[l[-1]]==1)
    if L<18 and end_free: continue   # spurs from label halos
    hs=[half[p] for p in l]; hw=float(np.median(hs))
    pts=dp([(x,y) for y,x in l],1.2)
    w=[[round(v,1) for v in px2w(x,y)] for x,y in pts]
    out.append([hw]+w)
print(len(out), sum(len(o)-1 for o in out))
json.dump(out,open(D+'roads_town.json','w'))
