"""Downloads the square round the school from Overture Maps (release 2026-12-16) into a folder: python3 fetch.py <folder>. Needs pyarrow, shapely, requests."""
from overture import *
import sys
out=sys.argv[1]
box=(114.90,32.57,116.33,33.77)
def go(a):
    th,ty,cols=a
    t=get(th,ty,box,cols); pq.write_table(t,out+'/full_'+ty+'.parquet')
from concurrent.futures import ThreadPoolExecutor
with ThreadPoolExecutor(3) as e: list(e.map(go,[('divisions','division',None),('transportation','segment',None),('base','water',None),('base','land_use',None),('base','land_cover',None),('base','infrastructure',None),('divisions','division_area',None),('buildings','building',['bbox','geometry','height','num_floors','class','sources'])]))
