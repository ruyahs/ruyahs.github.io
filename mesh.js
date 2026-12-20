import * as THREE from './three-bundle.js';
import {ConvexHull} from './three-bundle.js';

/* Shared point-cloud -> simple polygon builders (used by scan.html and camera.html). */
function snap(p,size){            // average points sharing a coarse cell
  if(size<.002)return p;
  const m=new Map();
  for(let i=0;i<p.length;i+=3){
    const k=Math.floor(p[i]/size)+','+Math.floor(p[i+1]/size)+','+Math.floor(p[i+2]/size);
    const e=m.get(k);if(e){e[0]+=p[i];e[1]+=p[i+1];e[2]+=p[i+2];e[3]++}else m.set(k,[p[i],p[i+1],p[i+2],1]);
  }
  const o=new Float32Array(m.size*3);let j=0;
  for(const e of m.values()){o[j++]=e[0]/e[3];o[j++]=e[1]/e[3];o[j++]=e[2]/e[3]}
  return o;
}

/* ---------- mesh builders ---------- */
class Builder{
  constructor(){this.v=[];this.idx=[];this.edges=[]}
  add(poly,inside){            // convex polygon (array of Vector3); winds outward relative to `inside`
    const base=this.v.length/3;
    for(const q of poly)this.v.push(q.x,q.y,q.z);
    const n=new THREE.Vector3().crossVectors(poly[1].clone().sub(poly[0]),poly[2].clone().sub(poly[0]));
    const flip=n.dot(poly[0].clone().sub(inside))<0;
    for(let i=1;i<poly.length-1;i++){flip?this.idx.push(base,base+i+1,base+i):this.idx.push(base,base+i,base+i+1)}
    for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length];this.edges.push(a.x,a.y,a.z,b.x,b.y,b.z)}
  }
  done(){return {verts:new Float32Array(this.v),idx:new Uint32Array(this.idx),edges:new Float32Array(this.edges)}}
}
function vecs(p){const a=[];for(let i=0;i<p.length;i+=3)a.push(new THREE.Vector3(p[i],p[i+1],p[i+2]));return a}

function hullMesh(p){
  const pts=vecs(p);if(pts.length<4)return null;
  let h;try{h=new ConvexHull().setFromPoints(pts)}catch(e){return null}
  const v=[],idx=[],edges=[];
  // shared vertices so OBJ export is watertight
  const map=new Map(),vid=pt=>{const k=pt.x+','+pt.y+','+pt.z;let i=map.get(k);if(i===undefined){i=v.length/3;map.set(k,i);v.push(pt.x,pt.y,pt.z)}return i};
  for(const f of h.faces){
    const ids=[];let e=f.edge;do{ids.push(vid(e.head().point));
      const tw=e.twin&&e.twin.face;
      if(!tw||tw.normal.dot(f.normal)<.995){const a=e.prev.head().point,b=e.head().point;edges.push(a.x,a.y,a.z,b.x,b.y,b.z)}
      e=e.next}while(e!==f.edge);
    idx.push(ids[0],ids[1],ids[2]);
  }
  return {verts:new Float32Array(v),idx:new Uint32Array(idx),edges:new Float32Array(edges)};
}
function hull2D(pts){           // monotone chain on {x,z}
  pts=pts.slice().sort((a,b)=>a.x-b.x||a.z-b.z);
  const cr=(o,a,b)=>(a.x-o.x)*(b.z-o.z)-(a.z-o.z)*(b.x-o.x);
  const lo=[];for(const q of pts){while(lo.length>=2&&cr(lo[lo.length-2],lo[lo.length-1],q)<=0)lo.pop();lo.push(q)}
  const up=[];for(let i=pts.length-1;i>=0;i--){const q=pts[i];while(up.length>=2&&cr(up[up.length-2],up[up.length-1],q)<=0)up.pop();up.push(q)}
  lo.pop();up.pop();return lo.concat(up);
}
function prism(b,poly,y0,y1){
  if(poly.length<3)return;
  const inside=new THREE.Vector3(poly.reduce((s,q)=>s+q.x,0)/poly.length,(y0+y1)/2,poly.reduce((s,q)=>s+q.z,0)/poly.length);
  b.add(poly.map(q=>new THREE.Vector3(q.x,y0,q.z)),inside);
  b.add(poly.map(q=>new THREE.Vector3(q.x,y1,q.z)),inside);
  for(let i=0;i<poly.length;i++){
    const a=poly[i],c=poly[(i+1)%poly.length];
    b.add([new THREE.Vector3(a.x,y0,a.z),new THREE.Vector3(c.x,y0,c.z),new THREE.Vector3(c.x,y1,c.z),new THREE.Vector3(a.x,y1,a.z)],inside);
  }
}
function layersMesh(p,n){
  const pts=vecs(p);if(pts.length<4)return null;
  let lo=1e9,hi=-1e9;for(const q of pts){lo=Math.min(lo,q.y);hi=Math.max(hi,q.y)}
  if(hi-lo<1e-4)return null;
  const b=new Builder(),step=(hi-lo)/n;
  for(let i=0;i<n;i++){
    const y0=lo+i*step,y1=y0+step;
    // pad the band a little so neighbouring slices overlap without gaps
    const band=pts.filter(q=>q.y>=y0-step*.25&&q.y<=y1+step*.25);
    if(band.length>=3)prism(b,hull2D(band),y0,y1);
  }
  return b.done();
}
function boxMesh(p,oriented){
  const pts=vecs(p);if(pts.length<2)return null;
  let ang=0;
  if(oriented){
    let mx=0,mz=0;for(const q of pts){mx+=q.x;mz+=q.z}mx/=pts.length;mz/=pts.length;
    let sxx=0,szz=0,sxz=0;for(const q of pts){const dx=q.x-mx,dz=q.z-mz;sxx+=dx*dx;szz+=dz*dz;sxz+=dx*dz}
    ang=.5*Math.atan2(2*sxz,sxx-szz);
  }
  const c=Math.cos(ang),s=Math.sin(ang);
  let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9,y0=1e9,y1=-1e9;
  for(const q of pts){const u=q.x*c+q.z*s,w=-q.x*s+q.z*c;x0=Math.min(x0,u);x1=Math.max(x1,u);z0=Math.min(z0,w);z1=Math.max(z1,w);y0=Math.min(y0,q.y);y1=Math.max(y1,q.y)}
  const back=(u,w)=>new THREE.Vector3(u*c-w*s,0,u*s+w*c);
  const poly=[back(x0,z0),back(x1,z0),back(x1,z1),back(x0,z1)];
  const b=new Builder();prism(b,poly,y0,y1);return b.done();
}


export {snap,hullMesh,layersMesh,boxMesh};
