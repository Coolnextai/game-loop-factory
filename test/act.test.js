// The whitebox action-adventure runtime (src/act): level pieces, the hero's
// body in every part of the test field, and the measured abilities.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { buildLevel, moverAt } from '../src/act/level.js';
import { makeScene, run } from '../src/act/sim.js';
import { measureAbilities } from '../src/act/measure.js';

await R.init();
const gym = JSON.parse(fs.readFileSync(new URL('../src/act/levels/gym.json', import.meta.url), 'utf8'));
const poses = (tr) => new Set(tr.map((s) => s.pose));
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a.toFixed(3)} not within ${eps} of ${b}`);

test('level: stairs become solid steps, a ramp a wedge, movers go there and back', () => {
  const lv = buildLevel({ pieces: [
    { kind: 'stairs', at: [0, 0, 0], steps: 3, rise: 0.2, run: 0.5, width: 2 },
    { kind: 'ramp', at: [5, 0, 0], size: [2, 1, 4] },
    { kind: 'mover', at: [0, 1, 0], size: [2, 0.4, 2], path: [[10, 0, 0]], period: 4 },
  ] });
  assert.equal(lv.solids.length, 4);
  assert.deepEqual(lv.solids.slice(0, 3).map((s) => +(s.half[1] * 2).toFixed(2)), [0.2, 0.4, 0.6]);
  assert.equal(lv.solids[3].shape, 'wedge');
  assert.deepEqual(moverAt(lv.movers[0], 0), [0, 1, 0]);
  near(moverAt(lv.movers[0], 2)[0], 10, 1e-9, 'half a period: the far end');
  near(moverAt(lv.movers[0], 4)[0], 0, 1e-9, 'a full period: back');
});

test('hero: stands still on flat ground', () => {
  const sc = makeScene(R, gym, { view: 'start' });
  const tr = run(sc, 2);
  near(sc.ch.feet[1], 0, 0.03, 'feet height'); near(sc.ch.feet[2], -3, 0.01, 'no drift');
  assert.deepEqual([...poses(tr)], ['idle']);
});

test('hero: walks up 0.3 m steps, not 0.4 m ones; a jump gets up those', () => {
  let sc = makeScene(R, gym, { at: [0, 0, 1.5] });
  run(sc, 2.5, (t, ch) => ({ move: ch.feet[2] < 6.5 ? [0, 1] : [0, 0] }));
  near(sc.ch.feet[1], 1.2, 0.05, 'top of the 0.3 m stairs');
  sc = makeScene(R, gym, { at: [4, 0, 1.5] });
  run(sc, 2.5, () => ({ move: [0, 1] }));
  near(sc.ch.feet[1], 0, 0.05, 'stopped by the 0.4 m step');
  sc = makeScene(R, gym, { at: [4, 0, 1.5] });
  run(sc, 3, (t, ch) => ({ move: ch.feet[1] < 1.55 ? [0, 1] : [0, 0], jump: ch.feet[1] < 1.55 && Math.floor(t * 3) % 2 === 1 }));
  near(sc.ch.feet[1], 1.6, 0.05, 'jumped up the 0.4 m steps');
});

test('hero: walks up a 45 degree slope, slides back from 50', () => {
  let sc = makeScene(R, gym, { at: [26, 0, 1] });
  run(sc, 2.2, () => ({ move: [0, 1] }));
  near(sc.ch.feet[1], 4, 0.1, 'on top of the 45 degree ramp');
  sc = makeScene(R, gym, { at: [30, 0, 1] });
  run(sc, 3, () => ({ move: [0, 1] }));
  assert.ok(sc.ch.feet[1] < 1, `stays low on 50 degrees: ${sc.ch.feet[1]}`);
});

test('hero: vaults a 1 m block, hangs on a 2.5 m ledge and climbs up', () => {
  let sc = makeScene(R, gym, { at: [-8, 0, -8.2], yaw: 180 });
  let tr = run(sc, 1.2, (t, ch) => ({ move: ch.feet[2] > -9.5 ? [0, -1] : [0, 0], jump: t > 0.05 && t < 0.1 }));
  assert.ok(poses(tr).has('vault')); near(sc.ch.feet[1], 1, 0.05, 'on the 1 m block');
  sc = makeScene(R, gym, { at: [4, 0, -6], yaw: 180 });
  tr = run(sc, 1, (t, ch) => ({ move: ch.mode === 'hang' ? [0, 0] : [0, -1], jump: t > 0.15 && t < 0.6 }));
  assert.equal(sc.ch.mode, 'hang');
  near(sc.ch.feet[1], 2.5 - sc.ch.T.hangDrop, 0.05, 'hanging below the ledge');
  tr = run(sc, 1.5, (t, ch) => ({ move: ch.mode === 'hang' ? [0, -1] : [0, 0] }));
  assert.ok(poses(tr).has('climbUp')); near(sc.ch.feet[1], 2.5, 0.05, 'climbed onto the 2.5 m block');
});

test('hero: a hang lets go when pulled back and moves along the ledge', () => {
  const sc = makeScene(R, gym, { at: [8, 0, -6], yaw: 180 });
  run(sc, 1, (t, ch) => ({ move: ch.mode === 'hang' ? [0, 0] : [0, -1], jump: t > 0.15 && t < 0.6 }));
  assert.equal(sc.ch.mode, 'hang');
  const x0 = sc.ch.feet[0];
  run(sc, 0.5, () => ({ move: [1, 0] }));
  assert.equal(sc.ch.mode, 'hang'); assert.ok(sc.ch.feet[0] > x0 + 0.2, 'shimmied along the edge');
  run(sc, 1, () => ({ move: [0, 1] }));
  near(sc.ch.feet[1], 0, 0.05, 'dropped to the ground');
});

test('hero: only fits the 1.2 m tunnel crouched, and stays crouched under its roof', () => {
  let sc = makeScene(R, gym, { view: 'tunnel' });
  run(sc, 2, () => ({ move: [0, -1] }));
  assert.ok(sc.ch.feet[2] > -11, `standing is stopped at the roof: ${sc.ch.feet[2]}`);
  sc = makeScene(R, gym, { view: 'tunnel' });
  run(sc, 3.5, () => ({ move: [0, -1], crouch: true }));
  assert.ok(sc.ch.feet[2] < -12 && sc.ch.feet[2] > -16, `crouched into the tunnel: ${sc.ch.feet[2]}`);
  run(sc, 0.5);
  assert.equal(sc.ch.crouch, true, 'no room to stand up');
  run(sc, 3, () => ({ move: [0, -1] }));
  assert.ok(sc.ch.feet[2] < -16.2 && !sc.ch.crouch, 'out the other end and standing');
});

test('hero: climbs the climbable wall and gets onto its top', () => {
  const sc = makeScene(R, gym, { at: [29, 0, -12], yaw: 180 });
  const tr = run(sc, 7, (t, ch) => ({ move: ch.feet[1] > 7.9 ? [0, 0] : [0, -1] }));
  assert.ok(poses(tr).has('climb') && poses(tr).has('climbUp'));
  near(sc.ch.feet[1], 8, 0.05, 'on top of the 8 m wall');
});

test('hero: swims in deep water with the head out, wades in shallow, climbs out at the edge', () => {
  const sc = makeScene(R, gym, { view: 'pool' });
  run(sc, 2.5, () => ({ move: [0, 1] }));
  assert.equal(sc.ch.mode, 'swim');
  assert.ok(sc.ch.feet[1] + sc.ch.T.height > -0.25 + 0.2, 'head above the surface');
  const tr = run(sc, 6, () => ({ move: [1, 0] }));
  assert.ok(poses(tr).has('climbUp')); assert.ok(sc.ch.feet[0] > -2 && Math.abs(sc.ch.feet[1]) < 0.05, 'out on the east side');
  const sh = makeScene(R, gym, { at: [-12.5, -0.75, 28] });
  run(sh, 1, () => ({ move: [0, 1] }));
  assert.equal(sh.ch.mode, 'ground'); assert.ok(sh.ch.depth > 0.45, 'wading on the shelf');
});

test('hero: rides the sliding platform and the lift', () => {
  let sc = makeScene(R, gym, { at: [14.5, 1, 28], yaw: 90 });
  run(sc, 4);
  near(sc.ch.feet[0], sc.phys.movers[0].pos[0], 0.05, 'carried along'); near(sc.ch.feet[1], 1, 0.05, 'still on top');
  sc = makeScene(R, gym, { at: [31.5, 0, 28] });
  run(sc, 5);
  near(sc.ch.feet[1], 6, 0.05, 'lifted to the top');
});

test('hero: same input, same result (replays hold)', () => {
  const play = () => { const sc = makeScene(R, gym, { view: 'start' }); run(sc, 4, (t) => ({ move: [Math.sin(t), 1], jump: t > 1 && t < 1.3, sprint: t > 2 })); return sc.ch.feet; };
  assert.deepEqual(play(), play());
});

test('abilities: measured from the controller, in a sane order', () => {
  const a = measureAbilities(R);
  assert.ok(a.stepUp >= 0.28 && a.stepUp <= 0.45, `step ${a.stepUp}`);
  near(a.maxSlope, 46, 2, 'slope');
  assert.ok(a.tapJumpHeight > 0.5 && a.tapJumpHeight < a.jumpHeight, 'a tap jumps lower than a held jump');
  assert.ok(a.runGap > 2.5 && a.sprintGap > a.runGap, 'sprinting jumps further');
  assert.ok(a.stepUp < a.vault && a.vault < a.climbOnto, 'step < vault < climb');
});
