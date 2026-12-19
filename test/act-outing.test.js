// SU.33. Optional foundation checks, independent of the example's story and item ids.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { reviewWalks } from '../scripts/waypost-review.mjs';
import { inspectReceipt } from '../scripts/review-receipt.mjs';
import { reviewExperience } from '../src/act/experience.js';
import { actionFor, createPress, management } from '../src/act/actions.js';
import { bagPanel } from '../src/act/panel.js';
import { makeScene, run } from '../src/act/sim.js';
import { createPeople } from '../src/act/mods/people.js';
await R.init();

test('closing a panel consumes the held key, never the following tap even at low FPS', () => {
  const press = createPress();
  const tick = (down, fresh = false) => press.step(down, .1, false, fresh);
  press.cancel(false); // closed with Escape
  assert.equal(tick(false, true), 'tap');
  press.cancel(true); // closed with B, still down
  for (let i = 0; i < 8; i++) assert.equal(tick(true), null);
  assert.equal(tick(false), null);
  assert.equal(tick(true, true), 'tap');
  press.cancel(true);
  assert.equal(tick(true, true), 'tap', 'released and pressed again between frames');
});

test('switch between two people, leave unfinished, come back and address only the one selected', () => {
  const npc = (id, x) => ({kind:'person', id, name:id, at:[x,0,1.4], yaw:0, say:['你好']});
  const people = createPeople({hero:{feet:[0,0,0],yaw:0,T:{height:1.8}}, phys:{addBox(){}},
    level:{spots:[npc('甲',0),npc('乙',1.2)]}});
  const hold = (optPick) => people.step(1/60, {lock:true,camYaw:0,optPick});
  const choose = (id) => {
    const i = people.readout().focus.options.findIndex(o=>o.id===id);
    assert.notEqual(i,-1);
    hold(i);
  };
  hold();
  assert.equal(people.readout().focus.id,'甲');
  choose('next');
  assert.equal(people.readout().focus.id,'乙');
  assert.equal(people.spot().name,'乙');
  choose('talk');
  assert.equal(people.readout().open.id,'乙');
  assert.equal(people.dismiss(),true);
  assert.equal(people.dismiss(),false);
  assert.deepEqual(people.readout().talked,[]);
  hold();choose('next');choose('talk');
  people.step(1/60,{talkPressed:true});
  assert.deepEqual(people.readout().talked,['乙']);
});

test('a visible option stays bound to the same action, person and neighbour while people move', () => {
  const hero = {feet:[0,0,0], yaw:0, T:{height:1.8}};
  const npc = (id,x,z) => ({kind:'person',id,name:id,at:[x,0,z],yaw:0,say:['你好']});
  const people = createPeople({hero,phys:{addBox(){},placeBox(){}},level:{spots:[
    {...npc('甲',0,3.41),routine:[{at:[0,1.5]}]},npc('乙',2.9,2),npc('丙',-1,2)
  ]}});
  const hold = (optPick, talkPressed = false) => people.step(1/60,{lock:true,camYaw:0,optPick,talkPressed});
  const offered = id => people.readout().focus.options.find(o => o.id === id);
  hero.feet[2] = -.15; hold();
  const call = offered('call');
  assert.equal(call.person,'甲');
  hero.feet[2] = .4;
  hold(call);
  assert.equal(people.readout().open,null, 'calling a passing person never starts a conversation');
  const next = offered('next');
  assert.equal(next.to,'乙');
  hero.feet[2] = .1; hold(next);
  assert.equal(people.readout().focus.id,'甲', 'the same row now targets a different person');
  const talk = offered('talk');
  hold(offered('next'));
  assert.equal(people.readout().focus.id,'丙');
  hold(talk);
  assert.equal(people.readout().open,null, 'a tap addressed to 甲 cannot talk to 丙');
  hold(offered('greet'));
  assert.ok(people.readout().open);
  hold(null,true);
  assert.equal(people.readout().open,null, 'finish a greeting without selecting the first row');
  hold(offered('talk'));
  assert.equal(people.readout().open.id,'丙');
});

const scene = (items) => makeScene(R, { name:'小路', spawn:[0,0,0], items,
  pieces:[{kind:'box',at:[0,-1,0],size:[12,1,12]}] }, {combat:true});

test('stacked gear can close the run to sprint gap without breaking a second trip or a turn', () => {
  const walk = sc => {
    run(sc,.2);
    const trace = run(sc,1.3,t => ({move:t < .8 ? [0,1] : [1,0],sprint:t > 1}));
    assert.ok(trace.every(s => [...s.feet,...s.vel].every(Number.isFinite)), 'finite movement at top speed');
    assert.ok([sc.ch.yaw,sc.ch.anim.turn,sc.ch.anim.speed].every(Number.isFinite));
    assert.ok(sc.ch.feet[2] > 4 && sc.ch.feet[0] > 1, 'travel forward, then turn right');
  };
  for (const extra of [.9,1,1.1]) {
    const spec = {name:'回程',spawn:[0,0,0],pieces:[{kind:'box',at:[0,-1,0],size:[50,1,50]}],
      items:[{id:'coat',name:'短衣',kind:'gear',slot:'body',move:{run:'+1.5'}},
        {id:'boots',name:'鞋',kind:'gear',slot:'charm',move:{run:'+'+extra}}]};
    const sc = makeScene(R,spec,{combat:true});
    for (const id of ['coat','boots']) { sc.world.bag.give(id); sc.world.equip.put(id); }
    assert.equal(sc.ch.T.run,7+extra);
    assert.equal(sc.ch.T.sprint,8);
    walk(sc);
    const loaded = makeScene(R,spec,{combat:true,meta:sc.world.meta()});
    assert.equal(loaded.ch.T.run,sc.ch.T.run);
    walk(loaded);
  }
});

test('a no-inventory walk has no empty shortcut and no demand for an inventory', () => {
  const sc = scene([]);
  const state = management(sc.world,sc.mods);
  assert.equal(state.hasBag,false);
  assert.equal(actionFor('bag','tap',state),null);
  assert.equal(actionFor('bag','hold',state),null);
  const game = {plays:[],pieces:[],items:[]};
  assert.deepEqual(reviewExperience(game).items,[]);
  const asked = reviewExperience(game, {}, { expected:['inventory'] });
  assert.equal(asked.items[0].status,'gap', 'omitting a requested inventory is a different case');
});

const acceptance = new URL('../docs/data/acceptance/',import.meta.url);
const outings = fs.readdirSync(acceptance).filter(f => /^waypost(?:-[0-9a-f]{7})?\.json$/.test(f));
assert.ok(outings.includes('waypost.json'), 'keep the first observed walk');
for (const file of outings) test(file + ': dropping any link from the observed outing or mixing two builds invalidates the evidence', () => {
  const {results} = JSON.parse(fs.readFileSync(new URL(file,acceptance)));
  const [row] = results;
  const {evidence, build, title:work, revision:version, expected:checks} = row;
  const record = { work, version, checks };
  assert.deepEqual(inspectReceipt(results, record),[]);
  const measured = reviewWalks(evidence,build);
  const archived = ['4132cc7','402a94c','8febe44'].includes(build);
  if (archived) {
    // These receipts are authentic, but none observed movement at the
    // rewarded speed. They must not qualify for the revised outing.
    assert.equal(measured.status,'gap');
    assert.equal(measured.fact,'读档后再次出门，人物可见且实速与穿戴一致');
  } else {
    assert.equal(measured.status,'observed');
    assert.deepEqual(measured,row.review.items[0]);
  }
  for (const [damage, reason] of [
    [x=>{delete x.touch.near;},/交谈对象/],
    [x=>{x.desk.accepted.xz=x.desk.first.xz;},/驿长身边接单/],
    [x=>{x.touch.brought.xz=x.touch.accepted.xz;},/出门到取件点/],
    [x=>{x.desk.paid.xz=x.desk.brought.xz;},/返回驿长/],
    [x=>{delete x.touch.paid.xz;},/返回驿长/],
    [x=>{delete x.desk.first.gear;},/换装/],
    [x=>{x.desk.outfitChanged=false;},/换装/],
    [x=>{delete x.touch.brought;},/邮袋/],
    [x=>{x.desk.accepted.opened=x.desk.brought.opened;},/开箱后实际带上/],
    [x=>{for (const s of [x.touch.paid,x.touch.reopened]) s.bag=s.bag.filter(b=>b.item!=='pendant');},/交付保留挂坠/],
    [x=>{x.desk.packOpens.pop();},/独立打开/],
    [x=>{x.touch.used.bag=x.touch.changed.bag;},/确认使用/],
    [x=>{x.desk.paid.gold++;},/交付/],
    [x=>{delete x.touch.reopened.gear.charm;},/重开/],
    [x=>{x.touch.version='0000000';},/版本不符/],
    ...archived ? [] : [
      [x=>{delete x.desk.departed;},/再次出门/],
      [x=>{x.touch.departed.xz=x.touch.reopened.xz;},/再次出门/],
      [x=>{x.desk.departed.yaw=null;},/再次出门/],
      [x=>{x.touch.departed.visible=false;},/再次出门/],
      [x=>{x.desk.departed.speed=x.desk.changed.run;},/再次出门/],
    ],
    ...evidence.desk.framing && evidence.touch.framing ? [
      [x=>{x.desk.framing.id='seller';},/对准后/],
      [x=>{x.touch.framing.speaker=x.touch.framing.hero;},/对准后/],
      [x=>{x.touch.framing.speaker[1]=x.touch.viewport.width+1;},/对准后/],
    ] : [],
  ]) {
    const changed = structuredClone(evidence);
    damage(changed);
    const broken = reviewWalks(changed,build);
    assert.equal(broken.status,'gap');
    assert.match(broken.fact,reason);
    assert.match(inspectReceipt([{...row,evidence:changed}], record).join(),/实测内容与版本不符/);
  }
  const otherApproach = structuredClone(evidence);
  otherApproach.desk.brought.xz[0] += 1;
  otherApproach.touch.paid.xz[0] += 1;
  assert.deepEqual(reviewWalks(otherApproach,build),measured, 'another position in reach is valid');
});

test('comparison includes the other slot, cards and sets, leaves no side effects and matches a real swap', () => {
  const set = {id:'trail', name:'登山', n:2, move:{run:'x1.2'}, fight:{hpMax:'+3'}};
  const sc = scene([
    {id:'boots',name:'登山鞋',kind:'gear',slot:'charm',move:{run:'+1'},set},
    {id:'coat',name:'外套',kind:'gear',slot:'body',fight:{hpMax:'+2'}},
    {id:'pack',name:'登山服',kind:'gear',slot:'body',move:{run:'+1.5'},set},
  ]);
  const {world:w,cb,ch} = sc;
  for (const id of ['boots','coat','pack']) w.bag.give(id);
  w.equip.put('boots'); w.equip.put('coat');
  w.modifiers.add({id:'breeze',name:'顺风',from:'card',move:{run:'x1.1'}});
  const panel = bagPanel(w,{hero:cb.hero});
  const before = () => structuredClone({events:w.events, state:w.state, mods:w.modifiers.list,
    hp:cb.hero.hp,run:ch.T.run,sets:w.equip.sets()});
  for (const id of ['pack','coat']) {
    const cell = panel.sections('all')[0].cells.find(c=>c.item===id);
    const untouched = before();
    const stats = panel.detail(cell).bars;
    const expected = w.equip.preview(w.items.get(id));
    assert.deepEqual(before(),untouched);
    assert.equal(stats.find(x=>x.name==='跑速').text.split('（')[0],String(+expected.move.run.toFixed(1)));
    assert.equal(stats.find(x=>x.name==='生命').text.split('（')[0],String(expected.fight.hpMax));
    assert.match(panel.act(cell,'wear'),/已穿上/);
    assert.equal(cb.hero.hpMax,expected.fight.hpMax);
    assert.equal(ch.T.run,expected.move.run);
    assert.deepEqual(w.equip.sets(), id === 'pack' ? ['trail'] : []);
  }
});
