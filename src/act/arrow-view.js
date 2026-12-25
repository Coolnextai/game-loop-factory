import * as T from 'three';
import { craft } from './finery.js';

// What a shot carries is told by its colour and its girth: an element, or the wild one that spat it.
const looks={fire:['#ff7a2e',1.25],ice:['#a9f0ff',1.25],water:['#3fb4ff',1.25],thunder:['#d79bff',1.25],
  gust:['#c9ffd8',1.5],kind2:['#bfe9ff',1.2],kind3:['#ffcf6a',1.7],kind4:['#e2b4ff',1.2]};
// Local +z follows velocity and the origin is the *tip*. No intended
// endpoint is known to the renderer. Keep one draw per 32 live shafts.
export function arrowView(scene, groundAt) {
  const arrow=craft();
  arrow.box('#ffd477',0,0,-.536,.053,.053,.828);
  arrow.gem('#f2ffff',0,0,-.137,.179,.163,.274);
  arrow.box('#42322d',0,0,-.247,.076,.076,.069);
  for (const a of [0,Math.PI/2]) arrow.box('#fff4bf',0,0,-.875,.18,.036,.204,a);
  arrow.box('#ff9728',0,0,-.754,.075,.075,.07);
  const geometry=arrow.finish();
  const material=new T.MeshBasicMaterial({vertexColors:true});
  const shadow=new T.CircleGeometry(1,8).rotateX(-Math.PI/2);
  const shade=new T.MeshBasicMaterial({color:'#1f1321',opacity:.32,transparent:true,depthWrite:false});
  const pose=new T.Object3D(), tint=new T.Color(), batches=[];
  const size=32;
  function group() {
    const shafts=new T.InstancedMesh(geometry,material,size);
    const ground=new T.InstancedMesh(shadow,shade,size);
    for(const mesh of [shafts,ground]) {
      mesh.count=0;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.frustumCulled=false;
      scene.add(mesh);
    }
    return {shafts,ground};
  }
  // Set the instance colour attribute before the first draw, even with
  // zero live arrows. The renderer can now prepare the actual batch shader.
  const first=group();
  first.shafts.setColorAt(0,tint);
  batches.push(first);
  return (arrows,overhead)=>{
    for(const b of batches) b.shafts.count=b.ground.count=0;
    for(let i=0;i<arrows.length;i++){
      const ar=arrows[i], [x,y,z]=ar.pos, [dx,dy,dz]=ar.vel;
      const {shafts,ground}=batches[Math.floor(i/size)] ||= group();
      const pellet=!ar.spec.bolt && !ar.spec.thrown && !ar.spec.grav;
      const look=looks[ar.spec.look], orb=ar.spec.orb;
      const width=(ar.spec.pierce?1.3:1)*(look?.[1] || 1)*(orb?1.9*(ar.spec.big || 1):1)*(overhead?1.95:1);
      const length=(ar.spec.thrown?2.8:ar.spec.pierce?1.32:1)*(overhead?1.21:1);
      pose.position.set(x,y,z);
      pose.scale.set(width,width,orb ? .52*(ar.spec.big || 1) : pellet ? .16 : length);
      pose.lookAt(x+dx,y+dy,z+dz);
      pose.updateMatrix();
      shafts.setColorAt(shafts.count,tint.set(look?look[0]:ar.from.side==='foe'?'#ff6b49':ar.spec.pierce?'#87edff':'#ffffff'));
      shafts.setMatrixAt(shafts.count++,pose.matrix);
      // A small shadow separates the arc from the road when seen from above.
      if (groundAt && ar.stuck<0 && ar.spec.grav) {
        const h=groundAt(x,z);
        if (h!=null && h<y && y-h<8) {
          pose.position.set(x,h+.052,z);
          pose.rotation.set(0,Math.atan2(dx,dz),0);
          pose.scale.set(.067*width,1,.28*length);
          pose.updateMatrix();
          ground.setMatrixAt(ground.count++,pose.matrix);
        }
      }
    }
    for(const {shafts,ground} of batches) {
      shafts.visible=shafts.count>0;
      ground.visible=ground.count>0;
      if(shafts.visible) shafts.instanceMatrix.needsUpdate=shafts.instanceColor.needsUpdate=true;
      if(ground.visible) ground.instanceMatrix.needsUpdate=true;
    }
  };
}
