import numpy as np, json, math, cv2, hashlib
from scipy import ndimage as ndi
from geo import *
from classify import names
from trace import trace, dp
from skimage.morphology import skeletonize
c=np.load(D+'cls15.npy'); I=names.index; H,W=c.shape
f=np.load(D+'town_fields.npz')
OX,OY=215,330
# the surveyed tile (campus, 国泰路, the streets round it) is modelled by hand: the map stays out of it
TILE=(-215-15, -330-15, 297+15, 182+15)
def in_tile(x,z,m=0): return TILE[0]-m<x<TILE[2]+m and TILE[1]-m<z<TILE[3]+m
# where the airfield of the game lies (made up): the map stays out of it too
AB=(-3500-130, -2650-1050, -3500+230, -2650+1050)
def in_ab(x,z,m=0): return AB[0]-m<x<AB[2]+m and AB[1]-m<z<AB[3]+m
q=lambda v: int(round(v))
# ---------- town roads
roads=json.load(open(D+'roads_town.json'))
def clip(lines, bad):
    out=[]
    for r in lines:
        hw=r[0]; pts=r[1:]; cur=[]
        for p in pts:
            if bad(*p):
                if len(cur)>1: out.append([hw]+cur)
                cur=[]
            else: cur.append(p)
        if len(cur)>1: out.append([hw]+cur)
    return out
roads=clip(roads, lambda x,z: in_tile(x,z,-8) or in_ab(x,z))
# a little denser along curves is not needed: Douglas-Peucker kept every corner
def flat(lines,k=1): return [[l[0]]+[q(v*k) for p in l[1:] for v in p] for l in lines]
# ---------- town water: areas and canals
wide=f['wide']
cnts,hier=cv2.findContours(wide.astype(np.uint8),cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE)
wpolys=[]
for cn,hh in zip(cnts,hier[0]):
    if len(cn)<5: continue
    ap=cv2.approxPolyDP(cn.astype(np.float32),0.7,True)[:,0,:]
    wpolys.append([1 if hh[3]>=0 else 0]+[q(v) for x,y in ap for v in px2w(x+0.5,y+0.5)])
water=c==I('water'); thin=water&~ndi.binary_dilation(wide,iterations=2)
lab,n=ndi.label(thin); sz=ndi.sum(thin,lab,range(n+1)); thin&=(sz>=25)[lab]
thick=ndi.distance_transform_edt(thin)
lines,deg=trace(skeletonize(thin)); tc=[]
for l in lines:
    if len(l)<4: continue
    t=np.median([thick[p] for p in l]); hw=max(2.5,min(12,(t-0.3)*MPP))
    pts=dp([(x,y) for y,x in l],1.0); tc.append([round(hw,1)]+[[round(v,1) for v in px2w(x,y)] for x,y in pts])
tc=clip(tc, lambda x,z: in_tile(x,z))
print('town water',len(wpolys),'canals',len(tc))
# ---------- town use raster, 10 m
CELL=10.0
X0,Z0=px2w(0,0); X1,Z1=px2w(W,H)
gw=int((X1-X0)//CELL); gh=int((Z1-Z0)//CELL)
code=np.zeros((H,W),np.uint8)
for k,ns in [(1,['resi']),(2,['comm','retail']),(3,['indu']),(4,['school']),(5,['park','grass','forest','pitch'])]:
    for nm in ns: code[c==I(nm)]=k
# buildings and the roads inside built land count as that land
built=(code>=1)&(code<=4)
near=ndi.distance_transform_edt(code==0,return_indices=True)[1]
fillc=code[near[0],near[1]]
isb=np.isin(c,[I('bldg')])|((c==254))
code=np.where((code==0)&isb&((fillc>=1)&(fillc<=4)), fillc, code)
code[f['nodata']]=7
gx=(X0+(np.arange(gw)+0.5)*CELL); gz=(Z0+(np.arange(gh)+0.5)*CELL)
PX=((gx[None,:]/MPP)+OXP).repeat(gh,0); PY=((gz[:,None]/MPP)+OYP).repeat(gw,1)
use=np.zeros((gh,gw),np.uint8)
# the most common code of the 2x2 source pixels round each cell
votes=np.zeros((8,gh,gw),np.int16)
for dy in (-0.5,0.5):
    for dx in (-0.5,0.5):
        yy=np.clip((PY+dy).astype(int),0,H-1); xx=np.clip((PX+dx).astype(int),0,W-1); v=code[yy,xx]
        for k in range(8): votes[k]+=v==k
use=votes.argmax(0).astype(np.uint8)
# water: signed distance in metres, 0.25 m steps, -32 … +31.75
sdw=np.where(wide,-ndi.distance_transform_edt(wide),ndi.distance_transform_edt(~wide))*MPP
from scipy.ndimage import map_coordinates
wsd=map_coordinates(sdw,[PY-0.5,PX-0.5],order=1)
wq=np.clip(np.round((wsd+32)*4),0,255).astype(np.uint8)
GX0,GZ0=TILE[0],TILE[1]
def rle(a):
    a=a.ravel(); out=[]; i=0; n=len(a)
    idx=np.flatnonzero(np.diff(a))+1; starts=np.r_[0,idx]; ends=np.r_[idx,n]
    for s,e in zip(starts,ends): out+= [int(a[s]),int(e-s)]
    return out
# keep the use of the tile cells as they are (the campus): its own ground is drawn there
town={'x0':round(X0,2),'z0':round(Z0,2),'cell':CELL,'w':gw,'h':gh,'use':rle(use),'wsd':rle(wq),
      'roads':flat(roads,10),'water':[[p[0]]+p[1:] for p in wpolys],'canals':flat([[int(l[0]*10)]+l[1:] for l in tc],10)}
print('town grid',gw,gh,'rle',len(town['use']),len(town['wsd']))
# ---------- county
cj=json.load(open(D+'county_vec.json'))
cm=cj['mpp']; cox,coy=cj['ox'],cj['oy']; cw,ch=cj['w'],cj['h']
TB=(X0+300,Z0+300,X1-300,Z1-300)
inside_town=lambda x,z: TB[0]<x<TB[2] and TB[1]<z<TB[3]
croads=clip(cj['roads'], lambda x,z: inside_town(x,z) or in_ab(x,z))
ccan=clip(cj['canals'], lambda x,z: inside_town(x,z))
cuse=np.load(D+'county_use.npy')
cwater=np.zeros((ch,cw),np.uint8)
for p in cj['water']:
    pts=np.array([[x/cm+cox,z/cm+coy] for x,z in p[1:]]).astype(np.int32); cv2.fillPoly(cwater,[pts],0 if p[0] else 1)
cwm=cwater>0
csd=np.where(cwm,-ndi.distance_transform_edt(cwm),ndi.distance_transform_edt(~cwm))*cm
CC=20.0; CX0,CZ0=(0-cox)*cm,(0-coy)*cm
cgw=int(cw*cm//CC); cgh=int(ch*cm//CC)
gx=CX0+(np.arange(cgw)+0.5)*CC; gz=CZ0+(np.arange(cgh)+0.5)*CC
PX=((gx[None,:]/cm)+cox).repeat(cgh,0); PY=((gz[:,None]/cm)+coy).repeat(cgw,1)
cu=cuse[np.clip(PY.astype(int),0,ch-1),np.clip(PX.astype(int),0,cw-1)]
cws=map_coordinates(csd,[PY-0.5,PX-0.5],order=1)
cwq=np.clip(np.round((cws+32)*4),0,255).astype(np.uint8)
# the county map gives way to the town map where both are
inT=(gx[None,:]>TB[0])&(gx[None,:]<TB[2])&(gz[:,None]>TB[1])&(gz[:,None]<TB[3])
cu=np.where(inT,0,cu).astype(np.uint8); cwq=np.where(inT,255,cwq).astype(np.uint8)
county={'x0':round(CX0,1),'z0':round(CZ0,1),'cell':CC,'w':cgw,'h':cgh,'use':rle(cu),'wsd':rle(cwq),'roads':flat(croads),'canals':flat(ccan),'town':[round(v,1) for v in TB]}
print('county grid',cgw,cgh,'rle',len(county['use']),len(county['wsd']),'roads',len(croads),'canals',len(ccan))
# ---------- houses
B=json.load(open(D+'bldg15.json')); F=json.load(open(D+'fill15.json'))
rd=f['roadD']; rh=f['roadH']
def on_road(x,z):
    px,py=w2px(x,z); px=int(px); py=int(py)
    return 0<=py<H and 0<=px<W and rd[py,px]<rh[py,px]+0.5
def hh(*v): return int(hashlib.md5(repr(v).encode()).hexdigest()[:6],16)/0xffffff
def use_at(x,z):
    px,py=w2px(x,z); px=min(max(int(px),0),W-1); py=min(max(int(py),0),H-1); return code[py,px]
houses=[]
for X,Z,w,d,a,fill,k in B:
    if min(w,d)<3.4 or w*d<26 or in_tile(X,Z,5) or in_ab(X,Z,20) or on_road(X,Z): continue
    u=use_at(X,Z); A=w*d; r=hh(X,Z)
    if k==2: fl=2 if r<0.5 else 3; kind=4
    elif u==3: fl=1 if A>300 else 2; kind=5
    elif A<110: fl=[2,2,3,3,4][int(r*5)]; kind=4
    elif A<450: fl=[3,4,5,6,6][int(r*5)]; kind=3 if u in (1,2) else 4
    elif A<2200: fl=[5,6,6,11,18][int(r*5)] if u==1 else [3,4,5][int(r*3)]; kind=3 if u!=3 else 5
    else: fl=[1,2,3][int(r*3)] if u!=1 else 6; kind=6 if u!=1 else 3
    houses.append([q(X*10),q(Z*10),q(w*10),q(d*10),q(a*10)%3600,fl,kind])
for X,Z,w,d,a,fl,k in F:
    if in_tile(X,Z,5) or in_ab(X,Z,20): continue
    houses.append([q(X*10),q(Z*10),q(w*10),q(d*10),q(a*10)%3600,fl,k])
print('houses',len(houses))
data={'v':1,'source':'© OpenStreetMap contributors (ODbL 1.0), traced from the standard map layer on openstreetmap.org, 2026-12-28','town':town,'county':county,'houses':[v for h in houses for v in h],'airfield':[round(v) for v in AB]}
s=json.dumps(data,separators=(',',':'))
open('/home/claude/taihe-campus-3d/public/realmap.js','w').write('window.__REALMAP='+s+';\n')
print('bytes',len(s))
