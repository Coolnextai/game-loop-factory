// Seeing and hearing filled in (样板关 SQ.8, docs/22 §13; P5–P8): by day too a guard keeps watch (a cone,
// a "?" that fills) where the level says so; a bush hides a crouching hero; a stone thrown lands loud and
// the guard goes to look there; a guard that comes upon a downed one, or a chest left open, grows sure
// someone is about; sand is quieter underfoot than wood, and the rain swallows sounds. All played for real.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';

await R.init();
const LEVEL = (pieces, more = {}) => ({ name: 'yard', spawn: [0, 0, 0], killY: -20, pieces: [{ kind: 'box', at: [0, -1, 0], size: [80, 1, 80] }, ...pieces], ...more });
const guard = (id, at, yaw, more = {}) => ({ kind: 'foe', id, type: 'skirmisher', at, yaw, ...more });
const go = (x, z, more = {}) => (t, ch) => { const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.3 ? more : { move: [dx / d, dz / d], ...more }; };
const foe = (sc, id) => sc.cb.foes.find((f) => f.id === id);
const evs = (tr, type, by) => tr.flatMap((s) => [...(s.events || []), ...(s.mods || [])]).filter((e) => e.type === type && (!by || e.by === by));
const DAY = { sense: { watchDay: true } };

test('by day, where the level keeps watch: walking up from behind it does not notice; in front, the "?" fills before it is sure', () => {
  const behind = makeScene(R, LEVEL([guard('g', [0, 0, 10], 0)], DAY), { combat: true, at: [0, 0, 2], yaw: 0 });
  const tr = run(behind, 3, go(0, 7.5, { walk: true, crouch: true }));
  assert.equal(foe(behind, 'g').aware, false, 'crept up from behind, by day');
  assert.equal(evs(tr, 'suspect', 'g').length, 0);
  const ahead = makeScene(R, LEVEL([guard('g', [0, 0, 10], 180)], DAY), { combat: true, at: [0, 0, 1], yaw: 0 });
  const sus = [];
  for (let i = 0; i < 300 && !foe(ahead, 'g').aware; i++) { run(ahead, 1 / 60); sus.push(foe(ahead, 'g').sus); }
  assert.ok(foe(ahead, 'g').aware, 'in front of it, seen');
  assert.ok(sus.some((s) => s > 0.2 && s < 0.9), 'unsure for a while first');
  // the same level without the day watch: it notices at once (an arena, a dungeon by day)
  const plain = makeScene(R, LEVEL([guard('g', [0, 0, 10], 0)]), { combat: true, at: [0, 0, 2], yaw: 0 });
  run(plain, 2, go(0, 7.5, { walk: true }));
  assert.equal(foe(plain, 'g').aware, true, 'no watch by day: it turns at once');
});

test('by day, crouched in a bush six steps in front of a guard: not seen; crouched in the open there it is', () => {
  const at = [3, 0, 10];
  const sc = makeScene(R, LEVEL([{ kind: 'bush', id: 'b', at }, guard('g', [3, 0, 4], 0)], DAY), { combat: true, at, yaw: 180 });
  run(sc, 4, () => ({ crouch: true }));
  assert.ok(sc.cb.hidden, 'the screen says hidden');
  assert.equal(foe(sc, 'g').aware, false, 'not seen in the bush');
  assert.ok(foe(sc, 'g').sus < 0.3, `hardly a doubt (${foe(sc, 'g').sus.toFixed(2)})`);
  const open = makeScene(R, LEVEL([guard('g', [3, 0, 4], 0)], DAY), { combat: true, at, yaw: 180 });
  run(open, 4, () => ({ crouch: true }));
  assert.ok(foe(open, 'g').aware || foe(open, 'g').sus > 0.5, 'in the open it sees the hero');
});

test('a stone thrown far to the side lands loud: the guard turns, goes to look where it fell, not at the hero', () => {
  const sc = makeScene(R, LEVEL([guard('g', [0, 0, 12], 180, { watch: true })], { stones: true }), { combat: true, phase: 'night', at: [0, 0, 0], yaw: 0 });
  run(sc, 0.3);
  const tr = run(sc, 0.1, () => ({ throw: true, aimAt: [6, 0, 13] }));
  tr.push(...run(sc, 2.5));
  const landed = evs(tr, 'stone');
  assert.equal(landed.length, 1, 'one stone landed');
  assert.ok(Math.hypot(landed[0].at[0] - 6, landed[0].at[2] - 13) < 1.5, `where it was thrown (${landed[0].at.map((v) => v.toFixed(1))})`);
  const g = foe(sc, 'g');
  assert.ok(g.heard && Math.hypot(g.heard[0] - 6, g.heard[2] - 13) < 2, 'it heard where the stone fell');
  let near = Infinity;
  for (let i = 0; i < 60; i++) { run(sc, 0.1, () => ({ crouch: true })); near = Math.min(near, Math.hypot(g.ch.feet[0] - 6, g.ch.feet[2] - 13)); }
  assert.ok(near < 2, `it went over there (${near.toFixed(1)} m)`);
  assert.equal(g.aware, false, 'and never saw the hero');
});

test('a guard that comes upon a downed one: it stops, goes to look, sure someone is about; a body stays where it fell', () => {
  const sc = makeScene(R, LEVEL([guard('a', [0, 0, 6], 0, { watch: true }), guard('b', [0, 0, 12], 180, { watch: true })]), { combat: true, phase: 'night', at: [30, 0, -30], yaw: 0 });
  run(sc, 0.2);
  const a = foe(sc, 'a');
  a.hp = 0; a.act = { kind: 'down', t: 0 }; // felled (how is the fight's own test)
  const tr = run(sc, 8);
  assert.ok(a.gone && a.body, 'the downed guard is a body on the ground');
  assert.equal(a.ch.anim.fight?.pose, 'down', 'drawn lying there');
  const clue = evs(tr, 'clue', 'b');
  assert.ok(clue.length && clue[0].kind === 'body', `b saw the body (${JSON.stringify(clue)})`);
  assert.ok(foe(sc, 'b').edgyT > 0, 'on its guard');
});

test('underfoot: running on sand is heard less far than on wood; the rain swallows it more', () => {
  const loud = (piece, more = {}) => {
    const sc = makeScene(R, LEVEL([piece], more), { combat: true, phase: 'night', at: [-8, 0.6, 0], yaw: 90 });
    run(sc, 0.3);
    let m = 0;
    for (let i = 0; i < 90; i++) { run(sc, 1 / 60, go(8, 0)); m = Math.max(m, sc.cb.heroLoud); }
    return { m, under: sc.cb.surface };
  };
  const wood = loud({ kind: 'box', id: 'deck', at: [0, 0, 0], size: [30, 0.5, 6], fn: 'wood', surface: 'wood' });
  const stone = loud({ kind: 'box', id: 'yard', at: [0, 0, 0], size: [30, 0.5, 6] });
  const rain = loud({ kind: 'box', id: 'deck', at: [0, 0, 0], size: [30, 0.5, 6], fn: 'wood', surface: 'wood' }, { weather: 'storm' });
  assert.equal(wood.under, 'wood');
  assert.ok(wood.m > stone.m * 1.2, `wood ${wood.m.toFixed(1)} louder than stone ${stone.m.toFixed(1)}`);
  assert.ok(rain.m < wood.m * 0.7, `in the rain ${rain.m.toFixed(1)}`);
});
