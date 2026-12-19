import * as T from 'three';
import { group, shape as part, rod } from '../walk/models.js';

const { sin, cos, PI, min } = Math;
const ink = 0x252437, brown = 0x773e30, cream = 0xffedc6, brass = 0xffb739, honey = 0xffda6c;
const hide = 0xb86539, coat = 0x21516a, dark = 0x2d2830, skin = 0xffb780;
const paint = new T.MeshLambertMaterial({vertexColors: true, flatShading:true});

// A rigid part (arm, face, pack) is one draw, with its own animation pivot.
// Share just the geometry across all poses of a species.
const cache = new Map();
export function solid(parent, key, build, x=0,y=0,z=0) {
  let geo=cache.get(key);
  if(!geo) {
    const root=new T.Group();
    build(root);
    root.updateMatrixWorld(true);
    const vertex=new T.Vector3(), xyz=[], rgb=[], ix=[];
    root.traverse(obj=>{
      if(!obj.isMesh)return;
      const a=obj.geometry, pos=a.attributes.position, c=obj.material.color, offset=xyz.length/3;
      for(let i=0;i<pos.count;i++){
        vertex.fromBufferAttribute(pos,i).applyMatrix4(obj.matrixWorld);
        xyz.push(vertex.x,vertex.y,vertex.z);
        rgb.push(c.r,c.g,c.b);
      }
      const index=a.index;
      for(let i=0;i<(index?index.count:pos.count);i++)ix.push(offset+(index?index.getX(i):i));
    });
    geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    geo.setIndex(ix);geo.computeVertexNormals();
    if(key)cache.set(key,geo);
  }
  const mesh=new T.Mesh(geo,paint);
  mesh.position.set(x,y,z);
  mesh.castShadow=true;mesh.receiveShadow=true;
  parent.add(mesh);
  return mesh;
}

const outfits = { cape: [0xc63524,0xf55c2e,0xffb949], sail: [0x13799d,0x2aadd0,0xa0fef3], coat: [0x274445,0x347360,0xf8b347] };
const twin=[-1,1];
function tool(g,id){
  if(id==='blade'){
    rod(g,brown,[0,-.16,0],[0,.23,0],.038);
    part(g,'rock',brass,0,-.17,0,.055,.07,.055);
    part(g,'box',brass,0,.15,0,.10,.065,.37);
    part(g,'gem',0xd3faf6,0,.56,0,.045,.6,.114);
    part(g,'box',0x7699ae,0,.40,0,.097,.45,.106);
    part(g,'gem',0x32e6e0,.056,.32,0,.018,.104,.035);
    return;
  }
  rod(g,hide,[0,-.22,0],[0,.74,0],.04);
  for(const y of [.03,-.16,.56,.7])part(g,'tube',brass,0,y,0,.05,.045,.05);
  if(id==='axe'){
    part(g,'box',0x314563,0,.66,.018,.15,.18,.27);
    part(g,'skirt',0x7196a7,0,.63,-.18,.186,.22,.053,PI/2,PI/2);
    part(g,'skirt',0xe9f8ef,0,.62,-.31,.21,.10,.06,PI/2,PI/2);
  }else{
    for(const j of twin)part(g,'cone',0xe88753,0,.62,j*.206,.108,.51,.085,j*1.92);
    part(g,'box',brass,0,.69,0,.11,.11,.15);
  }
}
function face(g){
  part(g,'rock',skin,0,.041,-.03,.269,.285,.25);
  part(g,'rock',0x512819,0,.161,.033,.283,.282,.261);
  for(const j of twin){
    part(g,'round',skin,.254*j,.036,.006,.058,.079,.043);
    part(g,'round',dark,.108*j,.028,-.254,.027,.046,.019);
    part(g,'round',0xffffff,.108*j+.008,.044,-.27,.009,.013,.009);
    part(g,'round',0xee7451,.161*j,-.029,-.221,.042,.013,.011,0,-.4*j);
    part(g,'rock',0x54271b,.224*j,.126,-.108,.05,.2,.113,.31,0,.09*j);
    part(g,'leaf',0x863d21,.109*j,.237,-.192,.14,.168,.082,-.46,.26*j,-.48);
    part(g,'rock',0x341c1e,.193*j,.042,.143,.084,.168,.131,.51);
    part(g,'rock',brass,.27*j,-.013,.028,.035,.044,.038);
  }
  part(g,'rock',0x512819,0,.078,.227,.15,.172,.084);
  part(g,'rock',0x85311d,0,.085,.292,.106,.072,.085);
  part(g,'rock',0x622d1d,0,-.03,.336,.133,.14,.13,-.43);
  part(g,'leaf',0x482021,0,-.171,.415,.102,.16,.112,-.74);
  rod(g,0x873024,[-.033,-.05,-.268],[0,-.059,-.268],.008);
  rod(g,0x873024,[0,-.059,-.268],[.031,-.049,-.268],.008);
  // Traveller's sea-green cap and a pair of wind feathers.
  const hat=group(g,0,.258,0);hat.rotation.z=.106;
  part(hat,'rock',0x19606a,0,.08,.04,.354,.231,.35);
  part(hat,'skirt',0x163949,0,-.004,0,.33,.112,.335);
  part(hat,'tube',brass,0,.029,.014,.336,.024,.334);
  part(hat,'rock',0x15384b,0,-.016,-.211,.329,.033,.198,.12);
  part(hat,'gem',brass,0,.057,-.325,.073,.099,.026);
  part(hat,'gem',0x76f4db,0,.056,-.345,.04,.053,.016);
  part(hat,'leaf',0xf05326,-.318,.19,.033,.063,.21,.064,.48,.15,.42);
  part(hat,'leaf',honey,-.391,.256,.117,.058,.242,.067,.55,.1,.54);
  part(hat,'rock',brass,-.301,.04,-.046,.055,.055,.056);
}

export function ranger(parent) {
  const root=group(parent), spin=group(root,0,.86), body=group(spin), torso=group(body);
  const head=solid(torso,'ranger-face',face,0,.736);
  solid(torso,'ranger-tunic',g=>{
    part(g,'skirt',coat,0,.09,0,.294,.385,.221);
    part(g,'trunk',0x317690,0,.381,0,.218,.375,.159);
    part(g,'tube',brass,0,-.107,0,.295,.03,.22);
    part(g,'tube',brown,0,.131,0,.264,.089,.199);
    part(g,'box',brass,0,.132,-.199,.13,.089,.025);
    part(g,'skirt',0xff772c,0,.52,-.012,.271,.172,.216);
    part(g,'rock',0xf24424,0,.587,0,.257,.108,.212);
    part(g,'gem',cream,0,.411,-.195,.054,.08,.03);
    for(const i of twin){
      rod(g,hide,[i*.198,.505,-.033],[i*.118,.178,-.166],.032);
      part(g,'box',brass,i*.155,.322,-.131,.057,.049,.053);
    }
    part(g,'box',hide,-.25,.107,-.052,.131,.14,.15,.05,.05,.12);
  });
  const pack=solid(torso,'pack',g=>{
    part(g,'box',brown,0,0,0,.42,.455,.214);
    part(g,'box',hide,0,.023,.031,.383,.361,.208);
    part(g,'box',0xe79852,0,.117,.084,.397,.135,.144);
    part(g,'box',0x934129,0,-.107,.161,.251,.149,.062);
    part(g,'box',brass,0,-.076,.203,.049,.056,.02);
    rod(g,cream,[-.277,.239,.026],[.267,.239,.026],.088);
    for(const i of twin){
      rod(g,brown,[i*.136,.239,.026],[i*.178,.239,.026],.094);
      part(g,'box',brown,i*.145,.04,.143,.041,.268,.032);
      part(g,'box',brass,i*.145,.068,.163,.05,.047,.02);
      part(g,'tube',0x327583,i*.236,-.096,.034,.06,.158,.06);
    }
    part(g,'gem',0x76ffbf,0,.11,.173,.058,.069,.02);
  },0,.316,.264);
  const robes={};
  for(const [id,[base,main,trim]] of Object.entries(outfits))robes[id]=solid(torso,'robe'+id,g=>{
    part(g,'skirt',main,0,-.302,0,.408,.719,.111);
    part(g,'skirt',base,0,-.541,0,.42,.33,.114);
    part(g,'tube',trim,0,-.646,0,.418,.039,.117);
    for(const i of twin){
      part(g,'leaf',main,i*.242,-.469,.031,.169,.374,.089,.03,0,.235*i);
      part(g,'gem',trim,i*.248,-.584,.133,.04,.089,.017);
    }
    part(g,'leaf',trim,0,-.53,.11,.062,.107,.027);
  },0,.55,.121);
  const legs=[], arms=[];
  for(const side of twin){
    const thigh=solid(body,'ranger-legs',g=>{
      part(g,'trunk',ink,0,-.162,0,.104,.33,.108);
      part(g,'rock',ink,0,-.334,0,.103,.12,.1);
    },.126*side,-.029);
    const foot=solid(thigh,'ranger-boots',g=>{
      part(g,'trunk',brown,0,-.19,0,.087,.36,.093);
      part(g,'tube',hide,0,-.09,0,.114,.081,.108);
      part(g,'rock',brown,0,-.391,-.044,.112,.119,.172);
      part(g,'box',dark,0,-.45,-.043,.203,.049,.305);
      part(g,'tube',brass,0,-.323,0,.102,.039,.103);
    },0,-.334);
    legs.push({thigh,foot,side});
    const arm=solid(torso,'ranger-arm',g=>{
      part(g,'trunk',coat,0,-.124,0,.091,.301,.096);
      part(g,'rock',coat,0,-.015,0,.122,.14,.126);
      part(g,'tube',cream,0,-.188,0,.107,.064,.11);
    },side*.24,.456);
    arm.rotation.z=side*.169;
    const hand=solid(arm,'ranger-hand',g=>{
      part(g,'trunk',brown,0,-.117,0,.081,.228,.081);
      part(g,'tube',brass,0,-.171,0,.081,.035,.081);
      part(g,'rock',skin,0,-.263,0,.085,.099,.096);
    },0,-.23);
    arms.push({arm,hand,side});
  }
  const held=group(arms[1].hand,0,-.257,-.012), gear={};
  for(const id of ['axe','blade','pick'])gear[id]=solid(held,'tool'+id,g=>tool(g,id));
  const charm=solid(pack,'wear-charm',g=>{
    rod(g,brass,[0,0,0],[0,-.118,0],.009);
    part(g,'gem',0x45ffda,0,-.16,0,.052,.084,.043);
  },.218,.009,.197);

return {root, animate(h,t) {
    root.rotation.y=-h.yaw;
    const speed=min(1,h.speed*.225), step=h.hike*(h.running?1.9:2.25);
    const roll=h.roll>0?1-h.roll/.52:0, tuck=sin(roll*PI);
    const crouch=h.crouch?1:0, air=min(h.air*3,1);
    const hit=(h.pose==='swing'||h.pose==='gather')&&h.busy>0;
    const swing=hit?sin(PI*(1-h.busy/(h.pose==='gather'?.55:.26))):0;
    const cuddle=h.pose==='pet'?min(h.busy*5,1):0;
    const run=speed*(h.running?1.25:.83);
    spin.rotation.x=-roll*2*PI;
    spin.position.y=.86-tuck*.26;
    body.position.y=.01*sin(t*3)+.034*run*(1-Math.abs(cos(step)))-.237*crouch-.13*cuddle;
    torso.rotation.x=-run*.19-.42*crouch-.47*cuddle-.39*swing-tuck*.9+h.flash*.74;
    torso.rotation.y=.091*sin(step)*run+.45*swing;
    head.rotation.y=.082*sin(t*1.9)-torso.rotation.y*.7;
    head.rotation.x=sin(t*3.1)*.036+.17*crouch-.12*cuddle+.09*run;
    pack.rotation.x=.04*sin(step*2)*run;
    charm.visible=!!h.slots.charm;
    charm.rotation.z=.16*sin(step)*run;
    for(const [id,obj] of Object.entries(robes)){
      obj.visible=h.slots.body===id;
      obj.rotation.x=-.19-.036*sin(t*3)-run*(.23+.055*sin(step*2));
    }
    for(const {thigh,foot,side} of legs) {
      const stride=run*sin(step)*side;
      thigh.rotation.x=.62*stride+.22*run+.79*crouch+.22*cuddle+1.28*tuck+(side<0?.87:-.13)*air;
      foot.rotation.x=-.85*Math.max(0,cos(step)*side)*run-1.49*crouch-.71*air-.64*cuddle-tuck*1.78;
    }
    for(const {arm,hand,side} of arms) {
      arm.rotation.x=-.55*sin(step)*side*run+.12*crouch+1.37*tuck+(side>0?1.72*swing+cuddle:.28*swing+.22*cuddle);
      if(h.peaceful&&side>0)arm.rotation.x+=.749+.13*sin(t*4.1);
      arm.rotation.z=side*(.176+air*.99+.1*run+.32*swing);
      hand.rotation.x=.24+.39*run+.96*tuck+(side>0?.46*cuddle+.12:0);
    }
    held.visible=!tuck&&cuddle<.1&&!h.peaceful;
    held.rotation.set(-1.39-1.4*swing,0,-.12-.34*swing);
    for(const [id,obj] of Object.entries(gear))obj.visible=h.slots.weapon===id;
  }};
}

const markings={
  pup:[0x168374,0x53cfa9,0xffedbf,0x114857],
  hart:[0xb34c23,0xe88536,0xffefc2,0x613128],
  fox:[0xc63429,0xff7326,0xffdc91,0x6c282c],
  mole:[0x404576,0x767fb7,0xf7e4d3,0x212446],
  foe:[0x43285e,0x7a499e,0xbd4092,0x221c41],
};
export function creature(parent,id) {
  const [back,fur,belly,dark]=markings[id];
  const wild=id==='foe', deer=id==='hart', fox=id==='fox', dog=id==='pup', badger=id==='mole';
  const height=deer?.895:badger?.42:.495, width=badger?.4:deer?.32:.29;
  const root=group(parent), body=group(root,0,height);
  const parts=f=>id+'-'+f;
  solid(body,parts('body'),g=>{
    part(g,'rock',belly,0,-.022,0,width,.306,.578);
    part(g,'rock',back,0,.058,.063,width+.016,.291,.55);
    part(g,'rock',fur,0,.14,.023,width,.227,.509);
    part(g,'rock',belly,0,.062,-.315,width*.99,.31,.302);
    if(deer)rod(g,fur,[0,.027,-.322],[0,.655,-.447],.213,.153);
    for(const j of twin) {
      if(deer)for(let k=0;k<4;k++)
        part(g,'round',cream,j*(width-.036),.127+.066*(k%2),-.124+k*.116,.041,.042,.056);
      if(!deer)part(g,'leaf',belly,.193*j,.122,-.266,.161,.276,.104,0,0,-.84*j);
      if(badger||wild)for(let k=0;k<3;k++)part(g,'gem',badger?0x91ceff:0xda3993,j*.16,.29,.016+k*.19,.117,.237,.12,.5,0,-.47*j);
    }
  });
  const collar=solid(body,parts('collar'),g=>{
    const c=dog?0xff8521:0x0a9e97;
    part(g,'rock',c,0,.158,-.316,.331,.102,.309);
    part(g,'leaf',c,0,.024,-.615,.191,.184,.047,.296);
    part(g,'gem',brass,0,.046,-.648,.077,.093,.038);
    part(g,'leaf',c,.275,.14,-.194,.167,.062,.24,-.32,.58);
  });
  const sacks=solid(body,parts('sacks'),g=>{
    for(const j of twin){
      part(g,'box',hide,.292*j,.095,.138,.188,.319,.406,0,0,-.2*j);
      part(g,'box',cream,.334*j,.212,.138,.166,.094,.421,0,0,-.2*j);
      part(g,'box',brass,.41*j,.115,.138,.043,.11,.088);
    }
    rod(g,brown,[-.32,.323,.136],[.32,.323,.136],.068);
  });
  const face=solid(body,parts('face'),g=>{
    part(g,'rock',fur,0,.016,0,.337,.294,.299);
    part(g,'rock',belly,0,-.082,-.062,.306,.206,.265);
    part(g,'rock',belly,0,-.088,-.247,.163,.118,.163);
    part(g,'rock',wild?0xff539c:ink,0,-.036,-.398,.066,.044,.043);
    if(dog||fox)part(g,'round',0xe95646,0,-.179,-.32,.058,.07,.043);
    for(const j of twin){
      if(badger||wild)part(g,'rock',dark,.145*j,.038,-.207,.091,.207,.088,.17,0,j*-.183);
      if(!deer)part(g,'leaf',belly,.282*j,-.039,-.097,.163,.093,.14,.04,0,.215*j);
      part(g,'round',wild?0xffb426:ink,.151*j,.016,-.273,.039,wild?.037:.064,.019,.09,.13*j,.35*j);
      part(g,'round',wild?0xffe8ab:0xffffff,.151*j+.009,.039,-.292,.014,.019,.009);
      if(!wild)part(g,'round',0xff896a,.211*j,-.053,-.255,.044,.018,.012,.18,-.351*j);
      if(deer){
        const tip=[j*.37,.827,.062];
        rod(g,honey,[j*.13,.173,0],[j*.267,.526,.107],.052,.04);
        rod(g,honey,[j*.267,.526,.107],tip,.037,.026);
        rod(g,brass,[j*.267,.496,.107],[j*.492,.647,.041],.032,.021);
        rod(g,honey,[j*.267,.507,.107],[j*.142,.635,.038],.034,.027);
        part(g,'gem',cream,...tip,.05,.114,.046);
      }
    }
    part(g,'leaf',wild?0xff427f:cream,0,.151,-.261,.06,.119,.043,-.279);
    part(g,'leaf',fur,.03,.261,.031,.114,.141,.126,.77,.06,-.41);
  },0,deer?.648:.342,deer?-.478:-.411);
  const sling=wild&&solid(body,'siege-rack',g=>{
    // A stone basket above the dark coat reads from the overhead camera.
    part(g,'skirt',0x98413b,0,.323,.184,.418,.236,.374,0,0,PI);
    part(g,'tube',0xff9846,0,.441,.184,.43,.074,.386);
    part(g,'rock',0xf55b28,0,.632,.191,.343,.366,.325);
    part(g,'gem',0xffcc60,0,.772,.192,.266,.312,.22);
    for(const j of twin){
      rod(g,0x703552,[j*.238,.032,.1],[j*.449,.747,.107],.077);
      part(g,'cone',0xffab4e,j*.497,.863,.103,.098,.316,.089,0,0,-j*.315);
    }
  });
  const ears=[], legs=[];
  for(const j of twin){
    const ear=solid(face,parts('ear'),g=>{
      if(badger){
        part(g,'round',dark,0,.067,0,.106,.105,.077);
        part(g,'round',0xef8967,0,.067,-.028,.073,.061,.068);
      }else{
        part(g,'cone',dark,0,.137,.027,.161,.439,.117,.181);
        part(g,'cone',wild?0xef4489:0xff9c72,0,.119,-.047,.106,.312,.063,.225);
      }
    },j*.214,.18,.032);
    ears.push({ear,j});
    for(const k of twin){
      const length=height-.065;
      const leg=solid(body,parts('foot'),g=>{
        part(g,'skirt',back,0,-length*.24,0,deer?.066:.077,length*.78,deer?.074:.092,0,0,PI);
        part(g,'tube',belly,0,-length*.748,0,deer?.055:.074,length*.39,deer?.06:.077);
        part(g,'rock',deer?dark:belly,0,-length*.958,-.028,.092,.095,.132);
      },width*.55*j,0,.289*k);
      legs.push({leg,j,k});
    }
  }

const tail=solid(body,parts('tail'),g=>{
    if(badger||deer)part(g,'rock',belly,0,.103,.092,.121,.174,.112,.45);
    else {
      const length=fox?.72:.46;
      part(g,'rock',fur,0,.156,.294,.169,.183,length*.79,-.46);
      part(g,'leaf',fox?honey:belly,0,.306,.469,.156,.176,length*.78,-.757);
      if(fox)part(g,'leaf',0xfffdb5,0,.553,.711,.081,.084,.278,-1.12);
    }
  },0,.085,.413);
  return {root, animate(p,t) {
    const rush=min(1,p.speed*.27), phase=t*(9+rush*4), hop=p.joy>0?Math.abs(sin(p.joy*7)):0;
    const crouched=p.eating>0&&p.state==='bait', afraid=p.state==='flee';
    root.rotation.y=-p.yaw;
    const brace=p.windup>0, attack=p.cooldown>.64&&!p.state&&!p.down;
    const lean=attack?sin(min(1,(p.cooldown-.64)*3.6)*PI):0;
    body.position.y=height+sin(t*3.75)*.021+hop*.297+Math.abs(sin(phase))*.092*rush
      -(p.down?height*.6:brace?.185:crouched?.127:0)+lean*.166;
    body.rotation.z=p.down?PI*.49:0;
    body.rotation.x=brace?.2:-lean*.16+sin(phase)*rush*.054;
    body.position.z=-lean*.371+(p.flash>0?.174:0);
    face.rotation.set(crouched?-.78:afraid?.215:.048*sin(t*3.5)-.088*hop, .081*sin(t*1.6),p.state==='watch'?.266:hop*.158);
    face.position.y=(deer?.648:.342)-(crouched?(deer?.61:.213):0);
    tail.rotation.y=(.37+.24*hop)*sin(t*(p.joy?21:7));
    tail.rotation.x=afraid?.8:-.18+.13*sin(t*6.15);
    if(sling){
      sling.visible=!!p.siege;
      sling.rotation.x=brace?-.21:lean*.48;
    }
    collar.visible=!!p.order;
    sacks.visible=['courier','back'].includes(p.order);
    for(const {ear,j} of ears)ear.rotation.z=-j*((deer?.974:.346)+(afraid?.635:p.state==='watch'?-.19:0)+.066*sin(t*4));
    for(const {leg,j,k} of legs)leg.rotation.x=rush*.744*sin(phase)*j*k+hop*.394+lean*.85;
    root.scale.setScalar((p.big?1.48:p.siege?1.42:wild?1.17:1)*(p.fade!=null?Math.max(.008,p.fade/.36):1));
  }};
}
