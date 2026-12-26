// One vertex-colour mesh per moving mount. Sizes in local metres for gear,
// in units of the body's radius for headpieces. Share across identical mounts.
import * as T from 'three';
import { LOOKS } from './looks.js';
import { artSet } from './art-set.js';

export function craft() {
  const positions=[], colors=[];
  function part(geometry, color, x,y,z, w,h,d, angle=0, tilt=0) {
    geometry.scale(w,h,d).rotateX(tilt).rotateZ(angle).translate(x,y,z);
    const rgb=new T.Color(color), p=geometry.attributes.position;
    for(let i=0;i<(geometry.index?.count ?? p.count);i++) {
      const v=geometry.index ? geometry.index.getX(i) : i;
      positions.push(p.getX(v),p.getY(v),p.getZ(v));
      colors.push(rgb.r,rgb.g,rgb.b);
    }
  }
  return {
    part,
    // Fold an accessory from dressPart into a static display.
    append(g) {
      const {position, color}=g.attributes;
      positions.push(...position.array);
      colors.push(...color.array);
    },
    box:(...args)=>part(new T.BoxGeometry(),...args),
    gem:(...args)=>part(new T.OctahedronGeometry(.5),...args),
    petal:(...args)=>part(new T.SphereGeometry(.5,8,5),...args),
    finish(){
      const g = new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      g.computeVertexNormals();
      return g;
    },
  };
}

export function ornament(drawing, kind) {
  const {dark,metal,gem:stone,light,cloth,crest}=artSet(drawing);
  const {box,gem,petal,finish}=craft();
  const roll=kind==='roll', fly=kind==='fly';
  const jewel = crest==='crown' ? box : gem;
  if(kind==='wing'){
    // Local X points from the wing root toward the outer feathers.
    for(let i=0;i<3;i++){
      const x=.63+i*.11;
      if(crest==='spurs') {
        box(dark,x,.11+i*.065,.35,.128,.373-i*.06,.11,-.81);
        gem(i===1?stone:metal,x,.164+i*.059,.416,.105,.274,.07,-.81);
      } else if(crest==='plumes') {
        petal([cloth,metal,light][i],x,.037+i*.045,.32,.42-i*.064,.21,.18,-.55);
      } else if(crest==='bolts') {
        box(dark,x,.07,.35,.099,.31,.095,-.48);
        box(i===1?light:metal,x,.09,.371,.055,.22,.08,-.48);
      } else {
        box(i===0?cloth:metal,x,.085+i*.072,.29,.135,.15,.21);
      }
    }
    jewel(stone,.85,.031,.41,.205,.23,.08);
    return finish();
  }
  // The bridge sits above the eyes, leaving the face and species colours visible.
  for(const s of [-1,1]){
    const x = s*.71;
    const a = .26*s;
    box(dark,x*.7,.68,.49,.88,.21,.44,a);
    box(metal,x*.7,.72,.73,.81,.09,.07,a);
    if (crest==='spurs') {
      box(cloth,s*.89,.72,.46,.46,.33,.34,s*.28);
      box(dark,s*.62,.82,.78,.74,.49,.21,s*.22);
      box(stone,s*.62,.82,.91,.61,.31,.09,s*.22);
      for(let i=0;i<3;i++)gem(metal,s*(.71+i*.21),1.14,.37,.23,.55-i*.09,.27,-s*.57);
    } else if (crest==='plumes') {
      for(let i=0;i<3;i++) {
        const t = i*.4+.3;
        petal([cloth,metal,light][i],s*(.72+t*.21),.8-i*.095,.16,.43,1.32-i*.13,.35,-t*s,-.5);
      }
      petal(stone,x,.65,.66,.24,.33,.16);
    } else if (crest==='bolts') {
      box(dark,x,.77,.21,.44,.59,.82,s*.16);
      box(cloth,x,.77,.27,.37,.4,.84,s*.16);
      box(dark,s*.89,.92,.09,.28,1.03,.32,-s*.54);
      box(metal,s*.87,.98,.10,.15,.98,.33,-s*.54);
      for(let i=0;i<3;i++)box(light,x,.65+.12*i,.705,.21,.052,.052,-s*.17);
    } else if (crest==='antler') {
      box(cloth,x,.82,.26,.32,.65,.45);
      for(let i=0;i<3;i++)box(i===2?light:metal,s*(.69+.13*i),.95+.2*i,.19,.19,.29,.21);
      box(metal,s*1.03,1.10,.19,.46,.13,.18);
      gem(stone,s*1.23,1.24,.18,.17,.31,.16);
    } else {
      for(let i=0;i<4;i++) {
        box(dark,s*(.63+.135*i),.77+.152*i,.16,.39,.47,.47);
        box(i===3?light:metal,s*(.63+.135*i),.81+.152*i,.41,.26,.28,.12);
      }
      box(cloth,s*.74,.62,.56,.35,.23,.28);
      box(stone,s*.74,.62,.71,.14,.11,.06);
    }
    if(kind==='scuttle'){
      // A tapered collar runs back along both shoulders, behind the muzzle.
      const scale=crest==='plumes'?petal:crest==='bolts'?gem:box;
      for(let i=0;i<3;i++) {
        scale(i===1?metal:cloth,s*.84,.12-i*.096,-.65-i*.39,.49,.65,.68,-.31*s,-.46);
        jewel(i===1?light:stone,s*1.06,.14-i*.096,-.66-i*.39,.15,.29,.36);
      }
    }
    if (roll) {
      for(let i=0;i<6;i++){
        const angle = i*Math.PI/3;
        jewel(i%2?metal:cloth,s*.92,Math.sin(angle)*.35,Math.cos(angle)*.35,.54,.33,.33);
      }
    }
    if (fly) {
      // The small ear pendants hang clear of both wing pivots.
      box(metal,s*.905,.46,.57,.056,.41,.06);
      jewel(stone,s*.905,.23,.57,.22,.32,.21);
    }
  }
  jewel(dark,0,.68,.81,.56,.63,.19);
  jewel(metal,0,.68,.91,.4,.48,.13);
  jewel(stone,0,.69,1,.26,.31,.095);
  return finish();
}

// Only built-in, unchanged looks may be stylised. Keep the edge at exactly the
// same tip as bladeEnds(), including a cutlass's offset, and the grip on +Y.
export function dressPart(drawing, look) {
  const set=artSet(drawing), id=look?.id, base=LOOKS[id];
  if(!set || !base || JSON.stringify(look.parts)!==JSON.stringify(base.parts) ||
    look.socket!==base.socket || look.sheath!==base.sheath || look.grip2!==base.grip2) return null;
  if(id==='blade' && (drawing==='pixel'||drawing==='retro')) return null; // existing GLB
  const {box,gem,petal,part,finish}=craft();
  const {dark,metal,light,gem:stone,cloth}=set;
  const mark=drawing==='retro'?box:drawing==='cel'?petal:gem;
  // Authored copper trim. Preserve the socket, blade length and reference
  // tip. Leave the original drawing and bespoke author geometry alone.
  if(look.trim==='copper' && id==='vest') {
    const [leather,copper]=look.tint || ['#793642','#d76b32'];
    const band=(color,y,top,bottom,h,d)=>part(new T.CylinderGeometry(top,bottom,1,10),
      color,0,y,0,1,h,d);
    band(dark,0,.237,.2,.439,.75);
    for(let i=0;i<3;i++){
      const w=.242-.011*i, y=.106-i*.101;
      band(i===0?leather:copper,y,w,w+.008,.113,.745);
      band(metal,y-.047,w+.009,w+.009,.014,.745);
    }
    band(leather,-.166,.23,.224,.074,.77);
    for(const s of [-1,1]) {
      petal(dark,s*.213,.121,0,.157,.15,.286);
      petal(copper,s*.215,.152,0,.167,.123,.302);
      petal(metal,s*.216,.14,0,.172,.05,.313);
      for(const t of [-1,1]){
        box(leather,s*.106,.065,t*.159,.052,.333,.034,-s*.57);
        box(metal,s*.106,.065,t*.178,.011,.336,.012,-s*.57);
        gem(metal,s*.145,.146,t*.179,.044,.044,.024);
      }
    }
    gem(metal,0,-.012,.191,.152,.189,.073);
    gem(stone,0,-.012,.221,.091,.115,.051);
    box(metal,0,-.166,.179,.121,.071,.038);
    box(dark,0,-.166,.204,.084,.046,.017);
    return finish();
  }
  if(look.trim==='copper' && id==='cutlass') {
    // Each bevel follows the same centre line, narrowing to the true tip.
    const profile=[[.108,0,.051],[.42,-.016,.05],[.677,-.017,.064],[.817,.004,.064],[.94,.04,0]];
    for(let i=1;i<profile.length;i++) {
      const [a,b,w]=profile[i-1], [y,z,r]=profile[i];
      for(const [color,l,h] of [[dark,-1,-.5],['#df7138',-.5,.54],[light,.54,1],[metal,-.1,.06]]){
        const x=(l===-.1?.023:.019);
        const g=new T.BufferGeometry();
        const pts=[];
        const edge=[[a,b+w*l],[y,z+r*l],[y,z+r*h],[a,b+w*h]];
        for(const [u,v] of edge) pts.push(x,u,v);
        for(const [u,v] of edge) pts.push(-x,u,v);
        g.setAttribute('position',new T.Float32BufferAttribute(pts,3));
        g.setIndex([0,1,2,0,2,3,4,6,5,4,7,6,0,4,5,0,5,1,2,6,7,2,7,3]);
        part(g,color,0,0,0,1,1,1);
      }
    }
    box(dark,0,-.004,0,.048,.212,.046);
    for(let i=0;i<4;i++) box(metal,0,-.092+i*.052,0,.052,.018,.052);
    box(metal,0,.103,0,.063,.043,.299);
    box(metal,0,.021,-.114,.042,.207,.031,0,-.41);
    gem(metal,0,.107,0,.134,.159,.146);
    gem(stone,0,.107,0,.156,.102,.105);
    for(const s of [-1,1]) gem(cloth,0,.126,s*.144,.07,.117,.06);
    return finish();
  }
  if(id==='crossbow'){
    box(dark,0,.06,-.13,.084,.084,.61);
    box(cloth,0,-.023,.023,.062,.18,.065,0,.19);
    box(metal,0,.098,-.166,.089,.029,.53);
    for (const s of [-1,1]) {
      part(new T.BoxGeometry().rotateY(s*.32),dark,s*.156,.084,-.30,.352,.062,.131);
      box(metal,s*.312,.084,-.25,.039,.067,.07);
      part(new T.BoxGeometry().rotateY(s*.65),light,s*.151,.104,-.134,.396,.014,.022);
      box(metal,s*.033,.133,-.028,.018,.068,.044);
    }
    box(cloth,0,.119,-.19,.022,.024,.58);
    mark(stone,0,.121,-.47,.065,.059,.142);
    for(let i=0;i<3;i++)box(metal,0,.059,.066+i*.036,.091,.089,.014);
  } else if(id==='bow'){
    // In the fist: the limbs run along z, the belly and the string toward -y.
    box(cloth,0,0,0,.062,.074,.25);
    for(const s of [-1,1]){
      box(metal,0,-.002,s*.145,.07,.086,.04);
      box(dark,0,-.028,s*.29,.05,.062,.3,0,s*.18);
      box(light,0,-.012,s*.29,.018,.05,.28,0,s*.18);
      box(dark,0,-.122,s*.53,.042,.05,.27,0,s*.56);
      box(metal,0,-.17,s*.62,.05,.05,.07,0,s*.3);
      gem(stone,0,-.075,s*.425,.085,.1,.075);
    }
    mark(stone,0,.055,0,.075,.07,.11);
  } else if(id==='shield'){
    // Flat to the back of the hand: -x is out of the board.
    const n=9;
    part(new T.CylinderGeometry(.5,.5,1,n).rotateZ(Math.PI/2),dark,-.055,-.04,0,.05,.74,.74);
    part(new T.CylinderGeometry(.5,.5,1,n).rotateZ(Math.PI/2),metal,-.068,-.04,0,.042,.69,.69);
    part(new T.CylinderGeometry(.5,.5,1,n).rotateZ(Math.PI/2),cloth,-.08,-.04,0,.042,.58,.58);
    box(light,-.1,-.04,0,.022,.56,.07);
    box(light,-.1,-.04,0,.022,.07,.56);
    gem(metal,-.115,-.04,0,.12,.25,.25);
    mark(stone,-.15,-.04,0,.12,.13,.13);
  } else if(id==='staff'){
    box(dark,0,.2,0,.052,1.46,.052);
    for(let i=0;i<4;i++)box(metal,0,-.42+i*.3,0,.066,.03,.066);
    box(cloth,0,.02,0,.064,.2,.064);
    gem(metal,0,-.55,0,.09,.13,.09);
    box(metal,0,.92,0,.24,.05,.07);
    for(const s of [-1,1]){
      box(metal,s*.135,1.03,0,.042,.24,.05,0,s*-.22);
      gem(cloth,s*.115,1.2,0,.07,.15,.06);
    }
    gem(light,0,1.08,0,.15,.26,.15);
    gem(stone,0,1.08,0,.18,.17,.18);
  } else if(id==='pistol'){
    box(dark,0,.051,-.12,.063,.064,.308);
    box(metal,0,.076,-.126,.064,.025,.3);
    box(cloth,0,-.02,.02,.05,.15,.064,0,.2);
    for(let i=0;i<3;i++)box(metal,0,.053,-.25+i*.095,.076,.081,.021);
    mark(stone,0,.084,.018,.091,.068,.055);
    box(light,0,.113,-.23,.02,.04,.018);
  } else if (id==='charm'){
    box(dark,0,.075,0,.019,.12,.022);
    mark(metal,0,0,0,.15,.18,.13);
    mark(stone,0,.01,.048,.131,.12,.09);
    for(const s of [-1,1])box(cloth,s*.027,-.105,0,.029,.123,.04,s*.19);
  } else if(id==='vest'){
    box(dark,0,0,0,.44,.44,.29);
    for(const s of [-1,1]){
      box(cloth,s*.126,0,0,.215,.411,.313);
      box(metal,s*.126,.064,0,.047,.35,.326,s*-.55);
    }
    box(metal,0,-.152,0,.482,.059,.33);
    mark(stone,0,-.06,.18,.103,.127,.053);
  } else {
    const spear=id==='spear', curve=id==='cutlass', cut=drawing==='ink';
    const guard=spear?1.92:.105, start=spear?-.45:-.11, end=spear?2.2:curve?.94:1.02;
    const body=end-guard, z=curve?.04:0;
    box(dark,0,(start+guard)/2,0,.048,guard-start,.048);
    for(let i=0;i<(spear?10:4);i++) box(i%2?cloth:metal,0,start+.022+i*(spear?.23:.052),0,.052,.023,.052);
    const width=spear?.121:cut?.143:.107;
    box(dark,0,guard+body*.43,z*.55,.048,body*.86,width);
    box(light,0,guard+body*.46,z*.6+.008,.052,body*.82,width*.67);
    box(stone,0,guard+body*.35,z*.6,.055,body*.63,.017);
    mark(light,0,end-body*.135,z,.061,body*.27,width*.86);
    for(const s of [-1,1]){
      box(metal,0,guard,s*.073,.072,.047,.174,0,s*(cut?.12:.44));
      mark(cloth,0,guard+.035,s*.158,.082,.094,.091);
    }
    mark(stone,0,guard,0,.109,.17,.146);
    if (curve)box(metal,0,.014,-.116,.048,.20,.042,0,-.26);
    if (spear) for(let i=0;i<3;i++)box(cloth,0,1.78-i*.033,.082+i*.059,.049,.26,.069,0,-.35);
  }
  return finish();
}

export function actorWardrobe(actors) {
  const material=new T.MeshLambertMaterial({vertexColors:true});
  const shelves=new Map(), attached=[];
  // Capture local axes before the first animation, including scaled skeletons.
  function add({f,m,body}) {
    const {rig}=m;
    const mount=new T.Group();
    let kind;
    if(m.made) {
      kind=body.move;
      const r=body.collider.radius;
      if(!(r>0)) return;
      // Pick a broad, forward facial mass if the author supplied one. This
      // keeps a short shell and a long snout from wearing the same offset.
      const anchor=body.parts.filter(p=>!p.role && (p.shape==='ball'||p.shape==='box') && p.size[0]>=1.3*r)
        .sort((a,b)=>b.at[1]+b.at[2]-a.at[1]-a.at[2])[0];
      if(anchor && kind!=='roll'){
        mount.position.fromArray(anchor.at);
        mount.scale.setScalar(Math.min(r*1.12,anchor.size[0]*.5));
      }else {
        mount.position.set(0, r, 0);
        mount.scale.setScalar(r);
      }
      if(kind==='fly')for(const {joint,side} of rig.wings){
        const piece=joint.children[0];
        const w=piece?.geometry.parameters?.width;
        if(!w)continue;
        const tip=new T.Group(); joint.add(tip);
        tip.scale.set(side*w,w,w);
        tip.position.x=piece.position.x-side*w*.5;
        attached.push({pet:!!f.pet || f.side==='ally',mount:tip,kind:'wing'});
      }
      rig.lift.add(mount);
    } else if(m.quad) {
      kind='quad';rig.head.add(mount);
      mount.scale.setScalar(body.size.length*.18);
      mount.position.z=body.size.length*.135;
    } else if(rig.B && rig.rest?.Head && !m.soldier && !rig.uniform) {
      kind='biped';
      const bone=rig.B('Head');
      const rest=bone.matrixWorld.clone().invert().multiply(new T.Matrix4().setPosition(rig.rest.Head));
      rest.decompose(mount.position,mount.quaternion,mount.scale);
      mount.scale.multiplyScalar(.171);mount.position.y+=.058;
      bone.add(mount);
    } else return;
    attached.push({pet:!!f.pet || f.side==='ally',mount,kind});
  }
  actors.forEach(add);
  let count=0;
  return {
    add,
    get count(){return count;},
    set(drawing,pin){
      count=0;
      for(const item of attached){
        const {pet,mount,kind}=item;
        const fixed=pin && pet;
        if (!fixed) item.pinned=undefined;
        else if (item.pinned===undefined) item.pinned=item.active || null;
        const selected=artSet(drawing) && fixed ? item.pinned : drawing;
        item.active=selected;
        mount.clear();
        if(!artSet(selected)) continue;
        const key=selected+'/'+kind;
        if(!shelves.has(key)) shelves.set(key,ornament(selected,kind));
        const mesh=new T.Mesh(shelves.get(key),material);
        mesh.name='crest-'+key;
        mount.add(mesh);
        if(kind!=='wing')count++;
      }
    },
  };
}
