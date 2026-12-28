// An army that lays siege: who marches, in what order, what a wave is out for, and how they rally, charge and shell.
// The roads are the level's own. Controllers, hit tests and targeting live in siege.js, tactics.js and mods/line.js.
const flag='standard', shield='pavise', horse='lancer', gun='engine', bow='shooter', axe='sapper', lob='mortar';

/** One column for each road, in turn: three waves each. A level with more roads comes round again. */
export const MARCH=[
  [[flag,shield,horse,axe,bow],[shield,flag,bow],[shield,lob,flag,axe]],
  [[horse,flag,gun,axe],[flag,shield,gun,horse,axe,bow],[horse,flag,axe,gun]],
  [[shield,flag,gun,axe,horse],[shield,flag,lob],[shield,flag,gun,lob,axe]],
  [[horse,flag,axe,horse],[horse,flag,lob,shield,axe,horse,bow,gun],[horse,flag,bow,shield]],
];
export const march=lanes=>Object.fromEntries(lanes.map((l,i)=>[l.id,structuredClone(MARCH[i%MARCH.length])]));

/** How they fight as a body. */
export function warfare(s, columns=march(s.line.lanes)) {
  Object.assign(s.line.squad,{columns,
    tactics:{flank:13,hold:7,probe:true,field:{near:29,far:59,clear:9}},
    camera:{dist:6.9,pitch:.249,height:1.88,aimDist:4.24,aimSide:.94,fov:68,portraitFov:79,
      troopDist:7.3,gunDist:8.6,gunLift:1.43},
    challenges:[
      {name:'强袭',hint:'骑兵冲塔，斧手拆墙',factor:1.55,
        columns:[[shield,horse,gun,horse,flag,axe],[horse,flag,axe,gun,horse,shield]]},
      {name:'围城',hint:'盾卫守着投石机，先出营端掉它',factor:1.9,
        columns:[[shield,gun,flag,lob,gun,horse],[shield,flag,gun,horse,axe,gun]]}
    ],
    // What a wave is out for. They take turns, and it is said before they come: go out for the engines when it is the
    // towers they want, stand by the fire when it is the fire, keep behind the walls when it is you.
    plans:[
      {id:'snuff',name:'直扑营火',first:['fire','guns','walls','works','people'],by:{breach:['walls','fire','guns','works','people'],archer:['people','fire','guns','walls','works'],rider:['people','fire','guns','walls','works']}},
      {id:'raze',name:'先拆工事',first:['guns','walls','works','fire','people'],by:{breach:['walls','guns','works','fire','people']}},
      {id:'hunt',name:'先杀守军',first:['people','guns','fire','walls','works'],by:{breach:['walls','guns','people','works','fire'],battery:['guns','people','fire','walls','works']}}],
    rally:{every:8,secs:4,radius:12,speed:1.36},
    charge:{every:6.8,windup:.76,range:16,speed:13,damage:4,impact:7,wheel:9},
    // Stands beyond the towers and breaks the fire from there. Left alone it needs about a minute.
    mortar:{range:31,near:7,setup:2.4,every:6.2,draw:3.4,flight:2.1,r:2.6,hit:4,works:9,hearth:5,scatter:1.1,post:3.6,sally:9.5},
    battery:{concentrate:9,range:32,draw:1.65,interval:4.35,damage:7,hit:4,speed:30}
  });
}

/** Two more for a raid that has only its light kinds: one in plate, and the king who comes on the last night. of: one of
 *  the raid's own, front: the road the king takes. */
export function elites(s, {of, front='正面'}) {
  const base=s.foeKinds[of];
  s.bodies.carapace={name:'岩甲兽',frame:'made',move:'scuttle',collider:{radius:.5,height:.8,crouch:.8},parts:[]};
  s.foeKinds.shell={...base,name:'岩甲兽',body:'carapace',hp:25,worth:9,speed:3.4,plate:4,flies:false,assault:'重甲',element:'岩',gnaw:5,poise:6,armor:true,fears:'fire'};
  s.foeKinds.monarch={base:'dog',name:'铁棘王',body:'crown',hp:88,speed:2.6,scale:1.68,notice:0,gnaw:6,worth:40,boss:true,shield:false,
    look:{color:'#7a3e1c'},poise:12,steadfast:true,plate:4,
    attacks:[{dmg:3,knock:8,poise:4,windup:.8,active:.16,recover:.9,lunge:1.8,reach:2.6,arc:130,swing:'down',anim:'Sword_Attack'}],
    // Half beaten, it puts up a shield of thorns that only a blade, a companion or burning oil breaks.
    rage:{at:.5,text:'铁棘王张开棘盾 · 挥剑、伙伴或火油破盾',speed:4.2,cooldown:[.6,1.1],
      preview:front+'铁棘王 · 火油、伙伴或挥剑破盾',wardHint:'挥剑、伙伴或火油破盾',arrowWard:'棘盾',fears:'fire'}};
}
/** What the raid's own two are worth beside them. */
export function temper(s, {roll, fly}) {
  if(roll)Object.assign(s.foeKinds[roll],{hp:15,gnaw:3,poise:3});
  if(fly)Object.assign(s.foeKinds[fly],{hp:18,gnaw:4,poise:4,fears:'fire'});
}

/** Who they are. The king is whatever the level calls its monarch. */
export function troops(s) {
  // On the hero's bones, in armour (soldier.js). The sizes drive aim, navigation and collisions.
  for(const [id,rank,name,hp,speed,gnaw,poise,worth,h,r] of [
    [flag,'captain','赤旗尉',20,3.85,4,5,9,1.98,.39],
    [shield,'shield','铁壁卫',23,3.28,4,7,8,1.93,.49],
    [horse,'rider','风矛骑兵',19,5.35,4,4,7,2.52,.59],
    [gun,'battery','破城弩车',21,2.85,2,7,10,1.64,.76],
    [bow,'archer','游弩手',14,4.17,2,3,6,1.77,.36],
    [axe,'breach','破门斧手',18,4.28,4,4,6,1.87,.4],
    [lob,'mortar','抛石车',26,2.75,2,9,14,2.2,.84],
    ['king','captain',s.foeKinds.monarch.name,88,2.6,6,12,40,2.06,.49]
  ]){
    const body='army-'+id;
    s.bodies[body]={name,frame:'soldier',soldier:id,collider:{radius:r,height:h,crouch:h}};
    if(id==='king'){
      Object.assign(s.foeKinds.monarch,{body,bolt:{name:'震地',around:true,every:[7,10],within:5.4,r:5.2,delay:1.3,dmg:5,works:9,knock:9,poise:7},base:'brute',rank,scale:1.34,notice:4});
      continue;
    }
    s.foeKinds[id]={name,rank,base:'skirmisher',body,hp,speed,gnaw,poise,worth,scale:1,notice:5,
      retreat:0,steadfast:id===gun || id===lob,armor:id===shield,shield:id===shield,brace:id===shield?26:0,plate:id===gun?2:0,
      // The standard-bearer throws a pot of fire at whoever stands still near him.
      ...(id===flag?{bolt:{name:'火油罐',thrown:'fire',every:[9,13],within:13,r:2,delay:1.35,dmg:3,knock:3,poise:3}}:{}),element:id===horse?'风':id===shield?'岩':'火',
      cooldown:[.8,1.25],attacks:[{dmg:id===horse || id===axe?3:2,knock:4,poise:2,windup:.49,
        active:.13,recover:.54,lunge:1.65,reach:id===horse?2.52:1.98,arc:108,
        swing:id===horse?'thrust':'down',anim:'Sword_Attack'}]};
    (s.foeLoot ||= {})[id]='embers';
  }
}

/** They gather before they come on, and press an assault together. */
export function seasoned(s) {
  const line=s.line;
  Object.assign(line.squad.rally,{every:6.8,secs:4.4,radius:15});
  Object.assign(line.squad.tactics,{assault:{radius:24,cover:9,burst:1.18},gather:{at:22,wait:5,spread:6}});
}
