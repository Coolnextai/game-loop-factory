import * as T from 'three';
import { batch, group, shape as part, rod } from '../walk/models.js';
import { obscures } from './sight.js';
import { solid } from './figures.js';
import { grove } from './landscape.js';
import { objects, land, landmarks } from './island.js';

const { PI, sin, cos }=Math;
const gold=0xffb232, glow=0xffed9a, teal=0x14747e, mint=0x74fbd6;
const brown=0x6e3521, hide=0xa9572e, pale=0xffe2a2, red=0xda3f22, slate=0x435474;
const point=(parent,x,y,z,color,strength,range)=>{
  const light=new T.PointLight(color,strength,range,1.6);
  light.position.set(x,y,z);parent.add(light);
  return light;
};
function windmill(g,mobile) {
  part(g,'trunk',pale,0,3.84,0,2.38,8.4,2.38);
  for(const [y,w,h] of [[.24,2.49,.49],[2.77,2.33,.26],[5.65,2.14,.42],[7.933,2.541,.37]])
    part(g,'tube',brown,0,y,0,w,h,w);
  part(g,'cone',red,0,9.531,0,2.647,3.286,2.647);
  part(g,'cone',0xf47832,0,10.56,0,1.08,1.746,1.08);
  part(g,'gem',gold,0,11.48,0,.16,.422,.16);
  for(let i=0;i<8;i++){
    const a=i*PI*.25;
    const frame=group(g);frame.rotation.y=a;
    rod(frame,hide,[.68,2.76,-2.15],[.54,7.99,-1.78],.108);
    part(frame,'box',slate,0,4.35,-2.015,.674,1.03,.22);
    part(frame,'box',glow,0,4.37,-2.106,.481,.88,.106);
    part(frame,'box',brown,0,4.38,-2.19,.584,.084,.079);
    part(frame,'box',brown,0,4.38,-2.19,.061,.981,.079);
    if(i%2)continue;
    part(frame,'box',teal,0,.994,-2.283,1.196,2.273,.285);
    part(frame,'box',red,0,2.18,-2.578,1.799,.146,1.24,.249);
    rod(frame,brown,[-.94,-.2,-2.18],[-.94,2.755,-2.17],.13);
  }
  const blades=group(mobile,0,6.901,-2.826);
  for(let i=0;i<4;i++){
    const f=group(blades);f.rotation.z=i*PI*.5;
    part(f,'box',brown,0,3.03,0,.191,6.32,.251);
    part(f,'box',0xffefbb,.576,3.68,.08,1.082,4.91,.121);
    for(let j=0;j<7;j++)part(f,'box',hide,.611,1.6+j*.76,0,1.311,.055,.111);
    part(f,'box',0xe94b23,.59,5.82,-.002,1.07,.481,.068);
    part(f,'box',gold,.59,5.355,-.003,1.07,.18,.072);
    part(f,'box',brown,1.136,3.63,.078,.074,5.01,.074);
  }
  rod(blades,brown,[0,0,-.46],[0,0,1.066],.514);
  rod(blades,gold,[0,0,-.57],[0,0,-.39],.323);
  part(blades,'gem',mint,0,0,-.62,.21,.21,.18);
  batch(blades);
  return blades;
}

function tent(g) {
  g.rotation.y=.84;
  for(const side of [-1,1]){
    part(g,'box',teal,side*1.12,1.407,.02,3.956,.178,4.164,0,0,side*-.959);
    part(g,'box',0x18a7a5,side*1.094,1.523,.061,3.53,.116,3.576,0,0,side*-.959);
    rod(g,pale,[0,3.178,-2.16],[side*2.35,-.09,-2.16],.116);
    rod(g,pale,[0,3.18,2.16],[side*2.35,-.09,2.16],.116);
    part(g,'box',0xffb631,side*1.59,.97,-2,2.594,.138,.214,0,.05,-1.153*side);
    for(const j of [-1,1])rod(g,creamColor,[side*1.487,1.18,j*1.428],[side*3.085,.013,j*2.18],.023);
  }
  rod(g,brown,[0,3.193,-2.66],[0,3.19,2.542],.141);
  part(g,'box',brown,0,.131,0,4.135,.21,4.16);
  part(g,'box',0xbc4f2b,0,.256,-1.22,2.173,.074,2.632);
  part(g,'skirt',0xff9e1c,0,2.733,-2.51,.257,.444,.257);
  part(g,'gem',glow,0,2.53,-2.51,.242,.33,.242);
  for(const x of [-1.59,1.59])chest(group(g,x,.207,-1.41));
}
const creamColor=0xffeeba;
function gate(g){
  for(let i=0;i<6;i++)part(g,'box',i%2?0x728a9a:0x8f9b9c,0,i*1.16,0,1.917-i*.13,1.103,1.93,.005,.008*i);
  for(const y of [.345,1.082,4.983,6.352])part(g,'box',0x364e66,0,y,0,2.204,.326,2.174,0,.052);
  for(const j of [-1,1]){
    part(g,'gem',teal,0,3.63,j*.987,.659,1.176,.236);
    part(g,'gem',mint,0,3.63,j*1.081,.373,.817,.224);
    part(g,'gem',gold,0,3.63,j*1.184,.226,.542,.201);
    part(g,'rock',0x5a923c,.493*j,6.686,.206,1.127,.444,1.058);
  }
}
function ship(g){
  g.rotation.set(.061,-.31,.27);
  part(g,'rock',brown,0,.067,0,5.043,1.691,2.48,.13);
  for(let i=0;i<6;i++)part(g,'box',i%2?hide:0xce7345,.074*i,.188+i*.268,-1.965,8.506-i*.31,.218,.178,0,0,.009*i);
  rod(g,brown,[.22,-.169,.29],[0,8.931,0],.214);
  for(const y of [3.919,8.191])rod(g,hide,[-3.222,y,.163],[3.441,y,.164],.134);
  part(g,'box',red,0,6.12,.051,5.622,3.987,.15);
  part(g,'box',0xff9f3f,0,7.843,-.079,5.674,.451,.15);
  part(g,'gem',creamColor,0,6.046,-.065,1.077,1.504,.073);
  part(g,'gem',red,0,6.046,-.115,.686,1.002,.063);
  for(const i of [-2.01,-.509,.881,2.274])part(g,'leaf',red,i,4.048,-.053,.651,.827,.027);
  for(const i of [-1,1])rod(g,pale,[i*4.02,1.356,-1.852],[.014,8.117,-.031],.043);
}
function chest(g){
  part(g,'box',hide,0,.31,0,1.072,.622,.73);
  part(g,'box',brown,0,.53,0,1.104,.099,.778);
  part(g,'box',0xdf8831,0,.716,0,1.141,.237,.812);
  for(const j of [-1,1])part(g,'box',gold,.453*j,.426,0,.077,.85,.832);
  for(const j of [-1,1]){
    part(g,'box',gold,0,.517,j*.422,.244,.236,.064);
    part(g,'gem',teal,0,.521,j*.467,.076,.077,.019);
  }
}
function ore(g) {
  for(let i=0;i<6;i++) {
    const a=i*1.257,d=i?.411:0,y=i?.644:.903;
    part(g,'gem',i%2?0x168cae:0x239cf1,sin(a)*d,y,cos(a)*d,.355,y+.232,.356,.52*d*cos(a),.15,-d*sin(a));
    part(g,'gem',0x92fffc,sin(a)*d*1.54,y*1.668,cos(a)*d*1.158,.203,y*.56,.2,.52*d*cos(a),.15,-d*sin(a));
  }
}

function lamp(g){
  for(let i=0;i<12;i++){
    const a=i*PI/6;
    part(g,'rock',i%2?0x576478:0x74848d,sin(a)*.814,.151,cos(a)*.814,.294,.289,.271,.105,a);
  }
  part(g,'skirt',slate,0,.538,0,.578,.938,.578);
  part(g,'tube',gold,0,.967,0,.471,.131,.471);
  part(g,'gem',glow,0,1.571,0,.448,.748,.448);
  for(const x of [-1,1])for(const z of [-1,1])part(g,'box',brown,x*.306,1.653,z*.306,.093,1.254,.093);
  part(g,'cone',teal,0,2.374,0,.839,.767,.839);
  part(g,'gem',gold,0,2.778,0,.123,.353,.123);
}
function post(g) {
  part(g,'tube',brown,0,.223,0,.903,.516,.903);
  part(g,'tube',hide,0,.496,0,.792,.047,.792);
  part(g,'tube',gold,0,.316,0,.917,.09,.903);
  part(g,'tube',brown,.685,1.524,.531,.091,3.366,.091);
  part(g,'box',red,.131,2.499,.538,1.067,.991,.061);
  part(g,'gem',glow,.137,2.521,.538,.28,.336,.055);
  part(g,'gem',gold,.685,3.129,.538,.152,.368,.156);
}
function supply(g,kind){
  if(kind==='wood'){
    grove(g,'pine');
    for(const h of [.73,.85,.963,1.36])part(g,'tube',gold,0,h,0,.273,.091,.281);
    for(const i of [-1,1])part(g,'leaf',gold,.152*i,.67,.275,.096,.44,.071,-.38,-.061,i*.472);
  }
  if(kind==='ore')ore(g);
  if(kind==='star') {
    part(g,'gem',glow,0,.364,0,.228,.471,.236);
    part(g,'gem',gold,0,.364,0,.324,.166,.319);
  }
  if(kind==='nut')for(let i=0;i<5;i++){
    const a=i*PI*.4;
    part(g,'rock',0xa14519,.31*sin(a),.13,.313*cos(a),.205,.212,.223,0,a,.381);
    part(g,'round',0xfde5b8,.313*sin(a),.219,.313*cos(a),.212,.139,.214);
  }
  if(kind==='berry'){
    for(let i=0;i<6;i++){
      const a=i*PI/3;
      part(g,'rock',i%2?0x4b9e41:0x338551,.359*sin(a),.41,.357*cos(a),.502,.378,.502,0,i*.315);
      part(g,'round',0xf52934,.574*sin(a),.784,.574*cos(a),.147,.166,.152,.57);
      part(g,'round',0xff8535,.724*sin(a+.241),.634,.709*cos(a+.241),.105,.122,.105);
      part(g,'leaf',0x8ad431,.606*sin(a),.938,.615*cos(a),.082,.169,.073,.782,a);
    }
    part(g,'rock',0x6abe34,0,.644,0,.47,.38,.471);
  }
  if(kind==='fish'){
    part(g,'rock',0x53acb6,0,.186,0,.564,.183,.217,.127,.043,.231);
    part(g,'leaf',0x8adfee,-.464,.075,0,.191,.211,.311);
    part(g,'rock',creamColor,0,.113,0,.43,.173,.202);
    for(const j of [-1,1])part(g,'round',0x313140,.321,.272,.141*j,.048,.048,.038);
  }
  if(kind==='track'){
    for(let i=-1;i<=1;i++)for(const j of [-1,1]){
      part(g,'rock',0xffdd51,i*.572+.128*j,.145,i*.425+(i?.22:0),.109,.046,.23,.04,-1.037);
    }
  }
  if(kind==='chest')chest(g);
  if(kind==='post')post(g);
  if(kind==='camp')lamp(g);
  if(kind==='sign'||kind==='bridge'){
    part(g,'box',brown,0,.926,0,.13,1.862,.127);
    for(const j of [-1,1]){
      part(g,'box',j>0?0xa45c31:teal,j*.182,1.37+j*.197,0,1.43,.318,.141,0,0,j*.064);
      part(g,'box',pale,j*.474,1.392+j*.21,0,.434,.074,.153);
      part(g,'gem',pale,j*.743,1.392+j*.21,0,.164,.137,.116);
    }
  }
}
export function props(world) {
  const fixed=group(world), dynamic=group(world);
  let blades, bellTree, lantern;
  for(const p of landmarks){
    const y=land(p.x,p.z),g=group(fixed,p.x,y,p.z);
    switch(p.kind){
      case 'mill':blades=windmill(g,group(dynamic,p.x,y,p.z));break;
      case 'tent':tent(g); break;
      case 'tree':
        part(g,'rock',brown,0,.136,0,.803,.19,.803);
        bellTree=group(dynamic,p.x,y,p.z);
        grove(bellTree,'bell');batch(bellTree);break;
      case 'arch':
        gate(g);
        if(p.x===-10){
          part(g,'box',0x627f82,4,6.093,0,8.21,.63,1.533);
          part(g,'gem',gold,4,5.86,0,.98,1.18,.91);
          part(g,'gem',mint,4,5.79,.446,.531,.73,.779);
        }
        break;
      case 'hull':ship(g);break;
      case 'amber':g.scale.setScalar(1.71);grove(g,'maple',1);break;
      case 'peak':g.scale.setScalar(3.55);ore(g);break;
      case 'vane':
        rod(g,brown,[0,0,0],[0,5,0],.131);
        rod(g,gold,[0,4.565,-1.491],[0,4.565,1.491],.077);
        part(g,'gem',red,0,4.549,1.48,.17,.481,.73);
        part(g,'box',teal,0,4.561,-1.218,.089,.712,.786);
        part(g,'gem',gold,0,5.045,0,.165,.364,.173);break;
    }
  }
  const mutable=[],shines=[], bolts=[], pines=[];
  let paleWood;
  for(const p of objects){
    if(['wreck','ruin','grove','crag','cape'].includes(p.kind))continue;
    const y=Math.max(-.025,land(p.x,p.z));
    const g=group(dynamic,p.x,y,p.z);
    const prop=solid(g,'place-'+p.kind,m=>supply(m,p.kind));
    if(p.kind==='camp'){
      lantern=prop;
      lantern.material=prop.material.clone();
      lantern.material.transparent=true;
    }
    if(p.kind==='wood'){
      if(!paleWood){
        paleWood=prop.material.clone();
        paleWood.transparent=true;paleWood.depthWrite=false;paleWood.opacity=.083;
      }
      pines.push({p,prop,base:prop.material});
      part(fixed,'tube',hide,p.x,y+.23,p.z,.306,.46,.307);
      part(fixed,'tube',pale,p.x,y+.473,p.z,.261,.028,.262);
    }
    if(p.kind==='ore')part(fixed,'rock',slate,p.x,y+.096,p.z,.69,.281,.63);
    if(p.kind==='post'){
      const obj=solid(g,'bolts',tower=>{
        part(tower,'tube',slate,0,.48,0,.458,.989,.451);
        part(tower,'gem',mint,0,1.36,0,.312,.618,.324);
        rod(tower,teal,[-.65,.879,0],[.65,.879,0],.112);
      },0,.54);
      bolts.push([p.id,obj,prop]);
    }
    if(p.kind==='camp'||p.kind==='post'||p.kind==='sign')continue;
    if(['berry','wood','ore','star','fish','chest','track','nut'].includes(p.kind)){
      const h=({berry:1.28,wood:1.73,ore:2.32,chest:1.269,track:.57})[p.kind]||.68;
      const jewel=solid(g,'flicker',a=>{
        part(a,'gem',glow,0,0,0,.081,.196,.079);
        part(a,'gem',0xffffff,0,0,0,.17,.052,.08);
      },0,h,p.kind==='wood'?.384:0);
      shines.push({jewel,h});
    }
    mutable.push([p,g]);
  }
  batch(fixed);
  const wreck=group(world,43,land(43,38),38);
  const box=solid(wreck,'wreck-chest',g=>{
    chest(g);
    for(const j of [-1,1]){
      part(g,'box',hide,.31*j,.099,.62*j,2.09,.091,.21,.05,.45*j);
      part(g,'rock',0xd3b284,.72*j,.207,.25*j,.244,.226,.297);
    }
  });
  box.rotation.y=-.56;
  const treasure=solid(wreck,'wreck-flame',g=>{
    part(g,'skirt',0x613321,0,.101,0,.279,.284,.279);
    part(g,'tube',gold,0,.243,0,.238,.068,.238);
    part(g,'leaf',glow,0,.534,0,.203,.426,.203);
    part(g,'gem',0xfffad4,0,1.277,0,.12,.232,.114);
  },0,.808);
  const beacon=point(world,0,land(0,29)+1.749,29,0xff973e,9,12);
  const flame=new T.Mesh(new T.OctahedronGeometry(.462),new T.MeshBasicMaterial({color:0xffef7c}));
  flame.position.copy(beacon.position);world.add(flame);
  const lights=[-10,10].map(x=>point(world,x,land(x,16)+1.97,16,0xff7426,0,9));
  return (g,t,camera)=>{
    // If the lamp lies on the line of sight, preserve the silhouette of
    // the ranger and the timing of an incoming strike.
    const c=camera.position,h=g.hero,vx=h.x-c.x,vz=h.z-c.z;
    const ratio=((29-c.z)*vz-c.x*vx)/Math.max(.01,vx*vx+vz*vz);
    const highView=g.s.port&&g.s.night&&c.y>land(h.x,h.z)+9;
    const hides=ratio>0&&ratio<1.06&&Math.hypot(c.x+ratio*vx,c.z+ratio*vz-29)<(highView?.69:1.24)&&
      (!highView||Math.hypot(h.x,h.z-29)<2.01);
    lantern.material.opacity=hides?.18:1;
    lantern.material.depthWrite=!hides;
    flame.visible=!hides;
    treasure.visible=g.s.port?!g.s.visits.includes('wreck'):!g.bag.count('wick');
    treasure.position.y=.881+sin(t*2)*.073;
    for(const {p,prop,base} of pines){
      prop.material=!g.menu&&obscures(g,c,p)?paleWood:base;
    }
    lights.forEach(l=>l.intensity=g.s.night?15:0);
    beacon.intensity=(g.s.night?49:7)*(1+.094*sin(8*t));
    flame.scale.y=g.s.night?2.681+.12*sin(t*8):1.351;
    bellTree.visible=!!g.s.built.tree;
    blades.visible=!g.s.port||!g.s.night;
    blades.rotation.z=.64+(g.s.built.mill?-(t*.861):0);
    for(const [id,obj,flag] of bolts){
      obj.visible=!g.s.port&&!!g.s.bolts[id];
      flag.visible=!g.s.port||!g.s.bolts[id];
    }
    for(const [p,obj] of mutable)obj.visible=!g.gone(p)&&(p.kind!=='bridge'||!g.s.built.bridge);
    for(const [i,{jewel,h}] of shines.entries()){
      jewel.position.y=h+.115*sin(t*2.71+i*1.28);
      jewel.rotation.y=t*2.8+.7*i;
    }
  };
}
