// The authored campaign. Its map, night order, route names and cast belong
// to this work. The old morning-market and fitting studies stay playable.
import { companions, invaders, moves } from '../src/act/kits/creatures.js';
import { fortifications, footings, hearth, ruins, fieldworks } from '../src/act/kits/stations.js';
import { catching, following, raising, rarity } from '../src/act/kits/partners.js';
import { SCROLLS, primes, scrolls } from '../src/act/kits/elements.js';
import { clock, drills, opening } from '../src/act/kits/day.js';
import { seasoned } from '../src/act/kits/army.js';
import { emblems, hero, sets, weapons } from '../src/act/kits/arms.js';
import { resources } from '../src/act/outpost.js';
import { shortTrips } from './twilight-outings.mjs';
import { host } from './twilight-host.mjs';
import { industry, selfMade } from '../src/act/kits/workshops.js';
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



export function watchWithTown(s) {
  Object.assign(s,{name:'twilight',title:'暮光营地 · 三夜守灯',
    about:'守住三夜，等山口的商队归来。白天随时外出，整备好再点开战。'});
  emblems(s);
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
  catching(s);
  rarity(s,{kind1:0,kind2:1,kind3:1,kind4:2});
  s.pets.fieldNotes={
    kind1:'在红果树间游走，受惊就跑。绕开补给箱，在草坡边等它折返。',
    kind2:'常在林灯旁伏击。留意头顶的警觉提示，锁定后再贴近。',
    kind3:'出没在紫晶柱之间。看到蓄力先离开脚下的爆裂范围。',
    kind4:'会沿雪坡追击。过桥后先找一块空地，别让矿石挡住退路。'
  };
  following(s);
  companions(s.bodies,s.pets.kinds);
  invaders(s.bodies,{roll:'kind5',fly:'kind6'});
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
  footings(s);
  s.modes={...s.modes,assist:true,battle:true};
  s.line.squad={range:11.7,interval:2.2,damage:4};
  Object.assign(s.foeKinds.kind5,{hp:15,gnaw:3});
  Object.assign(s.foeKinds.kind6,{hp:18,gnaw:4});
  Object.assign(s.foeKinds.shell,{hp:25,gnaw:5});
  s.foeKinds.monarch.hp=88;
  const supplier=s.pieces.find(p=>p.id==='grove-shop-0-npc');
  scrolls(s);
  for(const item of Object.values(SCROLLS))supplier.shop.stock.push({item,n:99});
  supplier.shop.stock.push({item:'wood-shield',n:1});
  s.field={scrolls:{...SCROLLS}, vendor:supplier.id,
    range:17, cooldown:3, arms:{per:6,edge:2}, cargo:[
      {id:'well',name:'水箱',at:[8.4,5.9],fill:'water'},
      {id:'lamp',name:'油箱',at:[-5.4,6],fill:'oil'},
      {id:'cut',name:'方石',at:[4.3,12],stone:true},
      {id:'quarry',name:'方石',at:[11,-3.2],stone:true},
      {id:'hunter',name:'水箱',at:[14,6],fill:'water'},
      {id:'store',name:'油箱',at:[-15,-2],fill:'oil'}
    ]
  };
  primes(s);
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
  weapons(s);
  shortTrips(s);
  host(s);
  industry(s);
  hero(s);
  hearth(s);
  drills(s);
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
  clock(w);
  // Teach one response per approach before the two fronts meet. Drills
  // have no calendar and keep the full formation for each challenge.
  w.clock.opening=opening(w.chapters[0].table,['road1','road2']);
  w.chapters[0].brief='先守北关，再守西峡，最后两路齐攻 · 绕盾打斧手，拒马拦骑兵';
  w.chapters[1].brief='断桥与林哨 · 石墙掩护弩阵，伏击破门斧手';
  w.chapters[0].end='北关守住了。下一夜留意断桥和林哨。';
  w.chapters[2].end='铁棘王倒下了。带上战利品，修整阵地，准备迎接新一轮夜袭。';
  s.waves.manual=true;
  raising(s);
  moves(s.pets.kinds);
  delete s.field.vendor;
  const line=s.line;
  ruins(s);
  line.lose='营火熄灭 · 明晚休战，采晶重建';
  delete line.squad.redoubts;
  seasoned(s);
  selfMade(s);
  fieldworks(s);
  sets(s);
  camp(s);
  homes(s);
  wilds(s);
  return s;
}
