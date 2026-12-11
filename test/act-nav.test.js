// Finding the way (src/act/nav.js) and foes that use it (src/act/combat.js):
// round a wall, up a ramp and not up a side too high for the body, stairs
// by the body's step, and waiting on the nearest floor when there is no way.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { buildLevel } from '../src/act/level.js';
import { createPhysics } from '../src/act/physics.js';
import { createNav } from '../src/act/nav.js';
import { MOVE } from '../src/act/controller.js';
import { makeScene, run } from '../src/act/sim.js';

await R.init();
const gym = JSON.parse(fs.readFileSync(new URL('../src/act/levels/gym.json', import.meta.url), 'utf8'));
const body = (sc) => ({ radius: MOVE.radius * sc, height: MOVE.height * sc, stepUp: MOVE.stepUp, maxSlope: MOVE.maxSlope });
const len = (pts) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[2] - pts[i][2]), 0);
const mapOf = (spec, sc) => { const phys = createPhysics(R, buildLevel(spec)); return { phys, nav: createNav(phys, body(sc), { drop: 0.95 }) }; };

test('a way round the low wall: not straight through it, and longer than the straight line', () => {
  const { nav } = mapOf(gym, 0.95);
  const from = [-10, 0, -82]; const to = [-10, 0, -74.5];
  assert.equal(nav.straight(from, to), false, 'the 1 m wall is too high to step');
  assert.equal(nav.straight(from, [-20, 0, -82]), true);
  const way = nav.path(from, to);
  assert.ok(way.reached);
  assert.ok(len(way.points) > 9, `${len(way.points).toFixed(1)} m: round an end of the 10 m wall`);
  assert.ok(way.points.some((p) => Math.abs(p[0] + 10) > 4.5), 'it passes an end of the wall');
});

test('onto the high platform only by its ramp: the way goes up the slope, not over the 1.2 m side', () => {
  const { nav } = mapOf(gym, 1.25);
  const way = nav.path([10, 0, -68], [10, 1.2, -78]);
  assert.ok(way.reached);
  // the ramp spans z -84.5..-81.5; every point between the ground and the top is on it
  const climbing = way.points.filter((p) => p[1] > 0.05 && p[1] < 1.15);
  assert.ok(climbing.length >= 3, 'some points on the slope');
  for (const p of climbing) assert.ok(p[2] < -81.4 && Math.abs(p[0] - 10) < 1.35, `on the ramp: ${p.map((v) => v.toFixed(2))}`);
  // the same platform with no ramp: no way up; the way ends on the ground by it
  const noRamp = { ...gym, pieces: gym.pieces.filter((p) => !(p.kind === 'ramp' && p.at[2] === -83)) };
  const shut = mapOf(noRamp, 1.25).nav.path([10, 0, -68], [10, 1.2, -78]);
  assert.equal(shut.reached, false);
  const end = shut.points.at(-1);
  assert.ok(end[1] < 0.05 && Math.hypot(end[0] - 10, end[2] + 78) < 5.5, `waits on the ground by the platform: ${end.map((v) => v.toFixed(2))}`);
});

test('stairs by the body\'s step: up the 0.3 m stairs, not up the 0.4 m ones', () => {
  const { nav } = mapOf(gym, 1);
  assert.ok(nav.path([0, 0, 1], [0, 1.2, 6.5]).reached, '0.3 m steps');
  assert.equal(nav.path([4, 0, 1], [4, 1.6, 6.5]).reached, false, '0.4 m steps are above the 0.35 m step');
});

test('the map sees through bodies and moving platforms; searching a few cells at a time gives the same way', () => {
  const { phys, nav } = mapOf(gym, 1);
  // a body standing on the start does not block it
  const sc = makeScene(R, gym, { at: [-10, 0, -82], combat: true });
  assert.ok(createNav(sc.phys, body(1)).nodeAt([-10, 0, -82]), 'a floor where a body stands');
  const whole = nav.path([-10, 0, -82], [-10, 0, -74.5]);
  const search = createNav(phys, body(1)).find([-10, 0, -82], [-10, 0, -74.5]);
  let res = null; let steps = 0;
  while (!(res = search.step(20))) steps++;
  assert.ok(steps > 3, 'it took several goes');
  assert.deepEqual(res.points, whole.points);
});

test('a skirmisher behind the low wall walks round it and reaches the hero', () => {
  const sc = makeScene(R, gym, { view: 'detourWall', combat: true });
  const ev = run(sc, 8).flatMap((s) => s.events);
  const hit = ev.find((e) => e.type === 'hit' && e.to === 'hero');
  assert.ok(hit, 'it got to the hero and struck');
  assert.equal(hit.by, 'detour-wall');
});

test('a brute goes round the high platform and up its ramp to the hero; with no ramp it waits below', () => {
  const sc = makeScene(R, gym, { view: 'detourHigh', combat: true });
  const brute = sc.cb.foes.find((f) => f.id === 'detour-high');
  let top = -1;
  run(sc, 14, () => { top = Math.max(top, brute.ch.feet[1]); return {}; });
  assert.ok(top > 1.15, `up on the platform (highest ${top.toFixed(2)} m)`);

  const noRamp = { ...gym, pieces: gym.pieces.filter((p) => !(p.kind === 'ramp' && p.at[2] === -83)) };
  const sc2 = makeScene(R, noRamp, { view: 'detourHigh', combat: true });
  const b2 = sc2.cb.foes.find((f) => f.id === 'detour-high');
  const seen = [];
  const tr = run(sc2, 10, () => { seen.push([...b2.ch.feet]); return {}; });
  assert.ok(Math.max(...seen.map((p) => p[1])) < 0.1, 'still on the ground');
  assert.ok(b2.aware, 'still after the hero');
  assert.equal(tr.flatMap((s) => s.events).filter((e) => e.type === 'hit' && e.to === 'hero').length, 0, 'the hero in the middle is out of its reach');
  const last = seen.slice(-60);
  const moved = Math.hypot(last.at(-1)[0] - last[0][0], last.at(-1)[2] - last[0][2]);
  assert.ok(moved < 0.3, `standing, waiting (moved ${moved.toFixed(2)} m in the last second)`);
  assert.ok(Math.hypot(b2.ch.feet[0] - 10, b2.ch.feet[2] + 78) < 5.5, 'by the platform');
});
