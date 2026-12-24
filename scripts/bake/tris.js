(()=>{const T=__taihe,{scene,camera}=T,V=camera.position.constructor,M4=camera.matrixWorld.constructor,C=scene.fog.color.constructor;
const x0=-186,z0=-96,X1=x0+376,Z1=z0+208,pos=[],col=[],avg=new Map(),names={};
const mean=t=>{let c=avg.get(t);if(c)return c;c=new C(.5,.5,.5);try{const k=document.createElement('canvas');k.width=k.height=16;const g=k.getContext('2d');g.drawImage(t.image,0,0,16,16);const d=g.getImageData(0,0,16,16).data;let r=0,q=0,b=0,m=0;for(let i=0;i<d.length;i+=4)if(d[i+3]>128){r+=d[i];q+=d[i+1];b+=d[i+2];m++}if(m)c.setRGB(r/m/255,q/m/255,b/m/255,'srgb')}catch{}avg.set(t,c);return c};
const M=new M4(),I=new M4(),v=[new V,new V,new V],eg=T.enter?.group;scene.updateMatrixWorld(true);const f=x=>Math.min(.72,Math.max(.03,x));
scene.traverse(m=>{if(!m.isMesh||!m.visible)return;let top='';for(let p=m;p;p=p.parent){if(!p.visible||p===eg||p===T.people.group)return;top+='|'+p.name}if(/grass|trees|jets|water|glow|sky|snow|moon|flag|city-far/i.test(top))return;
const g=m.geometry,P=g.attributes.position,ix=g.index,mats=Array.isArray(m.material)?m.material:[m.material],n=ix?ix.count:P.count,groups=g.groups.length&&Array.isArray(m.material)?g.groups:[{start:0,count:n,materialIndex:0}];
for(let k=0;k<(m.isInstancedMesh?m.count:1);k++){M.copy(m.matrixWorld);if(m.isInstancedMesh){m.getMatrixAt(k,I);M.multiply(I)}
for(const gr of groups){const mt=mats[gr.materialIndex??0];if(!mt||(mt.transparent&&mt.opacity<.6)||mt.blending===2)continue;const c=(mt.color??new C(.3,.3,.3)).clone();if(mt.map)c.multiply(mean(mt.map));
for(let i=gr.start;i<Math.min(gr.start+gr.count,n);i+=3){for(let j=0;j<3;j++)v[j].fromBufferAttribute(P,ix?ix.getX(i+j):i+j).applyMatrix4(M);const mx=k=>Math.max(v[0][k],v[1][k],v[2][k]),mn=k=>Math.min(v[0][k],v[1][k],v[2][k]);
if(mx('x')<x0-90||mn('x')>X1+90||mx('z')<z0-90||mn('z')>Z1+90||mn('y')>400)continue;for(let j=0;j<3;j++)pos.push(v[j].x,v[j].y,v[j].z);col.push(f(c.r),f(c.g),f(c.b));const nm=top+' '+(mt.name||'');names[nm]=(names[nm]??0)+1}}}});
const A=new Float32Array(pos.length+col.length);A.set(pos);A.set(col,pos.length);window.__tri=new Blob([A.buffer]);const h0=T.env.hour,sun=[6,8,10,12,14,16,18].map(h=>{T.env.setTime(h);const s=T.env.sunDir;return[s.x,s.y,s.z].join(' ')});T.env.setTime(h0);
return{n:pos.length/9,sun,names:Object.entries(names).sort((a,b)=>b[1]-a[1]).slice(0,40)}})()
