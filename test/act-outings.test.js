import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run, shoot } from '../src/act/sim.js';
import { startMeta, nextRun } from '../src/act/world.js';
import { outingsToday } from '../src/act/outings.js';
import { THINGS } from '../src/act/mods/things.js';
import { watchWithTown } from '../scripts/twilight.mjs';
import { workshop } from '../scripts/daybreak.mjs';

await R.init();
const spec=watchWithTown(workshop());
const mod=(sc,id)=>sc.mods.find(m=>m.id===id);
const close=sc=>{sc.cb.nav.dispose();sc.phys.world.free();};
const go=(sc,[x,z])=>{
  sc.ch.teleport([x,sc.level.groundAt(x,z)+.06,z],0);
  run(sc,.18);
};
const use=sc=>run(sc,.08,t=>({talk:t<.02}));
const status=(sc,id)=>mod(sc,'things').readout().outings.find(a=>a.id===id);
const fire=(sc,[x,z],y=1.24)=>{
  return shoot(sc,[x,sc.level.groundAt(x,z)+y,z],{after:1.28});
};

test('每条短途声明触发动作。老作品缺这项时，三天的路线、动作和奖励都保持原样',()=>{
  const legacy=structuredClone(spec);
  assert.deepEqual(spec.waves.watch.outings.map(o=>o.trigger),['jump','shoot','reach']);
  for(const o of legacy.waves.watch.outings) delete o.trigger;
  for(let cycle=0;cycle<3;cycle++){
    assert.deepEqual(outingsToday({...legacy,cycle}),outingsToday({...spec,cycle}));
  }
});

test('三次清晨只给三种近郊选择。实跳、实射、领取与回程独立，次日换路', { timeout:120000 },()=>{
  const days=new Map();
  let meta=startMeta(spec);
  for (let day=0;day<3;day++){
    const sc=makeScene(R,spec,{combat:true,meta});
    try {
      const things=mod(sc,'things'), waves=mod(sc,'waves');
      const areas=outingsToday(sc.level);
      assert.equal(areas.length,3);
      for(const a of areas){
        const variants=days.get(a.id) || new Set();
        variants.add(JSON.stringify(a.steps));days.set(a.id,variants);
        assert.equal(status(sc,a.id).taken,false);
        go(sc,a.hide);
        assert.notEqual(things.readout().near?.id,a.id,'未找到线索不能直接取');
      }
      for(const a of areas){
        if(a.kind==='bloom') {
          for(const [i,p] of a.steps.entries()){
            go(sc,p);
            assert.equal(status(sc,a.id).progress,i,'走上花没有触发');
            run(sc,1.14,t=>({jump:t<.06}));
            assert.equal(status(sc,a.id).progress,i+1);
          }
        } else if(a.enemy){
          const f=sc.cb.foes.find(v=>v.id===a.enemy);
          assert.ok(f.dormant);
          for(const p of a.steps) go(sc,p);
          assert.ok(!f.dormant && !status(sc,a.id).ready);
          assert.ok(Math.hypot(f.ch.feet[0]-a.guard[0],f.ch.feet[2]-a.guard[1])<.75);
          for(let i=0;i<4 && f.hp>0;i++) shoot(sc,f,{after:1.28});
          assert.ok(f.hp<=0,'弓手所在位置应允许反击');
        } else {
          go(sc,[0,-15]);
          if(sc.cb.weapon!=='bow')assert.ok(sc.world.equip.put('field-bow'));
          fire(sc,[0,-19],7);
          assert.equal(status(sc,a.id).progress,0,'射空无效');
          for(const [i,p] of a.steps.entries()){
            const tr=fire(sc,p);
            const release=tr.findIndex(t=>t.events.some(e=>e.type==='shoot' && e.by==='hero'));
            const arrow=tr[release]?.events.find(e=>e.type==='shoot' && e.by==='hero').projectile;
            const impact=tr.findIndex(t=>t.events.some(e=>e.type==='arrowStuck' && e.projectile===arrow));
            assert.ok(release>=0 && impact>release);
            assert.equal(status(sc,a.id).progress,i+1);
          }
        }
        assert.ok(status(sc,a.id).ready);
        go(sc,a.hide);
        const before=sc.world.bag.count(a.item);
        use(sc);
        assert.match(things.choice().options[0].name,/回营/);
        assert.equal(sc.world.bag.count(a.item),before+a.count);
        if(day===0 && a.kind==='bloom') {
          things.cancel();use(sc);
          assert.equal(sc.world.bag.count(a.item),before+a.count);
          assert.equal(things.choice(),null);
        } else {
          things.choose(0);
          assert.ok(Math.hypot(sc.ch.feet[0]-8.4,sc.ch.feet[2]-1)<.25);
        }
        assert.ok(waves.waitingForCall() && !waves.held);
      }
      assert.ok(mod(sc,'line').build('post1','turret'));
      assert.ok(waves.call());
      run(sc,.1);
      assert.ok(!things.shapes().some(s=>s.model==='tracks'));
      meta=nextRun(sc.world.meta(),spec,{rest:true}).meta;
    } finally {close(sc);}
  }
  for(const v of days.values()) assert.equal(v.size,3);
  const day=n=>outingsToday({waves:spec.waves,cycle:n});
  assert.deepEqual(day(3),day(0));
});

test('追踪后盗猎者真的放箭，清场领令招林卫，林卫也要等箭飞到目标', { timeout:60000 },()=>{
  const meta=startMeta(spec);
  meta.bag=[]; // earlier save without the sidearm
  const sc=makeScene(R,spec,{combat:true,meta});
  try {
    const a=outingsToday(sc.level).find(r=>r.enemy);
    const f=sc.cb.foes.find(f=>f.id===a.enemy);
    assert.equal(sc.world.bag.count('field-bow'),1);
    assert.ok(f.dormant);
    for(const p of a.steps) go(sc,p);
    assert.ok(!f.dormant);
    const tr=run(sc,3.6);
    const released=tr.findIndex(t=>t.events.some(e=>e.type==='shoot'&&e.by===f.id));
    assert.ok(released>=0);
    assert.ok(tr.findIndex(t=>t.events.some(e=>e.type==='arrowHit'&&e.by===f.id))>released);
    assert.ok(sc.cb.hero.hp<sc.cb.hero.hpMax);
    assert.ok(sc.world.equip.put('field-bow'));
    for(let i=0;i<4 && f.hp>0;i++) shoot(sc,f,{after:1.28});
    assert.ok(f.hp<=0);
    go(sc,a.hide);use(sc);
    const things=mod(sc,'things');
    assert.equal(sc.world.bag.count('ranger'),1);
    things.choose(0);
    const line=mod(sc,'line');
    assert.ok(line.build('post1','longbow'));
    assert.equal(sc.world.bag.count('ranger'),0);
    assert.ok(mod(sc,'waves').call());
    const defense=run(sc,14);
    // Formation changes can turn the first shot into a ground hit. Match
    // every actual hit to its own release, never to a different arrow.
    const releases=new Map(),stuck=new Set(),hits=new Set();
    for(const [i,frame] of defense.entries()){
      for(const e of frame.events) if(e.by?.includes('longbow')){
        if(e.type==='shoot') releases.set(e.projectile,i);
        if(e.type==='arrowStuck') stuck.add(e.projectile);
      }
      for(const e of frame.mods) if(e.type==='shot' && e.by.includes('longbow')){
        assert.ok(releases.get(e.projectile)<i && e.elapsed>0);
        hits.add(e.projectile);
      }
    }
    assert.ok(hits.size>0);
    for(const id of stuck) assert.ok(!hits.has(id));
  } finally {close(sc);}
});

test('换枪、换货物名、把靶标改画成花并撤掉驿火，仍能瞄准、实射、领取、回到出生地',()=>{
  const alt=structuredClone(spec);
  delete alt.waves.watch.beacons;
  const d=alt.items.find(d=>d.id===alt.start.bag[0].item);
  Object.assign(d,{name:'试炼短铳',id:'other-arm',fight:{weapon:'pistol'}});
  alt.start.bag[0].item=d.id;
  const mine=alt.waves.watch.outings.find(a=>a.kind==='ore');
  Object.assign(mine,{kind:'bloom',target:'花心',action:'射花心',trigger:'shoot'});
  alt.items.find(i=>i.id===mine.item).name='铜芯';
  const sc=makeScene(R,alt,{combat:true});
  try{
    const area=outingsToday(sc.level).find(a=>a.id===mine.id);
    assert.ok(area.reward.includes('铜芯'));
    go(sc,[0,-15]);
    assert.match(status(sc,area.id).text,/远程.*花心/);
    assert.ok(mod(sc,'things').shapes().some(s=>s.model==='bloom' && s.aim));
    assert.equal(sc.world.equip.swapWeapon(),d.id);
    fire(sc,area.steps[0]);
    assert.equal(status(sc,area.id).ready,true);
    go(sc,area.hide);use(sc);
    const things=mod(sc,'things');
    assert.match(things.choice().about,/铜芯/);
    things.choose(0);
    assert.ok(Math.hypot(sc.ch.feet[0]-alt.spawn[0],sc.ch.feet[2]-alt.spawn[2])<.3);
  }finally{close(sc);}
});

test('旧档只补数据里声明的非卖品。满包等空位，落地或在身上的装备不复制',async()=>{
  const {createWorld}=await import('../src/act/world.js');
  const {BAG_SIZE}=await import('../src/act/items.js');
  const starter=spec.start.bag[0].item;
  const make=meta=>createWorld({start:spec.start,items:spec.items,place:spec.name,meta});
  const save=startMeta(spec);
  save.bag=Array.from({length:BAG_SIZE},()=>({item:'axe',n:1}));
  const w=make(save);
  assert.equal(w.bag.count(starter),0);
  w.bag.take('axe',1);w.step();w.step();
  assert.equal(w.bag.count(starter),1);
  assert.ok(!w.state.counts.got);
  save.bag=[];
  save.world[spec.name]={ground:[{item:starter,n:1}]};
  assert.equal(make(save).bag.count(starter),0);
  save.world={};save.equip.weapon=starter;
  assert.equal(make(save).bag.count(starter),0);
  assert.equal(make(save).bag.count('camp-blade'),0);
});

test('营地没有过路物资。四个采集点可达，收获跨存档保留，隔天才补充', {timeout:60000},()=>{
  const deposits=spec.pieces.filter(p=>p.kind==='pickup');
  assert.equal(deposits.length,4);
  assert.ok(deposits.every(p=>p.gather && p.restock==='period'));
  const sc=makeScene(R,spec,{combat:true,meta:startMeta(spec)});
  let save;
  try {
    const t=mod(sc,'things');
    sc.level.waves.watch.places=sc.level.waves.watch.places.map(p=>p.map((v,i)=>i===3?'新的展示文案':v));
    assert.equal(t.supplyPlace('amber'),'晶矿');
    assert.equal(t.supplyPlace('ranger'),'北关哨所');
    for(const p of deposits) {
      const [x,,z]=p.at;
      const field=spec.pieces.find(p=>p.kind==='terrain');
      for(const road of field.features.filter(f=>f.type==='road')) {
        const [a,b]=road.from, u=road.to[0]-a, v=road.to[1]-b;
        const k=Math.max(0,Math.min(1,((x-a)*u+(z-b)*v)/(u*u+v*v)||0));
        const edge=Math.hypot(x-a-k*u,z-b-k*v)-road.w/2;
        // Include the painted shoulder of terrain.js as well as interaction reach.
        assert.ok(edge>THINGS.reach+.8,p.id+' can be gathered from the road');
      }
      const before=sc.world.bag.count(p.item);
      go(sc,[x+1.12,z]);
      assert.equal(sc.world.bag.count(p.item),before);
      assert.equal(t.readout().near?.id,p.id,p.id+'没有交互');
      use(sc); use(sc);
      assert.equal(sc.world.bag.count(p.item),before+p.n);
      assert.equal(t.readout().pickups.includes(p.id),false);
    }
    assert.equal(t.supplyPlace('amber'),'前线补给所');
    for(const id of ['cargo','battlement']){
      const {at:[x,y,z],drops}=sc.level.spots.find(p=>p.id===id);
      const {item,n}=drops[0],before=sc.world.bag.count(item);
      go(sc,[x,z+1.45]);
      assert.notEqual(t.readout().near?.id,id,'cannot open a chest from below');
      sc.ch.teleport([x,y+.05,z+1.45],0);
      run(sc,.18);
      assert.ok(sc.ch.grounded);
      assert.equal(t.readout().near?.id,id);
      use(sc);use(sc);
      assert.equal(sc.world.bag.count(item),before);
      const box=t.chest(id);
      assert.equal(box.list().length,1,'重复开启不刷新');
      assert.ok(box.take(box.list()[0],n));
      assert.equal(sc.world.bag.count(item),before+n);
    }
    save=sc.world.meta();
  } finally {close(sc);}
  for(const fresh of [false,true]){
    const meta=fresh ? nextRun(structuredClone(save),spec,{rest:true}).meta : structuredClone(save);
    const here=makeScene(R,spec,{combat:true,meta});
    try {
      const t=mod(here,'things');
      for(const p of deposits)assert.equal(t.readout().pickups.includes(p.id),fresh,p.id);
    } finally {close(here);}
  }
});

test('预留伙伴栏和后续波次不预建物理身体，只在出场时创建一次',()=>{
  const sc=makeScene(R,spec,{combat:true});
  try {
    run(sc,.24);
    const all=sc.cb.fighters;
    const asleep=all.filter(f=>f.dormant);
    assert.ok(asleep.length>0 && asleep.some(f=>f.side==='ally'));
    assert.ok(asleep.every(f=>!f.ch.hasBody));
    const wave=asleep.find(f=>f.wake && f.side==='foe');
    sc.cb.wake(wave.wake);
    const awake=asleep.filter(f=>f.wake===wave.wake);
    assert.ok(awake.every(f=>f.ch.hasBody && f.ch.collider.isEnabled()));
    assert.ok(asleep.filter(f=>!awake.includes(f)).every(f=>!f.ch.hasBody));
    const body=wave.ch.collider;
    sc.cb.wake(wave.wake);
    assert.equal(wave.ch.collider,body);
    const ally=asleep.find(f=>f.side==='ally');
    assert.ok(ally.ch.collider.isSensor() && !ally.ch.collider.isEnabled());
  } finally {close(sc);}
});
