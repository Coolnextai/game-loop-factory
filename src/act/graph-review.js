// Geometry is checked against a separate input. Embedded metadata is useful
// for editing but is never accepted as evidence that a road works.
import { reviewTactics } from './gameplay-review.js';
import { buildLevel, groundBlocked } from './level.js';
import { withParts } from './parts.js';
import { distance, point, readGraph } from './region-graph.js';
import { reviewWorld } from './world-review.js';

const xz = p=>[p.at[0],p.at[2]];
const at = (p,q)=>distance(p,q)<.1;
const sameRoad = (a,b,p)=>(at(a,p.from)&&at(b,p.to))||(at(b,p.from)&&at(a,p.to));
const waterAt=(level,[x,z])=>level.waters.some(w=>x>w.min[0] && x<w.max[0] && z>w.min[2] &&
  z<w.max[2] && level.groundAt(x,z)<w.max[1]);

// A conservative comparison of unlabeled connections. Equal counts alone
// never certify novelty. Ignore names, rendering, heading and metric scale.
export function topology(layout) {
  const {neighbors,zones,edges}=layout;
  const degrees=new Map([...neighbors].map(([id,ns])=>[id,ns.size]));
  const branches=zones.map(z=>[degrees.get(z.name),...[...neighbors.get(z.name)].map(id=>degrees.get(id)).sort((a,b)=>a-b)].join('-')).sort();
  return {regions:zones.length,links:edges.length,cycles:edges.length-zones.length+1,branches};
}

// Remove only the actual bridge ramps from a copy of the height field.
// Count distinct land masses containing a region centre, independently of
// what the plan called them. This checks dry ground, not swimming or jumping.
function landMasses(s,map) {
  const field=s.pieces.find(p=>p.kind==='terrain');
  if(!field) return 0;
  const cuts=map.edges.filter(e=>e.bridge);
  const features=field.features.filter(f=>f.type!=='road' || !cuts.some(e=>sameRoad(e.a.at,e.b.at,f)));
  const level=buildLevel({...s,pieces:s.pieces.map(p=>p===field?{...field,features}:p)});
  const visited=new Set();
  let total=0;
  for (const z of map.zones) {
    if(visited.has(String(z.at)) || waterAt(level,z.at)) continue;
    total++;
    const queue=[z.at];
    visited.add(String(z.at));
    for(const [x,y] of queue) {
      for(const pt of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]) {
        if (Math.abs(pt[0])*2>field.size[0] || Math.abs(pt[1])*2>field.size[1]) continue;
        const key=String(pt);
        if(visited.has(key) || waterAt(level,pt)) continue;
        visited.add(key);
        queue.push(pt);
      }
    }
  }
  return total;
}

// A narrow construction check can run before saving a graph. The broader
// role checks, prior-map comparisons and playthroughs are research work.
export function inspectRoads(s,layout) {
  const level=buildLevel(s), issues=[];
  const field=s.pieces.find(p=>p.kind==='terrain'), soft=!!field?.repose, roads=field?.features?.filter(f=>f.type==='road') || [];
  for (const z of layout.zones) {
    const h=level.groundAt(...z.at);
    if(h==null || Math.abs(h-z.h)>.5) issues.push(z.name+' 被其他路线或地区覆盖，请将区域分开');
  }
  const entry={a:{at:[s.spawn[0],s.spawn[2]],name:'出生点'},b:layout.start};
  for(const {a,b,bridge} of [entry,...layout.edges]) {
    const label=a.name+' ↔ '+b.name;
    if (!roads.some(r=>sameRoad(a.at,b.at,r))) issues.push(label+' 道路没有建成');
    const length=distance(a.at,b.at), steps=Math.ceil(length*2);
    let last=level.groundAt(...a.at), wet=false;
    const normal=[(a.at[1]-b.at[1])/length,(b.at[0]-a.at[0])/length];
    for(let i=0;i<=steps;i++) {
      const p=point(a.at,b.at,i/steps), h=level.groundAt(...p);
      if (h==null || Math.abs(h-last)>.43 || groundBlocked(level,...p,.1)) {
        issues.push(label+' 路面受阻或过陡，请分开交叉路线或改海拔');
        break;
      }
      last=h;
      if (bridge && i>steps*.25 && i<steps*.75) {
        // Eased ground (terrain.js repose) meets a crossing with a bank, so its water begins further out.
        wet ||= (soft?[-5,5,-8,8,-11,11]:[-5,5]).some(d=>waterAt(level,p.map((x,j)=>x+normal[j]*d)));
      }
    }
    if (bridge && !wet) issues.push(label+' 桥边没有水面，请拉开两岸');
  }
  return [...new Set(issues)];
}

export function auditGraph(raw,input,{expect={},...options}={}) {
  const s=withParts(raw), map=readGraph(input);
  const general=reviewWorld(raw,{plays:input.plays,world:{
    habitats:map.habitats.length,approaches:map.raids.length,cycle:input.graph.cycle,
  }},{...options,expect});
  const issues=[...general.issues,...inspectRoads(s,map)];
  const tactics=reviewTactics(s,input,{expected:expect.experiences});
  if(tactics) issues.push(...tactics.issues);
  const t=topology(map);
  if(expect.buildOrUpgrade) {
    const tower=s.line?.builds?.find(b=>b.shoots);
    const upgrade=tower?.upgrades?.find(u=>u.shoots?.pierce);
    const funds=s.start?.gold-tower?.cost;
    const deposits=map.zones.filter(z=>z!==map.start && z.cover===expect.buildOrUpgrade)
      .flatMap(z=>s.pieces.filter(p=>p.kind==='chest'&&!p.lock&&distance(xz(p),z.at)<5));
    const offers=deposits.some(c=>{
      const balance=funds+(c.drops||[]).reduce((v,d)=>v+(d.gold||0),0);
      return balance>=tower?.cost&&balance>=upgrade?.cost&&balance<tower.cost+upgrade.cost;
    });
    if(!offers||!(funds>=0&&funds<tower?.cost&&funds<upgrade?.cost)||s.pieces.filter(p=>p.kind==='post').length<2)
      issues.push('补给没有带来再建或穿甲的取舍');
  }
  if(map.sea || expect.islands) {
    t.dryAreas=landMasses(s,map);
    if (expect.islands && t.dryAreas<expect.islands) issues.push('移除桥面后独立地块不足');
  }
  if (expect.bridgeTo && !map.edges.some(e=>e.bridge && [e.a,e.b].some(z=>z.cover===expect.bridgeTo))) {
    issues.push('桥没有通往指定的目的地');
  }
  if (options.source?.worldPlan?.version===2 && options.requireNewLinks) {
    const old=topology(readGraph(options.source.worldPlan.request));
    if (JSON.stringify(topology(map))===JSON.stringify(old)) issues.push('去掉地名和位置后没有证实连接结构变化');
  }
  if (expect.regions && t.regions<expect.regions) issues.push('区域数量不足');
  if (expect.cycles!=null && t.cycles<expect.cycles) issues.push('缺少约定的环路');
  if (expect.bridges && map.edges.filter(e=>e.bridge).length<expect.bridges) issues.push('桥的数量不足');
  if (expect.ground && expect.ground!==input.graph.ground) issues.push('初始地面不符');
  if (map.sea && !s.pieces.some(p=>p.kind==='water' && p.id==='sea')) issues.push('缺少规划的海面');
  if (expect.startCover && map.start.cover!==expect.startCover) issues.push('出发区域环境不符');
  if (expect.startCover==='snow') {
    const level=buildLevel(s), line=level.terrains[0]?.snowLine;
    if(!Number.isFinite(line)||!(level.groundAt(s.spawn[0],s.spawn[2])>line)) issues.push('出生点没有高过雪线');
  }
  if (expect.covers?.some(id=>!map.zones.some(z=>z.cover===id))) issues.push('缺少约定的区域环境');
  if (expect.habitats!=null && map.habitats.length!==expect.habitats) issues.push('没有生成约定的栖息地');
  if (expect.approaches!=null && map.raids.length!==expect.approaches) issues.push('没有生成约定的攻势');
  if (expect.plays && [...expect.plays].sort().join()!==[...s.plays].sort().join()) issues.push('玩法与独立要求不符');
  if (expect.cycle && (expect.cycle==='watch')!==!!s.waves?.watch) issues.push('昼夜选择不符');
  for (const {name,home,element} of map.habitats) {
    if (!s.pieces.some(p=>p.pet && at(xz(p),home.at) && s.foeKinds[p.type]?.name===name &&
        s.pets?.kinds[p.type]?.element===element)) issues.push(home.name+' 缺少约定的伙伴');
  }
  if (map.guard && (!s.line || !at(s.line.guard.at,map.guard.at))) issues.push('守点位置有误');
  for (const line of map.raids) {
    if(!s.line?.lanes.some(l=>l.path.length===line.length && l.path.every((p,i)=>at(p,line[i].at)))) issues.push('袭击没有沿设计路线进入 '+line[0].name);
  }
  for (const {home,gold} of map.supplies) {
    if (!s.pieces.some(p=>p.kind==='chest' && distance(xz(p),home.at)<5 && p.drops?.some(d=>d.gold===gold))) issues.push(home.name+' 缺少补给');
  }
  return {...general,...(tactics?{tactics}:{}),topology:t,issues:[...new Set(issues)]};
}
