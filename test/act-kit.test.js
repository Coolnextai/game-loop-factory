// The building kit (src/act/kit.js, docs/22, plan SP.3; P1): a house, a tower and a walled gate on the
// terrain, walked for real. The hero goes in through the house's door and up its stairs to the upper
// floor, up the tower's stairs to its top, and through the gate in the wall (not through the wall).
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { buildLevel } from '../src/act/level.js';

await R.init();
const TOWN = {
  name: 'town', spawn: [0, 0, -20], spawnGround: true,
  pieces: [
    { kind: 'terrain', id: 'land', at: [0, 0, 0], size: [120, 120], cell: 2, base: 0, features: [{ type: 'plateau', at: [0, 0], r: 50, h: 1, edge: 30 }] },
    { kind: 'house', id: 'inn', at: [-12, 0, 0], size: [9, 7, 3.4], floors: 2, door: 'front', name: '酒馆' },
    { kind: 'tower', id: 'tw', at: [12, 0, 0], size: [8, 12] },
    { kind: 'wall', id: 'wl', from: [-20, 15], to: [20, 15], h: 5, gate: { at: 0.5, w: 4 } },
    { kind: 'lantern', at: [0, 0, -5] },
    { kind: 'house', id: 'smithy', at: [0, 0, 30], show: { flag: 'smith-open' } },
    { kind: 'lantern', id: 'nightonly', at: [5, 0, -5], phase: 'night' },
  ],
};
const go = (x, z, opt = {}) => (t, ch) => { const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.25 ? {} : { move: [dx / d, dz / d], walk: d < 0.8, ...opt }; };
const path = (sc, pts, secs = 6) => { for (const [x, z] of pts) for (let t = 0; t < secs && Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > 0.3; t += 1 / 60) run(sc, 1 / 60, go(x, z)); };

test('pieces come and go with the state and the hour; lamps are listed', () => {
  const day = buildLevel(TOWN);
  assert.ok(!day.solids.some((s) => s.id.startsWith('smithy')), 'the smithy is not there before it is paid for');
  assert.ok(buildLevel(TOWN, { meta: { flags: { 'smith-open': true } } }).solids.some((s) => s.id.startsWith('smithy')), 'and there after');
  assert.equal(day.lamps.length, buildLevel(TOWN, { phase: 'night' }).lamps.length - 1, 'a night-only lantern');
  assert.ok(day.labels.some((l) => l.text === '酒馆'));
});

test('into the house through its door, up to its upper floor', () => {
  const sc = makeScene(R, TOWN);
  run(sc, 0.3);
  const g = sc.level.groundAt(-12, 0);
  path(sc, [[-12, -7], [-12, -2], [-15.4, 0.5], [-15.4, 2.4], [-11, 2.4], [-8.4, 2.2], [-8.4, 0]]);
  assert.ok(sc.ch.feet[1] > g + 3.2 && Math.abs(sc.ch.feet[0] + 8.4) < 1, `upstairs (${sc.ch.feet.map((v) => v.toFixed(2))}, ground ${g.toFixed(2)})`);
});

test('the wall stops the hero but its gate lets it through', () => {
  const sc = makeScene(R, TOWN, { at: [-8, 2, 10] });
  run(sc, 0.3);
  path(sc, [[-8, 20]], 4);
  assert.ok(sc.ch.feet[2] < 15, 'blocked by the wall');
  path(sc, [[0, 12], [0, 20]], 6);
  assert.ok(sc.ch.feet[2] > 17, `through the gate (${sc.ch.feet.map((v) => v.toFixed(1))})`);
});

test('up the tower to its top', () => {
  const sc = makeScene(R, TOWN, { at: [12, 2, -8] });
  run(sc, 0.3);
  const g = sc.level.groundAt(12, 0);
  // in at the door (local -z), then up each floor's stair: even floors on the right going +z, odd on the left going -z
  path(sc, [[12, -3]]);
  for (let f = 0; f < 3; f++) {
    const x = f % 2 === 0 ? 12 + 2.8 : 12 - 2.8; const z0 = f % 2 === 0 ? -2.8 : 2.8;
    path(sc, [[x, z0], [x, -z0 * 1.05]], 6);
  }
  assert.ok(sc.ch.feet[1] > g + 11, `on the top (${sc.ch.feet.map((v) => v.toFixed(2))}, ground ${g.toFixed(2)})`);
});
