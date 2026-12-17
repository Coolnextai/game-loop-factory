// Putting things down (plan SB.4, place.js; docs/28 §4.3). On a made-up yard, not any game's: a wall across it with
// a gate, the way in to a kept well; things go anywhere (free). Short of gold: said. On a wall, on another thing: said. A thing
// walked round goes on the map and the foes walk round it; one that would cut the way in is not put, and which way
// is said. Made better: more health, and paid for; taken away: half back, and the way is open again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { checkPlaceable, createPlacer } from '../src/act/place.js';
import { proveHold } from '../src/act/hold.js';
import { checkLine } from '../src/act/mods/line.js';
import { targetsOf, groundTargetOf, modesOf } from '../src/act/modes.js';

await R.init();
const fence = { id: 'fence', name: '栅栏', cost: 10, hp: 6, blocks: 1.2, foot: 1.2, way: 'around', upgrades: [{ cost: 15, name: '石墙', hp: 14 }] };
const bow = { id: 'bow', name: '弓台', cost: 30, hp: 8, shoots: { r: 12, every: 0.8, dmg: 1 } };
const yard = ({ gold = 100, foes = [] } = {}) => ({
  name: 'yard', spawn: [12, 0, 0], start: { gold },
  foeKinds: { walker: { base: 'dog', name: '走的', hp: 3, speed: 3, notice: 0, gnaw: 1 } },
  line: { guard: { name: '水井', at: [0, -20], hp: 10, r: 2 }, lanes: [{ id: 'a', name: '北门', path: [[0, 30], [0, -16]] }], builds: [fence, bow], free: true },
  pieces: [
    { kind: 'box', id: 'floor', at: [0, -1, 0], size: [90, 1, 90] },
    // the way in: a wall across the yard (z = 5) with a gate 5 m wide (x from -2.5 to 2.5)
    { kind: 'box', id: 'wl', at: [-24, 0, 5], size: [43, 2.5, 0.6] }, { kind: 'box', id: 'wr', at: [24, 0, 5], size: [43, 2.5, 0.6] },
    ...foes.map((f, i) => ({ kind: 'foe', id: `${f}-${i}`, type: f, at: [0, 0, 28 + i * 2], lane: 'a', watch: false })),
  ],
});
const scene = (spec) => makeScene(R, spec, { combat: true });
const lineOf = (sc) => sc.mods.find((m) => m.id === 'line');
const said = (L) => L.events.at(-1)?.text || ''; // what it said last
const gold = (sc) => sc.world.state.wallet.gold;

test('what can be put is checked: cost, health, how it is in the way, its upgrades', () => {
  assert.deepEqual(checkPlaceable(fence), []);
  assert.match(checkPlaceable({ id: 'x', name: '怪', cost: 0, hp: 2, way: 'fly' }).join('；'), /价钱.*；.*chew.*around/);
  assert.match(checkPlaceable({ ...bow, upgrades: [{ name: '大弓台' }] }).join(), /第 1 级升级要写价钱/);
  assert.deepEqual(checkLine(yard().line, []), [], 'free: no posts needed');
  assert.match(checkLine({ ...yard().line, free: false }, []).join(), /没有布防位/);
});

test('anywhere: short of gold, on a wall, on another thing — said, nothing put; the ground from above says the same', () => {
  const sc = scene(yard({ gold: 45 }));
  const L = lineOf(sc);
  assert.ok(modesOf(sc.level, sc.mods).some((m) => m.id === 'top'), 'things go anywhere: there is the view from above');
  assert.ok(L.buildAt([8, 0, 0], 'bow'), 'a bow on open ground');
  assert.equal(gold(sc), 15);
  assert.equal(L.buildAt([8, 0, 6], 'bow'), null); assert.match(said(L), /弓台要 30 金，还差 15 金/);
  assert.equal(L.buildAt([2.8, 0, 5], 'fence'), null); assert.match(said(L), /站不住|压着/);
  assert.equal(L.buildAt([8.5, 0, 0.5], 'fence'), null); assert.match(said(L), /离弓台太近/);
  // from above: the ground under the pointer, and why not
  const g = groundTargetOf(sc.mods, [2.8, 2.5, 5]);
  assert.equal(g.ok, false); assert.match(g.word, /站不住|压着/);
  assert.equal(groundTargetOf(sc.mods, [-10, 0, -5]).ok, true);
  assert.ok(targetsOf(sc.mods).some((t) => t.name === '弓台'), 'a thing put anywhere is pointed at, to make it better or take it away');
});

test('a thing walked round: on the map, foes go round it; one that would cut the way in is not put, and the way is said', () => {
  const sc = scene(yard({ foes: ['walker'] }));
  const L = lineOf(sc);
  const map = sc.cb.nav.for({ radius: sc.ch.T.radius, height: sc.ch.T.height, stepUp: 0.35, maxSlope: 46 });
  const len = (p) => p.points.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p.points[i][0], q[2] - p.points[i][2]), 0);
  assert.equal(map.straight([-1.3, 0, 12], [-1.3, 0, -2]), true);
  assert.ok(L.buildAt([-1.3, 0, 5], 'fence'), 'one fence: the way goes by it');
  const b = map.path([-1.3, 0, 12], [-1.3, 0, -2]);
  assert.equal(map.straight([-1.3, 0, 12], [-1.3, 0, -2]), false, 'on the map: not straight through it');
  assert.ok(b.reached && len(b) > 14.2, `round it (${len(b).toFixed(2)} m)`);
  assert.equal(L.buildAt([1.3, 0, 5], 'fence'), null, 'a second beside it would close the way in');
  assert.match(said(L), /会把从北门过来的路堵死/);
  assert.equal(gold(sc), 90, 'not paid for');
  // the walker comes down the way, round the fence, to the well
  let nearest = 99;
  const seen = [];
  run(sc, 14, () => { const f = sc.cb.foes[0]; seen.push([...f.ch.feet]); nearest = Math.min(nearest, Math.hypot(f.ch.feet[0] + 1.5, f.ch.feet[2] - 5)); return {}; });
  assert.ok(nearest > 1.2, `kept out of the fence (${nearest.toFixed(2)} m)`);
  assert.ok(sc.cb.foes[0].ch.feet[2] < -10, `and came through to the well (${seen.filter((_, i) => i % 60 === 0).map((p) => p.map((x) => x.toFixed(1)).join(',')).join(' / ')})`);
});

test('made better: more health, paid for; taken away: half of all it cost back, and the way is straight again', () => {
  const sc = scene(yard());
  const L = lineOf(sc);
  const t = L.buildAt([0, 0, 5], 'fence');
  const map = sc.cb.nav.for({ radius: sc.ch.T.radius, height: sc.ch.T.height, stepUp: 0.35, maxSlope: 46 });
  assert.equal(map.straight([0, 0, 12], [0, 0, -2]), false, 'in the way');
  assert.ok(L.upgrade(t.id));
  assert.match(said(L), /石墙升到 2 级/);
  assert.equal(t.hpMax, 14); assert.equal(t.hp, 14);
  assert.equal(gold(sc), 75);
  assert.deepEqual(L.choice?.() ?? null, null);
  L.point(t.id); assert.deepEqual(L.choice().options.map((o) => o.name), ['拆掉　退 12 金'], 'no more upgrades written: only taken away');
  L.cancel();
  assert.ok(L.remove(t.id));
  assert.equal(gold(sc), 87); assert.deepEqual(L.readout().put, []);
  assert.equal(map.straight([0, 0, 12], [0, 0, -2]), true, 'taken away: straight again');
});

test('the placer alone: posts first, a thing on a post is the post\'s; not free, no ground', () => {
  const purse = { g: 50, gold() { return this.g; }, spend(n) { this.g -= n; }, earn(n) { this.g += n; } };
  const P = createPlacer({ purse, spots: [{ id: 'p1', at: [0, 0, 0], name: '门口' }] });
  assert.equal(P.whereFor([5, 0, 5]), null, 'not free: nowhere but the posts');
  const w = P.whereFor([1, 0, 1]);
  assert.equal(w.spot, 'p1');
  assert.equal(P.put(bow, w).thing.id, 'p1-bow');
  assert.match(P.can(bow, w).why.join(), /这里已经有弓台了.*|还差/);
  assert.deepEqual(P.menu('p1-bow').map((o) => o.do), ['remove']);
  assert.equal(P.remove('p1-bow'), 15); assert.equal(purse.g, 35);
});

test('put anywhere, held against a wave table: foes come in at a spawn point, walk its way; bows put on open ground hold it', { timeout: 180000 }, () => {
  const spec = yard({ gold: 100 });
  spec.spawn = [30, 0, -30]; // the hero stands off: the things put hold it alone
  spec.pieces.push({ kind: 'spawner', id: 'gate-n', at: [0, 0, 30], lane: 'a' });
  spec.waves = { at: [0, -20], r: 45, gap: 2, name: '水井', table: [{ budget: 3, kinds: ['walker'] }, { budget: 3, kinds: ['walker'] }] };
  assert.equal(scene(spec).cb.foes.length, 6, 'the foes made from the table, at the spawn point');
  const play = (put) => proveHold(R, spec, { plan: put.map((at) => ({ at, what: 'bow' })), secs: 60 });
  const bows = play([[3, 0, -4], [-3, 0, -4], [0, 0, -10]]);
  assert.equal(bows.held, true, JSON.stringify(bows)); assert.equal(bows.put, 3);
  const none = play([]);
  assert.ok(none.lost || none.guard < bows.guard, `nothing put: the well takes it (${JSON.stringify(none)} vs ${JSON.stringify(bows)})`);
});

test('where things can be put is a choice of the game (config): a sentence opens open ground on a game with posts', async () => {
  const fs = await import('node:fs');
  const { gameOf, apply, check } = await import('../src/act/remake.js');
  const { configOf } = await import('../src/act/config.js');
  const load = async (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));
  const snow = await gameOf('snowpost', load);
  const f = configOf('snowpost', snow).find((c) => c.id === 'line').entries[0];
  assert.equal(f.values.free, 'posts');
  const a = apply('snowpost', snow, [{ op: 'set', of: 'line', id: f.id, k: 'free', v: 'free' }]);
  assert.equal(a.why, undefined, a.why);
  assert.equal(a.game.camp.line.free, true);
  assert.match(a.said.join(), /能摆在哪：只在布防位 → 空地也能摆/);
  const sc = scene(a.game.camp);
  const L = lineOf(sc);
  assert.ok(typeof L.ground === 'function', 'the ground is pointed at from above');
  assert.ok(L.readout().put.length === 0);
  assert.deepEqual(check(R, 'snowpost', a.game, a.added), []);
});

test('nothing goes on the kept thing itself, though it has no body to bump into', () => {
  const sc = scene(yard());
  const L = lineOf(sc);
  assert.equal(L.buildAt([0.5, 0, -19.5], 'bow'), null);
  assert.match(said(L), /离水井太近/);
  assert.match(groundTargetOf(sc.mods, [0, 0, -20]).word, /离水井太近/);
});

test('at the top a thing forks (SB.5b, T2): two ways to go, one chosen, the other gone; a change reaches inside the shot', () => {
  const purse = { g: 200, gold() { return this.g; }, spend(n) { this.g -= n; }, earn(n) { this.g += n; } };
  const bowUp = { ...bow, upgrades: [{ cost: 20, name: '硬弓台', shoots: { dmg: 2 } }, { pick: [
    { cost: 40, name: '连弩台', about: '射得快', shoots: { every: 0.3 } },
    { cost: 40, name: '破甲弩台', about: '射穿甲', shoots: { dmg: 3, pierce: true } }] }] };
  assert.deepEqual(checkPlaceable(bowUp), []);
  assert.match(checkPlaceable({ ...bow, upgrades: [{ pick: [{ cost: 5, name: 'a' }] }, { cost: 5 }] }).join(' '), /只能是最后一级.*两条以上/);
  const P = createPlacer({ purse, spots: [{ id: 'p1', at: [0, 0, 0] }] });
  const t = P.put(bowUp, P.whereFor([0, 0, 0])).thing;
  assert.ok(P.upgrade(t.id).ok);
  assert.deepEqual(t.def.shoots, { r: 12, every: 0.8, dmg: 2 }, 'the reach and the pace stay');
  const m = P.menu(t.id).filter((o) => o.do === 'upgrade');
  assert.deepEqual(m.map((o) => [o.name, o.fork, o.way]), [['分岔：升成连弩台（3 级）', true, 0], ['分岔：升成破甲弩台（3 级）', true, 1]]);
  assert.ok(P.upgrade(t.id, 1).ok);
  assert.equal(t.way, '破甲弩台'); assert.deepEqual(t.def.shoots, { r: 12, every: 0.8, dmg: 3, pierce: true });
  assert.deepEqual(P.menu(t.id).map((o) => o.do), ['remove'], 'the top: the other way is gone');
  assert.equal(purse.g, 200 - 30 - 20 - 40); assert.equal(t.paid, 90);
});
