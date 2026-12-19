// Port-only meshes. All roots use the same positions as the contact and
// collision records. Static details of a building are merged into one draw.
import * as T from 'three';
import { group,shape as block,rod } from '../../walk/models.js';
import { solid } from '../figures.js';
import { land } from '../island.js';
import { arms,distance,yawTo } from '../catalog.js';
import { townsfolk,buildings,sides,towerRange,berths,ships,voyage } from './book.js';
import { towerTarget } from './waves.js';
const {PI,sin,cos}=Math;
const timber=0x683931,plank=0xb9703c,honey=0xffc253,straw=0xffe8a7,brick=0xb44630,white=0xfff2d3;
const jade=0x168083,sea=0x194860,sage=0x65ae6d,brass=0xe99337,iron=0x465468,ink=0x322838;
const pair=[-1,1];
const box=(g,c,...args)=>block(g,'box',c,...args);
const ball=(g,c,...args)=>block(g,'rock',c,...args);
const post=(g,c,...args)=>block(g,'tube',c,...args);
const gem=(g,c,...args)=>block(g,'gem',c,...args);
function crate(g,x,y,z,w=.86){
  const b=group(g,x,y,z);b.scale.setScalar(w);
  box(b,plank,0,.409,0,1,.82,1);
  for(const i of pair){
    for(const j of pair)box(b,timber,i*.46,.42,j*.46,.1,.9,.1);
    box(b,timber,0,.43,.508*i,1.22,.105,.052,0,0,.64);
    box(b,brass,0,.43+i*.35,0,1.032,.106,1.032);
  }
}
function lantern(g,x,y,z){
  post(g,timber,x,y+.36,z,.029,.57,.029);
  block(g,'round',0xffad34,x,y,z,.228,.289,.226);
  for(const d of pair)post(g,brick,x,y+.24*d,z,.159,.076,.159);
  post(g,honey,x,y-.371,z,.052,.199,.052);
}
function cottage(g,id){
  const roof=id==='inn'?brick:id==='loft'?jade:0x394b6d;
  const trim=id==='inn'?0xe76831:id==='loft'?0x31a695:0x285c77;
  box(g,0x66717c,0,-.17,0,3.62,1.29,3.53);
  box(g,straw,0,1.48,0,3.5,2.36,3.4);
  box(g,plank,0,2.86,0,2.96,.9,3.42);
  box(g,timber,0,3.48,0,1.32,.46,3.41);
  for(const side of pair){
    box(g,timber,0,1.58,side*1.71,.13,2.62,.14);
    for(const d of pair)box(g,timber,1.71*d,1.55,1.66*side,.18,2.53,.19);
    box(g,timber,0,1.32+side*.99,0,3.73,.137,3.56);
    // Stepped tiled roof, ridge, fascia and a projecting eave.
    box(g,roof,1.086*side,3.17,0,2.84,.23,4.53,0,0,-.616*side);
    box(g,timber,2.22*side,2.335,0,.18,.27,4.56);
    for(let k=0;k<6;k++){
      const f=(k+.54)/6;
      box(g,k%2?roof:trim,2.29*side*f,4.09-1.61*f,0,.54,.126,4.56,0,0,-.616*side);
    }
    for(const d of pair)box(g,plank,1.12*side,3.22,d*2.256,2.94,.165,.15,0,0,-.62*side);
    const x=1.18*side;
    box(g,timber,x,1.49,-1.74,.86,1.07,.113);
    box(g,honey,x,1.52,-1.809,.694,.846,.058);
    box(g,timber,x,1.5,-1.858,.086,.993,.06);box(g,timber,x,1.5,-1.86,.811,.082,.06);
    box(g,trim,x,.94,-1.869,.98,.198,.33);
    for(let j=0;j<5;j++){
      ball(g,sage,x+(j-2)*.18,1.086,-1.92,.185,.139,.156);
      ball(g,j%2?white:0xef5744,x+(j-2)*.18,1.196,-1.971,.076,.076,.076);
    }
    box(g,timber,1.75*side,1.48,0,.15,1.34,1.2);
    box(g,honey,1.86*side,1.48,0,.08,1,1);
    box(g,timber,1.917*side,1.48,0,.073,1.13,.09);
    box(g,timber,1.917*side,1.48,0,.073,.08,1.1);
  }
  box(g,trim,0,4.073,0,.29,.249,4.74);
  box(g,timber,0,1,-1.764,1.32,2.21,.183);
  for(let i=0;i<5;i++)box(g,plank,-.44+i*.22,1,-1.87,.207,1.915,.052);
  gem(g,honey,0,1.53,-1.93,.179,.235,.048);
  ball(g,honey,.334,.87,-1.922,.067,.067,.067);
  box(g,iron,0,.061,-2,1.51,.22,.78);
  box(g,brick,1.14,3.83,.86,.568,1.92,.58);
  box(g,timber,1.14,4.7,.86,.756,.196,.753);
  lantern(g,-.786,1.979,-2.11);
}
function stall(g){
  for(const i of pair)for(const j of pair)post(g,timber,i*1.61,1.28,.783*j,.086,2.83,.084);
  for(let i=-4;i<=4;i++){
    const c=i%2?0xffe5af:0xd75937;
    for(const j of pair)box(g,c,i*.452,2.787,.648*j,.469,.139,1.53,.374*j);
    box(g,c,i*.452,2.42,-1.342,.467,.341,.09);
    ball(g,c,i*.452,2.27,-1.342,.227,.101,.066);
  }
  box(g,plank,0,.422,0,3.61,1.13,1.58);
  box(g,timber,0,.989,0,3.83,.146,1.69);
  for(let i=-1;i<=1;i++){
    box(g,brass,i*1.133,1.099,-.241,1.08,.215,.895);
    for(let k=0;k<6;k++){
      const x=i*1.133+(k%3-1)*.33;
      const z=k<3?-.052:-.42;
      if(i===0)gem(g,0x49effa,x,1.345,z,.188,.4,.174,.25*k);
      else ball(g,i<0?0xf95420:0x7eaf34,x,1.268,z,.183,.218,.188);
    }
  }
  lantern(g,1.734,1.826,-1.156);
}
function worktable(g){
  box(g,timber,0,.4,0,1.57,.91,1.01);
  box(g,plank,0,.869,0,1.84,.18,1.15);
  for(const j of pair)box(g,brass,j*.684,.859,0,.085,.22,1.166);
  box(g,iron,0,1,0,.817,.16,.55);
  box(g,iron,0,1.18,0,.421,.38,.395);
  box(g,0x7490a0,0,1.355,0,.991,.222,.479);
  rod(g,iron,[.4,1.378,0],[.964,1.42,0],.17,.032);
  rod(g,timber,[-.71,1.039,.21],[-.98,1.09,-.364],.052);
  box(g,0x556476,-.984,1.119,-.34,.408,.244,.217,0,.24);
  for(let i=0;i<4;i++)gem(g,0x32e8f9,.44+.11*i,1.032,.356,.113,.16+.033*i,.098,.18,.45,i*.212);
  for(const i of pair)rod(g,iron,[.1,.56,i*.53],[.51,.56,i*.53],.043);
}
function oven(g){
  post(g,0x8d6249,0,.38,0,1.014,1.15,1);
  post(g,brick,0,.858,0,1.086,.261,1.086);
  post(g,honey,0,1,0,.83,.09,.83);
  block(g,'skirt',iron,0,1.226,0,.692,.534,.69,PI);
  post(g,0xe0792d,0,1.51,0,.666,.058,.662);
  for(let i=0;i<8;i++)ball(g,i%3?straw:sage,sin(i*.783)*.39,1.56,cos(i*.783)*.38,.088,.072,.088);
  rod(g,plank,[-.16,1.57,0],[-.658,2.36,-.25],.065);
  box(g,ink,0,.47,-.99,.937,.584,.09);
  for(const d of [-1,0,1])gem(g,d?honey:0xffeb94,d*.19,.424,-1.056,.135,.204,.109);
}

// The ship in the channel, the one in the report and its cargo come
// from the same manifest. They share the hull used for collisions.
const sails={
  grain:[brick,straw,0xf6bd4f,jade],
  iron:[0x1b3558,0x238798,0xa7edec,0x264c79],
  family:[0x782b55,0xe35354,0xfca046,0xae3557],
  trade:[0x254352,0x6eba87,0xffcd6e,sea],
};
function packetBoat(g,style){
  const [edge,canvas,stripe,roof]=sails[style];
  block(g,'skirt',sea,0,.39,0,1.754,.966,4.63,PI);
  post(g,plank,0,.889,0,1.76,.219,4.66);
  post(g,honey,0,.779,0,1.727,.127,4.592);
  for(const i of pair){
    rod(g,timber,[i*1.64,1.14,-1.46],[i*1.644,1.14,1.5],.086);
    for(let j=-2;j<=2;j++)post(g,timber,i*1.649,1.03,j*.72,.064,.41,.067);
    lantern(g,i*1.142,2.27,2.071);
    post(g,timber,i*1.153,1.856,2.075,.077,2.039,.076);
    if(style==='iron'){
      for(let j=0;j<3;j++){
        const y=1.154+j*.289;
        box(g,0x7a9bb3,i*.99,y,.79,.718,.255,1.229);
        box(g,0xc0dae5,i*.99,y+.115,.79,.641,.043,1.158);
        for(const d of pair)box(g,brass,i*.99,y,.79+d*.374,.73,.298,.086);
      }
    }else if(style!=='family')crate(g,i*.826,1,1.38);
  }
  box(g,white,0,1.571,2.483,1.92,1.152,1.248);
  box(g,roof,0,2.17,2.47,2.42,.246,1.67);
  box(g,sea,0,1.719,3.13,1.33,.502,.101);
  post(g,timber,0,4.525,-.95,.128,7.45,.127);
  for(let i=0;i<10;i++){
    const a=(i+1)/10;
    const w=3.23+a*1.04;
    const z=-1.06-.784*sin(a*PI);
    box(g,i===0||i===9?edge:i===5?stripe:canvas,0,7.294-i*.51,z,w,.535,.152);
    for(const j of pair)box(g,edge,j*(w*.5-.08),7.294-i*.51,z,.202,.541,.175);
    if(i%3===0)rod(g,plank,[-w*.52,7.31-i*.51,z],[w*.52,7.31-i*.51,z],.037);
  }
  for(const j of pair){
    const z=-1.838+j*.232;
    if(style==='family'){
      // A forked tail and two wings against a vermilion sail.
      for(const d of pair){
        box(g,white,d*.69,5.528,z,1.415,.267,.076,0,0,d*.502);
        gem(g,white,d*.872,5.59,z,.606,.116,.057,0,0,d*.448);
        box(g,white,d*.266,4.583,z,.123,1.198,.072,0,0,d*.489);
        box(g,straw,d*1.163,5.946,z,.727,.116,.071);
      }
      gem(g,white,0,5.103,z,.319,.739,.104);
    }else{
      gem(g,style==='grain'?0xd44f28:edge,0,5.16,z,.912,1.294,.136);
      gem(g,style==='iron'?0x95efff:straw,0,5.16,z+j*.096,.548,.864,.109);
      gem(g,style==='iron'?white:0xf0932c,0,5.16,z+j*.196,.279,.587,.063);
      for(const d of pair)box(g,edge,d*.953,5.16,z,.904,.156,.052,0,0,d*.283);
    }
    box(g,sea,j*.971,1.698,2.551,.076,.544,.773);
    for(const d of pair)box(g,honey,j*1.014,1.702,2.551+d*.178,.031,.331,.222);
    rod(g,timber,[0,8.1,-.95],[j*1.73,7.36,-1.26],.026);
    rod(g,timber,[j*2.21,2.7,-1.04],[j*1.21,1,1.81],.036);
  }
  box(g,edge,.773,8,-.95,1.55,.716,.07,0,0,.085);
  gem(g,honey,0,8.51,-.95,.162,.303,.171);
}
function turret(g){
  post(g,iron,0,.226,0,1.14,.486,1.13);
  for(let i=0;i<6;i++){
    const a=i*PI/3;
    rod(g,timber,[sin(a),.401,cos(a)],[.76*sin(a),2.41,.76*cos(a)],.154,.107);
    rod(g,plank,[sin(a),.55,cos(a)],[.76*sin(a+PI/3),2.28,.76*cos(a+PI/3)],.092);
  }
  post(g,plank,0,2.271,0,1.071,.215,1.07);
  for(const y of [.511,2.14,2.38])post(g,honey,0,y,0,1.087,.087,1.086);
  post(g,iron,0,2.517,0,.46,.343,.464);
}
function crossbow(g){
  box(g,timber,0,0,.15,.356,.309,2.234);
  for(const i of pair){
    rod(g,brass,[i*.09,.03,-.59],[i*.987,.078,-.464],.112);
    rod(g,honey,[i*.987,.078,-.464],[i*1.421,.151,.029],.094);
    rod(g,straw,[i*1.421,.151,.029],[0,.151,.871],.022);
    box(g,jade,.22*i,0,.108,.13,.264,1.124);
  }
  box(g,white,0,.178,-.41,.114,.117,2.49);
  gem(g,0x44e0fa,0,.184,-1.707,.175,.19,.44);
}
function rampart(g){
  for(let i=-3;i<=3;i++){
    post(g,plank,i*.551,.612,0,.223,1.72,.223);
    block(g,'cone',straw,i*.551,1.69,0,.224,.446,.224);
  }
  for(const i of pair)box(g,timber,0,.826+i*.427,-.24,4.17,.236,.138);
}
function guideposts(g){
  for(const [i,dir] of pair.entries()){
    for(let j=0;j<5;j++){
      const x=dir*(11.2+j*.737),z=14.93-j*2.56;
      const m=group(g,x,land(x,z),z);m.rotation.y=-dir*.42;
      post(m,plank,1.722*dir,.62,0,.08,1.583,.083);
      box(m,i?jade:brick,dir*1.478,1.219,0,.535,.476,.094);
      gem(m,honey,dir*1.722,1.54,0,.138,.242,.129);
    }
    for(let i=1;i<=6;i++){
      const x=dir*i*1.418,z=29-1.89*i;
      const m=group(g,x,land(x,z)+.034,z);
      // Low stone trail from each post into the town.
      for(const b of pair)ball(m,i%2?0xc0b393:0xb3ae8a,b*.29,.008,.04*b,.378,.071,.448);
    }
  }
}
// Strings of flags and lamps are separate so that they can get out of
// the way when viewed from behind the character.
function bunting(g){
  for(const j of pair){
    const x=j*4.4,z=18.7;
    post(g,plank,x,land(x,z)+2.105,z,.114,4.787,.115);
    gem(g,honey,x,land(x,z)+4.54,z,.172,.32,.179);
  }
  for(let i=0;i<13;i++){
    const x=-4.4+i*8.8/13,next=x+8.8/13;
    const y=x=>6.92+.034*x*x-.11*x;
    rod(g,timber,[x,y(x),18.7],[next,y(next),18.7],.035);
    const c=[brick,honey,jade,straw][i%4];
    block(g,'blade',c,x+.31,y(x+.31)-.351,18.7,.349,.72,.046,PI);
  }
}

function villager(parent,t,deck=false){
  const {id,color}=t;
  const root=group(parent),torso=group(root,0,.731);
  const smith=id==='smith',cook=id==='cook',trader=id==='vendor',key='town-'+id;
  const skin=smith?0xc68254:trader?0xe5a46f:0xf4b27b;
  const hair=smith?0x49302a:cook?0x653230:trader?0x653931:0x342746;
  const width=smith?.347:cook?.336:trader?.343:.282;
  solid(torso,key+'body',g=>{
    block(g,'skirt',color,0,.212,0,width,.702,.252);
    post(g,timber,0,.054,0,width+.002,.119,.26);
    box(g,honey,0,.047,-.267,.14,.112,.06);
    if(cook||smith){
      box(g,cook?white:timber,0,.186,-.242,width*1.19,.717,.055);
      for(const d of pair)box(g,straw,d*.123,.416,-.222,.056,.326,.063,.136);
      box(g,cook?brick:plank,0,.154,-.28,.293,.192,.05);
    }else{
      for(const d of pair)box(g,trader?honey:straw,d*.099,.352,-.201,.072,.425,.062,.053,0,d*-.54);
      gem(g,brass,0,.329,-.269,.082,.107,.053);
      post(g,trader?timber:brick,0,.53,0,.272,.126,.218);
    }
  });
  const head=solid(torso,key+'face',g=>{
    ball(g,hair,0,.065,.042,.363,.383,.337);
    ball(g,skin,0,-.027,-.068,.333,.308,.296);
    for(const j of pair){
      ball(g,skin,j*.321,-.02,-.017,.062,.079,.064);
      ball(g,ink,j*.139,-.026,-.335,.034,.059,.025);
      ball(g,white,j*.14-.008,-.004,-.359,.013,.017,.009);
      ball(g,0xd56f51,j*.187,-.088,-.307,.053,.022,.018);
      box(g,hair,j*.144,.062,-.346,.122,.022,.031,0,0,j*(smith?.197:-.151));
      if(!trader)ball(g,hair,j*.286,.058,-.13,.065,.168,.097);
      if(smith||trader)ball(g,hair,j*.075,-.136,-.341,.106,.033,.041,0,0,-.23*j);
      if(id==='pilot')ball(g,hair,j*.233,-.246,.146,.112,.329,.116);
    }
    if(!smith)box(g,0x993f2c,0,-.155,-.319,.099,.021,.02);
    if(smith){
      ball(g,hair,0,-.227,-.13,.267,.147,.197);
      for(let i=-2;i<=2;i++)ball(g,hair,.121*i,.274,-.102,.106,.152,.118,0,0,i*.213);
      post(g,color,0,.192,0,.374,.098,.377);
    }else if(cook){
      for(let i=-2;i<=2;i++)ball(g,white,i*.129,.348-i*i*.023,.017,.173,.162,.327);
      post(g,color,0,.209,0,.392,.119,.379);
    }else{
      const cap=trader?honey:color;
      post(g,trader?straw:sea,0,.187,0,trader?.541:.41,.076,trader?.52:.413);
      block(g,'skirt',cap,0,.316,0,.388,.227,.388);
      post(g,trader?brick:straw,0,.248,0,.374,.068,.374);
      gem(g,honey,0,.289,-.383,.088,.103,.048);
    }
  },0,.868);
  const arms=[],legs=[];
  for(const j of pair){
    arms.push(solid(torso,key+'arm'+j,g=>{
      post(g,color,0,-.143,0,.101,.328,.108);
      post(g,straw,0,-.264,0,.111,.056,.114);
      ball(g,skin,0,-.377,-.037,.089,.144,.095);
      if(smith&&j===1){
        rod(g,plank,[0,-.573,.153],[0,-.4,-.44],.04);
        box(g,iron,0,-.38,-.495,.166,.339,.19,.23);
        box(g,brass,0,-.439,-.48,.171,.045,.197,.23);
      }
    },j*(width+.015),.436));
    legs.push(solid(root,key+'leg',g=>{
      box(g,sea,0,-.298,0,.17,.568,.198);
      box(g,timber,0,-.526,-.044,.209,.236,.306);
    },j*.155,.645));
  }
  root.scale.setScalar(smith?1.096:trader?.952:1);
  return (q,t,g)=>{
    const pace=q.speed>.06?sin(t*8)*.46:0;
    const meet=deck||distance(q,g.hero)<3.6&&!g.s.night;
    root.position.set(q.x,deck?0:land(q.x,q.z),q.z);
    root.rotation.y=-q.yaw;
    head.rotation.y=.109*sin(t*1.38);head.rotation.x=.034*sin(t*2.3);
    torso.position.y=.741+.017*cos(t*2.72)+.044*Math.abs(pace);
    legs[0].rotation.x=pace;legs[1].rotation.x=-pace;
    arms[0].rotation.x=-pace+.091;
    arms[1].rotation.x=pace+(smith?(meet?.62:.36):meet?2.317:.151);
    arms[1].rotation.z=meet&&!smith?.24+.25*sin(t*6.9):.155;
    arms[0].rotation.z=-.173;
  };
}

export function harborView(world){
  const root=group(world);
  const locals=Object.fromEntries(townsfolk.map(t=>[t.id,villager(root,t)]));
  const roofs=[];
  for(const b of buildings){
    const draw=({house:cottage,stall,oven,forge:worktable})[b.kind];
    const model=solid(root,'home-'+b.id,m=>draw(m,b.id),b.x,land(b.x,b.z),b.z);
    model.rotation.y=b.angle;
    if(b.id==='shed')model.scale.setScalar(.87);
    roofs.push({model,b});
  }
  const boat=group(root);
  const boats=new Map([...ships.map(s=>s.sail),'trade'].map(style=>
    [style,solid(boat,'vessel-'+style,m=>packetBoat(m,style))]));
  const family=group(boat);
  const welcome=group(family,.998,1,1.207);
  const child=group(family,1.162,1,.238);child.scale.setScalar(.751);
  const parentPose=villager(welcome,{id:'returning',color:0xb03146},true);
  const childPose=villager(child,{id:'junior',color:0x28857c},true);
  const crates=solid(root,'arrival',m=>{
    for(let i=0;i<4;i++){
      const x=14.3+(i%2)*.88,z=30.27+Math.floor(i/2)*.89;
      crate(m,x,land(x,z),z,.83);
    }
    crate(m,14.67,land(14.62,30.34)+.721,30.56,.7);
    for(let i=0;i<3;i++)crate(m,5+i*.633,land(5+i*.633,23.85),23.85,.602);
  });
  solid(root,'markers',guideposts);
  const flags=solid(root,'bunting',bunting);
  solid(root,'wharf',g=>{
    for(const i of pair){
      post(g,plank,17.6,1.298,31.8+2.143*i,.196,3.21,.196);
      for(let j=0;j<3;j++)post(g,straw,17.6,1.34+j*.11,31.8+2.143*i,.223,.088,.225);
      post(g,honey,17.6,2.882,31.8+2.143*i,.226,.124,.23);
      lantern(g,17.6,2.29,31.8+2.143*i-.33);
    }
  });
  const lamps=solid(root,'streetlights',g=>{
    for(const x of [-4.22,3.95]){
      const z=26.5,y=land(x,z);
      post(g,timber,x,y+1.61,z,.093,3.39,.093);
      rod(g,timber,[x-.53,y+3.08,z],[x+.53,y+3.08,z],.058);
      lantern(g,x+.41,y+2.61,z);
    }
  });
  const festival=solid(root,'homecoming',g=>{
    rod(g,timber,[17.6,2.95,29.657],[17.6,2.95,33.943],.041);
    for(let k=-2;k<=2;k++)lantern(g,17.6,2.413,31.8+.698*k);
    for(const i of pair){
      const z=30.8;
      for(let j=0;j<5;j++){
        const x=i*(2.4+j*1.26);
        lantern(g,x,7.6+.08*(j-2)**2,z);
        if(j<4)rod(g,timber,[x,8.16+.08*(j-2)**2,z],[x+i*1.26,8.16+.08*(j-1)**2,z],.031);
        if(j===4||!j)post(g,plank,x,5.636,z,.08,5.675,.08);
      }
    }
  });
  const puffs=Array.from({length:5},(_,i)=>solid(root,'smoke',g=>ball(g,white,0,0,0,.159,.17,.157)));
  const outposts=sides.map(id=>{
    const a=arms[id],dir=id==='west'?-1:1;
    const structure=group(root,a.x,land(a.x,a.z),a.z);
    const base=solid(structure,'turret',turret);
    const head=solid(structure,'crossbow',crossbow,0,2.744);
    const crown=solid(structure,'upgrade',g=>{
      for(const i of pair){
        post(g,sea,i*.81,2.68,.34,.163,.661,.169);
        gem(g,0x67f0f6,i*.81,3.09,.34,.184,.333,.182);
      }
    });
    const badge=solid(structure,'crest',g=>gem(g,honey,0,1.29,.724,.393,.566,.15));
    const fence=solid(root,'wooden-wall',rampart,a.x+dir,land(a.x+dir,a.z-3.1),a.z-3.1);
    fence.rotation.y=-dir*.463;
    return {id,a,head,base,crown,badge,fence,dir};
  });
  const signal=new T.Mesh(new T.CylinderGeometry(.07,.19,22,8),new T.MeshBasicMaterial({
    color:0xffd982,transparent:true,opacity:.27,depthWrite:false,blending:T.AdditiveBlending}));
  signal.position.set(0,land(0,29)+13.4,29);root.add(signal);
  return (g,t,camera)=>{
    const p=g.s.port;
    root.visible=!!p;
    if(!p)return;
    const docked=p.supply==='docked';
    const glance=g.menu?.type==='brief'||g.menu?.type==='end';
    const c=camera.position,h=g.hero,dx=h.x-c.x,dz=h.z-c.z;
    const clear=(x,z,r)=>{
      if(glance||g.menu?.type==='home')return true;
      const k=((x-c.x)*dx+(z-c.z)*dz)/Math.max(.01,dx*dx+dz*dz);
      return k<0||k>1||Math.hypot(c.x+dx*k-x,c.z+dz*k-z)>r;
    };
    flags.visible=clear(-4.4,18.7,.75)&&clear(4.4,18.7,.75);
    lamps.visible=clear(-4.22,26.5,.68)&&clear(3.95,26.5,.68);
    for(const {b,model} of roofs)model.visible=clear(b.x,b.z,b.r*.88);
    for(const q of p.people)locals[q.id](q,g.s.time,g);
    const berth=berths[p.supply];
    const style=voyage(g.s.nights+(docked?0:1)).sail;
    for(const [id,model] of boats)model.visible=id===style;
    family.visible=style==='family';
    if(family.visible){
      parentPose({x:0,z:0,yaw:1.88},t,g);
      childPose({x:0,z:0,yaw:2.11},t+.427,g);
    }
    boat.position.set(berth.x,.047*sin(t*2.66),berth.z);
    boat.rotation.set(.019*sin(t*1.31),berth.angle,.043*sin(t*1.64));
    crates.visible=docked;festival.visible=g.s.nights>=3;
    signal.visible=!!g.s.night||docked;
    for(const [i,m] of puffs.entries()){
      const life=(i/5+t*.48)%1;
      m.position.set(12.85+.573*life,land(12.85,26.68)+1.62+1.47*life,26.68+.148*sin(4*life));
      m.scale.setScalar(.66*sin(life*PI));
    }
    for(const {id,a,head,base,crown,badge,fence,dir} of outposts){
      const level=g.s.bolts[id]||0;
      base.visible=head.visible=!!level;crown.visible=level>1;badge.visible=level===3;
      fence.visible=!!p.fences[id];
      const aim=g.s.night&&level?towerTarget(g.foes,id,towerRange):null;
      head.rotation.y=aim?-yawTo(a,aim):-dir*.369;
      head.rotation.x=aim?-.134:.041;
      head.position.y=2.79+(level>=2?.324:0);
    }
  };
}
