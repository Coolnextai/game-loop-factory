// What the hero wears (src/act/items.js createEquip, docs/21 3.4, plan W2.5): a blade put on makes the
// same blow take more off a dummy and taking it off gives the base back; armour put on lets the hero
// take more of a brute's real blows before falling; gear swaps through the bag; cards and gear share
// the hero's one modifier list and starting the level again (R) takes the cards off, not the gear.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { createWorld } from '../src/act/world.js';
import { WEAPONS } from '../src/act/combat.js';

await R.init();
const ITEMS = [
  { id: 'blade', name: '铁刃', kind: 'gear', slot: 'weapon', value: 30, fight: { dmgMul: 'x1.3' } },
  { id: 'axe', name: '重斧', kind: 'gear', slot: 'weapon', value: 50, fight: { dmgMul: 'x1.6' } },
  { id: 'mail', name: '锁子甲', kind: 'gear', slot: 'body', value: 40, fight: { hpMax: '+5' } },
  { id: 'boots', name: '风靴', kind: 'gear', slot: 'charm', value: 20, move: { run: 'x1.2' } },
  { id: 'pelt', name: '狼皮', kind: 'material', stack: 10 },
];
const lvl = (pieces = []) => ({ name: 'eq', spawn: [0, 0, 0], spawnYaw: 0, killY: -20, items: ITEMS, pieces: [{ kind: 'box', at: [0, -1, 5], size: [30, 1, 30] }, ...pieces] });

const blowOn = (wear) => {
  const sc = makeScene(R, lvl([{ kind: 'foe', type: 'dummy', at: [0, 0, 1.8] }]), { combat: true });
  wear(sc.world);
  const d = sc.cb.fighters.find((x) => x.type === 'dummy');
  const hp0 = d.hp;
  run(sc, 1.2, (t) => ({ attack: t < 0.05 }));
  return hp0 - d.hp;
};

test('a blade put on: the same real blow takes more off; taken off, the base again', () => {
  const bare = blowOn(() => {});
  const armed = blowOn((w) => { w.bag.give('blade'); assert.ok(w.equip.put('blade')); });
  const axe = blowOn((w) => { w.bag.give('blade'); w.bag.give('axe'); w.equip.put('blade'); assert.ok(w.equip.put('axe'), 'the axe swaps the blade out'); });
  const off = blowOn((w) => { w.bag.give('blade'); w.equip.put('blade'); assert.ok(w.equip.off('weapon')); });
  // nothing worn is bare fists (combat.js WEAPONS.fists), not a blade; a weapon worn that names none is a blade
  const fist = WEAPONS.fists.combo[0].dmg; const cut = WEAPONS.blade.combo[0].dmg;
  assert.equal(bare, fist, 'bare-handed: a punch');
  assert.ok(Math.abs(armed - cut * 1.3) < 1e-6, `blade ${armed} against ${cut}`);
  assert.ok(Math.abs(axe - cut * 1.6) < 1e-6, `axe ${axe}: one weapon at a time, not both`);
  assert.equal(off, bare, 'taken off: bare fists again');
});

test('armour put on: the hero takes more of a brute\'s real blows before falling', () => {
  const blowsTaken = (wear) => {
    const sc = makeScene(R, lvl([{ kind: 'foe', type: 'brute', id: 'b', at: [0, 0, 2.5] }]), { combat: true });
    if (wear) { sc.world.bag.give('mail'); assert.ok(sc.world.equip.put('mail')); }
    const H = sc.cb.hero;
    let hits = 0;
    for (let t = 0; t < 40 && !sc.world.state.counts['hero-down']; t += 0.25) {
      for (const s of run(sc, 0.25)) hits += (s.events || []).filter((e) => e.type === 'hit' && e.to === 'hero').length;
    }
    assert.ok(sc.world.state.counts['hero-down'], 'the brute did fell the hero');
    return { hits, most: H.hpMax };
  };
  const bare = blowsTaken(false); const mail = blowsTaken(true);
  assert.equal(bare.most, 10); assert.equal(mail.most, 15);
  assert.ok(mail.hits > bare.hits, `with mail ${mail.hits} blows, without ${bare.hits}`);
});

test('gear goes through the bag: swaps, a full bag keeps it on, a pelt is not worn, events, no bounty counts', () => {
  const sc = makeScene(R, lvl(), { combat: true });
  const { bag, equip, state } = sc.world;
  const H = sc.cb.hero;
  assert.equal(equip.put('blade'), false, 'not in the bag');
  bag.give('pelt'); assert.equal(equip.put('pelt'), false, 'a pelt is no gear');
  bag.give('blade'); bag.give('axe'); bag.give('mail');
  assert.ok(equip.put('blade'));
  assert.deepEqual(state.equip, { weapon: 'blade', off: null, body: null, charm: null });
  assert.equal(bag.count('blade'), 0);
  assert.ok(equip.put('axe'));
  assert.equal(state.equip.weapon, 'axe'); assert.equal(bag.count('blade'), 1, 'the blade is back in the bag');
  // armour in the middle of a fight: blood keeps its share; off and on again gives none back
  H.hp = 5;
  assert.ok(equip.put('mail'));
  assert.equal(H.hp, 7.5);
  assert.ok(equip.off('body')); assert.equal(H.hp, 5);
  assert.ok(equip.put('mail')); assert.equal(H.hp, 7.5);
  // a full bag: nothing comes off
  while (bag.free() > 0) bag.give('pelt', 10);
  assert.equal(equip.off('weapon'), false);
  assert.equal(state.equip.weapon, 'axe');
  const tr = run(sc, 1 / 60).flatMap((s) => s.world || []);
  assert.ok(tr.some((e) => e.type === 'equipped' && e.item === 'axe' && e.slot === 'weapon'));
  assert.ok(tr.some((e) => e.type === 'unequipped' && e.item === 'blade'));
  assert.equal(state.counts['got:blade'], 1, 'the blade back from the hand is no new find');
});

test('cards and gear share the hero\'s list; R takes the cards off, not the gear; a save\'s gear is on at once', () => {
  const sc = makeScene(R, lvl([{ kind: 'altar', id: 'al', at: [0, 0, 2] }]), { combat: true });
  const cards = sc.mods.find((m) => m.id === 'cards');
  sc.world.bag.give('boots'); sc.world.equip.put('boots');
  const run0 = sc.ch.T.run;
  run(sc, 0.3); run(sc, 1 / 60, () => ({ talk: true })); run(sc, 1 / 60);
  const fast = cards.readout().choice.options.findIndex((o) => o.id === 'wind');
  assert.ok(fast >= 0 ? cards.choose(fast) : cards.choose(0));
  assert.deepEqual(sc.world.modifiers.list.map((m) => m.from).sort(), ['card', 'gear']);
  assert.deepEqual(cards.readout().cards.length, 1, 'the card list shows cards only');
  cards.reset(); sc.world.reset();
  assert.deepEqual(sc.world.modifiers.list.map((m) => m.id), ['gear:charm']);
  assert.equal(sc.ch.T.run, run0, 'the boots still on');
  // a world made from a save with gear worn: on at once
  const sc2 = makeScene(R, lvl(), { combat: true });
  const w = createWorld({ items: ITEMS, hero: sc2.ch, combat: sc2.cb, meta: { wallet: { gold: 0 }, bag: [], equip: { weapon: null, body: 'mail', charm: null }, flags: {}, quests: {} } });
  assert.equal(sc2.cb.hero.hpMax, 15);
  assert.equal(sc2.cb.hero.hp, 15, 'a fresh hero starts full');
  assert.ok(w.equip.off('body'));
  assert.throws(() => createWorld({ items: ITEMS, meta: { wallet: { gold: 0 }, bag: [], equip: { weapon: 'mail', body: null, charm: null }, flags: {}, quests: {} } }), /mail goes in body/);
});
