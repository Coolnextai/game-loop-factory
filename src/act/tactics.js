// An order belongs to the living soldiers in one wave, not the camera or
// controller. It proposes a destination or target to the normal siege AI.
import {activeFoe as up} from './react.js';

const distance=(p,q)=>Math.hypot(q[0]-p[0],q[2]-p[2]);
const bearing=(p,q)=>Math.atan2(q[0]-p[0],q[2]-p[2]);
const kindOf=f=>['archer','battery'].includes(f.squadRole)?'guns':f.squadRole==='rider'?'horse':'foot';
export const divisions={all:'全队',foot:'步兵',horse:'骑兵',guns:'远射'};
export const commands={left:'左翼包抄',right:'右翼包抄',hold:'原地结阵',escort:'护卫领队',press:'强攻营火',siege:'攻打工事',auto:'自主进攻'};

export function flankPoint(cfg,lane,c,side){
  const a=lane.path[0];
  const angle=Math.atan2(a[0]-c[0],a[1]-c[1])+(side==='left'?-1:1)*1.25;
  const r=Math.min(cfg.flank,Math.hypot(a[0]-c[0],a[1]-c[1])*.68);
  const x=c[0]+Math.sin(angle)*r,z=c[1]+Math.cos(angle)*r;
  return [x,z];
}

export function createOrders({cfg,groups,members,combat,guard,put,level,events,want=null}) {
  const teams=Array.from(groups.values(),row=>({row:row.filter(f=>members.has(f)),started:false}));
  const roster=(team,scope='all')=>team.row.filter(f=>up(f) && (scope==='all'||kindOf(f)===scope));
  const leader=team=>team.row.find(f=>up(f)&&f.squadRole==='captain') ||
    team.row.find(f=>up(f)&&f.squadRole==='shield') || team.row.find(up);
  const active=()=>teams.filter(t=>t.row.some(up));
  const targets=()=>put().filter(b=>b.hp>0 && b.collider);
  const orders=new Map();
  const teamOf=new Map();
  for(const t of teams)for(const f of t.row)teamOf.set(f,t);
  // Replace only the dormant wave being deployed. Rally, escort,
  // formation following and re-election must agree about membership.
  function regroup(rows){
    const old=new Set(rows.flat().map(f=>teamOf.get(f)));
    const next=rows.map((row,i)=>({row,number:i+1,started:false}));
    teams.splice(0,teams.length,...teams.filter(t=>!old.has(t)),...next);
    for(const team of next){
      const group=team.row;
      const captain=group.find(f=>f.def.boss) || group.find(f=>f.squadRole==='captain') || group[0];
      for(const f of group){
        teamOf.set(f,team);
        Object.assign(members.get(f),{group,captain});
        f.squadLead=captain.id;
      }
    }
  }
  // Left and right are relative to the approach, not the viewer. Positions
  // are fixed at issue time, so a turning soldier cannot orbit the objective.
  function wing(team,side) {
    const c=guard.at, path=leader(team).lane.path;
    const [x,z]=flankPoint(cfg,{path},[c[0],c[2]],side);
    return [x,level.groundAt(x,z),z];
  }
  function preview(team,scope,kind,target,guide) {
    if(!teams.includes(team)||!Object.hasOwn(commands,kind))return;
    const unit=roster(team,scope);
    if(!unit.length)return;
    const lead=leader(team);
    if(kind==='siege' && !targets().includes(target))return;
    const order={kind,unit};
    if(kind==='escort'){
      order.guide=team.row.includes(guide)&&up(guide)?guide:lead;
      if(unit.every(f=>f===order.guide))return;
    }
    if(kind==='hold'){
      order.until=combat.time+cfg.hold;
      // Form on the foremost member of this detachment, not a standard
      // several rows behind it. Otherwise the vanguard walks backwards.
      const closest=unit.reduce((a,b)=>distance(a.ch.feet,guard.at)<=distance(b.ch.feet,guard.at)?a:b);
      unit.splice(unit.indexOf(closest),1);unit.unshift(closest);
      order.at=[...closest.ch.feet];
    }
    if(kind==='left'||kind==='right')order.at=wing(team,kind);
    if(kind==='press'||kind==='siege')order.target=kind==='press'?guard:target;
    return order;
  }
  function issue(team,scope,kind,target,guide,via) {
    const order=preview(team,scope,kind,target,guide);
    if(!order)return false;
    // "Stand there": walk over first, then hold for the usual time.
    if(via && kind==='hold'){
      order.until+=distance(order.at,via)/2;
      order.at=[...via];via=null;
    }
    // Taking the lead ends any previous escort duty. A controlled rider
    // can order the shield to follow, then swap bodies and reverse the order.
    if(order.guide && orders.get(order.guide)?.guide)orders.delete(order.guide);
    if(via)order.via=via;
    let index=0;
    for(const f of order.unit){
      if(kind==='auto' || f===order.guide)orders.delete(f);
      else orders.set(f,{...order,index:index++});
    }
    events.push({type:'formation-order',by:leader(team).id,order:kind,units:order.unit.map(f=>f.id)});
    return true;
  }
  function muster(team) {
    const lead=leader(team);
    if(!lead)return;
    if(team.lead && lead!==team.lead){
      team.notice={text:lead.name+'接任领队',until:combat.time+2.5};
      events.push({type:'leader-change',by:lead.id,from:team.lead.id});
    }
    team.lead=lead;
    const row=roster(team);
    const first=members.get(lead).front;
    const front=up(first)?first:row.find(f=>f.squadRole==='shield') || lead;
    for(const f of row){
      f.squadLead=lead.id;
      const u=members.get(f);
      if(!up(u.front)){
        u.front=front;
        u.index=f===front?0:Math.max(1,u.index);
      }
    }
    if(team.started)return;
    team.started=true;
    // An unattended cavalry wing can skirt a battery. Use only actual
    // emplacements, with no knowledge of the defender's future purchases.
    if(!cfg.probe || !lead.lane.path.length || !row.some(f=>kindOf(f)==='horse') ||
      team.row.some(f=>orders.has(f)))return;
    const towers=targets().filter(t=>t.def.shoots && t.manned!==false);
    if(towers.length<2)return;
    const risk=p=>towers.reduce((s,t)=>s+Math.max(0,t.def.shoots.r-distance(p,t.at)),0);
    const side=risk(wing(team,'left'))<=risk(wing(team,'right'))?'left':'right';
    issue(team,'horse',side);
  }
  // Share one breach objective per active column. A shield screens the
  // sapper from real tower fire. Detached troops keep their player's orders.
  function coordinate(team){
    const rule=cfg.assault;
    if(!rule || team.rethink>combat.time)return;
    team.rethink=combat.time+.38;
    const free=roster(team).filter(f=>!orders.has(f) && !f.pilot && !f.freeze && !f.dazed);
    for(const f of team.row){
      f.screening=false;
      members.get(f).breach=null;
    }
    const sapper=free.find(f=>f.squadRole==='breach');
    const shield=free.find(f=>f.squadRole==='shield' && f.shieldT<=0);
    const lead=sapper || shield || free.find(f=>f.squadRole==='captain');
    if(!lead || free.length<2)return;
    const at=lead.ch.feet,home=distance(at,guard.at);
    let target,score=Infinity;
    // Prefer a wall across the actual route and weapons covering this
    // approach. A distant workshop on another front must not attract a file.
    for(const b of targets()){
      const d=distance(at,b.at),rear=distance(b.at,guard.at);
      if(d>rule.radius || d+rear>home+7 || b.def.recipes || b.def.bed)continue;
      // What stands behind the fire in the wave's list is left alone (jobs.js), short of what is in the very way.
      if(want && want(lead,b)>want(lead,guard) && d>4)continue;
      const priority=d-(b.def.shoots?6:b.def.gate?6:b.def.edge?1:b.def.cover?4:b.def.nurse?3:0)-
        (team.breach===b?3:0)-2*(1-b.hp/b.hpMax)+(want?want(lead,b)*2.6:0);
      if(priority<score){score=priority;target=b;}
    }
    if(!target && home<=rule.radius)target=guard;
    if(!target){team.breach=null;return;}
    if(team.breach!==target){
      team.breach=target;
      events.push({type:'assault',by:lead.id,to:target===guard?'guard':target.id,at:target.at});
    }
    for(const f of free){
      if(!['breach','shield','archer','battery','captain'].includes(f.squadRole))continue;
      if(distance(f.ch.feet,at)>rule.cover*1.7)continue;
      members.get(f).breach=target;
      if(f===shield && sapper && distance(at,f.ch.feet)<rule.cover)f.screening=true;
    }
  }
  function step(){
    for(const t of teams)if(t.row.some(up)){muster(t);coordinate(t);}
    for(const [f,o] of orders){
      if(!up(f) || (o.until && combat.time>=o.until) ||
        (o.target && o.target!==guard && (!o.target.collider || o.target.hp<=0)))orders.delete(f);
      else if(o.guide && !up(o.guide)){
        o.guide=leader(teamOf.get(f));
        if(orders.get(o.guide)?.guide)orders.delete(o.guide);
      }
    }
  }
  // Keep steady offsets in a stopped line, or trailing the actual escort.
  function station(o){
    const a=o.guide?.ch.feet || o.at;
    const yaw=o.guide?.ch.yaw ?? bearing(a,guard.at);
    const i=o.index+(o.guide?1:0);
    const wing=i?Math.ceil(i/2)*(i%2?1:-1)*1.7:0;
    const back=o.guide?2.6:0;
    return [a[0]+Math.cos(yaw)*wing-Math.sin(yaw)*back,a[1],a[2]-Math.sin(yaw)*wing-Math.cos(yaw)*back];
  }
  function directive(f,dt) {
    const o=orders.get(f);
    if(!o)return null;
    if(o.kind==='hold'||o.kind==='escort')return {post:station(o)};
    if(o.via && distance(f.ch.feet,o.via)<2.4){
      o.via=null;o.best=null;o.stall=0;
      events.push({type:'rally-point',by:f.id,at:[...f.ch.feet]});
    }
    const at=o.via || o.target?.at || o.at;
    const d=distance(f.ch.feet,at);
    if(!o.target && d<2.1){
      f.li=f.lane.path.length;
      o.kind='press';o.target=guard;o.best=null;o.stall=0;
      events.push({type:'flank-arrived',by:f.id,at:[...f.ch.feet]});
    }
    // No progress around a new obstacle: leave it to the local attack AI.
    // Only count time spent trying to move, never a stun, draw or swing.
    function advance(){
      if(o.best==null || d<o.best-.4){o.best=d;o.stall=0;}
      o.stall+=dt;
      if(o.stall<=3.2)return true;
      orders.delete(f);
      teamOf.get(f).notice={text:f.name+'受阻，改为自主进攻',until:combat.time+2};
      events.push({type:'order-blocked',by:f.id,at:[...f.ch.feet]});
      return false;
    }
    return {advance,via:o.via || (o.target?null:o.at),target:o.target};
  }
  return {regroup,active,roster,leader,targets,preview,issue,step,directive,
    get:f=>orders.get(f),team:f=>teamOf.get(f),guard,seconds:cfg.hold};
}
