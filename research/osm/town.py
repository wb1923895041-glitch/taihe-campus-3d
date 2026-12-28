import numpy as np, json, math
from PIL import Image
from skimage.morphology import skeletonize, disk, closing, dilation
from scipy import ndimage as ndi
from classify import names
from geo import *
c=np.load(D+'cls15.npy'); I=names.index; H,W=c.shape
def mask(*ns):
    m=np.zeros(c.shape,bool)
    for n in ns: m|=c==I(n)
    return m
nodata=mask('nodata')
other=c==254
# ---- roads: one network, class by colour
cls={'trunk':mask('trunk'),'pri':mask('pri'),'sec':mask('sec'),'minor':mask('white')}
anyroad=cls['trunk']|cls['pri']|cls['sec']|cls['minor']
# label text and casings next to road paint count as road, so names do not cut the road in two
near=ndi.binary_dilation(anyroad,iterations=2)
net=closing(anyroad|(other&near),disk(2))
lab,n=ndi.label(net); ext=np.zeros(n+1)
for i,s in enumerate(ndi.find_objects(lab)): ext[i+1]=max(s[0].stop-s[0].start,s[1].stop-s[1].start)
net&=(ext>=40)[lab]
sk=skeletonize(net)
# bridge small gaps: endpoints of the skeleton reaching another part within 28 px straight ahead
def endpoints(s):
    k=ndi.convolve(s.astype(int),np.ones((3,3),int),mode='constant'); return s&(k==2)
ep=np.argwhere(endpoints(sk)); added=0
sklab,_=ndi.label(sk,structure=np.ones((3,3)))
for y,x in ep:
    # direction: from the pixel 6 steps back along the skeleton
    ys,xs=np.nonzero(sk[max(0,y-6):y+7,max(0,x-6):x+7]); 
    if len(ys)<3: continue
    cy=ys.mean()+max(0,y-6); cx=xs.mean()+max(0,x-6); dy,dx=y-cy,x-cx; L=math.hypot(dy,dx)
    if L<1: continue
    dy/=L; dx/=L
    for t in range(3,29):
        yy=int(round(y+dy*t)); xx=int(round(x+dx*t))
        if not(0<=yy<H and 0<=xx<W): break
        if sk[yy,xx] and sklab[yy,xx]!=sklab[y,x] or (sk[yy,xx] and t>6):
            for u in range(t+1): sk[int(round(y+dy*u)),int(round(x+dx*u))]=True
            added+=1; break
print('bridged',added)
# class of each skeleton pixel: the widest class within 4 px
order=['minor','sec','pri','trunk']; HALF={'minor':4.0,'sec':8.0,'pri':11.0,'trunk':14.0}
half=np.zeros(c.shape,np.float32)
for k in order:
    m=ndi.binary_dilation(cls[k],iterations=4)
    half[sk&m]=HALF[k]
half[sk&(half==0)]=HALF['minor']
# distance to the skeleton and which skeleton pixel is nearest
dist,(iy,ix)=ndi.distance_transform_edt(~sk,return_indices=True)
roadD=dist*MPP; roadH=half[iy,ix]
# ---- water: areas and drawn waterways; under bridges the water goes on
water=mask('water')
wfill=water|(anyroad&closing(water,disk(6)))
wfill=closing(wfill,disk(1))
# thin waterways (canals): opened away from wide water
wide=ndi.binary_opening(wfill,iterations=3)
thin=wfill&~ndi.binary_dilation(wide,iterations=2)
lab,n=ndi.label(thin); sz=ndi.sum(thin,lab,range(n+1)); thin&=(sz>=25)[lab]
thinsk=skeletonize(thin)
dw_in=ndi.distance_transform_edt(wide)*MPP; dw_out=ndi.distance_transform_edt(~wide)*MPP
waterSD=np.where(wide,-dw_in,dw_out)   # metres outside the wide water, below 0 inside
dc=ndi.distance_transform_edt(~thinsk)*MPP-3.5   # canals 7 m across
waterSD=np.minimum(waterSD,dc)
# ---- land use
built=mask('resi','indu','comm','school','retail','bldg')|anyroad&~ndi.binary_dilation(mask('land','farm'),iterations=3)
built=closing(built,disk(2)); built=ndi.binary_opening(built,iterations=2)
green=mask('park','grass','forest','pitch')
indu=mask('indu'); school=mask('school')
def sd(m,cap=64):
    a=ndi.distance_transform_edt(m)*MPP; b=ndi.distance_transform_edt(~m)*MPP; return np.clip(np.where(m,-a,b),-cap,cap)
builtSD=sd(built); greenSD=sd(green); induSD=sd(indu); schoolSD=sd(school)
np.savez_compressed(D+'town_fields.npz',roadD=roadD.astype(np.float32),roadH=roadH,waterSD=waterSD.astype(np.float32),builtSD=builtSD.astype(np.float32),greenSD=greenSD.astype(np.float32),induSD=induSD.astype(np.float32),schoolSD=schoolSD.astype(np.float32),nodata=nodata,sk=sk,bldg=mask('bldg'),resi=mask('resi'),comm=mask('comm'),indu=indu,school=school,land=mask('land','farm'),wide=wide)
print('done')
