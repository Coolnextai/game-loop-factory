import * as T from 'three';
import { LOOKS } from './looks.js';
import { shineOf, tempered } from './temper.js';

// The standard blade in each grade's metal, made once each (temper.js).
const worked = new WeakMap();
export function gradedBlade(part, tier) {
  if (!worked.has(part)) worked.set(part, new Map());
  const all = worked.get(part);
  if (!all.has(tier)) { part.updateWorldMatrix?.(true, false); const geometry = tempered(part.geometry, 'blade', tier, part.matrixWorld); all.set(tier, { geometry, shine: shineOf('blade', tier, geometry) }); }
  return all.get(tier);
}

// Preselect colours on a small RGB cube once. One texture read per pixel even
// if an artist adds more swatches. The last six ramps keep night and snow readable.
export const swatches = [
  '211b35','352445','57305a','8b426d','c46b87','f497a2','ffccd1','fff5ed',
  '56203b','922141','cd2b33','f05430','ff8a42','ffb45e','ffde84','fff5b5',
  '38203a','653241','974638','c5693f','df895a','eeac73','ffcc91','ffe5b8',
  '203746','165354','1d7a59','479c52','77b64a','acd04c','dfe673','f8fa9d',
  '18283e','104360','146877','00998c','1fc2a3','66dca7','9dedd4','d8fbea',
  '272354','34377c','37539d','3877bd','3a9dda','69cbea','a6e3f9','dffcff',
  '211938','3a2a64','51419c','7060bf','9586e2','bdabed','dfc8fc','f7e9ff',
  '1b2133','2f354b','474d68','626f89','8b97af','b1bfd0','d8e7f0','ffffff',
];

export function indexedPalette() {
  const bytes = new Uint8Array(32*32*32*4);
  const values = swatches.map(c=>c.match(/../g).map(x=>parseInt(x,16)));
  for(let i=0;i<32768;i++){
    const r=(i%32)*255/31, g=(i>>5&31)*255/31, b=(i>>10)*255/31;
    let nearest, best=Infinity;
    for(const rgb of values){
      const diff=(rgb[0]-r)**2+1.33*(rgb[1]-g)**2+.89*(rgb[2]-b)**2;
      if (diff<best) { nearest=rgb;best=diff; }
    }
    bytes.set(nearest,i*4);bytes[i*4+3]=255;
  }
  const texture=new T.DataTexture(bytes,1024,32);
  texture.needsUpdate=true;
  return texture;
}

// Overlay only the unmodified standard blade. Respect custom colours, gun
// and equipment changes. The new mesh belongs to the same grip as the trail.
export function pixelWeapon(rig) {
  const normal=JSON.stringify(LOOKS.blade.parts);
  const pairs=[rig.inHand, rig.onBack].filter(Boolean).map(joint=>({joint}));
  let previous, last, grade;
  return (part, weapon)=>{
    const tier=weapon?.tier;
    if(part===previous && last===rig.edge && grade===tier) return;
    previous=part;last=rig.edge;grade=tier;
    const enabled=part&&weapon?.id==='blade'&&weapon.socket===LOOKS.blade.socket&&weapon.sheath===LOOKS.blade.sheath&&
      weapon.grip2===LOOKS.blade.grip2&&JSON.stringify(weapon.parts)===normal;
    for(const p of pairs){
      if (p.skin) p.skin.visible=false;
      for(const child of p.joint.children) if (child!==p.skin) child.visible=!enabled;
      if(!enabled) continue;
      if(!p.skin) {
        p.skin=new T.Mesh(part.geometry,new T.MeshLambertMaterial({vertexColors:true}));
        p.skin.name='pixelBlade';
        p.skin.castShadow=true;
        p.joint.add(p.skin);
      }
      const own=tier!=null ? gradedBlade(part,tier) : null;
      p.skin.geometry=own?.geometry || part.geometry;
      p.skin.clear();if(own?.shine)p.skin.add(own.shine.clone());
      const seat=own ? new T.Matrix4() : part.matrixWorld;
      p.skin.matrixAutoUpdate=false;
      // A coat may displace the sheathed mesh. Copy its local fit, never the socket.
      const worn = p.joint.children.find(child => child !== p.skin);
      if (worn) {
        worn.updateMatrix();
        p.skin.matrix.multiplyMatrices(worn.matrix, seat);
      } else p.skin.matrix.copy(seat);
      p.skin.visible=true;
    }
  };
}

// Turn rounded parts of a creator's creature into steps in their own local
// space. Each visible strip is one quad. No per-cube draws and no changes to
// original joints, silhouettes' extents, tint materials, AI or colliders.
export function steppedPart(source) {
  const shape=source.type;
  const ball=shape==='SphereGeometry', cone=shape==='ConeGeometry';
  if(!ball && !cone && shape!=='CylinderGeometry') return null;
  const p=source.parameters;
  const r=ball || cone ? p.radius : Math.max(p.radiusBottom,p.radiusTop);
  const h=ball ? 2*r : p.height;
  const n=r<.09?3:r<.19?5:9, rows=ball?n:cone?6:2;
  const vertices=[], indices=[];
  function occupied(x,y,z){
    if (x<0||x>=n||y<0||y>=rows||z<0||z>=n) return false;
    const v=(y+.5)/rows;
    const radius=ball?Math.sqrt(1-(2*v-1)**2):cone?1-v:(p.radiusBottom*(1-v)+p.radiusTop*v)/r;
    return (2*(x+.5)/n-1)**2+(2*(z+.5)/n-1)**2 <= radius*radius;
  }
  const size=[n,rows,n], scale=[r*2/n,h/rows,r*2/n];
  for(let axis=0;axis<3;axis++) for(const sign of [-1,1]){
    const u=(axis+1)%3, v=(axis+2)%3;
    for(let layer=0;layer<size[axis];layer++) for(let row=0;row<size[v];row++){
      let start=-1;
      for(let col=0;col<=size[u];col++){
        const p=[0,0,0];p[axis]=layer;p[u]=col;p[v]=row;
        const inside=occupied(...p);p[axis]+=sign;
        if(inside&&!occupied(...p)){ if(start<0)start=col;continue; }
        if(start<0)continue;
        const i=vertices.length/3;
        p[axis]=layer+(sign>0?1:0);
        for(const [x,y] of [[start,row],[col,row],[col,row+1],[start,row+1]]){
          p[u]=x;p[v]=y;vertices.push(...p.map((f,j)=>(f-size[j]*.5)*scale[j]));
        }
        if(sign>0) indices.push(i,i+1,i+2,i,i+2,i+3);
        else indices.push(i,i+2,i+1,i,i+3,i+2);
        start=-1;
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setIndex(indices);g.computeVertexNormals();
  g.userData.stepped=true;
  return g;
}

export function pixelActors(actors) {
  const originals=new Map(), shapes=new Map();
  return {
    restore(){
      for(const [mesh,geo] of originals)mesh.geometry=geo;
      originals.clear();
    },
    apply(){
      for(const {m} of actors) {
        if(!m.made) continue;
        m.rig.lift.traverse(mesh=>{
          if(!mesh.isMesh) return;
          const source=mesh.geometry;
          const key=source.type+JSON.stringify(source.parameters);
          if(!shapes.has(key)) shapes.set(key,steppedPart(source));
          const shape=shapes.get(key);
          if(shape) {
            originals.set(mesh,source);
            mesh.geometry=shape;
          }
        });
      }
    },
    get count(){return originals.size;},
  };
}
