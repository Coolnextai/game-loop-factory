// The day of this one campaign, laid out as a wheel you can learn in one lap.
// The fire is the hub. Eight spokes, one ring about forty metres out: from any
// place to the next is eight seconds at a run, and home is never further than
// ten. The south and east pay (gold, amber, fruit, packs). The north and west
// are the four roads the army takes, so its camps stand there by day.
//
// The old outer country (mill, ferry, lighthouse, fort, observatory) lost its
// buildings when the towns went and was only distance. It is gone: hills now.
const hub={camp:[0,0],grass:[-28,-28],wood:[-30,30],mine:[0,-39],ridge:[-56,0],
  north:[0,46],west:[52,0],pass:[18,-54],watch:[22,57],south:[18,-18],fork:[22,22]};
// Where the ones sent ahead sit by day: past the mouth of their road, a hill between them and the fire.
const outposts={northPost:[-4,62],westPost:[55,18],bridgePost:[5,-64],woodPost:[41,45]};
const ring={northCamp:[1,38],westCamp:[42,0],bridgeCamp:[18,-42],woodCamp:[22,45],
  scree:[37,-27],heath:[38,28]};
const dens={thicket:[-47,42],gully:[43,-44],hollow:[-34,-50]};

export function wilds(s) {
  land(s);
  const w=s.wilds={sites:[
    {id:'lode',name:'金矿坑',kind:'gold',at:hub.mine},
    {id:'poachers',name:'盗猎营',kind:'camp',at:[-37,34],purse:12},
    {id:'elder-0',name:'悬赏 · 铁背老兽',kind:'bounty',at:dens.thicket,turn:{of:3,on:0}},
    {id:'elder-1',name:'悬赏 · 铁背老兽',kind:'bounty',at:dens.gully,turn:{of:3,on:1}},
    {id:'elder-2',name:'悬赏 · 铁背老兽',kind:'bounty',at:dens.hollow,turn:{of:3,on:2}},
    {id:'snow',name:'雪岭晶脉',kind:'gather',at:[-58,2]},
    {id:'orchard',name:'星莓坡',kind:'gather',at:[-29,-29]},
    {id:'scree',name:'乱石坡',kind:'hunt',at:ring.scree},
    {id:'heath',name:'风草甸',kind:'hunt',at:ring.heath},
  ],
  // Each one beaten there by day is one fewer of tonight's.
  front:{share:.36,most:4,purse:8,ease:.27,behind:['engine','shooter','mortar'],
    at:{road1:outposts.northPost,road2:outposts.westPost,road3:outposts.bridgePost,road4:outposts.woodPost}},
  // How each fights out here. They see well ahead and hear a run, follow a
  // good way, answer a blow together, and each closes in by its own trick:
  // a step aside beats a leap, a wall or a roll beats a shot, a back is open.
  foe:{
    pack:{voice:'beast',notice:15,hear:1.1,smell:0,leash:32,call:9,graze:[4,8],crouchSeen:.42},
    front:{notice:16,leash:26,smell:0,graze:[5,9],crouchSeen:.42},
    kind5:{cooldown:[1.2,2.1],
      attacks:[{dmg:2,knock:3,poise:1,windup:.34,active:.12,recover:.45,lunge:4,reach:1.9,arc:100,swing:'r2l',anim:'Sword_Regular_A'}],
      pounce:{from:2.8,to:6.6,dmg:3,knock:5,poise:2,windup:.6,active:.3,recover:.7,lunge:11,reach:1.7,arc:90,swing:'down',anim:'Sword_Attack'}},
    kind6:{cooldown:[1.8,2.8],keep:7,kite:true,
      shot:{dmg:3,knock:4,poise:1,windup:.75,recover:.5,speed:16,grav:0,r:14,turns:2,look:'gust'},
      attacks:[{dmg:2,knock:4,poise:1,windup:.36,active:.12,recover:.5,lunge:3,reach:2,arc:110,swing:'l2r',anim:'Sword_Regular_B'}]},
    shell:{speed:3.8,cooldown:[1.8,2.8],
      attacks:[{dmg:4,knock:7,poise:4,windup:.66,active:.16,recover:.8,lunge:2.4,reach:2.5,arc:130,swing:'down',anim:'Sword_Attack'}],
      pounce:{from:3.6,to:9,dmg:4,knock:9,poise:5,windup:.9,active:.5,recover:1,lunge:12,reach:1.9,arc:80,swing:'down',anim:'Sword_Attack'}},
    elder:{notice:18,leash:26,backstab:24,cooldown:[1.6,2.5],
      // It rears and drives the ground up all round it: shown first, and a roll gets out.
      bolt:{name:'震地',around:true,every:[6,9],within:4.6,r:4.8,delay:1.2,dmg:9,knock:10,poise:6},
      attacks:[{dmg:6,knock:9,poise:5,windup:.76,active:.18,recover:.85,lunge:2.6,reach:3.4,arc:140,swing:'down',anim:'Sword_Attack'}],
      pounce:{from:4.4,to:11,dmg:7,knock:11,poise:6,windup:1,active:.62,recover:1.2,lunge:12.5,reach:2.5,arc:80,swing:'down',anim:'Sword_Attack'}},
    poacher:{voice:'guard',notice:18,keep:9,leash:26},
    sapper:{voice:'guard'},
  }};

  s.pieces=s.pieces.filter(p=>!(p.kind==='pickup' || p.kind==='foe' && !p.pet));
  // The four that can be won over live deep in their places, not on the spot
  // everyone walks to: near enough to be met, far enough to be left alone.
  const lairs={'wild-kind1':[-23,21],'wild-kind2':[-19,33],'wild-kind3':[-2,-52],'wild-kind4':[-63,1]};
  for(const p of s.pieces)if(lairs[p.id])p.at=[lairs[p.id][0],0,lairs[p.id][1]];
  // Three of them stand and fight, with the element they will fight for you with.
  const bite={dmg:2,knock:3,poise:1,windup:.36,active:.12,recover:.5,lunge:3.4,reach:1.9,arc:100,swing:'r2l',anim:'Sword_Regular_A'};
  for(const [id,notice,dmg] of [['kind2',10,2],['kind3',10,2],['kind4',12,2]]){
    Object.assign(s.foeKinds[id],{voice:'beast',keep:4.5,cooldown:[1.3,2.1],attacks:[bite],
      shot:{dmg,knock:3,poise:1,windup:.7,recover:.5,speed:15,grav:0,r:12,look:id}});
    s.pieces.find(p=>p.id==='wild-'+id).notice=notice;
  }
  const put=p=>s.pieces.push({ground:true,...p,at:[p.at[0],0,p.at[1]]});
  // --- what is taken with the hands. Every patch moves a little each day.
  const vein=(id,site,x,z,extra)=>put({kind:'pickup',id,site,name:'金脉',form:'gold',gather:'凿金',gold:2,hits:4,last:2,restock:'period',patch:2.4,at:[x,z],...extra});
  vein('lode-0','lode',-9,-45);vein('lode-1','lode',8.5,-35);vein('lode-2','lode',1.5,-47);
  vein('lode-3','lode',-10,-36,{since:1});
  const node=(form,item,n,gather)=>(id,site,x,z,patch=3)=>put({kind:'pickup',id,...(site?{site}:{}),item,n,form,gather,restock:'period',patch,at:[x,z]});
  const ore=node('ore','amber',3,'采矿'),fruit=node('berry','berry',3,'采摘');
  [[-60,8],[-52,8],[-59,-8],[-50,-3]].forEach(([x,z],i)=>ore('snow-'+i,'snow',x,z));
  [[-22,-34],[-36,-31],[-31,-20],[-21,-25]].forEach(([x,z],i)=>fruit('orchard-'+i,'orchard',x,z));
  ore('scree-0','scree',42,-31);ore('scree-1','scree',33,-22);
  fruit('heath-0','heath',43,31);fruit('heath-1','heath',34,23);
  fruit('copse-0',null,-24,24);
  // Two seams stay within sight of the fire. A lost night is rebuilt from these.
  ore('harvest-0',null,-13,19,4);ore('harvest-1',null,14,-19,4);

  // --- what is fought. A pack keeps to its ground and walks it.
  const pack=(site,type,worth,places,extra={})=>places.forEach(([x,z],i)=>{
    const a=i*2.1+x*.3,r=2.6,turn=k=>[x+Math.cos(a+k)*r,z+Math.sin(a+k)*r];
    // A pack is met alone and in the open, by a hero of the first day too.
    put({kind:'foe',id:site+'-'+type+'-'+i,site,type,worth,drill:{dmgMul:.25},yaw:(i*77)%360,at:[x,z],patrol:[turn(0),turn(2.1),turn(4.2)],...extra});
  });
  pack('lode','shell',6,[[-5,-42],[5,-45],[12.5,-43]]);
  pack('orchard','kind5',3,[[-39,-24],[-34,-37],[-28,-34],[-26,-38],[-38,-30]]);
  pack('snow','kind6',4,[[-55,11],[-50,-9],[-51,2],[-53,7]]);
  pack('scree','kind5',3,[[40,-22],[34,-31],[43,-27]]);
  pack('scree','shell',6,[[36,-34]],{since:1});
  pack('heath','kind6',4,[[46,27],[41,35],[44,32]]);
  pack('heath','kind5',3,[[43,28],[47,31]],{since:1});
  s.foeLoot.poacher='embers';
  pack('poachers','poacher',5,[[-43,38],[-37,41],[-43,31]],{patrol:null});
  pack('poachers','sapper',6,[[-40,35]],{patrol:null,drill:{hp:-4,dmgMul:.45}});
  for(const p of s.pieces)if(p.patrol===null)delete p.patrol;
  // One worth planning for. The gear that used to lie at the far ends of the
  // map is on its back now, a different piece each time it comes round.
  s.foeKinds.elder={...structuredClone(s.foeKinds.shell),name:'铁背老兽',hp:68,scale:1.45,speed:3.1,poise:11,notice:7,worth:26};
  s.loot.push({id:'elder-pack',entries:[{w:1,item:'ranger',n:1}]});
  for(const [i,key] of ['thicket','gully','hollow'].entries()){
    const [x,z]=dens[key],turn={of:3,on:i};
    put({kind:'foe',id:'elder-'+i,site:'elder-'+i,type:'elder',drill:{dmgMul:.3},yaw:i*120,at:[x,z],turn,loot:['hoard-0','hoard-1','elder-pack'][i],
      patrol:[[x+2.5,z],[x-1.5,z+2],[x-1.5,z-2]]});
    pack('elder-'+i,'kind5',3,[[x+4,z+2],[x-3,z-3.5]],{turn});
  }
  // Two tents make a camp of it from any side. Solid like every other box.
  const tents=[[-41.5,33.2,64],[-36,40.6,160]].map(([x,z,yaw],i)=>{
    const id='poacher-tent-'+i;
    s.pieces.push({kind:'box',id,at:[x,0,z],size:[3.77,2.46,2.91],yaw,ground:true,color:i?'#12695a':'#b64835'});
    return id;
  });
  s.presentation.trails.tents=tents;
}

function land(s) {
  const field=s.pieces.find(p=>p.kind==='terrain'), art=s.presentation.trails;
  field.size=[152,150];field.at=[-4,0,3]; // x -80..72, z -72..78
  // Hills are for walking over and banks for wading out of. Nothing between the roads is a wall.
  field.repose=36;field.asMade=[0,0,17];s.move={maxSlope:58,hillPace:.55};
  const near=(p,list,r=1.2)=>list.some(q=>Math.hypot(p[0]-q[0],p[1]-q[1])<r);
  const lanes=s.line.lanes.flatMap(l=>l.path), posts=[[-6,21],[20,-7],[-4,12],[11,-4]];
  const known=[...Object.values(hub),...lanes,...posts];
  const plaza=p=>Math.hypot(...p)<12.5, ours=p=>plaza(p)||near(p,known);
  field.features=field.features.filter(f=>f.type==='road' ? ours(f.from)&&ours(f.to)&&
      // The chord from meadow to wood cut the ridge out of the wheel.
      !(near(f.from,[hub.grass])&&near(f.to,[hub.wood]))
    : f.type==='dig' ? f.at[0]===-42 : ours(f.at));
  const hill=(x,z,h,r,edge=5)=>({type:'plateau',at:[x,z],h,r,edge,wobble:.14});
  const hills=[];
  // The rim, then a hill in every gap: what is ahead reads as one place.
  for(let i=0;i<13;i++)hills.push(hill(-81+i*13,-75,9+i*7%6,12,8),hill(-81+i*13,81,8+i*5%7,11,8));
  for(let i=0;i<12;i++)hills.push(hill(-83,-70+i*13.5,9+i*5%7,11,8),hill(75,-70+i*13.5,8+i*7%6,12,8));
  for(const h of [[-64,58,13,17],[-64,-52,12,16],[60,-58,12,14],[56,52,13,15],[-20,63,9,10],[-8,-66,11,10],
    [-15,46,7,6],[-53,24,9,6],[-37,14,5,5],[-61,-23,9,7],[-17,-45,7,5.5],[8,-55,9,5],[30,-42,6,5],
    [47,-14,7,6],[32,-12,5,4.5],[47,14,7,6],[33,12,5,4.5],[33,46,7,6],[11,55,7,6],[-14,-23,4,4]])hills.push(hill(...h));
  const f=field.features;
  f.unshift(...hills);
  const flat=([x,z],h,r)=>f.push(hill(x,z,h,r,4.5),{type:'flat',at:[x,z],h,r:r*.6,edge:2});
  flat(ring.scree,2,11);flat(ring.heath,3,11);
  flat(dens.thicket,3,9);flat(dens.gully,1,9);flat(dens.hollow,1,9);
  const at={...hub,...ring,...dens,...outposts};
  const road=(line,w=5.2)=>line.split(' ').forEach((id,i,ids)=>{if(i)f.push({type:'road',from:at[ids[i-1]],to:at[id],w,edge:3.4});});
  road('northCamp wood');road('grass mine bridgeCamp scree westCamp heath woodCamp northCamp');
  road('camp ridge');road('south scree');road('fork heath');
  road('wood thicket',4.4);road('scree gully',4.4);road('grass hollow',4.4);
  road('north northPost',4.4);road('west westPost',4.4);road('pass bridgePost',4.4);road('watch woodPost',4.4);
  // The four approaches last: the army's ground is exactly as it was.
  const army=f.filter(r=>r.type==='road'&&r.w>=5.6&&r.edge===2.9);
  field.features=[...f.filter(r=>!army.includes(r)),...army];

  // --- growth. Nothing on a path, on a doorstep or past the edge.
  const paths=field.features.filter(r=>r.type==='road');
  const off=(p,x,z)=>{
    const [a,b]=p.from,dx=p.to[0]-a,dz=p.to[1]-b,t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
    return Math.hypot(x-a-t*dx,z-b-t*dz);
  };
  const spots=[...Object.values(ring),...Object.values(dens),...Object.values(outposts),[-37,34],[-58,2],[-29,-29]];
  const clear=(x,z,gap=3.9)=>x>-78 && x<70 && z>-70 && z<76 && !paths.some(p=>off(p,x,z)<gap) && !near([x,z],spots,6.5);
  s.pieces=s.pieces.filter(p=>{
    if(p.kind==='tree'||p.kind==='rock')return Math.hypot(p.at[0],p.at[2])<23 || clear(p.at[0],p.at[2],3.1);
    if(p.kind==='water')return p.id!=='salt-inlet';
    return !(p.kind==='box' && /^(pier$|wall-step-|fort-walk$)/.test(p.id));
  });
  let seed=91,n=0;
  const pick=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  // Woods on the hills between the places, and along the skyline.
  for(const [cx,cz,count] of [[-15,46,5],[-20,63,6],[-53,24,4],[-61,-23,5],[-17,-45,4],[8,-56,4],[31,-43,4],[47,-14,4],
    [47,14,4],[34,46,5],[11,56,4],[-64,56,9],[-64,-50,8],[58,-56,8],[55,51,8],[-72,14,5],[-73,-12,4],[62,-26,5],[63,28,5],[-8,-65,5],[-42,-63,5],[-40,66,5]])
    for(let i=0;i<count;i++){
      const x=cx+pick()*15-7.5,z=cz+pick()*15-7.5;
      if(!clear(x,z))continue;
      const tree=pick()<.8;
      s.pieces.push({kind:tree?'tree':'rock',id:'rim-'+n++,at:[x,0,z],ground:true,...(tree?{h:3.4+pick()*4}:{yaw:pick()*360})});
    }
  const watch=s.waves.watch;
  watch.chart=[-4,3,152];
  art.structures=art.structures.filter(id=>s.pieces.some(p=>p.id===id));
  art.frontier={pines:[-68,10]};
  delete art.seal;
}
