// Deterministic comparisons for the design review. Page input is exercised
// separately by isle-check.mjs. Nothing in this file runs when playing.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { Expedition } from '../platform/isle/expedition.js';
import { levelOf,distance } from '../platform/isle/catalog.js';
import { objects,move,wading } from '../platform/isle/island.js';
import { steer } from '../platform/isle/travel.js';
import { islePage } from './isle-build.mjs';

const step=1/60;
const seconds=n=>Math.round(n*100)/100;
function run(g,t,input={}){
  for(let i=0;i<t*60;i++)g.step(step,input);
}
function walk(g,id){
  const to=typeof id==='string'?g.world.find(v=>v.id===id):id;
  g.navigate(to);
  let wet=0;
  for(let k=0;k<2400&&g.destination;k++){
    g.step(step,{power:0});
    if(g.hero.wet)wet++;
  }
  assert.ok(distance(g.hero,to)<2.3,'cannot reach '+id);
  return wet;
}
function gather(g,id){
  walk(g,id);
  assert.equal(g.current().select?.id,id);
  g.interact();
  run(g,.7);
}

// Isolate geometry from rest, sprint, animals and the timer. Test the
// actual mover with the idle joystick case separately in the page check.
function crossing(from,to,bridge){
  const h={x:from.x,z:from.z};
  const limit=to.tool?1.46:2.15;
  for(let i=0;i<2400;i++){
    const dir=steer(h,to,limit,bridge);
    if(dir===null)return h;
    const v=(distance(h,to)>4?7.2:4.45)*(wading(h.x,h.z,bridge)?.51:1);
    move(h,Math.sin(dir)*v*step,-Math.cos(dir)*v*step);
  }
  assert.fail('unreachable '+from.id+' to '+to.id);
}
function routes(bridge){
  const hero=new Expedition('mill').hero;
  const starts=objects.map(o=>({id:o.id,...crossing(hero,o,bridge)}));
  let reached=0;
  for(const a of starts)for(const b of objects){
    if(a.id===b.id)continue;
    crossing(a,b,bridge);reached++;
  }
  return {bridge,places:objects.length,reached};
}
function compareBridge(){
  const g=new Expedition('mill');
  gather(g,'wood10');walk(g,'bridge');run(g,5);
  const start=g.save();
  return [false,true].map(repair=>{
    const sim=new Expedition('mill',start);
    if(repair)sim.interact('bridge');
    const t=sim.s.time;
    const wet=walk(sim,'ore0');
    return {repair,wood:sim.bag.count('wood'),seconds:seconds(sim.s.time-t),wetSeconds:seconds(wet*step)};
  });
}
function compareLoad(){
  const g=new Expedition('mill');
  for(let n=0;n<4;n++)gather(g,g.task().target.id);
  run(g,2);
  const start=g.save();
  return ['follow','home','courier'].map(order=>{
    const sim=new Expedition('mill',start);
    if(order!=='follow')sim.command('pup',order);
    const {limit,load,heavy}=sim.stats;
    const t=sim.s.time;
    walk(sim,'camp');
    const arrival=sim.s.time;
    const available=sim.quantity('wood')+sim.quantity('ore');
    for(let i=0;i<30*60&&sim.s.pets[0].order==='courier';i++)sim.step(step);
    assert.equal(sim.quantity('wood'),4);
    assert.equal(sim.quantity('ore'),4);
    const ready=sim.s.time;
    if(available<8)assert.equal(sim.s.pets[0].runs,1);
    sim.interact('camp');assert.ok(sim.craft('mill'));
    return {order,limit,load,heavy,arrival:seconds(arrival-t),available,ready:seconds(ready-t)};
  });
}
function firstNight(order,front){
  const g=new Expedition('watch');
  gather(g,'wreck');g.command('pup',order);gather(g,'camp');g.start();
  if(front)walk(g,{x:0,z:26});
  run(g,80,{attack:front});
  const {held,secs,health,scores,first,hits,pets}=g.s.last;
  return {order,front,held,secs,health,scores,first,hits,dogHits:pets.pup||0};
}
function nights(){
  let g=new Expedition('watch');
  gather(g,'wreck');gather(g,'camp');
  const history=[];
  for(let n=1;n<=10;n++){
    if(n>1){
      g.close();
      if(!g.atCamp)walk(g,'camp');
      g.rest();
      if(g.bag.count('medal'))g.wear('medal');
    }
    g.start();walk(g,{x:0,z:26});
    for(let i=0;i<200&&!g.s.night.foes.length;i++)g.step(step);
    const health=g.s.night.foes[0].max;
    run(g,6,{attack:true});
    g=new Expedition('watch',g.save());
    run(g,60,{attack:true});
    const p=g.active,r=g.s.last;
    assert.equal(r.n,n);
    history.push({n,foe:health,attack:g.stats.attack,hero:g.hero.hp,level:levelOf(p).level,
      xp:p.xp,pet:p.hp,lamp:r.health,hits:r.hits,petHits:r.pets.pup||0,held:r.held});
    if(!r.held)break;
    g=new Expedition('watch',g.save());
  }
  return history;
}

const {version}=await islePage();
const report={work:'风栖岛三趟',version,routes:[routes(false),routes(true)],bridge:compareBridge(),packing:compareLoad(),
  watch:[false,true].flatMap(front=>['home','follow','west','east'].map(order=>firstNight(order,front))),nights:nights()};
const text=JSON.stringify(report,null,2)+'\n';
if(process.argv[2])await fs.writeFile(process.argv[2],text);
else process.stdout.write(text);
