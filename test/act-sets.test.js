// The sets of the camp: pieces earned by playing one way, worn together for that way's own.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {workshop} from '../scripts/daybreak.mjs';
import {twilight} from '../scripts/twilight.mjs';
import {makeScene,run} from '../src/act/sim.js';
import {startMeta,campMorning} from '../src/act/world.js';
import {cleanMeta} from '../src/act/save.js';
import {checkQuests} from '../src/act/quests.js';
import {checkLooks} from '../src/act/looks.js';
import {WEAPONS} from '../src/act/combat.js';
import {bagPanel} from '../src/act/panel.js';
import {nextThing} from '../src/act/guide.js';

await R.init();
const spec=twilight(workshop());
const ids=spec.quests.map(q=>q.id);
const kits=[...new Map(spec.items.filter(d=>d.set).map(d=>[d.set.id,d.set])).values()];
const pack=(items)=>{const m=startMeta(spec);m.bag.push(...items.map(item=>({item,n:1})));return m;};
function start(fn,meta){
  const s=makeScene(R,spec,{combat:true,meta});
  try{run(s,.1);return fn(s);}finally{s.cb.nav.dispose();s.phys.world.free();}
}
const kept=(s)=>cleanMeta(JSON.parse(JSON.stringify(s.world.meta())),{items:s.world.items,quests:ids}).meta;
const feat=(s,id,n=1)=>{const seen=[];const off=s.world.on('*',e=>seen.push(e));for(let i=0;i<n;i++)s.world.emit('feat',{id});run(s,.05);off?.();return seen;};

test('四套各两件，数据没错，样子有，每件都说清要做什么',()=>{
  assert.equal(kits.length,4);
  assert.deepEqual(checkQuests(spec.quests,{items:new Set(spec.items.map(i=>i.id))}),[]);
  assert.deepEqual(checkLooks(spec.items,WEAPONS),[]);
  for(const k of kits)assert.deepEqual(spec.items.filter(d=>d.set?.id===k.id).map(d=>d.slot).sort(),['body','charm']);
  assert.ok(spec.quests.every(q=>q.text && q.auto && q.set));
});

test('做到就到手：不用接也不用交，进度留到第二天，做完只给一次',()=>{
  const meta=start(s=>{
    assert.ok(ids.every(id=>s.world.state.quests[id].state==='active'));
    let seen=feat(s,'backstab');
    assert.deepEqual(seen.filter(e=>e.type==='quest-step').map(e=>[e.id,e.n,e.of]),[['set-night-cloak',1,2]]);
    assert.equal(s.world.bag.count('night-cloak'),0);
    return kept(s);
  });
  start(s=>{
    const seen=feat(s,'backstab');
    assert.ok(seen.some(e=>e.type==='quest' && e.id==='set-night-cloak' && e.state==='done'));
    assert.equal(s.world.bag.count('night-cloak'),1);
    feat(s,'backstab',3);
    assert.equal(s.world.bag.count('night-cloak'),1);assert.equal(s.world.bag.count('night-bell'),1);
    feat(s,'backstab',9);assert.equal(s.world.bag.count('night-bell'),1);
    assert.deepEqual(s.world.quests.lines(),[]); // never a line on the screen
  },campMorning(meta,spec,{forts:[]}));
});

test('背包满了先欠着，腾出地方就给',()=>start(s=>{
  const {bag}=s.world;
  while(bag.give('camp-blade',1,{quiet:true}));
  feat(s,'backstab',2);assert.equal(s.world.state.quests['set-night-cloak'].state,'active');
  bag.take('camp-blade',1);run(s,.1);
  assert.equal(bag.count('night-cloak'),1);
}));

test('穿齐两件才有整套的加成，脱一件就没了',()=>start(s=>{
  const {equip}=s.world, H=s.cb.hero;
  assert.ok(equip.put('archer-cape'));run(s,.05);
  assert.ok(Math.abs((H.rangedMul||1)-1.1)<1e-6);
  assert.ok(equip.put('archer-eye'));run(s,.05);
  assert.deepEqual(equip.sets(),['archer']);
  assert.ok(Math.abs(H.rangedMul-1.1*1.15*1.2)<1e-6,String(H.rangedMul));
  equip.off('charm');run(s,.05);assert.ok(Math.abs(H.rangedMul-1.1)<1e-6);
  assert.ok(equip.put('tamer-coat')&&equip.put('tamer-whistle'));run(s,.05);
  assert.equal(H.patrols,1);assert.ok(H.petMul>1.4);
},pack(['archer-cape','archer-eye','tamer-coat','tamer-whistle'])));

test('真打出来的算数：背刺、弩打倒、伙伴打倒各记各的',()=>start(s=>{
  const seen=[];s.world.on('feat',e=>seen.push(e.id));
  s.cb.testing={hero:true};
  let f=s.cb.foes.find(o=>o.id==='orchard-kind5-0');
  const put=(d)=>{f.ch.teleport([0,s.level.groundAt(0,-24+d)+.05,-24+d],0);f.ch.yaw=0;f.dormant=false;f.obscured=false;f.freeze=99;f.aware=false;f.alert=0;};
  s.ch.teleport([0,s.level.groundAt(0,-24)+.05,-24],0);s.ch.yaw=0;put(3);
  let cut=false;
  for(let i=0;i<240&&!cut;i++)cut=run(s,1/60,()=>({move:[0,1],crouch:true,attack:!!s.cb.sneakable?.(f)||Math.hypot(f.ch.feet[0]-s.ch.feet[0],f.ch.feet[2]-s.ch.feet[2])<1.5&&i%20===0})).some(r=>r.events.some(e=>e.type==='takedown'));
  assert.ok(seen.includes('backstab'),'背刺 '+seen);
  assert.ok(s.world.equip.put('field-bow'));run(s,.3);
  f=s.cb.foes.find(o=>o.id==='orchard-kind5-1');
  s.ch.teleport([0,s.level.groundAt(0,-24)+.05,-24],0);put(8);f.hp=1;
  const a=s.ch.feet,from=[a[0],a[1]+1.2,a[2]],b=f.ch.feet,to=[b[0],b[1]+f.ch.T.height*.55,b[2]];
  const aim={from,dir:to.map((v,i)=>v-from[i])};
  for(let i=0;i<150;i++)run(s,1/60,()=>({view:'shoulder',camYaw:0,aim,attackPressed:i===0||i===40||i===90}));
  assert.ok(seen.includes('shot'),'弩 '+seen);
  // a partner's kill: the bus tells who did it
  const g=s.cb.foes.find(o=>o.id==='orchard-kind5-2');
  s.cb.allies.push({id:'pal',gone:true,ch:g.ch});
  s.cb.events.push({type:'down',by:'pal',to:g.id});s.world.step?.(1/60,[]);
  assert.ok(seen.includes('pet'),'伙伴 '+seen);
}));

test('背包有套装一页：写着要做什么、做了多少，一下穿整套；指路不理它们',()=>start(s=>{
  const p=bagPanel(s.world,{hero:s.cb.hero});
  assert.ok(p.tabs().some(t=>t.id==='sets'));
  const cell=()=>p.sections('sets')[0].cells.find(c=>c.kit.set.id==='night');
  assert.match(cell().sub,/0\/2 · 从背后偷袭 0\/2/);
  feat(s,'backstab',5);assert.match(cell().sub,/可以穿了/);
  const d=p.detail(cell());assert.equal(d.actions[0].label,'穿上整套');
  assert.match(p.act(cell(),'kit'),/夜行套/);assert.equal(cell().sub,'已穿齐');
  assert.ok(!/undefined|NaN/.test(JSON.stringify([d.lines,p.detail(cell()).lines])));
  console.log(d.lines.join('\n'));
  const n=nextThing({level:s.level,world:s.world,quests:s.level.quests});
  assert.ok(!n || !/套|斗篷|披肩/.test(n.text||''));
}));

test('测试菜单一下给齐：法杖和四套能穿，四种野生伙伴直接入队，一只随身',()=>start(s=>{
  const {bag,equip}=s.world, grant=spec.line.camp.grants.find(g=>g.once), pets=s.mods.find(m=>m.id==='pets');
  assert.equal(grant.items.length,9);
  for(const g of spec.line.camp.grants)for(const p of g.items)assert.ok(bag.give(p.item,p.n,{quiet:true}),p.item+' 放不下');
  assert.ok(equip.put('staff')&&equip.put('star-robe')&&equip.put('star-ring'));run(s,.1);
  assert.deepEqual(equip.sets(),['mage']);
  assert.equal(pets.befriend(),4);run(s,1);
  assert.ok(s.cb.foes.filter(f=>f.pet).every(f=>f.gone),'野外不再多出一只');
  const crew=s.world.state.crew.roster;
  assert.deepEqual(crew.map(r=>r.duty).sort(),['carry','rest','rest','rest']);
  assert.equal(pets.arrival,null);
  const near=pets.actor(crew.find(r=>r.duty==='carry').id);
  assert.ok(Math.hypot(near.ch.feet[0]-s.ch.feet[0],near.ch.feet[2]-s.ch.feet[2])<8,'随身的就在身边');
  assert.equal(pets.befriend(),0);
}));
