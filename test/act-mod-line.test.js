// Holding the line (mods/line.js, SG.1), played for real on a made-up level (a well at the end of one way through
// a yard; no game's data): foes given a way walk it to the kept thing and gnaw it, and the night is lost when it
// is gone, with the gold it began with; a thing that blocks stops a walker but not a flier; a thing that shoots
// brings foes down and their worth is paid, but not through a shield's front; fire burns what fears it and draws
// what seeks it; a ball that grows breaks on what it runs into, as hard as it is big; F at a post opens the choice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { checkLine } from '../src/act/mods/line.js';
import { buildLevel } from '../src/act/level.js';

await R.init();
const ball = { name: '滚球', frame: 'made', move: 'roll', collider: { radius: 0.4, height: 0.8, crouch: 0.8 }, parts: [{ shape: 'ball', size: [0.8], at: [0, 0.4, 0] }] };
const builds = [
  { id: 'bow', name: '弓台', cost: 30, hp: 10, shoots: { r: 14, every: 0.6, dmg: 1 } },
  { id: 'fire', name: '火堆', cost: 20, hp: 10, fire: { r: 4, dps: 2, lure: 16 } },
  { id: 'wall', name: '矮墙', cost: 10, hp: 6, blocks: 1.6 },
];
const KINDS = {
  walker: { base: 'dog', name: '走的', hp: 3, speed: 3, notice: 0, gnaw: 2, worth: 5 },
  flier: { base: 'dog', name: '飞的', hp: 3, speed: 5, notice: 0, flies: true },
  shelled: { base: 'dog', name: '带壳的', hp: 3, speed: 2, notice: 0, shield: true },
  moth: { base: 'dog', name: '扑火的', hp: 2, speed: 3, notice: 0, flies: true, seeks: 'fire', fears: 'fire' },
  roller: { base: 'dog', name: '滚的', body: 'ball', hp: 4, speed: 3, notice: 0, grows: 0.1, bursts: 2 },
};
function yard(foes, { posts = [], gold = 100, hp = 10 } = {}) {
  return {
    name: 'yard', spawn: [30, 0, 0], start: { gold },
    bodies: { ball }, foeKinds: KINDS,
    line: { guard: { name: '水井', at: [0, -20], hp, r: 2 }, lanes: [{ id: 'a', path: [[0, 10], [0, -16]] }], builds },
    pieces: [{ kind: 'box', id: 'floor', at: [0, -0.5, 0], size: [90, 1, 90] },
      ...posts.map((p) => ({ kind: 'post', id: p.id, at: [p.at[0], 0, p.at[1]] })),
      ...foes.map((f, i) => ({ kind: 'foe', id: `${f}-${i}`, type: f, at: [0, 0, 20 + i * 2], lane: 'a', watch: false }))],
  };
}
const scene = (spec) => makeScene(R, spec, { combat: true });
const lineOf = (sc) => sc.mods.find((m) => m.id === 'line');
const foe = (sc, id) => sc.cb.foes.find((f) => f.id === id);

test('a caught creature can have health left but cannot absorb a tower shot or count as an active boss', () => {
  const s = yard([], { posts: [{ id: 'tower', at: [0, 0] }] });
  s.spawn = [2, 0, 2];
  s.waves = { at: [0, 0], r: 20 };
  s.items = [{ id: 'tame', name: '团子', kind: 'material', stack: 5 }];
  s.foeKinds = { ...s.foeKinds, pup: { base: 'dog', name: '团子', critter: true, hp: 3, notice: 0 } };
  s.pieces.push({ kind: 'foe', id: 'enemy', type: 'walker', at: [2, 0, 10], lane: 'a', wave: 1, watch: false },
    { kind: 'foe', id: 'near', type: 'pup', at: [2, 0, 3], lane: 'a', wave: 1, watch: false, catch: 'tame', boss: true });
  const sc = scene(s); const line = lineOf(sc); const waves = sc.mods.find((m) => m.id === 'waves');
  run(sc, 0.1);
  const caught = foe(sc, 'near');
  assert.equal(waves.readout().boss.id, 'near');
  sc.cb.strike(caught.id, { dmg: 100 }, sc.ch.feet, 'hero');
  run(sc, 0.1, () => ({ talk: true }));
  assert.ok(caught.gone && caught.hp > 0);
  assert.equal(waves.readout().boss, null);
  assert.equal(sc.world.bag.count('tame'), 1);
  assert.ok(line.build('tower', 'bow'));
  const shots = run(sc, 1.6).flatMap((x) => x.mods || []).filter((e) => e.type === 'shot');
  assert.deepEqual(shots.map((e) => e.to), ['enemy', 'enemy', 'enemy']);
  assert.equal(foe(sc, 'enemy').hp, 0);
  assert.equal(line.readout().walkers.find((w) => w.id === 'near').up, false);
  assert.ok(!waves.chips().some((c) => c.id === 'waves-boss'));
  assert.ok(waves.readout().held);
});

test('the line is checked: a kept thing, a way, what can be put and a post for it', () => {
  assert.deepEqual(checkLine(yard([]).line, [{}]), []);
  assert.match(checkLine({ lanes: [] }).join('；'), /守的东西要写.*；至少要有一条路/);
  assert.match(checkLine({ ...yard([]).line, builds: [{ id: 'x', name: '空', cost: 5, hp: 3 }] }, [{}]).join(), /至少要有一样/);
  assert.match(checkLine(yard([]).line, []).join(), /没有布防位/);
  assert.throws(() => buildLevel({ ...yard([]), line: { lanes: [] } }), /守线：/);
});

test('a walker walks its way to the kept thing and gnaws it; gone: the night is lost, with the gold it began with', () => {
  const sc = scene(yard(['walker', 'walker'], { posts: [{ id: 'p', at: [6, 0] }], hp: 6 }));
  const L = lineOf(sc);
  assert.ok(L.build('p', 'bow') === true); // something bought: 30 gold spent
  assert.equal(sc.world.state.wallet.gold, 70);
  L.readout(); // the bow will shoot them; take it away to see them reach the well
  sc.mods.splice(0); sc.mods.push(L); // only the line
  const p0 = [...foe(sc, 'walker-0').ch.feet];
  run(sc, 4);
  const p1 = foe(sc, 'walker-0').ch.feet;
  assert.ok(p1[2] < p0[2] - 6, `walks down the way (${p0[2]} → ${p1[2].toFixed(1)})`);
});

test('the kept thing gnawed to nothing: lost, the gold back to what the night began with', () => {
  const sc = scene(yard(['walker', 'walker', 'walker'], { posts: [{ id: 'p', at: [40, 40] }], hp: 6 }));
  const L = lineOf(sc);
  L.build('p', 'wall'); assert.equal(sc.world.state.wallet.gold, 90);
  assert.deepEqual(L.chips().map((c) => [c.id, c.tone]), [['guard', null]], 'the kept thing\'s health is on the status line');
  let lostAt = null; let red = false;
  run(sc, 40, (t) => { if (!lostAt && L.next()) lostAt = t; if (L.chips()[0]?.tone === 'alert') red = true; return {}; });
  assert.ok(red, 'near out, its chip goes red');
  assert.ok(lostAt, 'lost');
  assert.equal(L.readout().guard.hp, 0);
  assert.equal(L.next().why, 'lost');
  assert.equal(sc.world.state.wallet.gold, 100);
});

test('a wall stops a walker (it gnaws it down), not a flier', () => {
  const sc = scene(yard(['walker', 'flier'], { posts: [{ id: 'w', at: [0, 0] }] }));
  const L = lineOf(sc); L.build('w', 'wall');
  run(sc, 7.5);
  const w = foe(sc, 'walker-0').ch.feet[2]; const f = foe(sc, 'flier-1').ch.feet[2];
  assert.ok(w > 0.8 && w < 3, `the walker stands at the wall (${w.toFixed(1)})`);
  assert.ok(f < -5, `the flier went over (${f.toFixed(1)})`);
  run(sc, 5);
  assert.ok(!L.readout().put.length, 'the wall is gnawed down');
});

test('a bow brings walkers down and their worth is paid; a shield\'s front stops its bolts', () => {
  const sc = scene(yard(['walker', 'walker'], { posts: [{ id: 'b', at: [0, -14] }] }));
  const L = lineOf(sc); L.build('b', 'bow');
  const g0 = sc.world.state.wallet.gold;
  run(sc, 14);
  assert.ok(sc.cb.isDown('walker-0') && sc.cb.isDown('walker-1'), 'both down');
  assert.equal(sc.world.state.wallet.gold, g0 + 10);
  // straight at the front of a shield: every bolt stopped
  const s2 = scene(yard(['shelled'], { posts: [{ id: 'b', at: [0, -12] }] }));
  lineOf(s2).build('b', 'bow');
  const tr = run(s2, 11);
  assert.equal(foe(s2, 'shelled-0').hp, 3, 'not a scratch from the front');
  assert.ok(tr.some((x) => x.events.some((e) => e.type === 'shieldBlock')));
  // from its side, it goes down
  const s3 = scene(yard(['shelled'], { posts: [{ id: 'b', at: [9, 8] }] }));
  lineOf(s3).build('b', 'bow');
  run(s3, 6);
  assert.ok(foe(s3, 'shelled-0').hp < 3, 'hit from the side');
});

test('fire draws what seeks it from far off and burns what fears it', () => {
  const sc = scene(yard(['moth'], { posts: [{ id: 'f', at: [10, 12] }] }));
  lineOf(sc).build('f', 'fire');
  run(sc, 8);
  const m = foe(sc, 'moth-0');
  assert.ok(Math.hypot(m.ch.feet[0] - 10, m.ch.feet[2] - 12) < 3 || sc.cb.isDown('moth-0'), 'went to the fire');
  assert.ok(sc.cb.isDown('moth-0'), 'and burnt');
});

test('a roller grows as it goes and breaks on the wall, as hard as it is big', () => {
  const sc = scene(yard(['roller'], { posts: [{ id: 'w', at: [0, -10] }] }));
  const L = lineOf(sc); L.build('w', 'wall');
  let burst = null;
  run(sc, 12, () => { const e = L.events.find((x) => x.type === 'burst'); if (e && !burst) burst = { ...e, grow: L.readout().walkers[0].grow }; return {}; });
  assert.ok(burst, 'it broke');
  assert.ok(burst.grow > 2, `grew (${burst.grow.toFixed(2)})`);
  assert.ok(burst.dmg > 4, `hit hard (${burst.dmg})`);
  assert.ok(sc.cb.isDown('roller-0'));
  assert.equal(sc.world.state.wallet.gold, 90, 'breaking itself pays nothing');
});

test('F at a post opens the choice; picking pays and puts it; too poor: said, nothing put', () => {
  const sc = scene(yard([], { posts: [{ id: 'p', at: [30, 2] }], gold: 25 }));
  const L = lineOf(sc);
  run(sc, 0.2, () => ({ talk: true }));
  const c = L.choice();
  assert.match(c.title, /摆什么（有 25 金）/);
  assert.deepEqual(c.options.map((o) => o.name), ['弓台　30 金', '火堆　20 金', '矮墙　10 金']);
  L.choose(0);
  assert.match(L.events.map((e) => e.text).join(), /弓台要 30 金，还差 5 金/);
  assert.equal(L.choice(), null);
  run(sc, 0.1); run(sc, 0.2, () => ({ talk: true }));
  L.choose(1);
  assert.equal(sc.world.state.wallet.gold, 5);
  assert.deepEqual(L.readout().put.map((b) => b.kind), ['fire']);
  run(sc, 0.1); run(sc, 0.2, () => ({ talk: true }));
  // taken: what can be done with what stands there (place.js): no upgrade written, so only taken away, half back
  assert.match(L.choice().title, /火堆（1 级/);
  assert.deepEqual(L.choice().options.map((o) => o.name), ['拆掉　退 10 金']);
  L.choose(0);
  assert.equal(sc.world.state.wallet.gold, 15); assert.deepEqual(L.readout().put, []);
});

test('resistances (SB.5b, T6): a plated foe shrugs off a bow but not a piercing one; a hidden one is not seen till revealed; a trap slows', () => {
  const kinds = { ...KINDS, plated: { base: 'dog', name: '带甲的', hp: 3, speed: 2, notice: 0, plate: 1 }, sneak: { base: 'dog', name: '躲着的', hp: 3, speed: 2, notice: 0, hidden: true } };
  const more = [...builds, { id: 'pierce', name: '破甲弩', cost: 30, hp: 10, shoots: { r: 14, every: 0.6, dmg: 1, pierce: true } },
    { id: 'lamp', name: '照明灯', cost: 10, hp: 5, reveals: 10, blocks: 0.3 }, { id: 'tar', name: '沥青坑', cost: 10, hp: 5, slows: { r: 2.5, by: 0.4, secs: 1 } }];
  const spec = (foes, posts) => { const s = yard(foes, { posts }); s.foeKinds = kinds; s.line = { ...s.line, builds: more }; return s; };
  // plated: every bolt bounces
  const a = scene(spec(['plated'], [{ id: 'b', at: [3, -8] }])); lineOf(a).build('b', 'bow');
  const ta = run(a, 9);
  assert.equal(foe(a, 'plated-0').hp, 3, 'not a scratch'); assert.ok(ta.some((x) => (x.mods || []).some((e) => e.type === 'bounced')));
  const b = scene(spec(['plated'], [{ id: 'b', at: [3, -8] }])); lineOf(b).build('b', 'pierce');
  run(b, 9); assert.ok(foe(b, 'plated-0').hp < 3, 'a piercing bolt goes in');
  // hidden: the bow does not see it; a lamp by the way lights it up
  const c = scene(spec(['sneak'], [{ id: 'b', at: [3, -8] }])); lineOf(c).build('b', 'bow');
  run(c, 9); assert.equal(foe(c, 'sneak-0').hp, 3, 'unseen');
  const d = scene(spec(['sneak'], [{ id: 'b', at: [3, -8] }, { id: 'l', at: [3, 0] }])); lineOf(d).build('b', 'bow'); lineOf(d).build('l', 'lamp');
  run(d, 9); assert.ok(foe(d, 'sneak-0').hp < 3, 'revealed, shot');
  // the trap: slower over it than without it
  const walked = (withTar) => { const s = scene(spec(['walker'], [{ id: 't', at: [0, 5] }])); if (withTar) lineOf(s).build('t', 'tar'); const f = foe(s, 'walker-0'); run(s, 7); return f.ch.feet[2]; };
  assert.ok(walked(true) > walked(false) + 1, `slowed: ${walked(true).toFixed(1)} vs ${walked(false).toFixed(1)}`);
});
