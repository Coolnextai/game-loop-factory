// Authored troop roster, roads, terraces and gun stations for the valley.
// No controller, hit test, targeting or terrain logic lives in this file.
export function host(s) {
  const flag='standard', shield='pavise', horse='lancer', gun='engine', bow='shooter', axe='sapper', lob='mortar';
  const columns={
    road1:[[flag,shield,horse,axe,bow],[shield,flag,bow],[shield,lob,flag,axe]],
    road2:[[horse,flag,gun,axe],[flag,shield,gun,horse,axe,bow],[horse,flag,axe,gun]],
    road3:[[shield,flag,gun,axe,horse],[shield,flag,lob],[shield,flag,gun,lob,axe]],
    road4:[[horse,flag,axe,horse],[horse,flag,lob,shield,axe,horse,bow,gun],[horse,flag,bow,shield]]
  };
  const army=s.line.squad;
  Object.assign(army,{columns,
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
  const iron='#3a3b50', red='#ba3035', gold='#ffb752';
  // Whitebox silhouettes. Dimensions drive aim, navigation and collisions.
  const box=(at,size,color)=>({shape:'box',at,size,color});
  for(const [id,rank,name,hp,speed,gnaw,poise,worth,h,r] of [
    [flag,'captain','赤旗尉',20,3.85,4,5,9,1.98,.39],
    [shield,'shield','铁壁卫',23,3.28,4,7,8,1.93,.49],
    [horse,'rider','风矛骑兵',19,5.35,4,4,7,2.52,.59],
    [gun,'battery','破城弩车',21,2.85,2,7,10,1.64,.76],
    [bow,'archer','游弩手',14,4.17,2,3,6,1.77,.36],
    [axe,'breach','破门斧手',18,4.28,4,4,6,1.87,.4],
    [lob,'mortar','抛石车',26,2.75,2,9,14,2.2,.84],
    ['king','captain','铁棘王',88,2.6,6,12,40,2.06,.49]
  ]){
    const parts=[box([0,h*.42,0],[r*1.55,h*.75,r*1.43],iron),
      box([0,h*.83,0],[.48,.51,.5],red),box([0,h*.86,.25],[.34,.07,.03],gold)];
    for(const side of [-1,1])parts.push({...box([side*r*.55,.29,0],[r*.55,.58,id===gun || id===lob?1:.25],iron),role:'leg'});
    const hand=(at,size,color,off=[0,0,0])=>({...box(at,size,color),off,role:'weapon'});
    if(id===shield)parts.push(hand([0,.89,.46],[1.2,1.6,.16],iron),hand([0,.89,.46],[.18,1.54,.08],gold,[0,.03,.1]));
    if(id===flag || id==='king')parts.push(box([-.42,1.65,0],[.07,2.86,.07],gold),box([-.75,2.59,0],[.66,.91,.06],red),
      hand([.44,1.11,.39],[.12,1.13,.12],gold,[0,.47,0]));
    if(id===horse)parts.push(box([0,1,.14],[.89,.78,2.16],red),hand([.4,1.65,.69],[.1,3.7,.1],gold,[0,.44,0]));
    if(id===gun || id===bow)parts.push(hand([0,1.18,.28],[id===gun?2.35:1.02,.14,.22],gold),
      hand([0,1.18,.28],[.21,.13,id===gun?2.3:.86],iron,[0,.12,.13]));
    if(id===lob)parts.push(box([-.42,1.2,-.1],[.14,1.5,.16],gold),box([.42,1.2,-.1],[.14,1.5,.16],gold),
      hand([0,1.86,-.1],[.17,.19,2.9],iron,[0,0,-.72]),hand([0,1.86,-.1],[.74,.62,.5],red,[0,-.1,.78]));
    if(id===axe)parts.push(hand([.39,1.1,.29],[.12,1.35,.12],gold),
      hand([.39,1.1,.29],[.44,.36,.16],iron,[0,.56,0]));
    const body='army-'+id;
    s.bodies[body]={name,frame:'made',move:'scuttle',collider:{radius:r,height:h,crouch:h},parts,uniform:id};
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
    s.foeLoot[id]='embers';
  }
  const terrain=s.pieces.find(p=>p.kind==='terrain').features;
  const level=(x,z,h,w,d)=>terrain.push({type:'flat',at:[x,z],h,size:[w,d],edge:3.8});
  const road=(from,to,w)=>terrain.push({type:'road',from,to,w,edge:2.9});
  // A narrow downhill cut with a shoulder on each side. The long approach
  // lets a crew set up outside camp, but within flanking distance of a spur.
  level(-6,21,3.65,7,8); level(20,-7,3.6,8,7);
  level(2,31,2.5,9,9);level(32,1,3.1,10,9);
  level(18,-28,2.45,10,10);level(22,31,2.7,9,9);
  const lines=[[[2,31],[0,17]],[[32,1],[24,0]],[[18,-28],[16,-18]],[[22,31],[21,22]]];
  for(const [i,l] of s.line.lanes.entries()){
    const path=l.path=[l.path[0],...lines[i],l.path.at(-1)];
    for(let j=1;j<path.length;j++)road(path[j-1],path[j],j===1?6.2:5.6);
  }
  for(const [p,q] of [[[-6,21],[-4,12]],[[-6,21],[2,31]],[[20,-7],[11,-4]],[[20,-7],[24,0]],[[20,-7],[16,-18]]])
    road(p,q,3.9);
  // Open a clear approach to each emplacement. Retain the rest of the grove.
  for(const [id,x,z] of [['area-0-4',25,-5],['area-0-7',-10,19],['area-7-4',25,-11],['area-7-8',24,-10]]) {
    const p=s.pieces.find(p=>p.id===id);
    if(p)p.at=[x,p.at[1],z];
  }
  // Short, physical parapets protect shooters while leaving the open roads
  // and the gap at each signal clear. The art reads the same sizes and yaw.
  const walls=s.presentation.trails.ramparts=[];
  for(const [x,z,yaw,w,h] of [
    [-8.47,21.82,90,3.35,1.06],[-6,24.27,0,3.35,.89],[-3.93,23.45,44,1.62,.83],
    [21.22,-4.58,0,3.42,.97],[23.32,-6.99,90,3.32,.88],[21.89,-9.28,-12,2.7,1.08],
    [-5.24,14.37,20,3.1,1.19],[5.33,14.26,-23,3.15,1.08],
    [14.97,-6.21,116,3.1,1.13],[6.21,-10.44,12,3.35,1.16],
    [-6.12,-10.57,-15,3.22,1.08]
  ]){
    const id='rampart-'+walls.length;
    walls.push(id);
    s.pieces.push({id,kind:'box',color:'#5b4851',ground:true,at:[x,-.36,z],yaw,size:[w,h+.36,.72]});
  }
  const heavy=s.line.builds.find(b=>b.id==='ballista');
  const {nodes,links}=s.waves.watch.trails;
  nodes.batteryTurn=[17.6,-2.35];
  links.push(['ember','batteryTurn'],['batteryTurn','spur-post'],['lane','north-ridge-post']);
  army.redoubts=[];
  for(const [id,name,at,seat] of [['north-ridge','北坡',[-6,22],[-5.2,19.85]],['spur','断桥',[21,-7],[18.82,-6.3]]]){
    const post=id+'-post';
    nodes[post]=seat;
    s.pieces.push({id:post,name:name+'炮台 · 站人或驻宠开火',kind:'post',ground:true,at:[seat[0],0,seat[1]]});
    s.waves.watch.places.push([name+'炮台',...seat,'靠近或驻宠开火 · 每夜修复']);
    const parts=structuredClone(heavy.parts);
    for(const sign of [-1,1]){
      parts.push(box([sign*.77,1,0],[.13,2,.16],iron),box([sign*.77,1.04,0],[.26,.88,.21],'#137c80'),
        box([sign*.77,1.56,0],[.27,.08,.23],gold));
    }
    army.redoubts.push({id,name:name+'炮台',at,post,radius:3.25,hp:30,solid:1.56,foot:.91,parts,
      shoots:{...heavy.shoots,speed:30,grav:22,r:29,dmg:6,every:2.15,pierce:true}});
  }
}
