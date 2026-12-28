import numpy as np, cv2, json, math
from scipy import ndimage as ndi
from skimage.morphology import disk, closing
from geo import *
f=np.load(D+'town_fields.npz'); H,W=f['roadD'].shape
B=json.load(open(D+'bldg15.json'))
road=f['roadD']<f['roadH']+4
water=f['waterSD']<3
green=f['greenSD']<0; school=f['schoolSD']<0
resi=f['resi']|f['comm']; indu=f['indu']
# the main town: the biggest piece of built-up land
built=f['builtSD']<0
lab,n=ndi.label(closing(built,disk(4))); sz=ndi.sum(np.ones_like(lab),lab,range(n+1)); sz[0]=0; town=lab==np.argmax(sz)
# what the map already holds, with some room round it
have=np.zeros((H,W),np.uint8)
for X,Z,w,d,a,fl,k in B:
    cx,cy=w2px(X,Z); cv2.fillPoly(have,[cv2.boxPoints(((cx,cy),((w+8)/MPP,(d+8)/MPP),a)).astype(np.int32)],1)
have=have.astype(bool)
# the old town and the campus as built in city.ts and campus.ts: nothing goes there
dense=np.zeros((H,W),bool); x0,z0=w2px(-550,-765); x1,z1=w2px(600,485); dense[int(z0):int(z1),int(x0):int(x1)]=True
h=lambda *v: (abs(hash(v))%10007)/10007
def rnd(v,k=1): return round(float(v),k)
out=[]
for kind,M in ((3,resi),(5,indu)):
    blocks=M&~road&~water&~green&~school&~dense&~f['nodata']
    lab,n=ndi.label(blocks)
    for i,s in enumerate(ndi.find_objects(lab)):
        m=(lab[s]==i+1); area=m.sum()*MPP*MPP
        if area<1800: continue
        y0,x0=s[0].start,s[1].start
        cnts,_=cv2.findContours(m.astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE); cnt=max(cnts,key=cv2.contourArea).astype(np.float32)
        (cx,cy),(w,hh),ang=cv2.minAreaRect(cnt)
        if w<hh: ang+=90; w,hh=hh,w   # rows run along the long side of the block
        cyw,cxw=int(cy)+y0,int(cx)+x0
        urban=town[min(cyw,H-1),min(cxw,W-1)]
        k=kind if urban or kind==5 else 4
        t=math.radians(ang); ux,uy=math.cos(t),math.sin(t); vx,vy=-uy,ux
        if k==3:   # flats: slabs in rows, the rows as far apart as the flats are high
            fl=[6,6,11,18,18,26][int(h(i,1)*6)]; L=rnd(30+30*h(i,2)); Dp=12.5; step=Dp+max(14,fl*3*0.9); gap=6
        elif k==5: fl=1; L=rnd(50+40*h(i,2)); Dp=rnd(22+14*h(i,3)); step=Dp+14; gap=10
        else: fl=2; L=12.0; Dp=8.0; step=22; gap=3
        Lb,Wb=max(w,hh)*MPP/2+20, min(w,hh)*MPP/2+20
        for jj in np.arange(-Wb,Wb,step):
            for ii in np.arange(-Lb,Lb,L+gap):
                if k==4 and h(i,ii,jj)<0.2: continue
                px=cx+(ux*(ii+L/2)+vx*(jj+Dp/2))/MPP; py=cy+(uy*(ii+L/2)+vy*(jj+Dp/2))/MPP
                ok=True
                for sa in (-0.5,0,0.5):
                    for sb in (-0.5,0.5):
                        qx=int(round(px+(ux*sa*L+vx*sb*Dp)/MPP)); qy=int(round(py+(uy*sa*L+vy*sb*Dp)/MPP))
                        if not(0<=qy<m.shape[0] and 0<=qx<m.shape[1] and m[qy,qx]) or have[qy+y0,qx+x0]: ok=False
                if ok:
                    X,Z=px2w(px+x0,py+y0); out.append([rnd(X),rnd(Z),L,Dp,rnd(ang),fl,k])
print(len(out)); import collections; print(collections.Counter(o[6] for o in out))
json.dump(out,open(D+'fill15.json','w'))
