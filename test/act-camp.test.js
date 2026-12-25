// The camp on squares: walls laid in runs, a gate that knows its own people, a yard that grows a little.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {workshop} from '../scripts/daybreak.mjs';
import {twilight} from '../scripts/twilight.mjs';
import {makeScene,run} from '../src/act/sim.js';
import {startMeta,nextRun} from '../src/act/world.js';
await R.init();
const spec=twilight(workshop());
function camp(fn,{gold=900,meta=null}={}) {
  const s=makeScene(R,spec,{combat:true,...(meta?{meta}:{})});
  try {
    run(s,.1);
    if(!meta)s.world.state.wallet.gold=gold;
    const m=id=>s.mods.find(m=>m.id===id);
    return fn(s,m('line'),m('waves'),m('pets'));
  } finally { s.cb.nav.dispose(); s.phys.world.free(); }
}
const rich=(...types)=>{const m=startMeta(spec);m.wallet.gold=900;m.crew={seen:[],roster:types.map((type,i)=>({id:'p'+(i+1),type,duty:'rest'}))};return m;};
const at=(s,x,z)=>[x,s.level.groundAt(x,z),z];
const walls=l=>l.placements().filter(t=>t.base.id==='palisade');
const gates=l=>l.placements().filter(t=>t.def.gate);
/** Three sides and a gate in the middle of the north one. */
function enclose(s,l) {
  for(const [a,b] of [[[-12,12],[-3,12]],[[3,12],[12,12]],[[12,12],[12,-12]],[[12,-12],[-12,-12]],[[-12,-12],[-12,12]]])
    assert.equal(typeof l.wallRow(at(s,...a),at(s,...b),'palisade'),'number',a.join());
}

test('墙落在格子边上，点两下拉一道，钱不够就少拉几段，拉错了原价退回',()=>camp((s,l)=>{
  s.world.state.wallet.gold=22;
  const from=at(s,-6.4,11.7), to=at(s,6.2,12.6);
  const start=s.world.state.wallet.gold;
  l.pointGround(at(s,4.5,4.5));
  const pick=l.choice().options.findIndex(o=>o.name.startsWith('木墙'));
  assert.ok(pick>=0);l.choose(pick);
  assert.ok(l.moving.row);
  l.order('land',l.ground(from));
  const q=l.ground(to);
  assert.ok(q.ok);assert.match(q.word,/4 段 20 金/);
  assert.equal(l.order('land',q),undefined);
  assert.equal(walls(l).length,4);
  assert.equal(s.world.state.wallet.gold,start-20);
  for(const t of walls(l)){assert.equal(t.at[2],12);assert.equal(Math.abs(t.at[0]%3),1.5);assert.equal(t.yaw,0);}
  l.order('back');
  assert.equal(walls(l).length,0);assert.equal(s.world.state.wallet.gold,start);
  assert.deepEqual([l.moving.from[0],l.moving.from[2]],[-6,12]);
  l.order('cancel');assert.equal(l.moving,null);
}));

test('设施一格一个，朝向只按直角转。墙和设施不会互相压住',()=>camp((s,l)=>{
  const a=l.buildAt(at(s,5.2,4.9),'turret'), b=l.buildAt(at(s,8.3,3.1),'garden');
  assert.deepEqual([a.at[0],a.at[2]],[4.5,4.5]);
  assert.deepEqual([b.at[0],b.at[2]],[7.5,4.5]);
  assert.equal(l.buildAt(at(s,4,4),'ward'),null,'一格只放一个');
  assert.equal(Math.abs(b.yaw/(Math.PI/2)%1),0);
  assert.equal(l.wallRow(at(s,3,6),at(s,9,6),'palisade'),2,'贴着设施也能立墙');
}));

test('不能把自己围死：最后一道要留口或装门。门能直接换掉一段墙，并退回墙钱',()=>camp((s,l)=>{
  enclose(s,l);
  assert.equal(walls(l).length,30);
  const why=l.wallRow(at(s,-3,12),at(s,3,12),'palisade');
  assert.match(why,/营门/);assert.equal(walls(l).length,30);
  assert.equal(l.wallRow(at(s,-3,12),at(s,0,12),'palisade'),1);
  const gold=s.world.state.wallet.gold;
  assert.ok(l.buildAt(at(s,1.5,12.2),'gate'));
  assert.equal(s.world.state.wallet.gold,gold-12);
  assert.ok(l.buildAt(at(s,-1.4,11.9),'gate'),'装在墙上');
  assert.equal(s.world.state.wallet.gold,gold-24+5);
  assert.equal(walls(l).length,30);assert.equal(gates(l).length,2);
  assert.equal(l.routeIssue(),null);
}));

test('营门只给自己人开。敌人的身子过不去，主角走过去就开，走远又关上',()=>camp((s,l)=>{
  enclose(s,l);
  assert.equal(l.wallRow(at(s,-3,12),at(s,0,12),'palisade'),1);
  const g=l.buildAt(at(s,1.5,12),'gate');
  s.ch.teleport(at(s,1.5,9.5));s.ch.yaw=0;run(s,.2);
  assert.ok(!g.open);
  run(s,1.4,()=>({move:[0,1]}));
  assert.ok(s.ch.feet[2]>13.5,'主角出得去 '+s.ch.feet[2]);
  run(s,.2,()=>({move:[0,0]}));
  run(s,1,()=>({move:[0,1]}));assert.ok(!g.open);
  // A wall is a wall to everyone.
  s.ch.teleport(at(s,7.5,9.5));run(s,.1);run(s,1.4,()=>({move:[0,1]}));
  assert.ok(s.ch.feet[2]<11.8,'墙挡得住 '+s.ch.feet[2]);
  const foe=s.cb.foes.find(f=>!f.pet&&!f.lane), ray=s.phys.ray([1.5,g.at[1]+1,14],[0,0,-1],4,foe.ch.collider);
  assert.equal(ray?.id,g.id,'敌人那边是关着的');
  assert.equal(s.phys.ray([1.5,g.at[1]+1,14],[0,0,-1],2.4,s.ch.collider),null);
}));

test('人手里射的箭打在墙上，塔的箭越过墙，开着的营门放箭过去',()=>camp((s,l)=>{
  l.wallRow(at(s,-6,12),at(s,6,12),'palisade');
  const y=l.placements()[0].at[1]+1;
  const shot=(from,h=y,x=1.5)=>{
    const ar=s.cb.launch({from,origin:[x,h,10],point:[x,h,14],spec:{dmg:1,speed:30,grav:0,bolt:true}});
    run(s,.2);return ar;
  };
  assert.ok(shot(s.cb.hero).pos[2]<12,'主角的箭');
  assert.ok(shot({id:'ally:p1',side:'ally'}).pos[2]<12,'伙伴的箭');
  assert.ok(shot(s.cb.hero,y+2).pos[2]>12.5,'抬高了能过墙头');
  assert.ok(shot({id:'tower',side:'world'}).pos[2]>12.5);
  assert.ok(shot({id:'raider',side:'foe'}).pos[2]<12);
  // The gate: shut it is a wall, open (someone of ours at it) an arrow goes out.
  const gate=l.buildAt(at(s,7.5,12),'gate');assert.ok(gate);
  s.ch.teleport(at(s,0,3));run(s,1);assert.ok(!gate.open);
  assert.ok(shot(s.cb.hero,y,7.5).pos[2]<12,'门关着');
  s.ch.teleport(at(s,7.5,10.6));run(s,.6);assert.ok(gate.open>.9);
  assert.ok(shot(s.cb.hero,y,7.5).pos[2]>12.5,'门开着');
}));

test('整道一起升级，隔夜墙、门、耐久和朝向都还在',()=>camp((s,l)=>{
  assert.equal(l.wallRow(at(s,-6,12),at(s,3,12),'palisade'),3);
  l.wallRow(at(s,-6,12),at(s,-6,6),'palisade');
  assert.ok(l.buildAt(at(s,4.5,12),'gate'));
  l.wallRow(at(s,-12,-6),at(s,-12,-12),'palisade');
  const [w]=walls(l), gold=s.world.state.wallet.gold;
  l.point(w.id);
  const up=l.choice().options[0];assert.match(up.name,/5 段/);
  l.choose(0);
  assert.equal(s.world.state.wallet.gold,gold-45);
  assert.equal(walls(l).filter(t=>t.lv===1).length,5);
  w.hp=33;
  const meta=s.world.meta(), kept=l.fortRows();
  s.world.kept().forts=kept;
  camp((s2,l2)=>{
    assert.equal(l2.placements().length,8);
    const w2=l2.placements().find(t=>Math.hypot(t.at[0]-w.at[0],t.at[2]-w.at[2])<.1);
    assert.equal(w2.hp,33);assert.equal(w2.lv,1);assert.equal(w2.yaw,w.yaw);
    assert.equal(gates(l2).length,1);
  },{meta:nextRun(s.world.meta(),spec,{rest:true}).meta});
}));

test('营地自己慢慢长一点：有上限，走近才收，派了伙伴快一些，花钱换不来',()=>camp((s,l,w,p)=>{
  const {industry}=l;
  assert.ok(l.buildAt(at(s,7.5,4.5),'garden'));
  assert.deepEqual(industry.jobs().map(j=>j.id),['garden']);
  assert.equal(industry.sites.find(r=>r.b.id==='garden').b.recipes.length,0);
  s.ch.teleport(at(s,-8,-4));
  industry.grow(109,s.cb.hero,[]);assert.equal(industry.held('garden').n,0);
  industry.grow(2,s.cb.hero,[]);assert.equal(industry.held('garden').n,1);
  industry.grow(5000,s.cb.hero,[]);assert.equal(industry.held('garden').n,3,'存满就停');
  const before=s.world.bag.count('berry'), said=[];
  s.ch.teleport(at(s,7.5,2.6));industry.grow(.01,s.cb.hero,said);
  assert.equal(s.world.bag.count('berry'),before+3);assert.equal(said[0].type,'harvest');
  assert.equal(industry.held('garden').n,0);
  // A day's worth stays well under one walk to the berry slope.
  assert.ok((480+120)/industry.held('garden').every<6);
  assert.ok(p.assign('p1','work'));
  assert.equal(s.world.state.crew.roster[0].job,'garden');
  assert.ok(industry.held('garden').pace>1.5,'对口的干得更快');
},{meta:rich('kind1')}));

test('兽栏多出床位和巡逻名额，扩建再多一些',()=>camp((s,l,w,p)=>{
  assert.equal(l.sum('beds'),0);
  assert.ok(l.buildAt(at(s,-7.5,4.5),'den'));
  assert.equal(l.sum('beds'),3);assert.equal(l.sum('patrol'),1);
  assert.equal(l.industry.upgrade('den'),undefined);
  assert.equal(l.sum('beds'),6);assert.equal(l.sum('patrol'),2);
}));
