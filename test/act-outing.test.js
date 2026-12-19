// SU.33. Optional foundation checks, independent of the example's story and item ids.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { actionFor, createPress, management } from '../src/act/actions.js';
import { bagPanel } from '../src/act/panel.js';
import { makeScene } from '../src/act/sim.js';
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

const scene = (items) => makeScene(R, { name:'小路', spawn:[0,0,0], items,
  pieces:[{kind:'box',at:[0,-1,0],size:[12,1,12]}] }, {combat:true});

test('a no-inventory walk has no empty shortcut and no demand for an inventory', () => {
  const sc = scene([]);
  const state = management(sc.world,sc.mods);
  assert.equal(state.hasBag,false);
  assert.equal(actionFor('bag','tap',state),null);
  assert.equal(actionFor('bag','hold',state),null);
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
