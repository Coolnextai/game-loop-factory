// Decorations never participate in traces or target selection. Use the same
// sockets as the moving body, the rotating stock and the gameplay muzzle.
import * as T from 'three';
import { craft } from './finery.js';

const sides=[-1,1], iron='#30253f', ruby='#b72b32', fire='#ff6020', edge='#ffbd53', bone='#ffecbc';
function shell(kind){
  const c=craft();
  const king=kind==='crown', flying=kind==='fly';
  for(const s of sides){
    if(kind==='roll'){
      // Bronze side wheels, swept exhaust, visor and a bright furnace mouth.
      const axle=(color,r,w,x)=>c.part(new T.CylinderGeometry(r,r,w,10),color,s*x,.436,0,1,1,1,Math.PI/2);
      axle(iron,.341,.105,.354);
      axle(ruby,.266,.111,.378);
      axle(edge,.158,.118,.404);
      c.gem(iron,s*.488,.436,0,.251,.19,.19);
      c.box('#6a293f',s*.193,.677,.278,.376,.143,.187,s*.464);
      c.gem(edge,s*.169,.68,.386,.391,.061,.074,s*.449);
      c.gem(fire,s*.161,.547,.46,.224,.081,.084,s*.279);
      c.gem(iron,s*.237,.789,-.081,.246,.421,.312,-s*.364);
      c.gem(bone,s*.344,.948,-.149,.162,.407,.143,-s*.627,-.338);
    }else if(flying){
      c.gem(iron,s*.319,.625,.014,.592,.227,.515,s*.4);
      c.gem('#c34fff',s*.338,.721,-.104,.582,.114,.541,s*.4);
      for(let i=0;i<3;i++){
        c.gem(i===1?'#98fafa':'#4547a0',s*(.163+i*.04),.55+i*.057,-.59,.131,.13,1.089-i*.206,s*.1,-.23);
      }
      c.gem('#ffe788',s*.142,.578,.335,.201,.064,.077,.27*s);
    }else{
      // Layered claw guards and asymmetric hooked mandibles. The crowned
      // variant has a back fan wide enough to read behind its shield.
      c.gem(iron,s*.486,.521,.361,.563,.323,.606,s*.277);
      for(let i=0;i<3;i++){
        c.gem(i===1?edge:king?ruby:'#25928b',s*.516,.636-i*.037,.29+i*.149,.49-i*.024,.166,.287,s*.224);
        c.gem(king?fire:'#167c7b',s*(.29+i*.049),.718-i*.077,-.187-i*.122,.304,.437,.474,-s*.5,-.65);
      }
      c.box(iron,s*.16,.627,.387,.316,.099,.113,s*.23);
      c.gem(fire,s*.16,.564,.473,.203,.082,.08,s*.23);
      c.gem(bone,s*.248,.36,.495,.108,.298,.142,-s*.371);
      if(king){
        for(let i=0;i<4;i++){
          const a=.37+i*.267,x=s*Math.sin(a),y=Math.cos(a);
          c.gem(iron,x*.647,.614+y*.66,-.312,.306,.846,.257,-s*a,-.19);
          c.gem(i%2?ruby:fire,x*.712,.614+y*.729,-.204,.182,.623,.136,-s*a,-.19);
          c.gem(edge,x*1.027,.614+y*1.023,-.412,.122,.304,.143,-s*a);
        }
        c.gem(edge,s*.174,.818,.35,.476,.127,.133,s*.63);
        c.gem(ruby,s*.759,.427,.409,.334,.51,.314,-s*.474);
      }
    }
  }
  if(king){
    c.gem(iron,0,.997,.212,.416,.696,.241);
    c.gem(edge,0,.997,.282,.299,.554,.206);
    c.gem('#ff2730',0,.997,.346,.172,.365,.132);
  }else if(kind==='roll'){
    c.gem(iron,0,.376,.44,.528,.233,.134);
    for(let i=-1;i<=1;i++)c.box(i?fire:bone,i*.088,.376,.511,.057,.146-Math.abs(i)*.045,.043);
  }else if(flying)c.gem('#9ffff7',0,.666,.262,.115,.264,.162);
  return c.finish();
}

export function raiders(){
  const shapes=new Map();
  return actor=>{
    const {f,body,m}=actor;
    if(!f.lane || f.pet || !m.made)return null;
    const kind=f.def.rage?.arrowWard?'crown':body.move;
    if(!['roll','fly','scuttle','crown'].includes(kind))return null;
    if(!shapes.has(kind))shapes.set(kind,shell(kind));
    const mat=new T.MeshLambertMaterial({vertexColors:true});
    const mesh=new T.Mesh(shapes.get(kind),mat);
    mesh.visible=false;
    const lift=m.rig.lift;
    lift.add(mesh);
    // Attack progress comes from the same one-second bite timer as damage.
    // Wind back, then snap into contact. Never displace the simulation body.
    let last=0,impact=0;
    return (show,dt,reduced,hit)=>{
      mesh.visible=show;
      const {f}=actor;
      const bite=f.gnawT || 0;
      if(bite<last && last>.8 && f.steerOut?.gnaw) impact=.14;
      last=bite;
      impact=Math.max(0,impact-dt);
      const wind=Math.max(0,(bite-.55)/.45);
      const animate=show && f.hp>0 && !reduced;
      lift.rotation.x=animate ? -.34*wind+impact*2.9 : 0;
      lift.position.z=animate ? -.11*wind+impact*1.31 : 0;
      mat.emissive.setRGB(hit*2.4+wind*.49,wind*.108,0);
    };
  };
}

// Accents merged into the fixed half of the defence so neither the cost
// nor the active light count depends on the number of individual fittings.
export function revetment(out,s){
  const c=craft();
  if(s.hire || s.frost || s.lit)return;
  if(s.ranged){
    const bronze=s.pierced?'#b3603a':'#98502f';
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,x=Math.sin(a),z=Math.cos(a), rib=craft();
      rib.box(iron,0,.286,.565,.19,.193,.281);
      rib.box(bronze,0,.55,.512,.126,.695,.147,0,-.237);
      rib.box(edge,0,.382,.604,.162,.072,.126);
      c.append(rib.finish().rotateY(a));
      c.gem(bone,x*.648,.344,z*.648,.09,.09,.09);
    }
    for(const h of [.262,1.146])c.part(new T.CylinderGeometry(1,1,1,12),edge,0,h,0,.532,.064,.532);
    const enamel=s.pierced?ruby:'#106667';
    for(let i=0;i<4;i++){
      const panel=craft();
      panel.box(iron,0,.805,.47,.479,.631,.113);
      panel.box(enamel,0,.827,.541,.408,.517,.048);
      panel.gem(enamel,0,.596,.541,.405,.357,.049);
      panel.gem(edge,0,.831,.58,.279,.367,.06);
      panel.gem(iron,0,.831,.607,.14,.203,.028);
      for(const sign of sides){
        panel.box(edge,sign*.216,.964,.563,.044,.362,.042);
        panel.gem(edge,sign*.221,1.103,.581,.104,.11,.075);
      }
      c.append(panel.finish().rotateY(i*Math.PI/2));
    }
  }else{
    for(const side of sides){
      for(const x of [-.84,0,.84]){
        c.box('#5c4346',x,.588,side*.318,.116,.955,.083);
        for(const y of [.354,.869])c.gem(edge,x,y,side*.376,.141,.141,.071);
      }
      c.gem(iron,0,.622,.374*side,.673,.859,.119);
      c.gem('#147570',0,.622,.42*side,.524,.706,.102);
      c.gem(edge,0,.622,.472*side,.284,.396,.056);
    }
  }
  out.append(c.finish().translate(0,s.deck || 0,0)); // on its deck
}

export function winch(arm,s){
  const c=craft(), heavy=s.pierced;
  const [x,y,z]=s.muzzle;
  for(const side of sides){
    const dx=side*(heavy ? .328:.213);
    c.box(iron,dx,-.108,0,.134,.243,.396);
    c.box(heavy?'#b66337':'#8e4637',dx,-.034,-.147,.14,.098,.518);
    c.gem(edge,dx,.037,-.331,.169,.216,.489);
    c.box(heavy?'#c1373c':'#137573',dx,-.089,0,.143,.222,.304);
    c.box(edge,dx,.027,0,.157,.069,.333);
    c.gem(bone,dx,.116,0,.096,.145,.094);
  }
  c.box(iron,0,-.152,0,heavy ? .738:.445,.073,.159);
  const claw=new T.Mesh(c.finish(),arm.material);
  arm.add(claw);
  return (load,enabled)=>{
    claw.visible=enabled;
    claw.position.set(x,y,(z-.85)*(1-load)-(.31+z*.12)*load);
  };
}

// Fragments for confirmed deaths, broken wards and damaged defences.
// A single bounded batch survives the busiest volley and needs no textures.
export function fragments(scene){
  const limit=128;
  const pos=new T.BufferAttribute(new Float32Array(limit*12*3),3).setUsage(T.DynamicDrawUsage);
  const rgb=new T.BufferAttribute(new Float32Array(pos.array.length),3).setUsage(T.DynamicDrawUsage);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',pos);
  geo.setAttribute('color',rgb);
  geo.setDrawRange(0,0);
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false}));
  mesh.frustumCulled=false;mesh.visible=false;
  scene.add(mesh);
  const pool=Array.from({length:limit},()=>({life:0}));
  const palette=[bone,fire,edge,'#773646','#537078','#61faff','#d5ffff','#cd8244','#703839'].map(c=>new T.Color(c));
  let cursor=0, seed=0;
  function burst([x,y,z],h,kind){
    const ward=kind==='ward', wood=kind==='wood';
    const count=wood?6:ward?21:13;
    for(let i=0;i<count;i++){
      const a=i*2.39996+seed, v=(1.8+.47*(i%5))*(ward?1.39:1);
      Object.assign(pool[cursor],{
        x,y:y+h,z,angle:a,dx:Math.sin(a)*v,dz:Math.cos(a)*v,dy:1.22+.497*(i%7),
        size:(wood ? .065:ward ? .127:.105)*(1+.25*(i%3)),age:0,life:.355+.05*(i%5),
        shade:palette[ward?5+i%2:wood?7+i%2:i%5],
      });
      cursor=(cursor+1)%limit;
    }
    seed=(seed+.27)%6.28;
  }
  function step(dt,enabled){
    let n=0;
    for(const p of pool){
      if(!p.life)continue;
      if(!enabled || (p.age+=dt)>=p.life){p.life=0;continue;}
      const t=p.age,x=p.x+t*p.dx,y=p.y+t*(p.dy-8.2*t),z=p.z+t*p.dz;
      const r=p.size*(1-t/p.life), s=Math.sin(p.angle+t*9)*r,c=Math.cos(p.angle+t*9)*r;
      const {r:red,g,b}=p.shade;
      for(let k=0;k<4;k++){
        const d=k===0?-1:k===1?1:0, f=k===2?-1:k===3?1:0;
        // Two intersecting shards with both faces visible from overhead.
        const a=k%2?1:-1;
        pos.setXYZ(n,x+c,y+r,z+s);
        pos.setXYZ(n+1,x-s*a+(k<2?0:c*a),y+r*(f-d)*.19,z+c*a+(k<2?0:s*a));
        pos.setXYZ(n+2,x-c,y-r,z-s);
        for(let j=0;j<3;j++)rgb.setXYZ(n+j,red,g,b);
        n+=3;
      }
    }
    geo.setDrawRange(0,n);
    mesh.visible=n>0;
    if(n)pos.needsUpdate=rgb.needsUpdate=true;
  }
  return {step,burst};
}

// A pennant is attached to the actual leader, a winding crossbow to the
// actual shooter. Reused bodies may get a different rank on the next night.
const ranks=new Map();
function insignia(role){
  const c=craft();
  if(role==='captain') {
    // Spread the silk behind the bearer so it still reads when seen from
    // above. The crest sits outside the health strip, even on a small body.
    c.box(iron,-.36,.41,-.14,.077,1.66,.077);
    c.gem(edge,-.36,1.31,-.14,.21,.32,.21);
    c.box(edge,-.36,1.015,-.46,.071,.71,.071,0,.98);
    for(let i=0;i<9;i++){
      const x=-.476-i*.144,y=1.01-.095*Math.sin(i*.67),z=-.45-.033*i;
      const h=.819-.19*Math.max(0,i-6);
      c.box(i%4===0?'#c31720':'#fb3420',x,y,z,.155,h,.093,0,.98);
      for(const s of sides)c.box(edge,x,y+h*.28*s,z+h*.415*s,.159,.077,.112,0,.98);
    }
    for(const s of sides)c.box(bone,-.98,.941,-.562,.095,.4,.099,s*.77,.96);
    c.gem('#fffab7',-.98,1.02,-.615,.34,.19,.34);
  }else if(role==='shield'){
    c.box(iron,0,0,.452,.988,1.36,.138);
    c.box(ruby,0,0,.529,.87,1.217,.064);
    c.gem(edge,0,.038,.584,.582,.88,.075);
  }else if(role==='rider'){
    c.petal('#813f31',0,-.356,0,.86,.736,1.685);
    c.petal('#693530',0,.098,.798,.426,.826,.624,0,.396);
    c.box(edge,.466,.184,.608,.086,.084,2.664);
    c.gem(bone,.465,.185,1.981,.17,.175,.426);
  }else if(role==='mortar'){
    c.gem(iron,0,.42,0,.62,.56,.6);
    c.gem(fire,0,.86,0,.24,.3,.24);
  }else if(role==='archer' || role==='battery'){
    c.box(iron,0,0,.23,.16,.13,.97);
    c.box(fire,0,.076,.28,.055,.056,.91);
    c.gem(edge,0,.08,.75,.16,.14,.27,0,1.57);
    for(const s of sides) {
      c.part(new T.BoxGeometry(.81,1,.113).rotateY(.42*s),iron,s*.36,.02,.3,1,.128,1);
      c.part(new T.BoxGeometry(.81,1,.113).rotateY(.42*s),edge,s*.36,.085,.3,1,.033,1);
      c.gem(fire,s*.72,.045,.135,.182,.212,.208);
      c.part(new T.BoxGeometry(.83,.024,.024).rotateY(-s*.45),bone,s*.36,.052,-.041,1,1,1);
    }
  }else{
    for(const s of sides){
      c.box(iron,s*.39,-.18,.21,.239,.343,.52,s*.3);
      c.gem(edge,s*.43,-.12,.54,.187,.226,.569,0,1.4);
    }
  }
  return c.finish();
}
export function squadGear(actor){
  if(!actor.f.lane || !actor.f.squadRole || actor.m.rig?.grips?.length)return;
  let mesh,rank;
  return (reduced,overhead)=>{
    const {f,m}=actor, role=f.squadRole;
    if(mesh)mesh.visible=false;
    if(!role || role==='flank' || f.hp<=0)return;
    if(rank!==role){
      rank=role;
      if(!ranks.has(role))ranks.set(role,insignia(role));
      if(!mesh){
        mesh=new T.Mesh(ranks.get(role),new T.MeshLambertMaterial({vertexColors:true}));
        m.root.add(mesh);
      }else mesh.geometry=ranks.get(role);
    }
    mesh.visible=true;
    const gun=role==='archer' || role==='battery';
    const wind=gun?f.siegeDraw || 0:f.charge?.t<0?.9:0;
    const height=gun?.85:role==='shield'?.55:role==='rider'?.62:1;
    mesh.position.y=f.ch.T.height*height+(actor.body.hover || 0);
    mesh.position.z=reduced?0:-wind*.19;
    mesh.rotation.z=role==='shield' && f.shieldT>0?1.2:0;
    mesh.position.x=mesh.rotation.z?-.56:0;
    mesh.scale.setScalar(role==='battery'?1.75:overhead && gun?1.3:1);
    const glint=f.inspired?.68:role==='captain'?.275:gun?.11:0;
    mesh.material.emissive.setRGB(wind+glint,.18*wind+.22*glint,.05*wind);
  };
}
