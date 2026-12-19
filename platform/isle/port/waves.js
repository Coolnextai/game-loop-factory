import { arms,camp,distance,clamp,yawTo } from '../catalog.js';
import { sideName,voyage } from './book.js';

// Siege beasts fire from the fork. A blade at the lamp cannot reach both
// firing lines. They can be intercepted in person, by a companion or by a bolt.
// Keep the moving column clear of the turret and the buildings. The same
// spot is reachable by the player via a fork marker and by their companion.
export const lanes=Object.fromEntries(Object.entries(arms).map(([id,a])=>
  [id,{x:a.x-Math.sign(a.x)*2.32,z:a.z}]));
export function entry(side){return {x:side==='west'?-16:16,z:3};}
let latest;
export function forecast(n){
  if(latest?.n===n)return latest;
  const lead=n%2?'west':'east',other=lead==='west'?'east':'west';
  const waves=[
    [[lead],[other],[lead,'siege'],[lead]],
    [[other],[lead],[other,n>1?'siege':'pack'],[lead,'siege']],
    [[lead],[other],[lead,n>2?'siege':'pack'],[other],[lead,'chief']],
  ];
  // Each new voyage adds pressure to the route that was easiest to ignore.
  if(n>=2){
    waves[0].push([other,'chief']);
    waves[2].push([lead,'chief']);
  }
  if(n>=3)waves[1].push([lead]);
  if(n>=4)waves[0].push([other,'siege']);
  if(n>=5)waves[2].splice(1,0,[other,'chief']);
  if(n>=6)waves[1].push([lead,'chief']);
  if(n>=8)waves[2].push([other,'siege']);
  const fronts={west:{count:0,siege:0},east:{count:0,siege:0}};
  const schedule=[];
  let t=3;
  for(const [i,group] of waves.entries()){
    for(const [side,kind] of group){
      const siege=kind==='siege',big=kind==='chief';
      fronts[side].count++;
      if(siege)fronts[side].siege++;
      schedule.push({side,t,wave:i+1,siege,big});
      t+=1.61-clamp(n-1,0,8)*.055;
    }
    t+=4.5;
  }
  latest={n,lead,other,fronts,schedule:Object.freeze(schedule),ship:voyage(n)};
  return latest;
}
export const attackNote=n=>{
  const {lead,fronts}=forecast(n);
  const ranged=Object.keys(fronts).filter(k=>fronts[k].siege);
  return sideName[lead]+'口先来 · '+(ranged.length===1?sideName[lead]+'路':'两路')+'有投石兽';
};
export function strength(n,big,siege){
  return (big?94:siege?78:36)+clamp(n-1,0,12)*(big?13:siege?6:5);
}
export function woundLamp(g,f,loss){
  const w=g.s.night;
  if(!w.hp)return;
  const damage=Math.min(w.hp,loss);
  w.leaks[f.side]+=damage;
  w.hp-=damage;
  // Preserve the original watch save format when there are no siege beasts.
  w.first??={at:Math.ceil(w.t),side:f.side,...(f.siege?{siege:true}:{})};
  if(f.siege)w.stones+=damage;
  g.fx('hurt',camp,'−'+damage);
}
export function stoneCast(g,f,dt){
  if(!f.siege||!f.passing)return false;
  f.speed=0;
  f.yaw=yawTo(f,camp);
  if(!f.windup&&!f.cooldown)f.windup=1.55;
  if(f.windup){
    f.windup=Math.max(0,f.windup-dt);
    if(!f.windup){
      f.cooldown=1.46;
      const w=g.s.night;
      w.rocks.push({from:{x:f.x,z:f.z},side:f.side,time:.78});
      g.fx('stone',f,'',camp);
    }
  }
  return true;
}
export function landStones(g,dt){
  const w=g.s.night;
  for(const rock of w.rocks){
    rock.time-=dt;
    if(rock.time<=0)woundLamp(g,{...rock,siege:true},g.s.port.fences[rock.side]?9:19);
  }
  w.rocks=w.rocks.filter(a=>a.time>0);
}
export function towerTarget(foes,side,range){
  let pick=null,best=Infinity;
  for(const f of foes){
    if(f.hp<=0)continue;
    const d=distance(f,arms[side]),priority=d-(f.siege?30:0);
    if(d<range&&priority<best){best=priority;pick=f;}
  }
  return pick;
}
