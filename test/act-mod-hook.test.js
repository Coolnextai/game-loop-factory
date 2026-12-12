// Gameplay module: the hook (src/act/mods/hook.js). Nothing without the hook;
// with it, a hook point in reach and in view pulls the hero across a gap no
// jump crosses and up a wall no climb gets over; out of reach, behind a wall
// or behind the player's back it is not picked; something on the line stops
// the pull. The module's level (levels/mod-hook.json) played through; and the
// dungeon's `hook` link: checked, solved as a lock the hook opens, built and
// played by the headless player.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { HOOK } from '../src/act/mods/hook.js';
import { MODS } from '../src/act/mods/index.js';
import { checkDungeon, solveDungeon, buildDungeon } from '../src/act/dungeon.js';
import { playPlan } from '../src/act/dungeonbot.js';

await R.init();
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const lvl = read('../src/act/levels/mod-hook.json');
const abilities = read('../src/act/abilities.json');
const hookOf = (sc) => sc.mods.find((m) => m.id === 'hook');
const go = (x, z, extra = {}) => (t, ch) => {
  const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz);
  return d < 0.3 ? { ...extra } : { move: [dx / d, dz / d], ...extra };
};
const press = (aimYaw = 0) => (t) => ({ hook: t < 0.05, aimYaw });

/** Two platforms 1 m high with a gap of g m; a hook point on the far edge; the hook where the hero stands (or not). */
const gapLevel = (g, { hook = true, extra = [] } = {}) => ({
  name: 'gap', spawn: [0, 1, 9], killY: -20,
  pieces: [
    { kind: 'box', at: [0, 0, 0], size: [6, 1, 20] }, { kind: 'box', at: [0, 0, 10 + g + 10], size: [6, 1, 20] },
    { kind: 'hookpoint', id: 'far', at: [0, 1, 10 + g] },
    ...(hook ? [{ kind: 'key', id: 'hook', at: [0, 1, 9], name: '钩索' }] : []), ...extra,
  ],
});

test('hook module: listed with its own level, used only by a level with hook points; the test field has none', () => {
  const m = MODS.find((x) => x.id === 'hook');
  assert.ok(m && m.level === 'mod-hook');
  assert.equal(makeScene(R, read('../src/act/levels/gym.json')).mods.length, 0);
  assert.deepEqual(makeScene(R, lvl).mods.map((x) => x.id), ['hook']);
});

test('hook: across a 9 m gap no jump crosses, pulled over and standing on the far side; without the hook nothing happens', () => {
  assert.ok(9 > abilities.sprintGap + 1);
  const none = makeScene(R, gapLevel(9, { hook: false }), { combat: true });
  run(none, 0.2); run(none, 2, press());
  assert.equal(hookOf(none).readout().has, false);
  assert.ok(none.ch.feet[2] < 10, 'still on the near side');

  const sc = makeScene(R, gapLevel(9), { combat: true });
  run(sc, 0.2);
  assert.equal(hookOf(sc).readout().target, 'far');
  const tr = run(sc, 2.5, press());
  assert.ok(tr.some((s) => s.mode === 'pull'), 'pulled');
  assert.ok(tr.some((s) => s.pose === 'pull'), 'in the pull pose');
  assert.equal(sc.ch.mode, 'ground');
  assert.ok(sc.ch.feet[2] > 19.3 && Math.abs(sc.ch.feet[1] - 1) < 0.05, `on the far side: ${sc.ch.feet}`);
  const ev = tr.flatMap((s) => s.mods || []);
  assert.deepEqual(ev.map((e) => e.type), ['hook', 'hooked']);
  assert.equal(ev[1].arrived, true);
});

test('hook: up a wall too high to climb, from its foot', () => {
  const h = 8; assert.ok(h > abilities.climbOnto + 2);
  const sc = makeScene(R, {
    name: 'wall', spawn: [0, 0, 0], killY: -20,
    pieces: [{ kind: 'box', at: [0, -1, 0], size: [20, 1, 40] }, { kind: 'box', at: [0, 0, 6], size: [10, h, 6] }, { kind: 'hookpoint', at: [0, h, 3] }, { kind: 'key', id: 'hook', at: [0, 0, 0] }],
  }, { combat: true });
  run(sc, 1.2, () => ({ move: [0, 1] }));
  run(sc, 2.5, press());
  assert.ok(sc.ch.feet[1] > h - 0.05 && sc.ch.mode === 'ground', `on top: ${sc.ch.feet}`);
});

test('hook: not picked standing by its pole (already there)', () => {
  const sc = makeScene(R, gapLevel(9), { combat: true });
  run(sc, 0.2); run(sc, 2.5, press());
  assert.ok(sc.ch.feet[2] > 19);
  run(sc, 0.3, () => ({ aimYaw: Math.PI }));
  assert.equal(hookOf(sc).readout().target, null);
});

test('hook: not picked out of reach, behind a wall, or behind the player\'s back', () => {
  const far = makeScene(R, gapLevel(abilities.hookGap + 1));
  run(far, 0.2);
  assert.equal(hookOf(far).readout().target, null, 'out of reach');
  const walled = makeScene(R, gapLevel(9, { extra: [{ kind: 'box', at: [0, 1, 14], size: [6, 4, 0.5] }] }));
  run(walled, 0.2);
  assert.equal(hookOf(walled).readout().target, null, 'a wall on the line');
  const back = makeScene(R, gapLevel(9));
  run(back, 0.2, () => ({ aimYaw: Math.PI }));
  assert.equal(hookOf(back).readout().target, null, 'looking the other way');
  run(back, 0.2, () => ({ aimYaw: 0.6 }));
  assert.equal(hookOf(back).readout().target, 'far', 'within the cone either side');
});

test('hook: something that comes onto the line stops the pull there, and the hero falls', () => {
  const sc = makeScene(R, gapLevel(9), { combat: true });
  run(sc, 0.2);
  let tr = run(sc, 0.25, press());
  assert.equal(sc.ch.mode, 'pull');
  // a wall across the gap, under way
  sc.phys.addBox({ tag: 'solid', id: 'in-the-way' }, [0, -2, 15], [3, 4, 0.3]);
  tr = tr.concat(run(sc, 2.5));
  const ev = tr.flatMap((s) => s.mods || []).find((e) => e.type === 'hooked');
  assert.ok(ev, 'the pull ended');
  assert.equal(ev.arrived, false);
  assert.ok(ev.text);
  assert.ok(sc.ch.feet[2] < 15, `not across: ${sc.ch.feet}`);
});

test('hook level: the heights keep the ability table: the gap and the wall only with the hook', () => {
  const gap = 17 - 8; const wall = 8;
  assert.ok(gap > abilities.sprintGap + 1 && gap <= abilities.hookGap - 2, 'the gap');
  assert.ok(wall > abilities.climbOnto + 2 && wall <= abilities.hookUp - 2, 'the wall');
});

test('hook level: played through: no jump across; the hook down the side path; across the gap, up the wall, the goal', () => {
  const sc = makeScene(R, lvl, { combat: true });
  run(sc, 2.5, (t, ch) => ({ move: [0, 1], sprint: true, jump: ch.feet[2] > 7.5 }));
  run(sc, 1.5);
  assert.ok(sc.ch.feet[2] < 8 && sc.ch.feet[1] > -0.1, `back on the near side: ${sc.ch.feet}`);
  run(sc, 4, go(0, -1)); run(sc, 6, go(-23, 0));
  assert.ok(sc.mx.keys.has(HOOK.item), 'the hook');
  run(sc, 3, go(-7, 0)); run(sc, 4, go(0, 6.5));
  run(sc, 2.5, press());
  assert.ok(sc.ch.feet[2] > 17.5 && sc.ch.feet[1] > -0.1, `across: ${sc.ch.feet}`);
  run(sc, 4, go(0, 27));
  run(sc, 2.5, press());
  assert.ok(sc.ch.feet[1] > 7.9, `on the wall: ${sc.ch.feet}`);
  run(sc, 2, go(0, 34));
  assert.equal(sc.mx.readout().goal, true);
});

const hookDungeon = (extra = {}) => ({
  id: 'hk', name: '钩索试验', start: 'a', goal: 'c',
  rooms: [{ id: 'a', at: [0, 0], size: [1, 2] }, { id: 's', at: [-1, 0], items: [{ kind: 'hook' }] }, { id: 'b', at: [0, 2] }, { id: 'c', at: [0, 3], floor: 7 }],
  links: [{ a: 'a', b: 's', via: 'open' }, { a: 'a', b: 'b', via: 'hook', width: 8 }, { a: 'b', b: 'c', via: 'hook' }],
  ...extra,
});

test('dungeon hook link: checked against the table: jumpable pits, climbable walls, a missing hook and a shallow room are refused', () => {
  assert.deepEqual(checkDungeon(hookDungeon()).problems, []);
  const p = (spec) => checkDungeon(spec).problems.join(' | ');
  assert.match(p(hookDungeon({ links: [{ a: 'a', b: 's', via: 'open' }, { a: 'a', b: 'b', via: 'hook', width: 5 }, { a: 'b', b: 'c', via: 'hook' }] })), /narrower can be jumped/);
  assert.match(p(hookDungeon({ rooms: [{ id: 'a', at: [0, 0], size: [1, 2] }, { id: 's', at: [-1, 0], items: [{ kind: 'hook' }] }, { id: 'b', at: [0, 2] }, { id: 'c', at: [0, 3], floor: 2 }] })), /hook wall is more than/);
  assert.match(p(hookDungeon({ rooms: [{ id: 'a', at: [0, 0], size: [1, 2] }, { id: 's', at: [-1, 0] }, { id: 'b', at: [0, 2] }, { id: 'c', at: [0, 3], floor: 7 }] })), /needs the hook/);
  assert.match(p(hookDungeon({ rooms: [{ id: 'a', at: [0, 1] }, { id: 's', at: [-1, 1], items: [{ kind: 'hook' }] }, { id: 'b', at: [0, 2] }, { id: 'c', at: [0, 3], floor: 7 }] })), /2 cells deep/);
});

test('dungeon hook link: solved as a lock the hook opens (taken first, never bypassed); built and played with the hook', () => {
  const s = solveDungeon(hookDungeon());
  assert.ok(s.ok, s.problems.join('; '));
  assert.deepEqual(s.plan.map((x) => x.do), ['go', 'take', 'go', 'go', 'go']);
  assert.equal(s.plan[1].id, 'hook');
  assert.deepEqual(s.bypassed, []);
  const { level, geo } = buildDungeon(hookDungeon());
  assert.equal(level.pieces.filter((x) => x.kind === 'hookpoint').length, 3);
  const sc = makeScene(R, level, { combat: true });
  const r = playPlan(sc, geo, s.plan);
  assert.ok(r.ok, JSON.stringify(r.steps));
});
