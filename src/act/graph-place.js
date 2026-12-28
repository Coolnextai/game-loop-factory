// Relative designs name the exact connections. Search only placement, never
// how many regions there are, which ones connect or what the player finds.
import { plannedGraph } from './gameplay-plan.js';
import { HEADINGS } from './graph-brief.js';
import { roomFor } from './kits/catalog.js';

const requireValue=(ok,msg)=>{if(!ok) throw new Error(msg);};
const gap=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
const side=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
function near(p,a,b) {
  const dx=b[0]-a[0],dy=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
  return gap(p,[a[0]+dx*t,a[1]+dy*t])<7;
}
function available(p,a,centres,edges) {
  if(p.some(n=>Math.abs(n)>86)) return false;
  for(const q of centres.values()) if(gap(p,q)<19 || (q!==a && near(q,a,p))) return false;
  for(const [b,c] of edges) {
    if(near(p,b,c)) return false;
    if(b===a||c===a) {
      const q=b===a?c:b;
      if((side(a,p,q)**2 < .3*gap(a,p)**2*gap(a,q)**2) &&
         (p[0]-a[0])*(q[0]-a[0])+(p[1]-a[1])*(q[1]-a[1])>0) return false;
    } else if(side(a,p,b)*side(a,p,c)<0 && side(b,c,a)*side(b,c,p)<0) return false;
  }
  return true;
}

export function placeGraph(plan) {
  if (plan?.graph) plan=plannedGraph(plan);
  if (!plan?.graph || !Object.hasOwn(plan.graph,'origin')) return {plan};
  const {origin,branches,entrances=[],paths=[],bridges=[],...options}=plan.graph;
  const defence=Array.isArray(plan.plays)&&plan.plays.includes('td');
  for(const key of ['start','guard','zones','raids']) requireValue(!Object.hasOwn(options,key),'相对位置设计不能再填 '+key);
  requireValue(Array.isArray(origin)&&origin.length===4,'origin 写 [地名,环境,半径,海拔]');
  requireValue(Array.isArray(entrances) && (defence || !entrances.length),'entrances 仅用于塔防');
  requireValue(Array.isArray(branches) && branches.length+entrances.length<24,'分支和入口合计最多 23 个');
  requireValue(Array.isArray(paths)&&Array.isArray(bridges),'补充道路与桥要用数组');
  const [start,cover,r,h]=origin;
  const zones=[[start,0,0,r,h,cover]], raids=[], adjustments=[];
  const centres=new Map([[start,[0,0]]]), edges=[], parent=new Map();
  const graph={...options,start,zones,paths:[...paths],bridges:[...bridges],...(defence?{guard:start,raids}:{})};
  // Include both directions of extra connections when placing their later
  // endpoint. Otherwise a shortcut may silently run across a third region.
  const links=new Map();
  for (const line of [...paths,...bridges]) {
    requireValue(Array.isArray(line)&&line.length>=2&&line.length<=25,'额外连接需要地名数组');
    for (let i=1;i<line.length;i++) for(const [a,b] of [[line[i-1],line[i]],[line[i],line[i-1]]]) {
      if (!links.has(a)) links.set(a,new Set());
      links.get(a).add(b);
    }
  }
  // An army needs a road to march down and a day outside needs distance (kits/catalog.js): too near is moved out, and said.
  const room=roomFor(plan.kits);
  const pending=branches.slice();
  for (const gate of entrances) {
    requireValue(Array.isArray(gate)&&gate.length===7,'入口依次写地名、环境、进攻目标、方向、路程、半径、海拔');
    pending.push([...gate.slice(0,3),'raid',...gate.slice(3)]);
  }
  while(pending.length) {
    const i=pending.findIndex(b=>Array.isArray(b)&&centres.has(b[2]));
    requireValue(i!==-1,'每个分支的第三项是相邻的上游地名，需要能接到起点。未连接 '+pending.map(b=>b?.[0]).join('、'));
    const [row]=pending.splice(i,1);
    const [name,kind,from,way,dir,asked,radius,height]=row;
    requireValue(row.length===8,name+' 这一行需要 8 个字段');
    requireValue(!centres.has(name),'地名重复 '+name+(way==='raid'
      ? '。入口已单独建区，请只在 entrances 保留入口，删掉 branches 里的重复行。'
      : '。每个分支都需要独立的地名。'));
    requireValue(['path','bridge',...(defence?['raid']:[])].includes(way),name+' 的连接类型不符 '+way);
    requireValue(HEADINGS.includes(dir)&&Number.isInteger(asked)&&asked>=15&&asked<=65,name+' 的方位或距离不符，距离为 15 至 65 米');
    const least=way==='raid'?room.entrance:from===start?room.branch:0;
    const metres=Math.max(asked,Math.min(65,(from===start?least:Math.min(30,least))||0));
    const a=centres.get(from), angle=HEADINGS.indexOf(dir)*45;
    const adjacent=[...new Set([from,...(links.get(name)||[])])].filter(n=>centres.has(n)).map(n=>centres.get(n));
    // Preserve the preference whenever possible. Try a nearby heading or
    // length when the preferred space is occupied. All offsets are disclosed.
    let placed;
    for(const turn of [0,15,-15,30,-30,45,-45,60,-60,75,-75,90,-90,120,-120,150,-150,180]) {
      const yaw=(angle+turn)*Math.PI/180;
      for(const d of [metres,metres+5,metres-5,metres+10,metres-10]) {
        if(d<19 || d>65) continue;
        const p=[Math.round(a[0]+d*Math.sin(yaw)),Math.round(a[1]+d*Math.cos(yaw))];
        if(!adjacent.every(q=>available(p,q,centres,edges))) continue;
        placed=p;
        if(turn || d!==asked) adjustments.push({name,turn,metres:d});
        break;
      }
      if(placed) break;
    }
    requireValue(placed,name+' 的方向过于拥挤，请调整连接方式或长度');
    centres.set(name,placed);
    parent.set(name,from);
    for (const q of adjacent) edges.push([q,placed]);
    zones.push([name,...placed,radius,height,kind]);
    if(way==='raid') {
      const route=[name,from];
      while(route.at(-1)!==start) route.push(parent.get(route.at(-1)));
      raids.push(route);
    } else graph[way==='bridge'?'bridges':'paths'].push([from,name]);
  }
  return {plan:{...plan,graph},adjustments};
}
