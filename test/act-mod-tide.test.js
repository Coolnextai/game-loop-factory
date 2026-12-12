// Gameplay module: tides (src/act/mods/tide.js). The clock's round, a sluice
// that follows its switch or plate, the base's answer to moving water (lifted
// into swimming, set down again), drowning under a way the water has closed,
// and the module's own level (levels/mod-tide.json) played through: the key on
// the island only high water reaches, the goal through the tunnel only low
// water leaves open.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { tidePhase, TIDE } from '../src/act/mods/tide.js';
import { MODS } from '../src/act/mods/index.js';

await R.init();
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const lvl = read('../src/act/levels/mod-tide.json');
const abilities = read('../src/act/abilities.json');
const tideOf = (sc) => sc.mods.find((m) => m.id === 'tide');
const surface = (sc) => tideOf(sc).readout().tides[0].surface;
const state = (sc) => tideOf(sc).readout().tides[0].state;
/** Heads straight for (x, z), then stands. */
const go = (x, z, extra = {}) => (t, ch) => {
  const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz);
  return d < 0.3 ? { ...extra } : { move: [dx / d, dz / d], ...extra };
};
const until = (sc, fn, max = 60) => { for (let t = 0; t < max && !fn(); t += 0.25) run(sc, 0.25); assert.ok(fn(), 'waited too long'); };

/** A floor at 0, a pit 10 x 10 m with its floor at -3, its water the tide given; a switch and a plate by the pit. */
const pit = (tide) => ({
  name: 'pit', spawn: [0, 0, -8], spawnYaw: 0, killY: -20,
  pieces: [
    { kind: 'box', at: [0, -4, -10], size: [30, 4, 10] },
    { kind: 'box', at: [0, -4, 10], size: [10, 1, 10] },
    { kind: 'box', at: [-10, -4, 10], size: [10, 4, 10] },
    { kind: 'box', at: [10, -4, 10], size: [10, 4, 10] },
    { kind: 'box', at: [0, -4, 20], size: [30, 4, 10] },
    { kind: 'water', id: 'pool', at: [0, -3, 10], size: [10, 0.2, 10], tide },
    { kind: 'switch', id: 's1', at: [-3, 0, -7] },
    { kind: 'plate', id: 'p1', at: [3, 0, -7] },
  ],
});

test('tide module: listed with its own level, used by a level with a tide only', () => {
  const m = MODS.find((x) => x.id === 'tide');
  assert.ok(m && fs.existsSync(new URL(`../src/act/levels/${m.level}.json`, import.meta.url)));
  assert.equal(makeScene(R, lvl).mods.length, 1);
  assert.equal(makeScene(R, read('../src/act/levels/gym.json')).mods.length, 0, 'the test field has no module in it');
});

test('tide: the clock goes low, rising, high, falling, and round again; the surface follows', () => {
  const t = { low: -2, high: 1, period: 40, hold: 0.2 };
  assert.deepEqual([0, 7.9, 8.1, 19.9, 20.1, 27.9, 28.1, 39.9, 40.1].map((s) => tidePhase(t, s).state),
    ['low', 'low', 'rise', 'rise', 'high', 'high', 'fall', 'fall', 'low']);
  assert.ok(Math.abs(tidePhase(t, 14).k - 0.5) < 1e-9, 'half way up half way through the rise');
  const sc = makeScene(R, pit({ low: -2.8, high: -0.5, period: 8, hold: 0.25 }));
  assert.equal(surface(sc), -2.8);
  const tr = run(sc, 8.2);
  assert.ok(Math.abs(surface(sc) + 2.8) < 0.01, 'low again after a whole round');
  const seen = tr.flatMap((s) => s.mods || []).filter((e) => e.type === 'tide').map((e) => e.state);
  assert.deepEqual(seen, ['rise', 'high', 'fall', 'low']);
});

test('tide: a sluice rises while its switch is on and its plate is down, and falls again when the plate is let go', () => {
  const sc = makeScene(R, pit({ low: -2.8, high: -0.8, by: ['s1', 'p1'], speed: 1 }));
  run(sc, 1); assert.equal(surface(sc), -2.8, 'nothing on: low');
  sc.mx.strikables().find((s) => s.id === 's1').hit();
  run(sc, 1); assert.equal(surface(sc), -2.8, 'the switch on but the plate up: still low');
  sc.ch.teleport([3, 0, -7], 0);
  run(sc, 1); const mid = surface(sc);
  assert.ok(mid > -2.6 && mid < -1.6, `rising at 1 m/s: ${mid}`);
  run(sc, 2); assert.equal(surface(sc), -0.8); assert.equal(state(sc), 'high');
  sc.ch.teleport([-6, 0, -9], 0);
  run(sc, 3); assert.equal(surface(sc), -2.8, 'the plate let go: back down');
});

test('tide: rising water lifts a hero standing in it into swimming, and falling water sets it down walking', () => {
  const sc = makeScene(R, pit({ low: -2.8, high: -0.4, period: 12, hold: 0.25 }), { at: [0, -3, 10] });
  run(sc, 1); assert.equal(sc.ch.mode, 'ground'); assert.ok(sc.ch.depth < 0.5, 'wading at low water');
  until(sc, () => state(sc) === 'high');
  run(sc, 1);
  assert.equal(sc.ch.mode, 'swim');
  assert.ok(Math.abs(sc.ch.feet[1] - (-0.4 - sc.ch.T.floatDepth)) < 0.15, `floating at the surface: ${sc.ch.feet[1]}`);
  until(sc, () => state(sc) === 'low');
  run(sc, 1);
  assert.equal(sc.ch.mode, 'ground'); assert.ok(Math.abs(sc.ch.feet[1] + 3) < 0.05, 'back on the pit floor');
});

test('tide level: the heights keep the ability table: the island and the shore only from high water, the tunnel only at low water', () => {
  const t = lvl.pieces.find((p) => p.kind === 'water').tide;
  const floor = -4.5; const island = 0; const shore = 0; const ceiling = -2.3;
  assert.ok(island - floor > abilities.climbOnto + 0.5, 'the island is out of reach from the floor');
  assert.ok(island - t.high <= abilities.swimOut - 0.3 && island - t.high >= 0.3, 'the island is climbed onto from high water');
  assert.ok(shore - t.high <= abilities.swimOut - 0.3, 'the shore is climbed onto from high water');
  assert.ok(island - t.low > abilities.swimOut + 0.5 && t.low - floor < abilities.swimDepth, 'low water is shallow and far below the island');
  assert.ok(ceiling - floor >= abilities.height + 0.3 && t.low < floor + abilities.height - 0.6, 'the tunnel is walked at low water, the head well out');
  assert.ok(t.high > ceiling + 1, 'high water closes the tunnel');
});

test('tide level: at low water the island cannot be climbed from the bay floor', () => {
  const sc = makeScene(R, lvl, { at: [0, -4.5, 8.5], combat: true });
  run(sc, 4, (t) => ({ move: [0, 1], jump: Math.floor(t * 2) % 2 === 0 }));
  assert.equal(state(sc), 'low');
  assert.ok(sc.ch.feet[1] < -4, `still on the floor: ${sc.ch.feet[1]}`);
});

test('tide level: at high water the tunnel is under the surface and cannot be swum into', () => {
  const sc = makeScene(R, lvl, { combat: true });
  until(sc, () => state(sc) === 'high');
  sc.ch.teleport([0, -1.8, 20], 0);
  run(sc, 6, () => ({ move: [0, 1] }));
  assert.equal(sc.ch.mode, 'swim');
  assert.ok(sc.ch.feet[2] < 24, `kept out of the tunnel: z ${sc.ch.feet[2]}`);
});

test('tide level: caught in the tunnel as the water comes in, the hero drowns and is back on the shore', () => {
  const sc = makeScene(R, lvl, { at: [0, -4.5, 29], combat: true });
  let drownedAt = null; let deepest = 0;
  for (let t = 0; t < 30 && drownedAt == null; t += 0.25) {
    const tr = run(sc, 0.25);
    deepest = Math.max(deepest, tideOf(sc).readout().under);
    if (tr.some((s) => (s.mods || []).some((e) => e.type === 'drown'))) drownedAt = t;
  }
  assert.ok(drownedAt != null, 'drowned');
  assert.ok(deepest >= TIDE.breath - 0.3, `held its breath first (${deepest.toFixed(1)} s)`);
  run(sc, 0.5);
  assert.ok(Math.hypot(sc.ch.feet[0] - lvl.spawn[0], sc.ch.feet[2] - lvl.spawn[2]) < 0.5 && sc.ch.feet[1] > -0.1, `on the shore: ${sc.ch.feet}`);
});

test('tide level: played through: wait for high water, swim to the island for the key, then at low water through the tunnel to the goal', () => {
  const sc = makeScene(R, lvl, { combat: true });
  const mech = () => sc.mx.readout();
  run(sc, 1.5, go(0, -0.6));
  until(sc, () => surface(sc) > -0.6);
  run(sc, 6, go(0, 12));
  assert.ok(sc.ch.feet[1] > -0.1, `climbed out onto the island: ${sc.ch.feet}`);
  run(sc, 2, go(0, 13));
  assert.equal(mech().keys.length, 1, 'the key');
  until(sc, () => state(sc) === 'low');
  run(sc, 3, go(0, 18));
  assert.ok(sc.ch.feet[1] < -4, 'down on the bay floor behind the island');
  const tr = run(sc, 10, go(0, 38));
  const ev = tr.flatMap((s) => s.mechs || []).map((e) => e.type);
  assert.ok(ev.includes('unlock') && ev.includes('goal'), `the door and the goal: ${ev}`);
  assert.equal(mech().goal, true);
});
