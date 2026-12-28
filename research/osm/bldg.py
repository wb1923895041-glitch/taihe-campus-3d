import numpy as np, cv2, json, math
from scipy import ndimage as ndi
from geo import *
from classify import names
from PIL import Image
c=np.load(D+'cls15.npy'); I=names.index
a=np.asarray(Image.open(D+'mosaic.png').convert('RGB')).astype(int)
dark=(a[...,0]<214)
b=np.load(D+'bldgwarm.npy')
roadish=np.isin(c,[I('white'),I('sec'),I('pri'),I('trunk'),I('casing')])
lab,n=ndi.label(b)
out=[]; nclus=0
def rnd(v,k=1): return round(float(v),k)
for i,s in enumerate(ndi.find_objects(lab)):
    m=(lab[s]==i+1); npx=m.sum()
    if npx<3: continue
    y0,x0=s[0].start,s[1].start
    pad=np.zeros((m.shape[0]+4,m.shape[1]+4),bool); pad[2:-2,2:-2]=m
    ring=ndi.binary_dilation(pad,iterations=1)&~pad
    ys,xs=np.nonzero(ring); ys=ys+y0-2; xs=xs+x0-2; ok=(ys>=0)&(xs>=0)&(ys<c.shape[0])&(xs<c.shape[1])
    if roadish[ys[ok],xs[ok]].mean()>0.45 and npx<20: continue
    cnts,_=cv2.findContours(pad.astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
    cnt=max(cnts,key=cv2.contourArea).astype(np.float32)
    (cx,cy),(w,h),ang=cv2.minAreaRect(cnt)
    w+=1; h+=1
    area=npx*MPP*MPP; fill=npx/max(w*h,1)
    dr=dark[s][m].mean()
    if (fill<0.72 and area>500) or (area>1500 and dr>0.3):
        # a block of houses drawn so close that their outlines run together: rows of houses in its outline, turned with it
        nclus+=1
        t=math.radians(ang); ux,uy=math.cos(t),math.sin(t); vx,vy=-uy,ux
        HW,HD,GAP=rnd(11+3*((i*7)%5)/4),9.0,2.0  # house along, across (m)
        L=max(w,h)*MPP; 
        for jj in np.arange(-max(w,h)*MPP/2, max(w,h)*MPP/2, HD+GAP+3*((i%3)/2)):
            for ii in np.arange(-L/2, L/2, HW+GAP):
                px=cx+(ux*(ii+HW/2)+vx*(jj+HD/2))/MPP; py=cy+(uy*(ii+HW/2)+vy*(jj+HD/2))/MPP
                # its four corners inside the block
                inside=0
                for sa in (-0.4,0.4):
                    for sb in (-0.4,0.4):
                        qx=int(round(px+(ux*sa*HW+vx*sb*HD)/MPP)); qy=int(round(py+(uy*sa*HW+vy*sb*HD)/MPP))
                        if 0<=qy<pad.shape[0] and 0<=qx<pad.shape[1] and pad[qy,qx]: inside+=1
                if inside>=4:
                    X,Z=px2w(px+x0-2+0.5,py+y0-2+0.5); out.append([rnd(X),rnd(Z),HW,HD,rnd(ang),1,2])
        continue
    X,Z=px2w(cx+x0-2+0.5,cy+y0-2+0.5)
    out.append([rnd(X),rnd(Z),rnd(w*MPP),rnd(h*MPP),rnd(ang),rnd(fill,2),0])
print(len(out),'clusters',nclus)
json.dump(out,open(D+'bldg15.json','w'))
