// The night raid (样板关 SP.6/SP.9, docs/22; P3 P7 P8): by day a boat takes the hero out; the page saves
// and opens the same island at night (the guards on watch, the night's chest there); out by the escape
// boat with what was taken, all of it is kept and it is the next day; still there at dawn, caught, half
// of the night's takings lost and the town's wanted level up. A refresh in the middle of the night comes
// back to the same night with the same time left. Played for real and saved the way the page saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { readSave, writeSave } from '../src/act/save.js';
import { itemTable } from '../src/act/items.js';

await R.init();
const ITEMS = [{ id: 'ledger', name: '账本', kind: 'material', stack: 5, value: 20 }];
const LEVEL = (time = 240) => ({
  name: 'isle', keep: true, spawn: [0, 0, 0], items: ITEMS, start: { gold: 10 },
  night: { spawn: [10, 0, 0], time },
  pieces: [
    { kind: 'box', at: [0, -1, 5], size: [60, 1, 60] },
    { kind: 'boat', id: 'out', name: '夜袭小船', at: [0, 0, 2], phase: 'day' },
    { kind: 'boat', id: 'away', name: '撤离小船', at: [10, 0, -2], phase: 'night' },
    { kind: 'chest', id: 'loot', at: [14, 0, 3], yaw: 180, phase: 'night', drops: [{ gold: 40 }, { item: 'ledger', n: 2 }] },
    { kind: 'foe', id: 'g', type: 'skirmisher', at: [-20, 0, 25], yaw: 0, phase: 'night' },
  ],
});
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const go = (x, z) => (t, ch) => { const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.3 ? {} : { move: [dx / d, dz / d], walk: d < 1 }; };
const walk = (sc, x, z, secs = 8) => { for (let t = 0; t < secs && Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > 0.35; t += 1 / 60) run(sc, 1 / 60, go(x, z)); };
const press = (sc) => { run(sc, 1 / 60, () => ({ talk: true })); run(sc, 1 / 60); };
const raid = (sc) => sc.mods.find((m) => m.id === 'raid');
const reopen = (store, sc, spec) => {
  writeSave(store, 'isle', sc.world.meta());
  const { meta } = readSave(store, 'isle', { items: itemTable(ITEMS), quests: [] });
  return makeScene(R, spec, { meta, combat: true });
};
// by day: out on the boat; the page opens the night
const setOut = (store, spec) => {
  const day = makeScene(R, spec, { combat: true });
  assert.equal(day.level.phase, 'day');
  walk(day, 0, 0.6); press(day);
  assert.equal(raid(day).next()?.why, 'start');
  const n = reopen(store, day, spec);
  assert.equal(n.level.phase, 'night');
  return n;
};
const loot = (sc) => { walk(sc, 14, 1.6); press(sc); walk(sc, 14, 2.3); walk(sc, 13.4, 2.3); walk(sc, 14.6, 2.3); };

test('by day the boat sets out: the same island opens at night, the hero at the night\'s way in, the guard on watch', () => {
  const sc = setOut(memory(), LEVEL());
  assert.ok(Math.hypot(sc.ch.feet[0] - 10, sc.ch.feet[2]) < 0.5, 'at the night spawn');
  assert.equal(sc.cb.foes.find((f) => f.id === 'g').watch, true);
  assert.ok(sc.level.spots.some((s) => s.id === 'loot'), 'the night\'s chest is there');
  assert.ok(!sc.level.spots.some((s) => s.id === 'out'), 'the day\'s boat is not');
});

test('out by the escape boat: the night\'s takings kept, and it is the next day', () => {
  const store = memory(); const spec = LEVEL();
  const sc = setOut(store, spec);
  loot(sc);
  assert.equal(sc.world.state.wallet.gold, 50);
  walk(sc, 10, -1.2); press(sc);
  assert.equal(raid(sc).next()?.why, 'out');
  const day = reopen(store, sc, spec);
  assert.equal(day.level.phase, 'day');
  assert.equal(day.world.state.wallet.gold, 50);
  assert.equal(day.world.bag.count('ledger'), 2);
  assert.equal(day.world.state.stats.day, 1);
  assert.equal(day.world.state.stats.night, 1);
});

test('still there at dawn: caught, half of the night\'s takings lost, the town\'s wanted level up', () => {
  const store = memory(); const spec = LEVEL(20);
  const sc = setOut(store, spec);
  loot(sc);
  run(sc, 20);
  assert.equal(raid(sc).next()?.why, 'caught');
  const day = reopen(store, sc, spec);
  assert.equal(day.level.phase, 'day');
  assert.equal(day.world.state.wallet.gold, 30, '10 + 40 - 20');
  assert.equal(day.world.bag.count('ledger'), 1);
  assert.equal(day.world.state.stats.wanted, 1);
});

test('a refresh in the middle of the night: the same night, the same time left, the chest still open', () => {
  const store = memory(); const spec = LEVEL(240);
  const sc = setOut(store, spec);
  loot(sc);
  run(sc, 10);
  const left = raid(sc).readout().left;
  const again = reopen(store, sc, spec);
  assert.equal(again.level.phase, 'night');
  assert.ok(Math.abs(raid(again).readout().left - left) < 0.1, `${raid(again).readout().left} vs ${left}`);
  assert.deepEqual(again.mods.find((m) => m.id === 'things').readout().opened, ['loot']);
  assert.equal(again.world.state.wallet.gold, 50);
});
