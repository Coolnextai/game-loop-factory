// What a camp is defended with: towers, traps, a bed, a lamp that heals, a stone-thrower, a drum, the walls and the gate,
// and the fire that is kept. They stand wherever the player puts them, so nothing here knows a map. Each function adds
// its part to a level's line; the order they are called in is the order they are built up in (kits/index.js).
const amber='#ffb843', bone='#fff0c6', seam='#392946', pine='#12695a', scale='#3b5661';
/** What is damaged is put right with a crystal at once, or by hand: how much of it a second, in peace and in a raid; a
 *  companion's paws. reach: how far the hands reach, in metres. */
export const HANDS={repair:{item:'amber',fraction:.4,cooldown:2},mend:{hero:.14,war:.06,pet:.04,reach:2.2}};
const sides=[-1,1];
const part=(shape,at,size,color,turn,role,off)=>({shape,at,size,color,
  ...(turn?{turn}:{}),...(role?{role}:{}),...(off?{off}:{})});
const ball=(x,y,z,d,c,role)=>part('ball',[x,y,z],[d],c,null,role);
const horn=(x,y,z,w,h,c,pitch=0,roll=0,role)=>part('cone',[x,y,z],[w,h],c,[pitch,0,roll],role);
const block=(x,y,z,w,h,d,c,pitch=0,roll=0,role)=>part('box',[x,y,z],[w,h,d],c,[pitch,0,roll],role);
const drum=(x,y,z,w,h,c)=>part('cyl',[x,y,z],[w,h],c);
const shape = (shape, at, size, color, extra={}) => ({ shape, at, size, color, ...extra });
const trim = '#ffcc6c', iron = '#394461', oak = '#9e4f32';
function marksman() {
  const aim = (at,size,color,turn) => shape('box',at,size,color,{role:'aim',turn});
  const parts = [shape('cyl',[0,.1,0],[1.6,.2],iron),shape('cyl',[0,.22,0],[1.4,.09],trim),
    shape('cone',[0,.92,0],[.9,1.35],'#226264'),shape('cyl',[0,.92,0],[.57,.15],oak),
    shape('ball',[0,1.44,0],[.5],'#e7b583'),shape('cone',[0,1.81,0],[.85,.52],'#245651'),
    shape('cyl',[0,1.57,0],[.88,.068],trim),aim([0,1.2,.32],[.08,.08,1.1],iron),
    aim([0,1.2,.38],[.85,.095,.11],oak)];
  for(const s of [-1,1]) parts.push(shape('box',[s*.17,.44,0],[.22,.38,.32],iron),
    shape('ball',[s*.105,1.42,.22],[.07],iron),shape('ball',[s*.31,1.15,.15],[.26],oak));
  return parts;
}
function sentryParts() {
  const parts = [shape('cyl',[0,.16,0],[1.67,.32],iron),shape('cyl',[0,.35,0],[1.56,.08],trim),
    shape('cyl',[0,.84,0],[.99,.94],oak),shape('cyl',[0,1.36,0],[1.48,.23],iron),
    shape('cyl',[0,1.53,0],[1.36,.12],trim),shape('box',[0,1.74,0],[.36,.34,1.98],iron,{role:'aim'}),
    shape('box',[0,1.97,0],[.13,.1,2.1],trim,{role:'aim'}),shape('box',[0,1.83,0],[2.08,.18,.13],oak,{role:'aim'})];
  for(let i=0;i<6;i++) parts.push(shape('cyl',[.53*Math.cos(i*Math.PI/3),.83,.53*Math.sin(i*Math.PI/3)],[.19,1],iron));
  return parts;
}

const stock=()=>({
  heavy:{"id":"ballista","name":"重弩","about":"第 2 夜起能摆：射得远、一下打得重，能射穿铁甲，但装填慢；蝎王的正面也射不进，摆在侧面","cost":45,"hp":14,"shoots":{"r":19,"every":1.8,"dmg":3,"pierce":true},"parts":[{"shape":"box","size":[1.2,0.8,1.2],"at":[0,0.4,0],"color":"#4f3b26"},{"shape":"box","size":[0.22,0.22,1.6],"at":[0,1.05,0],"color":"#2e2116","role":"aim"},{"shape":"box","size":[1.8,0.1,0.1],"at":[0,1.05,0],"color":"#222222","off":[0,0,0.6],"role":"aim"}]},
  oil:{"id":"oil","name":"火油罐","about":"烧旁边的东西，挨着沙沟摆；会被啃坏","cost":20,"hp":8,"fire":{"r":4,"dps":1.5},"parts":[{"shape":"cyl","size":[0.8,1],"at":[0,0.5,0],"color":"#5a3a22"},{"shape":"cone","size":[0.5,0.8],"at":[0,1.35,0],"color":"#ff8a2a","role":"flame"}]},
  tar:{"id":"tar","name":"沥青坑","about":"踩进去的走得慢一半（会飞的不受），弩塔多射几下；人物在旁边补刀多给钱","cost":15,"hp":10,"slows":{"r":3,"by":0.5,"secs":1.5},"parts":[{"shape":"cyl","size":[2.6,0.08],"at":[0,0.04,0],"color":"#2a221c"},{"shape":"cyl","size":[1.6,0.1],"at":[0.4,0.06,0.3],"color":"#15110e"}]},
});

/** The four that go up beside the first tower and the first fence: a heavy bow, frost, fire, a hired archer. */
export function armoury(s) {
  const [bow,wall]=s.line.builds;
  const {heavy,oil,tar}=stock();
  Object.assign(s.line,{free:true,showApproach:true,reactionGuard:true,keepSupplies:true,keepPosts:true,upgradeMaterial:{item:'amber',n:3}});
  bow.about='连射 · 每发 4 点，遇重甲可改造为破阵弩';
  bow.upgrades=[{pick:[{name:'速射轮弩',cost:19,shoots:{every:.43},about:'射击间隔缩短到 0.43 秒'},
    {name:'破阵弩',cost:22,shoots:{dmg:8,pierce:true},about:'单发 8 点，无视护甲'}]}];
  Object.assign(heavy,{name:'远射重弩',cost:39,about:'19 米 · 8 点穿甲伤害 · 射速慢',parts:sentryParts(),
    shoots:{r:19,every:1.9,dmg:8,pierce:true},upgrades:[{name:'床弩',cost:28,shoots:{dmg:13},about:'每发 13 点穿甲伤害'}]});
  wall.upgrades=[{name:'铁木围栏',cost:12,hp:wall.hp+36,about:'额外承受 36 点伤害'}];
  Object.assign(tar,{name:'霜冻阵',about:'地面敌人减速一半，搭配弩塔',slows:{r:4.3,by:.5,secs:1.5},
    upgrades:[{name:'寒潮',cost:12,slows:{r:6,by:.34},about:'覆盖 6 米，速度降至 34%'}]});
  Object.assign(oil,{name:'火油阵',about:'灼烧岩甲兽、风刃 · 半径 4 米',upgrades:[{name:'焚风',cost:16,fire:{r:5,dps:3},about:'半径 5 米，每秒 3 点'}]});
  s.line.builds.push(heavy,tar,oil,{id:'longbow',name:'长弓林卫',cost:1,contract:'ranger',hp:24,parts:marksman(),
    about:'招募后派驻 · 15 米速射',shoots:{r:15,every:.62,dmg:3},upgrades:[{name:'巡林队长',cost:18,shoots:{dmg:5},about:'每箭 5 点'}]});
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


/** Their looks and their muzzles, and those of the fire itself. */
export function fortifications(s) {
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

/** The ground each of them takes up. */
export function footings(s) {
  // Physical rules live in the whitebox. The kit above dresses the same bases.
  Object.assign(s.line.guard,{foot:1.29, solid:1.04});
  for (const [id,solid,foot] of [['turret',1.34,.58],['ballista',1.56,.68],['longbow',1.1,.4]])
    Object.assign(s.line.builds.find(b=>b.id===id),{solid,foot,way:'around'});
  Object.assign(s.line.builds.find(b=>b.id==='barricade'),{solid:1.3,cover:1.3,span:[2.2,.7]});
}

/** The fire can be built up twice; a lost one stands in ruins until it is raised again. */
export function hearth(s) {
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
}
export function ruins(s) {
  const line=s.line;
  line.guard.upkeep.ruins=[drum(0,.1,0,3.48,.2,'#574952'),drum(0,.23,0,2.4,.22,'#3a333f'),
    ...Array.from({length:9},(_,i)=>block(Math.sin(i*.7)*1.27,.29,Math.cos(i*.7)*1.27,.73,.45,.55,scale,i*13,i*9))];
  line.guard.upkeep.rebuild={n:2};
  // What falls lies there as a ruin: a third of its price raises it again, half of that after a lost night.
  line.ruins={share:.35,fallen:.5};
}

/** Cover, spikes, a lamp that heals and a bed. */
export function fieldworks(s) {
  const line=s.line;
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
}
