// g++ -O3 -march=native -fopenmp bake.cpp -lembree4 ; in: tris.bin (n*9 float32 pos, then n*3 float32 colour), sun.txt (7 xyz) ; out: light.bin
#include <embree4/rtcore.h>
#include <cstdio>
#include <vector>
#include <cmath>
#include <algorithm>
#include <cstdint>
#include <cstdlib>
using namespace std; struct V{float x,y,z;}; V operator+(V a,V b){return{a.x+b.x,a.y+b.y,a.z+b.z};} V operator*(V a,float k){return{a.x*k,a.y*k,a.z*k};} V operator*(V a,V b){return{a.x*b.x,a.y*b.y,a.z*b.z};} float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;} V norm(V a){return a*(1/sqrtf(max(dot(a,a),1e-20f)));}
const int nx=188,ny=16,nz=104,NH=7; const float x0=-186,y00=0.8,z0=-96,S=2; const double SUN_SCALE=0.5;
int main(int c,char**v){ int N=atoi(v[1]); FILE*f=fopen("tris.bin","rb"); fseek(f,0,SEEK_END); size_t nt=ftell(f)/48; rewind(f);
 RTCDevice D=rtcNewDevice(0); RTCScene sc=rtcNewScene(D); RTCGeometry g=rtcNewGeometry(D,RTC_GEOMETRY_TYPE_TRIANGLE); float*P=(float*)rtcSetNewGeometryBuffer(g,RTC_BUFFER_TYPE_VERTEX,0,RTC_FORMAT_FLOAT3,12,nt*3); unsigned*I=(unsigned*)rtcSetNewGeometryBuffer(g,RTC_BUFFER_TYPE_INDEX,0,RTC_FORMAT_UINT3,12,nt); fread(P,4,nt*9,f); vector<V> col(nt); fread(col.data(),12,nt,f); fclose(f); for(size_t i=0;i<nt*3;i++)I[i]=i; rtcSetSceneBuildQuality(sc,RTC_BUILD_QUALITY_HIGH); rtcCommitGeometry(g); rtcAttachGeometry(sc,g); rtcCommitScene(sc);
 V sun[NH]; f=fopen("sun.txt","r"); for(auto&s:sun)fscanf(f,"%f %f %f",&s.x,&s.y,&s.z); fclose(f);
 int n=nx*ny*nz; vector<double> sky(n*4),back(n*4),su(n*4*NH),di(n*4*NH);
 auto hit=[&](V o,V d,V&p,V&nn,V&al){RTCRayHit r; r.ray={o.x,o.y,o.z,0,d.x,d.y,d.z,0,INFINITY,0xffffffff,0,0}; r.hit.geomID=RTC_INVALID_GEOMETRY_ID; rtcIntersect1(sc,&r); if(r.hit.geomID==RTC_INVALID_GEOMETRY_ID)return false; nn=norm({r.hit.Ng_x,r.hit.Ng_y,r.hit.Ng_z}); if(dot(nn,d)>0)nn=nn*-1; p=o+d*r.ray.tfar; al=col[r.hit.primID]; return true;};
 auto occ=[&](V o,V d){RTCRay r={o.x,o.y,o.z,0,d.x,d.y,d.z,0,INFINITY,0xffffffff,0,0}; rtcOccluded1(sc,&r); return r.tfar<0;};
 #pragma omp parallel for schedule(dynamic,64)
 for(int i=0;i<n;i++){ int x=i%nx,y=i/nx%ny,z=i/nx/ny; uint64_t s=i*0x9E3779B97F4A7C15ull+12345; auto R=[&]{s^=s>>12;s^=s<<25;s^=s>>27;return (float)((s*2685821657736338717ull)>>40)/16777216.f;}; for(int k=0;k<4;k++)R();
  auto ball=[&](float a0,float b0){float Z=a0*2-1,a=b0*6.2831853f,q=sqrtf(max(0.f,1-Z*Z));return V{q*cosf(a),Z,q*sinf(a)};};
  V o={x0+x*S,y00+y*S,z0+z*S}; double*K=&sky[i*4],*B=&back[i*4];
  for(int k=0;k<N;k++){ float r1=(k+R())/N; V d=ball(r1,R()),p,nn,a,p2,n2,a2; /* stratified in height */
   if(!hit(o,d,p,nn,a)){ if(d.y>0){K[0]++;K[1]+=d.x;K[2]+=d.y;K[3]+=d.z;} else {for(int q=0;q<3;q++)B[q]+=.2; for(int h=0;h<NH;h++){double m=.2*max(sun[h].y,0.f);double*U=&su[(h*n+i)*4],*W=&di[(h*n+i)*4];for(int q=0;q<3;q++)U[q]+=m;W[0]+=d.x*m;W[1]+=d.y*m;W[2]+=d.z*m;}} continue;}
   p=p+nn*.03f; V e=norm(nn+ball(R(),R())*.999f),bk; bool h2=hit(p,e,p2,n2,a2); if(h2)bk=a*a2*.3f; else bk=a*(e.y>0?1.f:.2f); B[0]+=bk.x;B[1]+=bk.y;B[2]+=bk.z; V q2=p2+n2*.03f;
   for(int h=0;h<NH;h++){ if(sun[h].y<=0)continue; V t={0,0,0}; float nl=dot(nn,sun[h]); if(nl>0&&!occ(p,sun[h]))t=t+a*nl; if(h2){float m=dot(n2,sun[h]); if(m>0&&!occ(q2,sun[h]))t=t+a*a2*m;} double*U=&su[(h*n+i)*4],*W=&di[(h*n+i)*4]; double l=t.x*.2126+t.y*.7152+t.z*.0722; U[0]+=t.x;U[1]+=t.y;U[2]+=t.z;W[0]+=d.x*l;W[1]+=d.y*l;W[2]+=d.z*l; }
  }}
 for(auto*a:{&sky,&back,&su,&di})for(auto&q:*a)q/=N;
 vector<char> bad(n); int inside=0; for(int i=0;i<n;i++)if(sky[i*4]<.004)bad[i]=1,inside++;
 auto fill=[&](double*a){vector<char> ok(n);for(int i=0;i<n;i++)ok[i]=!bad[i]; for(int it=0;it<5;it++){vector<int> add; for(int i=0;i<n;i++){if(ok[i])continue;int x=i%nx,y=i/nx%ny,z=i/nx/ny;double c=0,t[4]={0,0,0,0};for(int dz=-1;dz<2;dz++)for(int dy=-1;dy<2;dy++)for(int dx=-1;dx<2;dx++){int X=x+dx,Y=y+dy,Z=z+dz;if(X<0||Y<0||Z<0||X>=nx||Y>=ny||Z>=nz)continue;int j=(Z*ny+Y)*nx+X;if(!ok[j])continue;double w=1/(abs(dx)+abs(dy)*1.5+abs(dz));c+=w;for(int q=0;q<4;q++)t[q]+=a[j*4+q]*w;} if(c){for(int q=0;q<4;q++)a[i*4+q]=t[q]/c;add.push_back(i);}} for(int i:add)ok[i]=1;}};
 vector<uint8_t> out((size_t)n*(8+8*NH)); auto put=[&](size_t at,int i,double x){out[at+i]=(uint8_t)lround(min(1.,max(0.,x))*255);}; auto root=[&](double x){return sqrt(max(x,0.)/SUN_SCALE);};
 fill(sky.data());fill(back.data()); for(int i=0;i<n*4;i++){put(0,i,i%4?sky[i]+.5:sky[i]);put(n*4,i,i%4==3?1:root(back[i]));}
 for(int h=0;h<NH;h++){double*a=&su[(size_t)h*n*4],*b=&di[(size_t)h*n*4];fill(a);fill(b);for(int i=0;i<n*4;i++){int j=i-i%4;double L=max(1e-4,a[j]*.2126+a[j+1]*.7152+a[j+2]*.0722);put((size_t)n*8+(size_t)h*n*8,i,i%4==3?1:root(a[i]));put((size_t)n*12+(size_t)h*n*8,i,i%4==3?1:b[i]/L*.5+.5);}}
 f=fopen("light.bin","wb");fwrite(out.data(),1,out.size(),f);fclose(f);printf("tris %zu inside %d\n",nt,inside);}
