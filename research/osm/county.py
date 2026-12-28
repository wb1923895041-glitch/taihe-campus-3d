import numpy as np, json, math
from PIL import Image
from scipy import ndimage as ndi
from skimage.morphology import skeletonize, disk, closing
from trace import trace, dp, bridge
D='/home/claude/work/osm/'
a=np.asarray(Image.open(D+'mosaic13.png').convert('RGB')).astype(float)
x0,y0,S=np.load(D+'mosaic13_meta.npy')
LAT0,LON0=33.164470,115.610065
def merc(lat,lon,z=13):
    n=256*2**z; x=(lon+180)/360*n
    y=(1-math.log(math.tan(math.radians(lat))+1/math.cos(math.radians(lat)))/math.pi)/2*n
    return x*S,y*S
OXP,OYP=merc(LAT0,LON0); OXP-=x0; OYP-=y0
MPP=156543.03392*math.cos(math.radians(LAT0))/2**13/S
print('m/px',MPP)
px2w=lambda px,py: ((px-OXP)*MPP,(py-OYP)*MPP)
B=np.array([0xf2,0xef,0xe9],float)
def alpha(hexc):
    C=np.array([(hexc>>16)&255,(hexc>>8)&255,hexc&255],float); d=C-B; L=(d*d).sum()
    al=((a-B)*d).sum(2)/L; res=np.abs(a-(B+al[...,None]*d)).sum(2)
    return al,res
masks={}
for name,hexc,amin in [('motor',0xe892a2,0.45),('trunk',0xf9b29c,0.5),('pri',0xfcd6a4,0.55),('sec',0xf7fabf,0.6),('water',0xaad3df,0.35)]:
    al,res=alpha(hexc); m=(al>amin)&(al<1.4)&(res<40); masks[name]=m; print(name,m.sum())
nodata=(a.sum(2)<10)
wh=(a.min(2)>=250); lab,n=ndi.label(wh); shield=np.zeros(wh.shape,bool)
for i,s_ in enumerate(ndi.find_objects(lab)):
    h=s_[0].stop-s_[0].start; w_=s_[1].stop-s_[1].start; c_=(lab[s_]==i+1).sum()
    if 15<=c_<=900 and h<=26 and w_<=50 and c_>0.6*h*w_: shield[s_]|=lab[s_]==i+1
shield=ndi.binary_dilation(shield,iterations=4)
for k in masks:
    if k!='water': masks[k]&=~shield
print('shield px',shield.sum())
# casings of secondary roads are grey: the yellow fill is thin; close a little
out={}
HALF={'motor':16,'trunk':12,'pri':9,'sec':7}
roads=[]
for k in ['motor','trunk','pri','sec']:
    m=closing(masks[k],disk(1)); lab,n=ndi.label(m)
    ext=np.zeros(n+1)
    for i,s in enumerate(ndi.find_objects(lab)): ext[i+1]=max(s[0].stop-s[0].start,s[1].stop-s[1].start)
    m&=(ext>=20)[lab]
    sk=skeletonize(m); sk,nb=bridge(sk,40,5); sk=skeletonize(sk); lines,deg=trace(sk); print(k,'bridged',nb)
    for l in lines:
        if len(l)<4 and (deg[l[0]]==1 or deg[l[-1]]==1): continue
        pts=dp([(x,y) for y,x in l],1.0)
        roads.append([HALF[k]]+[[round(v) for v in px2w(x,y)] for x,y in pts])
# small country roads: thin grey lines
lum=a.mean(2); chroma=a.max(2)-a.min(2)
g=(lum<228)&(lum>140)&(chroma<18)&~nodata
for k in masks: g&=~ndi.binary_dilation(masks[k],iterations=1)
g=closing(g,disk(1))
lab,n=ndi.label(g,structure=np.ones((3,3)))
objs=ndi.find_objects(lab); cnt=ndi.sum(g,lab,range(n+1)); keep=np.zeros(n+1,bool)
for i,s_ in enumerate(objs):
    e=max(s_[0].stop-s_[0].start,s_[1].stop-s_[1].start); dens=cnt[i+1]/((s_[0].stop-s_[0].start)*(s_[1].stop-s_[1].start))
    keep[i+1]= e>=10 and (dens<0.4 or e>40)
g=keep[lab]
sk=skeletonize(g); lines,deg=trace(sk); nm=0; minor=[]
for l in lines:
    if len(l)<5 and (deg[l[0]]==1 or deg[l[-1]]==1): continue
    pts=dp([(x,y) for y,x in l],1.0); minor.append([3]+[[round(v) for v in px2w(x,y)] for x,y in pts]); nm+=1
print('minor',nm)
def small_loop(r):
    p=np.array(r[1:]); return (p.max(0)-p.min(0)).max()<1300 and np.hypot(*(p[0]-p[-1]))<70
roads=[r for r in roads if not small_loop(r)]
print('roads',len(roads))
# water: wide water as areas (polygons), the rest as lines
w=masks['water']
wide=ndi.binary_opening(w,iterations=2)
lab,n=ndi.label(wide); sz=ndi.sum(wide,lab,range(n+1)); wide&=(sz>=30)[lab]
thin=w&~ndi.binary_dilation(wide,iterations=2)
lab,n=ndi.label(thin); ext=np.zeros(n+1)
for i,s in enumerate(ndi.find_objects(lab)): ext[i+1]=max(s[0].stop-s[0].start,s[1].stop-s[1].start)
thin&=(ext>=12)[lab]
thick=ndi.distance_transform_edt(thin)
sk,nb=bridge(skeletonize(thin),20,5); lines,deg=trace(skeletonize(sk)); canals=[]
for l in lines:
    if len(l)<3: continue
    t=np.median([thick[p] for p in l]); hw=int(min(60,max(5,(t-0.5)*MPP*0.9)))
    pts=dp([(x,y) for y,x in l],1.0); canals.append([hw]+[[round(v) for v in px2w(x,y)] for x,y in pts])
import cv2
polys=[]
cnts,hier=cv2.findContours(wide.astype(np.uint8),cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE)
for c,hh in zip(cnts,hier[0]):
    if len(c)<6: continue
    ap=cv2.approxPolyDP(c.astype(np.float32),0.8,True)[:,0,:]
    polys.append([1 if hh[3]>=0 else 0]+[[round(v) for v in px2w(x+0.5,y+0.5)] for x,y in ap])
print('canals',len(canals),'water polys',len(polys))
# built-up land (grey residential, pink industrial, the towns' building blocks)
resi=(np.abs(a-np.array([0xe0,0xdf,0xdf])).sum(2)<18)|(np.abs(a-np.array([0xd9,0xd0,0xc9])).sum(2)<18)
indu=(np.abs(a-np.array([0xeb,0xdb,0xe8])).sum(2)<14)
green=(np.abs(a-np.array([0xc8,0xfa,0xcc])).sum(2)<20)|(np.abs(a-np.array([0xad,0xd1,0x9e])).sum(2)<20)
use=np.zeros(a.shape[:2],np.uint8); use[ndi.binary_opening(resi,iterations=2)]=1; use[indu]=3; use[green]=5; use[nodata]=7
json.dump({'mpp':MPP,'ox':OXP,'oy':OYP,'w':a.shape[1],'h':a.shape[0],'roads':roads,'canals':canals,'water':polys},open(D+'county_vec.json','w'))
np.save(D+'county_use.npy',use)
