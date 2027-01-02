import requests,sys,time,re,os,io,json
import pyarrow.parquet as pq, pyarrow as pa, pyarrow.compute as pc
from concurrent.futures import ThreadPoolExecutor
B='https://overturemaps-us-west-2.s3.amazonaws.com/';REL='release/2026-12-16.0/'
S=requests.Session()
ad=requests.adapters.HTTPAdapter(pool_maxsize=32,max_retries=5);S.mount('https://',ad)
def ls(p):
    out=[];tok=None
    while 1:
        r=S.get(B,params={'list-type':2,'prefix':p,**({'continuation-token':tok} if tok else {})}).text
        out+=[(k,int(s)) for k,s in re.findall(r'<Key>([^<]+)</Key>.*?<Size>(\d+)</Size>',r)]
        m=re.search(r'<NextContinuationToken>([^<]+)',r)
        if not m:return [o for o in out if o[0].endswith('.parquet')]
        tok=m[1]
class R(io.RawIOBase):
    def __init__(s,k,n): s.k=k;s.n=n;s.p=0
    def seekable(s):return True
    def readable(s):return True
    def tell(s):return s.p
    def seek(s,o,w=0): s.p=o if w==0 else s.p+o if w==1 else s.n+o; return s.p
    def read(s,n=-1):
        if n<0:n=s.n-s.p
        if n==0:return b''
        r=S.get(B+s.k,headers={'Range':f'bytes={s.p}-{s.p+n-1}'});r.raise_for_status();s.p+=len(r.content);return r.content
    def readinto(s,b): d=s.read(len(b));b[:len(d)]=d;return len(d)
def get(theme,typ,box,cols=None):
    x0,y0,x1,y1=box;files=ls(f'{REL}theme={theme}/type={typ}/');t=time.time()
    def one(f):
        for a in range(4):
            try:
                pf=pq.ParquetFile(R(*f));md=pf.metadata;names=[md.schema.column(i).path for i in range(md.num_columns)]
                ix={k:names.index('bbox.'+k) for k in('xmin','xmax','ymin','ymax')};rg=[]
                for g in range(md.num_row_groups):
                    st=lambda k:md.row_group(g).column(ix[k]).statistics
                    if st('xmin').min<=x1 and st('xmax').max>=x0 and st('ymin').min<=y1 and st('ymax').max>=y0: rg.append(g)
                if not rg:return None
                tb=pf.read_row_groups(rg,columns=cols);b=tb['bbox'].combine_chunks()
                fl=lambda k:pc.struct_field(b,k)
                return tb.filter(pc.and_(pc.and_(pc.less_equal(fl('xmin'),x1),pc.greater_equal(fl('xmax'),x0)),pc.and_(pc.less_equal(fl('ymin'),y1),pc.greater_equal(fl('ymax'),y0))))
            except Exception as e: err=e
        raise err
    with ThreadPoolExecutor(16) as ex: r=[x for x in ex.map(one,files) if x is not None and x.num_rows]
    print(theme,typ,len(files),'files',sum(x.num_rows for x in r),'rows',round(time.time()-t),'s',flush=True)
    return pa.concat_tables(r,promote_options='permissive') if r else None
