// The save (src/act/save.js, docs/21 3.1, plan W2.11; F8, A12): what is played on the test field
// (gold earned, pelts picked up, a blade put on, a bounty taken) is in the save and comes back in a
// new page of the same game; what belongs to the run (the hero's health, felled foes) does not; a save
// of another version, or a broken one, is not read and says so; things the game no longer has are
// left out and counted.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { itemTable } from '../src/act/items.js';
import { readSave, writeSave, createSaver, saveKey, SAVE_V } from '../src/act/save.js';

await R.init();
const ITEMS = [
  { id: 'potion', name: '回春药', kind: 'consumable', stack: 5, value: 8, use: [{ heal: 5 }] },
  { id: 'pelt', name: '狼皮', kind: 'material', stack: 10, value: 4 },
  { id: 'blade', name: '铁刃', kind: 'gear', slot: 'weapon', value: 30, fight: { dmgMul: 'x1.3' } },
];
const QUESTS = [{ id: 'q-pelts', name: '收狼皮', goal: { has: 'pelt', n: 3 }, reward: [{ earn: 20 }] }];
const floor = { kind: 'box', at: [0, -1, 5], size: [40, 1, 40] };
const SPEC = { name: 't', spawn: [0, 0, 0], spawnYaw: 0, killY: -20, items: ITEMS, quests: QUESTS, pieces: [
  floor,
  { kind: 'pickup', id: 'pelts', at: [2, 0, 0], item: 'pelt', n: 2 },
  { kind: 'pickup', id: 'gold', at: [2, 0, 2], gold: 15 },
  { kind: 'pickup', id: 'sword', at: [0, 0, 2], item: 'blade' },
  { kind: 'foe', type: 'dummy', id: 'd1', at: [-3, 0, 3] },
] };
const ctx = { items: itemTable(ITEMS), quests: QUESTS.map((q) => q.id) };
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const go = (x, z) => (t, ch) => { const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.3 ? {} : { move: [dx / d, dz / d], walk: d < 1 }; };
const walk = (sc, x, z) => { for (let t = 0; t < 6 && Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > 0.35; t += 1 / 60) run(sc, 1 / 60, go(x, z)); run(sc, 0.1); };

test('what was played comes back after a refresh; the run does not', () => {
  const store = memory();
  assert.deepEqual(readSave(store, 'gym', ctx), { meta: null, note: null }, 'no save yet: a fresh start, nothing said');
  const sc = makeScene(R, SPEC, { combat: true });
  const saver = createSaver({ store, game: 'gym', world: sc.world, every: 1 });
  sc.world.quests.take('q-pelts');
  walk(sc, 2, 0); walk(sc, 2, 2); walk(sc, 0, 2); // the pelts, the gold, the blade: picked up for real
  assert.equal(sc.world.equip.put('blade'), true);
  for (let i = 0; i < 3; i++) { run(sc, 1 / 60); saver.tick(); }
  sc.ch.hp = 3; sc.cb.foes[0].hp = 0; // the run: hurt, a foe down
  saver.now();
  const kept = JSON.parse(store.m.get(saveKey('gym')));
  assert.equal(kept.v, SAVE_V);
  assert.ok(!('counts' in kept.meta) && !('hp' in kept.meta), 'counts and health are the run, not the save');

  const { meta, note } = readSave(store, 'gym', ctx);
  assert.equal(note, '读了存档');
  const again = makeScene(R, SPEC, { combat: true, meta }); // the page loaded again
  assert.equal(again.world.state.wallet.gold, 15);
  assert.equal(again.world.bag.count('pelt'), 2);
  assert.equal(again.world.equip.slots.weapon, 'blade', 'still worn');
  assert.ok(again.world.modifiers.has('gear:weapon'), 'and it still hits harder (its modifier is on)');
  const q = again.world.quests.readout().find((x) => x.id === 'q-pelts');
  assert.deepEqual([q.state, q.progress], ['active', '2/3'], 'the bounty is still taken, two pelts of three');
  assert.ok(again.cb.foes[0].hp > 0, 'the foe is back: the run starts again');
  assert.equal(readSave(store, 'other', ctx).meta, null, 'one save per game');
});

test('another version or a broken save is not read and says so; what the game no longer has is left out', () => {
  const store = memory();
  store.setItem(saveKey('gym'), JSON.stringify({ v: 0, meta: { wallet: { gold: 99 } } }));
  assert.deepEqual(readSave(store, 'gym', ctx), { meta: null, note: '存档是别的版本的，读不进来，从头开始' });
  store.setItem(saveKey('gym'), '{not json');
  assert.deepEqual(readSave(store, 'gym', ctx), { meta: null, note: '存档坏了，读不出来，从头开始' });
  writeSave(store, 'gym', {
    wallet: { gold: 40 },
    bag: [{ item: 'pelt', n: 2 }, { item: 'ghost-gem', n: 1 }, { item: 'potion', n: 99 }],
    equip: { weapon: 'pelt', body: null, charm: null },
    flags: { met: true },
    quests: { 'q-pelts': { state: 'active', counts: {} }, 'q-gone': { state: 'active', counts: {} } },
  });
  const { meta, note } = readSave(store, 'gym', ctx);
  assert.equal(note, '读了存档；有 3 样东西这个版本已经没有了，去掉了');
  assert.deepEqual(meta.bag, [{ item: 'pelt', n: 2 }, { item: 'potion', n: 5 }], 'a stack no bigger than the item allows');
  assert.equal(meta.equip.weapon, null, 'not gear: not worn');
  assert.deepEqual(Object.keys(meta.quests), ['q-pelts']);
  const sc = makeScene(R, SPEC, { meta }); // and the game starts with it
  assert.equal(sc.world.state.wallet.gold, 40);
  assert.equal(sc.world.state.flags.met, true);
});

test('a device that will not keep a save: the game still starts, and says so', () => {
  const store = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() {} };
  assert.equal(readSave(store, 'gym', ctx).meta, null);
  assert.match(readSave(store, 'gym', ctx).note, /不让存档/);
  const sc = makeScene(R, SPEC);
  const saver = createSaver({ store, game: 'gym', world: sc.world });
  sc.world.state.wallet.gold = 5;
  assert.equal(saver.now(), false);
});

test('a failed checkpoint stays on the old night, retries, then ignores late saves from that page', () => {
  const store = memory();
  const { world } = makeScene(R, SPEC);
  let maySave = false;
  const saver = createSaver({ store, game: 'gym', world, canSave: () => maySave });
  world.state.wallet.gold = 88;
  const next = structuredClone(world.meta());
  next.wallet.gold = 144; next.stats.cycle = 3;
  assert.equal(saver.advance(next), false);
  maySave = true;
  const setItem = store.setItem;
  store.setItem = () => { throw new Error('quota'); };
  assert.equal(saver.now(), false);
  store.setItem = setItem;
  assert.ok(saver.now(), 'a failed save did not mark the snapshot as saved');
  store.setItem = () => { throw new Error('quota'); };
  assert.equal(saver.advance(next), false);
  assert.equal(readSave(store, 'gym', ctx).meta.wallet.gold, 88);
  store.setItem = setItem;
  assert.ok(saver.advance(next));
  world.state.wallet.gold = 0;
  assert.equal(saver.now(), false);
  assert.equal(saver.advance(world.meta()), false);
  assert.equal(readSave(store, 'gym', ctx).meta.wallet.gold, 144);
  assert.equal(readSave(store, 'gym', ctx).meta.stats.cycle, 3);
});

test('wiping the save: the next page starts fresh', () => {
  const store = memory();
  const sc = makeScene(R, SPEC);
  const saver = createSaver({ store, game: 'gym', world: sc.world });
  sc.world.state.wallet.gold = 7; saver.now();
  assert.equal(readSave(store, 'gym', ctx).meta.wallet.gold, 7);
  saver.wipe();
  assert.equal(readSave(store, 'gym', ctx).meta, null);
});
