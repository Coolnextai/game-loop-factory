import { camp, arms, clamp, distance } from './catalog.js';
import { buildings,berths } from './port/book.js';

const { sin, cos, hypot, exp } = Math;
export function random(seed) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
}
export const river = z => 23 + 4.2 * sin(.11 * z) + 3 * sin(.047 * z);
export const width = z => 3.4 + 2.1 * (1 + cos(z * .18));
export const coast = (x, z) => hypot(x, z * .95) + 2.9 * sin(.13 * x + .17 * z) + 2.1 * cos(.21 * x - .14 * z);
export const inside = (x,z) => coast(x,z) < 73.2;
export const span = [10, -34];
export function crossing(x,z,bridge) {
  return Math.abs(x-river(z)) < width(z) + 3 && span.some((p,i) => (i || bridge) && Math.abs(z-p)<2.2);
}
export function wading(x,z,bridge) {
  return Math.abs(x-river(z)) < width(z) - .45 && z > -53 && !crossing(x,z,bridge);
}
function hill(x, z, r, h) { return h * exp(-(x*x+z*z)/(r*r)); }
export function land(x,z) {
  const rim = coast(x,z);
  const surface = 1.62 + .35 * sin(x*.22+z*.15) + .27*cos(z*.32) + .28*sin(.5*x)*cos(.2*z)
    + hill(x+8,z+52,18,9) + hill(x+42,z+21,19,4.3) + hill(x-48,z+23,14,7.5)
    + hill(x+52,z-15,15,5) + hill(x+14,z-12,8,1.6) + hill(x+4,z-36,12,3.2)
    + hill(x+32,z+4,8,2.7) + hill(x-5,z+16,8,4.2);
  const edge = clamp((rim-57)/19,0,1);
  const d = Math.abs(x-river(z))-width(z);
  const bed = clamp((d + 1.1)/5.2,0,1);
  const f = 1 - (1-bed*bed*(3-2*bed)) * clamp((z+55)/5,0,1);
  const base = surface * (1-edge) - edge*.3;
  return (-.38 + f*(base + .38)) - Math.max(0,rim-76)*.58;
}
export function height(x,z,bridge) {
  const bed=land(x,z);
  if (crossing(x,z,bridge)) {
    const p=Math.abs(z-span[0])<3 ? span[0] : span[1];
    return Math.max(bed, 1.18 - .009 * (x-river(p))**2);
  }
  return bed;
}
export const paths = [
  [[0,37],[0,28],[1,17],[-3,8],[-10,0],[-24,-7],[-32,-14],[-40,-26],[-33,-35],[-14,-47],[-6,-53]],
  [[-7,-53],[8,-39],[14,-34],[35,-34],[44,-21],[47,-9],[43,10],[37,22],[42,38],[53,39]],
  [[2,17],[11,11],[20,10],[36,10],[42,10]],
  [[-2,28],[-14,23],[-30,23],[-43,32],[-51,36]],
  [[-4,6],[9,-8],[11,-21],[14,-34]],
  [[-30,23],[-32,8],[-24,-7]],
  [[4,27],[13,34],[18,32]],
];
export function pathDistance(x,z) {
  let nearest=1e6;
  for (const path of paths) for(let i=1;i<path.length;i++) {
    const [a,b]=path[i-1],[c,d]=path[i], u=c-a,v=d-b;
    const t=clamp(((x-a)*u+(z-b)*v)/(u*u+v*v),0,1);
    nearest=Math.min(nearest,(x-a-u*t)**2+(z-b-v*t)**2);
  }
  return Math.sqrt(nearest);
}
export const locations = [
  { id:'camp', kind:'camp', name:'风车营地', ...camp, size:3.7, region:16, text:'休息、交材料、换衣或点灯。' },
  { id:'gate', kind:'ruin', name:'风鸣石门', x:-6,z:-53, region:16,text:'两座石柱之间，刻着一双鹿角。' },
  { id:'wreck', kind:'wreck', name:'红帆浅滩', x:43,z:38, region:22,text:'失事的船上还留着一盏长明灯。' },
  { id:'grove', kind:'grove', name:'琥珀林', x:-41,z:-22, region:22,text:'松木、蜜果和落在苔藓上的蹄印。' },
  { id:'crag', kind:'crag', name:'水晶坡', x:45,z:-18, region:24,text:'蓝晶矿脉在远处也泛着光。' },
  { id:'cape', kind:'cape', name:'听风崖', x:-49,z:33, region:19,text:'崖上的风向标指向远海。' },
  { id:'bridge', kind:'bridge', name:'断桥西岸', x:river(10)-width(10)-3,z:10, region:8,text:'花两根松木架桥。也可以涉水或绕北桥。' },
  ...Object.entries(arms).map(([id,p])=>({ id, kind:'post', ...p,text:'派伙伴驻守，或用两块晶石点亮弩台。' })),
];
export const habitats = [
  { id:'hart', x:-45, z:-27 }, { id:'fox', x:51, z:29 }, { id:'mole', x:48,z:-24 },
];
export const findPlace = id => locations.find(p=>p.id===id);
export function region(p, bridge) {
  if (wading(p.x,p.z,bridge)) return '碎光溪';
  return locations.find(l=>l.region && distance(p,l)<l.region)?.name || (p.z<-30?'风鸣山脊':p.z>40?'白沙湾':'晴岚草野');
}
export const objects = [...locations];
function place(kind, name, points, more={}) {
  points.forEach(([x,z,gift],i)=>objects.push({id:kind+i,kind,name,x,z,gift,...more}));
}
place('wood','黄绳松', [[-12,3],[-22,-5],[-28,-14],[-37,-19],[-34,-27],[-43,-12],[-43,24],[37,-7],[35,28],[9,-22],[-14,15]],{n:2,tool:'axe',renew:75});
place('ore','蓝晶矿脉',[[39,6],[45,0],[38,-12],[42,-23],[50,-14],[35,-31],[8,-39],[-38,32],[-21,-40]],{n:2,tool:'pick',renew:80});
place('berry','蜜果丛',[[-4.5,18],[-7,6],[-25,-8],[-32,-23],[-45,-34],[-51,-17],[40,34],[34,11],[19,-22],[-26,20],[-9,-44],[2,-20]],{n:2,renew:44});
place('nut','霜栗堆',[[-9,20],[-27,1],[-40,-10],[-56,27],[32,-20],[39,-28],[39,1],[9,-29]],{n:2,renew:52});
place('fish','浅滩银鳞',[[21,20],[32,23],[41,44],[55,33],[20,-9],[21,-25],[-49,43]],{n:2,renew:48});
place('track','发光的蹄印',[[-8,10],[-19,-4],[-35,-17]],{size:3.4});
place('chest','漂流箱',[[-49,33,'pack'],[-26,-41,'star'],[47,17,'star'],[9,-35,'coat'],[-53,-29,'bell'],[56,-8,'star'],[-30,10,'fish']]);
place('star','星砂',[[9,1],[-43,6],[-4,-45],[36,6],[-45,27],[-26,-23],[37,42]],{n:1});
place('sign','木路牌',[[-1,13],[12,-28],[-31,21],[37,14]]);
export const signs = [
  '向西进琥珀林，顺黄绳找松木。东边过水是蓝晶。北山的老桥还在。',
  '沿桥向东到水晶坡。沿岩壁向北，能看见风鸣石门。',
  '面朝落日往前走，听风崖上的水手留下了一只箱子。',
  '往南看红帆，灯尾狐会循鱼香而来。往北翻过坡就是矿脉。',
];
export const landmarks = [
  {kind:'mill',x:-9,z:28,r:2.1}, {kind:'tent',x:8,z:31,r:2.1},
  {kind:'tree',x:-4.6,z:33,r:1.15},
  {kind:'arch',x:-10,z:-54,r:1.15},{kind:'arch',x:-2,z:-54,r:1.15},
  {kind:'hull',x:44,z:42,r:2.3},{kind:'amber',x:-44,z:-21,r:1.25},
  {kind:'peak',x:46,z:-21,r:1.1},{kind:'vane',x:-53,z:32,r:.65},
];
// Rendering and collision share exactly the same tree and rock locations.
// The roads, animal homes and the two defence lanes are kept clear.
function scatter() {
  const rng=random(14087), list=[];
  for (let i=0;i<660;i++) {
    const x=rng()*152-76, z=rng()*151-75;
    if (coast(x,z)>70 || land(x,z)<.65 || pathDistance(x,z)<2.45 || Math.abs(x)<15 && z>6 && z<36) continue;
    const p={x,z};
    if ([...objects,...habitats,...landmarks].some(t=>distance(t,p)<(t.r||.8)+2.4) || list.some(t=>distance(t,p)<3)) continue;
    const big=rng()>.28;
    const type=big?(x<-18&&z<4?'maple':rng()<.64?'pine':'oak'):'rock';
    list.push({x,z,kind:type,s:.7+rng()*.78,angle:rng()*6.28,r:big?.44:.78});
  }
  return list;
}
export const forest=scatter();
export const obstacles=[...forest,...landmarks,...objects.filter(o=>o.kind==='wood'||o.kind==='ore').map(o=>({...o,r:.53}))];
const around = new Map();
for(const o of obstacles) {
  const k=Math.floor(o.x/6)*100+Math.floor(o.z/6);
  if(!around.has(k))around.set(k,[]);
  around.get(k).push(o);
}
export function nearby(x,z,fn,port=false) {
  if(port&&x>14&&x<31&&z>23&&z<49){
    for(const part of berths[port].hull)fn(part);
  }
  if(port&&Math.abs(x)<19&&z>17&&z<39){
    for(const b of buildings)if(Math.abs(x-b.x)<5&&Math.abs(z-b.z)<5)fn(b);
  }
  const a=Math.floor(x/6),b=Math.floor(z/6);
  for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++){
    const rows=around.get(i*100+j);
    if(rows)for(const ob of rows)fn(ob);
  }
}
export function move(p,dx,dz,r=.34) {
  const oldX=p.x,oldZ=p.z;
  let x=oldX+dx,z=oldZ+dz;
  nearby(x,z,ob=>{
    const d=hypot(x-ob.x,z-ob.z),pad=ob.r+r;
    if(d<pad && d>1e-6){ x=ob.x+(x-ob.x)*pad/d; z=ob.z+(z-ob.z)*pad/d; }
  },p.inPort);
  if (!inside(x,z)) {
    if(inside(oldX,z))x=oldX;
    else if(inside(x,oldZ))z=oldZ;
    else {x=oldX;z=oldZ;}
  }
  p.x=x; p.z=z;
  return hypot(oldX-x,oldZ-z);
}
