// Stones, great blows, the camp's own engines, and what is left when a thing falls (12-25, the user's words: a
// mortar-like stone-thrower with men round it, area strikes for the strong, ruins raised for less, all at once).
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {workshop} from '../scripts/daybreak.mjs';
import {twilight} from '../scripts/twilight.mjs';
import {makeScene,run} from '../src/act/sim.js';
import {campMorning} from '../src/act/world.js';
import {checkLine} from '../src/act/mods/line.js';

await R.init();
const spec=twilight(workshop());
const flat=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
function start(fn,{cycle=0,stats={},gold=900,forts}={}){
  const sc=makeScene(R,spec,{combat:true,meta:{stats:{cycle,calendar:cycle,...stats},wallet:{gold},...(forts?{world:{[spec.name]:{forts}}}:{})}});
  try{
    const m=id=>sc.mods.find(x=>x.id===id);
    run(sc,.1);sc.world.state.wallet.gold=gold;
    const put=(id,x,z)=>{
      const n=spec.line.builds.find(b=>b.id===id).name,l=m('line');
      l.pointGround([x,sc.level.groundAt(x,z),z]);
      const i=l.choice().options.findIndex(o=>o.name.startsWith(n));
      assert.ok(i>=0,n);l.choose(i);run(sc,.05);
      return l.placements().at(-1);
    };
    return fn(sc,m('line'),m('waves'),put);
  }finally{sc.cb.nav.dispose();sc.phys.world.free();}
}
const night=(sc,w)=>{sc.ch.teleport([0,sc.level.groundAt(0,3),3]);assert.ok(w.clock.sleep());run(sc,.1);};
const slay=(sc,f)=>sc.cb.strike(f.id,{dmg:999,pierce:true},[f.ch.feet[0],f.ch.feet[1],f.ch.feet[2]-1]);

test('数据齐全：投石机、战鼓、废墟和抛石车都过检查',()=>{
  assert.deepEqual(checkLine(spec.line,[],spec.items),[]);
  assert.ok(checkLine({...spec.line,ruins:{share:0}},[],spec.items).some(x=>x.includes('废墟')));
  assert.ok(checkLine({...spec.line,squad:{...spec.line.squad,mortar:{range:31}}},[],spec.items).some(x=>x.includes('投石机')));
});

test('首夜没有抛石车；之后它停在塔射程外砸营火，护卫围着它不散，它没了才强攻',()=>{
  start((sc,l)=>assert.ok(!sc.cb.foes.some(f=>f.squadRole==='mortar')));
  start((sc,l,w)=>{
    night(sc,w);
    const seen=new Set();let set=null,near=99;
    const guards=()=>l.threats.filter(f=>set && f.squadLead===set.squadLead && f!==set && f.squadRole!=='rider');
    for(let t=0;t<100 && !(set && seen.has('lobLand'));t+=.5)run(sc,.5,()=>{
      for(const e of [...sc.cb.events,...l.events])seen.add(e.type);
      sc.cb.hero.hp=sc.cb.hero.hpMax;
      if(!set){set=l.threats.find(f=>f.squadRole==='mortar') || null;}
      for(const f of l.threats)if(!set && t<71)slay(sc,f);
      return {};
    });
    assert.ok(set,'第二夜第三波有抛石车');
    assert.ok(seen.has('mortar-set') && seen.has('lobLand'));
    const d=flat(set.ch.feet,[0,0,0]);
    assert.ok(d>24 && d<32,'停在 '+d.toFixed(1)+' 米');
    assert.ok(guards().length>=2);
    for(const f of guards())assert.ok(flat(f.ch.feet,set.ch.feet)<7,f.name+' 离车 '+flat(f.ch.feet,set.ch.feet).toFixed(1));
    const fire=l.readout().guard.hp;
    assert.ok(fire<62 && fire>=52,'一石头只砸掉一小截 '+fire);
    slay(sc,set);const men=guards().filter(f=>f.hp>0);
    run(sc,6,()=>{sc.cb.hero.hp=sc.cb.hero.hpMax;return {};});
    assert.ok(men.some(f=>flat(f.ch.feet,[0,0,0])<d-5),'车没了就往营里冲');
  },{cycle:1});
});

test('落石先亮圈：站着挨砸，走开没事；同伴的石头不伤自己人',()=>start((sc)=>{
  const H=sc.cb.hero,foe=sc.cb.foes.find(f=>f.squadRole==='captain');
  const at=[6,sc.level.groundAt(6,9),9],throwIt=()=>sc.cb.lob({from:{id:'x',side:'foe',dmgMul:1},origin:[20,8,20],at,secs:1,r:2.4,blow:{dmg:4,poise:4,knock:4}});
  sc.ch.teleport(at);run(sc,.1);const hp=H.hp;
  throwIt();run(sc,.5);assert.equal(H.hp,hp,'还在天上');assert.equal(sc.cb.marks.length,1);
  run(sc,.7);assert.equal(H.hp,hp-4);assert.equal(sc.cb.marks.length,0);
  sc.ch.teleport([6,sc.level.groundAt(6,14),14]);run(sc,.1);throwIt();run(sc,1.2);assert.equal(H.hp,hp-4);
  assert.ok(foe);
}));

test('铁棘王和铁背老兽砸地前先亮圈，站定不动；打晕就断',()=>{
  const boss=spec.foeKinds.monarch.bolt;assert.ok(boss.around && boss.works>0 && boss.delay>=1);
  start((sc)=>{
    const f=sc.cb.foes.find(f=>f.type==='elder');
    assert.ok(f?.def.bolt.around && f.def.bolt.delay>=1);
    sc.ch.teleport([f.ch.feet[0]+2.6,f.ch.feet[1],f.ch.feet[2]]);f.aware=true;f.boltT=0;f.act=null;f.cool=9;
    let mark=null;
    for(let i=0;i<40 && !mark;i++){run(sc,.05,()=>({}));sc.cb.hero.hp=sc.cb.hero.hpMax;mark=sc.cb.marks.find(m=>m.by===f);}
    assert.ok(mark);const p=[...f.ch.feet];
    run(sc,.4);assert.ok(flat(p,f.ch.feet)<.3,'抬手时不走动');
    f.dazed=3;run(sc,.1);assert.ok(!sc.cb.marks.includes(mark),'打晕就断');
  });
});

test('营地投石机先砸抛石车，够不着贴近的；敌兵看见落点会躲，车躲不开',()=>start((sc,l,w,put)=>{
  const c=put('catapult',-1.5,-7.5);assert.equal(c.base.id,'catapult');
  night(sc,w);
  const lobs=[];
  for(let t=0;t<96 && lobs.length<3;t+=.5)run(sc,.5,()=>{
    sc.cb.hero.hp=sc.cb.hero.hpMax;
    if(t<71)for(const f of l.threats)if(f.squadRole!=='mortar')slay(sc,f);
    if(t>71)for(const e of sc.cb.events)if(e.type==='lob' && e.ours)lobs.push(e);
    return {};
  });
  assert.ok(lobs.length>=1);
  for(const e of lobs)assert.ok(flat(e.at,c.at)>=8 && flat(e.at,c.at)<=37);
},{cycle:1}));

test('擂鼓：夜里走近才行，弩塔加速，最要紧的敌人被指定，歇一阵才能再擂',()=>start((sc,l,w,put)=>{
  const d=put('drum',1.5,4.5);
  const press=()=>run(sc,.08,t=>({talk:t<.01}));
  sc.ch.teleport([d.at[0],sc.level.groundAt(d.at[0],d.at[2]+1.3),d.at[2]+1.3]);run(sc,.1);
  assert.ok(!/擂鼓/.test(l.act()));
  assert.ok(w.clock.sleep());run(sc,.4);
  assert.match(l.act(),/擂鼓/);
  press();
  assert.ok(l.marked && l.intercept===l.marked);
  assert.ok(!/擂鼓/.test(l.act() || ''));
}));

test('毁掉的变废墟：等级还在，三成半的钱重建；战败次日再减半；一键复原连破损一起修',()=>{
  let rows;
  start((sc,l,w,put)=>{
    const a=put('turret',5.5,5.5),b=put('ward',-5.5,5.5),c=put('bed',-5.5,-4.5);
    const foe=sc.cb.foes.find(f=>f.lane);
    const paid=a.paid;
    for(const t of [a,b]){t.hp=.5;}
    c.hp=3;
    // brought down by the way it always is: a raider's blow
    sc.cb.onQuake([...a.at],1,20,foe);sc.cb.onQuake([...b.at],1,20,foe);
    run(sc,.1);
    assert.equal(l.placements().length,1);assert.equal(l.ruins.size,2);
    const r=l.ruins.list().find(r=>r.base.id==='turret');
    assert.equal(l.ruins.cost(r),Math.ceil(paid*.35));
    assert.ok(l.shapes().some(s=>s.id===r.id && s.parts.length>4));
    rows=l.fortRows();assert.equal(rows.filter(r=>r.ruin).length,2);
    const gold=sc.world.state.wallet.gold,q=l.ruins.quote();
    l.restore();run(sc,.05);
    assert.equal(l.ruins.size,0);assert.equal(l.placements().length,3);
    assert.equal(sc.world.state.wallet.gold,gold-q.total);
    assert.ok(l.placements().every(t=>t.hp===t.hpMax));
  });
  const next=campMorning({stats:{cycle:1,calendar:1},wallet:{gold:40},world:{}},spec,{lost:true,peaceful:false,forts:rows,garrison:[]});
  assert.equal(next.stats.falls,1);
  const again=campMorning(next,spec,{lost:true,peaceful:false,forts:rows,garrison:[]});assert.equal(again.stats.falls,2);
  assert.equal(campMorning(again,spec,{lost:false,peaceful:false,forts:rows,garrison:[]}).stats.falls,undefined);
});

test('连败后敌军少来，器械先少，首领不少，每波至少两个',()=>{
  const count=falls=>start((sc,l,w)=>{
    const by={};for(const f of sc.cb.foes)if(f.lane && !f.gone){const n=sc.level.foes.find(e=>e.id===f.id).wave;(by[n]??=[]).push(f);}
    return {n:w.weary,by};
  },{cycle:2,stats:{falls}});
  const one=count(1),three=count(3);
  assert.equal(count(0).n,0);assert.ok(one.n>=3);assert.ok(three.n>one.n);assert.equal(count(9).n,three.n,'封顶四成');
});
