import { distance, yawTo } from './catalog.js';
import { inside, nearby, move, wading, river, span, width } from './island.js';

// A lightweight grid for this one rolling heightfield. The avatar still
// takes every step (including shallow water). A pin never moves an actor.
const routes=new WeakMap();
// Keep a strip of non-traversable water between opposite ends of every
// row. The shoreline can extend beyond 75 m at a few latitudes.
const radius=86,n=radius*2+1;
const offsets=[1,-1,n,-n,n+1,n-1,1-n,-n-1];
const grids=new Map();
function grid(port=false) {
  if(grids.has(port))return grids.get(port);
  const cells=new Uint8Array(n*n);
  grids.set(port,cells);
  for(let i=0;i<cells.length;i++) {
    const x=i%n-radius,z=Math.floor(i/n)-radius;
    if(!inside(x,z))continue;
    cells[i]=1;
    nearby(x,z,o=>{if(Math.hypot(x-o.x,z-o.z)<o.r+.52)cells[i]=0;},port);
  }
  return cells;
}
const point=k=>({x:k%n-radius,z:Math.floor(k/n)-radius});
const index=p=>(Math.round(p.z)+radius)*n+Math.round(p.x)+radius;
function closest(p,cells) {
  let id=index(p),best=Infinity;
  for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
    const k=index(p)+i*n+j;
    if(!cells[k])continue;
    const d=distance(point(k),p);
    if(d<best){best=d;id=k;}
  }
  return id;
}
function clear(a,b,cells) {
  const d=distance(a,b);
  if(d<.2)return true;
  for(let k=.4;k<d;k+=.58){
    const x=a.x+(b.x-a.x)*k/d,z=a.z+(b.z-a.z)*k/d;
    if(!inside(x,z)||!cells[index({x,z})])return false;
  }
  return true;
}
function route(a,b,port) {
  const cells=grid(port);
  if(clear(a,b,cells))return [{x:b.x,z:b.z}];
  const start=closest(a,cells),end=closest(b,cells),prev=new Int32Array(cells.length);
  let read=0,top=0;
  const queue=new Int32Array(cells.length);
  prev[start]=-1;
  queue[top++]=start;
  while(read<top&&!prev[end]){
    const k=queue[read++];
    for(const off of offsets){
      const next=k+off;
      if(!cells[next]||prev[next])continue;
      if(Math.abs(off)>1&&Math.abs(off)!==n){
        const diag=Math.sign(off)*n;
        if(!cells[k+diag]||!cells[k+off-diag])continue;
      }
      queue[top++]=next;prev[next]=k;
    }
  }
  if(!prev[end])return [];
  const points=[];
  for(let k=end;k!==start;k=prev[k])points.push(point(k));
  points.reverse();
  const path=[];
  let origin=a;
  for(let i=0;i<points.length;i++){
    let to=i;
    while(to+1<points.length&&to-i<25&&clear(origin,points[to+1],cells))to++;
    path.push(origin=points[to]);i=to;
  }
  path.push({x:b.x,z:b.z});
  return path;
}
function cost(a,path,bridge,penalty){
  let cost=0;
  for(const dest of path){
    const d=distance(a,dest),steps=Math.ceil(d);
    for(let i=0;i<steps;i++){
      const f=(i+.5)/steps;
      const wet=wading(a.x+(dest.x-a.x)*f,a.z+(dest.z-a.z)*f,bridge);
      cost+=d/steps*(wet?penalty:1);
    }
    a=dest;
  }
  return cost;
}
// Estimate travel time on foot. A short detour over the rebuilt span
// can now beat a direct crossing. Manual movement remains unrestricted.
export function trail(a,b,bridge=false,penalty=1/.51) {
  let best=route(a,b,a.inPort);
  if(distance(a,b)<9||(a.x-river(a.z))*(b.x-river(b.z))>=0)return best;
  let duration=cost(a,best,bridge,penalty);
  const side=Math.sign(a.x-river(a.z));
  for(const z of span){
    if(!bridge&&z===span[0])continue;
    const offset=side*(width(z)+1.5);
    const left={x:river(z)+offset,z},right={x:river(z)-offset,z};
    if(distance(a,left)+distance(left,right)+distance(right,b)>=duration)continue;
    const candidate=[...route(a,left,a.inPort),...route(left,right,a.inPort),...route(right,b,a.inPort)];
    const alternative=cost(a,candidate,bridge,penalty);
    if(alternative<duration){duration=alternative;best=candidate;}
  }
  return best;
}
export function steer(actor,goal,stop=.5,bridge=false,penalty=1/.51) {
  const d=distance(actor,goal);
  if(d<=stop){routes.delete(actor);return null;}
  let memo=routes.get(actor);
  if(!memo||!!memo.bridge!==!!bridge||distance(memo.end,goal)>2.5||distance(actor,memo.prev)>3){
    memo={end:{x:goal.x,z:goal.z},bridge,path:trail(actor,goal,bridge,penalty)};
    routes.set(actor,memo);
  }
  memo.prev={x:actor.x,z:actor.z};
  while(memo.path.length>1&&distance(actor,memo.path[0])<.62)memo.path.shift();
  const to=(memo.path.length>1&&d>1.65)?memo.path[0]:goal;
  return yawTo(actor,to);
}
export function walkTo(p,goal,speed,dt,bridge,stop=1) {
  const dir=steer(p,goal,stop,bridge,1/.63);
  if(dir===null){p.speed=0;return 0;}
  p.yaw=dir;
  const ds=Math.min(distance(p,goal)-stop+.02,speed*dt*(wading(p.x,p.z,bridge)?.63:1));
  const n=move(p,Math.sin(dir)*ds,-Math.cos(dir)*ds);
  p.speed=n/dt;
  return n;
}
