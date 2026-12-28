// The visible radius is the actual trigger radius, including in motion.
// These are presentation choices only. No mesh carries gameplay semantics.
import * as THREE from 'three';

const ink={'水晶':0x7feaff,'树':0xc4f194,'门':0xb6a7ff,'人物':0xfdd483,'宝箱':0xffcc52,'火焰':0xff8b51};
export function landmark(g,s,makeLabel,fit) {
  const color=ink[s.look];
  const group=new THREE.Group();
  g.add(group);
  const rim=new THREE.Mesh(new THREE.RingGeometry(s.range-.07,s.range,64),
    new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide,transparent:true,opacity:.8,depthWrite:false}));
  rim.rotation.x=-Math.PI/2;
  rim.position.y=.055;
  g.add(rim);
  const add=(geo,x,y,z,fill,light=false)=>{
    const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:fill,flatShading:true,
      emissive:light?fill:0,emissiveIntensity:.35}));
    m.castShadow=true;
    m.position.set(x,y,z);
    group.add(m);
    return m;
  };
  const box=(x,y,z,w,h,d,fill)=>add(new THREE.BoxGeometry(w,h,d),x,y,z,fill);
  const gem=(x,y,z,r,fill)=>add(new THREE.OctahedronGeometry(r),x,y,z,fill,true);
  const wood=0x734236, brass=0xf3bb5f;
  let spin;
  switch(s.look) {
    case '水晶':
      add(new THREE.CylinderGeometry(.45,.62,.32,7),0,.16,0,0x536678);
      spin=gem(0,1.05,0,.48,color); spin.scale.y=1.45;
      break;
    case '树':
      add(new THREE.CylinderGeometry(.12,.24,1.25,7),0,.63,0,wood);
      for(let i=0;i<3;i++) add(new THREE.IcosahedronGeometry(.78-.09*i,0),
        [-.38,.39,0][i],[1.6,1.46,2.12][i],0,[0x398b64,0x65ac55,0xa4da63][i]);
      break;
    case '人物':
      for(const side of [-1,1]) {
        box(side*.13,.32,0,.21,.64,.25,0x383654);
        box(side*.32,.89,0,.18,.56,.23,0x42728d).rotation.z=.16*side;
      }
      add(new THREE.CylinderGeometry(.28,.38,.71,7),0,.83,0,0x246c79);
      add(new THREE.IcosahedronGeometry(.32,1),0,1.46,0,0xffc779);
      for(const side of [-1,1]) box(.1*side,1.48,-.29,.05,.08,.05,0x392e38);
      add(new THREE.CylinderGeometry(.25,.49,.2,9),0,1.71,0,0x993949);
      box(0,1.19,0,.65,.13,.57,brass);
      break;
    case '火焰':
      for(let i=0;i<3;i++) box(0,.13,0,1.3,.2,.24,wood).rotation.y=i*Math.PI/3;
      spin=gem(0,.65,0,.48,color); spin.scale.y=1.55;
      gem(-.14,.49,-.22,.28,0xffdd62).scale.y=1.6;
      break;
    case '宝箱':
      box(0,.52,0,1.32,.92,.82,wood);
      box(0,.63,0,1.37,.08,.86,brass);
      for(const side of [-1,1]) box(side*.44,.52,0,.1,1,.88,brass);
      box(0,.6,-.43,.23,.27,.09,0xffdf58);
      break;
    case '门':
      for(const side of [-1,1]) {
        box(side*.91,1.1,0,.26,2.2,.3,0x4c5368);
        box(side*.91,.23,0,.44,.46,.42,0x82758e);
      }
      box(0,2.19,0,2.42,.26,.48,0x645a73);
      spin=gem(0,2.17,-.24,.21,color);
      break;
  }
  let label,last;
  return (site,t,eye,feet)=>{
    g.position.fromArray(site.at);
    if (last!==site.hint) {
      if (label) { g.remove(label); label.material.map?.dispose(); label.material.dispose(); }
      last=site.hint;
      label=makeLabel(site.name+(last?' · '+last:''));
      label.position.y=['树','门'].includes(site.look)?3.1:2.36;
      g.add(label);
    }
    if (eye) fit(label,eye,g.position);
    // A marker can also be the spawn. Let the player see their body inside it.
    const d=Math.hypot(feet[0]-site.at[0],feet[2]-site.at[2]);
    group.visible=d>.8;
    rim.material.opacity=site.hot?1:site.active ? .8 : .3;
    group.scale.setScalar(site.active?1:.72);
    if (spin) spin.rotation.y=t*1.6;
  };
}
