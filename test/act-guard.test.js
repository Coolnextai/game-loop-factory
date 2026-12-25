// Scrolls, detached controls and actual combat share the same whitebox scene.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import {makeScene,run} from '../src/act/sim.js';
import {checkField} from '../src/act/field.js';
import {checkModes,createTopView} from '../src/act/modes.js';
import {nextRun} from '../src/act/world.js';
import {workshop} from '../scripts/daybreak.mjs';
import {watchWithTown} from '../scripts/twilight.mjs';

await R.init();
const yard=JSON.parse(fs.readFileSync(new URL('../src/act/levels/yard.json',import.meta.url)));
const camp=watchWithTown(workshop());
function play(t,spec=yard){
  const sc=makeScene(R,spec,{combat:true});
  t.after(()=>{sc.cb.nav.dispose();sc.phys.world.free();});
  run(sc,.2);
  const mod=id=>sc.mods.find(m=>m.id===id);
  return {...sc,sc,mod,field:mod('field'),line:mod('line'),waves:mod('waves')};
}

test('元素面板和商人共用库存、价格和背包。存留的卷轴过夜不补发',t=>{
  const {sc,mod,world,field}=play(t,camp);
  const shop=mod('people').shop(camp.field.vendor);
  const left=()=>shop.stock().find(e=>e.item==='water-scroll').n;
  const {wallet}=world.state, before=wallet.gold, stock=left();
  field.open(true);
  const ops=field.choice().options.slice(0,4);
  assert.deepEqual(ops.map(o=>o.price),[2,4,4,6]);
  for(const [i,o] of ops.entries()){
    assert.ok(o.disabled && !o.n);
    field.choose(i);assert.equal(field.armed,null);
  }
  assert.equal(wallet.gold,before);
  assert.ok(field.buy('water'));assert.equal(left(),stock-1);
  assert.equal(shop.buy('water-scroll'),'');assert.equal(left(),stock-2);
  assert.equal(wallet.gold,before-4);
  field.choose(0);field.pointAt([1,0,6]);run(sc,.1);
  assert.equal(world.bag.count('water-scroll'),1);
  assert.equal(field.readout().pools[0].kind,'water');
  const dawn=nextRun(world.meta(),camp,{rest:true}).meta;
  assert.equal(dawn.bag.find(e=>e.item==='water-scroll').n,1);
  assert.equal(left(),stock-2);
});

test('撤回、射程外、施放前背包变化均不施法，只有成功落地扣一张，冷却不返还',t=>{
  const {field,sc,world}=play(t);
  const count=()=>world.bag.count('water-scroll'), p=[3,0,5];
  field.open(true);assert.ok(field.buy('water'));field.choose(0);
  field.pointAt([300,0,300]);run(sc,.08);
  assert.equal(field.armed,'water');assert.equal(count(),1);
  field.pointAt(p);field.cancel();run(sc,.08);
  assert.equal(count(),1);assert.equal(field.cooldown,0);
  field.open(true);field.choose(0);field.pointAt(p);
  assert.ok(world.bag.take('water-scroll'));run(sc,.08);
  assert.equal(field.readout().pools.length,0);assert.equal(field.cooldown,0);
  field.open(false);assert.ok(field.buy('water'));field.choose(0);
  const trace=run(sc,.1,()=>({talk:true,camYaw:0}));
  assert.equal(trace.flatMap(q=>q.world || []).filter(e=>e.type==='used' && e.item==='water-scroll').length,1);
  assert.equal(count(),0);assert.ok(field.cooldown>0);
  run(sc,3.2);field.open(false);field.choose(0);
  assert.equal(field.armed,null);assert.equal(count(),0);
});

test('买不起、卖完、错误配置都不能免费施放，搬运物不依赖商店',t=>{
  const {world,field}=play(t,{...yard,start:{...yard.start,gold:41}});
  for(let i=0;i<20;i++)assert.ok(field.buy('water'));
  assert.equal(world.state.wallet.gold,1);
  assert.equal(field.buy('ice'),false);
  assert.equal(world.bag.count('ice-scroll'),0);
  assert.equal(world.state.wallet.gold,1);
  world.state.wallet.gold=8;
  assert.equal(field.buy('water'),false);
  assert.equal(world.state.wallet.gold,8);
  assert.equal(world.bag.count('water-scroll'),20);
  const cfg=structuredClone(camp.field);
  assert.throws(()=>checkField(cfg,camp.items,[]),/商人/);
  cfg.scrolls.fire=cfg.scrolls.ice;
  assert.throws(()=>checkField(cfg,camp.items),/卷轴/);
  const simple=structuredClone(yard);
  delete simple.field.scrolls; delete simple.modes;
  const other=play(t,simple);other.field.open(true);
  assert.ok(other.field.choice().options.length && other.field.choice().options.every(o=>o.cargo));
  assert.equal(other.field.buy('water'),false);
  other.modes.set('top');assert.equal(other.modes.setAssist(true),false);
});

test('俯视连续转向不漂移，俯仰不反转、距离不突变，转动后按屏幕方向平移',()=>{
  const v=createTopView(),focus=[3,5,1];
  v.start(focus,0);
  const radius=()=>Math.hypot(...v.where().pos.map((n,i)=>n-focus[i]));
  const r=radius();
  for(let i=0;i<15;i++)v.step(.01,{turn:[.045,-.03]});
  assert.ok(Math.abs(v.yaw-.675)<1e-6 && v.pitch>35 && v.pitch<37);
  assert.deepEqual(v.where().look,focus);assert.ok(Math.abs(radius()-r)<1e-6);
  v.step(0,{turn:[4*Math.PI,3]});assert.equal(v.pitch,88);
  v.step(0,{turn:[0,-3]});assert.equal(v.pitch,22);
  v.step(.1,{pan:[0,1]});assert.ok(v.focus[0]>3 && v.focus[2]>1);
  v.start(focus,0);assert.equal(v.pitch,62);
  assert.ok(checkModes({assist:'yes'}).length);
});

for(const ranged of [false,true])test('俯视守卫使用'+(ranged?'已装备的弩瞄准、发射、装填':'剑绕过石块迎击')+'，不消耗物资，回到身体立即交还',t=>{
  const {sc,world,field,modes,waves,cb,ch,line}=play(t);
  if(ranged)assert.ok(world.equip.put('bow'));
  else assert.ok(world.bag.take('bow'));
  assert.equal(modes.setAssist(true),false);
  modes.set('top');
  const start=[...ch.feet];
  assert.ok(field.buy('thunder'));
  const gold=world.state.wallet.gold;
  assert.ok(waves.call());
  run(sc,3,()=>({attack:true,move:[-1,0]}));
  assert.deepEqual(modes.body({attack:true}).move,[0,0]);
  assert.ok(Math.hypot(ch.feet[0]-start[0],ch.feet[2]-start[2])<.15);
  assert.ok(modes.setAssist(true));
  const trace=run(sc,5,()=>({attack:true,move:[-1,0],talk:true,power:true,camYaw:-2}));
  const events=trace.flatMap(q=>q.events).filter(e=>e.by==='hero');
  assert.ok(events.some(e=>e.type==='hit' && e.dmg>0 && e.to!=='flake' && e.to!=='target'));
  if(ranged)assert.ok(events.some(e=>e.type==='shoot'));
  else assert.ok(trace.some(q=>q.feet[2]>5 && Math.abs(q.feet[0])>.5));
  assert.ok(!line.lost && world.state.wallet.gold>=gold);
  assert.equal(world.bag.count('thunder-scroll'),1);
  assert.equal(field.cooldown,0);assert.equal(field.held,null);
  modes.setAssist(false);assert.equal(modes.body({attack:true}).attack,undefined);
  modes.setAssist(true);modes.set('body');
  const manual={move:[.2,.5]};
  assert.equal(modes.body(manual),manual);assert.equal(modes.assist,false);
  assert.equal(cb.hero.buf.attack,0);assert.notEqual(cb.hero.act?.kind,'aim');
  modes.set('top');assert.ok(!modes.assist);
});

test('营地外只防身，不打靶、不碰休息的野生伙伴，敌人消失后在委托处巡逻',t=>{
  const spec=structuredClone(yard);
  spec.spawn=[-18,0,8];
  spec.pieces=spec.pieces.filter(p=>p.id!=='spar'); // the sparring partner fights back: not of this
  spec.pieces.find(p=>p.id==='flake').at=[-17,0,6];
  spec.pieces.push({kind:'foe',id:'attacker',type:'dog',at:[-13,0,8],ground:true});
  const {sc,ch,cb,modes}=play(t,spec);
  const start=[...ch.feet];
  modes.set('top');modes.setAssist(true);
  const patrol=run(sc,12);
  const events=patrol.flatMap(q=>q.events);
  const hits=events.filter(e=>e.type==='hit' && e.by==='hero');
  assert.deepEqual([...new Set(hits.map(e=>e.to))],['attacker']);
  assert.ok(cb.foes.find(f=>f.id==='flake').asleep);
  const range=patrol.slice(-240).map(q=>Math.hypot(q.feet[0]-start[0],q.feet[2]-start[2]));
  assert.ok(Math.max(...range)<6.5 && Math.max(...range)-Math.min(...range)>1);
});

test('卷轴能分批囤到下一夜，冷却只阻止施放。付不起整组时不扣钱或库存',t=>{
  const {world,field,mod,sc}=play(t,camp);
  const shop=mod('people').shop(camp.field.vendor);
  const left=()=>shop.stock().find(s=>s.item==='water-scroll').n;
  const coins=()=>world.state.wallet.gold, bag=()=>world.bag.count('water-scroll');
  const gold=coins(),stock=left();
  field.open(true);
  assert.ok(field.choice().options[0].bulk);
  assert.ok(field.buy('water',5) && field.buy('water',5));
  assert.deepEqual([left(),coins(),bag()],[stock-10,gold-20,10]);
  field.choose(0);field.pointAt([1,0,6]);run(sc,.1);
  assert.ok(field.cooldown>0);
  field.open(true);
  assert.ok(field.choice().options[0].disabled && field.buy('water',5));
  field.choose(0);assert.equal(field.armed,null);assert.equal(bag(),14);
  assert.equal(nextRun(world.meta(),camp,{rest:true}).meta.bag.find(s=>s.item==='water-scroll').n,14);
  world.state.wallet.gold=9;
  for(const n of [5,0,-1,1.3,NaN,Infinity,100]){
    assert.equal(field.buy('water',n),false);
    assert.deepEqual([left(),coins(),bag()],[stock-15,9,14]);
  }
});

test('空闲在附近巡逻，守营主动离开原地、走射再自动拔刀。两种武器仍在',t=>{
  const {sc,modes,world,waves,ch,cb}=play(t,camp);
  const start=[...ch.feet], d=p=>Math.hypot(p[0]-start[0],p[2]-start[2]);
  modes.set('top');modes.setAssist(true);
  const idle=run(sc,6).map(q=>d(q.feet));
  assert.ok(Math.max(...idle)>2 && Math.max(...idle)<6.6);
  modes.setAssist(false);
  assert.equal(world.bag.count('field-bow'),1);
  const sword=world.equip.slots.weapon;
  assert.ok(waves.call());modes.setAssist(true);
  let far=false,close=false,stride=0,first;
  for(let i=0;i<150 && !close;i++){
    const hits=run(sc,.1).flatMap(q=>q.events).filter(e=>e.by==='hero');
    if(hits.some(e=>e.type==='shoot')){
      first ||= [...ch.feet];
      stride=Math.max(stride,Math.hypot(first[0]-ch.feet[0],first[2]-ch.feet[2]));
      far=true;
    }
    if(far && !cb.hero.wpn.aim && hits.some(e=>e.type==='hit' && e.dmg>0))close=true;
  }
  assert.ok(far && close && stride>.35,JSON.stringify({far,close,stride}));
  assert.equal(world.equip.slots.weapon,sword);
  assert.equal(world.bag.count('field-bow'),1);
});

test('默认纵队不指定兵种仍有侧翼。后排射击、前排拆墙破塔，损毁释放占地',t=>{
  const classic=structuredClone(camp);
  delete classic.line.squad.columns;
  delete classic.line.squad.redoubts;
  delete classic.line.squad.rally;
  const {sc,line,waves}=play(t,classic);
  const place=(x,z)=>[x,sc.level.groundAt(x,z),z];
  const tower=line.buildAt(place(.5,6),'turret'),wall=line.buildAt(place(0,11),'barricade');
  assert.ok(tower && wall && waves.call());
  run(sc,3);
  const list=line.threats, captain=list.find(f=>f.squadRole==='captain'),archer=list.find(f=>f.squadRole==='archer');
  assert.ok(captain && archer && list.some(f=>f.squadRole==='flank'));
  assert.ok(list.every(f=>f.squadLead===captain.id));
  assert.ok(archer.ch.feet[2]-captain.ch.feet[2]>2);
  const ev=run(sc,14).flatMap(q=>q.mods || []);
  const impacts=ev.filter(e=>e.type==='siege-hit');
  for(const id of [wall.id,tower.id]){
    const hit=impacts.find(e=>e.to===id);
    assert.ok(hit && hit.by===archer.id,id+' 被真正的弩箭击中');
    const launch=ev.findIndex(e=>e.type==='salvo' && e.projectile===hit.projectile);
    assert.ok(launch>=0 && ev.indexOf(hit)>launch);
    assert.ok(ev.some(e=>e.type==='breach' && e.to===id && e.by!==archer.id));
    assert.ok(ev.some(e=>e.type==='broken' && e.id===id));
    assert.ok(!line.placements().some(b=>b.id===id));
  }
});

test('被毁的拒马释放物理占地，波间可以在原坐标重建',t=>{
  const {sc,waves,line}=play(t);
  assert.ok(line.buildAt([.5,0,6],'light'));
  const wall=line.buildAt([0,0,11],'palisade');
  assert.ok(wall && waves.call());
  for(let i=0; i<45 && !waves.intermission && !line.lost; i++)run(sc,1);
  assert.ok(waves.intermission && !line.lost);
  assert.ok(!wall.collider && wall.hp===0);
  const rebuilt=line.buildAt(wall.at,'palisade');
  assert.ok(rebuilt && rebuilt!==wall && rebuilt.collider);
  assert.deepEqual(rebuilt.at,wall.at);
});
