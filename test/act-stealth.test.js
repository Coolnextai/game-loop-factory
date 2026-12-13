// Sneaking at night (样板关 SP.7/SP.8, docs/22; P4 P5 P6): guards on watch see in a cone, farther in
// a lamp's light than in the dark and less of a crouching hero; a sprint is heard; a guard that has
// seen the hero shouts and, still on its feet a moment later, raises the alarm for all of them. One
// struck from behind before it knows goes down at once. All played for real in the physics.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';

await R.init();
const LEVEL = (foes, extra = []) => ({
  name: 'yard', spawn: [0, 0, 0], pieces: [
    { kind: 'box', at: [0, -1, 0], size: [80, 1, 80] },
    ...extra,
    ...foes,
  ],
});
const guard = (id, at, yaw, more = {}) => ({ kind: 'foe', id, type: 'skirmisher', at, yaw, ...more });
const go = (x, z, more = {}) => (t, ch) => { const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.3 ? more : { move: [dx / d, dz / d], ...more }; };
const night = (spec, at, yaw = 0) => makeScene(R, spec, { combat: true, phase: 'night', at, yaw });
const foe = (sc, id) => sc.cb.foes.find((f) => f.id === id);

test('in the dark a crouching hero creeps up behind a guard and takes it down with one blow', () => {
  // the guard looks north (+z); the hero comes from the south, behind it
  const sc = night(LEVEL([guard('g', [0, 0, 10], 0)]), [0, 0, 0]);
  run(sc, 4, go(0, 9.2, { crouch: true }));
  assert.equal(foe(sc, 'g').aware, false, 'not seen on the way');
  const tr = run(sc, 1.2, (t) => ({ attack: t < 0.05 }));
  assert.ok(tr.some((s) => s.events.some((e) => e.type === 'takedown' && e.to === 'g')), 'a takedown');
  assert.ok(sc.cb.isDown('g'), 'down with one blow');
  assert.equal(sc.cb.alarm, false, 'no alarm');
});

test('the same walk upright in a lamp\'s light, in front of it: seen, and a moment later the alarm is up for every guard', () => {
  const sc = night(LEVEL([guard('g', [0, 0, 10], 180), guard('far', [25, 0, 25], 0)], [{ kind: 'lantern', at: [0, 0, 4], r: 10 }]), [0, 0, 0]);
  const tr = run(sc, 1.5, go(0, 3));
  assert.ok(tr.some((s) => s.events.some((e) => e.type === 'spotted' && e.by === 'g')), 'spotted');
  const tr2 = run(sc, 3, () => ({ roll: false }));
  assert.ok(tr2.some((s) => s.events.some((e) => e.type === 'alarm')), 'the alarm');
  assert.equal(foe(sc, 'far').aware, true, 'the far guard knows too');
});

test('crouched in the dark at 8 m in front of it, unseen; standing in the light there, seen', () => {
  const dark = night(LEVEL([guard('g', [0, 0, 10], 180)]), [0, 0, 2]);
  run(dark, 3, () => ({ crouch: true }));
  assert.equal(foe(dark, 'g').aware, false);
  assert.ok(foe(dark, 'g').sus < 0.35, 'not even suspicious');
  const lit = night(LEVEL([guard('g', [0, 0, 10], 180)], [{ kind: 'lantern', at: [0, 0, 2], r: 9 }]), [0, 0, 2]);
  run(lit, 3);
  assert.equal(foe(lit, 'g').aware, true);
});

test('sprinting past behind it is heard: it turns and comes to look; by day the same guard is an ordinary foe', () => {
  const sc = night(LEVEL([guard('g', [0, 0, 10], 0)]), [-6, 0, 4], 90);
  const tr = run(sc, 1.2, go(6, 4, { sprint: true }));
  assert.ok(tr.some((s) => s.events.some((e) => e.type === 'suspect' && e.by === 'g')), 'suspicious');
  run(sc, 2.5);
  const g = foe(sc, 'g');
  assert.ok(Math.abs(g.ch.yaw) > 1, `it turned round (yaw ${g.ch.yaw.toFixed(2)})`);
  assert.ok(Math.hypot(g.ch.feet[0], g.ch.feet[2] - 10) > 0.5, 'and came over to look (sense.js: a sprint that close sends it)');
  const day = makeScene(R, LEVEL([guard('g', [0, 0, 10], 0)]), { combat: true, at: [0, 0, 0] });
  assert.equal(foe(day, 'g').watch, false);
});

test('a guard walks its rounds while it knows nothing', () => {
  const sc = night(LEVEL([guard('g', [0, 0, 10], 0, { patrol: [[0, 10], [10, 10]] })]), [-20, 0, -20]);
  run(sc, 6);
  const g = foe(sc, 'g');
  assert.ok(g.ch.feet[0] > 4, `along its round (x ${g.ch.feet[0].toFixed(1)})`);
});

test('the alarm dies down: the hero is away behind a wall, and after a search the guards go back to their rounds', () => {
  const wall = { kind: 'box', at: [0, 0, -6], size: [30, 3, 1] };
  const sc = night(LEVEL([guard('g', [0, 0, 10], 180)], [{ kind: 'lantern', at: [0, 0, 2], r: 9 }, wall]), [0, 0, 2]);
  const tr = run(sc, 3.5);
  assert.ok(tr.some((s) => s.events.some((e) => e.type === 'alarm')), 'the alarm went up');
  // got away (a quick guard would catch a running hero here: this is about what happens after), far off behind the wall
  sc.ch.teleport([-32, 0, -24], 0);
  let calm = false;
  for (let i = 0; i < 60 && !calm; i++) calm = run(sc, 0.5, () => ({ crouch: true })).some((s) => s.events.some((e) => e.type === 'calm'));
  assert.ok(calm, 'it died down');
  assert.equal(sc.cb.alarm, false);
  assert.equal(foe(sc, 'g').aware, false, 'the guard is no longer after the hero');
});

test('a watchdog smells a crouching hero close behind it in the dark that a man does not, and barks: the alarm is up at once', () => {
  // the same creep in the dark, behind each, to 2.5 m: the man knows nothing, the dog barks and all know
  const creep = (type) => {
    const sc = night(LEVEL([guard('d', [0, 0, 6], 0, { type, watch: true }), guard('far', [20, 0, 20], 0, { watch: true })]), [0, 0, 0], 0);
    const heard = []; sc.world.on('bark', (e) => heard.push(e));
    for (let t = 0; t < 3 && Math.hypot(sc.ch.feet[0], sc.ch.feet[2] - 3.5) > 0.3; t += 1 / 60) run(sc, 1 / 60, go(0, 3.5, { crouch: true }));
    run(sc, 1.5, () => ({ crouch: true }));
    return { sc, heard };
  };
  const man = creep('skirmisher');
  assert.equal(man.sc.cb.alarm, false);
  const dog = creep('dog');
  assert.equal(dog.heard[0]?.id, 'd');
  assert.equal(dog.sc.cb.alarm, true);
  assert.equal(foe(dog.sc, 'far').aware, true);
});
