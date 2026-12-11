// Dungeons (src/act/dungeon.js): a spec of rooms and links is checked against
// what the hero's body can do, solved (can the goal be reached, can the
// player get stuck), built into the level format, and the solver's plan is
// played in the headless scene by the same inputs a player gives
// (src/act/dungeonbot.js), from the start to the goal.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { buildLevel } from '../src/act/level.js';
import { makeScene, run } from '../src/act/sim.js';
import { LIMITS, limitsFrom, checkDungeon, solveDungeon, buildDungeon, withDungeons, resolveLevel } from '../src/act/dungeon.js';
import { playPlan } from '../src/act/dungeonbot.js';

await R.init();
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const d1 = read('../src/act/levels/dungeon-1.json');
const abilities = read('../src/act/abilities.json');

/** A row of rooms along x, floors as given, linked in order by the vias given. */
const row = (floors, vias, extra = {}) => ({
  id: 't', name: 'row', start: 'r0', goal: `r${floors.length - 1}`,
  rooms: floors.map((f, i) => ({ id: `r${i}`, at: [i, 0], floor: f })),
  links: vias.map((v, i) => ({ a: `r${i}`, b: `r${i + 1}`, ...(typeof v === 'string' ? { via: v } : v) })),
  ...extra,
});
const has = (problems, re) => assert.ok(problems.some((p) => re.test(p)), `no problem like ${re} in: ${problems.join(' | ')}`);

test('limits: what a dungeon may ask is worked out from the measured abilities', () => {
  assert.deepEqual(limitsFrom(abilities), LIMITS);
  assert.ok(LIMITS.climb < abilities.climbOnto && LIMITS.gap < abilities.runGap, 'with room to spare');
});

test('check: a spec the hero cannot do, or that does not hold together, is told why', () => {
  assert.deepEqual(checkDungeon(d1).problems, []);
  has(checkDungeon({ ...row([0, 0], ['open']), links: [{ a: 'r0', b: 'r9', via: 'open' }] }).problems, /no room called r9/);
  // rooms that do not touch, and rooms on top of each other
  has(checkDungeon({ ...row([0, 0], ['open']), rooms: [{ id: 'r0', at: [0, 0] }, { id: 'r1', at: [2, 0] }] }).problems, /do not share a wall/);
  has(checkDungeon({ ...row([0, 0], ['open']), rooms: [{ id: 'r0', at: [0, 0], size: [2, 1] }, { id: 'r1', at: [1, 0] }] }).problems, /overlap/);
  // heights the vias cannot take
  has(checkDungeon(row([0, 2], ['open'])).problems, /open needs both floors at one height/);
  has(checkDungeon(row([0, 3.5], ['ledge'])).problems, /a ledge is up to 3 m/);
  has(checkDungeon(row([0, 5], ['crateLedge'])).problems, /a crate ledge is more than 3 m and up to 4.2 m/);
  has(checkDungeon(row([0, 2], ['drop'])).problems, /a drop is more than 3 m/);
  has(checkDungeon(row([0, 0], [{ via: 'gap', width: 4.5 }])).problems, /a gap is up to 3.5 m wide/);
  // keys and switches that are not there, foes that do not exist
  has(checkDungeon(row([0, 0], [{ via: 'key', key: 'k' }])).problems, /no key called k/);
  has(checkDungeon(row([0, 0], [{ via: 'switch', switch: 's' }])).problems, /no switch called s/);
  const foes = row([0, 0], ['open']); foes.rooms[1].foes = ['dragon'];
  has(checkDungeon(foes).problems, /no foe called dragon/);
  has(checkDungeon({ ...row([0, 0], ['open']), goal: 'nowhere' }).problems, /goal: no room called nowhere/);
});

test('solve: the hand-made dungeon has a way through and no way to get stuck', () => {
  const s = solveDungeon(d1);
  assert.ok(s.ok, s.problems.join('; '));
  assert.deepEqual(s.softlocks, []);
  assert.deepEqual(s.plan.map((p) => p.do), ['go', 'go', 'take', 'go', 'go', 'break', 'go', 'strike', 'go', 'go', 'plate', 'go', 'crate', 'go']);
  assert.equal(s.plan.at(-1).to, d1.goal);
  assert.deepEqual(s.bypassed, [], 'every lock is on the way to the goal');
});

test('solve: a lock with a way around it is found', () => {
  // r0 - r1 through a key door, and r0 - r2 - r1 open around it; the key is in r2
  const spec = {
    id: 'b', start: 'r0', goal: 'r1',
    rooms: [{ id: 'r0', at: [0, 0] }, { id: 'r1', at: [1, 0] }, { id: 'r2', at: [0, 1], items: [{ kind: 'key', id: 'k' }] }, { id: 'r3', at: [1, 1] }],
    links: [{ a: 'r0', b: 'r1', via: 'key', key: 'k' }, { a: 'r0', b: 'r2', via: 'open' }, { a: 'r2', b: 'r3', via: 'open' }, { a: 'r3', b: 'r1', via: 'open' }],
  };
  const s = solveDungeon(spec);
  assert.ok(s.ok, 'it can be played');
  assert.deepEqual(s.bypassed, [{ link: 0, via: 'key', a: 'r0', b: 'r1' }]);
  // two ways, each with a lock: either can be gone around by the other
  spec.links[3].via = 'breakable';
  assert.deepEqual(solveDungeon(spec).bypassed.map((b) => b.via), ['key', 'breakable']);
  // the way around gone: the key door is needed
  spec.links.splice(2, 2);
  assert.deepEqual(solveDungeon(spec).bypassed, []);
});

test('solve: a key behind its own door, and a drop taken too early, are found', () => {
  // the key is in the room its door shuts
  const locked = row([0, 0], [{ via: 'key', key: 'k' }]);
  locked.rooms[1].items = [{ kind: 'key', id: 'k' }];
  const a = solveDungeon(locked);
  assert.equal(a.ok, false); assert.equal(a.plan, null);
  has(a.problems, /the goal \(r1\) cannot be reached/); has(a.problems, /room r1 cannot be reached/);
  // the key is up top; dropping down without it leaves the player below a door they cannot open
  const drop = row([5, 0, 0], ['drop', { via: 'key', key: 'k' }]);
  drop.rooms[0].items = [{ kind: 'key', id: 'k' }];
  const b = solveDungeon(drop);
  assert.ok(b.plan, 'there is a way: take the key first');
  assert.deepEqual(b.plan.map((p) => p.do), ['take', 'go', 'go']);
  assert.equal(b.ok, false);
  assert.deepEqual(b.softlocks, [{ room: 'r1', done: [] }]);
  has(b.problems, /stuck in r1 after nothing/);
  // a ledge instead of the drop: the player can climb back, nothing is stuck
  const ledge = row([3, 0, 0], ['ledge', { via: 'key', key: 'k' }]);
  ledge.rooms[0].items = [{ kind: 'key', id: 'k' }];
  assert.ok(solveDungeon(ledge).ok);
});

test('build: every room has a floor at its height, every mechanism is in, things stand on floors', () => {
  const { level, geo } = buildDungeon(d1, { at: [100, 0, 0] });
  const L = buildLevel(level);
  const ids = new Set(L.mechs.map((m) => m.id));
  for (const id of ['d1-key', 'd1-switch', 'd1-goal', 'd1-2-door', 'd1-3-wall', 'd1-4-door', 'd1-5-plate', 'd1-5-crate', 'd1-5-door', 'd1-6-crate']) assert.ok(ids.has(id), `${id} is built`);
  assert.equal(L.mechs.filter((m) => m.kind === 'checkpoint').length, 2);
  assert.equal(level.pieces.filter((p) => p.kind === 'foe').length, 3);
  // a ray down from above each room's middle, each item, each foe lands on that room's floor
  const sc = makeScene(R, level);
  const ground = (x, z) => { const h = sc.phys.ray([x, 30, z], [0, -1, 0], 60); return h ? h.point[1] : null; };
  for (const r of Object.values(geo.rooms)) assert.ok(Math.abs(ground(r.c[0] + 100, r.c[2]) - r.floor) < 0.01, `room ${r.id}'s floor`);
  for (const it of Object.values(geo.items)) assert.ok(Math.abs(ground(it.at[0] + 100, it.at[2]) - geo.rooms[it.room].floor) < 0.01, `${it.id} stands on its room's floor`);
  // floors below 0 stand on solid ground too
  const low = row([0, -4, -2], ['drop', 'ledge']);
  const built = buildDungeon(low);
  const sl = makeScene(R, built.level);
  const g2 = (x, z) => sl.phys.ray([x, 30, z], [0, -1, 0], 60)?.point[1];
  for (const r of Object.values(built.geo.rooms)) assert.ok(Math.abs(g2(r.c[0], r.c[2]) - r.floor) < 0.01, `room ${r.id} at ${r.floor} m`);
  assert.ok(built.level.killY < -4);
  // a spec with problems is not built
  assert.throws(() => buildDungeon(row([0, 2], ['open'])), /needs both floors at one height/);
});

test('include: a level takes dungeons in, each with one anchor at its start', async () => {
  const lv = read('../src/act/levels/dungeons.json');
  const merged = await resolveLevel(lv, async (name) => read(`../src/act/levels/${name}.json`));
  const added = merged.pieces.length - lv.pieces.length;
  const specs = lv.include.map((i) => read(`../src/act/levels/${i.dungeon}.json`));
  assert.equal(added, specs.reduce((n, d) => n + buildDungeon(d).level.pieces.length, 0));
  const anchors = Object.entries(merged.views).filter(([k]) => !(k in lv.views));
  assert.deepEqual(anchors.map(([, v]) => v.name), specs.map((d) => `地牢：${d.name}`));
  assert.equal(anchors[0][1].name, '地牢：第一座地牢');
  assert.ok(buildLevel(merged).mechs.some((m) => m.id === 'd1-goal'));
  // a dungeon on its own is built into a level
  assert.ok((await resolveLevel(d1, () => null)).pieces.length > 0);
  assert.equal(withDungeons({ pieces: [] }).pieces.length, 0);
});

test('play: down a drop and a crate ledge, the player lands before going on', () => {
  for (const via of ['drop', 'crateLedge']) {
    const spec = row([4, 0], [via]);
    const { level, geo } = buildDungeon(spec, { foes: false });
    const sc = makeScene(R, level, { combat: true });
    run(sc, 0.5);
    assert.ok(playPlan(sc, geo, solveDungeon(spec).plan).ok, `down a ${via}`);
  }
});

test('play: the solver\'s plan, played by a player\'s inputs, reaches the goal', () => {
  const at = [0, 0, 0];
  const { level, geo } = buildDungeon(d1, { at, foes: false });
  const sc = makeScene(R, level, { combat: true });
  run(sc, 0.5);
  const res = playPlan(sc, geo, solveDungeon(d1).plan);
  const failed = res.steps.filter((s) => !s.ok).map((s) => `${s.do} ${s.id ?? s.link}`);
  assert.deepEqual(failed, []);
  assert.ok(res.ok, `the goal was reached (ended at ${res.at.map((v) => v.toFixed(1))})`);
  assert.ok(res.time < 120, `in ${res.time.toFixed(0)} s of game time`);
});

test('the dungeons DeepSeek wrote (levels/gen-*.json): solved with every lock needed, played to the goal', () => {
  const dir = new URL('../src/act/levels/', import.meta.url);
  const gens = fs.readdirSync(dir).filter((f) => f.startsWith('gen-'));
  assert.ok(gens.length >= 3);
  for (const f of gens) {
    const spec = read(`../src/act/levels/${f}`);
    const s = solveDungeon(spec);
    assert.ok(s.ok, `${f}: ${s.problems.join('; ')}`);
    assert.deepEqual(s.bypassed, [], `${f}: no lock can be gone around`);
    const { level, geo } = buildDungeon(spec, { foes: false });
    const sc = makeScene(R, level, { combat: true });
    run(sc, 0.5);
    const res = playPlan(sc, geo, s.plan);
    assert.ok(res.ok, `${f}: played to the goal (stopped at ${res.steps.filter((x) => !x.ok).map((x) => x.do).join(', ')})`);
  }
});
