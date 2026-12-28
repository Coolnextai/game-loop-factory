// A planning graph is data. Names are local references and never dispatch
// to level code. East is positive in the design, west in the whitebox.
import { placeGraph } from './graph-place.js';
import { needsOf } from './world-options.js';
import { COVERS, ELEMENTS } from './graph-brief.js';
import { checkKits } from './kits/catalog.js';

export const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
export const point = (a,b,k) => [a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k];
export function segmentGap(p,a,b) {
  const dx=b[0]-a[0], dz=b[1]-a[1];
  const t=((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz||1);
  return distance(p,point(a,b,Math.max(0,Math.min(1,t))));
}
export function requirePlan(ok,why) {
  if (!ok) throw new Error(why);
}
function keys(o,fields,where) {
  requirePlan(o && typeof o==='object' && !Array.isArray(o),where+' 需要对象');
  for (const k of Object.keys(o)) requirePlan(fields.includes(k),where+' 未支持 '+k+'，超出能力请写入 cannot');
}
function list(v,min,max,key) {
  requirePlan(Array.isArray(v) && v.length>=min && v.length<=max,
    key+' 需要由 '+(min===max?min:min+' 到 '+max)+' 项组成的数组');
  return v;
}
const num = (n,lo,hi) => Number.isInteger(n) && n>=lo && n<=hi;
const word = n => typeof n==='string' && n.trim()===n && n.length>0 && n.length<=19;
const linkKey = (a,b) => JSON.stringify([a,b].sort());

export function readGraph(design) {
  const {plan}=placeGraph(design);
  keys(plan,['tactics','title','plays','graph','kits','words','parts','partial','cannot'],'设计');
  const {plays,graph:g}=plan;
  list(plays,1,2,'plays');
  requirePlan(plays.every(p=>['pets','td'].includes(p)) && new Set(plays).size===plays.length,'请选择捉宠 pets 或塔防 td 或两者');
  const kits=checkKits(plan);
  requirePlan(!kits.length,kits.join('；'));
  const needs=needsOf(plays), hunt=needs.has('habitats'), defence=needs.has('guard');
  keys(g,['ground','start','zones','paths','bridges','pets','supplies','seed','startGold',
    ...(defence?['guard','raids','cycle','waves','enemies']:[])],'graph');
  requirePlan(['land','water'].includes(g.ground),'ground 选 land 或 water');
  requirePlan(num(g.seed??1,1,999999),'seed 需要 1 到 999999 的整数');
  requirePlan(num(g.startGold??0,0,9999),'startGold 不合法');
  const zones=new Map();
  for (const row of list(g.zones,2,24,'zones')) {
    const [name,east,north,r,h,cover]=list(row,6,6,'区域 [名称,东,北,半径,海拔,风貌]');
    requirePlan(word(name)&&!zones.has(name),'地名重复、为空或过长 '+name);
    requirePlan(num(east,-90,90)&&num(north,-90,90)&&num(h,0,12),'区域 '+name+' 东北坐标限 ±90 整数，海拔限 0 到 12');
    requirePlan(num(r,5,20)||(Array.isArray(r)&&r.length===2&&r.every(n=>num(n,5,20))),name+' 半径需 5 到 20 米或两条半轴');
    requirePlan(COVERS.includes(cover),name+' 的风貌不支持，选 '+COVERS.join('、'));
    const at=[-east,north];
    for (const other of zones.values()) requirePlan(distance(at,other.at)>=7,name+' 离 '+other.name+' 太近，请至少隔 7 米');
    zones.set(name,{name,at,r,h,cover,radius:Array.isArray(r)?Math.min(...r):r});
  }
  const zone=name=>{
    requirePlan(zones.has(name),'未知地名 '+String(name)+'，已有 '+[...zones.keys()].join('、'));
    return zones.get(name);
  };
  const start=zone(g.start), guard=defence?zone(g.guard):null;
  if (defence) {
    requirePlan(guard===start,'守城时请让 start 与 guard 是同一地名，角色会从守点前方开场');
    requirePlan(['day','watch'].includes(g.cycle),'cycle 只支持 day 或 watch');
    requirePlan(num(g.waves??3,1,4),'waves 为 1 到 4 的整数');
    if (g.enemies) requirePlan(list(g.enemies,2,2,'enemies').every(word),'enemies 是两个敌人名字');
  }
  const edges=new Map(), neighbors=new Map([...zones.keys()].map(id=>[id,new Set()]));
  function connect(names,kind) {
    const line=list(names,2,kind==='bridge'?2:kind==='raid'?8:25,kind+' 地名链').map(zone);
    for(let i=1;i<line.length;i++) {
      const a=line[i-1], b=line[i], key=linkKey(a.name,b.name);
      requirePlan(a!==b,'路线原地重复 '+a.name);
      requirePlan(Math.abs(a.h-b.h)<=distance(a.at,b.at)*.35,a.name+' 到 '+b.name+' 太陡，请添加中继区或减小高度差');
      if(!edges.has(key)) edges.set(key,{a,b,bridge:false,raid:false});
      const e=edges.get(key);
      if (kind==='bridge') e.bridge=true;
      if (kind==='raid') e.raid=true;
      neighbors.get(a.name).add(b.name);
      neighbors.get(b.name).add(a.name);
    }
    return line;
  }
  for(const path of list(g.paths??[],0,48,'paths')) connect(path,'path');
  for(const bridge of list(g.bridges??[],0,16,'bridges')) connect(bridge,'bridge');
  const raids=defence?list(g.raids,1,4,'raids').map(route=>{
    const steps=typeof route==='string'?[route]:route;
    const line=connect(Array.isArray(steps)&&steps.length===1?[...steps,guard.name]:steps,'raid');
    requirePlan(line.at(-1)===guard && new Set(line).size===line.length,'每条袭击路线都要从远方到 '+guard.name+'，中途不折返');
    return line;
  }):[];
  requirePlan(new Set(raids.map(line=>line[0])).size===raids.length,'各袭击路线须有独立入口');
  const reached=new Set([start.name]);
  for(const id of reached) for(const other of neighbors.get(id)) reached.add(other);
  requirePlan(reached.size===zones.size,'有区域没有连接到开场 '+[...zones.keys()].filter(id=>!reached.has(id)).join('、'));
  requirePlan(edges.size<=48,'请合并过密的道路');
  const habitats=list(g.pets??[],hunt?1:0,hunt?6:0,'pets').map(row=>{
    const [where,name,element]=list(row,3,3,'伙伴 [地名,名字,属性]');
    const home=zone(where);
    requirePlan(word(name)&&ELEMENTS.includes(element),'伙伴需有名字，属性从 '+ELEMENTS.join('、')+' 选');
    requirePlan(home!==start,'请将 '+name+' 放在开场以外的区域');
    return {home,name,element};
  });
  requirePlan(new Set(habitats.map(p=>p.home)).size===habitats.length,'不同伙伴需要分开栖息');
  const supplies=list(g.supplies??[],0,24,'supplies').map(row=>{
    const [id,gold]=list(row,2,2,'补给 [地名,金币]');
    requirePlan(num(gold,1,9999),'补给金币需为正整数');
    return {home:zone(id),gold};
  });
  requirePlan(new Set(supplies.map(c=>c.home)).size===supplies.length,'同一区域请合并补给');
  return {zones:[...zones.values()],edges:[...edges.values()],neighbors,start,guard,raids,habitats,supplies,sea:g.ground==='water'};
}
