import numpy as np, sys
from PIL import Image
PAL = {
 'land':0xf2efe9,'resi':0xe0dfdf,'park':0xc8facc,'white':0xffffff,'indu':0xebdbe8,'water':0xaad3df,
 'sec':0xf7fabf,'pri':0xfcd6a4,'school':0xffffe5,'comm':0xf2dad9,'trunk':0xf9b29c,'bldg':0xd9d0c9,
 'forest':0xadd19e,'casing':0xc7c7b4,'retail':0xffd6d1,'grass':0xcdebb0,'farm':0xeef0d5,'nodata':0x000000,
 'motor':0xe892a2,'rail':0x707070,'mead':0xcdebb0,'pitch':0xaae0cb,
}
names=list(PAL); cols=np.array([[(v>>16)&255,(v>>8)&255,v&255] for v in PAL.values()],float)
def classify(path, tol=14):
    a=np.asarray(Image.open(path).convert('RGB')).astype(float)
    H,W,_=a.shape; out=np.full((H,W),255,np.uint8); best=np.full((H,W),1e9)
    for i,c in enumerate(cols):
        d=np.abs(a-c).sum(2)
        m=d<best; best[m]=d[m]; out[m]=i
    out[best>tol]=254
    return out
if __name__=='__main__':
    src,dst=sys.argv[1:3]
    c=classify(src); np.save(dst,c)
    u,n=np.unique(c,return_counts=True)
    for k,v in zip(u,n): print(names[k] if k<len(names) else k, v)
