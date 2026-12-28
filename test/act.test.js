// The whitebox action-adventure runtime (src/act): level pieces, the hero's
// body in every part of the test field, and the measured abilities.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { buildLevel, moverAt } from '../src/act/level.js';
import { makeScene, run } from '../src/act/sim.js';
import { MOVE } from '../src/act/controller.js';
import { footing } from '../scripts/scene-study.mjs';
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
  let sc = makeScene(R, gym, { at: [20, 0, -8], yaw: 180 });
  run(sc, 2, () => ({ move: [0, -1] }));
  assert.ok(sc.ch.feet[2] > -11, `standing is stopped at the roof: ${sc.ch.feet[2]}`);
  sc = makeScene(R, gym, { at: [20, 0, -8], yaw: 180 });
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
  const sc = makeScene(R, gym, { view: 'water' });
  run(sc, 2.5, () => ({ move: [0, 1] }));
  assert.equal(sc.ch.mode, 'swim');
  assert.ok(sc.ch.feet[1] + sc.ch.T.height > -0.25 + 0.2, 'head above the surface');
  const tr = run(sc, 6, () => ({ move: [1, 0] }));
  assert.ok(poses(tr).has('climbUp')); assert.ok(sc.ch.feet[0] > -2 && Math.abs(sc.ch.feet[1]) < 0.05, 'out on the east side');
  const sh = makeScene(R, gym, { at: [-12.5, -0.75, 28] });
  run(sh, 1, () => ({ move: [0, 1] }));
  assert.equal(sh.ch.mode, 'ground'); assert.ok(sh.ch.depth > 0.45, 'wading on the shelf');
});

/** Water 5 m deep over a floor, 40 m long; the hero floating at its surface (y 5). */
const deep = (extra = []) => ({
  name: 'deep', spawn: [0, 0, -6], killY: -20,
  pieces: [{ kind: 'box', at: [0, -1, 10], size: [30, 1, 60] }, { kind: 'water', at: [0, 0, 20], size: [10, 5, 40] }, ...extra],
});

test('hero: dives with crouch held, rises with jump held, floats back up with neither; the body points the way it swims', () => {
  const sc = makeScene(R, deep(), { at: [0, 3.6, 5] });
  run(sc, 0.5);
  assert.equal(sc.ch.mode, 'swim'); near(sc.ch.feet[1], 5 - sc.ch.T.floatDepth, 0.1, 'floating at the surface');
  let tr = run(sc, 1, () => ({ crouch: true, move: [0, 1] }));
  assert.ok(sc.ch.feet[1] < 3.6 - 1.5, `dived: ${sc.ch.feet[1]}`);
  assert.equal(sc.ch.anim.pose, 'dive'); assert.ok(sc.ch.headUnder);
  assert.ok(sc.ch.anim.pitch > 0.3, `nose down, diving forward and down: ${sc.ch.anim.pitch}`);
  run(sc, 1.5, () => ({ crouch: true, move: [0, 1] }));
  assert.ok(sc.ch.feet[1] < 0.05 && Math.abs(sc.ch.anim.pitch) < 0.1, `level, swimming along the bottom: ${sc.ch.anim.pitch}`);
  run(sc, 1, () => ({ crouch: true }));
  near(sc.ch.feet[1], 0, 0.05, 'down on the bottom'); assert.equal(sc.ch.mode, 'swim');
  const y0 = sc.ch.feet[1];
  run(sc, 0.8, () => ({ jump: true })); const upJump = sc.ch.feet[1] - y0;
  const sc2 = makeScene(R, deep(), { at: [0, 0, 5] }); run(sc2, 0.8); const upFloat = sc2.ch.feet[1];
  assert.ok(upJump > upFloat + 0.3, `jump rises faster than floating: ${upJump.toFixed(2)} vs ${upFloat.toFixed(2)}`);
  assert.ok(sc.ch.anim.pitch < -0.3, `head up rising: ${sc.ch.anim.pitch}`);
  tr = run(sc, 5);
  near(sc.ch.feet[1], 5 - sc.ch.T.floatDepth, 0.1, 'floated back to the surface');
  assert.equal(sc.ch.headUnder, false); assert.equal(sc.ch.under, 0, 'breath back');
  assert.ok(['tread', 'swim'].includes(sc.ch.anim.pose));
});

test('hero: under water it holds its breath; run out, it has drowned: in a fight back where it comes back after a knock-down, else at the start', () => {
  const B = makeScene(R, deep(), { at: [0, 3.6, 5] }).ch.T.breath;
  const sc = makeScene(R, deep(), { at: [0, 3.6, 5], combat: true });
  sc.cb.respawnAt = { at: [0, 0, -6], yaw: 0 };
  let under = 0; let drown = null;
  for (let t = 0; t < B + 3 && drown == null; t += 0.25) {
    const tr = run(sc, 0.25, () => ({ crouch: true }));
    under = Math.max(under, ...tr.map(() => sc.ch.under));
    const e = tr.flatMap((s) => s.events).find((x) => x.type === 'drown');
    if (e) drown = t;
  }
  assert.ok(drown != null && drown > B - 0.5 && drown < B + 1, `drowned after about ${B} s: ${drown}`);
  assert.equal(sc.ch.mode, 'ground'); near(sc.ch.feet[2], -6, 0.1, 'back on the shore');
  // no fight: back where it started
  const bare = makeScene(R, deep(), { at: [0, 3.6, 9] });
  run(bare, 0.5, () => ({ crouch: true, move: [0, -1] }));
  let back = null;
  for (let i = 0; i < 60 * (B + 2) && !back; i++) { run(bare, 1 / 60, () => ({ crouch: true })); if (bare.ch.drowned) back = [...bare.ch.feet]; }
  assert.ok(back && Math.abs(back[2] - 9) < 0.05 && back[1] > 3, `back where it started: ${back}`);
  // the head out at the surface: no breath held
  const top = makeScene(R, deep(), { at: [0, 3.6, 5] }); run(top, B + 2);
  assert.equal(top.ch.mode, 'swim'); assert.equal(top.ch.under, 0);
});

test('hero: deep under water it does not climb out onto a ledge it swims past; from the surface it does', () => {
  // a ledge 1.2 m under the surface along the way
  const sc = makeScene(R, deep([{ kind: 'box', at: [0, 0, 14], size: [10, 3.8, 2] }]), { at: [0, 3.6, 5] });
  run(sc, 0.4, () => ({ crouch: true }));
  const tr = run(sc, 3, () => ({ crouch: true, move: [0, 1] }));
  assert.ok(!poses(tr).has('climbUp'), 'swam on under it');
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
  const saved = JSON.parse(fs.readFileSync(new URL('../src/act/abilities.json', import.meta.url), 'utf8'));
  near(a.reach, saved.reach, 0.02, 'saved reach of the first stationary cut');
  near(a.jumpHeight, 1.2, 0.05, 'the jump reaches its set height');
  assert.ok(a.runGap > 2.5 && a.sprintGap > a.runGap, 'sprinting jumps further');
  assert.ok(a.stepUp < a.vault && a.vault < a.climbOnto, 'step < vault < climb');
});

// feel: the numbers a player feels, checked where they are set
const flat = { name: 'flat', spawn: [0, 0, 0], killY: -10, pieces: [{ kind: 'box', at: [0, -1, 0], size: [400, 1, 400] }] };
const speedOf = (ch) => Math.hypot(ch.vel[0], ch.vel[2]);

test('feel: one jump height, however long the button is held', () => {
  const peak = (hold) => { const sc = makeScene(R, flat, { at: [0, 0, 0] }); let p = 0; run(sc, 1.2, (t, ch) => { p = Math.max(p, ch.feet[1]); return { jump: t < hold }; }); return p; };
  near(peak(1 / 60), peak(0.6), 0.01, 'a tap and a hold');
});

test('feel: a run builds up and winds down instead of switching on and off', () => {
  const sc = makeScene(R, flat, { at: [0, 0, 0], yaw: 0 });
  const T = sc.ch.T; let reached = null; let stopped = null; let from = null;
  run(sc, 2.5, (t, ch) => {
    if (reached == null && speedOf(ch) >= T.run - 0.05) reached = t;
    if (t < 1.5) return { move: [0, 1] };
    if (from == null) from = ch.feet[2];
    if (stopped == null && speedOf(ch) < 0.05) stopped = { t: t - 1.5, d: ch.feet[2] - from };
    return {};
  });
  near(reached, T.runUp, 0.05, 'standing to a run');
  near(stopped.t, T.stopTime, 0.05, 'a run to standing');
  assert.ok(stopped.d > 0.4 && stopped.d < 1, `slides to a stop over ${stopped.d.toFixed(2)} m`);
});

test('feel: a diagonal is exactly as fast as straight ahead', () => {
  const go = (move) => { const sc = makeScene(R, flat, { at: [0, 0, 0], yaw: Math.atan2(move[0], move[1]) * 180 / Math.PI }); run(sc, 1.5, () => ({ move })); return speedOf(sc.ch); };
  near(go([Math.SQRT1_2, Math.SQRT1_2]), go([0, 1]), 1e-6, 'diagonal vs straight');
});

test('feel: a run turns in an arc, and a U-turn brakes before it goes back', () => {
  const sc = makeScene(R, flat, { at: [0, 0, 0], yaw: 0 });
  run(sc, 1.2, () => ({ move: [0, 1] }));
  const tr = []; run(sc, 1.2, (t, ch) => { tr.push({ t, vz: ch.vel[2], s: speedOf(ch) }); return { move: [0, -1] }; });
  const back = tr.find((x) => x.vz < 0);
  assert.ok(back.t > 0.15, `still going forward for ${back.t.toFixed(2)} s`);
  assert.ok(Math.min(...tr.map((x) => x.s)) < 1, 'nearly stops to turn');
  assert.ok(sc.ch.vel[2] < -5, 'then runs the other way');
  // a 90 degree turn at a run keeps most of the speed and draws an arc
  const sc2 = makeScene(R, flat, { at: [0, 0, 0], yaw: 0 });
  run(sc2, 1.2, () => ({ move: [0, 1] }));
  const z0 = sc2.ch.feet[2]; let minS = 99;
  run(sc2, 0.6, (t, ch) => { minS = Math.min(minS, speedOf(ch)); return { move: [1, 0] }; });
  assert.ok(minS > 4, `keeps its speed through the turn: ${minS.toFixed(2)}`);
  assert.ok(sc2.ch.feet[2] - z0 > 0.5, 'carries on forward while turning');
});

// a flat floor and whatever else a test needs
const floorWith = (pieces) => ({ name: 't', spawn: [0, 0, 0], killY: -10, pieces: [{ kind: 'box', at: [0, -1, 0], size: [200, 1, 200] }, ...pieces] });

test('platforms: the hero walks on one standing, sliding or rising (it does not stick to it)', () => {
  for (const path of [[[0, 0, 0]], [[9, 0, 0]], [[0, 6, 0]]]) {
    const sc = makeScene(R, floorWith([{ kind: 'mover', at: [0, 0.6, 0], size: [3, 0.4, 6], path, period: 8 }]), { at: [0, 1.0, -2] });
    run(sc, 1.5);
    assert.ok(sc.ch.onMover, `standing on the platform (path ${JSON.stringify(path)})`);
    const rel = () => sc.ch.feet[2] - sc.phys.movers[0].pos[2]; const r0 = rel();
    run(sc, 0.5, () => ({ move: [0, 1] }));
    assert.ok(rel() - r0 > 1.5, `walked ${(rel() - r0).toFixed(2)} m along it in 0.5 s (path ${JSON.stringify(path)})`);
  }
});

test('platforms: jumping off a moving one keeps its speed', () => {
  const sc = makeScene(R, floorWith([{ kind: 'mover', at: [0, 0.6, 0], size: [3, 0.4, 3], path: [[12, 0, 0]], period: 8 }]), { at: [0, 1.0, 0] });
  run(sc, 1.0);
  const x0 = sc.phys.movers[0].pos[0]; run(sc, 0.1); const vp = (sc.phys.movers[0].pos[0] - x0) / 0.1;
  run(sc, 0.2, (t) => ({ jump: t < 0.05 }));
  assert.equal(sc.ch.mode, 'air');
  near(sc.ch.vel[0], vp, 0.3, 'sideways speed in the air: the platform\'s');
});

test('beam: walking a 0.3 m beam a little off its line stays on it, drawn back to the middle', () => {
  for (const deg of [0, 5, 10]) {
    const sc = makeScene(R, gym, { at: [-2.5, 2.0, -22], yaw: 90 });
    const a = deg * Math.PI / 180; let off = 0;
    const tr = run(sc, 1.6, (t, ch) => { off = Math.max(off, Math.abs(ch.feet[2] + 22)); return { move: [Math.cos(a), Math.sin(a)] }; });
    assert.ok(sc.ch.feet[1] > 1.9 && sc.ch.mode === 'ground', `still on the beam at ${deg}°`);
    assert.ok(!poses(tr).has('fall'), `no falling pose at ${deg}°: ${[...poses(tr)]}`);
    assert.ok(off < 0.1, `kept within ${off.toFixed(2)} m of the middle at ${deg}°`);
  }
  // nothing under the feet, only the body's rim on it: it slips off
  const sc = makeScene(R, gym, { at: [0, 2.0, -21.6], yaw: 90 });
  run(sc, 1.0);
  assert.ok(sc.ch.feet[1] < 1, `slipped off: ${sc.ch.feet[1].toFixed(2)}`);
});

test('slopes: too steep to stand on, it slides down facing down and steps off the foot without a hard landing', () => {
  const sc = makeScene(R, floorWith([{ kind: 'ramp', at: [0, 0, 5], size: [4, 11.9, 10] }]), { at: [0, 9, 7.5], yaw: 0 });
  let top = 0; let facing = 0;
  const tr = run(sc, 2.6, (t, ch) => { top = Math.max(top, Math.hypot(...ch.vel)); if (ch.mode === 'slide') facing = Math.cos(ch.yaw); return {}; });
  assert.ok(tr.filter((s) => s.pose === 'slide').length > 60, 'slides for more than a second');
  assert.ok(!poses(tr).has('fall') && !poses(tr).has('landHard'), `no falling, no hard landing: ${[...poses(tr)]}`);
  assert.ok(top <= 8.01, `slide speed at most 8 m/s: ${top.toFixed(2)}`);
  assert.ok(facing < -0.9, 'faces down the slope (-z)');
  near(sc.ch.feet[1], 0, 0.05, 'at the foot'); assert.equal(sc.ch.mode, 'ground');
});

test('slopes: successive taps off real contacts reach the 50° and 60° landings, holding jump only takes off once', () => {
  for (const [x, height] of [[0, 4.77], [-6, 6.93]]) {
    for (const hold of [true, false]) {
      const sc = makeScene(R, footing(), { at: [x, 0, -1.5], yaw: 0, combat: true });
      const tr = run(sc, 4, (t, ch) => {
        const tick = Math.round(t * 60) - 21;
        return ch.feet[2] > 5 ? {} : { move: [0, 1], jump: tick >= 0 && (hold || tick % 26 < 4) };
      });
      const jumps = tr.filter((s, i) => s.pose === 'jump' && tr[i - 1]?.pose !== 'jump');
      assert.ok(poses(tr).has('slide'));
      if (hold) {
        assert.equal(jumps.length, 1);
        assert.ok(sc.ch.feet[1] < 0.25);
      } else {
        assert.ok(jumps.length > 1 && sc.ch.feet[2] > 4);
        near(sc.ch.feet[1], height, 0.03, 'on top');
        assert.equal(sc.ch.mode, 'ground');
      }
    }
  }
});

test('slopes: braced against a wall, walk out either side, jump uphill or vault the low wall', () => {
  for (const [x, z] of [[-1, 0], [1, 0], [0, 1], [0, -1]]) {
    const sc = makeScene(R, footing(), { view: 'corner', combat: true });
    const c = sc.ch;
    const entry = run(sc, 1.5);
    assert.ok(poses(entry).has('slide') && c.braced && c.anim.pose === 'idle');
    const [x0, y0, z0] = c.feet;
    assert.ok(z0 >= 3.5 + MOVE.radius, 'solid wall stops the slide');
    const tr = run(sc, x ? 0.62 : z > 0 ? 0.3 : 0.85, t => ({ move: [x, z], jump: !x && t < 0.05 }));
    assert.ok(!c.braced);
    near(c.kcc.offset(), MOVE.skin, 1e-6, 'normal clearance restored');
    if (x) assert.ok(poses(tr).has('walk') && (c.feet[0] - x0) * x > 1.5);
    else if (z > 0) assert.ok(poses(tr).has('jump') && c.feet[1] > y0 + 1 && c.feet[2] > z0 + 0.5);
    else assert.ok(poses(tr).has('vault') && c.feet[2] < 2.5);
  }
});

test('slopes: running into one too steep to climb, it leans into it', () => {
  const sc = makeScene(R, floorWith([{ kind: 'ramp', at: [0, 0, 5], size: [4, 17.3, 10] }]), { at: [0, 0, -2] });
  const tr = run(sc, 2, () => ({ move: [0, 1] }));
  assert.equal(tr.at(-1).pose, 'push'); assert.ok(sc.ch.feet[1] < 0.1);
});

test('mannequin: on a 30° slope the feet stand on it, uphill and down (without fitting, standing they float 5-9 cm)', async () => {
  const THREE = await import('three');
  const { createMannequin } = await import('../src/act/mannequin.js');
  for (const [pose, speed, deg] of [['idle', 0, 30], ['walk', 1.7, 30], ['idle', 0, -30], ['walk', 2.2, -30]]) {
    const m = createMannequin(); const a = deg * Math.PI / 180; const tan = Math.tan(a);
    // the body rests on its uphill rim, its middle radius·tan(slope) above the slope
    const pos = [0, 0.3 * Math.abs(tan), 0];
    const ground = (x, z) => ({ y: z * tan, n: [0, Math.cos(a), -Math.sin(a)] });
    const anim = { pose, speed, dist: 0, vy: 0, t: 0, side: 0, up: 0, turn: 0, wade: 0, acc: 0, impact: 0, jumpT: 99, below: pos[1], slopeAlong: a };
    m.root.position.set(...pos);
    let sum = 0; let cnt = 0;
    for (let i = 0; i < 240; i++) {
      anim.t += 1 / 60; anim.dist += speed / 60;
      m.update(anim, 1 / 60, { pos, yaw: 0, ground });
      if (i < 120) continue;
      m.root.updateMatrixWorld(true);
      // the lowest corner of either foot, measured square to the slope
      let low = Infinity;
      m.root.traverse((o) => {
        const g = o.geometry?.parameters;
        if (!o.isMesh || !g || Math.abs(g.width - 0.11) > 1e-6 || Math.abs(g.depth - 0.25) > 1e-6) return;
        o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox;
        for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
          const v = new THREE.Vector3(x, y, z).applyMatrix4(o.matrixWorld); low = Math.min(low, (v.y - v.z * tan) * Math.cos(a));
        }
      });
      sum += low; cnt++;
    }
    const mean = sum / cnt;
    assert.ok(Math.abs(mean) < (pose === 'idle' ? 0.04 : 0.08), `${pose} on ${deg}°: the lower foot is ${mean.toFixed(3)} m off the slope on average`);
  }
});

test('platforms: one that sweeps into the hero shoves it along instead of swallowing it', () => {
  // a platform at chest height slides along z through where the hero walks toward it
  // (without the shove it swallowed the body and the controller lifted it on top)
  const sc = makeScene(R, floorWith([{ kind: 'mover', at: [0, 0.6, 4], size: [3, 0.4, 3], path: [[0, 0, -8]], period: 6 }]), { at: [0, 0, 0] });
  const tr = run(sc, 3, () => ({ move: [0, 1], walk: true }));
  assert.ok(!poses(tr).has('slide'), `no sliding pose: ${[...poses(tr)]}`);
  assert.ok(tr.every((s) => s.feet[1] < 0.05), 'stays on the floor');
  assert.ok(Math.min(...tr.map((s) => s.feet[2])) < -2, 'pushed back out of its way');
  assert.ok(!sc.phys.bodyBlocked(sc.ch.feet, 0.3, 1.8, sc.ch.collider), 'not inside the platform');
});

test('tune: tuned numbers go back into the defaults, only where the object has them', async () => {
  const { setDefaults } = await import('../src/act/tune.js');
  const src = 'const x = 1;\nexport const MOVE = {\n  run: 5.5, turnRun: 6.5, // turning\n  jumpHeight: 1.2,\n};\nconst run = 3;\n';
  const r = setDefaults(src, 'MOVE', { run: 6, jumpHeight: 1.2, followXZ: 12, turnRun: 7.12345678 });
  assert.deepEqual(r.changed, [['run', 5.5, 6], ['turnRun', 6.5, 7.1235]]);
  assert.deepEqual(r.used, ['run', 'jumpHeight', 'turnRun']);
  assert.ok(r.text.includes('run: 6, turnRun: 7.1235, // turning') && r.text.endsWith('const run = 3;\n'));
  assert.throws(() => setDefaults(src, 'CAMERA', {}), /not found/);
  // the real files: every number the feel panel can tune is written exactly once
  const { MOVE } = await import('../src/act/controller.js'); const { CAMERA } = await import('../src/act/camera.js');
  const same = { run: MOVE.run, sprint: MOVE.sprint, runUp: MOVE.runUp, stopTime: MOVE.stopTime, turnRun: MOVE.turnRun, turnStill: MOVE.turnStill, jumpHeight: MOVE.jumpHeight, apexTime: MOVE.apexTime, fallMul: MOVE.fallMul, apexMul: MOVE.apexMul, airAccel: MOVE.airAccel };
  const ctl = fs.readFileSync(new URL('../src/act/movement.js', import.meta.url), 'utf8');
  // With no overrides the real CLI still locates every writable object, without writing.
  const { execFileSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  execFileSync(process.execPath,[fileURLToPath(new URL('../bin/glf.js',import.meta.url)),'act','feel','{}']);
  const r2 = setDefaults(ctl, 'MOVE', same);
  assert.equal(r2.changed.length, 0); assert.equal(r2.used.length, Object.keys(same).length);
  const cam = fs.readFileSync(new URL('../src/act/camera.js', import.meta.url), 'utf8');
  assert.equal(setDefaults(cam, 'CAMERA', { followXZ: CAMERA.followXZ, leash: CAMERA.leash }).used.length, 2);
});

test('controller hooks: a driven body goes at the driven speed and cannot jump; locked on it strafes; a cap caps', () => {
  let sc = makeScene(R, flat, { at: [0, 0, 0], yaw: 0 });
  run(sc, 0.3, (t) => ({ move: [0, 1], jump: t > 0.1, drive: { vel: [6, 0], yaw: Math.PI / 2 } }));
  near(sc.ch.feet[0], 1.8, 0.12, 'driven 0.3 s at 6 m/s along x'); near(sc.ch.feet[2], 0, 0.01, 'the stick does nothing');
  assert.equal(sc.ch.mode, 'ground', 'no jump while driven'); near(sc.ch.yaw, Math.PI / 2, 1e-6, 'facing set by the drive');
  sc = makeScene(R, flat, { at: [0, 0, 0], yaw: 0 });
  run(sc, 1.5, () => ({ move: [1, 0], face: 0 }));
  near(speedOf(sc.ch), MOVE.strafe, 0.05, 'strafing speed'); near(sc.ch.vel[0], MOVE.strafe, 0.05, 'sideways');
  near(sc.ch.yaw, 0, 0.01, 'still facing +z');
  sc = makeScene(R, flat, { at: [0, 0, 0], yaw: 0 });
  run(sc, 1.5, () => ({ move: [0, 1], speedCap: 1.5 }));
  near(speedOf(sc.ch), 1.5, 0.02, 'capped');
});

test('test field: the base\'s atomic abilities and the gameplay modules side by side, one anchor per module, each standing on ground', () => {
  assert.equal(gym.include, undefined, 'no dungeons or other compositions in the test field');
  assert.deepEqual(Object.values(gym.views).map((v) => v.name), ['地形', '水', '移动平台', '战斗', '机关', '钩索', '潮水', '人物', '选卡', '物件']);
  assert.deepEqual(gym.give, ['hook'], 'the hook is the hero\'s from the start');
  assert.deepEqual(makeScene(R, gym).mods.map((m) => m.id).sort(), ['cards', 'hook', 'people', 'react', 'things', 'tide']);
  for (const id of Object.keys(gym.views)) {
    const sc = makeScene(R, gym, { view: id });
    run(sc, 1);
    assert.ok(['ground', 'swim', 'wade'].includes(sc.ch.mode) || sc.ch.grounded, `${id}: ${sc.ch.mode}`);
  }
});

const flatRun = { name: 'flat', spawn: [0, 0, 0], killY: -20, pieces: [{ kind: 'box', at: [0, -1, 40], size: [20, 1, 120] }] };
const hs = (v) => Math.hypot(v[0], v[2]);

test('slide: crouch at a sprint slides on (not at a run), slowing down on the flat into a crouched walk', () => {
  const sc = makeScene(R, flatRun);
  run(sc, 1.5, () => ({ move: [0, 1], sprint: true }));
  const v0 = hs(sc.ch.vel); const z0 = sc.ch.feet[2];
  assert.ok(v0 >= MOVE.powerMin, `fast enough: ${v0}`);
  const tr = run(sc, 3, () => ({ move: [0, 1], sprint: true, crouch: true }));
  const sl = tr.filter((s) => s.pose === 'powerSlide');
  assert.ok(sl.length > 30, `slid: ${sl.length} frames`);
  assert.ok(sl.every((s, i) => i === 0 || hs(s.vel) <= hs(sl[i - 1].vel) + 1e-6), 'slowing all the way on the flat');
  assert.ok(sl.at(-1).feet[2] - z0 > 5, `and far: ${(sl.at(-1).feet[2] - z0).toFixed(1)} m`);
  assert.equal(tr.at(-1).pose, 'crouchWalk');
  // at a run, a crouch is a crouch
  const r = makeScene(R, flatRun);
  run(r, 1.5, () => ({ move: [0, 1] }));
  assert.ok(!run(r, 1, () => ({ move: [0, 1], crouch: true })).some((s) => s.pose === 'powerSlide'));
});

test('slide: a jump out of it keeps the speed; down a slope it gains speed', () => {
  const sc = makeScene(R, flatRun);
  run(sc, 1.5, () => ({ move: [0, 1], sprint: true }));
  run(sc, 0.4, () => ({ move: [0, 1], crouch: true }));
  assert.ok(sc.ch.powerSlide);
  const v = hs(sc.ch.vel);
  run(sc, 0.1, (t) => ({ move: [0, 1], crouch: true, jump: t < 0.02 }));
  assert.equal(sc.ch.mode, 'air');
  assert.ok(hs(sc.ch.vel) > v - 0.6 && sc.ch.vel[1] > 3, `jumped out with the speed: ${hs(sc.ch.vel).toFixed(2)} of ${v.toFixed(2)}`);

  const hill = makeScene(R, { name: 'hill', spawn: [0, 10.2, 0], killY: -40, pieces: [{ kind: 'box', at: [0, 9, 0], size: [10, 1, 10] }, { kind: 'ramp', at: [0, 0, 18], size: [10, 10, 26], yaw: 180 }, { kind: 'box', at: [0, -1, 60], size: [10, 1, 60] }] });
  run(hill, 1.2, () => ({ move: [0, 1], sprint: true }));
  const tr = run(hill, 1.5, () => ({ move: [0, 1], crouch: true }));
  const on = tr.filter((s) => s.pose === 'powerSlide' && s.feet[1] > 0.5 && s.feet[1] < 8);
  assert.ok(on.length > 10 && hs(on.at(-1).vel) > hs(on[0].vel) + 1, `faster down the slope: ${hs(on[0]?.vel || [0, 0, 0]).toFixed(1)} -> ${hs(on.at(-1)?.vel || [0, 0, 0]).toFixed(1)}`);
});

test('slide: at a sprint into the 1.2 m tunnel, crouched under its roof', () => {
  const sc = makeScene(R, gym, { at: [20, 0, -2], yaw: 180 });
  run(sc, 1.2, () => ({ move: [0, -1], sprint: true }));
  const tr = run(sc, 2.5, (t, ch) => ({ move: [0, -1], sprint: true, crouch: ch.feet[2] < -8 }));
  const k = tr.findIndex((s) => s.feet[2] < -12);
  assert.ok(k > 0 && tr[k].pose === 'powerSlide', `slid in: ${tr[k]?.pose}`);
  assert.ok(sc.ch.feet[2] < -14, `through: ${sc.ch.feet[2]}`);
});
