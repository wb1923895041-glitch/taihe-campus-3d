import math, numpy as np
D='/home/claude/work/osm/'
x0,y0,S=np.load(D+'mosaic_meta.npy')
LAT0,LON0=33.164470,115.610065
def merc(lat,lon,z=15):
    n=256*2**z
    x=(lon+180)/360*n
    y=(1-math.log(math.tan(math.radians(lat))+1/math.cos(math.radians(lat)))/math.pi)/2*n
    return x*S,y*S
OXP,OYP=merc(LAT0,LON0); OXP-=x0; OYP-=y0
# metres per mosaic px (ground), at origin lat
MPP=156543.03392*math.cos(math.radians(LAT0))/2**15/S
def px2w(px,py): return ((px-OXP)*MPP,(py-OYP)*MPP)
def w2px(x,z): return (OXP+x/MPP, OYP+z/MPP)
