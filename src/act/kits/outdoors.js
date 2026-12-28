// What there is to do by day outside the walls (wilds.js): seams to chip, fruit to pick, packs, a poachers' camp, a big
// one with a price on it, and tonight's army waiting by its roads. The level says where (kits/site.js); how each fights
// out here is the same anywhere.
//
// How each fights out here. They see well ahead and hear a run, follow a good way, answer a blow together, and each
// closes in by its own trick: a step aside beats a leap, a wall or a roll beats a shot, a back is open.
const MANNERS=()=>({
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
  });
/** as: { roll, fly, heavy } the level's own kinds that fight that way (a kind left out has no manner of its own). */
export function manners({roll='kind5',fly='kind6',heavy='shell'}={}) {
  const as={kind5:roll,kind6:fly,shell:heavy}, out={};
  for(const [k,m] of Object.entries(MANNERS()))if(!(k in as))out[k]=m;else if(as[k])out[as[k]]=m;
  return out;
}
/** Each one beaten there by day is one fewer of tonight's. at: { lane: [x, z] }. */
export const vanguard=(at)=>({share:.36,most:4,purse:8,ease:.27,behind:['engine','shooter','mortar'],at});

/** Those that can be won over and stand their ground fight with the element they will fight for you with. */
export function bites(s, fierce) {
  const bite={dmg:2,knock:3,poise:1,windup:.36,active:.12,recover:.5,lunge:3.4,reach:1.9,arc:100,swing:'r2l',anim:'Sword_Regular_A'};
  for(const [id,notice,dmg] of fierce){
    Object.assign(s.foeKinds[id],{voice:'beast',keep:4.5,cooldown:[1.3,2.1],attacks:[bite],
      shot:{dmg,knock:3,poise:1,windup:.7,recover:.5,speed:15,grav:0,r:12,look:id}});
    s.pieces.find(p=>p.id==='wild-'+id).notice=notice;
  }
}
export function poacher(s) {
  s.foeKinds.poacher={ base:'archer', name:'盗猎弓手', hp:6, speed:2.2, notice:13, keep:6,
    look:{ weapon:'bow', color:'#ac533f' }, cooldown:[1.35,1.8],
    shot:{ dmg:2, knock:3, poise:1, windup:.95, recover:.6, speed:16, grav:17, bolt:true } };
}
/** One worth planning for. */
export function elder(s, of='shell') {
  s.foeKinds.elder={...structuredClone(s.foeKinds[of]),name:'铁背老兽',hp:68,scale:1.45,speed:3.1,poise:11,notice:7,worth:26};
}

/** What puts things down out there. Every patch moves a little each day, a pack keeps to its ground and walks it. */
export function planter(s) {
  const put=p=>s.pieces.push({ground:true,...p,at:[p.at[0],0,p.at[1]]});
  const vein=(id,site,x,z,extra)=>put({kind:'pickup',id,site,name:'金脉',form:'gold',gather:'凿金',gold:2,hits:4,last:2,restock:'period',patch:2.4,at:[x,z],...extra});
  const node=(form,item,n,gather)=>(id,site,x,z,patch=3)=>put({kind:'pickup',id,...(site?{site}:{}),item,n,form,gather,restock:'period',patch,at:[x,z]});
  const pack=(site,type,worth,places,extra={})=>places.forEach(([x,z],i)=>{
    const a=i*2.1+x*.3,r=2.6,turn=k=>[x+Math.cos(a+k)*r,z+Math.sin(a+k)*r];
    // A pack is met alone and in the open, by a hero of the first day too.
    put({kind:'foe',id:site+'-'+type+'-'+i,site,type,worth,drill:{dmgMul:.25},yaw:(i*77)%360,at:[x,z],patrol:[turn(0),turn(2.1),turn(4.2)],...extra});
  });
  const ore=node('ore','amber',3,'采矿'), fruit=node('berry','berry',3,'采摘');
  return {put,vein,ore,fruit,pack};
}

const TENT=[3.77,2.46,2.91];
// What each kind of country is good for by day. A plan's places keep their own names; what is said here is what for.
const COUNTRY={
  ore:{kind:'gold',what:'金脉',seams:3,ore:1,pack:['heavy',6,3]},
  snow:{kind:'gather',what:'晶脉',ore:4,pack:['fly',4,4]},
  grass:{kind:'gather',what:'果丛',fruit:4,pack:['roll',3,5]},
  grove:{kind:'camp',what:'盗猎营',fruit:1,camp:true,purse:12},
  rock:{kind:'hunt',what:'兽群',ore:2,pack:['heavy',6,2],also:['roll',3,2]},
  ruins:{kind:'hunt',what:'兽群',ore:1,pack:['heavy',6,2],also:['fly',4,2]},
};
const OTHER={kind:'gather',what:'果丛',fruit:2,ore:1,pack:['roll',3,3]};

/** The whole day outside, on any planned map (site: kits/site.js). as: { roll, fly, heavy } who runs in packs here. */
export function roam(s, site, as) {
  const {polar,heading,distance}=site.tools, w=s.wilds={sites:[],foe:manners(as)}, {home}=site;
  s.pieces=s.pieces.filter(p=>!(p.kind==='pickup' || p.kind==='chest' || p.kind==='foe' && !p.pet));
  const {put,vein,ore,fruit,pack}=planter(s), run=k=>as[k]||as.roll||as.fly||as.heavy, tents=[];
  const where={ore:[],fruit:[]};
  poacher(s);elder(s,as.heavy);
  (s.foeLoot ||= {}).poacher='embers';
  s.loot.push(...[['hoard-0','axe'],['hoard-1','vest'],['elder-pack','ranger']].map(([id,item])=>({id,entries:[{w:1,item,n:1}]})));
  for(const [i,z] of site.places.entries()){
    const c=COUNTRY[z.cover]||OTHER, id='place-'+i, out=heading(home,z.at), r=Math.max(7,z.radius);
    w.sites.push({id,name:z.name+' · '+c.what,kind:c.kind,at:[...z.at],...(c.purse?{purse:c.purse}:{})});
    // Those that can be won over live at the far end: near enough to be met, far enough from the pack to be left alone.
    const lair=polar(z.at,out,r*.85);
    for(const p of s.pieces)if(p.pet&&distance([p.at[0],p.at[2]],z.at)<4){p.at=[lair[0],0,lair[1]];site.clear(lair,2.4);}
    const round=(n,from,to,d)=>Array.from({length:n},(_,j)=>polar(z.at,out+(n>1?from+(to-from)*j/(n-1):from),d));
    const flank=(n,d)=>Array.from({length:n},(_,j)=>polar(z.at,out+(j%2?1:-1)*(1.15+Math.floor(j/2)*.75),d));
    const things=flank((c.seams||0)+(c.ore||0)+(c.fruit||0),r*.88);
    things.forEach((p,j)=>{
      site.clear(p,2.2);
      if(j<(c.seams||0))vein(id+'-vein-'+j,id,...p,j===2?{since:1}:{});
      else if(j<(c.seams||0)+(c.ore||0)){ore(id+'-ore-'+j,id,...p,2.4);where.ore.push(z.name);}
      else{fruit(id+'-fruit-'+j,id,...p,2.4);where.fruit.push(z.name);}
    });
    for(const [k,[who,worth,n]] of [c.pack,c.also].filter(Boolean).entries()){
      // Round the near half of the place, drawn in toward its middle where the path comes from home.
      const at=Array.from({length:n},(_,j)=>{
        const a=n>1?1.35+(Math.PI*2-2.7)*j/(n-1):Math.PI, d=(r*(k?.2:.62)+n*.4)*(1+.6*Math.min(0,Math.cos(a)));
        return polar(z.at,out+a,d);
      });
      at.forEach(p=>site.clear(p,2.2));
      pack(id,run(who),worth,at,k?{since:1}:{});
    }
    if(c.camp){
      const at=round(3,Math.PI-.9,Math.PI+.9,r*.5), [ax]=round(1,Math.PI,0,r*.25);
      [...at,ax].forEach(p=>site.clear(p,2.2));
      pack(id,'poacher',5,at,{patrol:null});
      if(s.foeKinds.sapper)pack(id,'sapper',6,[ax],{patrol:null,drill:{hp:-4,dmgMul:.45}});
      for(const [j,p] of round(2,-.7,.7,r*.45).entries()){
        site.clear(p,3);
        const tent='poacher-tent-'+tents.length;
        s.pieces.push({kind:'box',id:tent,at:[p[0],0,p[1]],size:[...TENT],yaw:Math.round((heading(p,z.at)*180/Math.PI+360)%360),ground:true,color:j?'#12695a':'#b64835'});
        tents.push(tent);
      }
    }
  }
  site.ring();
  // Two grounds of their own between the planned places, so that a day has more than one way round.
  const known=[...site.places.map(z=>z.at),...site.lanes.map(l=>l.path[0])], ring=[32,36,40,44,48,52,56];
  for(const [id,name,h,plan] of [
    ['scree','乱石坡',2,(at,id)=>{ore('scree-0',id,...polar(at,.4,6),2.4);ore('scree-1',id,...polar(at,3.4,6),2.4);
      pack(id,run('roll'),3,[polar(at,1.6,5),polar(at,4.8,5),polar(at,5.7,7)]);pack(id,run('heavy'),6,[polar(at,2.4,3)],{since:1});}],
    ['heath','风草甸',3,(at,id)=>{fruit('heath-0',id,...polar(at,.4,6),2.4);fruit('heath-1',id,...polar(at,3.4,6),2.4);
      pack(id,run('fly'),4,[polar(at,1.6,5),polar(at,4.8,5),polar(at,5.7,7)]);pack(id,run('roll'),3,[polar(at,2.4,3),polar(at,3,7)],{since:1});}],
  ]){
    const at=[9,7,6].map(r=>site.spot(r,{rings:ring,road:1,best:site.apart(known)})).find(Boolean);
    if(!at)continue;
    known.push(at);
    site.clearing(at,8,h,2);
    w.sites.push({id,name,kind:'hunt',at});
    plan(at,id);
  }
  // One worth planning for, on a different ground each day of three. What it carries changes with it.
  const dens=[0,1,2].map(()=>{const at=[7,5].map(r=>site.spot(r,{rings:[48,54,60,66],edge:13,best:site.apart(known)})).find(Boolean);if(at)known.push(at);return at;}).filter(Boolean);
  for(const [i,at] of dens.entries()){
    const id='elder-'+i, turn=dens.length>1?{of:dens.length,on:i}:undefined, more=turn?{turn}:{}, [x,z]=at;
    site.clearing(at,7,1+i,1);
    w.sites.push({id,name:'悬赏 · '+s.foeKinds.elder.name,kind:'bounty',at,...more});
    put({kind:'foe',id,site:id,type:'elder',drill:{dmgMul:.3},yaw:i*120,at,...more,loot:['hoard-0','hoard-1','elder-pack'][i],patrol:[[x+2.5,z],[x-1.5,z+2],[x-1.5,z-2]]});
    pack(id,run('roll'),3,[[x+4,z+2],[x-3,z-3.5]],more);
  }
  // Tonight's army waits by its own roads, off the road itself: its camp is met by going to look for it.
  const at={};
  for(const l of site.lanes){
    const mouth=l.path[0], p=[5,4].map(r=>site.spot(r,{from:mouth,rings:[18,20,23,26],road:4,edge:12,best:q=>Math.min(distance(q,home),66)})).find(Boolean);
    if(p){at[l.id]=p;site.clearing(p,5,site.mouthOf(site.lanes.indexOf(l))?.h??2,1);}
  }
  if(Object.keys(at).length)w.front=vanguard(at);
  // Two seams stay within sight of the fire. A lost night is rebuilt from these.
  const near=[];
  for(const [i,make] of [ore,ore,fruit].entries()){
    const p=site.spot(2.5,{rings:[21,24,27],best:site.apart(near)});
    if(!p)continue;
    near.push(p);site.clear(p,2.5);make('harvest-'+i,null,...p,2.4);
  }
  return {tents,where:{ore:[...new Set(where.ore)],fruit:[...new Set(where.fruit)]}};
}
