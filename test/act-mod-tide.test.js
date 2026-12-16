// Gameplay module: tides (src/act/mods/tide.js). The clock's round, a sluice
// that follows its switch or plate, the base's answer to moving water (lifted
// into swimming, set down again; diving and the breath: controller.js), and the
// tide pool in the test field played through: at low water the tunnel on foot,
// at high water over the wall's top or diving through the tunnel; caught in
// the tunnel as the water comes in, drowned.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { tidePhase } from '../src/act/mods/tide.js';
import { MODS } from '../src/act/mods/index.js';

await R.init();
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const gym = read('../src/act/levels/gym.json');
const pool = gym.pieces.find((p) => p.id === 'tide');
const abilities = read('../src/act/abilities.json');
const tideOf = (sc) => sc.mods.find((m) => m.id === 'tide');
const surface = (sc) => tideOf(sc).readout().tides[0].surface;
const state = (sc) => tideOf(sc).readout().tides[0].state;
/** Heads straight for (x, z), then stands. */
const go = (x, z, extra = {}) => (t, ch) => {
  const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz);
  return d < 0.3 ? { ...extra } : { move: [dx / d, dz / d], ...extra };
};
/** Heads for (x, z) until there (or max s); the trace. */
const reach = (sc, x, z, extra = {}, max = 6) => {
  const tr = [];
  for (let t = 0; t < max && Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > 0.4; t += 1 / 60) tr.push(...run(sc, 1 / 60, go(x, z, extra)));
  return tr;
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

test('tide module: listed; used by a level with a tide only (the test field\'s tide pool)', () => {
  assert.ok(MODS.find((x) => x.id === 'tide'));
  assert.ok(makeScene(R, gym).mods.some((m) => m.id === 'tide'));
  assert.equal(makeScene(R, { ...pit(), pieces: pit().pieces.filter((x) => x.kind !== 'water') }).mods.map((m) => m.id).join(), 'react', 'no tide: no module (the reactions are in every scene)');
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

// the tide pool: x -58..-32, z 0..22, its floor at -4.5 and its rim at 0; a ramp down at the
// south-west; a wall across it (z 11..17, its top at 0) with a tunnel (x -46.2..-43.8, 2.2 m high)
const FLOOR = -4.5; const TOP = 0; const CEILING = -2.3; const TUNNEL = 6;

test('tide pool (test field): the heights keep the ability table: the wall only from high water or through the tunnel; the tunnel walked at low water, dived at high water', () => {
  const t = pool.tide;
  assert.ok(TOP - FLOOR > abilities.climbOnto + 0.5, 'the wall (and the rim) out of reach from the floor');
  assert.ok(TOP - t.high <= abilities.swimOut - 0.3 && TOP - t.high >= 0.3, 'the wall and the rim are climbed onto from high water');
  assert.ok(TOP - t.low > abilities.swimOut + 0.5 && t.low - FLOOR < abilities.swimDepth, 'low water is shallow and far below the top');
  assert.ok(CEILING - FLOOR >= abilities.height + 0.3 && t.low < FLOOR + abilities.height - 0.6, 'the tunnel is walked at low water, the head well out');
  assert.ok(t.high > CEILING + 1, 'high water closes the tunnel over');
  assert.ok(TUNNEL + 4 < abilities.diveDist - 5, 'but it is a dive well within a breath');
  assert.ok(gym.pieces.filter((p) => /^tide-(wall|lintel)/.test(p.id || '')).every((p) => p.nohook), 'the hook does not hold on the wall');
});

test('tide pool: at low water the wall cannot be climbed from the pool floor', () => {
  const sc = makeScene(R, gym, { at: [-51, FLOOR, 9], combat: true });
  run(sc, 4, (t) => ({ move: [0, 1], jump: Math.floor(t * 2) % 2 === 0 }));
  assert.equal(state(sc), 'low');
  assert.ok(sc.ch.feet[1] < -4 && sc.ch.feet[2] < 11, `still on the floor: ${sc.ch.feet}`);
});

test('tide pool: caught in the tunnel as the water comes in, the hero holds its breath, drowns and is back where it comes back', () => {
  const sc = makeScene(R, gym, { at: [-45, FLOOR, 14], combat: true });
  sc.cb.respawnAt = { at: [...gym.views.tide.at], yaw: 0 };
  let drownedAt = null; let held = 0;
  for (let t = 0; t < 40 && drownedAt == null; t += 0.25) {
    const tr = run(sc, 0.25);
    held = Math.max(held, sc.ch.under);
    if (tr.some((s) => s.events.some((e) => e.type === 'drown'))) drownedAt = t;
  }
  assert.ok(drownedAt != null, 'drowned');
  assert.ok(held >= sc.ch.T.breath - 0.3, `held its breath first (${held.toFixed(1)} s)`);
  run(sc, 0.5);
  assert.ok(Math.hypot(sc.ch.feet[0] + 45, sc.ch.feet[2] + 2) < 0.5 && sc.ch.feet[1] > -0.1, `on the shore: ${sc.ch.feet}`);
});

test('tide pool: played through: down the ramp and through the tunnel at low water; at high water over the wall\'s top, and back diving through the tunnel', () => {
  const sc = makeScene(R, gym, { view: 'tide', combat: true });
  reach(sc, -54, -1, { sprint: true });
  reach(sc, -54, 9, { sprint: true });
  assert.ok(sc.ch.feet[1] < -4, `down on the pool floor: ${sc.ch.feet}`);
  reach(sc, -45, 9, { sprint: true });
  let crossed = null;
  for (const s of reach(sc, -45, 19.5, { sprint: true })) if (!crossed && s.feet[2] > 14) crossed = { mode: s.mode, y: s.feet[1], t: tideOf(sc).readout().time };
  assert.ok(sc.ch.feet[2] > 17.5, `through the tunnel: ${sc.ch.feet}`);
  assert.ok(crossed.mode === 'ground' && crossed.y < -4.4, `on foot, before the water closed it: ${JSON.stringify(crossed)}`);
  // high water: swum to the wall, out onto its top and down the other side
  until(sc, () => state(sc) === 'high');
  run(sc, 0.5);
  assert.equal(sc.ch.mode, 'swim');
  reach(sc, -50, 14);
  assert.ok(sc.ch.feet[1] > TOP - 0.05, `up on the wall's top: ${sc.ch.feet}`);
  reach(sc, -50, 8, {}, 3);
  assert.ok(sc.ch.feet[2] < 10 && sc.ch.mode === 'swim', `over it and in the water again: ${sc.ch.feet}`);
  // diving: down to the floor and through the tunnel, the tunnel under the water all the way
  run(sc, 1.2, go(-45, 8, { crouch: true }));
  let highest = -Infinity; let low = Infinity;
  const tr = reach(sc, -45, 20, { crouch: true, sprint: true });
  for (const st of tr) if (st.feet[2] > 11 && st.feet[2] < 17) highest = Math.max(highest, st.feet[1]);
  low = surface(sc);
  assert.ok(sc.ch.feet[2] > 17.5, `through the tunnel diving: ${sc.ch.feet}`);
  assert.ok(highest < CEILING - 0.5, `under the lintel all the way: ${highest}`);
  assert.ok(low > CEILING + 1, `the tunnel under the water: the surface at ${low}`);
  assert.ok(tr.some((st) => st.pose === 'dive'), 'diving');
  assert.ok(!tr.some((st) => st.events.some((e) => e.type === 'drown')), 'not drowned');
  run(sc, 2.5);
  assert.ok(sc.ch.headUnder === false && sc.ch.mode === 'swim', `floated up on the other side: ${sc.ch.mode} ${sc.ch.feet}`);
});
