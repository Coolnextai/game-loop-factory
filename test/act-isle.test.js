import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { islePage } from '../scripts/isle-build.mjs';
import { Expedition, saveKey } from '../platform/isle/expedition.js';
import { camp, distance, items, levelOf, yawTo } from '../platform/isle/catalog.js';
import { beat } from '../platform/isle/company.js';
import { findPlace, objects, inside } from '../platform/isle/island.js';
import { clearSight } from '../platform/isle/sight.js';
import { trail } from '../platform/isle/travel.js';
import { bagScreen } from '../platform/isle/bag.js';
import { partyScreen } from '../platform/isle/party.js';

function tick(g,t,input={}) {
  for(let i=0;i<Math.ceil(t*60);i++)g.step(1/60,input);
}
function go(g,id){
  const o=typeof id==='string'?g.trackable.find(v=>v.id===id):id;
  assert.ok(o,'destination '+id);
  g.navigate(o);
  let wet=0,elapsed=0;
  // An idle joystick is a real input in the browser. It must not reduce
  // assisted walking speed to zero.
  for(;g.destination&&elapsed<2400;elapsed++){
    g.step(1/60,{angle:null,power:0});if(g.hero.wet)wet++;
  }
  assert.equal(g.destination,null,'still travelling to '+o.id);
  assert.ok(distance(o,g.hero)<(o.state?7.5:2.25),'missed '+o.id+' · '+g.msg?.text);
  return {wet,elapsed};
}
function gather(g,id){
  const o=typeof id==='string'?id:id.id;
  go(g,id);
  assert.equal(g.current().select?.id,o,'wrong subject near '+o);
  g.interact();
  tick(g,.7);
}
function reload(g){return new Expedition(g.id,g.save());}
const fresh=()=>new Expedition('mill');

test('风栖岛 · three departures isolate saves, commands, bags and game time',()=>{
  const ids=['mill','trail','watch'];
  assert.equal(new Set(ids.map(saveKey)).size,3);
  const a=fresh();
  gather(a,'wood10');
  assert.equal(a.bag.count('wood'),2);
  assert.equal(a.hero.slots.weapon,'axe');
  a.open('bag');const snapshot=a.save();tick(a,3,{angle:0});
  assert.equal(a.save(),snapshot);
  const b=reload(a);b.wear('pick');
  assert.equal(b.hero.slots.weapon,'pick');
  assert.equal(a.hero.slots.weapon,'axe');
  assert.equal(new Expedition('trail').bag.count('wood'),0);
  assert.throws(()=>new Expedition('watch',a.save()));
  assert.throws(()=>new Expedition('trail','not a save'));
  assert.throws(()=>new Expedition('unknown'));
});

test('风栖岛 · one item goes to one body, equipment previews cost nothing',()=>{
  const g=fresh(),p=g.active;
  g.hero.hp=73;p.hp=24;
  const before=g.save(),preview=g.compare('axe');
  assert.equal(preview.attack,items.get('axe').attack);
  const screen=bagScreen(g,{item:'axe'});
  assert.match(screen,/data-wear="axe"/);
  assert.match(screen,/data-do="wear:axe"/);
  assert.equal(g.save(),before);
  assert.ok(g.wear('axe'));
  assert.equal(g.stats.attack,preview.attack);
  assert.equal(g.bag.count('blade'),1);
  assert.equal(g.bag.count('axe'),0);
  assert.ok(g.eat('berry','pup'));
  assert.equal(g.hero.hp,73);assert.equal(p.hp,46);assert.equal(p.xp,2);
  assert.equal(g.bag.count('berry'),2);
  assert.ok(g.eat('berry'));
  assert.equal(g.hero.hp,95);
  assert.equal(g.bag.count('berry'),1);
  assert.equal(p.hp,46);
  assert.match(partyScreen(g,{}),/经验 2 \/ 6/);
  assert.ok(g.off('weapon'));
  assert.equal(g.stats.attack,5);
  assert.equal(g.bag.count('axe'),1);
  const restored=reload(g);
  assert.equal(restored.active.xp,2);
  assert.equal(restored.hero.hp,95);
});

test('风栖岛 · a courier in transit cannot duplicate, spend or strand cargo after reload',()=>{
  let g=fresh();
  gather(g,'wood10');gather(g,'wood0');tick(g,1);
  assert.equal(g.stats.limit,25);assert.equal(g.bag.count('wood'),4);
  g.command('pup','courier');
  assert.equal(g.active,undefined);
  assert.equal(g.stats.limit,14);assert.equal(g.quantity('wood'),0);
  assert.equal(g.s.pets[0].carried.wood,4);
  assert.equal(g.task().target.kind,'ore'); // No instruction to gather the same cargo twice
  tick(g,1);g=reload(g);
  g.command('pup','follow');
  assert.equal(g.s.pets[0].order,'courier');
  assert.equal(g.bag.count('wood'),0);
  tick(g,13);g=reload(g);tick(g,8);
  assert.equal(g.s.store.wood,4);assert.equal(g.active.runs,1);
  assert.equal(g.active.xp,5);
  assert.equal(g.stats.limit,25);
  assert.equal(g.transfer('wood',true),false);
  assert.equal(g.s.store.wood,4);
  gather(g,'camp');
  assert.ok(g.transfer('wood',true));
  assert.equal(g.bag.count('wood'),1);
  assert.equal(g.s.store.wood,3);
  assert.ok(g.transfer('wood',false,true));
  assert.equal(g.s.store.wood,4);
  assert.equal(g.craft('mill'),false);
  assert.equal(g.s.store.wood,4);
});

test('风栖岛 · direct wading and a bridge trade time for real timber',()=>{
  const g=fresh();
  gather(g,'wood10');go(g,'bridge');
  tick(g,5);
  const direct=reload(g);
  g.interact('bridge');
  assert.equal(g.s.built.bridge,true);
  assert.equal(g.bag.count('wood'),0);
  assert.equal(direct.bag.count('wood'),2);
  const a=go(direct,'ore0'),b=go(reload(g),'ore0');
  assert.ok(a.wet>60);assert.equal(b.wet,0);
  assert.ok(a.elapsed>b.elapsed);
  assert.equal(g.task().target.kind,'wood');
});

test('风栖岛 · a pinned node beats an animal, Tab switches, leaving and occlusion clear the action',()=>{
  const g=fresh();
  const ore=g.world.find(o=>o.id==='ore3'),wild=g.s.wild.find(o=>o.id==='mole');
  go(g,ore);
  // Two subjects on purpose. This recreates the former observation takeover.
  Object.assign(wild,{x:g.hero.x+.8,z:g.hero.z+1.9,state:'watch'});
  g.viewYaw=yawTo(g.hero,ore);
  const n=g.current();
  assert.equal(n.select.id,ore.id);
  assert.ok(n.all.length>1);
  g.cycle();assert.notEqual(g.current().select.id,ore.id);
  g.viewYaw+=Math.PI;
  assert.ok(!g.current().all.some(r=>r.id===ore.id));
  const wood=g.world.find(o=>o.id==='wood10');
  Object.assign(g.hero,{x:wood.x-1.2,z:wood.z});
  const far={id:'other',x:wood.x+1.2,z:wood.z};
  assert.equal(clearSight(g,far,Math.PI/2),false);
  assert.equal(clearSight(g,wood,Math.PI/2),true);
  assert.equal(clearSight(g,wood,-Math.PI/2),false);
});

test('风栖岛 · all crossings lead to the named action without wrapping rows at the shore',()=>{
  const g=fresh();
  for(const dest of objects){
    go(g,dest);
    assert.ok(g.choices().some(o=>o.id===dest.id),'missing action at '+dest.id);
  }
  for(const [a,b] of [['wreck','grove'],['berry5','berry6']]){
    const dest=g.world.find(o=>o.id===b);
    let from=g.world.find(o=>o.id===a);
    for(const v of trail(from,dest)){
      assert.ok(inside(v.x,v.z));
      assert.ok(distance(from,v)<42);
      from=v;
    }
    assert.ok(distance(from,dest)<.1);
  }
});

test('风栖岛 · windmill journey gives a faster wearable reward in the same world',()=>{
  let g=fresh();
  for(let i=0;i<4;i++)gather(g,g.task().target);
  assert.equal(g.quantity('wood'),4);
  assert.equal(g.quantity('ore'),4);
  const before=g.stats.sprint;
  assert.equal(g.craft('mill'),false);
  gather(g,'camp');
  assert.equal(g.menu.type,'camp');
  assert.ok(g.craft('mill'));
  g=reload(g);
  assert.equal(g.menu.type,'end');
  assert.equal(g.quantity('wood')+g.quantity('ore'),0);
  assert.ok(g.won);g.close();
  assert.equal(g.craft('mill'),false);
  assert.ok(g.wear('sail'));
  assert.equal(g.bag.count('sail'),0);
  assert.ok(g.stats.sprint>before);assert.equal(g.stats.max,132);
  assert.equal(g.stats.armor,0);
  assert.equal(reload(g).hero.slots.body,'sail');
});

function foodOffer(g,id){
  gather(g,id);
  assert.equal(g.menu.type,'observe');
  const p=g.s.wild.find(w=>w.id===id);
  g.bait(id);assert.equal(g.menu,null);
  tick(g,1.27,{angle:yawTo(p,g.hero)});
  tick(g,6);
  assert.equal(p.state,'calm');
  assert.ok(Math.cos(g.hero.yaw-yawTo(g.hero,p))>.98,'retreat while watching the animal');
  return p;
}
function approach(g,p){
  g.hero.crouch=true;
  for(let i=0;i<700&&distance(p,g.hero)>2.8;i++)g.step(1/60,{angle:yawTo(g.hero,p)});
  g.interact(p.id);
  assert.equal(p.state,'bond');
}
function pulse(g,p,hit=true){
  for(let i=0;i<180;i++){
    tick(g,1/60);
    const b=beat(p);
    if(p.phase>.211&&(b.value>b.left&&b.value<b.right)===hit){
      g.interact(p.id);return;
    }
  }
  assert.fail('heartbeat window missing');
}

test('风栖岛 · offerings cost a real item and waiting too close never grants a pet',()=>{
  const g=new Expedition('trail');
  gather(g,'hart');const w=g.s.wild[0];
  g.bait('hart');
  assert.equal(g.bag.count('berry'),2);
  tick(g,6);
  assert.equal(w.state,'bait');assert.equal(w.eating,0);
  g.interact('hart');
  assert.equal(g.s.pets.length,1);
  tick(g,17.24);
  assert.equal(w.state,'flee');
  assert.equal(g.bag.count('berry'),2);
  assert.equal(g.s.pets.length,1);
  const other=new Expedition('trail'),p=foodOffer(other,'hart');
  tick(other,.77,{angle:yawTo(other.hero,p),sprint:true});
  assert.equal(p.state,'flee');
});

test('风栖岛 · bad timing scares an animal, correct timing still needs an explicit arrangement',()=>{
  const lost=new Expedition('trail'),deer=foodOffer(lost,'hart');
  approach(lost,deer);pulse(lost,deer,false);pulse(lost,deer,false);
  assert.equal(deer.state,'flee');assert.equal(lost.s.pets.length,1);
  for(const id of ['hart','mole','fox']){
    let g=new Expedition('trail');
    const w=foodOffer(g,id);
    approach(g,w);pulse(g,w);
    assert.equal(w.beats,1);
    g=reload(g);
    assert.equal(g.bonding.beats,1);
    pulse(g,g.bonding);
    assert.equal(g.active.id,'pup');
    assert.equal(g.s.pets.find(p=>p.id===id).order,'stay');
    assert.equal(g.s.wild.some(p=>p.id===id),false);
    g=reload(g);
    assert.deepEqual(g.menu,{type:'join',id});
    g.command(id,'follow');g.close();
    assert.equal(g.active.id,id);
    assert.equal(g.s.pets[0].order,'home');
    assert.equal(g.s.pets.filter(p=>p.order==='follow').length,1);
  }
});

test('风栖岛 · the gate needs a companion there in person and the planted tree affects tomorrow',()=>{
  const g=new Expedition('trail');
  gather(g,g.task().target);gather(g,g.task().target);
  assert.equal(g.s.tracks.length,2);assert.equal(g.task().target.id,'hart');
  const w=foodOffer(g,'hart');approach(g,w);pulse(g,w);pulse(g,w);
  g.command('hart','stay');g.close();go(g,'gate');g.interact('gate');
  assert.equal(g.bag.count('seed'),0);
  g.command('hart','follow');g.interact('gate');
  assert.equal(g.bag.count('seed'),0,'a remote call does not unlock the gate');
  tick(g,12);g.interact('gate');assert.equal(g.bag.count('seed'),1);
  gather(g,'camp');const plain=reload(g);
  assert.ok(g.craft('tree'));assert.equal(g.bag.count('seed'),0);assert.ok(g.won);
  for(const s of [plain,g]){
    s.close();tick(s,2);s.command('hart','pet');
    const before=s.active.xp;
    s.rest();assert.equal(s.active.xp-before,s===g?2:0);
    assert.equal(s.s.days,2);
  }
});

test('风栖岛 · movement, manual cancellation, jumping, stamina and rolling survive save and reload',()=>{
  let g=fresh();
  g.navigate(findPlace('wreck'));
  tick(g,.41,{power:0});assert.ok(g.hero.x>0);
  tick(g,.1,{angle:0,sprint:true});
  assert.equal(g.destination,null);assert.ok(g.hero.running);
  const before=g.hero.stamina;
  g.dodge();
  tick(g,.12);assert.ok(g.hero.roll>0);
  assert.ok(g.hero.stamina<before);
  g=reload(g);assert.ok(g.hero.roll>0);tick(g,.92);assert.equal(g.hero.roll,0);
  g.jump();tick(g,.24);assert.ok(g.hero.air>.9);
  g.open('map');const y=g.hero.air;tick(g,1);assert.equal(g.hero.air,y);
  g.close();tick(g,1.1);assert.equal(g.hero.air,0);
  tick(g,1.21);assert.equal(g.hero.stamina,g.stats.max);
});

function prep(order='follow'){
  const g=new Expedition('watch');
  g.start();assert.equal(g.s.night,null);
  gather(g,'wreck');
  g.command('pup',order);
  gather(g,'camp');g.start();
  assert.ok(g.s.night);assert.equal(g.menu,null);
  return g;
}
test('风栖岛 · night outcomes separate the number defeated from damage to the lamp',()=>{
  for(const order of ['home','follow','west','east']){
    const g=prep(order);
    tick(g,80);
    const r=g.s.last;
    assert.equal(r.held,false);
    assert.equal(r.health,0);
    assert.equal(r.leaks.west+r.leaks.east,r.max);
    assert.ok(r.scores.west+r.scores.east<11);
    assert.equal(g.bag.count('wick'),1);
    assert.equal(g.s.nights,0);
    assert.equal(r.posts[0].order,order);
    if(order==='home')assert.equal(r.pets.pup,undefined);
    if(order==='west')assert.equal(r.first.side,'east');
    if(order==='east')assert.equal(r.first.side,'west');
    g.close();g.start();assert.equal(g.s.night.n,1);
    g.retreat();assert.equal(g.s.nights,0);
  }
});

test('风栖岛 · ten consecutive nights restart from camp, retain earned gear and use the previous companion',()=>{
  let g=prep();
  const pressure=[];
  for(let n=1;n<=10;n++){
    if(n>1){
      g.close();if(!g.atCamp)go(g,'camp');g.rest();
      if(g.bag.count('medal'))assert.ok(g.wear('medal'));
      g.start();assert.equal(g.stats.attack,27);
    }
    assert.equal(g.s.night.n,n);
    assert.equal(g.s.night.schedule[0].side,n%2?'west':'east');
    go(g,{x:0,z:26});
    for(let i=0;i<200&&g.s.night&&!g.s.night.foes.length;i++)tick(g,1/60);
    pressure.push(g.s.night.foes[0].max);
    tick(g,6,{attack:true});
    const saved=g.s.night.t;g=reload(g);
    assert.equal(g.s.night.t,saved);
    tick(g,60,{attack:true});
    const last=g.s.last;
    assert.ok(last.held,'night '+n);
    assert.equal(last.scores.west+last.scores.east,11);
    assert.equal(last.leaks.west+last.leaks.east,last.max-last.health);
    assert.equal(g.s.nights,n);assert.equal(g.menu.type,'end');
    assert.ok(g.owns('medal'));
    assert.ok(last.hits>0);assert.ok(last.pets.pup>0);
    g=reload(g);
    assert.deepEqual(g.menu,{type:'end',id:'watch'});
  }
  assert.ok(pressure.at(-1)>pressure[0]);
  assert.ok(levelOf(g.active).level>1);
  assert.equal(g.bag.count('medal'),0);
  assert.equal(g.hero.slots.charm,'medal');
});

test('风栖岛 · a hand-placed mark survives walking, inspection and reload without starting a journey',()=>{
  const g=fresh(),point={x:3.1,z:7.3};
  g.navigate(point,false);
  tick(g,.5);
  assert.equal(g.hero.z,21);
  assert.equal(g.target.x,point.x);
  const other=reload(g);
  assert.equal(other.destination,null);
  assert.equal(other.target.z,point.z);
  go(other,other.target);
  assert.ok(distance(other.hero,point)<.6);
  other.stop();
  assert.equal(reload(other).target.kind,'wood');
  other.navigate(findPlace('camp'),false);
  assert.equal(reload(other).selected.id,'camp');
});

test('风栖岛 · pouches show the worn tool on opening, no duplicate gear or phantom costs',()=>{
  const g=fresh();
  assert.doesNotMatch(bagScreen(g,{}),/预览 · 伐木斧/);
  assert.equal(g.wear('blade'),true);
  assert.equal(g.bag.count('blade'),0);
  gather(g,'chest0');assert.equal(g.bag.count('pack'),1);
  gather(g,'star0');gather(g,'star1');gather(g,'wood10');gather(g,'camp');
  assert.ok(g.wear('pack'));
  const inventory=g.save();
  assert.equal(g.craft('buckle'),false);
  assert.equal(inventory,g.save());
  assert.equal(g.bag.count('pack'),0);
  g.close();gather(g,'wood0');gather(g,'ore0');gather(g,'camp');
  assert.ok(g.craft('forge'));assert.equal(g.bag.count('coat'),1);
  g.close();gather(g,'chest3');
  assert.equal(g.bag.count('coat'),1);
  assert.ok(g.bag.count('star')>2);
});

test('风栖岛 · failed hand-in at a full bag leaves the windmill, cargo and rewards intact',()=>{
  const g=fresh();gather(g,'camp');
  assert.ok(g.bag.give('wood',4)&&g.bag.give('ore',4));
  g.transfer('wood',false,true);g.transfer('ore',false,true);
  assert.ok(g.bag.give('star',99*g.bag.free()));
  const before=g.save();
  assert.equal(g.craft('mill'),false);
  assert.equal(g.save(),before);
  assert.ok(g.transfer('star',false,true));
  assert.ok(g.craft('mill'));assert.equal(g.bag.count('sail'),1);
});

test('风栖岛 · an offering is one interaction, even using the last berry or stepping away',()=>{
  const g=new Expedition('trail');
  g.bag.take('berry',2);
  gather(g,'hart');g.bait('hart');
  assert.equal(g.bag.count('berry'),0);
  assert.equal(g.task().target.id,'hart');
  assert.equal(g.choices().length,0);
  assert.equal(g.s.pets.length,1);
  g.abandon();
  assert.equal(g.tempting,undefined);
  assert.equal(g.bag.count('berry'),0);
  assert.equal(g.task().target.kind,'berry');
  assert.equal(g.s.pets.length,1);
  const a=new Expedition('trail');
  const w=foodOffer(a,'hart');
  go(a,w);
  assert.ok(distance(a.hero,w)<3.5);
  assert.equal(a.choices()[0].kind,'touch');
  a.interact();assert.ok(a.bonding);
  a.abandon();assert.equal(a.bonding,undefined);
  assert.equal(reload(a).s.pets.length,1);
});

test('风栖岛 · approaching from the pouch still needs a clear line of sight and daylight',()=>{
  const g=new Expedition('trail'),w=g.s.wild[0];
  const log=g.world.find(o=>o.id==='wood10');
  Object.assign(g.hero,{x:log.x-2,z:log.z,yaw:Math.PI/2});
  Object.assign(w,{x:log.x+2,z:log.z,state:'watch'});
  const screen=()=>bagScreen(g,{item:'berry'});
  assert.doesNotMatch(screen(),/offer:hart/);
  g.bait(w.id);assert.equal(g.bag.count('berry'),3);
  Object.assign(g.hero,{z:log.z+4});g.hero.yaw=yawTo(g.hero,w);
  assert.match(screen(),/offer:hart/);
  const night=prep();
  const enemy=night.s.wild[0];
  Object.assign(enemy,{x:night.hero.x+2,z:night.hero.z,state:'watch'});
  night.hero.yaw=Math.PI/2;
  assert.doesNotMatch(bagScreen(night,{item:'berry'}),/offer:hart/);
  night.bait('hart');assert.equal(night.bag.count('berry'),3);
  assert.equal(night.tempting,undefined);
});

test('风栖岛 · the same cargo slows the hero only while nobody is sharing its weight',()=>{
  const g=fresh();
  for(let i=0;i<4;i++)gather(g,g.task().target);
  tick(g,2);
  const solo=reload(g),courier=reload(g);
  solo.command('pup','home');courier.command('pup','courier');
  assert.equal(g.stats.limit-solo.stats.limit,11);
  assert.equal(courier.stats.limit,solo.stats.limit);
  assert.ok(solo.stats.heavy);
  assert.equal(g.stats.heavy,false);
  assert.equal(courier.stats.heavy,false);
  assert.equal(g.stats.load,solo.stats.load);
  assert.equal(courier.quantity('wood'),0);
  const withPet=go(g,'camp'),alone=go(solo,'camp');
  assert.ok(alone.elapsed>withPet.elapsed);
  go(courier,'camp');tick(courier,13);
  for(const journey of [g,solo,courier]){
    assert.ok(journey.craft('mill'));
    assert.equal(journey.quantity('wood')+journey.quantity('ore'),0);
    assert.equal(journey.bag.count('sail'),1);
  }
});

test('风栖岛 · first victory with no empty slot stows one stack and keeps the medal through reload',()=>{
  const g=prep();
  const total=99*g.bag.free();
  assert.ok(g.bag.give('star',total));
  assert.equal(g.bag.free(),0);
  go(g,{x:0,z:26});tick(g,60,{attack:true});
  const returned=reload(g);
  assert.ok(returned.s.last.held);
  assert.equal(returned.s.last.stored,items.get('star').name);
  assert.equal(returned.quantity('star'),total);
  assert.equal(returned.s.store.star,99);
  assert.equal(returned.bag.count('medal'),1);
});

test('SU.32 · island page, design decision and both kinds of evidence identify the same release',async()=>{
  const read=async name=>JSON.parse(await fs.readFile(new URL('../docs/'+name,import.meta.url),'utf8'));
  const step=(await read('plan.json')).items.find(v=>v.id==='SU.32');
  const report=await read('data/acceptance/isle.json'),sim=await read('data/acceptance/isle-runs.json');
  const design=[step,...step.history].map(v=>v.acceptance?.['基础设计'])
    .find(d=>d?.work===report.work&&d.version===report.version);
  assert.ok(design?.evidence.some(e=>e.source==='docs/data/acceptance/isle.json'&&
    e.version===report.version&&e.stage==='设计取舍'&&e.result==='passed'));
  if(step.status==='doing'&&design===step.acceptance['基础设计']){
    const page=await islePage();
    assert.equal(report.version,page.version);
    assert.ok(page.body.includes('data-version="'+page.version+'"'));
    assert.doesNotMatch(page.body,/<script[^>]*\ssrc=|<link[^>]*\brel="stylesheet"/i);
  }
  assert.equal(report.work,sim.work);assert.equal(report.version,sim.version);
  const {mill,trail,watch,portrait,small,motion,taming}=report.results;
  for(const row of [mill,trail,watch,portrait,small,motion,taming]){
    assert.equal(row.version,report.version);
    assert.ok(row.completed);
    assert.equal(row.input,[mill,trail,motion].includes(row)?'keyboard + mouse':'touch');
  }
  assert.ok(motion.rolled&&motion.jumped&&motion.manual&&motion.facingRestored);
  assert.ok(mill.markRestored&&mill.switchedTarget);
  assert.equal(mill.cargo,4);assert.equal(mill.deliveries,1);
  assert.equal(mill.hand,'pick');
  assert.ok(mill.carry.buildings.mill&&mill.carry.buildings.tree);
  assert.equal(mill.carry.slot,'mill');assert.equal(mill.carry.goal,'watch');
  assert.equal(mill.carry.equipped.body,'sail');
  for(const run of [mill,trail,taming]){
    assert.equal(run.tracks,2);assert.equal(run.tree,true);
    assert.equal(run.beats.length,2);
    assert.ok(run.beats.every(({cursor,min,max})=>min<cursor&&cursor<max));
    assert.deepEqual(run.orders,[['pup','home'],['hart','follow']]);
  }
  assert.ok(watch.width>watch.height);
  assert.ok(!watch.loss.held&&watch.loss.hits===0&&watch.loss.pets.pup>0);
  assert.equal(watch.loss.n,watch.result.n);
  for(const run of [mill,watch]){
    const {result,carry}=run;
    assert.ok(result.held&&result.hits>0&&result.pets[run===mill?'hart':'pup']>0);
    assert.equal(result.scores.east+result.scores.west,11);
    assert.equal(result.health+result.leaks.east+result.leaks.west,result.max);
    assert.equal(carry.equipped.charm,'medal');assert.equal(carry.day,2);
  }
  assert.ok(small.width<=320);
  for(const run of [small,portrait]){
    assert.ok(run.width<run.height);
    assert.equal(run.fed,2);assert.equal(run.xp,3);
    assert.equal(run.returned,2);assert.equal(run.reopened,'axe');
  }
  assert.deepEqual(sim.routes.map(r=>r.bridge),[false,true]);
  for(const r of sim.routes)assert.equal(r.reached,r.places*(r.places-1));
  assert.ok(sim.bridge[0].wetSeconds>0&&sim.bridge[1].wetSeconds===0);
  assert.ok(sim.bridge[0].wood>sim.bridge[1].wood&&sim.bridge[0].seconds>sim.bridge[1].seconds);
  const load=Object.fromEntries(sim.packing.map(r=>[r.order,r]));
  assert.ok(load.home.heavy&&!load.follow.heavy);
  assert.ok(load.home.arrival>load.follow.arrival);
  assert.ok(load.courier.load<load.home.load);
  assert.equal(sim.watch.length,8);
  assert.equal(sim.nights.length,10);
  assert.ok(sim.nights.at(-1).foe>sim.nights[0].foe);
});
