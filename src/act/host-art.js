// Costumes for the marching bodies. Every rigid joint has one shared,
// vertex-coloured surface. The fighter, not the costume, owns every timer.
import * as T from 'three';
import {craft} from './finery.js';
const iron='#292c44',steel='#586581',edge='#a5bbca',bright='#ffdfa0',gold='#e59945',
  wine='#79233b',red='#d54436',cream='#fff2cd',black='#211a30',oak='#7e4233',
  leather='#492a31',ruby='#ff542c',sides=[-1,1],pi=Math.PI;
const stock=new Map();
function mount(parent,key,mat,draw,x=0,y=0,z=0) {
  if(!stock.has(key)) {
    const c=kit(craft());
    draw(c);
    stock.set(key,c.finish());
  }
  const mesh=new T.Mesh(stock.get(key),mat);
  mesh.position.set(x,y,z);parent.add(mesh);
  return mesh;
}
// The shapes a costume is cut from, over anything that takes a part.
function kit(c) {
    c.ring=(color,x,y,z,r,t,roll=0,tilt=0)=>c.part(new T.TorusGeometry(r,t,5,16),color,x,y,z,1,1,1,roll,tilt);
    c.cone=(color,x,y,z,w,h,d,roll=0,tilt=0)=>c.part(new T.ConeGeometry(.5,1,7),color,x,y,z,w,h,d,roll,tilt);
    c.drum=(color,x,y,z,w,h,d,roll=0,tilt=0)=>c.part(new T.CylinderGeometry(.44,.5,1,10),color,x,y,z,w,h,d,roll,tilt);
    return c;
}
function emblem(c,x,y,z,k) {
  c.gem(gold,x,y,z,.28*k,.57*k,.095*k);
  c.gem(cream,x,y+.034*k,z+.03*k,.128*k,.3*k,.08*k);
  for(const s of sides){
    c.gem(gold,x+s*.16*k,y+.05*k,z,.102*k,.4*k,.072*k,-s*.88);
    c.gem(bright,x+s*.215*k,y+.18*k,z,.089*k,.23*k,.06*k,-s*.96);
  }
}
function cuirass(c,id,offset,sleeves=true) {
  const crown=id==='king',leader=id==='standard'||crown, heavy=id==='pavise'||crown,
    chest=heavy?.79:.636,trim=leader?gold:edge,mail=leader?wine:steel;
  const y=offset;
  // Overlapping tassets, studded sword belt and gorget.
  c.drum(iron,0,y+.94,0,chest*.96,.54,.54);
  for(let i=0;i<3;i++)c.drum(i%2?iron:mail,0,y+.717+i*.09,0,chest*(1.14-.074*i),.142,.608-i*.027);
  c.box(red,0,y+.8,.271,.232,.35,.067);
  c.gem(bright,0,y+.735,.317,.084,.139,.032);
  c.drum(leather,0,y+.989,0,chest,.158,.582);
  c.box(trim,0,y+.98,.305,.178,.134,.054);
  c.box(leather,0,y+.98,.338,.112,.067,.027);
  c.drum(iron,0,y+1.254,0,chest,.46,.58,pi);
  c.petal(mail,0,y+1.286,.035,chest*1.09,.443,.618);
  for(const s of sides) {
    c.box(trim,s*.143,y+1.186,.319,.312,.045,.042,s*.37);
    if(sleeves){
      c.drum(iron,s*chest*.609,y+1.129,.027,.257,.435,.278,-s*.132,-.24);
      c.petal(leather,s*chest*.655,y+.94,.118,.237,.284,.254);
    }
    for(let i=0;i<3;i++) {
      const x=s*(chest*.55+i*.041);
      c.drum(i===1?trim:mail,x,y+1.45-i*.082,0,(heavy?.486:.382)-i*.024,.153,.504-i*.034,s*.28);
    }
    c.gem(trim,s*chest*.63,y+1.417,.238,.094,.102,.051);
    c.gem(wine,s*.17,y+1.04,-.324,.582,1.23,.189,s*.104,.24);
    if(heavy)c.cone(gold,s*chest*.72,y+1.571,-.06,.159,.353,.149,-s*.36,-.19);
  }
  c.gem(trim,0,y+1.315,.358,.179,.224,.054);
  c.gem(red,0,y+1.315,.382,.092,.115,.032);
  c.drum(wine,0,y+1.473,0,.64,.16,.601);
  c.drum(red,0,y+1.524,0,.61,.093,.598);
  // Closed greathelm, slit visor, nasal ridge and cheek plates.
  const top=y+1.74;
  c.petal(black,0,top,0,.557,.539,.523);
  c.petal(leader?iron:steel,0,top+.084,-.019,.6,.486,.584);
  c.drum(trim,0,top+.069,.003,.634,.068,.644);
  c.box(black,0,top-.009,.245,.427,.136,.085);
  for(const s of sides){
    c.box(bright,s*.116,top-.007,.291,.132,.037,.027,s*.124);
    c.gem(mail,s*.203,top-.086,.134,.205,.375,.291,s*.304);
    c.drum(trim,s*.283,top-.007,.003,.106,.066,.106,pi/2);
    c.gem(trim,s*.134,top+.06,.287,.302,.081,.061,s*.212);
    if(crown)c.cone(gold,s*.207,top+.264,.019,.177,.529,.165,-s*.47);
  }
  c.gem(trim,0,top-.013,.293,.081,.302,.089);
  c.gem(iron,0,top-.13,.205,.307,.235,.201);
  if(id==='shooter') {
    c.cone(wine,0,top+.222,-.01,.984,.301,.984);
    c.drum(gold,0,top+.095,0,.96,.047,.96);
  }else{
    c.gem(trim,0,top+.269,.025,.163,.133,.22);
    for(let i=0;i<(leader?5:3);i++)c.petal(i===0?ruby:red,0,top+.342-.012*i*i,-.073-i*.111,
      .137,leader?.325:.215,.364,0,-.45-.38*i);
  }
}
function boot(c) {
  c.drum(iron,0,-.19,0,.271,.361,.283);
  c.drum(steel,0,-.39,0,.267,.305,.28);
  c.drum(edge,0,-.286,0,.276,.043,.285);
  c.gem(steel,0,-.274,.134,.257,.249,.125);
  c.box(black,0,-.568,.064,.25,.166,.389);
  c.petal(iron,0,-.49,.129,.242,.197,.296);
}
function standard(c) {
  c.drum(oak,0,0,0,.062,2.62,.062);
  c.cone(bright,0,1.404,0,.148,.38,.148);
  c.box(gold,0,1.18,0,.88,.064,.077);
  for(let i=0;i<7;i++){
    const x=(i-3)*.093,h=.765-.104*Math.abs(i-3);
    c.box(i%2?red:'#bf3036',x,1.17-h/2,0,.096,h,.054);
    c.box(gold,x,1.19-h,.012,.097,.05,.066);
  }
  emblem(c,0,.859,.038,.828);
  for(const s of sides)c.gem(bright,s*.43,1.184,0,.102,.144,.092);
}
function pavise(c) {
  // Tapered shield with a folded steel rim and raised insignia.
  for(let i=-4;i<=4;i++) {
    const d=Math.abs(i),z=-.014*d*d,h=1.49-.093*d;
    c.box(iron,i*.119,.009,z,.128,h,.168);
    c.box(d===4?gold:wine,i*.119,.025,z+.093,.123,h-.119,.066);
    for(const s of sides)c.box(edge,i*.119,.005+s*h*.487,z+.083,.138,.074,.079);
  }
  c.box(gold,0,0,.147,.05,1.31,.065);
  c.gem(iron,0,.082,.166,.9,.96,.138);
  emblem(c,0,.07,.25,1.08);
  for(const s of sides)for(const y of [-.381,0,.381])c.petal(bright,s*.473,y,-.081,.075,.074,.083);
}
function pole(c,axe) {
  c.drum(oak,0,0,0,.086,axe?1.4:3.5,.086);
  for(const y of (axe?[.344,.603,-.647]:[1.623,.32,-1.6]))c.drum(gold,0,y,0,.115,.084,.115);
  if(axe) {
    c.box(iron,.127,.496,0,.473,.224,.112);
    c.gem(steel,.311,.48,0,.42,.612,.202);
    c.box(edge,.461,.48,0,.106,.464,.094);
    c.cone(edge,0,.785,0,.152,.307,.133);
  }else{
    c.gem(edge,0,1.875,0,.206,.815,.196);
    c.gem(cream,0,1.884,.065,.076,.705,.069);
    c.gem(red,.033,1.121,-.069,.179,.802,.114,.169);
  }
}
function bow(c,big){
  const w=big?1:.485;
  c.box(oak,0,0,0,.219*w,.227*w,2.28*w);
  c.box(gold,0,.095*w,0,.128*w,.065*w,2.21*w);
  for(const s of sides) {
    c.box(iron,s*.466*w,.003,.47*w,.987*w,.176*w,.24*w);
    c.box(gold,s*.573*w,.102*w,.47*w,.167*w,.075*w,.272*w);
    c.box(steel,s*1.072*w,0,.313*w,.345*w,.144*w,.222*w);
    c.box(gold,s*1.224*w,0,.135*w,.119*w,.122*w,.32*w);
    const line=new T.BoxGeometry(1.45*w,.029*w,.029*w).rotateY(-s*.565);
    c.part(line,cream,s*.61*w,.108*w,-.361*w,1,1,1);
  }
}
function cart(c,crew=true) {
  c.box(iron,0,.486,0,1.75,.193,.244);
  for(const s of sides){
    c.box(oak,s*.404,.738,0,.208,.289,1.98);
    c.box(gold,s*.409,.766,.79,.246,.333,.115);
    c.box(wine,s*.39,.81,-.381,.365,.422,.806);
    for(let i=0;i<3;i++)c.box(gold,s*.576,.829,-.69+i*.27,.04,.124,.112);
    c.box(iron,s*.292,1.005,.079,.149,.62,.27,s*.23);
  }
  for(const z of [-.812,.24,.677])c.box(leather,0,.703,z,1.22,.174,.178);
  c.drum(iron,0,1.183,0,.92,.266,.876);
  c.drum(gold,0,1.247,0,.967,.052,.902);
  // A kneeling gunner tends the winch from behind the arm.
  if(crew){
  c.petal(wine,0,1.041,-1.134,.69,.796,.516);
  c.drum(gold,0,1.279,-1.141,.522,.089,.55);
  c.petal(black,0,1.469,-1.142,.474,.449,.474);
  c.petal(steel,0,1.58,-1.156,.583,.384,.596);
  c.drum(gold,0,1.519,-1.141,.582,.052,.593);
  c.gem(red,0,1.779,-1.193,.134,.294,.359,0,-.473);
  for(const s of sides){
    c.petal(iron,s*.365,1.181,-1.051,.266,.391,.413);
    c.box(leather,s*.416,1.072,-.918,.169,.172,.438,0,-.216);
    c.box(bright,s*.091,1.464,-.916,.127,.044,.042);
  }
  }
  // Rear windlass, bound bolts and ratchet.
  c.drum(steel,0,1.014,-.812,.187,1.29,.188,pi/2);
  for(let i=-2;i<=2;i++)c.drum(cream,i*.079,1.014,-.812,.229,.042,.229,pi/2);
  for(const s of sides){
    c.box(gold,s*.609,1.064,-.814,.083,.448,.082);
    c.gem(ruby,s*.543,.917,.99,.183,.261,.142);
  }
}
// A stone-thrower: the bed of the cart, two trestles, and a man at the winch behind.
function frame(c,winch=true) {
  c.box(iron,0,.486,0,1.85,.193,.244);
  for(const s of sides){
    c.box(oak,s*.5,.7,0,.22,.27,2.5);
    c.box(gold,s*.5,.72,1.13,.27,.33,.14);
    c.box(gold,s*.5,.72,-1.13,.27,.33,.14);
    c.box(oak,s*.5,1.32,-.32,.17,1.42,.19,0);
    c.box(leather,s*.5,1.32,.36,.17,1.42,.19,0);
    c.box(wine,s*.5,1.02,.02,.1,.42,.62);
    c.box(iron,s*.5,1.94,.03,.3,.27,.88);
    c.gem(bright,s*.68,1.94,.05,.12,.22,.22);
  }
  for(const z of [-1.02,-.2,.92])c.box(leather,0,.72,z,1.2,.16,.2);
  if(winch)c.drum(steel,0,.96,-.86,.2,1.24,.2,pi/2);
  if(winch)for(let i=-2;i<=2;i++)c.drum(cream,i*.09,.96,-.86,.25,.05,.25,pi/2);
}
function beam(c) {
  c.drum(gold,0,0,0,.2,1.12,.2,pi/2);
  c.box(oak,0,0,-.9,.19,.22,2.5);
  for(const z of [-.4,-1,-1.6])c.box(gold,0,0,z,.23,.26,.09);
  c.box(iron,0,.06,-2.06,.62,.13,.6);
  for(const s of sides)c.box(iron,s*.29,.16,-2.06,.07,.2,.6);
  c.box(wine,0,-.06,.7,.86,.74,.58);
  c.box(gold,0,.33,.7,.94,.1,.66);
  c.gem(red,0,-.06,1.01,.3,.42,.09);
}
function wheel(c) {
  c.ring(iron,0,0,0,.446,.078);
  c.ring(gold,0,0,.047,.421,.031);
  c.drum(leather,0,0,0,.312,.221,.312,0,pi/2);
  c.drum(gold,0,0,.104,.176,.115,.176,0,pi/2);
  for(let i=0;i<4;i++)c.box(oak,0,0,0,.09,.878,.074,i*pi/4);
}
function horse(c){
  const coat='#63333a';
  c.petal(coat,0,1.011,0,.884,.831,1.942);
  c.petal(wine,0,1.163,-.103,.946,.691,1.462);
  c.petal(iron,0,1.312,-.096,.719,.523,.91);
  c.petal(coat,0,1.42,.698,.601,1.186,.688,0,.479);
  c.petal(black,0,1.56,.553,.324,1.097,.53,0,.513);
  c.petal(coat,0,1.78,1.017,.56,.611,.828,0,.395);
  c.petal(black,0,1.6,1.343,.43,.368,.457);
  c.petal(iron,0,1.928,1.091,.613,.436,.683,0,.341);
  c.gem(gold,0,1.948,1.304,.221,.486,.231,0,-.56);
  c.gem(red,0,2.18,.933,.149,.547,.276,0,-.436);
  c.petal(black,0,.934,-1.046,.264,1.035,.381,0,.496);
  for(const s of sides){
    c.cone(coat,s*.187,2.076,.844,.157,.373,.128,-s*.24);
    c.petal(black,s*.25,1.809,1.184,.087,.114,.105);
    c.petal(bright,s*.27,1.828,1.207,.043,.056,.041);
    c.petal(iron,s*.293,1.193,.594,.383,.621,.576,0,.428);
    c.gem(gold,s*.433,1.229,.616,.174,.458,.272);
    c.box(gold,s*.436,1.002,-.123,.052,.08,1.292);
    c.box(leather,s*.305,1.594,.821,.037,.038,1.14,0,.107);
    c.box(iron,s*.434,1.253,-.077,.196,.507,.289,0,-.231);
    c.box(black,s*.437,1.007,.038,.198,.164,.433);
  }
}
function fetlock(c){
  c.petal('#63333a',0,-.154,0,.285,.484,.35);
  c.drum(iron,0,-.453,0,.202,.447,.202,0,.088);
  c.drum(gold,0,-.479,0,.211,.088,.211);
  c.drum(black,0,-.724,.014,.245,.186,.273);
}

function sword(c){
  c.drum(leather,0,0,0,.088,.41,.088);
  c.gem(gold,0,-.214,0,.116,.143,.117);
  c.box(gold,0,.165,0,.439,.072,.091);
  c.gem(edge,0,.625,0,.208,1.14,.105);
  c.gem(cream,0,.608,.041,.071,.936,.053);
}
function quarrel(c){
  c.box(black,0,.186,.163,.09,.104,1.948);
  c.gem(bright,0,.186,1.242,.25,.205,.517);
  for(const s of sides)c.gem(red,s*.067,.178,-.736,.134,.158,.526);
}

/** The same uniform cut for the walking skeleton (soldier.js). piece(bone, matrix, draw): what draw makes, moved by
 * matrix, goes with bone (a name, or a function of where a part is). rest: the joints as they stand, arms out. */
export function armour(id,rest,piece) {
  const M=(x=0,y=0,z=0,rx=0,ry=0,rz=0,sx=1,sy=sx,sz=sx)=>new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz)),new T.Vector3(sx,sy,sz));
  const put=(bone,matrix,draw)=>piece(bone,matrix,c=>draw(kit(c)));
  const crew=id==='engine'||id==='mortar', slim=.88;
  put((x,y)=>y>1.53?'Head':y>1.12?'spine_03':y>.95?'spine_01':'pelvis',M(0,0,0,0,0,0,slim,1,slim),c=>cuirass(c,crew?'crew':id,0,false));
  // sleeves and vambraces were drawn hanging: lay them along the bones
  for(const [k,s] of [['l',1],['r',-1]]){
    const J=n=>rest[n+'_'+k], along=(a,b,over,wide)=>{const d=b.clone().sub(a),m=M(a.x,a.y,a.z,0,0,s*pi/2,wide,d.length()*over/.34,wide);return m;};
    put('upperarm_'+k,along(J('upperarm'),J('lowerarm'),1.05,.82),c=>{c.drum(iron,0,-.17,0,.242,.37,.25);c.drum(steel,0,-.225,0,.265,.108,.27);c.petal(black,0,-.34,0,.238,.22,.24);});
    put('lowerarm_'+k,along(J('lowerarm'),J('hand'),1,.82),c=>{c.drum(steel,0,-.14,0,.242,.275,.243);c.drum(gold,0,-.225,0,.245,.052,.252);});
    put('hand_'+k,M(J('hand').x+s*.07,J('hand').y,J('hand').z),c=>c.petal(leather,0,0,0,.2,.19,.2));
    const hip=J('thigh').x+s*.03;
    put('thigh_'+k,M(hip,0,0),c=>c.drum(iron,0,.72,0,.225,.44,.245));
    put('calf_'+k,M(J('calf').x+s*.01,0,0),c=>{c.gem(steel,0,.53,.06,.24,.25,.2);c.drum(steel,0,.31,-.01,.235,.4,.25);c.drum(edge,0,.42,-.01,.245,.045,.258);});
    put('foot_'+k,M(J('foot').x+s*.01,0,0),c=>{c.box(black,0,.075,.03,.225,.15,.36);c.petal(iron,0,.14,.07,.225,.19,.28);});
  }
  if(id==='standard'||id==='king'){put('tool',M(),sword);put('flag',M(0,.28,0),standard);}
  if(id==='pavise')put('tool',M(0,0,0,0,0,0,.94),pavise);
  if(id==='sapper')put('tool',M(0,.12,0,0,-pi/2,0),c=>pole(c,true));
  if(id==='shooter'){put('tool',M(),c=>bow(c,false));put('bolt',M(0,0,0,0,0,0,.485),quarrel);}
  if(id==='engine'){
    put('bed',M(),c=>cart(c,false));put('gun',M(),c=>{bow(c,true);c.drum(leather,0,.02,-1.12,.07,.72,.07,pi/2);});put('bolt',M(),quarrel);
    for(const n of [0,1])put('w'+n,M(0,0,0,0,(n?-1:1)*pi/2),wheel);
  }
  if(id==='mortar'){
    put('bed',M(),c=>frame(c,false));put('gun',M(0,0,0,0,0,0,1,1,.62),beam);put('bolt',M(),c=>c.gem('#8d8a86',0,0,0,.62,.56,.6));
    put('winch',M(),c=>{c.drum(steel,0,0,0,.18,1.0,.18,pi/2);for(let i=-2;i<=2;i++)c.drum(cream,i*.09,0,0,.23,.05,.23,pi/2);
      for(const s of sides){c.box(gold,s*.52,0,0,.06,.5,.08);c.drum(leather,s*.42,s*.2,0,.06,.22,.06,pi/2);}});
    for(const n of [0,1,2,3])put('w'+n,M(0,0,0,0,(n%2?-1:1)*pi/2,0,.86),wheel);
  }
  if(id==='lancer'){
    put('tool',M(0,.55,0),c=>pole(c,false));
    // the head and neck were drawn as they stand, bent forward: take the bend out, the pose puts it back
    const from=(x,y,z,a)=>M(x,y,z,a).invert();
    const parts=c=>horse(c), pick=(bone,test,matrix)=>put((x,y,z)=>test(x,y,z)?bone:null,matrix,parts);
    const neck=(x,y,z)=>z>.52&&y>1.35, tail=(x,y,z)=>z<-1;
    pick('neck',neck,from(0,1.32,.58,.62));pick('tail',tail,from(0,1.28,-.78,.25));pick('trunk',(x,y,z)=>!neck(x,y,z)&&!tail(x,y,z),from(0,1.12,0,0));
    for(const k of ['fl','fr','bl','br']){
      put(k,M(),c=>c.petal('#63333a',0,-.2,0,.28,.68,.36));
      put(k+'2',M(0,.346,0),c=>{c.drum(iron,0,-.4,0,.195,.5,.2);c.drum(gold,0,-.479,0,.211,.088,.211);c.drum(black,0,-.75,.014,.245,.17,.273);});
    }
  }
}

// Two links follow the grip in local chest space. The pole, shield or bow
// moves first. The elbow folds out and down instead of stretching the wrist.
function arm(rig,mat,side,y,wide){
  const upper=mount(rig,'sleeve',mat,c=>{
    c.drum(iron,0,-.17,0,.242,.37,.25);
    c.drum(steel,0,-.225,0,.265,.108,.27);
    c.petal(black,0,-.34,0,.238,.22,.24);
  });
  const lower=mount(rig,'vambrace',mat,c=>{
    c.drum(steel,0,-.14,0,.242,.275,.243);
    c.drum(gold,0,-.225,0,.245,.052,.252);
    c.petal(leather,0,-.335,0,.223,.241,.247);
  });
  const base=upper.position.set(side*(wide?.458:.386),1.36+y,.034);
  const hand=new T.Vector3(),elbow=lower.position,dir=new T.Vector3(),down=new T.Vector3(0,-1,0);
  function aim(link,start,end){
    dir.subVectors(end,start);
    link.scale.y=dir.length()/.34;
    link.quaternion.setFromUnitVectors(down,dir.normalize());
  }
  return (grip,x=0,y=0,z=0)=>{
    hand.set(x,y,z);
    if(grip)hand.applyQuaternion(grip.quaternion).add(grip.position);
    const d=dir.subVectors(hand,base).length();
    dir.normalize();
    elbow.set(side*.48,-1,-.34);
    elbow.addScaledVector(dir,-elbow.dot(dir)).setLength(Math.sqrt(Math.max(0,.34**2-d*d*.25)));
    elbow.add(base).addScaledVector(dir,d*.5);
    aim(upper,base,elbow);aim(lower,elbow,hand);
  };
}

function uniform(actor) {
  const {body,m}=actor,id=body.uniform;
  const mat=new T.MeshLambertMaterial({vertexColors:true});
  m.rig.mats.push(mat);
  const leader=id==='king'||id==='standard',mounted=id==='lancer',engine=id==='engine' || id==='mortar';
  const shield=id==='pavise',axe=id==='sapper',hurl=id==='mortar',gun=id==='engine' || id==='shooter';
  const root=m.rig.lift,rise=mounted?.708:0;
  const steed=mounted && mount(root,'charger',mat,horse);
  const rig=mount(root,id+'/coat',mat,c=>hurl?frame(c):engine?cart(c):cuirass(c,id,rise));
  const limbs=[];
  for(const sign of sides) {
    if(engine) {
      const rim=mount(root,'wheel',mat,wheel,.696*sign,.513,0);
      rim.rotation.y=sign*pi/2;
      limbs.push(rim);
    }else if(mounted) {
      for(const z of [.55,-.574])limbs.push(mount(root,'steed',mat,fetlock,.247*sign,.826,z));
    }else limbs.push(mount(root,'boot',mat,boot,sign*.194,.654,0));
  }
  const left=!engine && arm(rig,mat,-1,rise,shield || id==='king');
  const right=!engine && arm(rig,mat,1,rise,shield || id==='king');
  const flag=leader && mount(rig,'standard',mat,standard);
  const tool=mount(rig,id+'/hand',mat,c=>{
    if(leader)sword(c);
    else if(shield)pavise(c);
    else if(mounted || axe)pole(c,axe);
    else if(hurl)beam(c);
    else bow(c,engine);
  });
  const boulder=hurl && mount(tool,'boulder',mat,c=>c.gem('#8d8a86',0,.3,-2.06,.62,.56,.6));
  const bolt=gun && mount(tool,'quarrel',mat,quarrel);
  if(gun)bolt.scale.setScalar(engine?1:.485);
  let t=0,travel=0,brace=0,rush=0,stride=0,stroke=0,screen=0;
  return (dt,reduced)=>{
    const f=actor.f,v=f.ch.anim.speed || 0;
    if(f.freeze || f.hp<=0)dt=0;
    t+=dt;travel+=v*dt;
    const pose=actor.motion;
    const track=(a,b,k)=>a+(b-a)*(1-Math.exp(-k*dt));
    const phase=travel*(mounted?2.96:4.3);
    // Lost attacks blend back to guard. The strike itself follows actual
    // contact even at low frame rates or immediately after a handover.
    stroke=pose?.stroke || track(stroke,0,19);
    const pull=Math.max(0,-stroke),push=Math.max(0,stroke);
    const hit=hurl?0:pose?.kick || 0,load=hurl?0:pose?.load || 0,wound=pose?.load || 0;
    screen=track(screen,pose?.screen?1:0,11);
    const signal=pose?.signal || 0;
    brace=track(brace,Number(!!pose?.shield),14);
    rush=track(rush,pose?.charge || 0,12);
    stride=track(stride,Math.min(1,v/2.4)*(mounted?1:1-.78*Math.abs(stroke)),16);
    const sway=reduced?0:.027*Math.sin(3.2*t)+.059*stride*Math.abs(Math.sin(phase));
    const lean=engine?0:(reduced?.055:.154)*stroke+.14*rush-.08*hit;
    const hip=.85+rise;
    rig.rotation.x=lean;
    rig.rotation.y=-(shield?.14:mounted?.12:.26)*stroke;
    rig.position.z=-Math.sin(lean)*hip+(engine?-.114*hit:.108*stroke);
    rig.position.y=engine?0:sway-.078*pull-.054*push-.048*rush-.108*screen;
    if(steed)steed.position.y=sway;
    for(let i=0;i<limbs.length;i++){
      const l=limbs[i];
      if(engine)l.rotation.z=-Math.sign(l.position.x)*travel/.515;
      else {
        const step=phase+(mounted?[0,pi,.57+pi,.57][i]:i*pi);
        l.rotation.x=Math.sin(step)*stride*(mounted?.705:.613);
        l.position.y=(mounted?.826:.654)+Math.max(0,Math.cos(step))*.103*stride;
        if(!mounted)l.position.z=(i?1:-1)*(.062+.125*push)-.09*pull;
      }
    }
    if(leader){
      flag.position.set(-.553,1.323+(f.inspired?.206:0)+.42*signal,.142+.095*pull);
      flag.rotation.set(-.142-.108*stride,.06*stroke-.38*signal,(f.inspired?.124:.287)+.046*Math.sin(t*3));
      tool.position.set(.466-.34*push,1.078+.47*pull+.09*push+.36*signal,.348+.253*push-.188*pull);
      tool.rotation.set(.472-.81*pull+1.24*push-.83*signal,.32,-.27+.63*push);
      left(flag);right(tool);
      if(!actor.hitT)mat.emissive.setHex(f.inspired?0x692e0a:0);
    }else if(shield){
      tool.rotation.set(-.136*push-.186*screen,.18*pull,.026*Math.sin(t*3)-.88*brace);
      tool.position.set(-.26*brace,1.012-.29*brace+.154*push+.19*screen,.532+.269*push+.128*screen-.084*pull);
      left(tool,-.29,.12,-.034);right(tool,.29,.083,-.034);
    }else if(mounted){
      tool.position.set(.509,1.901+.092*pull,.388+.284*push+.11*rush);
      tool.rotation.set(.478+1.076*Math.max(rush,push)-.346*pull,0,-.065);
      left(null,-.245,1.821,.473);right(tool);
    }else if(axe){
      tool.position.set(.254-.136*push+.227*pull,1.136+.418*pull,.443+.233*push-.229*pull);
      tool.rotation.set(.381-1.05*pull+1.21*push,-pi/2,.167*stroke);
      left(tool,0,-.185);right(tool,0,.113);
    }else if(hurl){
      // Cocked, the long arm lies back; let go, the box of stones falls and the arm flies over.
      const swing=(pose?.stroke || 0)>0?pose.stroke:0;
      tool.position.set(0,1.92,.05);
      tool.rotation.x=.42-1.9*swing-.1*Math.sin(t*22)*(reduced?0:Math.max(0,wound-.8));
      boulder.visible=swing<.35 && wound>.25;
    }else{
      const up=Math.min(1,load*2.7);
      tool.rotation.x=(engine?-.065:.19)-up*(engine?.143:.359)-hit*.123;
      tool.position.set(engine?0:.078,engine?1.337:1.17+.26*up,(engine?0:.554)-.133*load-.189*hit+.132*push);
      bolt.visible=hit<.02;
      bolt.position.z=(engine?.24:.11)*(1-load);
      if(!engine){left(tool,-.136,-.052,.053);right(tool,.103,-.065,-.162);}
    }
  };
}
// One dyeable coat with separate irises, guard hairs and markings. The
// moving head, paired legs and tail also appear in collection portraits.
const species={
  sprout:['#3c9770','#b4df65','#19665d','#fff2c7'],
  hart:['#624382','#c4a6ff','#382e61','#f1e8ff'],
  cairn:['#b36342','#ffb24e','#6f3433','#ffe1b5'],
  vixen:['#72bde6','#afedff','#326aab','#fff8ea']
};
const furWhite='#ffffff';

// The four silhouettes share the actor's tint and clock, but no skeleton.
// Each movable part is batched once. A perched seed and a gliding hart
// should read differently even when viewed in silhouette from behind.
function seedOwl({root,piece,tip,dark,light}) {
  const body=piece(root,'seed',c=>{
    c.petal(furWhite,0,0,0,.77,.79,.683);
    for(const s of sides)c.petal(furWhite,s*.196,.344,-.062,.205,.485,.169,-s*.896,-.525);
  },0,.55,0,true);
  piece(body,'plumage',c=>{
    c.petal(light,0,-.158,.119,.615,.468,.505);
    for(const s of sides) {
      const x=.173*s;
      c.petal(dark,x,.049,.211,.457,.433,.218,-s*.132);
      c.petal(light,x,.072,.249,.395,.396,.208);
      c.petal('#9c522c',x,.083,.315,.221,.262,.121);
      c.petal(black,x,.086,.337,.18,.22,.104);
      c.petal('#fffdf5',x-.029,.126,.387,.069,.076,.027);
      c.petal('#f38157',x+s*.067,-.041,.315,.117,.049,.042,-s*.182);
      c.petal(tip,s*.225,.399,-.021,.112,.373,.088,-s*.896,-.525);
      c.petal(gold,s*.107,-.37,.094,.127,.114,.175);
      c.gem(dark,s*.073,-.21,.359,.153,.064,.034,-s*.43);
      c.petal(tip,s*.13,-.178,-.218,.217,.492,.189,s*.317,.471);
    }
    c.gem('#ffac37',0,.011,.377,.137,.192,.13);
    c.gem(gold,0,-.265,.344,.093,.12,.034);
    for(let i=0;i<5;i++){
      const a=i*2*pi/5;
      c.petal(i%2?'#ff8771':'#ed4755',Math.cos(a)*.103,.343+Math.sin(a)*.095,.136,.163,.173,.12);
    }
    c.petal(bright,0,.345,.21,.148,.151,.09);
  });
  const wings=sides.map(s=>piece(body,'leaf'+s,c=>{
    for(let i=0;i<4;i++){
      const n=1-i*.12;
      c.petal([tip,'#70b24c',dark,tip][i],s*(.247*n),.082-i*.058,-i*.096,.7*n,.13,.225,s*(.38-i*.13),-.298);
    }
    c.petal(gold,s*.069,.042,.018,.202,.124,.19);
  },s*.291,.046,.008));
  return ({t,beat,walk,reduced,stun})=>{
    body.position.y=.55+(reduced?0:Math.sin(t*5.4)*.054);
    body.rotation.z=reduced?0:Math.sin(t*1.85)*.098;
    body.rotation.x=stun?.47:walk*.193+beat*.046;
    wings.forEach((v,i)=>v.rotation.z=sides[i]*(reduced?.24:.18+.52*Math.sin(t*(walk>.2?13:8))));
  };
}

function moonHart({root,piece,tip,dark,light}) {
  const body=piece(root,'fawn',c=>{
    c.petal(furWhite,0,0,0,.46,.447,.936);
    c.petal(furWhite,0,.19,.277,.316,.786,.353,0,.364);
    c.petal(furWhite,0,.028,-.287,.435,.481,.53);
  },0,.529,-.052,true);
  piece(body,'mantle',c=>{
    c.petal(light,0,.148,.386,.235,.658,.197,0,.278);
    c.drum(gold,0,.219,.309,.34,.064,.426,0,.308);
    c.gem('#78f2ff',0,.137,.517,.109,.186,.087);
    for(const s of sides){
      for(let i=0;i<5;i++)c.petal(light,s*(.207-i*.009),.06+.056*(i%2),-.037-i*.079,.047,.064,.073);
      for(let i=0;i<4;i++)c.gem(i%2?tip:light,s*.08,.368-i*.102,.157-i*.09,.135,.41,.269,-s*.234,.805);
    }
  });
  const head=piece(body,'crown',c=>{
    c.petal(light,0,0,0,.408,.384,.439);
    c.petal(light,0,-.107,.145,.239,.207,.315,0,.43);
    c.petal(dark,0,-.143,.278,.123,.079,.097);
    c.gem(gold,0,.137,.177,.136,.198,.077);
    c.gem('#70ddeb',0,.138,.208,.072,.124,.066);
    for(const s of sides){
      c.petal(dark,s*.244,.122,-.042,.133,.421,.125,-1.08*s,-.174);
      c.petal(tip,s*.246,.123,-.014,.091,.337,.122,-1.08*s,-.174);
      c.petal(dark,s*.13,0,.14,.125,.149,.084,-s*.38);
      c.petal(black,s*.128,.007,.158,.087,.114,.085,-s*.36);
      c.petal(cream,s*.117,.039,.194,.035,.045,.026);
      c.petal('#d695ae',s*.149,-.055,.116,.085,.046,.042);
      c.drum(gold,s*.197,.252,-.062,.069,.404,.074,-s*.5,-.34);
      c.drum(bright,s*.344,.348,-.097,.048,.284,.062,-s*1.044,-.223);
      c.cone(bright,s*.235,.396,-.099,.082,.265,.083,s*.268,-.2);
      c.gem('#88efe6',s*.431,.407,-.127,.081,.141,.093,-s*.526);
    }
    c.ring(gold,0,.345,-.248,.281,.021,0,.44);
  },0,.511,.398);
  const legs=[],veils=[];
  for(const s of sides){
    for(const z of [-.283,.263])legs.push(piece(body,'hoof',c=>{
      c.drum(dark,0,-.117,0,.084,.315,.11,pi,-.26);
      c.drum(tip,0,-.29,-.016,.075,.223,.077,0,.36);
      c.drum(gold,0,-.392,-.055,.107,.054,.094);
      c.gem(dark,0,-.44,-.059,.112,.157,.12,0,.35);
    },s*.127,.006,z));
    veils.push(piece(body,'veil'+s,c=>{
      for(let i=0;i<3;i++){
        c.petal([light,tip,'#8a6bd5'][i],s*(.195-.032*i),.071-i*.072,-.339,.165,.115,.989-.133*i,s*.238,.136-i*.197);
      }
      c.gem('#8dfaff',s*.21,.146,-.841,.082,.128,.234);
    },s*.14,.106,-.221));
  }
  return ({t,beat,walk,reduced,stun})=>{
    body.position.y=.549+(reduced?0:beat*.037);
    body.rotation.x=stun?.245:walk*.089;
    head.rotation.x=stun?.432:beat*.107;
    head.rotation.y=reduced?0:Math.sin(t*1.6)*.161;
    legs.forEach((l,i)=>l.rotation.x=.391+beat*.136+(i%2?-.14:.174)+walk*(.38+.24*Math.sin(t*5+i*pi/2)));
    veils.forEach((v,i)=>{v.rotation.y=sides[i]*(.15+.089*beat);v.rotation.x=.155*Math.sin(t*4.4+i);});
  };
}

function geode({root,piece,tip,dark,light}){
  const body=piece(root,'boulder',c=>{
    c.drum(furWhite,0,0,0,.963,.576,.768,pi);
    for(const s of sides)c.gem(furWhite,s*.277,.125,-.197,.539,.712,.633,-s*.35);
  },0,.592,-.045,true);
  const face=piece(body,'mask',c=>{
    c.drum(dark,0,-.221,0,.831,.111,.891);
    c.drum('#46303a',0,.222,0,.777,.237,.718);
    c.drum('#955440',0,.383,-.016,.876,.134,.773);
    c.drum(tip,0,.45,-.016,.615,.06,.557);
    c.gem('#ff9138',0,.526,-.022,.326,.38,.335);
    c.box(dark,0,.063,.333,.609,.296,.178);
    c.box('#291e31',0,.078,.414,.502,.166,.085);
    for(const s of sides){
      c.box('#fc9320',s*.127,.081,.464,.104,.127,.031,-s*.195);
      c.gem('#fffcd0',s*.127,.087,.477,.068,.121,.028);
      c.box('#c1774a',s*.194,.212,.361,.384,.123,.222,s*.23);
      c.gem('#7e3931',s*.279,-.096,.304,.268,.306,.183,-s*.4);
      c.gem('#ff9030',s*.223,.341,-.284,.274,.56,.299,-s*.307,-.264);
      c.drum(dark,s*.21,-.335,.045,.278,.24,.292);
      c.drum('#553039',s*.21,-.44,.098,.341,.152,.425);
    }
    c.gem(gold,0,-.151,.411,.237,.252,.081);
    c.gem(light,0,-.149,.461,.116,.144,.037);
  });
  const arms=sides.map(s=>piece(body,'gauntlet'+s,c=>{
    c.gem(dark,0,.01,0,.504,.483,.581);
    c.drum('#743e38',0,-.181,.023,.275,.272,.322);
    c.drum(bright,0,-.242,.049,.39,.063,.372);
    c.drum('#b2553a',0,-.372,.091,.492,.258,.491,pi);
    for(let i=-1;i<=1;i++)c.box(dark,i*.125,-.394,.294,.108,.191,.121);
    for(let i=0;i<3;i++)c.gem(i===1?tip:gold,s*(.106-i*.069),.169,-.148+i*.131,.219,i===1?.51:.338,.238,-s*.4);
  },s*.476,.132,.045));
  return ({beat,walk,stride,reduced,stun})=>{
    const swing=Math.sin(stride*.78)*walk;
    body.position.y=.592+(reduced?0:Math.abs(swing)*.062);
    body.rotation.z=reduced?0:swing*.122;
    face.position.y=.012*beat;
    face.rotation.x=stun?.29:.024*beat;
    arms.forEach((a,i)=>{a.rotation.x=-.138+sides[i]*swing*.617;a.rotation.z=sides[i]*(.103+.043*beat);});
  };
}

function frostFox({root,piece,tip,dark,light}){
  const trunk=piece(root,'fur',c=>{
    c.petal(furWhite,0,0,0,.658,.631,.955);
    c.petal(furWhite,0,.089,.193,.58,.616,.536,0,.25);
  },0,.536,-.105,true);
  piece(trunk,'collar',c=>{
    c.petal(light,0,-.094,.145,.533,.516,.725);
    c.petal(light,0,.051,.324,.561,.498,.424);
    for(const s of sides)for(let i=0;i<3;i++)c.gem(i===0?light:tip,s*(.132+.058*i),-.062+i*.067,.33-i*.073,
      .205,.349,.212,s*(.297+i*.18),-.164);
    c.drum(dark,0,.066,.274,.637,.119,.476,0,-.118);
    c.gem(gold,0,-.029,.526,.214,.263,.096);
    c.gem(tip,0,-.022,.567,.114,.154,.065);
  });
  const head=piece(trunk,'head',c=>{
    c.petal(furWhite,0,0,0,.724,.638,.635);
    for(const s of sides){
      c.cone(furWhite,s*.252,.313,-.058,.318,.571,.227,-s*.385,-.123);
      c.gem(furWhite,s*.304,-.057,.043,.354,.272,.324,s*.287);
    }
  },0,.236,.396,true);
  piece(head,'mask',c=>{
    c.petal(light,0,-.112,.109,.619,.352,.443);
    c.petal(light,0,-.079,.286,.297,.223,.237);
    for(const s of sides) {
      const x=s*.166;
      c.petal(light,x,.009,.196,.234,.249,.177,-s*.257);
      c.petal(dark,x,.023,.264,.162,.197,.101,-s*.165);
      c.petal(black,x,.021,.278,.135,.164,.099,-s*.122);
      c.petal(tip,x,-.014,.323,.081,.05,.025,-s*.168);
      c.petal(furWhite,x-.021,.062,.317,.057,.061,.039);
      c.petal('#f08c79',s*.228,-.066,.254,.096,.044,.046,-s*.182);
      c.gem(light,x,.156,.237,.106,.057,.073,-s*.329);
      c.cone('#f592ab',s*.26,.328,.006,.178,.37,.14,-s*.385,-.085);
      c.gem(light,s*.269,-.046,.131,.286,.161,.182,s*.365);
    }
    c.petal(black,0,-.061,.397,.107,.068,.061);
    c.gem(tip,0,.184,.271,.113,.178,.037);
  });
  const tail=piece(trunk,'tail',c=>{
    for(const s of [-1,0,1]){
      const x=s*.173;
      c.petal(dark,x,.102,-.232,.272,.275,.637,s*.323,.457);
      c.petal(tip,x*1.62,.213,-.385,.265,.28,.513,s*.241,.668);
      c.gem(light,x*1.82,.329,-.481,.221,.236,.479,s*.283,.986);
    }
  },0,.025,-.373);
  const feet=[];
  for(const s of sides)for(const z of [-.26,.23])feet.push(piece(trunk,'paw',c=>{
    c.petal(dark,0,-.085,0,.182,.337,.198);
    c.petal(light,0,-.232,.041,.201,.156,.239);
    for(const side of sides)c.gem(dark,side*.047,-.235,.15,.052,.054,.093);
  },s*.175,-.197,z));
  return ({t,beat,walk,stride,reduced,stun})=>{
    trunk.position.y=.536+(reduced?0:beat*.018+walk*Math.abs(Math.sin(stride))*.052);
    trunk.rotation.x=stun?.196:-.073*walk;
    head.rotation.x=stun?.486:.067*beat;
    head.rotation.z=walk<.2 && !reduced?.103*Math.sin(t*1.9):0;
    tail.rotation.y=.374*Math.sin(t*4.21);
    tail.rotation.x=.153*beat;
    feet.forEach((foot,i)=>foot.rotation.x=Math.sin(stride+(i===1||i===2?pi:0))*.651*walk);
  };
}

const shapes={sprout:seedOwl,hart:moonHart,cairn:geode,vixen:frostFox};
function familiar(actor) {
  const {m,body}=actor,k=body.familiar,[base,tip,dark,light]=species[k];
  const paint=new T.MeshLambertMaterial({vertexColors:true});
  const fur=new T.MeshLambertMaterial({vertexColors:true,color:base});
  m.rig.mats.push(paint,fur);
  const piece=(socket,name,draw,x=0,y=0,z=0,dye=false)=>mount(socket,k+'/'+name,dye?fur:paint,draw,x,y,z);
  const animate=shapes[k]({root:m.rig.lift,piece,tip,dark,light});
  let t=0,stride=0;
  return (dt,reduced)=>{
    const f=actor.f;
    if(f.freeze || f.hp<=0)dt=0;
    const speed=f.ch.anim.speed || 0;
    t+=dt;stride+=dt*speed*3.85;
    animate({t,stride,beat:Math.sin(t*3.5),walk:Math.min(1,speed/2.1),reduced,stun:f.dazed});
  };
}

export const dressedBody=body=>!!(body.uniform || species[body.familiar]);
export const dressBody=actor=>actor.body.uniform ? uniform(actor) : familiar(actor);
