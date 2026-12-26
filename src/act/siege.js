// Squads belong to a single wave and entrance. Steering still goes through
// the crowd, and the front rank cannot drag a stunned follower through cover.
import {createOrders} from './tactics.js';
import {edgeDistance,footOf} from './place.js';
import {planOf,aimsOf,rankIn} from './jobs.js';
import {activeFoe as up, activeActor} from './react.js';
const dist=(p,q)=>Math.hypot(p[0]-q[0],p[2]-q[2]);
const facing=(p,q)=>Math.atan2(q[0]-p[0],q[2]-p[2]);
const gap=(p,t)=>t.def.span ? edgeDistance(p,t.at,t.def.span,t.yaw) : dist(p,t.at)-footOf(t.def);

// Sample the live attack, including contact with a building. Positive
// stroke means extension, negative means preparation. No second hit clock.
export function soldierPose(f,now,out={}) {
  const a=f.ch.anim.fight;
  const smooth=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));
  const wind=t=>t<.72?-smooth(t/.72):-1+1.82*smooth((t-.72)/.28);
  const since=now-(f.lastBreach ?? -Infinity);
  let stroke=0;
  if(a?.pose==='swing' || a?.pose==='heavy'){
    const u=a.u || 0;
    stroke=a.phase==='windup'?wind(u):a.phase==='active'?.82+.18*smooth(u/.45):
      1-smooth(u/.88)-.06*Math.sin(Math.PI*u);
  }else if(since<.3)stroke=1-smooth(since/.3);
  else if(f.gnawT>.3)stroke=wind((f.gnawT-.3)/.7);
  const shot=now-(f.lastSalvo ?? -Infinity);
  out.stroke=stroke;
  out.kick=shot<.05?smooth(shot/.05):1-smooth((shot-.05)/.32);
  out.load=f.siegeDraw || 0;
  out.charge=f.charge?smooth(1+f.charge.t/.65):0;
  out.shield=f.shieldT>0 || f.act?.kind==='stagger';
  out.screen=!!f.screening && !out.shield && !f.freeze;
  const signal=now-(f.raisedAt ?? -Infinity), held=f.casting?.t>0?f.castFor || .95:.95;
  out.signal=signal>=0 && signal<held?Math.sin(Math.PI*signal/held):0;
  if(f.squadRole==='mortar'){const s=now-(f.threwAt ?? -Infinity);out.stroke=s<.14?smooth(s/.14):s<.5?1:Math.max(-.9*(f.siegeDraw || 0),1-(s-.5)/1.2);}
  out.role=f.squadRole;out.inspired=!!f.inspired;
  return out;
}

export function createSiege({cfg,walkers,level,combat,guard,put,events,hurt}) {
  cfg={reach:3.5,...cfg};
  const groups=new Map(),members=new Map(),pending=[];
  const byId=new Map(level.foes.map(e=>[e.id,e]));
  // What each wave is out for, and so what each soldier of it goes for first (jobs.js).
  const waveNos=[...new Set(level.foes.filter(e=>e.wave!=null).map(e=>e.wave))].sort((a,b)=>a-b);
  const aims=f=>{
    const u=members.get(f);if(!u)return null;
    if(u.aims===undefined)u.aims=aimsOf(planOf(cfg.plans,level.cycle,waveNos.indexOf(byId.get(f.id)?.wave)),f.squadRole);
    return u.aims;
  };
  const want=(f,t)=>rankIn(aims(f),t,guard);
  const LEAN=2.6; // m further off a thing may be, for each place it stands earlier in the list
  for(const f of walkers) {
    const e=byId.get(f.id), key=[e.wave,e.lane,e.from].join('/');
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(f);
  }
  for(const group of groups.values()) {
    const captain=group.find(f=>f.def.boss) || group.find(f=>f.def.rank==='captain') || group[0];
    const front=group.find(f=>f.def.rank==='shield') || captain;
    const rest=group.filter(f=>f!==front && !f.def.bursts);
    for(const [i,f] of [front,...rest].entries()) {
      f.squadRole=f.def.rank || (i===0?'captain':i===rest.length?'archer':i%2?'breach':'flank');
      f.squadLead=captain.id;
      f.siegeDraw=0;
      members.set(f,{captain,front,index:i,cool:0,group,call:0});
    }
  }
  const orders=cfg.tactics && createOrders({cfg:cfg.tactics,groups,members,combat,guard,put,level,events,want:cfg.plans && want});
  // A stone-thrower stands off beyond the towers and breaks the camp from there. Those who came with it stand round it
  // until the fire is out, go for whoever comes near, and storm the camp only when it is lost.
  const mortarOf=u=>cfg.mortar && u.group.find(g=>g.squadRole==='mortar' && up(g));
  const ours=()=>[combat.hero,...combat.allies].filter(activeActor);
  function lobbed(f,u){
    const M=cfg.mortar,p=f.ch.feet;
    u.shots=(u.shots || 0)+1;
    // With a plan: the first on its list that it can reach, and every third stone at the next, so that the rest of the
    // camp is not safe either. Without: the fire, and every third stone at what stands nearest.
    let t=guard,best=M.range+1;
    const list=aims(f);
    if(list){
      const all=[guard,...put().filter(b=>b.hp>0 && b.collider),...ours()];
      const by=list.map(id=>all.filter(b=>rankIn([id],b,guard)===0).map(b=>[b,dist(p,b.ch?.feet || b.at)])
        .filter(([b,d])=>d>M.near && d<=M.range+(b===guard?3:0)).sort((a,b)=>a[1]-b[1])[0]?.[0]).filter(Boolean);
      t=by[u.shots%3===0 && by.length>1?1:0] || guard;
    }else if(u.shots%3===0)for(const b of put()){
      const d=dist(p,b.at);
      if(b.hp>0 && b.collider && !b.def.recipes && d<best && d>M.near)if(b.def.shoots || best===M.range+1){best=d;t=b;}
    }
    // Whoever stands still near it draws a stone too.
    const bold=!t.ch && u.shots%2===0 && want(f,combat.hero)<=want(f,t)+(list?0:99) && ours().find(a=>{const d=dist(p,a.ch.feet);return d>M.near && d<M.range*.6 && Math.hypot(a.ch.vel?.[0] || 0,a.ch.vel?.[2] || 0)<1;});
    const to=bold?bold.ch.feet:t.ch?.feet || t.at,a=f.rand()*Math.PI*2,off=M.scatter*Math.sqrt(f.rand());
    const x=to[0]+Math.sin(a)*off,z=to[2]+Math.cos(a)*off;
    f.threwAt=combat.time;
    combat.lob({from:f,origin:[p[0],p[1]+f.ch.T.height+.9,p[2]],at:[x,level.groundAt(x,z) ?? to[1],z],secs:M.flight,r:M.r,
      blow:{dmg:M.hit,poise:4,knock:6},land:at=>smash(at,M.r,M.works,f,M.hearth)});
    events.push({type:'mortar',by:f.id,to:t===guard?'guard':t.id,at:[...p]});
  }
  function smash(at,r,dmg,f,hearth=dmg){
    for(const b of [...put()])if(b.hp>0 && b.collider && gap(at,b)<r)hurt(b,dmg*(f.dmgMul || 1),f);
    if(guard.hp>0 && dist(at,guard.at)<r+(guard.r || 2)*.6)hurt(guard,hearth*(f.dmgMul || 1),f);
  }
  combat.onQuake=(at,r,dmg,f)=>smash(at,r,dmg,f);
  combat.worksNear=(p,r)=>put().some(b=>b.hp>0 && b.collider && gap(p,b)<r-.4) || dist(p,guard.at)<r+.6;
  function bombard(f,u,dt,go,speed){
    const M=cfg.mortar,p=f.ch.feet,d=dist(p,guard.at);
    if(!u.set && d>M.range){advanceLane(f);
      while(f.li<f.lane.path.length && Math.hypot(f.lane.path[f.li][0]-p[0],f.lane.path[f.li][1]-p[2])<2)f.li++;
      const n=f.lane.path[f.li];return go(n?[n[0]-p[0],n[1]-p[2]]:[guard.at[0]-p[0],guard.at[2]-p[2]],{speedCap:speed});}
    if(!u.set){u.set=combat.time;u.next=combat.time+M.setup;f.steadfast=true;events.push({type:'mortar-set',by:f.id,at:[...p],text:f.name+'架好了 · 出营端掉它'});}
    f.siegeDraw=Math.max(0,Math.min(1,1-(u.next-combat.time)/M.draw));
    if(combat.time>=u.next){lobbed(f,u);u.next=combat.time+M.every;f.siegeDraw=0;}
    return {move:[0,0],face:facing(p,guard.at)};
  }
  function escort(f,u,m,go,speed,heroDist){
    const M=cfg.mortar,p=f.ch.feet,c=m.ch.feet;
    advanceLane(f); // it did not walk the road by its marks: when the engine is lost it goes on from here, not back to them
    const near=ours().map(a=>[a,dist(c,a.ch.feet),dist(p,a.ch.feet)]).filter(([,d])=>d<M.sally).sort((a,b)=>a[2]-b[2])[0];
    if(near){
      if(!u.warned){u.warned=true;events.push({type:'guards-out',by:f.id,at:[...p]});}
      if(gunOf(f))return null;                                   // a bowman shoots from where it is
      if(near[0]===combat.hero)return heroDist<cfg.reach?undefined:go([near[0].ch.feet[0]-p[0],near[0].ch.feet[2]-p[2]],{speedCap:speed*1.15});
      return near[2]<2?{engage:near[0]}:go([near[0].ch.feet[0]-p[0],near[0].ch.feet[2]-p[2]],{speedCap:speed*1.15});
    }
    u.warned=false;
    const row=u.group.filter(g=>g!==m && up(g) && g.squadRole!=='rider'),i=Math.max(0,row.indexOf(f)),yaw=facing(c,guard.at);
    const side=yaw+(i?Math.ceil(i/2)*(i%2?1:-1)*.85:0),r=M.post+(f.squadRole==='archer'?-1.4:0);
    const post=[c[0]+Math.sin(side)*r,c[1],c[2]+Math.cos(side)*r];
    if(dist(p,post)>1.3)return go([post[0]-p[0],post[2]-p[2]],{speedCap:Math.max(speed,m.def.speed)});
    return {move:[0,0],face:side};
  }
  // A column does not walk into the towers one by one: it draws up just out of their reach, and goes in together.
  const musters=new Map();
  function muster(f,u){
    const G=cfg.tactics?.gather;
    if(!G || f.def.bursts || f.def.boss || f.squadRole==='mortar')return null;
    let s=musters.get(u.group);if(!s)musters.set(u.group,s={t:0,done:u.group.length<3});
    if(s.done)return null;
    const p=f.ch.feet,live=u.group.filter(up);
    const exposed=q=>dist(q,guard.at)<G.at || put().some(b=>b.def.shoots && b.hp>0 && !b.def.shoots.lob && dist(q,b.at)<b.def.shoots.r+1.6);
    const reached=g=>exposed(g.ch.feet) || s.t && dist(g.ch.feet,s.at)<G.spread;
    if(!s.t){if(!exposed(p))return null;s.t=combat.time;s.at=[...p];}
    if(live.length<2 || combat.time-s.t>G.wait || live.every(reached) || live.some(g=>combat.time-(g.struckT ?? -99)<1 || g.hp<g.hpMax && dist(g.ch.feet,combat.hero.ch.feet)<9)){
      s.done=true;
      if(u.captain && fit(u.captain))u.captain.raisedAt=combat.time;
      events.push({type:'storm',by:f.id,at:[...p]});
      return null;
    }
    return exposed(p) || dist(p,s.at)<2.2?{move:[0,0],face:facing(p,guard.at)}:null;
  }
  // Broken and with another column close behind: fall back on it and come again with it, once.
  function regroup(f,u,go,speed,heroDist){
    const G=cfg.tactics?.gather;
    if(!G || f.def.boss || u.group.length<4 || f.squadRole==='mortar')return null;
    const s=musters.get(u.group);if(!s?.done)return null;
    const p=f.ch.feet;
    if(!s.back){
      if(s.tried || u.group.filter(up).length>Math.ceil(u.group.length*.4))return null;
      s.tried=true;
      const next=[...members.keys()].find(g=>up(g) && !u.group.includes(g) && dist(g.ch.feet,guard.at)>dist(p,guard.at)+6 && dist(g.ch.feet,p)<22);
      if(!next)return null;
      s.back={to:next,until:combat.time+7};
      events.push({type:'fall-back',by:f.id,at:[...p]});
    }
    if(!up(s.back.to) || combat.time>s.back.until || dist(p,s.back.to.ch.feet)<4){s.back.until=0;return null;}
    if(heroDist<2.4)return null;
    const q=s.back.to.ch.feet;
    return go([q[0]-p[0],q[2]-p[2]],{speedCap:speed*1.12});
  }
  // A stone of ours on its way: whoever is quick enough steps out from under it. An engine cannot.
  function duck(f,go,speed){
    if(f.def.steadfast || f.charge)return null;
    const p=f.ch.feet;
    for(const m of combat.marks || []){
      if(!m.ours || m.blow.delay-m.t<.55+.5*((members.get(f)?.index || 0)%3)/2)continue;
      const d=dist(p,m.at);
      if(d<m.r+.5)return go(d>.1?[p[0]-m.at[0],p[2]-m.at[2]]:[1,0],{speedCap:speed*1.2});
    }
    return null;
  }
  // A mounted charge or a player can pass several waypoints without
  // touching any of their small arrival circles. Rejoin downstream.
  function advanceLane(f){
    const path=f.lane.path,[x,,z]=f.ch.feet;
    let best=Infinity,index=f.li;
    for(let j=Math.max(1,f.li);j<path.length;j++){
      const [u,v]=path[j-1],a=path[j][0]-u,b=path[j][1]-v;
      const t=Math.min(1,Math.max(0,((x-u)*a+(z-v)*b)/(a*a+b*b || 1)));
      const d=Math.hypot(x-u-t*a,z-v-t*b);
      if(d<=best){best=d;index=j+(t===1?1:0);}
    }
    f.li=index;
  }
  function march(f,go,speed) {
    const unit=members.get(f);
    if(!unit || !unit.index || !up(unit.front))return;
    // A shield escorting the captain can no longer be the captain's
    // march target. Leave an independently ordered file to its own route.
    if(orders?.get(unit.front))return;
    const leader=unit.front, p=f.ch.feet, q=leader.ch.feet;
    // Someone who overtook the first file keeps pressing forward.
    if(unit.slot && (f.li>leader.li || dist(p,guard.at)+1<dist(q,guard.at)))return;
    if(dist(q,guard.at)<12 || dist(q,p)>12 || dist(p,guard.at)<11)return;
    const mark=leader.lane.path[leader.li];
    const end=mark?[mark[0],q[1],mark[1]]:guard.at;
    const yaw=facing(q,end), x=Math.sin(yaw), z=Math.cos(yaw);
    const rank=Math.ceil(unit.index/2), wing=unit.slot?.wing ?? (f.squadRole==='captain'?0:(unit.index%2?1:-1)*(1+.28*rank));
    const back=unit.slot?.back ?? (rank*1.72+(f.squadRole==='archer'?1.6:0));
    const goal=[q[0]-x*back+z*wing,q[1],q[2]-z*back-x*wing];
    // Stay on the current leg when the column disbands at a bend.
    f.li=Math.max(f.li,leader.li);
    const d=dist(p,goal);
    if(d<.52)return {move:[0,0],face:yaw};
    return go([goal[0]-p[0],goal[2]-p[2]],{speedCap:Math.min(speed,leader.def.speed*boost(leader)*(d<1.4?.69:d>3?1.3:1))});
  }

  const fit=f=>up(f) && !f.asleep && !f.dazed && !f.freeze &&
    !['stagger','parried','yanked'].includes(f.act?.kind);
  // Morale is local to the standard. Check the source every tick: a
  // broken formation loses the benefit even during a running pulse.
  function boost(f) {
    const lead=members.get(f)?.captain, r=cfg.rally;
    return r && lead && fit(lead) && lead.callUntil>combat.time &&
      dist(f.ch.feet,lead.ch.feet)<r.radius ? r.speed : 1;
  }
  function rally(f,u) {
    if(!cfg.rally || !f.def.rank || f!==u.captain || f.squadRole!=='captain' || combat.time<u.call || !fit(f))return;
    const to=u.group.filter(g=>g!==f && up(g) && dist(f.ch.feet,g.ch.feet)<cfg.rally.radius);
    if(!to.length)return;
    f.raisedAt=combat.time;
    u.call=combat.time+cfg.rally.every;
    f.callUntil=combat.time+cfg.rally.secs;
    events.push({type:'rally',by:f.id,to:to.map(g=>g.id),at:[...f.ch.feet]});
  }

  // Commit to a straight line after showing the lance. Use the ordinary
  // driven controller (terrain, crates, walls), never a position jump.
  function charge(f,u,dt,order,objective) {
    const c=cfg.charge, p=f.ch.feet;
    if(!c || f.squadRole!=='rider')return;
    if(!fit(f) || f.slowT>0) { f.charge=null; return; }
    if(!f.charge && combat.time>=u.cool && (!order || order.guard)) {
      const next=f.lane.path[f.li];
      const goal=next && f.li ? [next[0],p[1],next[1]] : guard.at;
      const heavyFirst=cfg.charge.impact && !order && !objective && put().filter(b=>b.hp>0 && b.collider && b.def.shoots && want(f,b)<want(f,combat.hero) && dist(p,b.at)<c.range)
        .sort((x,y)=>dist(p,x.at)-dist(p,y.at))[0];
      if(heavyFirst)objective=heavyFirst;
      const aim=want(f,guard)>=want(f,combat.hero) && [combat.hero,...combat.allies].find(t=>activeActor(t) && dist(p,t.ch.feet)<c.range &&
        combat.clearLine(f,t));
      const q=objective?.at || (aim ? aim.ch.feet : goal);
      const d=dist(p,q);
      if(order || (d>5 && d<c.range && dist(p,guard.at)<c.range+9)) {
        f.charge={yaw:order?.yaw ?? facing(p,q),t:-c.windup,left:order?c.range:Math.min(c.range,d+1),last:[...p]};
        u.cool=combat.time+c.every;
        events.push({type:'lower-lance',by:f.id,at:[...p],yaw:f.charge.yaw});
      }
    }
    const a=f.charge;
    if(!a)return;
    advanceLane(f);
    // Through and out again: a rider who stops among the defenders is dead. It wheels away, and comes back for another run.
    const stop=()=>{
      f.charge=null;
      if(c.wheel && !f.pilot && !order){
        const side=a.yaw+Math.PI+(f.rand()<.5?-1:1)*(.7+.5*f.rand());
        u.wheel={at:[p[0]+Math.sin(side)*c.wheel,p[1],p[2]+Math.cos(side)*c.wheel],until:combat.time+2.4};
      }
      return {move:[0,0],drive:{vel:[0,0],yaw:a.yaw}};
    };
    a.t+=dt;
    if(a.t<=0)return {move:[0,0],drive:{vel:[0,0],yaw:a.yaw}};
    const x=Math.sin(a.yaw),z=Math.cos(a.yaw), v=c.speed;
    const advance=(p[0]-a.last[0])*x+(p[2]-a.last[2])*z;
    a.left-=advance;
    // Only a run-up gives the lance enough momentum to break a structure.
    // The first physical contact ends the charge. A wall protects the tower.
    a.run=(a.run || 0)+Math.max(0,advance);
    if(c.impact && a.run>=2){
      const hit=combat.phys.ray([p[0],p[1]+.72,p[2]],[x,0,z],f.ch.T.radius+.55,f.ch.collider);
      if(hit?.tag==='fort'){
        const wall=hit.id==='guard'?guard:put().find(t=>t.id===hit.id && t.collider);
        if(wall && wall.hp>0){
          hurt(wall,c.impact*(f.dmgMul || 1),f);
          events.push({type:'charge-impact',by:f.id,to:hit.id,at:[...p]});
          return stop();
        }
      }
    }
    a.last=[...p];
    for(const t of [combat.hero,...combat.allies]) {
      if(!activeActor(t) || dist(p,t.ch.feet)>1.05+t.ch.T.radius || Math.abs(t.ch.feet[1]-p[1])>1.45)continue;
      if((t.ch.feet[0]-p[0])*x+(t.ch.feet[2]-p[2])*z<0 || !combat.clearLine(f,t))continue;
      const res=combat.strike(t.id,{dmg:c.damage,knock:8,poise:4},p,f.id);
      events.push({type:'charge-hit',by:f.id,to:t.id,res,at:[...p]});
      return stop();
    }
    if(a.left<=0 || a.t>c.range/v+.24 || a.t>.09 && advance<dt*v*.18)return stop();
    return {move:[x,z],drive:{vel:[x*v,z*v],yaw:a.yaw}};
  }

  function shoot(f,t,actor,u,gun) {
    const p=f.ch.feet, y=p[1]+f.ch.T.height*.85;
    const def=t.def || t;
    const point=actor ? null : [t.at[0],t.at[1]+(def.solid || 1)*.55,t.at[2]];
    const origin=[p[0],y,p[2]];
    const arrow=combat.launch({from:f,origin,point,target:actor?t:null,
      spec:{bolt:true,dmg:gun.hit || 2,poise:1,knock:2,speed:gun.speed || 18,grav:19},
      accepts:v=>v.side==='hero' || v.side==='ally'});
    // The first struck collider owns the hit. A wall can take the shot
    // instead of the aimed tower. A shot that sails over it does no damage.
    arrow.onSolid=shape=>{
      const hit=shape?.id==='guard'?guard:put().find(b=>b.collider && b.id===shape?.id);
      if(hit){
        pending.push({f,t:hit,id:arrow.id,at:arrow.pos,damage:gun.damage});
        u.blocked=0;
      }else if(u.target===t){
        // A rock, slope or building caught the bolt. Change angle and close
        // the range instead of firing from the same blocked position forever.
        u.blocked=(u.blocked || 0)+1;
        if(u.blocked>=2 && !f.pilot){
          // Alternating short sidesteps can trap a carriage behind the
          // same ridge forever. Give navigation a stable destination and
          // close one stretch before trying another shot.
          const target=actor?guard:t;
          u.reposition={target,range:Math.max(2.5,dist(origin,target.at)-gun.range*.27)};
          u.relocate=0;
        }else u.relocate=combat.time+Math.min(2.6,1+.55*u.blocked);
      }
    };
    events.push({type:'salvo',by:f.id,to:t===guard?'guard':t.id,projectile:arrow.id,at:origin});
  }
  function drawShot(f,u,t,gun,dt) {
    if(combat.time<u.cool)return;
    const draw=gun.draw || .64;
    f.siegeDraw+=dt/draw;
    if(f.siegeDraw<1)return;
    shoot(f,t,!!t.ch,u,gun);
    f.lastSalvo=combat.time;
    f.siegeDraw=0;
    const joined=cfg.tactics?.assault && !f.pilot && u.breach===t &&
      u.group.some(g=>g!==f && up(g) && members.get(g)?.breach===t && !g.pilot && dist(g.ch.feet,f.ch.feet)<cfg.tactics.assault.cover);
    u.cool=combat.time+(gun.interval-draw)/(joined?cfg.tactics.assault.burst:1);
  }
  function reachable(f,t) {
    const p=f.ch.feet, ray=[p[0],p[1]+.7,p[2]];
    const delta=t.at.map((x,i)=>x+(i===1?((t.def || t).solid || 1)*.5:0)-ray[i]);
    const len=Math.hypot(...delta);
    const wall=combat.phys.ray(ray,delta.map(x=>x/(len||1)),len,f.ch.collider);
    return !wall || wall.tag==='fort' && wall.id===(t===guard?'guard':t.id);
  }
  const gunOf=f=>f.squadRole==='battery'?cfg.battery:f.squadRole==='archer'?cfg:null;
  // Choose along the view. Projectiles still need to fly the distance, and
  // both kinds of melee still need a clear path to the victim.
  function target(f,yaw,gun) {
    const p=f.ch.feet;
    let best=Infinity, found=null;
    for(const t of [combat.hero,...combat.allies,...put(),guard]){
      const actor=!!t.ch;
      if(actor?!activeActor(t):t!==guard&&!t.collider)continue;
      const q=actor?t.ch.feet:t.at,d=dist(p,q);
      const limit=gun?gun.range:actor?(f.def.attacks?.[0]?.reach || 2)+t.ch.T.radius:0;
      if(gun || actor){
        if(d>limit)continue;
      }else if((t===guard ? d>(guard.r || 2.5)+.5 : gap(p,t)>f.ch.T.radius+.78) ||
        Math.abs(p[1]-q[1])>1.65 || !reachable(f,t))continue;
      const cos=Math.cos(facing(p,q)-yaw);
      if(cos<(gun && d>3?.91:.43))continue;
      const score=(1-cos)*(gun?26:3)+d/(limit || 3);
      if(score<best){found=t;best=score;}
    }
    return found;
  }
  function meleeBlocker(f) {
    if(!f.def.rank || !f.def.attacks?.length || !f.def.cooldown)return;
    return combat.allies.find(t=>activeActor(t) &&
      dist(f.ch.feet,t.ch.feet)<f.def.attacks[0].reach*.91+t.ch.T.radius && combat.clearLine(f,t));
  }
  // The same crew has to defend its axle under either controller.
  function crewContact(f,heroDist) {
    if(f.squadRole!=='battery' && f.squadRole!=='mortar')return;
    if(combat.hero.hp>0 && (heroDist ?? dist(f.ch.feet,combat.hero.ch.feet))<3.5)return combat.hero;
    return meleeBlocker(f);
  }
  function control(f,dt,speed) {
    const u=members.get(f),it=f.pilot, yaw=it.yaw;
    u.reposition=null;
    advanceLane(f);
    if(it.guard)rally(f,u);
    const rush=charge(f,u,dt,it);
    if(rush)return rush;
    const walk={move:it.move,face:yaw,faceFree:true,speedCap:speed};
    if(crewContact(f)){
      f.siegeDraw=0;
      return it.attack?{...walk,slash:yaw}:walk;
    }
    const gun=gunOf(f);
    // Holding fire locks the carriage only during the actual draw.
    // A crew can roll into cover during cooldown without reloading faster.
    if(!f.siegeDraw && (!it.attack || (gun && combat.time<u.cool)))return walk;
    const t=target(f,yaw,gun);
    if(gun) {
      // Keep a partial draw across controller changes. Unaimed shots
      // land on terrain at range, subject to the same first obstruction.
      const p=f.ch.feet,x=p[0]+Math.sin(yaw)*gun.range,z=p[2]+Math.cos(yaw)*gun.range;
      const mark=t || {at:[x,level.groundAt(x,z) ?? p[1],z],id:null};
      u.target=mark;u.directed=true;
      drawShot(f,u,mark,gun,dt);
      return {move:[0,0],face:facing(p,mark.ch?.feet || mark.at)};
    }
    if(t && !t.ch)return {move:[0,0],face:facing(f.ch.feet,t.at),gnaw:t};
    return {...walk,slash:yaw};
  }
  function act(f,dt,go,speed,heroDist) {
    const u=members.get(f);
    if(!u || f.def.bursts)return;
    rally(f,u);
    const step=duck(f,go,speed);if(step)return step;
    const order=orders?.directive(f,dt);
    if(cfg.mortar && !order){
      if(f.squadRole==='mortar'){
        const at=crewContact(f,heroDist);
        if(at){f.siegeDraw=0;return at===combat.hero?undefined:{engage:at};}
        return bombard(f,u,dt,go,speed);
      }
      const m=!['rider','flank'].includes(f.squadRole) && !f.def.boss && mortarOf(u);
      if(m){u.kept=m;const it=escort(f,u,m,go,speed,heroDist);if(it!==null)return it;}
      else if(u.kept){
        u.kept=null;
        if(!u.group.some(g=>members.get(g).kept))events.push({type:'mortar-lost',by:f.id,at:[...f.ch.feet]});
        const s=musters.get(u.group);if(s)s.done=true;
      }
    }
    if(!order){
      const away=regroup(f,u,go,speed,heroDist);if(away)return away;
      if(heroDist>6 && !f.charge){const line=muster(f,u);if(line)return line;}
      if(u.wheel){
        const p=f.ch.feet;
        if(combat.time<u.wheel.until && dist(p,u.wheel.at)>1.2)return go([u.wheel.at[0]-p[0],u.wheel.at[2]-p[2]],{speedCap:speed*1.15});
        u.wheel=null;
      }
    }
    // Finish a charge already in motion. A staged rider waits for its
    // flank or escort position before starting a new run.
    const objective=order?.target!==guard && cfg.charge?.impact && order?.target;
    const rush=(!order || f.charge || (!order.via && (order.target===guard || objective))) &&
      charge(f,u,dt,null,objective);
    if(rush)return rush;
    const p=f.ch.feet, camp=dist(p,guard.at);
    const heavy=f.squadRole==='battery', gun=gunOf(f);
    if(heroDist<2.7 && activeActor(combat.hero) && !gun)return;
    const blocker=gun?crewContact(f,heroDist):meleeBlocker(f);
    if(blocker){f.siegeDraw=0;return blocker===combat.hero?undefined:{engage:blocker};}
    if(order)advanceLane(f);
    const moveTo=q=>go([q[0]-p[0],q[2]-p[2]],{speedCap:speed});
    if(order?.via && order.advance())return moveTo(order.via);
    if(u.reposition){
      const {target,range}=u.reposition;
      if(!order?.post && (!order?.target || order.target===target) &&
        (target===guard || target.collider) && target.hp>0 && dist(p,target.at)>range)
        return moveTo(target.at);
      u.reposition=null;
    }
    const post=order?.post;
    if(post && dist(p,post)>1.35)return moveTo(post);
    const wait=()=>({move:[0,0],face:facing(p,guard.at)});
    if(post && !gun)return wait();
    let t=order?.target, best=Infinity;
    const joint=!order && u.breach?.hp>0 && (u.breach===guard || u.breach.collider) ? u.breach : null;
    if(joint && gun && dist(p,joint.at)<=gun.range)t=joint;
    // Close behind a shield, then attack from different shoulders. A wall
    // actually in front still absorbs the projectile or stops the advance.
    if(joint && !gun && !f.def.boss){
      const d=dist(p,joint.at), axis=facing(p,joint.at);
      if(d>3.8 && d<14 && heroDist>3.8 && (f.screening || f.squadRole==='breach')){
        const flank=f.screening?-.55:.8;
        const protectedBy=u.group.some(g=>g.screening && up(g) && dist(g.ch.feet,p)<cfg.tactics.assault.cover);
        const rate=f.screening?1.22:protectedBy?1.07:1;
        if(u.following!==joint){u.following=joint;u.approach=combat.time;}
        if(combat.time-u.approach<2.75)
          return go([joint.at[0]-p[0]+Math.cos(axis)*flank,joint.at[2]-p[2]-Math.sin(axis)*flank],
            {face:axis,speedCap:speed*rate});
      }
    }
    if(t && !gun){
      const close=t===guard ? camp<(guard.r || 2.5)+.5 : gap(p,t)<f.ch.T.radius+.78;
      if(close && Math.abs(p[1]-t.at[1])<1.65 && reachable(f,t))
        return {move:[0,0],face:facing(p,t.at),gnaw:t};
      if(order.advance())return moveTo(t.at);
      t=null;
    }
    if(!t)for(const b of put()){
      if(!b.collider || b.manned===false && gap(p,b)>2)continue;
      const d=gap(p,b);
      // A workshop can still be ordered as the primary target and can
      // intercept a bolt, but don't spend a whole wave sniping a farm.
      if(gun && b.def.recipes && d>6)continue;
      // Bowmen look past a plain wall. It takes their bolts all the same.
      if(gun && !heavy && b.def.edge && d>3)continue;
      if(d>(gun?gun.range+1:f.squadRole==='breach'?8:5.5))continue;
      if(!gun && (f.def.flies || f.squadRole==='flank' || f.def.boss) && d>1)continue;
      // A trained crew follows a nearby gun's ranging shot. Neither gun
      // receives an order to shoot out of range or through cover.
      const ranging=heavy && gun.concentrate && b.def.shoots && dist(p,b.at)<=gun.range &&
        u.group.some(g=>g!==f && g.squadRole==='battery' && up(g) &&
          members.get(g)?.target===b && dist(p,g.ch.feet)<12);
      const cost=d-(b===joint?3:0)-(ranging?gun.concentrate:0)-(b.def.span && !gun?2:0)-(b.def.gate && !gun?4:0)-(gun && b.def.shoots?3:0)-(u.target===b?1.5:0)+want(f,b)*LEAN;
      if(cost<best){best=cost;t=b;}
    }
    if(gun) {
      const hero=combat.hero;
      const close=combat.allies?.find(a=>activeActor(a) && dist(p,a.ch.feet)<(heavy?6:gun.range*.72) && combat.clearLine(f,a));
      if(!order?.target && (!joint || t!==joint || heroDist<4)){
        // People before walls, or walls before people: so says the plan. Whoever stands over it is always answered.
        const first=!!aims(f) && (!t || want(f,hero)<want(f,t));
        const fireFirst=!!aims(f) && camp<gun.range && want(f,guard)<Math.min(want(f,hero),t?want(f,t):99);
        if(fireFirst && heroDist>=5)t=guard;
        else if(activeActor(hero) && (heroDist<5 || ((!t || first) && heroDist<gun.range && (!heavy || camp>gun.range) &&
          combat.clearLine(f,hero))))t=hero;
        else if(close && (!t || first || dist(p,close.ch.feet)<4))t=close;
        else if(!t && camp<gun.range)t=guard;
      }
      const at=t?.ch?.feet || t?.at;
      if(t && dist(p,at)<=gun.range) {
        const yaw=facing(p,at);
        if(u.target!==t){
          if(!u.directed && !heavy)f.siegeDraw=0;
          u.target=t;u.blocked=u.relocate=0;
        }
        u.directed=false;
        if(!post && combat.time<u.relocate && dist(p,at)>2.4){
          const side=u.blocked%2?3:-3;
          return go([Math.sin(yaw)*4+Math.cos(yaw)*side,Math.cos(yaw)*4-Math.sin(yaw)*side],{speedCap:speed});
        }
        drawShot(f,u,t,gun,dt);
        if(!post && t===hero && heroDist<(heavy?4:cfg.tactics?.gather?6.5:4) && f.siegeDraw===0)
          return go([-Math.sin(yaw)*3,-Math.cos(yaw)*3],{face:yaw,speedCap:speed*.68});
        return {move:[0,0],face:yaw};
      }
      if(!heavy)f.siegeDraw=0;
      u.target=null;
      if(post)return wait();
      if(order?.target && order.advance())return moveTo(order.target.at);
    }else if(t) {
      u.target=t;
      if(gap(p,t)<f.ch.T.radius+.78 && Math.abs(p[1]-t.at[1])<1.65){
        if(reachable(f,t))
          return {move:[0,0],face:facing(p,t.at),gnaw:t};
      }
      if(!u.since || u.last!==t){u.since=combat.time;u.last=t;}
      if(combat.time-u.since<4)
        return go([t.at[0]-p[0],t.at[2]-p[2]],{speedCap:speed});
    }
    // Break from the column toward a shoulder of the camp. Once committed
    // do not walk back out to a missed lane waypoint or orbit a moving hero.
    if(f.squadRole==='flank' && camp<12 && heroDist>3.5) {
      if(!u.wing){
        const a=facing(guard.at,p)+(u.index%4===2?.81:-.81);
        u.wing=[guard.at[0]+5.6*Math.sin(a),p[1],guard.at[2]+5.6*Math.cos(a)];
        u.turn=combat.time+2.1;
        f.li=f.lane.path.length;
      }
      if(dist(p,u.wing)<1.2 || camp<4.8)u.turn=0;
      if(combat.time<u.turn)return go([u.wing[0]-p[0],u.wing[2]-p[2]],{speedCap:speed});
    }
    if(heroDist>5)return march(f,go,speed);
  }
  function step(){
    orders?.step();
    for(const [f] of members){
      f.inspired=boost(f)>1;
      if(f.charge && (!fit(f) || f.slowT>0))f.charge=null;
    }
    for(const {f,t,id,at,damage} of pending) {
      if(t.hp<=0 || t!==guard && !t.collider)continue;
      hurt(t,damage*(f.dmgMul || 1),f);
      events.push({type:'siege-hit',by:f.id,to:t===guard?'guard':t.id,projectile:id,at});
    }
    pending.length=0;
  }
  const ranks={
    orders,units:[...members.keys()],
    arrange(f,front,index,slot){Object.assign(members.get(f),{front,index,slot});},
    info(f){
      const u=members.get(f);
      if(!u)return null;
      const pinned=!!crewContact(f),gun=pinned?null:gunOf(f);
      return {gun,pinned,canRally:u.captain===f && f.squadRole==='captain' && !!cfg.rally,
        canCharge:f.squadRole==='rider' && !!cfg.charge,
        cool:Math.max(0,Math.max(u.call,u.cool)-combat.time),
        target:gun && f.pilot && target(f,f.pilot.yaw,gun)};
    }
  };
  return {act,step,boost,control,ranks};
}
