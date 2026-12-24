import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {makeScene,run} from '../src/act/sim.js';
import {buildLevel} from '../src/act/level.js';
import {checkModes} from '../src/act/modes.js';
import {startMeta} from '../src/act/world.js';
import {battleSpec,deployment,rankGrid} from '../src/act/battle.js';
import {watchWithTown} from '../scripts/twilight.mjs';
import {workshop} from '../scripts/daybreak.mjs';

await R.init();
const spec=watchWithTown(workshop());
function create(t,copy,cycle=0){
  const meta=copy?.meta || startMeta(spec);
  if(!copy)meta.stats.cycle=cycle;
  const sc=makeScene(R,spec,{combat:true,meta});
  t.after(()=>{sc.cb.nav.dispose();sc.phys.world.free();});
  const mod=id=>sc.mods.find(m=>m.id===id),b=sc.modes.battle;
  if(copy)assert.ok(b.begin(copy));
  else run(sc,.2);
  return {sc,b,line:mod('line'),pets:mod('pets'),waves:mod('waves'),field:mod('field')};
}
const drills=(t,cycle=0)=>create(t,create(t,null,cycle).b.snapshot());
const role=(b,rank)=>b.plan.teams[0].soldiers.find(f=>f.squadRole===rank);
const go=(sc,secs,it)=>run(sc,secs,()=>it);
const up=f=>f.ch.feet[2];

test('开战前复制当天的塔、驻守、搬运物、地表与物资。演练战损不回写',t=>{
  const {sc,b,line,pets,field}=create(t);
  assert.equal(pets.adopt('sprig'),'');
  assert.ok(line.build('post1','turret'));
  assert.ok(line.station('sprig','post2'));
  field.open(true);assert.ok(field.buy('water'));
  field.choose(0);field.pointAt([1,0,6]);run(sc,.1);
  assert.ok(field.readout().pools.length);
  const before=structuredClone(sc.world.meta()),copy=b.snapshot();
  const other=create(t,copy);
  assert.deepEqual(other.line.fortRows(),line.fortRows());
  assert.deepEqual(other.line.garrison(),line.garrison());
  assert.deepEqual(other.field.readout(),field.readout());
  assert.equal(other.b.snapshot(),null);
  other.line.placements()[0].hp=1;
  other.sc.world.state.wallet.gold++;
  other.b.launch();run(other.sc,.2);
  assert.ok(line.placements()[0].hp>1);
  assert.deepEqual(sc.world.meta(),before);
  assert.equal(line.threats.length,0);
});

test('实阵换路、调头、换位只作用于待命士兵。每人只出场一次，切换无复活',t=>{
  const {sc,b,waves}=drills(t);
  const g=b.plan.teams[0];
  g.lane=b.lanes[1];g.heading=1;g.form('wedge');
  const selected=role(b,'rider');
  g.swap(g.slots.indexOf(selected),2);
  const rows=deployment(g,sc.level,sc.phys);
  assert.equal(rows[0].f,selected);
  b.plan.selected=selected;
  assert.ok(b.launch());assert.equal(b.launch(),false);
  assert.equal(b.controlled,selected);
  assert.equal(waves.readout().wave,1);
  for(const {f,at,yaw} of rows){
    assert.equal(f.lane,g.lane);
    assert.ok(Math.hypot(...f.ch.feet.map((x,i)=>x-at[i]))<.1);
    assert.ok(Math.cos(f.ch.yaw-yaw)>.999);
    assert.ok(!f.dormant && f.hp>0);
  }
  assert.equal(b.live().length,rows.length);
  assert.equal(b.choose(sc.cb.hero),false);
  assert.equal(b.choose(sc.cb.foes.find(f=>f.dormant)),false);
  assert.equal(b.choose({...selected}),false);
  const actor=b.live()[1];
  sc.cb.strike(selected.id,{dmg:400,poise:15},selected.ch.feet,'test');
  assert.equal(b.settle(),selected);
  assert.equal(b.controlled,null);
  assert.ok(!b.choose(selected) && b.choose(actor));
  assert.ok(b.choose(sc.cb.hero,false));
  assert.equal(b.focus,sc.cb.hero);
  assert.ok(!actor.pilot && !b.controlled);
});

test('操控骑兵时主角仍能自行战斗，交接不中断冲锋，不折回旧路点，不清冷却',t=>{
  const {sc,b}=drills(t);
  const rider=b.plan.selected=role(b,'rider'),captain=role(b,'captain');
  assert.ok(b.launch());
  const input={move:[0,-1],guard:true,camYaw:Math.PI};
  const trace=go(sc,.22,input);
  assert.ok(trace.flatMap(q=>q.mods).some(e=>e.type==='lower-lance' && e.by===rider.id));
  assert.ok(rider.charge);
  const action=rider.charge,cool=b.info.cool;
  assert.ok(b.choose(captain));assert.equal(rider.pilot,null);
  go(sc,.1,{guard:true});
  assert.equal(rider.charge,action);
  assert.ok(captain.callUntil>sc.cb.time);
  assert.ok(b.choose(rider));
  assert.ok(b.info.cool<cool && b.info.cool>0);
  const z=up(rider);
  const advance=go(sc,2.25,input);
  assert.ok(up(rider)<z-10);
  assert.ok(rider.li>=2);
  assert.ok(!advance.flatMap(q=>q.mods).some(e=>e.type==='lower-lance' && e.by===rider.id));
  const after=up(rider);
  assert.ok(b.choose(rider,false));run(sc,.45);
  assert.ok(up(rider)<=after+.25);
});

test('弩手用同一条抛物线、装填与伤害规则。接手不刷新射击，近战出手不转向',t=>{
  const {sc,b}=drills(t);
  const bow=b.plan.selected=role(b,'archer'),axe=role(b,'breach');
  b.launch();
  const input={attack:true,camYaw:Math.PI};
  go(sc,.2,input);
  const draw=bow.siegeDraw;
  assert.ok(draw>0 && draw<1);
  b.choose(bow,false);b.choose(bow);assert.equal(bow.siegeDraw,draw);
  const shots=go(sc,.6,input).flatMap(q=>q.mods).filter(e=>e.type==='salvo' && e.by===bow.id);
  assert.equal(shots.length,1);
  assert.ok(sc.cb.arrows.some(a=>a.id===shots[0].projectile && a.spec.grav>0));
  const hp=bow.hp,cd=b.info.cool;
  b.choose(axe);
  go(sc,Math.max(0,axe.cool)+.08,{camYaw:-1,attack:true});
  const swing=axe.act;
  assert.equal(swing.kind,'swing');
  b.choose(bow);assert.equal(bow.hp,hp);
  assert.ok(b.info.cool>0 && b.info.cool<cd);
  go(sc,.15,input);assert.equal(axe.act,swing);assert.equal(swing.yaw,-1);
});

test('旁观主角屏蔽背包、互动、点地与战斗输入，接手立即交还，保留波间整备',t=>{
  const {sc,b,line,waves,field}=create(t);
  assert.ok(checkModes({battle:'yes'}).length);
  assert.ok(b.watch());
  assert.equal(sc.modes.now.id,'body');
  const it={move:[1,0],attack:true,guard:true,power:true,talk:true,point:{mod:'line',id:'post1'}};
  go(sc,.22,it);assert.equal(sc.cb.hero.act,null);assert.ok(!line.choice() && !field.choice());
  b.resume();assert.equal(sc.modes.body(it),it);
  assert.ok(waves.call());assert.equal(b.snapshot(),null);assert.ok(b.watch());
  const trace=go(sc,7,it);
  assert.ok(trace.flatMap(q=>q.events).some(e=>e.by==='hero' && e.type==='shoot'));
  assert.ok(!line.choice() && !field.choice());
  b.resume();assert.equal(sc.modes.body(it),it);
});

test('最后一人倒下进入下一轮布阵。双路同发，胜负仅结算一次',t=>{
  const {sc,b,waves}=drills(t);
  for(let n=1;n<=3;n++){
    assert.equal(b.plan.wave,n);
    if(n===3)assert.equal(b.plan.teams.length,2);
    assert.ok(b.launch(false));
    const ids=b.live().map(f=>f.id);
    for(const f of b.live())sc.cb.strike(f.id,{dmg:500,poise:30},f.ch.feet,'test');
    run(sc,.15);
    assert.equal(waves.readout().wave,n);
    assert.ok(!b.live().some(f=>ids.includes(f.id)));
    assert.equal(b.controlled,null);
    if(n<3)assert.ok(waves.intermission && b.plan && !b.result);
  }
  assert.equal(b.result,'defence');assert.equal(b.focus,null);
  assert.equal(b.launch(),false);
});

test('攻方只能贴近并面朝守点持续破坏，转身、离开和硬直都不能隔空拆家',t=>{
  const {sc,b,line}=drills(t);
  const f=b.plan.selected=role(b,'breach');
  // Leave the hero idle here to distinguish reach from interruptions by their arrows.
  sc.modes.body=it=>b.input(it,{step:()=>({})});
  b.launch();
  const start=line.durability;
  // Isolate the reach and facing of a single fighter from its column.
  const p=[0,sc.level.groundAt(0,2),2];
  f.ch.teleport(p,0);
  go(sc,.25,{camYaw:0,attack:true});
  assert.ok(!f.gnawT);
  const hits=go(sc,2.15,{camYaw:Math.PI,attack:true});
  assert.ok(hits.flatMap(q=>q.mods).some(e=>e.type==='breach' && e.by===f.id && e.to==='guard'));
  const after=line.durability;assert.ok(after<start);
  f.freeze=1.3;
  go(sc,1.1,{camYaw:Math.PI,attack:true});
  assert.equal(line.durability,after);
  f.ch.teleport([0,sc.level.groundAt(0,12),12],Math.PI);
  go(sc,1.6,{camYaw:Math.PI,attack:true});
  assert.equal(line.durability,after);
});

test('同一愿望各夜各入口的三个阵形都有实地落脚点，失败时不唤醒半队',t=>{
  const {b,sc,waves}=drills(t,2);
  for(const g of b.plan.teams){
    const initial=g.lane;
    for(const lane of b.lanes)for(const kind of ['screen','wedge','column'])for(const heading of [-1,0,1]){
      g.lane=lane;g.form(kind);g.heading=heading;
      const rows=deployment(g,sc.level,sc.phys);
      assert.equal(rows?.length,g.soldiers.length,lane.id+' '+kind+' '+heading);
      for(const {f,at} of rows)assert.ok(rows.every(r=>f===r.f ||
        Math.hypot(r.at[0]-at[0],r.at[2]-at[2])>f.ch.T.radius+r.f.ch.T.radius));
    }
    g.lane=initial;
  }
  const check=sc.phys.bodyBlocked;
  sc.phys.bodyBlocked=()=>true;
  assert.equal(b.launch(),false);
  sc.phys.bodyBlocked=check;
  assert.equal(waves.readout().wave,0);
  assert.equal(b.live().length,0);
  assert.ok(b.launch());
});

test('弩车被贴身截停时，中断蓄力，只能近身反击，换成托管也不能发射',t=>{
  const {sc,b}=drills(t,1);
  const gun=b.plan.teams.flatMap(g=>g.soldiers).find(f=>f.squadRole==='battery');
  assert.ok(gun);
  b.plan.selected=gun;
  assert.ok(b.launch());
  const attack={camYaw:Math.PI,attack:true};
  go(sc,.25,attack);
  assert.ok(gun.siegeDraw>0 && b.info.gun);
  const [x,,z]=gun.ch.feet;
  sc.ch.teleport([x,sc.level.groundAt(x,z-2),z-2],0);
  const step=go(sc,.1,attack);
  assert.ok(b.info.pinned && !b.info.gun);
  assert.equal(gun.siegeDraw,0);
  assert.ok(!step.flatMap(f=>f.mods).some(e=>e.type==='salvo' && e.by===gun.id));
  assert.ok(b.choose(gun,false));
  run(sc,.2);
  assert.equal(gun.siegeDraw,0);
});

test('关闭军令仍可排阵、手操和旁观。只配半套时指出缺项',t=>{
  const copy=structuredClone(spec);
  delete copy.line.squad.tactics.probe;
  assert.throws(()=>buildLevel(copy),/战场军令/);
  delete copy.line.squad.tactics;
  const sc=makeScene(R,copy,{combat:true,meta:startMeta(copy)});
  t.after(()=>{sc.cb.nav.dispose();sc.phys.world.free();});
  const b=sc.modes.battle;
  assert.ok(!b.orders && b.begin(create(t).b.snapshot()));
  assert.ok(b.launch() && b.controlled);
  assert.ok(b.choose(b.controlled,false));
  assert.ok(!b.issue({},'all','hold') && !b.counter(null));
});

test('分兵只改变选中兵种的走法。步兵停稳，骑兵到达营地侧面后再压向守点',t=>{
  const {sc,b}=drills(t),o=b.orders;
  const rider=role(b,'rider'),shield=role(b,'shield'),bow=role(b,'archer');
  assert.ok(b.launch(false));
  const team=o.team(rider);
  assert.ok(!b.issue({},'all','left') && !b.issue(team,'invalid','left') && !b.issue(team,'all','warp'));
  assert.ok(b.issue(team,'foot','hold'));
  assert.ok(b.issue(team,'horse','left'));
  const waypoint=o.get(rider).at;
  assert.ok(waypoint[0]<-8 && o.get(shield).kind==='hold' && !o.get(bow));
  // Movement control. Keep the hero from killing the rider en route.
  sc.modes.body=()=>({});
  const before=up(shield);
  const path=run(sc,5);
  assert.ok(Math.abs(up(shield)-before)<5);
  assert.ok(up(rider)<before-15 && rider.ch.feet[0]<-4);
  assert.equal(o.get(rider).kind,'left');
  const rest=run(sc,4);
  assert.ok(!o.get(shield));
  assert.ok([...path,...rest].flatMap(a=>a.mods).some(e=>e.type==='flank-arrived' && e.by===rider.id));
  assert.equal(o.get(rider).kind,'press');
  assert.ok(b.issue(team,'horse','auto'));
  assert.ok(!o.get(rider));
});

test('护卫跟着真身，领队阵亡由盾兵带队，旧鼓舞消失。换人和改令不复活或重置技能',t=>{
  const {sc,b}=drills(t),o=b.orders;
  const captain=role(b,'captain'),shield=role(b,'shield'),rider=role(b,'rider');
  b.plan.selected=captain;b.launch();
  const team=o.team(captain);
  assert.equal(o.leader(team),captain);
  assert.ok(b.issue(team,'all','escort'));
  go(sc,.18,{move:[0,-1],camYaw:Math.PI,guard:true});
  assert.ok(rider.inspired && b.info.cool>0);
  const cd=b.info.cool;
  assert.ok(b.issue(team,'horse','right'));
  assert.equal(o.get(shield).guide,captain);
  assert.equal(b.info.cool,cd);
  const goal=o.directive(shield,.01).post;
  go(sc,.6,{move:[0,-1],camYaw:Math.PI});
  assert.ok(o.directive(shield,.01).post[2]<goal[2]-.4);
  sc.cb.strike(captain.id,{dmg:500,poise:30},captain.ch.feet,'test');
  run(sc,.12);
  assert.equal(o.leader(team),shield);
  assert.ok(!rider.inspired && !o.get(captain));
  assert.ok(b.live().every(f=>f.squadLead===shield.id));
  assert.ok(!o.get(shield));
  assert.equal(o.get(b.live().find(f=>f.squadRole==='archer')).guide,shield);
  assert.equal(o.get(rider).kind,'right');
  assert.ok(!b.choose(captain) && b.choose(shield));
  assert.ok(!b.info.canRally);
});

test('两塔时骑兵会择翼。远射点名真实工事仍会遭到还击，目标被拆后旧令失效',t=>{
  const home=create(t);
  assert.ok(home.line.build('post1','turret') && home.line.build('post6','ballista'));
  const {sc,b,line}=create(t,home.b.snapshot());
  const rider=role(b,'rider'),bow=role(b,'archer'),o=b.orders;
  b.launch(false);
  run(sc,.12);
  const team=o.team(bow),tower=line.placements()[0];
  assert.ok(['left','right'].includes(o.get(rider)?.kind));
  assert.ok(!b.issue(team,'guns','siege',{...tower}));
  assert.ok(b.issue(team,'guns','siege',tower));
  assert.ok(!o.get(rider).target && o.get(bow).target===tower);
  // Give the archer one unopposed shot, then expose it to return fire.
  sc.modes.body=()=>({});
  for(const t of line.placements())t.cool=2;
  const [x,,z]=tower.at;
  bow.ch.teleport([x,sc.level.groundAt(x,z+7),z+7],Math.PI);
  const fire=run(sc,1).flatMap(a=>a.mods).filter(e=>e.type==='salvo' && e.by===bow.id);
  assert.ok(fire.length && fire.every(e=>e.to===tower.id));
  const hp=bow.hp;
  tower.hp=0;
  o.step();
  assert.ok(bow.hp>0 && !o.get(bow));
  assert.ok(!b.issue(team,'guns','siege',tower));
  const counter=run(sc,2.1).flatMap(a=>a.mods);
  assert.ok(bow.hp<hp && counter.some(e=>e.type==='shot' && e.to===bow.id));
  assert.ok(!b.counter(rider));
});

test('守方可指定截击并撤回，跟随者出击，驻守者不离开，被隐藏和下一波的兵不能选',t=>{
  const {sc,b,pets,line,waves}=create(t);
  pets.adopt('sprig');pets.adopt('agate');
  assert.ok(line.station('agate','post2'));
  assert.ok(!b.counter(sc.cb.foes.find(f=>f.dormant)));
  waves.call();run(sc,.1);
  const rider=line.threats.find(f=>f.squadRole==='rider');
  assert.ok(rider && !b.issue(b.orders.team(rider),'horse','hold'));
  rider.obscured=true;assert.ok(!b.counter(rider));rider.obscured=false;
  const [x,,z]=sc.ch.feet;
  rider.ch.teleport([x,sc.level.groundAt(x,z+10),z+10],Math.PI);
  assert.ok(b.counter(rider));
  assert.ok(line.intercept===rider && line.marked===rider);
  run(sc,.2);
  const party=()=>pets.readout().roster;
  assert.equal(party()[0].target,rider.id);
  assert.equal(party()[1].post,'post2');
  assert.ok(!party()[1].target);
  assert.ok(b.counter(null));run(sc,.1);
  assert.equal(party()[0].target,null);
  assert.equal(line.marked,null);
  assert.ok(b.counter(rider));
  sc.cb.strike(rider.id,{dmg:500},rider.ch.feet,'test');
  run(sc,.1);assert.ok(!line.marked && !line.intercept && !b.counter(rider));
  assert.equal(party()[1].post,'post2');
});

test('整队护卫时领队带路，交还托管后不与盾兵互相等待。取消和换波都能清空军令',t=>{
  const {sc,b}=drills(t),o=b.orders,captain=role(b,'captain'),shield=role(b,'shield');
  b.plan.selected=captain;b.launch();
  const team=o.team(captain);
  assert.ok(b.issue(team,'all','escort'));
  const first=up(captain);
  assert.ok(b.choose(captain,false));
  run(sc,3.2);
  assert.ok(up(captain)<first-6 && up(shield)<first-4);
  assert.equal(o.get(shield).guide,captain);
  assert.ok(b.issue(team,'all','auto'));
  assert.ok(b.live().every(f=>!o.get(f)));
  assert.ok(b.issue(team,'foot','hold'));
  for(const f of b.live())sc.cb.strike(f.id,{dmg:500,poise:30},f.ch.feet,'test');
  run(sc,.18);
  assert.ok(b.plan && !b.issue(team,'all','hold'));
  b.launch(false);
  assert.ok(!b.issue(team,'all','press'));
  assert.ok(b.live().every(f=>!o.get(f)));
});

test('换人后反向带队，旧护卫脱离跟随。放手后两人不会互相追逐',t=>{
  const {sc,b}=drills(t),o=b.orders,rider=role(b,'rider'),shield=role(b,'shield');
  b.plan.selected=rider;b.launch();
  const team=o.team(rider);
  assert.ok(!b.issue(team,'horse','escort'));
  assert.ok(b.issue(team,'foot','escort'));
  assert.equal(o.get(shield).guide,rider);
  assert.ok(b.choose(shield) && b.issue(team,'horse','escort'));
  assert.ok(!o.get(shield));
  assert.equal(o.get(rider).guide,shield);
  const before=up(shield);
  b.choose(shield,false);run(sc,3.5);
  assert.ok(up(shield)<before-6 && up(rider)<before-3);
});

test('林卫换岗不重收雇佣令。截击优先瞄准指定对象，箭要从新岗位飞出',t=>{
  const {sc,b,line,waves}=create(t);
  sc.world.bag.give('ranger',1);
  assert.ok(line.build('post1','longbow'));
  const [guard]=line.placements(),gold=sc.world.state.wallet.gold;
  line.point('post1');line.order('move');
  const dest=line.ground([0,2,6]);
  assert.ok(dest.ok && line.moving);
  line.order('land',dest);
  assert.ok(!line.moving && line.placements()[0]===guard);
  assert.equal(sc.world.bag.count('ranger'),0);
  assert.equal(sc.world.state.wallet.gold,gold);
  assert.ok(waves.call());
  run(sc,.1);
  const target=line.threats.find(f=>f.squadRole==='rider');
  const [x,,z]=guard.at;
  for(const f of line.threats){
    const dx=f===target?0:4,dz=f===target?10:5;
    f.ch.teleport([x+dx,sc.level.groundAt(x+dx,z+dz),z+dz],Math.PI);
  }
  assert.ok(b.counter(target));
  const release=run(sc,.08).flatMap(a=>a.events).find(e=>e.type==='shoot' && e.by===guard.id);
  assert.equal(release?.to,target.id);
  assert.ok(Math.hypot(release.at[0]-x,release.at[2]-z)<4);
});

test('断桥转角交还领队。手操直走被石角挡住，托管能绕回进路',t=>{
  const {sc,b}=drills(t,1),f=role(b,'captain');
  b.plan.selected=f;
  assert.ok(b.launch());run(sc,.15);
  // Reproduce the corner reached by steering straight toward the fire.
  const x=9.7,z=-20.5;
  f.ch.teleport([x,sc.level.groundAt(x,z),z],-.3144);
  go(sc,1.6,{move:[-.31,.95],camYaw:-.3144});
  const gap=()=>Math.hypot(f.ch.feet[0]-x,f.ch.feet[2]-z);
  assert.ok(gap()<.4);
  assert.ok(b.choose(f,false));
  sc.modes.body=()=>({}); // no return fire in this movement control
  run(sc,.3);
  assert.ok(gap()<1);
  run(sc,6);
  assert.ok(f.hp>0 && up(f)>-13);
});

test('同一队能在实地图上拆出骑兵，先走绕行点再攻营火。失败不丢兵，后波编制不变',t=>{
  const {b,sc}=drills(t),plan=b.plan,first=plan.teams[0],rider=role(b,'rider');
  plan.selected=rider;
  const count=first.soldiers.length;
  first.form('wedge');
  first.swap(first.slots.indexOf(rider),4);
  const slots=[...first.slots];
  const original=b.orders.team(rider);
  const reserve=sc.cb.foes.find(f=>f.lane && !plan.ids.has(f.id));
  const later=b.orders.team(reserve);
  for(const point of [[0,0],[100,100],[NaN,1]]){
    assert.ok(!b.deploy(first,point,true));
    assert.equal(first.soldiers.length,count);
  }
  assert.ok(b.deploy(first,[-34,26],true));
  assert.equal(plan.teams.length,2);
  assert.ok(plan.teams[0].slots.every((f,i)=>f===(slots[i]===rider?null:slots[i])));
  assert.ok(b.merge(plan.teams[1],plan.teams[0]));
  assert.equal(plan.teams[0].soldiers.length,count);
  assert.ok(b.deploy(plan.teams[0],[-34,26],true));
  const [infantry,wing]=plan.teams;
  infantry.order='hold';
  assert.ok(b.waypoint(wing,[-25,20]));
  assert.equal(wing.order,'press');
  const spawn=b.layout()[1].rows[0].at;
  assert.equal(b.live().length,0);
  assert.ok(b.launch(false));
  assert.notEqual(b.orders.team(rider),original);
  assert.deepEqual(b.orders.roster(b.orders.team(rider)),[rider]);
  assert.equal(b.orders.team(reserve),later);
  assert.equal(b.orders.get(infantry.soldiers[0]).kind,'hold');
  assert.equal(b.live().length,count);
  assert.ok(Math.hypot(rider.ch.feet[0]-spawn[0],rider.ch.feet[2]-spawn[2])<.3);
  assert.deepEqual(b.orders.directive(rider,.01).via,wing.via);
  rider.ch.teleport(wing.via,0);
  assert.equal(b.orders.directive(rider,.01).via,null);
  assert.equal(b.orders.get(rider).target,b.orders.guard);
});

test('保留编成但篡改花名册，或首攻工事已经拆掉，整波仍在待命',t=>{
  const {b}=drills(t),g=b.plan.teams[0],copy=g.slots.slice();
  const used=g.slots.findIndex(f=>f);
  g.slots[used]=g.slots.find((f,i)=>f && i!==used);
  assert.ok(!b.launch());
  g.slots=copy;g.order='siege';g.target={id:'gone'};
  assert.ok(!b.launch() && !b.live().length);
  g.order='auto';
  assert.ok(b.launch());
});

test('可带同一营地选择攻势和夜次。兵种、人数与敌军实际出场一致，守方挑战可委托、接管，不写原局',t=>{
  const home=create(t);
  home.line.build('post1','turret');
  const copy=home.b.snapshot(),before=structuredClone(copy);
  const base=structuredClone(spec.waves.watch.chapters);
  const harder=battleSpec(spec,2);
  assert.equal(battleSpec(spec,0),spec);
  assert.deepEqual(base,spec.waves.watch.chapters);
  const roster=(source,cycle)=>buildLevel(source,{meta:{stats:{cycle}}}).foes.filter(f=>f.wave===1 && f.lane);
  for(let i=0;i<3;i++){
    const [normal,rush,siege]=[spec,battleSpec(spec,1),harder].map(s=>roster(s,i));
    assert.ok(siege.length>rush.length && rush.length>normal.length);
    assert.ok(siege.filter(f=>f.type==='engine').length>=2);
    assert.deepEqual(new Set(normal.map(f=>f.lane)),new Set(siege.map(f=>f.lane)));
  }
  const trial=structuredClone(copy);
  trial.meta.stats.cycle=2;
  const sc=makeScene(R,harder,{combat:true,meta:trial.meta});
  t.after(()=>{sc.cb.nav.dispose();sc.phys.world.free();});
  const b=sc.modes.battle,w=sc.mods.find(m=>m.id==='waves');
  assert.ok(b.begin(trial,true));
  assert.ok(b.defending && !b.exercise && !b.plan && !b.snapshot());
  assert.ok(b.watch());
  assert.ok(w.call());
  run(sc,.18);
  assert.equal(b.live().length,roster(harder,2).length);
  b.resume();
  assert.ok(!b.delegated && !b.choose(b.live()[0]));
  assert.deepEqual(copy,before);
  assert.deepEqual(home.b.snapshot(),before);
});

test('弩车在连续轻击下仍能完整射出一发。破稳后中断，不把受击当作发射',t=>{
  const {b,sc}=drills(t,1),gun=role(b,'battery');
  b.plan.selected=gun;
  assert.ok(b.launch());
  const attack={camYaw:Math.PI,attack:true};
  const shots=[];
  for(let i=0;i<6;i++){
    sc.cb.strike(gun.id,{dmg:1,knock:2,poise:1},sc.ch.feet,'tower');
    shots.push(...go(sc,.31,attack).flatMap(s=>s.mods).filter(e=>e.by===gun.id && e.type==='salvo'));
  }
  assert.equal(shots.length,1);
  const last=gun.lastSalvo;
  const initial=[...gun.ch.feet];
  go(sc,.62,{...attack,move:[0,1]});
  assert.ok(Math.hypot(gun.ch.feet[0]-initial[0],gun.ch.feet[2]-initial[2])>.5);
  assert.equal(gun.lastSalvo,last);
  assert.equal(gun.siegeDraw,0);
  go(sc,2.38,attack);
  assert.ok(gun.siegeDraw>0);
  sc.cb.strike(gun.id,{dmg:1,knock:6,poise:gun.poiseMax+1},sc.ch.feet,'hammer');
  run(sc,.06);
  assert.equal(gun.siegeDraw,0);
  assert.equal(gun.lastSalvo,last);
});

test('北坡房后整队。车弩不能出生在屋里、隔墙或走不通的地块',t=>{
  const source=battleSpec(spec,2),copy=create(t).b.snapshot();
  const sc=makeScene(R,source,{combat:true,meta:copy.meta});
  t.after(()=>{sc.cb.nav.dispose();sc.phys.world.free();});
  const b=sc.modes.battle;
  assert.ok(b.begin(copy));
  const team=b.plan.teams[0],flag=[-10.084,41];
  assert.ok(!b.deploy(team,[-13,38]));
  assert.ok(b.deploy(team,flag));
  const rows=b.layout()[0].rows;
  assert.ok(rows.some(r=>r.f.squadRole==='battery'));
  for(const {f,at} of rows){
    const nav=sc.cb.nav.for(f.ch.T);
    assert.ok(nav.straight([flag[0],sc.level.groundAt(...flag),flag[1]],at),f.name);
    assert.ok(nav.path(at,b.orders.guard.at).points.some(p=>Math.hypot(p[0],p[2])<15));
  }
});

test('战场拖出同兵种、退回和重摆只改变草案。预演位置与正式出兵一致',t=>{
  const home=create(t),copy=home.b.snapshot();
  copy.meta.stats.cycle=2;
  const sc=makeScene(R,battleSpec(spec,2),{combat:true,meta:copy.meta});
  t.after(()=>{sc.cb.nav.dispose();sc.phys.world.free();});
  const b=sc.modes.battle;
  assert.ok(b.begin(copy));
  const {plan}=b,first=plan.teams[0],teams=plan.teams.length;
  const slots=[...first.slots],guns=first.soldiers.filter(f=>f.squadRole==='battery');
  assert.ok(guns.length>=2);
  const point=[-34,26],prior=guns.map(f=>[...f.ch.feet]);
  const draft=b.previewMove(first,point,guns);
  assert.deepEqual(draft.at(-1).rows.map(r=>r.f),guns);
  assert.equal(plan.teams.length,teams);assert.ok(!b.canRestore);
  assert.ok(!b.deploy(first,[0,0],guns) && !b.deploy(first,point,[guns[0],guns[0]]));
  assert.ok(!b.canRestore && !b.live().length);
  assert.ok(b.deploy(first,point,guns));
  assert.equal(plan.teams.length,teams+1);
  assert.deepEqual(guns.map(f=>f.ch.feet),prior);
  assert.equal(plan.selected,guns[0]);
  assert.ok(b.restore());
  assert.equal(plan.teams[0],first);assert.deepEqual(first.slots,slots);
  assert.ok(b.reform(first,{form:'wedge'}));
  assert.ok(b.reform(first,{heading:.8}));
  assert.ok(!b.mark(first,{id:'none'}));
  assert.ok(b.restore());assert.equal(first.heading,0);
  assert.equal(first.kind,'wedge');
  assert.ok(b.restore());assert.deepEqual(first.slots,slots);assert.ok(!b.restore());
  assert.ok(b.deploy(first,point,guns));
  const wing=plan.teams.at(-1);
  assert.ok(b.mark(wing,b.orders.guard));
  assert.ok(b.launch(false));assert.ok(!b.canRestore);
  for(const {f,at} of draft.at(-1).rows){
    assert.deepEqual(f.home,at);
    assert.ok(Math.hypot(at[0]-f.ch.feet[0],at[2]-f.ch.feet[2])<.02);
    assert.ok(Math.abs(f.ch.feet[1]-at[1])<=.051); // teleport settles down 5 cm
    assert.equal(b.orders.get(f).target,b.orders.guard);
  }
  const team=b.orders.team(guns[0]);
  assert.ok(b.issue(team,'all','press',null,[-25,20]));
  assert.equal(b.orders.get(guns[0]).via[0],-25);
  assert.ok(!b.issue(team,'all','press',null,[200,200]));
  assert.equal(b.orders.get(guns[0]).via[0],-25);
});

test('后两夜和自由守夜都保留增援。强袭有冲锋兵，围城有成组弩车',()=>{
  const wave=(world,cycle)=>buildLevel(world,{meta:{stats:{cycle}}}).foes.filter(f=>f.wave===1 && f.lane);
  assert.ok(wave(spec,1).length>wave(spec,0).length);
  assert.ok(wave(spec,3).length>=wave(spec,2).length);
  const count=(stage,type)=>wave(battleSpec(spec,stage),2).filter(f=>f.type===type).length;
  assert.ok(count(1,'lancer')>count(2,'lancer'));
  assert.ok(count(2,'engine')>count(1,'engine'));
});

test('单独挪骑兵仍在原队。出兵站在挪到的位置并跟队，换阵形归位，离队只由分队决定',t=>{
  const {sc,b}=drills(t),g=b.plan.teams[0],rider=role(b,'rider');
  assert.ok(b.deploy(g,[-34,26]));
  const count=g.soldiers.length,at=f=>b.layout()[0].rows.find(r=>r.f===f).at;
  const others=g.soldiers.filter(f=>f!==rider),stood=others.map(f=>at(f)),was=at(rider);
  const near=(p,q,d=.3)=>Math.hypot(p[0]-q[0],p[2]-q[1])<d;
  const {spot}=rankGrid(g,sc.level),aim=spot([5.5,-3]);
  const seen=b.previewShift(g,[rider],aim);
  assert.ok(!seen.edge && near(seen.rows[0].rows.find(r=>r.f===rider).at,aim,1.3));
  assert.deepEqual(at(rider),was,'预演不改草案');
  assert.ok(b.shift(g,[rider],aim));
  assert.equal(b.plan.teams.length,1);assert.equal(g.soldiers.length,count);
  assert.equal(b.plan.selected,rider);
  assert.ok(near(at(rider),aim,1.3));
  assert.deepEqual(others.map(f=>at(f)),stood,'其余人原地不动');
  // Too far away: stop at the edge, still in the team.
  assert.ok(b.previewShift(g,[rider],spot([40,0])).edge);
  assert.ok(!b.shift(g,[rider],[NaN,0]) && !b.shift(g,[{}],aim) && !b.shift(g,[],aim));
  assert.ok(b.restore());assert.deepEqual(at(rider),was);
  assert.ok(b.shift(g,[rider],aim));
  assert.ok(b.reform(g,{form:'wedge'}));assert.equal(g.places.size,0);
  assert.ok(b.restore());assert.ok(near(at(rider),aim,1.3));
  // Splitting and merging leave the others where the player put them.
  const shield=role(b,'shield'),wing=spot([-5.5,-2]);
  assert.ok(b.shift(g,[shield],wing));
  assert.ok(b.deploy(g,[-28,34],[rider]));
  assert.equal(b.plan.teams.length,2);
  assert.ok(near(at(shield),wing,1.3));
  assert.ok(b.restore());
  const post=[...at(rider)];
  assert.ok(b.launch(false));
  assert.ok(near(rider.ch.feet,[post[0],post[2]],.35));
  assert.equal(b.orders.team(rider),b.orders.team(shield));
  assert.equal(b.live().length,count);
});

test('手动挪开的两人换位时交换位置，同兵种一起挪保持间距',t=>{
  const {sc,b}=drills(t),g=b.plan.teams[0],[f,h]=g.soldiers;
  assert.ok(b.deploy(g,[-34,26]));
  const {spot}=rankGrid(g,sc.level);
  const at=f=>b.layout()[0].rows.find(r=>r.f===f).at,gap=()=>Math.hypot(at(f)[0]-at(h)[0],at(f)[2]-at(h)[2]);
  const before=gap();
  assert.ok(b.shift(g,[f,h],spot([5.8,-3.4])));
  assert.ok(Math.abs(gap()-before)<1.4);
  assert.ok(b.shift(g,[f],spot([-6,1])));
  const a=at(f),c=at(h);
  assert.ok(b.reform(g,{swap:[g.slots.indexOf(f),g.slots.indexOf(h)]}));
  assert.ok(Math.hypot(at(f)[0]-c[0],at(f)[2]-c[2])<1.4 && Math.hypot(at(h)[0]-a[0],at(h)[2]-a[2])<1.4);
});

test('开战后仍能让一个兵种换到标记处站住，其余人照常推进',t=>{
  const {sc,b}=drills(t),o=b.orders,rider=role(b,'rider'),shield=role(b,'shield');
  assert.ok(b.launch(false));
  const from=[...rider.ch.feet],to=[from[0]+7,from[2]-4];
  const team=o.team(rider);
  assert.ok(b.issue(team,'horse','hold',null,to));
  assert.equal(o.get(rider).kind,'hold');assert.equal(o.get(rider).via,undefined);
  assert.ok(!o.get(shield));
  assert.ok(o.get(rider).until>sc.cb.time+o.seconds);
  run(sc,4);
  assert.ok(Math.hypot(rider.ch.feet[0]-to[0],rider.ch.feet[2]-to[1])<2,rider.ch.feet.join());
  assert.ok(Math.hypot(shield.ch.feet[0]-from[0],shield.ch.feet[2]-from[2])>3);
});

test('开战后标记处正好站着人，也能把全队挪过去。地图外仍然不行',t=>{
  const {sc,b}=drills(t,1),o=b.orders;
  assert.ok(b.launch(false));run(sc,1.5);
  const [team]=o.active(),[x,,z]=b.live()[0].ch.feet;
  assert.ok(o.roster(team,'all').some(f=>f.squadRole==='battery'),'要带着最宽的弩车');
  assert.ok(b.issue(team,'all','hold',null,[x,z]));
  const at=o.get(o.leader(team)).at;
  assert.ok(Math.hypot(at[0]-x,at[2]-z)<=3.21);
  for(const f of o.roster(team,'all'))
    assert.ok(!sc.cb.phys.bodyBlocked([at[0],at[1]+.36,at[2]],f.ch.T.radius,f.ch.T.height-.32,f.ch.collider,true));
  assert.equal(b.issue(team,'all','hold',null,[x+400,z]),false);
});
