// Gameplay module: the hook (src/act/mods/hook.js). Nothing without the hook;
// with it, anything under the crosshair holds (but a nohook surface), within
// reach: a far edge's face pulls the hero across a gap no jump crosses and up
// a wall no climb gets over; the ground is a dash, a bare wall's face a stop
// against it, a ceiling a pull up under it; what is on the line is held
// instead. Held, it aims; let go, it shoots; at most two ropes in the air.
// Something on the line stops the pull. On the line it lets go at any time with
// its speed: a jump on top flings it far, an attack is the jump attack in
// flight (landing skids it out), hook again goes on to what the crosshair
// holds; a ring in the air is flown past. The hook course in the test field
// (the hero has the hook there from the start) played through; and the dungeon's `hook` link:
// checked, solved as a lock the hook opens, built sealed against the hook and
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
const gym = read('../src/act/levels/gym.json');
const abilities = read('../src/act/abilities.json');
const hookOf = (sc) => sc.mods.find((m) => m.id === 'hook');
const go = (x, z, extra = {}) => (t, ch) => {
  const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz);
  return d < 0.3 ? { ...extra } : { move: [dx / d, dz / d], ...extra };
};
const tap = (aimAt) => (t) => ({ hook: t < 0.05, aimAt });
const aimed = (sc, aimAt) => { run(sc, 1 / 60, () => ({ aimAt })); return hookOf(sc).target(); };

/** Two platforms 1 m high with a gap of g m (the far edge's face at z 10 + g); the hook where the hero stands (or not yet picked up). */
const gapLevel = (g, { hook = true, extra = [] } = {}) => ({
  name: 'gap', spawn: [0, 1, 9], killY: -20,
  pieces: [
    { kind: 'box', at: [0, 0, 0], size: [6, 1, 20] }, { kind: 'box', at: [0, 0, 10 + g + 10], size: [6, 1, 20] },
    { kind: 'key', id: 'hook', at: hook ? [0, 1, 9] : [0, 1, 0], name: '钩索' }, ...extra,
  ],
});
const FACE = (g) => [0, 0.7, 10 + g];

test('hook module: listed; the hero has it from the start in the test field (the level gives it); a level without the hook or a ring has no hook', () => {
  assert.ok(MODS.find((x) => x.id === 'hook'));
  const sc = makeScene(R, gym);
  assert.ok(sc.mods.some((x) => x.id === 'hook'));
  assert.equal(hookOf(sc).readout().has, true, 'from the start, nothing picked up');
  assert.equal(makeScene(R, { name: 'bare', pieces: [{ kind: 'box', at: [0, -1, 0], size: [10, 1, 10] }] }).mods.map((m) => m.id).join(), 'react', 'only the properties and reactions, every scene has them');
  assert.ok(!gym.pieces.some((p) => p.kind === 'hookpoint' || (p.kind === 'key' && p.id === HOOK.item)), 'no hook points, no hook to pick up: anything holds');
});

test('hook: across a 9 m gap no jump crosses, by the far edge\'s face, standing on the far side; without the hook nothing happens', () => {
  assert.ok(9 > abilities.sprintGap + 1);
  const none = makeScene(R, gapLevel(9, { hook: false }), { combat: true });
  run(none, 0.2); run(none, 2, tap(FACE(9)));
  assert.equal(hookOf(none).readout().has, false);
  assert.ok(none.ch.feet[2] < 10, 'still on the near side');

  const sc = makeScene(R, gapLevel(9), { combat: true });
  run(sc, 0.2);
  assert.equal(aimed(sc, FACE(9)).kind, 'ledge');
  const tr = run(sc, 2.5, tap(FACE(9)));
  assert.ok(tr.some((s) => s.mode === 'pull'), 'pulled');
  assert.ok(tr.some((s) => s.pose === 'pull'), 'in the pull pose');
  assert.equal(sc.ch.mode, 'ground');
  assert.ok(sc.ch.feet[2] > 19.3 && Math.abs(sc.ch.feet[1] - 1) < 0.05, `on the far side: ${sc.ch.feet}`);
  const ev = tr.flatMap((s) => s.mods || []);
  assert.deepEqual(ev.map((e) => e.type), ['hook', 'hooked']);
  assert.equal(ev[0].kind, 'ledge'); assert.equal(ev[1].arrived, true);
});

test('hook: up a wall too high to climb, by the face under its top, from its foot', () => {
  const h = 8; assert.ok(h > abilities.climbOnto + 2);
  const sc = makeScene(R, {
    name: 'wall', spawn: [0, 0, 0], killY: -20,
    pieces: [{ kind: 'box', at: [0, -1, 0], size: [20, 1, 40] }, { kind: 'box', at: [0, 0, 6], size: [10, h, 6] }, { kind: 'key', id: 'hook', at: [0, 0, 0] }],
  }, { combat: true });
  run(sc, 1.2, () => ({ move: [0, 1] }));
  run(sc, 2.5, tap([0, h - 0.3, 3]));
  assert.ok(sc.ch.feet[1] > h - 0.05 && sc.ch.mode === 'ground', `on top: ${sc.ch.feet}`);
});

/** A floor; a tall wall ahead (no top in reach), a 3 m block to the right, a slab overhead to the left, a dark wall behind. */
const kinds = () => makeScene(R, {
  name: 'kinds', spawn: [0, 0, 0], killY: -20,
  pieces: [
    { kind: 'box', at: [0, -1, 0], size: [60, 1, 60] }, { kind: 'box', at: [0, 0, 9], size: [10, 20, 6] },
    { kind: 'box', at: [7, 0, 0], size: [4, 3, 4] }, { kind: 'box', at: [-5, 6, 0], size: [4, 0.5, 4] },
    { kind: 'box', at: [0, 0, -6], size: [10, 6, 1], nohook: true }, { kind: 'box', at: [-21, 0, 0], size: [2, 4, 4] },
    { kind: 'key', id: 'hook', at: [0, 0, 0] },
  ],
}, { combat: true });

test('hook: what the crosshair is on decides: ground, a bare wall\'s face, a face under a top, a ceiling; dark surfaces and far ones do not hold', () => {
  const sc = kinds(); run(sc, 0.2);
  assert.equal(aimed(sc, [0, 0, 4]).kind, 'ground');
  assert.equal(aimed(sc, [0, 5, 6]).kind, 'wall');
  assert.equal(aimed(sc, [5, 2.7, 0]).kind, 'ledge');
  assert.equal(aimed(sc, [-5, 6, 0]).kind, 'ceiling');
  const dark = aimed(sc, [0, 2, -5.5]); assert.equal(dark.ok, false); assert.equal(dark.why, 'nohook');
  const far = aimed(sc, [-20, 1, 0]); assert.equal(far.ok, false); assert.equal(far.why, 'far');
  assert.match(hookOf(sc).text(), /太远/);
  // the line through the crosshair, from the view behind: the same as aiming from the chest
  const from = [0, 3, -4]; const at = [0, 5, 6]; const d = [at[0] - from[0], at[1] - from[1], at[2] - from[2]];
  run(sc, 1 / 60, () => ({ aim: { from, dir: d } }));
  assert.equal(hookOf(sc).target().kind, 'wall');
  // something on the line is what it holds
  sc.phys.addBox({ tag: 'solid', id: 'post' }, [0, 0, 2.5], [1, 1.5, 0.1]);
  const t = aimed(sc, [0, 0, 4]);
  assert.ok(t.ok && Math.abs(t.point[2] - 2.4) < 0.05, `the post on the line: ${t.point}`);
  // the view: a green mark where it holds, a grey one where it does not
  const mark = () => hookOf(sc).shapes().find((s) => s.type === 'mark');
  aimed(sc, [0, 5, 6]); assert.equal(mark().ok, true);
  aimed(sc, [0, 2, -5.5]); assert.equal(mark().ok, false);
});

test('hook: the ground is a dash that keeps its speed level; a bare wall stops it there and it drops (a jump just after kicks off); a ceiling pulls it up under', () => {
  const g = kinds(); run(g, 0.2);
  let tr = run(g, 1, tap([0, 0, 4]));
  const off = tr.findIndex((s, i) => i > 0 && tr[i - 1].mode === 'pull' && s.mode !== 'pull');
  assert.ok(off > 0 && Math.abs(tr[off].vel[1]) < 0.01 && Math.hypot(tr[off].vel[0], tr[off].vel[2]) > 8, `off the line level and fast: ${tr[off]?.vel}`);
  assert.ok(Math.max(...tr.map((s) => s.feet[1])) < 0.1, 'along the ground');

  const w = kinds(); run(w, 0.2);
  let pulled = false; let jumped = -1;
  tr = run(w, 1.5, (t, ch) => {
    if (ch.mode === 'pull') pulled = true;
    const j = pulled && ch.mode === 'air' && jumped < 0;
    if (j) jumped = Math.round(t * 60);
    return { hook: t < 0.05, aimAt: [0, 5, 6], jump: j };
  });
  const there = tr.findIndex((s) => s.mods?.some((e) => e.type === 'hooked' && e.end === 'arrived'));
  assert.ok(there > 0, 'there');
  const top = Math.max(...tr.slice(0, there + 1).map((s) => s.feet[1]));
  assert.ok(Math.abs(top - (5 - HOOK.hands)) < 0.3, `up the face to the hands' height: ${top}`);
  assert.ok(jumped > 0 && tr[jumped].vel[1] > 5, `a jump just after kicks off: ${tr[jumped]?.vel}`);
  run(w, 2);
  assert.equal(w.ch.mode, 'ground');

  const c = kinds(); run(c, 0.2);
  tr = run(c, 1, tap([-5, 6, 0]));
  const hi = Math.max(...tr.map((s) => s.feet[1]));
  assert.ok(Math.abs(hi - (6 - HOOK.hands)) < 0.3, `up under the slab: ${hi}`);
  run(c, 2);
  assert.equal(c.ch.mode, 'ground');
});

test('hook: held it aims (nothing is shot); let go, it shoots; a tap shoots at once', () => {
  const sc = makeScene(R, gapLevel(9), { combat: true });
  run(sc, 0.2);
  let tr = run(sc, 0.6, () => ({ hook: true, aimAt: FACE(9) }));
  assert.ok(!tr.some((s) => s.mods?.length), 'nothing shot while held');
  assert.equal(hookOf(sc).readout().aiming, true);
  tr = run(sc, 2.5, () => ({ aimAt: FACE(9) }));
  assert.equal(tr[0].mods?.[0]?.type, 'hook', 'shot on letting go');
  assert.ok(sc.ch.feet[2] > 19.3, 'across');
  // a shot at nothing that holds: a miss, said why
  const m = makeScene(R, gapLevel(9), { combat: true });
  run(m, 0.2);
  tr = run(m, 0.2, tap([0, 6, 40]));
  const miss = tr.flatMap((s) => s.mods || []).find((e) => e.type === 'miss');
  assert.ok(miss && miss.text, 'a miss');
});

test('hook: at most two ropes shot before the feet are back on something; back on the ground, two again', () => {
  // high in the air by a tall wall: a rope, let go, a rope, let go, and the third is refused
  const sc = makeScene(R, {
    name: 'air', spawn: [0, 30, 0], killY: -40,
    pieces: [{ kind: 'box', at: [0, -1, 0], size: [40, 1, 40] }, { kind: 'box', at: [0, 0, 8], size: [20, 40, 2] }, { kind: 'key', id: 'hook', at: [0, 0, -3] }],
  }, { combat: true });
  sc.mx.keys.add(HOOK.item);
  run(sc, 0.1);
  assert.equal(sc.ch.mode, 'air');
  const shots = [];
  for (let k = 0; k < 3; k++) {
    const tr = run(sc, 0.3, (t, ch) => ({ hook: t < 0.02, aimAt: [0, ch.feet[1] + 2, 7] }));
    shots.push(tr.flatMap((s) => s.mods || []).map((e) => e.type + (e.why ? `:${e.why}` : ''))[0]);
    run(sc, 1 / 60, () => ({ crouch: true }));
  }
  assert.deepEqual(shots, ['hook', 'hook', 'miss:air']);
  assert.equal(hookOf(sc).readout().airLeft, 0);
  run(sc, 4);
  assert.equal(sc.ch.mode, 'ground');
  run(sc, 0.1);
  assert.equal(hookOf(sc).readout().airLeft, HOOK.airMax);
});

test('hook: something that comes onto the line stops the pull there, and the hero falls', () => {
  const sc = makeScene(R, gapLevel(9), { combat: true });
  run(sc, 0.2);
  let tr = run(sc, 0.25, tap(FACE(9)));
  assert.equal(sc.ch.mode, 'pull');
  // a wall across the gap, under way
  sc.phys.addBox({ tag: 'solid', id: 'in-the-way' }, [0, -2, 15], [3, 4, 0.3]);
  tr = tr.concat(run(sc, 2.5));
  const ev = tr.flatMap((s) => s.mods || []).find((e) => e.type === 'hooked');
  assert.ok(ev, 'the pull ended');
  assert.equal(ev.arrived, false);
  assert.ok(sc.ch.feet[2] < 15, `not across: ${sc.ch.feet}`);
});

const speedOf = (v) => Math.hypot(v[0], v[2]);

test('hook: let go on the line (crouch) keeps all the speed; a jump on the line flings the hero past where it held', () => {
  const sc = makeScene(R, gapLevel(9), { combat: true });
  run(sc, 0.2); run(sc, 0.4, tap(FACE(9)));
  assert.equal(sc.ch.mode, 'pull');
  const v = speedOf(sc.ch.vel);
  assert.ok(v > 15, `fast on the line: ${v}`);
  run(sc, 1 / 60, () => ({ crouch: true }));
  assert.equal(sc.ch.mode, 'air'); assert.equal(sc.ch.pullEnd, 'released');
  assert.ok(speedOf(sc.ch.vel) > v - 0.5, `the speed kept: ${speedOf(sc.ch.vel)}`);

  // a jump on the line, past the middle of the gap: a jump on top of the speed, landing well past the pole
  const j = makeScene(R, gapLevel(9), { combat: true });
  run(j, 0.2);
  const tr = run(j, 3, (t, ch) => ({ hook: t < 0.05, aimAt: FACE(9), jump: ch.mode === 'pull' && ch.feet[2] > 15 }));
  const off = tr.findIndex((s) => s.mode === 'air');
  assert.ok(off > 0 && tr[off].vel[1] > 5 && speedOf(tr[off].vel) > 15, `jumped off the line with the speed: ${tr[off]?.vel}`);
  assert.equal(j.ch.mode, 'ground');
  assert.ok(j.ch.feet[2] > 24 && Math.abs(j.ch.feet[1] - 1) < 0.05, `flung well past the edge (an arrival stops by it): ${j.ch.feet}`);
});

test('hook: a jump just after letting go still counts; an attack on the line is the jump attack in flight, and landing skids out', () => {
  const sc = makeScene(R, gapLevel(9), { combat: true });
  run(sc, 0.2); run(sc, 0.4, tap(FACE(9)));
  run(sc, 1 / 60, () => ({ crouch: true }));
  run(sc, 0.05);
  run(sc, 1 / 60, () => ({ jump: true }));
  assert.ok(sc.ch.vel[1] > 5 && sc.ch.jumping, `jumped: ${sc.ch.vel}`);

  // a ring low over one long floor: the line runs low over it, so the blow lands soon
  const a = makeScene(R, {
    name: 'floor', spawn: [0, 1, 4], killY: -20,
    pieces: [{ kind: 'box', at: [0, 0, 0], size: [6, 1, 80] }, { kind: 'ring', id: 'low', at: [0, 3.6, 17] }, { kind: 'key', id: 'hook', at: [0, 1, 4] }],
  }, { combat: true });
  run(a, 0.2);
  const acts = [];
  const tr = run(a, 2.5, (t, ch) => { acts.push(a.cb.hero.act?.spec?.air ? 'air-blow' : a.cb.hero.act?.kind || '-'); return { hook: t < 0.05, aimAt: [0, 3.6, 17], attack: ch.mode === 'pull' && ch.feet[2] > 8 }; });
  const off = tr.findIndex((s, i) => i > 0 && tr[i - 1].mode === 'pull' && s.mode === 'air');
  assert.ok(off > 0, 'off the line');
  assert.equal(acts[off + 1], 'air-blow', 'the jump attack');
  const flying = tr.slice(off, off + 15);
  assert.ok(flying.every((s) => s.mode !== 'air' || speedOf(s.vel) > 12), 'the speed kept through the blow');
  // landed still in the blow: it skids out, not a dead stop
  const land = tr.findIndex((s, i) => i > off && s.mode === 'ground');
  assert.ok(land > 0, 'landed');
  assert.equal(acts[land + 1], 'air-blow', 'still in the blow');
  assert.ok(speedOf(tr[land + 3].vel) > 4, `skidding: ${speedOf(tr[land + 3].vel)}`);
  assert.ok(speedOf(tr[tr.length - 1].vel) < 0.1, 'and stopped');
});

test('hook: hook again on the line goes on to what the crosshair holds; a ring in the air is flown past with the speed', () => {
  const lv = {
    name: 'chain', spawn: [0, 8, 35.5], killY: -20,
    pieces: [
      { kind: 'box', at: [0, 0, 33.5], size: [16, 8, 7] }, { kind: 'box', at: [0, 6, 64], size: [16, 2, 20] },
      { kind: 'ring', id: 'air', at: [0, 12.5, 46] }, { kind: 'key', id: 'hook', at: [0, 8, 35.5] },
    ],
  };
  const RING = [0, 12.5, 46]; const FAR = [0, 7.7, 54];
  const sc = makeScene(R, lv, { combat: true });
  run(sc, 0.2);
  assert.equal(aimed(sc, FAR).why, 'far', 'the far edge is out of reach from here');
  assert.equal(aimed(sc, RING).kind, 'ring');
  let again = false;
  const tr = run(sc, 3, (t, ch) => {
    const go2 = !again && ch.mode === 'pull' && hookOf(sc).target()?.ok && hookOf(sc).target().kind === 'ledge';
    if (go2) again = true;
    return { hook: t < 0.05 || go2, aimAt: t < 0.1 ? RING : FAR };
  });
  assert.ok(again, 'the far edge came into reach on the line');
  const ev = tr.flatMap((s) => s.mods || []);
  assert.deepEqual(ev.filter((e) => e.type === 'hook').map((e) => e.kind), ['ring', 'ledge']);
  assert.ok(sc.ch.feet[2] > 54 && sc.ch.feet[2] < 58 && Math.abs(sc.ch.feet[1] - 8) < 0.05, `on the far edge: ${sc.ch.feet}`);

  // the ring alone: flown past, with the speed, and across
  const fl = makeScene(R, lv, { combat: true });
  run(fl, 0.2);
  const t2 = run(fl, 3, tap(RING));
  const past = t2.find((s, i) => i > 0 && t2[i - 1].mode === 'pull' && s.mode === 'air');
  assert.ok(past && speedOf(past.vel) > 15, `past the ring fast: ${past?.vel}`);
  assert.ok(fl.ch.feet[2] > 55 && Math.abs(fl.ch.feet[1] - 8) < 0.05, `across: ${fl.ch.feet}`);
});

test('hook course (test field): the heights keep the ability table: the gap and the wall only with the hook, the wide gap only by the ring', () => {
  const gap = 61 - 52; const wall = 8;
  assert.ok(gap > abilities.sprintGap + 1 && gap <= abilities.hookGap - 2, 'the gap');
  assert.ok(wall > abilities.climbOnto + 2 && wall <= abilities.hookUp - 2, 'the wall');
  // from the wall's edge the far edge is out of the hook's reach: the ring in the air is the way
  const far = 98; const edge = 81; const ring = gym.pieces.find((p) => p.id === 'h-air').at;
  assert.ok(Math.hypot(far - edge, 8 + HOOK.chest - 7.7) > HOOK.reach + 1, 'the far edge out of reach');
  assert.ok(far - edge > abilities.hookGap + 2, 'the wide gap');
  assert.ok(Math.hypot(ring[2] - edge, ring[1] - 8 - HOOK.chest) < HOOK.reach - 2, 'the ring in reach');
  // and the dark wall at the start does not hold
  const sc = makeScene(R, gym, { view: 'hook' }); run(sc, 0.1);
  assert.equal(aimed(sc, [7, 3, 46]).why, 'nohook');
  // nor do the mechanisms' walls and doors: their locks are not gone round with the hook
  const mx = makeScene(R, gym, { at: [56, 0, 0], yaw: -90 }); run(mx, 0.1);
  assert.equal(aimed(mx, [52.4, 4.7, 0]).why, 'nohook');
});

test('hook course (test field): played through: no jump across (back where it fell from); across the gap, up the wall, by the ring over the wide gap', () => {
  const sc = makeScene(R, gym, { view: 'hook', combat: true });
  run(sc, 2.5, (t, ch) => ({ move: [0, 1], sprint: true, jump: ch.feet[2] > 51.5 }));
  run(sc, 2.5);
  assert.ok(sc.ch.feet[2] < 52 && sc.ch.feet[1] > -0.1, `back on the near side: ${sc.ch.feet}`);
  run(sc, 4, go(0, 50.5));
  run(sc, 2.5, tap([0, -0.3, 61]));
  assert.ok(sc.ch.feet[2] > 61.5 && sc.ch.feet[1] > -0.1, `across: ${sc.ch.feet}`);
  run(sc, 4, go(0, 71));
  run(sc, 2.5, tap([0, 7.7, 74]));
  assert.ok(sc.ch.feet[1] > 7.9, `on the wall: ${sc.ch.feet}`);
  run(sc, 2.5, go(0, 80));
  // the wide gap: the ring in the air flings the hero across
  run(sc, 3, tap([0, 12.5, 90]));
  assert.ok(sc.ch.feet[2] > 98 && sc.ch.feet[1] > 7.9, `across the wide gap: ${sc.ch.feet}`);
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
  assert.ok(!level.pieces.some((x) => x.kind === 'hookpoint'), 'no hook points: it holds the edges');
  const sc = makeScene(R, level, { combat: true });
  const r = playPlan(sc, geo, s.plan);
  assert.ok(r.ok, JSON.stringify(r.steps));
});

test('dungeon with the hook: sealed against it (dark walls, lintels, doors; walls higher than a fling goes, at any moment off the line); without it, as before', () => {
  const keyed = hookDungeon({
    rooms: [...hookDungeon().rooms, { id: 'k', at: [1, 0], items: [{ kind: 'key', id: 'k1' }] }, { id: 'd', at: [1, 1] }],
    links: [...hookDungeon().links, { a: 'a', b: 'k', via: 'open' }, { a: 'a', b: 'd', via: 'key', key: 'k1' }],
  });
  const { level } = buildDungeon(keyed);
  const boxes = level.pieces.filter((x) => x.kind === 'box' && !x.tag);
  assert.ok(boxes.length > 10 && boxes.every((x) => x.nohook), 'every wall and lintel is dark');
  const tops = boxes.map((x) => x.at[1] + x.size[1]);
  assert.ok(Math.min(...tops) >= 7 + 18 - 1e-6, `walls 18 m over the highest floor: ${Math.min(...tops)}`);
  const door = level.pieces.find((x) => x.kind === 'door');
  assert.equal(door.nohook, true);
  // over the door: a lintel from its top up
  const lintel = boxes.find((x) => Math.abs(x.at[1] - 5) < 1e-6 && Math.abs(x.at[0] - door.at[0]) < 0.1 && Math.abs(x.at[2] - door.at[2]) < 0.1);
  assert.ok(lintel, 'a lintel over the door');
  const plain = buildDungeon({ id: 'p', start: 'a', goal: 'b', rooms: [{ id: 'a', at: [0, 0] }, { id: 'b', at: [0, 1] }], links: [{ a: 'a', b: 'b', via: 'open' }] }).level;
  assert.ok(plain.pieces.every((x) => !x.nohook), 'no hook, nothing dark');

  // the walls stand higher than a fling: hooking the face under the highest edge the hook is
  // allowed to go up and jumping off the line at any moment, the head stays under them
  const h = 13.6; let best = 0;
  for (let at = 0.1; at < 1.35; at += 0.1) {
    const sc = makeScene(R, { name: 'fling', spawn: [0, 0, 0], killY: -20, pieces: [{ kind: 'box', at: [0, -1, 0], size: [30, 1, 30] }, { kind: 'box', at: [0, 0, 6], size: [10, h, 6] }, { kind: 'key', id: 'hook', at: [0, 0, 0] }] }, { combat: true });
    run(sc, 0.3, () => ({ move: [0, 1] }));
    const tr = run(sc, 3, (t, ch) => ({ hook: t < 0.05, aimAt: [0, h - 0.3, 3], jump: t > at && ch.mode === 'pull' }));
    best = Math.max(best, ...tr.map((x) => x.feet[1]));
  }
  assert.ok(best + 1.8 < h + 18 - 2.5, `the highest a fling gets the head: ${(best + 1.8).toFixed(1)} m (the walls: ${h + 18} m)`);
});

test('dungeon with the hook: a drop is gone up by hooking (the solver knows; a crate ledge too)', () => {
  const spec = {
    id: 'dr', start: 's', goal: 'g',
    rooms: [{ id: 's', at: [0, 0] }, { id: 'd', at: [0, 1], floor: -8, items: [{ kind: 'hook' }] }, { id: 'g', at: [0, 2] }],
    links: [{ a: 's', b: 'd', via: 'drop' }, { a: 'd', b: 'g', via: 'drop' }],
  };
  const s = solveDungeon(spec);
  assert.ok(s.ok, s.problems.join('; '));
  assert.deepEqual(s.plan.map((x) => x.do), ['go', 'take', 'go']);
  const without = solveDungeon({ ...spec, rooms: spec.rooms.map((r) => ({ ...r, items: [] })) });
  assert.equal(without.ok, false);
});

test('hook: shot from a slide, the slide\'s speed comes onto the line', () => {
  const sc = makeScene(R, { name: 'slide', spawn: [0, 0, 0], killY: -20, pieces: [{ kind: 'box', at: [0, -1, 40], size: [20, 1, 120] }, { kind: 'box', at: [0, 0, 24], size: [20, 3, 4] }, { kind: 'key', id: 'hook', at: [0, 0, 0] }] }, { combat: true });
  run(sc, 1.5, () => ({ move: [0, 1], sprint: true }));
  run(sc, 0.2, () => ({ move: [0, 1], crouch: true }));
  assert.ok(sc.ch.powerSlide, 'sliding');
  const v = Math.hypot(sc.ch.vel[0], sc.ch.vel[2]);
  const tr = run(sc, 0.4, (t) => ({ move: [0, 1], crouch: true, hook: t < 0.02, aimAt: [0, 2.7, 22] }));
  const first = tr.find((s) => s.mode === 'pull');
  assert.ok(first, 'on the line');
  assert.ok(Math.hypot(first.vel[0], first.vel[1], first.vel[2]) > v - 1.5, `the slide's speed along: ${first.vel} (slid at ${v.toFixed(1)})`);
});
