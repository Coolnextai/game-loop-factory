// The authored campaign. Its map, night order, route names and cast belong
// to this work. The old morning-market and fitting studies stay playable.
import { moves } from './twilight-moves.mjs';
import {sets} from './twilight-sets.mjs';
import { resources } from '../src/act/outpost.js';
import { shortTrips } from './twilight-outings.mjs';
import { host } from './twilight-host.mjs';
import { industry } from './twilight-industry.mjs';
import { frontier } from './twilight-frontier.mjs';
import { wilds } from './twilight-wilds.mjs';
import { camp } from './twilight-camp.mjs';
import { homes } from './twilight-homes.mjs';
const amber='#ffb843', bone='#fff0c6', seam='#392946', pine='#12695a', scale='#3b5661';
const sides=[-1,1];
const part=(shape,at,size,color,turn,role,off)=>({shape,at,size,color,
  ...(turn?{turn}:{}),...(role?{role}:{}),...(off?{off}:{})});
const ball=(x,y,z,d,c,role)=>part('ball',[x,y,z],[d],c,null,role);
const horn=(x,y,z,w,h,c,pitch=0,roll=0,role)=>part('cone',[x,y,z],[w,h],c,[pitch,0,roll],role);
const block=(x,y,z,w,h,d,c,pitch=0,roll=0,role)=>part('box',[x,y,z],[w,h,d],c,[pitch,0,roll],role);
const drum=(x,y,z,w,h,c)=>part('cyl',[x,y,z],[w,h],c);

function companions(b) {
  // Whitebox anatomy, movement and the primary dye swatch also travel with
  // exported drafts. Dressing the watch does not supply simulation data.
  const set=(id,familiar,...parts)=>Object.assign(b[id],{familiar,parts});
  const leaf='#239773',stag='#50378a',rock='#c66b37',fox='#75bdec';
  const leg=(x,y,z,w,h,c)=>part('cyl',[x,y,z],[w,h],c,[0,0,0],'leg',[0,-h/2,0]);
  const wing=(s,x,y,z,w,h,d,c,a)=>part('box',[s*x,y,z],[w,h,d],c,[0,0,s*a],'wing',[s*w/2,0,0]);
  set('kind1','sprout',ball(0,.53,0,.738,leaf),ball(0,.429,.159,.493,bone),
    horn(0,.54,.423,.135,.209,amber,178),ball(0,.879,.129,.201,'#ed4755'));
  set('kind2','hart',ball(0,.539,-.213,.472,stag),ball(0,.549,.11,.43,stag),
    block(0,.802,.244,.21,.601,.222,stag,23),ball(0,1.08,.381,.362,'#f1e8ff'),
    ball(0,.968,.57,.183,'#f1e8ff'),ball(0,.965,.635,.084,seam),ball(0,1.214,.517,.075,amber));
  set('kind3','cairn',drum(0,.587,0,.921,.568,rock),drum(0,.941,0,.721,.163,seam),
    horn(0,1.083,0,.42,.349,amber),block(0,.65,.41,.558,.18,.142,seam),ball(0,.42,.405,.14,amber));
  set('kind4','vixen',ball(0,.53,-.12,.684,fox),ball(0,.649,.239,.606,'#f2f9ff'),
    ball(0,.54,.469,.267,bone),ball(0,.568,.608,.088,seam),drum(0,.396,.203,.436,.058,pine),ball(0,.394,.436,.106,amber));
  for(const s of sides){
    b.kind1.parts.push(ball(s*.167,.61,.261,.367,bone),ball(s*.167,.619,.373,.185,seam),ball(s*.149,.65,.449,.061,bone),
      horn(s*.194,.881,-.067,.22,.488,'#89d360',-27,-s*39),ball(s*.107,.193,.032,.122,amber),
      wing(s,.301,.57,0,.613,.138,.285,'#92ce58',27),wing(s,.32,.515,-.129,.54,.11,.182,leaf,9));
    b.kind2.parts.push(ball(s*.124,1.093,.498,.094,seam),horn(s*.221,1.175,.342,.133,.376,stag,0,-s*57),
      block(s*.188,1.315,.273,.069,.423,.069,amber,-16,-s*23),
      block(s*.307,1.4,.266,.049,.259,.059,amber,0,-s*56),ball(s*.399,1.476,.268,.077,'#8efff0'),
      wing(s,.165,.676,-.217,.173,.12,1.071,'#b995fd',22),
      leg(s*.126,.477,.206,.096,.44,seam),leg(s*.126,.477,-.291,.096,.44,seam));
    b.kind3.parts.push(block(s*.134,.655,.484,.083,.128,.058,amber,0,-s*14),
      block(s*.506,.519,.063,.392,.504,.399,seam),block(s*.501,.355,.166,.461,.249,.46,rock),
      horn(s*.541,.874,.026,.351,.447,amber,0,-s*28),leg(s*.194,.319,.061,.289,.287,seam));
    b.kind4.parts.push(ball(s*.155,.685,.484,.109,seam),ball(s*.141,.704,.528,.048,bone),
      horn(s*.215,.921,.213,.312,.487,fox,0,-s*19),horn(.195*s,.968,.254,.127,.3,'#ef96ac',0,-s*18),
      horn(s*.16,.616,-.582,.313,.746,fox,-132,s*17),horn(s*.214,.851,-.794,.267,.32,bone,-47,-s*20),
      leg(s*.175,.366,-.24,.158,.34,fox),leg(s*.175,.366,.23,.158,.34,fox));
  }
}

function invaders(b) {
  // A furnace on wheels, a ray with beating fins, and a beetle with digging
  // claws. Plates leave the existing animated parts and feet clear.
  const fire='#ff5c28', dark='#27223e', glow='#7effeb';
  const wheel=[ball(0,.427,0,.861,'#953937'),drum(0,.43,0,.899,.162,amber)];
  const ray=[ball(0,.524,-.04,.73,'#41418b'),horn(0,.533,-.59,.39,.85,dark,-90),
    horn(0,.45,.46,.236,.337,amber,103)];
  const crab=[ball(0,.467,0,.885,scale),drum(0,.571,-.012,.98,.111,amber),ball(0,.68,-.071,.656,'#135760')];
  for(const s of sides){
    wheel.push(horn(s*.321,.854,.052,.236,.593,amber,0,-s*31,'keep'),
      block(s*.162,.603,.392,.368,.181,.152,dark,0,s*23,'keep'),
      ball(s*.162,.586,.473,.116,'#ffda4e','keep'),
      horn(s*.164,.303,.442,.148,.312,bone,170,0,'keep'));
    for(let i=0;i<3;i++) wheel.push(horn(s*.16,.774-i*.115,-.249-i*.146,.241,.57,fire,-38-i*17,-s*13,'keep'));
    ray.push(ball(s*.147,.574,.269,.118,glow),
      horn(s*.25,.763,.055,.219,.673,glow,-35,-s*23),
      block(s*.18,.689,.267,.36,.071,.108,dark,0,s*23));
    for(let i=0;i<4;i++) ray.push(part('box',[s*.22,.54,.093-i*.157],
      [1.037-i*.129,.091,.202],[glow,'#4554a6','#8273ec',dark][i],[0,s*11,s*(28-i*11)],'wing',[s*(.505-i*.061),0,0]));
    crab.push(ball(s*.481,.412,.394,.406,'#b74634'),horn(s*.55,.423,.7,.229,.597,bone,79,s*13),
      horn(s*.39,.385,.647,.142,.298,amber,116),ball(s*.164,.561,.397,.148,dark),
      ball(s*.164,.561,.447,.098,fire),horn(s*.312,.805,-.056,.231,.496,amber,-27,-s*23));
    for(let i=0;i<3;i++) crab.push(part('cyl',[s*.355,.434,.26-i*.246],[.179,.559],dark,[0,0,s*42],'leg',[0,-.212,0]));
  }
  wheel.push(ball(0,.412,.489,.154,fire,'keep'));
  b.kind5.parts=wheel; b.kind6.parts=ray; b.carapace.parts=crab;
  const king=structuredClone(crab);
  for(const s of sides) for(let i=0;i<3;i++) king.push(horn(s*(.116+i*.135),.988-i*.055,-.14,.168,.534,fire,-17,-s*(13+i*7)));
  king.push(ball(0,.985,.123,.235,amber),horn(0,.831,-.51,.281,.981,dark,-36),
    horn(0,1.29,-.536,.242,.59,fire,38),ball(0,.689,.388,.192,amber));
  b.crown={...b.carapace,name:'铁棘王',parts:king};
}

// A single aim pivot for the recruit's feet, hood, quiver, hands and bow.
// Keeping the old stationary torso left arrows firing through his back.
function forestGuard(){
  const leather='#994431', boots='#442f3b', gold='#ffbe52', cape='#166466', face='#ffcb9a';
  const p=[horn(0,.87,-.074,.858,1.066,cape),drum(0,1.056,0,.522,.505,pine),
    drum(0,.911,0,.565,.099,leather),block(0,.903,.293,.143,.118,.06,gold),
    ball(0,1.49,-.035,.596,cape),ball(0,1.473,.116,.491,face),
    horn(0,1.841,-.122,.714,.547,cape,-27),drum(0,1.671,.006,.648,.07,gold),
    block(.14,1.99,-.15,.081,.48,.105,'#e46043',-21,-28),ball(0,1.675,.324,.107,bone),
    drum(0,1.259,0,.574,.121,leather),ball(0,1.25,.302,.134,gold),
    part('cyl',[.28,1.107,-.33],[.238,.796],leather,[0,0,-19])];
  for(const s of sides) {
    p.push(block(s*.162,.504,s*.06,.208,.496,.227,boots),block(s*.162,.352,.066+s*.06,.223,.173,.337,leather),
      block(s*.162,.584,s*.06,.234,.062,.25,gold),ball(s*.096,1.502,.336,.059,seam),
      block(s*.096,1.573,.326,.111,.028,.043,boots,0,s*9),ball(s*.252,1.241,.034,.286,scale),
      block(s*.271,1.212,.266,.162,.179,s>0?.392:.657,leather,s>0?10:-8),
      ball(s*.257,1.242,s>0?.418:.59,.184,face));
    p.push(block(-.256,1.23+s*.294,.619,.061,.61,.078,leather,-s*19),
      block(-.256,1.23+s*.675,.411,.069,.356,.067,gold,-s*55),
      block(-.256,1.23+s*.379,.247,.016,.79,.015,bone,s*5));
  }
  p.push(block(-.25,1.23,.683,.043,.038,.973,bone),horn(-.25,1.23,1.163,.123,.201,scale,90));
  for(let i=0;i<3;i++)p.push(block(.273+i*.078,1.58+i*.037,-.33,.035,.618,.033,boots,0,-17),
    block(.357+i*.078,1.832+i*.037,-.33,.058,.172,.098,i%2?bone:amber,0,-17));
  return [drum(0,.092,0,1.55,.184,seam),drum(0,.211,0,1.39,.09,gold),...p.map(part=>({...part,role:'aim'}))];
}


function fortifications(s) {
  const guard=s.line.builds.find(p=>p.id==='longbow');
  guard.parts=forestGuard();
  s.line.guard.parts=[drum(0,.115,0,3.57,.23,scale),drum(0,.285,0,3.15,.13,bone),
    drum(0,.562,0,2.527,.458,pine),drum(0,.796,0,2.81,.12,amber),drum(0,.914,0,2.66,.133,seam),
    drum(0,1,0,2.28,.145,'#f8561c'),horn(0,1.96,0,1.379,2.35,'#ffbc3f',-7,13,'flame')];
  for(let i=0;i<8;i++){
    const x=Math.cos(i*Math.PI/4),z=Math.sin(i*Math.PI/4);
    s.line.guard.parts.push(drum(x*1.277,.626,z*1.277,.337,.69,scale),
      horn(x*1.277,1.133,z*1.277,.457,.424,amber),
      horn(x*.605,1.433+(i%3)*.12,z*.605,.772,1.3+(i%3)*.414,
        ['#ff5734','#fff5ac','#ff841f'][i%3],-z*15,16*x,'flame'));
  }
  const [bow,wall,heavy,ice,oil]=s.line.builds;
  // Socket relative to the rotating weapon [side, height, forward].
  Object.assign(bow.shoots,   { muzzle:[0,1.58,1], speed:18, grav:22 });
  Object.assign(heavy.shoots, { muzzle:[0,1.97,1.05], speed:23, grav:24 });
  Object.assign(guard.shoots, { muzzle:[-.25,1.23,1.17], speed:20, grav:21 });
  const timber='#964934';
  bow.parts=[drum(0,.092,0,1.536,.18,seam),drum(0,.207,0,1.379,.074,amber),
    drum(0,.75,0,.87,1.121,timber),drum(0,1.27,0,1.256,.19,pine),
    block(0,1.476,0,.232,.214,1.527,seam,0,0,'aim'),
    block(0,1.58,.21,.093,.085,1.58,amber,0,0,'aim')];
  for(const s of sides) {
    bow.parts.push(block(s*.454,1.454,.257,.925,.137,.119,timber,0,0,'aim'),
      block(s*.264,1.074,.428,.112,.298,.087,amber),
      ball(s*.886,1.441,.273,.156,amber,'aim'));
    heavy.parts.push(block(s*.278,1.784,-.094,.127,.19,1.706,'#af4734',0,0,'aim'),
      drum(s*.583,.728,0,.214,1.186,amber));
  }
  for(let i=0;i<8;i++) bow.parts.push(drum(.447*Math.cos(i*.785),.723,.447*Math.sin(i*.785),.103,.96,i%2?pine:timber));
  wall.parts=[];
  for(let x=-2;x<=2;x++) wall.parts.push(block(x*.42,.549,0,.369,1.098,.566,timber),
    horn(x*.42,1.253,0,.463,.382,seam),ball(x*.42,.638,.336,.106,amber));
  for(const y of [.347,.86])wall.parts.push(block(0,y,0,2.187,.154,.626,seam));
  for (const trap of [ice,oil]) {
    const cold=trap===ice;
    trap.parts=[drum(0,.066,0,1.873,.134,seam),drum(0,.146,0,1.684,.046,amber),
      drum(0,.188,0,1.519,.059,cold?'#326ba1':'#bf3c2a')];
    for(let i=0;i<6;i++) {
      const x=.658*Math.cos(i*Math.PI/3), z=.658*Math.sin(i*Math.PI/3);
      trap.parts.push(horn(x,.352,z,.227,.477,cold?'#9cffff':'#ffa92e',0,0,cold?undefined:'flame'));
    }
    trap.parts.push(ball(0,.289,0,.412,cold?'#8affee':'#ffcf36'));
  }
  // Upgrades change the silhouette, even seen from above. Parts that share
  // an axle are merged into one rotating mesh by watchTower at runtime.
  const [wheel,lance]=bow.upgrades[0].pick;
  wheel.shoots.muzzle=[0,1.759,1.044];
  lance.shoots.muzzle=[0,1.736,1.6];
  heavy.upgrades[0].shoots.muzzle=[0,2.16,1.63];
  const steel='#9cd6df', red='#cc4430', teal='#179aaa';
  const swivel=p=>({...p,role:'aim'});
  const cable=(x,y,z,span,slant)=>part('box',[x,y,z],[span,.029,.029],bone,[0,slant,0],'aim');
  for(const s of sides) bow.parts.push(cable(.44*s,1.46,-.185,1.27,-46*s));
  wheel.parts=[...bow.parts,drum(0,.994,0,1.132,.23,red),drum(0,1.13,0,1.174,.058,amber),
    swivel(drum(0,1.66,-.391,.812,.28,red)),swivel(drum(0,1.836,-.391,.871,.09,amber)),
    swivel(drum(0,1.91,-.391,.254,.108,seam))];
  for(let i=-2;i<=2;i++) wheel.parts.push(
    block(i*.142,1.759,.322,.058,.072,1.083,bone,0,0,'aim'),
    horn(i*.142,1.759,.922,.13,.244,red,90,0,'aim'));
  lance.parts=[...bow.parts.filter(p=>!p.role),drum(0,.951,0,1.156,.376,teal),
    block(0,1.523,0,.442,.307,1.684,scale,0,0,'aim'),
    block(0,1.736,.143,.157,.147,1.913,bone,0,0,'aim'),
    horn(0,1.736,1.251,.424,.699,steel,90,0,'aim')];
  heavy.upgrades[0].parts=[...heavy.parts,drum(0,1.355,0,1.493,.152,seam),
    block(0,2.16,.118,.141,.129,2.168,amber,0,0,'aim'),
    horn(0,2.16,1.34,.36,.579,steel,90,0,'aim')];
  for(const s of sides) {
    lance.parts.push(block(s*.548,1.553,.284,1.121,.263,.225,teal,0,s*11,'aim'),
      horn(s*.982,1.653,.436,.297,.739,steel,90,0,'aim'),cable(s*.512,1.608,-.209,1.358,-45*s));
    heavy.upgrades[0].parts.push(block(s*.385,1.926,0,.2,.241,2.093,red,0,0,'aim'),
      block(s*.573,2.092,.394,1.22,.136,.21,steel,0,0,'aim'),
      cable(s*.599,2.1,-.216,1.717,-46*s));
  }
  wall.upgrades[0].parts=[...wall.parts];
  for(let i=-2;i<=2;i++) wall.upgrades[0].parts.push(
    block(i*.42,.727,0,.192,.976,.701,scale),
    horn(i*.42,1.404,0,.394,.737,steel),ball(i*.42,.831,.359,.117,amber));
  ice.upgrades[0].parts=[...ice.parts,horn(0,.591,0,.55,1.04,'#65edff')];
  oil.upgrades[0].parts=[...oil.parts,drum(0,.344,0,.719,.272,seam),
    drum(0,.509,0,.826,.108,amber),horn(0,.938,0,.758,1.262,'#ff7826',-9,11,'flame')];
  for(let i=0;i<6;i++) {
    const a=i*Math.PI/3, x=Math.cos(a), z=Math.sin(a);
    ice.upgrades[0].parts.push(horn(x*.504,.425,z*.504,.287,.832,i%2?steel:'#c7fdff',z*38,-x*38));
    oil.upgrades[0].parts.push(horn(x*.486,.572,z*.486,.191,.702,red,z*24,-x*24));
  }
  guard.upgrades[0].parts=[...guard.parts.map(p=>p.color==='#166466'?{...p,color:'#74316c'}:p),
    ...sides.flatMap(s=>[ball(s*.286,1.321,0,.365,amber,'aim'),
      horn(s*.234,1.889,-.073,.188,.641,bone,-31,-s*21,'aim')]),
    horn(0,2.121,-.269,.299,.699,red,-49,0,'aim')];
}


export function watchWithTown(s) {
  Object.assign(s,{name:'twilight',title:'暮光营地 · 三夜守灯',
    about:'守住三夜，等山口的商队归来。白天随时外出，整备好再点开战。'});
  const emblems={berry:'berries',amber:'crystal',ranger:'writ',tonic:'honey'};
  for(const item of s.items) if(Object.hasOwn(emblems,item.id)) item.emblem=emblems[item.id];
  for(const p of s.pieces){
    if(p.kind==='house' && p.id.startsWith('grove-shop-'))p.doorWidth=2.7;
    if(p.kind==='box' && p.id.includes('-led')){
      const centre=s.pieces.find(room=>room.id===p.id.split('-led')[0])?.at;
      if(centre)p.at[0]=centre[0]+Math.sign(p.at[0]-centre[0])*1.64;
    }
  }
  const field=s.pieces.find(p=>p.kind==='terrain');
  // Keep the valley and the mine approaches walkable. The former shoulder dropped directly into a boulder.
  for(const f of field.features.filter(f=>f.type==='road')) {
    if(f.w===3.6) { f.w=6.8; f.edge=4.2; }
    if(f.w===5.5) f.edge=3.2;
  }
  // Doorways face their approaches. Put the porch and threshold on the
  // same shelf and leave an unobstructed way back out with a follower.
  for (const [i,x,z,yaw,from] of [[0,-18,-1.8,270,[-5,-1.8]],[1,18,8,90,[8.5,4.4]]]){
    const id='area-0-'+i;
    const room=s.pieces.find(p=>p.id===id);
    const cache=s.pieces.find(p=>p.id===id+'-provisions');
    Object.assign(room,{at:[x,0,z],yaw});
    Object.assign(cache,{at:[x,.16,z],yaw:yaw+180});
    field.features.push({type:'flat',at:[x,z],h:2,size:[10,7.5],edge:3});
    field.features.push({type:'road',from,to:[x,z],w:3.25,edge:1.25});
  }
  // The two cabins beyond North Pass are separate stops, approached
  // from the road. The old elevated doorstep and its tree hid both doors.
  for(const [i,z,name] of [[0,38,'北关哨所'],[1,48,'山口药庐']]){
    const id='area-9-'+i;
    Object.assign(s.pieces.find(p=>p.id===id),{name,at:[-13,0,z],yaw:270});
    Object.assign(s.pieces.find(p=>p.id===id+'-provisions'),{
      at:[-13,.16,z],yaw:90,name:i?'药师的藤箱':'哨兵的军需箱',
      drops:i?[{item:'tonic',n:3},{item:'berry',n:2}]:[{item:'ranger'},{item:'amber',n:2}]
    });
    field.features.push({type:'flat',at:[-13,z],h:2,size:[9,7.8],edge:2});
    field.features.push({type:'road',from:[-3,z],to:[-13,z],w:3,edge:1.5});
  }
  field.features.push({type:'flat',at:[-10,43],h:2,size:[13,18],edge:4.5});
  field.features.push({type:'road',from:[-4,30],to:[-7,38],w:4,edge:2});
  field.features.push({type:'road',from:[-7,38],to:[-7,48],w:3,edge:1.3});
  s.pieces.find(p=>p.id==='area-9-7').at=[-15.5,0,43];
  s.pieces.find(p=>p.id==='area-9-3').at=[-5.1,0,54];
  s.pieces.find(p=>p.id==='area-0-5').at=[-13,0,-6.1];
  // The direct line from the coach to the forest crosses this low crown.
  s.pieces.find(p=>p.id==='area-0-7').at=[-5.4,0,16.8];
  s.pieces.find(p=>p.id==='area-0-8').at=[-20,0,-6.2];
  s.pieces.find(p=>p.id==='area-7-1').at=[8.1,0,-20];
  // The workshop study put supplies on its training path. Here a short
  // trip earns a complete upgrade. Deeper gathering belongs to the grove
  // or the rock face, outside both the route and the hidden reward.
  s.pieces=s.pieces.filter(p=>!(p.kind==='pickup' && !p.gather && (p.form==='ore'||p.form==='berry')));
  s.pieces.push(...resources([
    {key:'copse',item:'berry',form:'berry',gather:'采摘',n:2,at:[[-18.3,-30.5],[-20.9,30.6]]},
    {key:'seam',item:'amber',form:'ore',gather:'开采',n:3,at:[[-6.7,-32.05],[-63.3,4.5]]},
  ]));
  for (const [i,name] of ['前线物资','猎人行囊'].entries())
    s.pieces.find(p=>p.id==='area-0-'+i+'-provisions').name=name;
  // A harder catch requires a tighter window and more consecutive strikes.
  s.pets.capture={tiers:[
    {name:'普通',hits:1,width:.40,period:2.65},
    {name:'稀有',hits:2,width:.34,period:2.45},
    {name:'珍奇',hits:3,width:.29,period:2.25}
  ]};
  s.pets.care={restRate:.035,feed:.4,revive:.35};
  for(const [key,tier] of Object.entries({kind1:0,kind2:1,kind3:1,kind4:2}))
    s.pets.kinds[key].tier=tier;
  s.pets.fieldNotes={
    kind1:'在红果树间游走，受惊就跑。绕开补给箱，在草坡边等它折返。',
    kind2:'常在林灯旁伏击。留意头顶的警觉提示，锁定后再贴近。',
    kind3:'出没在紫晶柱之间。看到蓄力先离开脚下的爆裂范围。',
    kind4:'会沿雪坡追击。过桥后先找一块空地，别让矿石挡住退路。'
  };
  // Right and forward offsets within speaking range. Explicit stay, post
  // and chase orders take priority.
  s.pets.assist={range:48,secs:11};
  s.pets.formation=[[1.53,-.18],[-1.53,-.18],[1.09,-1.26],[-1.09,-1.26],[1.28,.99],[-1.28,.99]];
  companions(s.bodies);
  invaders(s.bodies);
  for (const b of Object.values(s.bodies)) if (b.move === 'fly') b.aloft = true; // struck where it is seen (bodies.js)
  // These are separate hunting grounds. Explicit watch:true is a global
  // stealth alarm and used to pull the orchard guard across the whole map.
  // Use the existing daylight sentries: nearby noise, no distant alarm.
  s.sense={...s.sense,watchDay:true};
  for(const p of s.pieces) if(p.kind==='foe'){
    if(p.id?.startsWith('keeper-'))delete p.watch;
    else if(p.watch==null)p.watch=false;
  }
  s.foeKinds.monarch.body='crown';
  Object.assign(s.foeKinds.monarch.rage,{
    preview:'北关铁棘王 · 火油、伙伴或挥剑破盾',wardHint:'挥剑、伙伴或火油破盾',
    arrowWard:'棘盾', fears:'fire', text:'铁棘王张开棘盾 · 挥剑、伙伴或火油破盾'
  });
  s.line.builds.find(b=>b.id==='oil').about='灼烧密集步兵 · 可破棘盾 · 半径 4 米';
  // Physical rules live in the whitebox. The kit above dresses the same bases.
  Object.assign(s.line.guard,{foot:1.29, solid:1.04});
  for (const [id,solid,foot] of [['turret',1.34,.58],['ballista',1.56,.68],['longbow',1.1,.4]])
    Object.assign(s.line.builds.find(b=>b.id===id),{solid,foot,way:'around'});
  Object.assign(s.line.builds.find(b=>b.id==='barricade'),{solid:1.3,cover:1.3,span:[2.2,.7]});
  s.modes={...s.modes,assist:true,battle:true};
  s.line.squad={range:11.7,interval:2.2,damage:4};
  Object.assign(s.foeKinds.kind5,{hp:15,gnaw:3});
  Object.assign(s.foeKinds.kind6,{hp:18,gnaw:4});
  Object.assign(s.foeKinds.shell,{hp:25,gnaw:5});
  s.foeKinds.monarch.hp=88;
  const supplier=s.pieces.find(p=>p.id==='grove-shop-0-npc');
  const scrolls={"water":"water-scroll","ice":"ice-scroll","fire":"fire-scroll","thunder":"thunder-scroll"};
  const prices=[2,4,4,6], names=['泼水','凝冰','引火','落雷'];
  Object.values(scrolls).forEach((id,i)=>{
    s.items.push({id,name:names[i]+'卷轴',kind:'material',stack:99,value:prices[i],text:'在元素面板选用，施放消耗一张。'});
    supplier.shop.stock.push({item:id,n:99});
  });
  supplier.shop.stock.push({item:'wood-shield',n:1});
  s.field={scrolls, vendor:supplier.id,
    range:17, cooldown:3, arms:{per:6,edge:2}, cargo:[
      {id:'well',name:'水箱',at:[8.4,5.9],fill:'water'},
      {id:'lamp',name:'油箱',at:[-5.4,6],fill:'oil'},
      {id:'cut',name:'方石',at:[4.3,12],stone:true},
      {id:'quarry',name:'方石',at:[11,-3.2],stone:true},
      {id:'hunter',name:'水箱',at:[14,6],fill:'water'},
      {id:'store',name:'油箱',at:[-15,-2],fill:'oil'}
    ]
  };
  for(const b of s.line.builds) {
    if(b.slows)b.prime='ice';
    if(b.fire)b.prime='fire';
  }
  for(const k of Object.values(s.pets.kinds)) {
    const key={冰:'ice',雷:'thunder',火:'fire'}[k.element];
    if(key)for(const skill of k.skills)skill.contact=key;
  }
  fortifications(s);
  // Keep the plaza open. Pair the inner posts along the four verges.
  const verges=[[3.5,7.5],[-3.5,7.5],[2.5,-7.5],[-7.5,7.5],[-2.5,-7.5],[7.5,-3.5],[-7.5,-3.5]];
  for (const [i,[x,z]] of verges.entries()) s.pieces.find(p=>p.id==='post'+(i+1)).at=[x,0,z];
  s.line.lose='营火熄灭了 · 回到清晨，重新布防';
  // Free watches inherit the closing night's force, then the usual
  // cycle growth. Finishing the story should not remove the last push.
  for(const w of s.waves.table)w.budget+=2;
  const [north,west,bridge,wood]=s.pieces.filter(p=>p.kind==='spawner').map(p=>p.id);
  const rush=(from,kinds,budget,boss)=>({from,kinds,budget,...(boss?{boss}:{})});
  const fire=['kind5'], wing=['kind6'], shell=['shell'];
  Object.assign(s.waves.watch,{regroup:true,focus:s.line.guard.at, chart:[0,0,158],reunion:'caravan-gift', street:[106,2,39]});
  s.waves.watch.chapters=[
    {name:'初燃',brief:'北关与西峡 · 驻守北坡炮台，绕盾射旗手',end:'信火照亮山道，商队已经过了北关。明晚，敌人将从断桥和林中逼近。',
      table:[rush([north],fire,5),rush([west],fire,6),rush([west,north],fire,8)]},
    {name:'断桥来信',brief:'断桥与林哨 · 据炮台压弩车，冰面截骑兵',end:'斥候带回消息，铁棘王率领最后一支军阵逼近。它的棘盾会弹开重弩。北关铺火油，或带伙伴上前破盾。',
      table:[rush([bridge],shell,7),rush([wood],wing,7),rush([bridge,wood],['shell','kind6'],9)]},
    {name:'长夜尽头',closing:'三夜守灯 · 山道重开',returnTo:'尾声 · 重回暮光营地',brief:'四路夜袭 · 北关布火油破棘盾',end:'铁棘王倒下了。杉木镇的商队循着三盏灯回来，山道再次通行。东边的青篷车带回了谢礼。天亮后可以去开箱，随时再守夜。',
      table:structuredClone(s.waves.table)}
  ];
  s.waves.watch.places=[
    ['暮光营地',0,0,'防御与整备'],['杉木镇驿站',6.68,4.28,'乘车进镇 · 返程已含'],
    ['河谷草坡',-28,-28,'树下采星莓 · 草灵','cache-1'],['林地',-30,30,'树下采星莓 · 影鹿','cache-2'],
    ['晶矿',0,-39,'矿壁采琥珀晶 · 岩兽','cache-3'],['雪岭',-56,0,'过桥找矿脉 · 雪狐','cache-4',[[-28,-28],[-34,-22],[-50,-6]]],
    ['远峰遗迹',0,-69,'岩甲兽 · 弯刀','cache-5',[[0,-23],[0,-39]]],['白果林',-48,61,'岩甲兽 · 软甲','cache-6',[[-30,30]]],
    ['前线补给所',-18,-1.8,'晶石与药剂','area-0-0-provisions', [[2,-2.8],[-10,-1.8],[-14,-1.8]]],
    ['猎人小屋',18,8,'星莓与药剂','area-0-1-provisions',[[11,6],[14,8]]],
    ['北关哨所',-13,38,'林卫雇佣令与晶石','area-9-0-provisions',[[0,17],[-4,32],[-7,38],[-10,38]]],
    ['山口药庐',-13,48,'松蜜药剂与星莓','area-9-1-provisions',[[0,17],[-4,32],[-7,38],[-7,48],[-10,48]]]
  ];
  // From either end of the street lead the visitor through the opening
  // before inviting them to interact with the counter inside.
  s.waves.watch.town=[['猎人行会',95,'招募与补给'],['灵兽屋',106,'领养伙伴'],['赤铜工坊',117,'挑选与试穿装备']]
    .map(([name,x,about])=>[name,x,1.5,about,null,[[x,-1.34]]]);
  const coach=s.pieces.find(p=>p.ride);
  coach.ride.returnFocus=s.line.guard.at;
  coach.name='杉木驿站';
  coach.ride.post={care:5,rebate:4,trade:{item:'amber',n:1,for:'berry',amount:2}};
  coach.say=['驿站整备 · 往返车票含回程'];
  s.waves.watch.places[1][3]='全队疗伤 · 换星莓 · 乘车进镇';
  for (const p of s.pieces) if (p.adopt) p.displayCompanions=true;
  s.pieces.push({kind:'box',id:'supply-cart',at:[-9.6,0,1.65],size:[1.96,2.42,3.1],ground:true,color:'#a24336'});
  // Camp off the actual foraging paths. Closed tents have the same
  // footprint in the playable blockout, navigation and placement checks.
  const tents=[[-16,5.54,104],[-8.65,-15.8,9]].map(([x,z,yaw],i)=>{
    const id='watch-tent-'+i;
    s.pieces.push({kind:'box',id,at:[x,0,z],size:[3.77,2.46,2.91],yaw,ground:true,color:i?pine:'#b64835'});
    return id;
  });
  // The wagon and thank-you chest arrive in the playable epilogue.
  // Use the same kept cycle as the three lamps, including on reload.
  const show={stat:'cycle',n:s.waves.watch.chapters.length};
  s.pieces.push({id:'return-coach',kind:'box',at:[-10.3,0,5.3],size:[1.96,2.42,3.1],yaw:30,ground:true,color:pine,show},
    {id:'caravan-gift',kind:'chest',name:'商队谢礼',restock:'never',at:[-8.43,0,4.35],ground:true,yaw:66,
      drops:[{item:'seal'},{item:'tonic',n:2}],collectOnOpen:true,show});
  s.presentation.trails={
    seal:[0,-67],
    snowTrees:s.pieces.filter(p=>p.id?.startsWith('area-4-') && p.kind==='tree').map(p=>p.id),
    bridge:s.pieces.filter(p=>p.id?.startsWith('plank-')).map(p=>p.id),
    groves:['area-1-','area-2-','area-4-','area-5-','area-6-'].map(prefix=>
      s.pieces.filter(p=>p.id?.startsWith(prefix)).map(p=>p.id)),
    cabins:s.pieces.filter(p=>p.kind==='house'&&p.id.startsWith('area-')).map(p=>p.id),
    passages:s.pieces.filter(p=>p.kind==='spawner').map(p=>p.id),
    crystals:s.pieces.filter(p=>p.id?.startsWith('area-3-')).map(p=>p.id),
    signals:[[3.5,13.5,0],[-3.5,13.5,0],[16,5.1,1.57],[13.4,-3.5,1.57],[3.8,-10,3.14],[-3.8,-10,3.14]],
    tents,freight:'supply-cart', reunion:'return-coach',
  };
  frontier(s);
  s.items.push({id:'field-bow',name:'猎弓',kind:'gear',slot:'weapon',value:0,
    fight:{weapon:'bow'},text:'双手。先瞄准，按住攻击拉弓，松手射出。拉满更快更疼，箭会往下掉，远处抬高一点。同行伙伴追击目标。'});
  s.items.push({id:'long-spear',name:'营地长枪',kind:'gear',slot:'weapon',value:24,fight:{weapon:'spear',dmgMul:'x1.2'},
    text:'双手，拿着它不能举盾。够得远，直着捅。按住攻击再松手是收招，远处的敌人会把枪掷过去，记得捡回来。'});
  // The other hand (combat.js SHIELDS): of use with a weapon of one hand only.
  s.items.push({id:'wood-shield',name:'木盾',kind:'gear',slot:'off',value:10,fight:{shield:'wood'},
    text:'配单手武器。举起来能挡正面的刀和箭。换上双手武器时自己背到背上。'},
    {id:'iron-shield',name:'铁边盾',kind:'gear',slot:'off',value:26,fight:{shield:'iron',hpMax:'+3'},look:{tint:['#4b6472','#d8b24a']},
    text:'护住的面更宽，挡一下只费三分之一体力，举着走得慢些。'});
  s.items.push({id:'staff',name:'星木法杖',kind:'gear',slot:'weapon',value:28,
    fight:{weapon:'staff'},text:'双手。不用瞄准，按攻击就放，自己找正前方的敌人。20 米内，每发耗体力，不用卷轴。落点会波及旁边的敌人。按“元素”换。'});
  (s.start.bag ||= []).push({item:'field-bow',n:1,restore:true});
  shortTrips(s);
  host(s);
  industry(s);
  // Durable camp improvements and personal experience have separate owners.
  delete s.grow.boons;
  s.progression=s.progression.filter(p=>p!=='boons');
  Object.assign(s.grow.hero,{persistent:true,xp:[12,32,62,102,152,212],share:.5,
    per:{fight:{hpMax:'+3',dmgMul:'x1.06'}},learn:[
      {at:3,name:'长途奔袭',about:'体力上限 +15',fight:{staminaMax:'+15'}},
      {at:5,name:'久战',about:'生命上限 +10',fight:{hpMax:'+10'}}
    ]});
  // The blade is fought with two buttons (src/act/chains.js TURN), and all of it is known from the start: a level makes the
  // hero harder to bring down, playing well comes from the hand. The bag still shows the map.
  s.turns=true;s.chains=true;s.joins=true;
  s.grow.chains={start:0,each:1,ids:[]};
  s.line.guard.upkeep={item:'amber',tiers:[
    {name:'石砌火台',gold:14,n:2,hp:12,repair:12},
    {name:'守望烽台',gold:24,n:4,hp:16,repair:20,fort:10}
  ]};
  // The court is already walkable. Keep these ornaments inside the
  // existing fire base and bake each tier as a single static mesh.
  const [stone,watch]=s.line.guard.upkeep.tiers;
  stone.parts=[drum(0,.244,0,3.03,.3,'#425364'),drum(0,.398,0,3.05,.084,amber)];
  watch.parts=[];
  for(let i=0;i<8;i++){
    const yaw=i*45, angle=yaw*Math.PI/180,x=Math.sin(angle),z=Math.cos(angle);
    stone.parts.push(part('box',[1.455*x,.582,1.455*z],[.982,.341,.226],i%2?'#627480':'#47606a',[0,yaw,0]),
      ball(1.59*x,.578,1.59*z,.139,amber));
    if(i%2)continue;
    const u=1.46*x,v=1.46*z;
    watch.parts.push(drum(u,1.18,v,.18,1.04,seam),drum(u,1.624,v,.367,.146,amber),
      drum(u,1.875,v,.29,.406,'#9df9dd'),drum(u,2.087,v,.39,.1,amber),
      horn(u,2.254,v,.48,.265,pine,0,0),ball(u,2.4,v,.136,amber));
  }
  s.harder.watchOnly=true;
  s.harder.cap=5;
  s.harder.drills=[
    {at:1,name:'重甲前锋',hint:'盾卫更难打断，绕后攻击',types:['pavise'],poise:3},
    {at:2,name:'破城纵队',hint:'弩车抗打断，斧手拆墙更快',types:['engine'],poise:3},
    {at:2,types:['sapper'],gnaw:2},
    {at:3,name:'老兵援军',hint:'骑兵冲锋更稳，旗手更耐打',types:['lancer','standard'],poise:2,hp:4}
  ];
  for (const p of s.pieces) if (p.kind==='chest') {
    delete p.collectOnOpen;
    p.inventory=true;
  }
  return s;
}

// The old campaign remains a reference fixture for the trading and outpost
// modules. The playable work below has no shopkeeper, authored socket or cache.
export function twilight(source) {
  const s=watchWithTown(source), w=s.waves.watch, a=s.presentation.trails;
  s.title='暮光营地 · 日落前归来';
  s.about='白天采矿、收服伙伴，在营火周围自由设防。日落前回营，蹲下可以冥想快进，床能马上养好。失守要重建。';
  s.parts={...s.parts,artStyle:'cel'};
  const keep=new Set(['terrain','water','tree','rock','foe','spawner','pickup']);
  const bridge=new Set(a.bridge);
  s.pieces=s.pieces.filter(p=>keep.has(p.kind) || bridge.has(p.id) ||
    p.kind==='box' && /^(plank-|rail-|area-3-|pier$|wall-step-|fort-walk$)/.test(p.id));
  s.presentation.stalls=[];s.presentation.boundaries=[];
  Object.assign(a,{signals:[],cabins:[],ramparts:[],tents:[],structures:a.structures.filter(id=>s.pieces.some(p=>p.id===id))});
  delete a.freight;delete a.reunion;
  a.frontier={pines:a.frontier.pines};
  s.pets.fieldNotes.kind1='在红果树间游走，受惊就跑。在草坡边等它折返，再慢慢靠近。';
  for(const k of ['reunion','street','town','beacons','outings','trails'])delete w[k];
  w.places=[['营火',0,0,'入夜前回到营地']];
  w.dusk=420;
  // A wave every so many seconds of the night, beaten or not: three, and the
  // last has the longest to be fought in.
  w.mercy={cut:.2,most:.4};
  w.clock={day:480,night:120,rest:14,every:36,radius:22,calm:{rate:60,heal:1}};
  // What each day looks like, repeating. Looks only (heavens.js).
  w.skies=[{day:'clear',night:'aurora'},{day:'shower',night:'stars'},{day:'mist',night:'aurora'},
    {day:'clouds',night:'clouds'},{day:'clear',night:'stars'}];
  // Teach one response per approach before the two fronts meet. Drills
  // have no calendar and keep the full formation for each challenge.
  w.clock.opening={
    drill:{hp:-4,brace:12,dmgMul:.5},
    table:w.chapters[0].table.map((wave,i)=>({...wave,budget:[2,3,4][i]})),
    columns:{
      road1:[['pavise','sapper'],[],['standard','sapper']],
      road2:[[],['lancer','shooter','sapper'],['pavise','shooter']],
    },
  };
  w.chapters[0].brief='先守北关，再守西峡，最后两路齐攻 · 绕盾打斧手，拒马拦骑兵';
  w.chapters[1].brief='断桥与林哨 · 石墙掩护弩阵，伏击破门斧手';
  w.chapters[0].end='北关守住了。下一夜留意断桥和林哨。';
  w.chapters[2].end='铁棘王倒下了。带上战利品，修整阵地，准备迎接新一轮夜袭。';
  s.waves.manual=true;
  s.pets.care.rescue=true;
  // One goes with you. The rest live here: a few walk the rounds, some work
  // at a bench, the others sleep. Nests built make room for more of each.
  // A companion is a hand, not the army. Each level asks more than the last and gives a little; the top follows the
  // nights held. An older save's lessons and fights are read by the same table.
  s.pets.growth={first:4,more:3,lesson:5,base:5,most:15,dmg:.06,hp:.09,work:.05,feeds:5,feed:.04};
  moves(s);
  s.pets.home={at:[0,0],beds:6,most:14,patrol:2,patrolMost:5,guard:19,star:.1,
    rounds:[[0,11],[8,8],[11,0],[8,-8],[0,-11],[-8,-8],[-11,0],[-8,8]]};
  s.pets.traits={
    fierce:{name:'猛攻',about:'伤害 +20%',tone:'good',dmg:1.2},
    tough:{name:'厚皮',about:'生命 +30%',tone:'good',hp:1.3},
    swift:{name:'疾风',about:'跑得快，出招快一成',tone:'good',speed:1.2,every:.9},
    keen:{name:'好学',about:'经验翻倍',tone:'good',xp:2},
    busy:{name:'工作狂',about:'干活快一半',tone:'good',work:1.5},
    lone:{name:'独行',about:'随身时伤害 +25%，巡逻时 -10%',tone:'mixed',carry:1.25,patrol:.9},
    warden:{name:'守家',about:'巡逻时伤害 +35%，随身时 -10%',tone:'mixed',patrol:1.35,carry:.9},
    owl:{name:'夜猫子',about:'夜里伤害 +30%，白天 -15%',tone:'mixed',night:1.3,day:.85},
    stout:{name:'慢性子',about:'生命 +25%，出招慢两成',tone:'mixed',hp:1.25,every:1.2},
    timid:{name:'胆小',about:'伤害 -15%，跑得快',tone:'bad',dmg:.85,speed:1.15},
    lazy:{name:'偷懒',about:'干活慢三成，喂食多回一半',tone:'bad',work:.7,feed:1.5},
  };
  delete s.field.vendor;
  const line=s.line;
  line.guard.upkeep.ruins=[drum(0,.1,0,3.48,.2,'#574952'),drum(0,.23,0,2.4,.22,'#3a333f'),
    ...Array.from({length:9},(_,i)=>block(Math.sin(i*.7)*1.27,.29,Math.cos(i*.7)*1.27,.73,.45,.55,scale,i*13,i*9))];
  line.guard.upkeep.rebuild={n:2};
  // What falls lies there as a ruin: a third of its price raises it again, half of that after a lost night.
  line.ruins={share:.35,fallen:.5};
  line.lose='营火熄灭 · 明晚休战，采晶重建';
  delete line.squad.redoubts;
  Object.assign(line.squad.rally,{every:6.8,secs:4.4,radius:15});
  Object.assign(line.squad.tactics,{assault:{radius:24,cover:9,burst:1.18},gather:{at:22,wait:5,spread:6}});
  // Recover all gear paths even on a day with no raiders and no shops.
  const works=line.camp.builds;
  line.camp.market[0][0].name='守夜口粮';
  line.camp.market[2][0].name='关门修缮';
  works.find(b=>b.id==='garden').about='种星莓，喂伙伴、炼药或交付订单。';
  const craft=(id,ore,fee)=>({make:[id,1],need:[['amber',ore]],fee});
  works.find(b=>b.id==='mill').recipes.push(craft('axe',2,9),craft('vest',3,12),craft('seal',4,14),craft('iron-shield',5,12),craft('long-spear',4,10));
  works.find(b=>b.id==='mill').about='筛出琥珀晶，锻造弯刀、长枪、软甲、坠饰或铁边盾。';
  const oak='#704436',cedar='#bd7a46',steel='#355569',ice='#9bc6d1',linen='#f8d899',cover='#187c79';
  const bed=[block(0,.27,0,1.94,.15,1,oak),block(0,.41,0,1.87,.16,.96,linen),
    block(-.68,.55,0,.4,.19,.82,bone),block(.3,.526,0,1.28,.154,1.02,cover),block(-.25,.62,0,.14,.06,1.02,amber)];
  const wall=[block(0,.28,0,2.86,.52,.8,steel),block(0,.85,0,2.72,.65,.64,scale),block(0,1.26,0,2.84,.18,.76,ice)];
  const spikes=[block(0,.086,0,2.52,.164,1.04,oak)];
  for(const side of sides){
    bed.push(block(side*.93,.48,0,.11,.55,1.08,cedar));
    wall.push(block(side*1.26,.78,0,.32,1.5,.83,seam),block(side*1.26,1.54,0,.4,.13,.9,amber));
    for(const z of sides)bed.push(block(side*.92,.34,z*.45,.14,.66,.14,oak));
    for(let j=-2;j<=2;j++)spikes.push(horn(j*.49,.35,side*.27,.276,.62,ice,side*18));
  }
  const beacon=[drum(0,.16,0,1.46,.32,steel),drum(0,.63,0,.54,1.03,oak),drum(0,1.12,0,1.48,.22,amber),
    drum(0,1.33,0,1.12,.22,cover),horn(0,1.83,0,.74,1.06,'#9dffcb')];
  for(let j=0;j<6;j++){
    const x=.56*Math.cos(j*Math.PI/3),z=.56*Math.sin(j*Math.PI/3);
    beacon.push(drum(x,1.46,z,.135,.65,steel),ball(x,1.84,z,.18,amber));
  }
  line.builds.push(
    {id:'stonewall',name:'石垒',about:'坚固掩体 · 拦截冲锋与直射',cost:24,hp:85,solid:1.5,cover:1.5,blocks:1.15,span:[2.86,.86],way:'around',parts:wall,
      upgrades:[{name:'包铁石垒',cost:16,hp:135,about:'耐久 135'}]},
    {id:'stakes',name:'地刺带',about:'敌人踩中受伤并减速，能打断冲锋',cost:16,hp:17,span:[2.52,1.04],foot:.52,
      spikes:{damage:4,every:1.2},slows:{r:1.6,by:.64,secs:.85},parts:spikes},
    {id:'ward',name:'救护灯',about:'交战时每 5 秒治疗 9 米内最虚弱的主角或伙伴，不能唤醒倒下者',cost:29,hp:25,solid:1.28,blocks:.71,way:'around',
      nurse:{every:5,r:9,portion:.16},parts:beacon},
    {id:'bed',name:'行军床',about:'睡一觉：生命体力全满，受伤和养伤的伙伴也都好了。不花时间。',cost:8,hp:20,solid:.53,blocks:.6,span:[2,1.08],way:'around',bed:true,parts:bed});
  line.builds.splice(2,0,line.builds.pop());
  sets(s);
  camp(s);
  homes(s);
  wilds(s);
  return s;
}
