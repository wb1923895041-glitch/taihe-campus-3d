import numpy as np, math
from scipy import ndimage as ndi
NB=[(-1,-1),(-1,0),(-1,1),(0,-1),(0,1),(1,-1),(1,0),(1,1)]
def trace(sk):
    sk=sk.copy(); H,W=sk.shape
    # thin diagonal stair pixels so each pixel has at most the neighbours it needs
    deg=ndi.convolve(sk.astype(np.uint8),np.ones((3,3),np.uint8),mode='constant')-1
    deg[~sk]=0
    isnode=sk&(deg!=2)
    visited=set(); lines=[]
    def nbrs(y,x):
        for dy,dx in NB:
            yy,xx=y+dy,x+dx
            if 0<=yy<H and 0<=xx<W and sk[yy,xx]: yield yy,xx
    def walk(a,b):
        path=[a,b]; prev=a; cur=b
        while not isnode[cur]:
            nxt=None
            for n in nbrs(*cur):
                if n!=prev and n not in path[-3:]:
                    e=(min(cur,n),max(cur,n))
                    if e in visited: continue
                    nxt=n; break
            if nxt is None: break
            visited.add((min(cur,nxt),max(cur,nxt))); prev,cur=cur,nxt; path.append(cur)
        return path
    for y,x in np.argwhere(isnode):
        for n in nbrs(y,x):
            e=(min((y,x),n),max((y,x),n))
            if e in visited: continue
            visited.add(e); lines.append(walk((y,x),n))
    # loops without a node
    rest=sk.copy()
    for l in lines:
        for p in l: rest[p]=False
    for y,x in np.argwhere(rest):
        if not rest[y,x]: continue
        isnode[y,x]=True
        for n in nbrs(y,x):
            e=(min((y,x),n),max((y,x),n))
            if e in visited: continue
            visited.add(e); l=walk((y,x),n); lines.append(l)
            for p in l: rest[p]=False
        rest[y,x]=False
    return lines,deg
def dp(pts,eps):
    pts=np.asarray(pts,float)
    if len(pts)<3: return pts
    a,b=pts[0],pts[-1]; d=b-a; L=math.hypot(*d)
    if L<1e-9: dist=np.hypot(*(pts-a).T)
    else: dist=np.abs(d[0]*(pts[:,1]-a[1])-d[1]*(pts[:,0]-a[0]))/L
    i=int(np.argmax(dist))
    if dist[i]>eps: return np.vstack([dp(pts[:i+1],eps)[:-1],dp(pts[i:],eps)])
    return np.array([a,b])
def bridge(sk, reach=28, back=6):
    H,W=sk.shape; sk=sk.copy()
    k=ndi.convolve(sk.astype(int),np.ones((3,3),int),mode='constant')
    ep=np.argwhere(sk&(k==2)); lab,_=ndi.label(sk,structure=np.ones((3,3))); added=0
    for y,x in ep:
        ys,xs=np.nonzero(sk[max(0,y-back):y+back+1,max(0,x-back):x+back+1])
        if len(ys)<3: continue
        cy=ys.mean()+max(0,y-back); cx=xs.mean()+max(0,x-back); dy,dx=y-cy,x-cx; L=math.hypot(dy,dx)
        if L<1: continue
        dy/=L; dx/=L
        for t in range(3,reach+1):
            hit=None
            for side in (0,-1,1):   # a little to either side as well
                yy=int(round(y+dy*t-dx*side)); xx=int(round(x+dx*t+dy*side))
                if 0<=yy<H and 0<=xx<W and sk[yy,xx] and (lab[yy,xx]!=lab[y,x] or t>back+2): hit=(yy,xx); break
            if hit:
                for u in range(t+1):
                    sk[int(round(y+(hit[0]-y)*u/t)),int(round(x+(hit[1]-x)*u/t))]=True
                added+=1; break
    return sk,added
