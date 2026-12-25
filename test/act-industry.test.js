import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {makeScene,run} from '../src/act/sim.js';
import {fAction} from '../src/act/mods/index.js';
import {buildLevel} from '../src/act/level.js';
import {createIndustry} from '../src/act/industry.js';
import {createWorld,nextRun} from '../src/act/world.js';
import {playtest} from '../src/act/playtest.js';
import {watchWithTown} from '../scripts/twilight.mjs';
import {workshop} from '../scripts/daybreak.mjs';

await R.init();
const spec=watchWithTown(workshop());
function field(t,at) {
  const sc=makeScene(R,spec,{combat:true,at});
  t.after(()=>{sc.cb.nav.dispose();sc.phys.world.free();});
  run(sc,.25);
  const mod=id=>sc.mods.find(m=>m.id===id);
  const ground=(x,z)=>[x,sc.level.groundAt(x,z),z];
  const line=mod('line');
  return {sc,line,town:line.industry,ground,waves:mod('waves'),pets:mod('pets')};
}

test('营建与布防共用朝向、占地、钱袋和拆迁。无效摆放或取消不扣钱，建筑离开后不能继续生产',t=>{
  const {line,town,ground,waves}=field(t);
  assert.ok(town.open);
  const start=town.stock.gold;
  assert.ok(town.locate('garden'));
  assert.ok(!line.ground(ground(25,0)).ok);
  assert.ok(!line.buildAt(ground(25,0),'garden'));
  line.order('cancel');
  assert.equal(town.stock.gold,start);
  assert.ok(town.locate('garden'));
  line.order('turn');
  const plot=line.ground(ground(5,-4));
  assert.equal(plot.ok,true);
  line.order('land',plot);
  assert.equal(line.moving,null);
  const garden=town.sites[0].t;
  assert.equal(garden.yaw,Math.PI/4);
  assert.equal(town.stock.gold,start-garden.base.cost);
  assert.ok(!line.buildAt(garden.at,'turret'));
  assert.ok(!line.buildAt(ground(-6,-5),'garden'));
  assert.ok(!town.locate('garden'));
  assert.equal(town.upgrade('garden'),undefined);
  assert.equal(town.work('garden',0),undefined);
  assert.equal(town.bag.count('berry'),3);
  assert.equal(line.remove(garden.id),true);
  assert.equal(town.work('garden',0),'请先建造');
  assert.ok(line.buildAt(ground(-6,-5),'mill'));
  assert.ok(waves.call());
  assert.equal(town.open,false);
  assert.equal(town.work('mill',0),'战斗中');
  assert.equal(town.ship(0),'战斗中');
});

test('走近工场，互动键只访问眼前这座一次，不弹布防菜单',t=>{
  const {sc,line,ground}=field(t,[6.85,2.22,-4]);
  assert.ok(line.buildAt(ground(5,-4),'garden'));
  assert.equal(fAction(sc.mods),'经营星莓圃');
  run(sc,.1,()=>({talk:true}));
  assert.equal(line.visitSite(),'garden');
  assert.equal(line.visitSite(),null);
  assert.equal(line.choice(),null);
});

function economy(){
  const plan=spec.line.camp, world=createWorld({items:spec.items,place:spec.name});
  world.state.wallet.gold=25;
  let waves=0;
  const params={plan,world,placed:()=>plan.builds.map(base=>({base,lv:0})),resting:()=>true,cleared:()=>waves};
  return {world,params,town:createIndustry(params),clear(){waves++;}};
}

test('工班按波补充。交货和制药扣同一份货，当天重进不重复领，次日换单并保留常客',()=>{
  const {world,town,params,clear}=economy();
  assert.equal(town.work('apothecary',0),'缺原料');
  assert.equal(town.stock.shifts,4);
  for(const id of ['garden','mill','garden','apothecary'])assert.equal(town.work(id,0),undefined);
  assert.equal(town.bag.count('tonic'),2);
  assert.equal(town.work('garden',0),'工班用完');
  const cash=town.stock.gold;
  // Struck in the light, a batch gives one more. A coat or a blade never comes in twos.
  { const e=economy(), shop=plan=>plan.recipes.findIndex(r=>e.town.bag.def(r.make[0]).slot);
    e.town.bag.give('berry',9);e.town.bag.give('amber',9);
    assert.equal(e.town.work('apothecary',0,true),undefined);assert.equal(e.town.bag.count('tonic'),3);
    const mill=e.params.plan?.builds.find(b=>b.id==='mill'), i=mill?shop(mill):-1;
    if(i>=0){const it=mill.recipes[i].make[0],was=e.town.bag.count(it);e.world.state.wallet.gold=200;assert.equal(e.town.work('mill',i,true),undefined);assert.equal(e.town.bag.count(it),was+1);} }
  assert.equal(town.ship(0),undefined);
  assert.equal(town.ship(0),'已交货');
  assert.equal(town.ship(2),'缺货');
  assert.equal(town.ship(1),undefined);
  assert.equal(town.stock.gold,cash+21);
  assert.equal(town.stock.shifts,1);
  clear();
  const again=createIndustry(params);
  assert.equal(again.stock.shifts,2);
  assert.equal(again.ship(1),'已交货');
  const meta=nextRun(world.meta(),spec,{rest:true}).meta;
  const other=createWorld({meta,items:spec.items,place:spec.name});
  const tomorrow=createIndustry({...params,world:other,cleared:()=>0});
  assert.equal(tomorrow.stock.shifts,5);
  assert.equal(tomorrow.stock.traded,2);
  assert.notEqual(tomorrow.orders[0].name,town.orders[0].name);
  assert.equal(tomorrow.orders[0].why,null);
});

test('背包满时不会丢原料或金币。扣完材料空出一格时可交付，卷轴要同时付钱',()=>{
  const {town,world}=economy(),{bag}=town;
  bag.give('amber',2);
  while(bag.free())assert.ok(bag.give('berry',99));
  const before=town.stock;
  assert.equal(town.work('scribe',0),'背包已满');
  assert.deepEqual(town.stock,before);
  assert.equal(bag.count('amber'),2);
  bag.take('amber',1);
  world.state.wallet.gold=0;
  assert.equal(town.work('scribe',0),'金币不足');
  world.state.wallet.gold=4;
  assert.equal(town.work('scribe',0),undefined);
  assert.equal(bag.count('amber'),0);
  assert.equal(bag.count('fire-scroll'),3);
  assert.equal(town.stock.gold,0);
});

test('坏配方与重名图纸在载入时指出，没配经营的作品沿用原布防',()=>{
  const broken=structuredClone(spec);
  broken.line.camp.builds[0].recipes[0].make=['unknown',1];
  assert.throws(()=>buildLevel(broken),/原料/);
  broken.line.camp.builds[0].id='turret';
  assert.throws(()=>buildLevel(broken),/重名/);
  delete broken.line.camp;
  assert.ok(!buildLevel(broken).line.camp);
});

test('只有第一次使用测试开关才隔离存档。推进、重写、删除都不污染原进度',()=>{
  const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const session=playtest(storage);
  session.store.setItem('camp','day1');
  assert.equal(data.get('camp'),'day1');
  session.enter();
  assert.equal(session.store.getItem('camp'),'day1');
  session.store.setItem('camp','day2');
  assert.equal(session.store.getItem('camp'),'day2');
  session.store.removeItem('camp');
  assert.equal(session.store.getItem('camp'),null);
  assert.equal(playtest(storage).store.getItem('camp'),'day1');
});

test('主角和伙伴的测试保护可独立开关',t=>{
  const {sc,pets}=field(t);
  pets.adopt('sprig');run(sc,.25);
  const cb=sc.cb,friend=pets.actor('sprig');
  const hit=f=>cb.strike(f.id,{dmg:2,poise:1,knock:0},[0,1,1],'test');
  const hp=cb.hero.hp,allyHp=friend.hp;
  cb.testing={hero:true,party:true};
  assert.equal(hit(cb.hero),'dodge');assert.equal(hit(friend),'dodge');
  assert.equal(cb.hero.hp,hp);assert.equal(friend.hp,allyHp);
  cb.testing.hero=false;
  hit(cb.hero);assert.ok(cb.hero.hp<hp);
  assert.equal(hit(friend),'dodge');
  cb.testing.party=false;
  hit(friend);assert.ok(friend.hp<allyHp);
});

test('主角站在两座建筑之间，转镜选中不同实体。开战后坏了的先动手修，再按才用琥珀晶抢修，绝不误开布防',t=>{
  const {sc,line,town,ground,waves}=field(t,[6.95,2.22,-4]);
  assert.ok(line.buildAt(ground(5,-4),'garden'));
  assert.ok(line.buildAt(ground(8.5,-4),'turret'));
  const [garden,tower]=line.placements();
  line.look(-Math.PI/2);
  assert.equal(fAction(sc.mods),'经营星莓圃');
  line.look(Math.PI/2);
  assert.equal(fAction(sc.mods),'查看松木连弩');
  line.step(0,{talkPressed:true});
  assert.equal(line.readout().picking,tower.id);
  assert.match(line.choice().title,/松木连弩/);
  line.cancel();
  waves.call();
  assert.equal(line.reach(),Infinity);
  tower.hp=7;
  assert.equal(fAction(sc.mods),'修松木连弩');
  line.step(0,{talkPressed:true});
  assert.equal(fAction(sc.mods),'正在修松木连弩');assert.equal(line.choice(),null);
  town.bag.give('amber',2);
  assert.match(fAction(sc.mods),/抢修松木连弩.*琥珀晶/);
  line.step(0,{talkPressed:true});
  assert.equal(line.choice(),null);
  assert.equal(tower.hp,16);
  assert.equal(town.bag.count('amber'),1);
  assert.equal(line.events.find(e=>e.type==='supply').to,tower.id);
  assert.equal(garden.hp,garden.hpMax);
  assert.deepEqual(line.summary(),['支援耗材　琥珀晶']);
  line.step(.1,{talkPressed:true});
  assert.equal(town.bag.count('amber'),1);
  assert.equal(line.shapes().some(s=>s.type==='post'),false);
});

test('工场占住空位后，脚下提示和俯视吸附一起消失。移走工场恢复同一空位',t=>{
  const {line,town,ground}=field(t);
  const shown=()=>line.targets().some(p=>p.id==='post3');
  const marker=()=>line.shapes().some(p=>p.id==='post:post3');
  assert.ok(shown() && marker());
  assert.ok(town.locate('scribe'));
  const sm=line.ground(ground(2,-6));
  assert.equal(sm.reach,16);
  line.order('land',sm);
  assert.ok(!shown() && !marker());
  const t1=line.placements()[0];
  assert.ok(line.targets().some(p=>p.id===t1.id));
  line.point(t1.id);line.order('move');line.order('land',line.ground(ground(-6,-5)));
  assert.ok(shown() && marker());
});

test('支援只用明确授权的现货。手动用药、缺货、距离、停用和拆了重建都不能绕过',t=>{
  const {sc,line,town,ground,waves}=field(t);
  const h=sc.cb.hero;
  assert.ok(line.buildAt(ground(5,-4),'apothecary'));
  assert.ok(line.buildAt(ground(-6,-5),'mill'));
  const [clinic,mill]=line.placements();
  assert.ok(town.assign('apothecary','tonic'));
  town.bag.give('tonic',3);town.bag.give('amber',2);
  assert.ok(town.assign('apothecary','amber'));
  assert.equal(town.assign('apothecary','tonic'),undefined);
  assert.equal(town.assign('mill','amber'),undefined);
  assert.equal(town.assign('mill',null),undefined);
  assert.ok(line.remove(mill.id));
  assert.ok(line.buildAt(ground(-6,-5),'mill'));
  assert.equal(town.sites.find(r=>r.b.id==='mill').armed,null);
  clinic.hp=20;h.hp=1;
  line.step(.02);
  assert.equal(h.hp,1);
  assert.ok(waves.call());
  assert.ok(town.assign('mill','amber'));
  line.step(.02);
  assert.equal(h.hp,9);
  assert.equal(clinic.hp,20);
  assert.equal(town.bag.count('tonic'),2);
  h.hp=1;line.step(.02);
  assert.equal(h.hp,1);
  assert.equal(town.sites.find(r=>r.b===clinic.base).last.count,1);
  assert.equal(town.bag.use('tonic'),true);
  assert.equal(h.hp,9);
});

test('驻守与跟随按真实位置补给。用过的工场每波只支援一次，濒死和远处目标不偷走资源',()=>{
  const {params,world}=economy();
  const [garden,mill,clinic]=params.plan.builds.map(base=>({base,id:base.id,at:[0,0,0],hp:100,hpMax:100}));
  const forts=[garden,mill,clinic];
  let ready=true;
  const town=createIndustry({...params,placed:()=>forts,canBuild:()=>ready,resting:()=>ready,buildable:()=>null});
  const pet=(id,hp,x)=>({id,hp,hpMax:20,ch:{feet:[x,0,0]}});
  const actors=[pet('away',1,17),pet('down',0,1),pet('follow',9,7),pet('post',3,15)];
  const events=[],tick=n=>town.support(n,{allies:actors},forts,events);
  town.bag.give('berry',2);town.bag.give('amber',2);
  town.assign('garden','berry');town.assign('mill','amber');
  ready=false;
  assert.equal(world.bag.take('berry',2),true);
  tick(1);assert.equal(events.length,0);
  town.bag.give('berry',2);
  clinic.hp=37;garden.hp=40;mill.hp=1;
  tick(1);tick(1);
  assert.deepEqual(events.map(e=>e.to),['post','apothecary']);
  assert.deepEqual(actors.map(f=>f.hp),[1,0,9,12]);
  assert.equal(clinic.hp,77);
  ready=true;tick(2);
  assert.equal(town.assign('garden',null),undefined);
  assert.equal(town.assign('garden','berry'),undefined);
  ready=false;tick(1);
  assert.equal(town.bag.count('berry'),1);
  tick(2);
  assert.equal(actors[2].hp,18);
  assert.equal(town.bag.count('berry'),0);
  assert.equal(garden.hp,80);
  assert.equal(mill.hp,1);
  town.broken({...garden,def:garden.base});
  assert.ok(town.summary().some(s=>s.includes('战损') && s.includes(garden.base.name)));
  assert.equal(town.sites[0].armed,null);
});

test('书契所只认范围内弩塔的有效命中，落点走原地表，拒绝空包、挡箭、空放和二次扣费',t=>{
  const {sc,line,town,ground,waves}=field(t);
  const fieldMod=sc.mods.find(m=>m.id==='field');
  assert.ok(line.buildAt(ground(2,-6),'scribe'));
  assert.ok(line.buildAt(ground(3.5,7.5),'turret'));
  const [scribe,bow]=line.placements();
  town.bag.give('amber',1);
  assert.equal(town.work('scribe',0),undefined);
  const item='fire-scroll';
  assert.equal(town.bag.count(item),3);
  assert.equal(town.assign('scribe',item),undefined);
  waves.call();
  const at=ground(3,13),e={by:bow.id,to:'raider',at,type:'shot',res:'hit'};
  const tick=(events,forts=[scribe,bow])=>town.support(1,sc.cb,forts,events,fieldMod);
  tick([{...e,res:'parry'},{...e,type:'bounced'},{...e,by:'hero'}]);
  tick([e],[scribe,{...bow,at:[20,0,5]}]);
  assert.equal(town.bag.count(item),3);
  const events=[e,e];
  tick(events);tick(events);
  assert.equal(events.filter(q=>q.type==='supply').length,1);
  assert.equal(town.bag.count(item),2);
  fieldMod.step(.01);
  assert.ok(fieldMod.shapes().some(s=>s.type==='surface' && Math.hypot(s.at[0]-3,s.at[2]-13)<.1));
  assert.ok(!fieldMod.deliverScroll('berry',at));
});

test('主动不选支援仍可经营。给药坊错配材料或不合法的触发范围会在载入时指出',()=>{
  const s=structuredClone(spec);
  const clinic=s.line.camp.builds.find(b=>b.id==='apothecary');
  clinic.support.items=['berry'];
  assert.throws(()=>buildLevel(s),/支援/);
  delete clinic.support;
  s.line.camp.builds[0].support.radius=0;
  assert.throws(()=>buildLevel(s),/支援/);
  for(const b of s.line.camp.builds)delete b.support;
  delete s.line.camp.repair;
  assert.ok(buildLevel(s).line.camp);
});

test('手动抢修优先，重伤时不会同帧再扣自动支援。另一座建筑仍可获得本波补给',t=>{
  const {sc,line,town,ground,waves}=field(t,[6.85,2.22,-4]);
  assert.ok(line.buildAt(ground(5,-4),'garden'));
  assert.ok(line.buildAt(ground(-6,-5),'mill'));
  assert.ok(line.buildAt(ground(2,-6),'scribe'));
  const [garden,,scribe]=line.placements();
  town.bag.give('amber',4);
  assert.equal(town.assign('mill','amber'),undefined);
  garden.hp=garden.hpMax-1;
  assert.equal(town.repair(sc.cb.hero,garden,[]),false);
  waves.call();
  line.step(0,{talkPressed:true});
  garden.hp=1;
  line.step(0,{talkPressed:true});
  assert.equal(garden.hp,51);
  line.cancel();run(sc,.05,()=>({move:[0,1]}));
  assert.equal(town.bag.count('amber'),3);
  assert.equal(town.canRepair(garden),false);
  scribe.hp=20;
  line.step(.02);
  assert.equal(scribe.hp,70);
  assert.equal(town.bag.count('amber'),2);
  assert.equal(line.events.find(e=>e.type==='supply').to,scribe.id);
  run(sc,2.1);
  assert.ok(town.canRepair(garden));
});
