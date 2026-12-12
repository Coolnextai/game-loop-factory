// The world keeps itself (样板关 SP.4, docs/22; P2 P9 P10, F1 F8): a level with keep, played, saved and
// opened again the way the page does it after a refresh (the meta written and read back through the save).
// The hero starts with its cutlass worn; a chest opened stays open (and its drops lie where they fell)
// until the next night, a secret chest never refills; what was thrown out lies there; what was bought is
// gone from the shop until the next morning; a smithy paid for stands in the level from then on.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { readSave, writeSave } from '../src/act/save.js';
import { itemTable } from '../src/act/items.js';

await R.init();
const ITEMS = [
  { id: 'cutlass', name: '弯刀', kind: 'gear', slot: 'weapon', value: 20 },
  { id: 'rum', name: '朗姆酒', kind: 'material', stack: 10, value: 6 },
  { id: 'potion', name: '回春药', kind: 'consumable', stack: 5, value: 8, use: [{ heal: 5 }] },
];
const LEVEL = {
  name: 'harbour', keep: true, spawn: [0, 0, 0], items: ITEMS,
  start: { gold: 30, equip: { weapon: 'cutlass' }, bag: [{ item: 'potion', n: 1 }] },
  pieces: [
    { kind: 'box', at: [0, -1, 5], size: [40, 1, 40] },
    { kind: 'chest', id: 'crate', at: [0, 0, 3], yaw: 180, drops: [{ item: 'rum', n: 2 }, { gold: 5 }] },
    { kind: 'chest', id: 'secret', at: [6, 0, 3], yaw: 180, restock: 'never', drops: [{ gold: 50 }] },
    { kind: 'person', id: 'trader', name: '商人', at: [-6, 0, 3], yaw: 180, say: ['看看？'], shop: { stock: [{ item: 'potion', n: 2 }] } },
    { kind: 'house', id: 'smithy', at: [0, 0, 18], show: { flag: 'smithy' } },
  ],
};
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const go = (x, z) => (t, ch) => { const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.3 ? {} : { move: [dx / d, dz / d], walk: d < 1 }; };
const walk = (sc, x, z, secs = 6) => { for (let t = 0; t < secs && Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > 0.35; t += 1 / 60) run(sc, 1 / 60, go(x, z)); };
const press = (sc) => { run(sc, 1 / 60, () => ({ talk: true })); run(sc, 1 / 60); };
const things = (sc) => sc.mods.find((m) => m.id === 'things');
// a refresh: the meta saved, read back as the page reads it, and the level opened again
const refresh = (store, sc) => {
  writeSave(store, 'harbour', sc.world.meta());
  const { meta } = readSave(store, 'harbour', { items: itemTable(ITEMS), quests: [] });
  return makeScene(R, LEVEL, { meta });
};

test('a fresh game: the cutlass worn, a potion in the bag, 30 gold', () => {
  const sc = makeScene(R, LEVEL);
  assert.equal(sc.world.equip.slots.weapon, 'cutlass');
  assert.equal(sc.world.bag.count('potion'), 1);
  assert.equal(sc.world.state.wallet.gold, 30);
});

test('opened, taken, thrown, bought: all still so after a refresh; the next day the shop is full again and the next night the chest', () => {
  const store = memory();
  let sc = makeScene(R, LEVEL);
  walk(sc, 0, 1.6); press(sc); // the crate
  walk(sc, 6, 1.6); press(sc); // the secret chest
  walk(sc, 6, 2.3); // its gold
  assert.ok(sc.world.state.wallet.gold >= 80, 'the secret gold taken');
  sc.world.bag.drop('potion'); run(sc, 0.1);
  const shop = sc.mods.find((m) => m.id === 'people').shop('trader');
  assert.equal(shop.buy('potion'), '');
  assert.deepEqual(things(sc).readout().opened.sort(), ['crate', 'secret']);
  const lying = things(sc).readout().pickups.length;
  assert.ok(lying >= 1, 'the thrown potion lies there');
  assert.equal(sc.world.bag.count('rum'), 2, 'the crate\'s rum picked up');

  sc = refresh(store, sc);
  assert.deepEqual(things(sc).readout().opened.sort(), ['crate', 'secret'], 'both still open');
  assert.equal(things(sc).readout().pickups.length, lying, 'what lay there still does');
  const shop2 = sc.mods.find((m) => m.id === 'people').shop('trader');
  assert.equal(shop2.stock().find((x) => x.item === 'potion').n, 1, 'one potion left in the shop');
  assert.equal(sc.world.bag.count('rum'), 2, 'the rum still in the bag');
  walk(sc, 3, 0); walk(sc, 6, 1.6); walk(sc, 6, 1.6);
  assert.equal(sc.world.bag.count('potion'), 2, 'the bought potion plus the thrown one picked up again after the refresh');

  // the next day and night: the shop and the crate refill, the secret chest does not
  sc.world.state.stats.day = 1; sc.world.state.stats.night = 1;
  sc = refresh(store, sc);
  assert.equal(sc.mods.find((m) => m.id === 'people').shop('trader').stock()[0].n, 2, 'the shop is full again in the morning');
  // the crate is a night thing: opened in day 0's light (the scene's phase is day), it refills with the next day
  assert.deepEqual(things(sc).readout().opened, ['secret'], 'the crate refilled; the secret chest never does');
});

test('a smithy paid for stands in the level from then on', () => {
  const store = memory();
  let sc = makeScene(R, LEVEL);
  assert.ok(!sc.level.solids.some((s) => s.id.startsWith('smithy')));
  sc.world.state.flags.smithy = true;
  sc = refresh(store, sc);
  assert.ok(sc.level.solids.some((s) => s.id.startsWith('smithy')));
});
