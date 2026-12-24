import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {workshop} from '../scripts/daybreak.mjs';
import {twilight,watchWithTown} from '../scripts/twilight.mjs';
import {makeScene,run} from '../src/act/sim.js';
import {startMeta,campMorning} from '../src/act/world.js';
import {cleanMeta} from '../src/act/save.js';
import {createWatchClock} from '../src/act/watch-clock.js';
import {battleSpec} from '../src/act/battle.js';
import {buildLevel} from '../src/act/level.js';
import {playSaveSlot} from '../src/act/parts.js';
import {checkLine} from '../src/act/mods/line.js';
import {soldierPose} from '../src/act/siege.js';

await R.init();
const spec=twilight(workshop());
const use=s=>run(s,.08,t=>({talk:t<.01}));
const point=(s,x,z)=>[x,s.level.groundAt(x,z),z];
function start(fn,meta,level=spec){
  const sc=makeScene(R,level,{combat:true,meta});
  try {
    const m=id=>sc.mods.find(x=>x.id===id);
    run(sc,.1);
    return fn(sc,m('waves'),m('line'),m('pets'),m('grow'));
  }finally{sc.cb.nav.dispose();sc.phys.world.free();}
}
const state=s=>cleanMeta(JSON.parse(JSON.stringify(s.world.meta())),{items:s.world.items}).meta;

test('新版生成物没有城镇、屋、赠箱、塔位、固定炮台和传送点，训练和上一版独立',()=>{
  assert.deepEqual(checkLine(spec.line,[],spec.items),[]);
  assert.ok(!spec.pieces.some(p=>['house','chest','person','post','label'].includes(p.kind)));
  assert.equal(spec.line.squad.redoubts,undefined);
  assert.deepEqual(spec.waves.watch.places.map(p=>p[0]),['营火']);
  for(const k of ['beacons','outings','street','town','reunion'])assert.equal(spec.waves.watch[k],undefined);
  assert.equal(spec.field.vendor,undefined);
  const items=spec.line.camp.builds.flatMap(b=>[...b.recipes.map(r=>r.make[0]),...(b.grows?[b.grows.item]:[])]);
  for(const k of ['axe','seal','vest','ranger','amber','berry'])assert.ok(items.includes(k));
  assert.notEqual(playSaveSlot('test',spec),playSaveSlot('test',watchWithTown(workshop())));
  assert.equal(battleSpec(spec).waves.watch.clock,undefined);
  assert.ok(spec.waves.watch.clock);
});

test('整天十分钟，倒数、日落和迟归取同一秒，重进不能抹去离营状态',()=>{
  const stats={},hero={feet:[0,0,21.9]},events=[];
  const timer=()=>createWatchClock({config:spec.waves.watch.clock,dusk:420,focus:[0,0],hero,world:{state:{stats}}});
  const c=timer();
  c.tick(420,events);assert.equal(c.hour(),'dusk');assert.equal(c.remaining,60);
  c.tick(59,events);hero.feet[2]=23;
  assert.equal(c.sleep(),false);c.tick(1,events);
  assert.equal(c.hour(),'night');assert.ok(c.spectating && !c.ready);
  hero.feet[2]=0;
  const resumed=timer();resumed.tick(.05,events);assert.ok(resumed.spectating);
  c.tick(119.99,events);assert.equal(c.ready,false);c.tick(.01,events);assert.ok(c.ready);
});

test('俯视空地建行军床，步行使用才跳过白天，波间到时自动开下一波',()=>start((s,w,l)=>{
  assert.ok(!w.extra() && !w.call() && !w.requestCall());
  const bed=l.buildAt(point(s,5.5,4.5),'bed');assert.ok(bed);
  s.ch.teleport(point(s,bed.at[0]+1.5,bed.at[2]));run(s,.12);use(s);
  assert.equal(l.choice()?.service,'bed');assert.equal(l.readout().picking,l.placements()[0].id);
  l.cancel();assert.equal(w.hour,'day');
  use(s);l.choose(0);run(s,.1);
  assert.equal(w.hour,'night');assert.equal(w.readout().wave,1);assert.ok(!w.spectating);
  for(const f of l.threats){f.hp=0;f.gone=true;}
  run(s,.1);assert.ok(w.intermission && !w.extra());w.step(30);assert.equal(w.readout().wave,1);
  w.step(6);assert.equal(w.readout().wave,2);
}));

test('下一波按时来，不等上一波清完；清得快换来整备，三波都清完才算打完',()=>start((s,w,l)=>{
  assert.ok(w.clock.sleep());run(s,.1);
  const every=w.clock.every, first=l.threats.length;
  assert.ok(first && w.readout().wave===1);
  w.step(every-w.clock.into-13);assert.equal(w.incoming,null);
  w.step(2);assert.ok(w.incoming.size && !w.intermission,'快来了先指方向，还在打就不算整备');
  w.step(11.1);run(s,.1);assert.equal(w.readout().wave,2);
  assert.ok(l.threats.length>first,'没打完的和新来的叠在一起');
  for(const f of l.threats){f.hp=0;f.gone=true;}
  run(s,.1);assert.ok(w.intermission);
  w.step(every);run(s,.1);assert.equal(w.readout().wave,3);assert.ok(!w.intermission);
  assert.ok(w.clock.remaining>=w.clock.every,'最后一波留的时间最长');
  assert.ok(!w.held);
}));

test('日落未归锁定观战，不能攻击、建造或托管；营地中留守伙伴不跟离营者离开',()=>{
  const m=startMeta(spec);
  m.crew={seen:['kind1'],roster:['one','two'].map(id=>({id,type:'kind1'}))};
  start((s,w,l,p)=>{
    assert.ok(l.station('one',point(s,4,4)));
    s.ch.teleport(point(s,0,-30));w.step(480);run(s,.1);
    assert.ok(w.spectating && s.cb.hero.gone);
    assert.equal(p.actor('one').gone,false);assert.equal(p.actor('two').gone,true);
    s.modes.set('top');assert.equal(s.modes.setAssist(true),false);
    assert.equal(s.modes.set('body').id,'top');
    assert.equal(s.modes.body({attack:true}).attack,undefined);
    run(s,.12,()=>({point:{mod:'line',at:point(s,6.5,4)},attack:true,talk:true}));
    assert.equal(l.choice(),null);
    assert.equal(l.placements().length,0);
  },m);
});

test('失守保存真实战损，缺料不能重建，重建仍休战一夜，不发过关钱也不跳关',()=>{
  const failed=start((s,w,l)=>{
    assert.ok(l.buildAt(point(s,4.5,9),'palisade'));
    l.placements()[0].hp-=14;
    return campMorning(state(s),spec,{lost:true,forts:l.fortRows()});
  });
  assert.equal(failed.wallet.gold,spec.start.gold-5);assert.ok(failed.stats.ruined && failed.stats.truce);
  const repaired=start((s,w,l,p,g)=>{
    assert.equal(l.durability,0);assert.equal(l.placements()[0].hp,46);
    assert.ok(l.shapes().some(f=>f.id==='hearth-ruin' && !f.lit));
    g.point();assert.ok(g.choice().options[0].blocked);g.choose(0);assert.equal(l.durability,0);
    s.world.bag.give('amber',3);g.choose(0);assert.equal(s.world.bag.count('amber'),1);
    assert.equal(l.durability,62);g.cancel();
    w.step(480);run(s,.12);
    assert.equal(w.hour,'night');assert.equal(w.readout().wave,0);assert.ok(w.canExplore());
    assert.ok(!w.held && !w.spectating && !l.threats.length);
    w.step(120);assert.ok(w.clock.ready && !w.held);
    return campMorning(state(s),spec,{peaceful:w.clock.peaceful,forts:l.fortRows()});
  },failed);
  assert.equal(repaired.stats.calendar,2);assert.equal(repaired.stats.cycle,0);
  assert.ok(!repaired.stats.ruined && !repaired.stats.truce);
  assert.equal(repaired.wallet.gold,failed.wallet.gold);
  start((s,w)=>{w.step(480);assert.equal(w.readout().wave,1);},repaired);
});

test('倒地者留在原地，不会自行复活。存读后仍需靠近救回，守营的醒来归位，随身的再放出',()=>{
  const m=startMeta(spec);
  m.crew={seen:['kind1'],roster:[{id:'wild-kind1',type:'kind1'}]};
  const saved=start((s,w,l,p)=>{
    const a=p.actor('wild-kind1');
    assert.ok(l.station('wild-kind1',point(s,4,4)));
    a.hp=0;run(s,.15);
    assert.ok(a.awaitRescue && !a.gone && a.act.kind==='down');
    assert.equal(l.garrison().length,0);assert.equal(p.store('wild-kind1',true),false);
    const at=[...a.ch.feet];
    p.step(200,{});run(s,.1);
    assert.equal(a.hp,0);assert.deepEqual(a.ch.feet,at);assert.equal(p.deployables().length,0);
    return state(s);
  },m);
  start((s,w,l,p)=>{
    const a=p.actor('wild-kind1');assert.ok(a.awaitRescue && !a.gone && a.hp===0);
    const [x,,z]=a.ch.feet;
    s.ch.teleport(point(s,x+1.35,z));run(s,.1);
    assert.equal(p.act(),'收回救治');use(s);
    assert.ok(a.gone && !a.awaitRescue && a.hp===0);
    assert.equal(p.store('wild-kind1',false),false);
    p.step(15,{});assert.ok(a.hp>0 && !a.gone && a.hp<a.hpMax,'守营的养好就回去，不用再放一次');
    // The one that travels waits in the bag to be let out.
    assert.ok(p.assign('wild-kind1','carry'));a.hp=0;run(s,.1);assert.ok(a.awaitRescue);
    s.ch.teleport(point(s,a.ch.feet[0]+1,a.ch.feet[2]));run(s,.1);use(s);
    p.step(15,{});assert.ok(a.hp>0 && a.gone);
    assert.ok(p.store('wild-kind1',false));assert.ok(!a.gone && a.hp<a.hpMax);
  },saved);
});

test('拆墙突击由同队实际目标驱动，手动命令优先，盾牌和旗手动作取自当前战斗',()=>start((s,w,l)=>{
  assert.ok(l.buildAt(point(s,4.5,9),'palisade'));
  w.step(480);
  const order=l.ranks.orders,team=order.active().find(t=>t.row.some(f=>f.squadRole==='shield') && t.row.some(f=>f.squadRole==='breach'));
  assert.ok(team);
  for(const [i,f] of team.row.entries())f.ch.teleport(point(s,3+i*.8,14+i));
  order.step();
  const shield=team.row.find(f=>f.squadRole==='shield');
  assert.equal(team.breach,l.placements()[0]);assert.ok(shield.screening);
  assert.equal(soldierPose(shield,s.cb.time).screen,true);
  assert.ok(order.issue(team,'all','hold'));
  run(s,.56);assert.ok(!shield.screening);
  shield.raisedAt=0;assert.ok(soldierPose(shield,.48).signal>.9);
}));

test('守到天亮推进章次，驻守位置跨天保留，采集只在新一天轮换',()=>{
  const meta=startMeta(spec);
  meta.crew={seen:['kind1'],roster:[{id:'one',type:'kind1'}]};
  const patches=s=>s.level.spots.filter(p=>p.patch).map(p=>p.at);
  const {saved,first}=start((s,w,l)=>{
    assert.ok(l.station('one',point(s,4,4)));
    w.step(480);w.step(120);
    assert.ok(w.held && w.clock.ready);
    return {first:patches(s),saved:campMorning(state(s),spec,{forts:l.fortRows(),garrison:l.garrison()})};
  },meta);
  assert.equal(saved.stats.calendar,1);assert.equal(saved.stats.cycle,1);
  const after=start((s,w,l)=>{
    assert.equal(w.clock.day,2);assert.equal(w.hour,'day');
    assert.equal(l.garrison()[0]?.[0],'one');
    const [,at]=l.garrison()[0];
    assert.ok(Math.abs(at[0]-4)<.01 && Math.abs(at[2]-4)<.01);
    return patches(s);
  },saved);
  assert.ok(after.length>0 && after.some((at,i)=>Math.abs(at[0]-first[i][0])>1));
  start(s=>assert.deepEqual(patches(s),after),saved);
});

test('救护灯只救活人，旋转地刺只伤实际踏上去的敌人',()=>start((s,w,l)=>{
  assert.ok(l.buildAt(point(s,4.5,4.5),'ward'));
  assert.ok(l.buildAt(point(s,-4,-4),'stakes'));
  const spikes=l.placements().find(t=>t.base.id==='stakes');
  s.cb.hero.hp-=5;
  run(s,.15);
  const before=s.cb.hero.hp;
  w.step(480);
  const f=l.threats.find(f=>f.squadRole==='breach');
  assert.ok(f);
  const xy=(x,z)=>point(s,spikes.at[0]+x*Math.cos(spikes.yaw)+z*Math.sin(spikes.yaw),spikes.at[2]+z*Math.cos(spikes.yaw)-x*Math.sin(spikes.yaw));
  const hp=f.hp;
  f.ch.teleport(xy(0,1.27));run(s,.05);
  assert.equal(f.hp,hp);assert.ok(s.cb.hero.hp>before);
  f.ch.teleport(xy(1,0));run(s,.05);
  assert.ok(f.hp<hp && f.slowT>0);
  const struck=f.hp;run(s,.06);assert.equal(f.hp,struck);
}));

test('新档首夜先分路再夹攻，后续夜晚和独立演练保留原编队和弩车',()=>{
  const troops=(level,cycle=0)=>buildLevel(level,{meta:{stats:{cycle}}}).foes.filter(f=>f.lane);
  const first=troops(spec);
  const waves=[1,2,3].map(i=>first.filter(f=>f.wave===i));
  assert.deepEqual(waves.map(w=>w.length),[2,3,4]);
  assert.deepEqual(waves.map(w=>new Set(w.map(f=>f.lane)).size),[1,1,2]);
  assert.notEqual(waves[0][0].lane,waves[1][0].lane);
  assert.ok(!first.some(f=>f.type==='engine'));
  const drill=battleSpec(spec);
  assert.equal(troops(drill).length,19);
  assert.ok(troops(drill).every(f=>!f.drill));
  assert.ok(first.every(f=>f.drill.dmgMul===.5));
  const broken=structuredClone(spec);
  broken.waves.watch.clock.opening.drill.hp=-50;
  assert.throws(()=>troops(broken),/新兵的生命/);
  assert.ok(troops(drill).some(f=>f.type==='engine'));
  for(const night of [1,2]) {
    const roster=level=>troops(level,night).map(f=>[f.wave,f.lane,f.type]);
    assert.deepEqual(roster(spec),roster(drill));
    assert.ok(roster(spec).some(([, ,type])=>type==='engine'));
  }
});

function withHunter() {
  const meta=startMeta(spec);
  meta.crew={seen:['kind1'],roster:[{type:'kind1',id:'wild-kind1',day:0}]};
  return meta;
}
function release(s,foe,seconds) {
  assert.ok(s.world.equip.put('field-bow'));
  run(s,.25);
  const trace=run(s,seconds,t=>{
    const [x,y,z]=s.ch.feet,[a,b,c]=foe.ch.feet;
    const aim={from:[x,y+1.4,z],dir:[a-x,b+foe.ch.T.height*.6-y-1.4,c-z]};
    return {attack:t<.06 || (t>=.4 && t<.46),aim};
  });
  return trace.flatMap(q=>[...q.events,...q.mods]);
}

test('45 米高差远射命中后持续扣血，同行追的是同一个体，不能远程开图鉴或收服',()=>start((s,w,l,p)=>{
  // It lives behind the pit's edge now. Out on the near lip it is in plain sight from the fire, far off.
  const f=s.cb.foes.find(o=>o.id==='wild-kind3');
  f.home=point(s,0,-39);f.ch.teleport(f.home);s.ch.teleport(point(s,0,6));run(s,.1);
  assert.ok(f.obscured);
  const events=release(s,f,2.3);
  const shot=events.find(e=>e.type==='shoot' && e.by==='hero');
  assert.equal(shot?.to,f.id);
  assert.ok(events.some(e=>e.type==='arrowHit' && e.projectile===shot.projectile && e.to===f.id && e.result==='hit'));
  assert.equal(f.hp,f.hpMax-4);
  assert.equal(p.readout().roster[0].target,f.id);
  run(s,6.2);
  const u=p.readout().roster[0];
  assert.ok(u.hits>=1 && u.damage>0);
  assert.equal(f.hp,f.hpMax-4-u.damage);
  assert.ok(!p.readout().seen.includes(f.type));
  assert.ok(p.recall(u.id));
  run(s,.5);
  assert.equal(p.readout().roster[0].target,null);
  assert.equal(f.hp,f.hpMax-4-u.damage);
  s.cb.strike(f.id,{dmg:100},s.ch.feet);
  assert.ok(f.dazed>0 && !p.recruit(f,8));
},withHunter()));

test('有山脊挡住就不派伙伴，不扣血',()=>start(s=>{
  s.ch.teleport(point(s,-17,-36));
  const f=s.cb.foes.find(o=>o.id==='wild-kind3');
  assert.ok(!s.cb.clearLine(s.cb.hero,f));
  const events=release(s,f,1.6);
  assert.ok(events.some(e=>e.type==='arrowStuck' && e.by==='hero'));
  assert.ok(!events.some(e=>e.type==='pursue' && e.to===f.id));
  assert.equal(f.hp,f.hpMax);
},withHunter()));

test('回巢时从最后一次受伤算起，满 12 秒才恢复',()=>start(s=>{
  const wild=s.cb.foes.find(o=>o.id==='wild-kind2');
  s.cb.strike(wild.id,{dmg:1},s.ch.feet);
  run(s,1);
  s.cb.strike(wild.id,{dmg:1},s.ch.feet);
  run(s,11.7);
  assert.equal(wild.hp,wild.hpMax-2);
  run(s,.5);
  assert.equal(wild.hp,wild.hpMax);
}));

test('草灵追击厚甲目标，进入接触范围才撞击，不能站在远处反复打零',()=>start((s,w,l,p)=>{
  s.ch.teleport(point(s,-18,10));
  const f=s.cb.foes.find(o=>o.id==='wild-kind2'), a=p.actor('wild-kind1');
  assert.equal(l.shotDmg({dmg:p.readout().roster[0].dmg},f),0);
  const events=release(s,f,2);
  assert.ok(events.some(e=>e.type==='arrowHit' && e.to===f.id));
  let strike;
  for(let i=0;i<115 && !strike;i++)
    strike=run(s,.1).flatMap(q=>q.mods).find(e=>e.type==='skill' && e.by===a.id && e.to===f.id);
  assert.equal(strike?.skill,'tackle');
  assert.ok(strike.dmg>0 && Math.hypot(f.ch.feet[0]-a.ch.feet[0],f.ch.feet[2]-a.ch.feet[2])<2.3);
  assert.equal(f.hp,f.hpMax-4-strike.dmg);
},withHunter()));

test('正面弩箭被真盾挡住，同行从侧翼打到盾兵，盾仍完好',()=>start((s,w,l,p)=>{
  s.ch.teleport(point(s,0,7));
  assert.ok(w.clock.sleep());
  run(s,.05);
  const f=l.threats.find(f=>f.squadRole==='shield');
  assert.equal(f.def.brace,12);
  assert.equal(f.hpMax,spec.foeKinds.pavise.hp-4);
  assert.equal(spec.foeKinds.pavise.brace,26);
  const events=release(s,f,8);
  assert.ok(events.some(e=>e.type==='arrowHit' && e.to===f.id && e.result==='block'));
  const attack=events.find(e=>e.type==='skill' && e.by===p.actor('wild-kind1').id && e.to===f.id && e.dmg>0);
  assert.ok(attack);
  assert.ok(!events.some(e=>e.type==='shieldBreak' && e.to===f.id));
  assert.ok(f.hp<f.hpMax);
},withHunter()));

test('状态栏说清今晚来谁、战败缺几块晶石，临近日落和待重建在手机上也看得到',()=>start((s,w,l)=>{
  const line=()=>w.chips().find(c=>c.id==='waves-next');
  assert.equal(line().text,'俯视点空地布防 · 床可跳过白天');assert.equal(line().tone,undefined);
  const {stats}=s.world.state;
  s.ch.teleport(point(s,0,40));run(s,.05);
  assert.match(line().text,/入夜前回到/);assert.equal(line().tone,undefined);
  w.step(430);
  assert.match(line().text,/^日落将至 · 营火 \d+ 米，快回营$/);assert.equal(line().tone,'warn');
  s.ch.teleport(point(s,5,3));run(s,.05);
  assert.equal(line().text,'日落将至 · 留在营地');assert.equal(line().tone,'warn');
  stats.ruined=1;
  assert.equal(line().text,'营火已毁 · 琥珀晶 0/2 · 矿脉在营地外围');assert.equal(line().tone,'warn');
  s.world.bag.give(spec.line.guard.upkeep.item,3);
  assert.equal(line().text,'营火已毁 · 琥珀晶 2/2 · 回营火重建');
}));

test('守过一夜后，白天的提示换成下一夜的来敌',()=>{
  start((s,w)=>{
    const text=w.chips().find(c=>c.id==='waves-next').text;
    assert.equal(text,'今晚 · '+spec.waves.watch.chapters[1].brief);
  },{...startMeta(spec),stats:{cycle:1,calendar:1}});
  for(const c of spec.waves.watch.chapters)assert.ok(c.end && c.brief,c.name);
});
