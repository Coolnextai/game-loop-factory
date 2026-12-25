// The houses on the ridge and the smith (mods/homes.js, forge.js): a ruin is as big as the house on it, so nothing about
// the fight or the building changes with it; who comes and when; the hammer, the grades and the words, and all of it kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {workshop} from '../scripts/daybreak.mjs';
import {twilight} from '../scripts/twilight.mjs';
import {makeScene,run} from '../src/act/sim.js';
import {startMeta,campMorning} from '../src/act/world.js';
import {cleanMeta} from '../src/act/save.js';
import {createForge,forgedMod,judge,pointer,EDGE} from '../src/act/forge.js';
import {fTarget} from '../src/act/mods/index.js';

await R.init();
const spec=twilight(workshop());
const rich=()=>{const m=startMeta(spec);m.wallet.gold=900;m.bag.push({item:'amber',n:30});return m;};
function start(fn,m=rich()){
  const s=makeScene(R,spec,{combat:true,meta:m});
  try{run(s,.1);const mod=Object.fromEntries(s.mods.map(x=>[x.id,x]));return fn(s,mod.homes,mod);}
  finally{s.cb.nav.dispose();s.phys.world.free();}
}
const stand=(s,x,z)=>s.ch.teleport([x,s.level.groundAt(x,z)+.05,z]);
const saved=s=>cleanMeta(JSON.parse(JSON.stringify(s.world.meta())),{items:s.world.items}).meta;
// One hammer blow at a time, all of them where they should go.
const forgeUp=(f,id,n)=>{for(let i=0;i<n;i++){assert.equal(f.start(id),null);let r;do r=f.strike(f.round.at);while(!r.done);assert.ok(r.up);}};

test('旧屋和修好的房子占地一样，路线、寻路、能盖的格子都不变；墙圈里和四条来路上没有房子',()=>start((s,h,{line,field})=>{
  // No crate where the smith works: the key there is his.
  for(const c of field.shapes().filter(x=>/^cargo:/.test(x.id)))for(const p of h.plots)assert.ok(Math.hypot(c.at[0]-p.at[0],c.at[2]-p.at[2])>5,c.id);
  const solids=()=>JSON.stringify([s.level.solids.length,s.phys.world.colliders.len()]);
  const before=solids(), issue=line.routeIssue();
  assert.equal(issue,line.routeIssue());
  const spots=()=>{const r=[];for(let x=-12;x<=12;x+=3)for(let z=-12;z<=12;z+=3){const g=line.ground([x+1.5,s.level.groundAt(x+1.5,z+1.5),z+1.5]);r.push(!!g?.ok);}return r.join('');};
  const free=spots();
  for(const p of spec.homes.plots){
    assert.ok(Math.abs(p.at[0])-2.6>13,'在十二米的墙圈外');
    for(const l of spec.line.lanes)for(let i=1;i<l.path.length;i++){
      const [a,b]=[l.path[i-1],l.path[i]].map(q=>[q[0],q.at(-1)]);
      for(let k=0;k<=1;k+=.02)assert.ok(Math.hypot(a[0]+(b[0]-a[0])*k-p.at[0],a[1]+(b[1]-a[1])*k-p.at[1])>8,'不在来路上');
    }
    assert.ok(h.mend(p.id));
  }
  run(s,.2);assert.equal(solids(),before);assert.equal(spots(),free);
  // Nothing a raid can choose to break, and no blow has anything to take from it.
  assert.ok(!line.placements().some(t=>/homestead/.test(t.id)));
  assert.equal(line.buildAt([-17,s.level.groundAt(-17,-3),-3],'turret'),null,'房子上不能再盖');
}));

test('修好房子、背包有琥珀晶，铁匠沿西边的路走来住下；夜里打起来躲进屋，打完再出来；隔天还在',()=>{
  const poor=rich();poor.bag=poor.bag.filter(x=>x.item!=='amber');poor.bag.push({item:'amber',n:1});
  start((s,h)=>{
    stand(s,-17,-.6);run(s,.1);
    assert.equal(fTarget(s.mods).id,'homes');assert.equal(h.act(),'修房子');
    h.step(.02,{talkPressed:true});assert.match(h.choice().options[0].text,/铁匠/);h.choose(0);
    assert.equal(h.plots[0].built,true);
    run(s,8);assert.equal(h.readout().people.length,0,'一颗都不剩，他不来');
  },poor);
  const day=start((s,h,{waves})=>{
    h.mend('homestead-0');run(s,3);
    const [m]=h.readout().people;assert.ok(m.coming);assert.ok(m.at[0]<-28,'从西边来');
    run(s,14);const [n]=h.readout().people;assert.ok(!n.coming);assert.ok(Math.abs(n.at[0]+15.45)<.4 && Math.abs(n.at[2]+1.05)<.4,'在铁砧前 '+n.at);
    stand(s,-15.4,0);run(s,.1);assert.equal(h.act(),'打铁');
    h.step(.02,{talkPressed:true});assert.equal(h.visit(),'forge');assert.equal(h.visit(),null);
    stand(s,2,3);waves.step(480);run(s,3);assert.ok(h.readout().people[0].inside);
    assert.ok(!h.shapes().some(x=>x.type==='person'));
    forgeUp(h.forge,'camp-blade',1);
    return campMorning(saved(s),spec,{forts:[],lost:true});
  });
  start((s,h)=>{assert.equal(h.readout().people[0].home,'homestead-0');assert.ok(!h.readout().people[0].inside);
    assert.equal(h.forge.weapons().find(w=>w.id==='camp-blade').t,1);assert.ok(s.cb.hero.dmgMul>1.06);},day);
});

test('打铁：中够锤数升一阶，擦边不算，偏了退一锤；星纹起偏了跌一阶，铁砧能挡一次；料先付',()=>start((s,h)=>{
  h.mend('homestead-0');run(s,18);
  const f=h.forge,amber=()=>s.world.bag.count('amber'),t=()=>f.weapons()[0].t;
  const a0=amber(),g0=s.world.state.wallet.gold,base=s.cb.hero.dmgMul;
  assert.equal(f.start('camp-blade'),null);assert.equal(amber(),a0-1);assert.equal(s.world.state.wallet.gold,g0-8);
  const r=f.round;
  assert.equal(f.strike(r.at+r.zone/2+EDGE/2).hit,'edge');assert.equal(r.hits,0);
  assert.equal(f.strike(r.at).hit,'true');assert.equal(r.hits,1);
  assert.equal(f.strike(r.at>.5?0:1).hit,'off');assert.equal(r.hits,0,'退一锤');
  const off=f.strike(r.at>.5?0:1);assert.ok(off.fizzled && !f.round);assert.equal(t(),0,'头几阶不跌');
  forgeUp(f,'camp-blade',3);assert.equal(t(),3);
  assert.ok(Math.abs(s.cb.hero.dmgMul-base*1.24)<1e-6,'手上的马上变强');
  assert.match(f.next('camp-blade').why,/扩建/);assert.equal(h.grow('smith'),null);
  assert.equal(f.next('camp-blade').why,null);f.start('camp-blade');
  const fell=f.strike(f.round.at>.5?0:1);assert.ok(fell.fell);assert.equal(t(),2);
  assert.equal(h.grow('smith'),null);forgeUp(f,'camp-blade',1);f.start('camp-blade');
  assert.ok(f.strike(f.round.at>.5?0:1).saved);assert.equal(t(),3);assert.ok(f.round);
  f.leave();assert.equal(t(),3);
}));

test('词条：品质开几条就能淬几条，盖了工场才淬得出它那几种，挑中的换上，能留旧的；弓加的是弓的伤害',()=>start((s,h,{line})=>{
  h.mend('homestead-0');run(s,18);
  const f=h.forge;
  assert.match(f.start('field-bow',0),/品质/);
  forgeUp(f,'field-bow',1);
  assert.ok(!f.lore().find(x=>x.id==='rune').known);
  assert.ok(line.buildAt([4.5,s.level.groundAt(4.5,7.5),7.5],'scribe'));
  assert.ok(f.lore().find(x=>x.id==='rune').known);
  assert.equal(f.start('field-bow',0),null);f.strike(f.round.at);
  assert.equal(f.offer.words.length,3);assert.ok(f.start('field-bow'),'先挑完');
  const pick=f.offer.words[1];f.take(pick);assert.deepEqual(f.weapons().find(w=>w.id==='field-bow').w,[pick]);
  f.start('field-bow',0);f.strike(f.round.at>.5?0:1);assert.equal(f.offer.words.length,1);assert.ok(!f.offer.words.includes(pick));
  f.take(null);assert.deepEqual(f.weapons().find(w=>w.id==='field-bow').w,[pick]);
  s.world.equip.put('field-bow');assert.ok(s.cb.hero.rangedMul>=1.07);
  s.world.equip.put('camp-blade');assert.ok(Math.abs(s.cb.hero.rangedMul-1)<1e-6,'放下弓就没有了');
}));

test('指针来回走，亮区一阶比一阶窄；坏掉的存档改回能用的；同类加成合在一起',()=>{
  const {forge}=spec.homes;
  assert.ok(Math.abs(pointer(.5,1)-.5)<1e-9 && Math.abs(pointer(1.25,1)-.75)<1e-9);
  assert.deepEqual([judge(.5,.5,.1),judge(.56,.5,.1),judge(.7,.5,.1)],['true','edge','off']);
  forge.steps.reduce((a,b)=>{assert.ok(b.zone<a.zone && b.secs<a.secs && b.gold>a.gold);return b;});
  assert.ok(forge.steps.every(x=>x.zone*x.secs>.06),'最难的一阶也给人六十毫秒');
  const blade=spec.items.find(i=>i.id==='camp-blade'),bow=spec.items.find(i=>i.id==='field-bow');
  assert.deepEqual(forgedMod(forge,blade,{t:3,w:['keen','heavy']}).fight,{dmgMul:'x1.6095',staminaMax:'+-8'});
  assert.deepEqual(forgedMod(forge,bow,{t:1,w:['keen']}).fight,{rangedMul:'x1.177'});
  assert.equal(forgedMod(forge,blade,{t:0,w:[]}),null);
  const m=rich();m.world={[spec.name]:{homes:{built:{'homestead-1':true},who:{smith:'homestead-1'},forge:{'camp-blade':{t:99,w:['nope','keen',4]}}}}};
  start((s,h)=>{assert.deepEqual(h.forge.weapons()[0].w,[null,'keen',null]);assert.equal(h.forge.weapons()[0].t,6);assert.equal(h.readout().people[0].home,'homestead-1');},m);
});
