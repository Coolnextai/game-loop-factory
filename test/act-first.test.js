// Real compilation, reachability, ten nights and continuations. Only the online replies are fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { firstMap, TRIAL_NIGHTS } from '../src/act/first-layout.js';
import { firstInstructions, firstGeneration, makeFirst } from '../src/act/first.js';
import { FIRST_LEVEL, FIRST_EXAMPLE, FIRST_WISH } from '../src/act/first-example.js';
import { checkBodies, bodiesOf } from '../src/act/bodies.js';
import { configOf } from '../src/act/config.js';
import { proveNights } from '../src/act/hold.js';
import { makeScene, run } from '../src/act/sim.js';
import { startMeta } from '../src/act/world.js';
import { apply, describe, gameOf, remakeAndKeep } from '../src/act/remake.js';
import { readEdits, undoLast } from '../src/act/edit.js';
import { entryOf, ENTRIES, ORIGINAL } from '../platform/src/entries.js';
import { projectOf } from '../platform/src/project.js';
import { createWork, asWork, workFile, parseWork, workList } from '../platform/src/works.js';
import { makeBlind, readBlind, blindGame, versionOf } from '../platform/src/versions.js';
import { moon, wish } from '../scripts/first-moon.mjs';

await R.init();
const noLevel = (id) => assert.fail('no catalogue level for ' + id);
const game = (camp) => ({ camp, dungeons: {} });
const shelf = () => {
  const map = new Map();
  return { get length() { return map.size; }, key: (i) => [...map.keys()][i], getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
};
const spell = { op: 'set', of: 'skill', id: FIRST_LEVEL + '|kind1|move2' };
const response = (out) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) } }],
  usage: { prompt_tokens: 500, completion_tokens: 600, total_tokens: 1100, other: 'private' } }));
function assertPlayed(r) {
  assert.equal(r.why, undefined, r.why);
  assert.ok(r.solved.done && r.solved.held.has(FIRST_LEVEL));
  assert.equal(r.solved.caught.size, Object.keys(r.game.camp.pets.kinds).length);
  assert.equal(r.nights.length, TRIAL_NIGHTS);
  const a = r.nights[0]; const b = r.nights.at(-1);
  assert.ok(b.enemy > a.enemy && b.ours > a.ours && b.hero > a.hero && b.pet > a.pet);
  assert.equal(a.skill, 'move2');
  assert.ok(a.hits > 0 && a.gold.spent.build && a.gold.spent.pets && a.put > 0);
  for (const row of r.nights) {
    assert.ok(row.held && row.guard > 0);
    assert.equal(row.gold.start + row.gold.in - row.gold.out, row.gold.left);
    assert.equal(row.gold.out, Object.values(row.gold.spent).reduce((a, b) => a + b, 0));
  }
}

test('the prompt uses current gameplay and component declarations and makes distinct maps, bodies, routes, placement and progression', () => {
  const prompt = firstInstructions();
  for (const word of ['属性克制', '每级增加攻防', '波及半径', '赢了以后', '捉宠养成', '塔防', '强化树', 'cannot']) assert.ok(prompt.includes(word), word);
  assert.doesNotMatch(prompt, /海盗岛|沙泉守卫|星火兽谷/);
  const a = firstMap(FIRST_EXAMPLE); const b = firstMap(moon);
  assert.deepEqual(a.plays, ['td', 'pets']);
  assert.equal(entryOf(FIRST_LEVEL), ORIGINAL);
  assert.ok(!ENTRIES.includes(ORIGINAL));
  assert.notDeepEqual(a.pieces[0].features, b.pieces[0].features);
  assert.deepEqual([a.line.free, b.line.free, a.line.lanes.length, b.line.lanes.length], [true, false, 2, 1]);
  assert.equal(a.line.builds[1].way, 'around');
  assert.equal(b.line.builds.length, 1);
  assert.notDeepEqual(a.line.guard.parts, b.line.guard.parts);
  assert.deepEqual([a.bodies.kind1.move, b.bodies.kind1.move], ['roll', 'fly']);
  assert.deepEqual(checkBodies(bodiesOf(a.bodies)), []);
  assert.deepEqual(checkBodies(bodiesOf(b.bodies)), []);
  assert.notDeepEqual(a.grow.tree, b.grow.tree);
  assert.ok(configOf(FIRST_LEVEL, game(a)).find((x) => x.id === 'skill').entries.some((e) => e.id === spell.id));
  assert.deepEqual(b.pets.kinds.kind1.skills[1].slow, { by: 0.4, secs: 2.5 });
});

test('comparison starts without visible reserves, then the edited pollen penetrates armour and still slows every stone', () => {
  const original = game(firstMap(moon));
  const wide = apply(FIRST_LEVEL, original, [{ ...spell, k: 'splash', v: 9 }]).game;
  const sharp = apply(FIRST_LEVEL, wide, [{ ...spell, k: 'pierce', v: true }]).game;
  const firstHit = ({ camp }) => {
    const meta = startMeta(camp);
    meta.stats.cycle = 9; // compare the same armoured group without any carried upgrades
    const sc = makeScene(R, camp, { combat: true, meta });
    try {
      const get = (id) => sc.mods.find((m) => m.id === id);
      const pets = get('pets');
      assert.equal(sc.cb.time, 0);
      assert.equal(sc.cb.allies.length, 2);
      assert.ok(sc.cb.allies.every((f) => f.gone));
      assert.ok(sc.cb.fighters.filter((f) => f.gone).every((f) => f.ch.anim.fight?.pose === 'gone'));
      assert.equal(sc.cb.foes.find((f) => f.id === 'wild-kind1').ch.anim.fight?.pose, 'down');
      run(sc, 0.2, (t) => ({ talk: t > 0.04 && t < 0.08 }));
      assert.ok(pets.equip('wild-kind1', 'move2') && get('line').station('wild-kind1', 'post1'));
      get('waves').call();
      for (let i = 0; i < 60 && !pets.readout().roster[0].hits; i++) run(sc, 0.1);
      const { hits, damage } = pets.readout().roster[0];
      const group = sc.cb.foes.filter((f) => f.slowT > 0);
      assert.equal(hits, 5);
      assert.equal(group.length, hits);
      assert.ok(group.every((f) => f.slowBy === 0.4 && f.hpMax === 18));
      assert.equal(group.reduce((n, f) => n + f.hpMax - f.hp, 0), damage);
      return damage;
    } finally {
      sc.cb.nav.dispose();
      sc.phys.world.free();
    }
  };
  assert.equal(firstHit(wide), 70);
  assert.equal(firstHit(sharp), 75);
});

test('specific authoring errors are caught before expensive simulation, high damage is kept', () => {
  for (const [change, which] of [
    [(s) => s.posts[0].at = [99, 0], /posts.*at/],
    [(s) => s.tower.script = 'anything', /tower.script/],
    [(s) => s.partners[0].skills[1].cost = undefined, /cost/],
    [(s) => s.partners[0].move = 'walk', /move/],
    [(s) => s.partners[0].skills[1].beats = '雾', /beats/],
    [(s) => s.partners[0].skills[1].slow = 101, /slow/],
    [(s) => s.roads[0].path[0] = [16, -14], /展开后越界/],
    [(s) => s.waves[1].from = ['缺失'], /roads/],
    [(s) => s.terrain.size = [100000, 4], /terrain.size/],
    [(s) => s.growth.heroName = '<img>', /heroName/],
    [(s) => s.waves[0].budget = Infinity, /budget/],
    [(s) => s.partners[0].name = s.partners[1].name, /重复/],
    [(s) => s.partners[0].skills.push(...s.partners[0].skills, s.partners[0].skills[0]), /skills/],
  ]) {
    const raw = structuredClone(moon); change(raw);
    assert.throws(() => firstMap(raw), which);
  }
  const wild = structuredClone(moon);
  const hit = wild.partners[0].skills[1];
  hit.dmg = 9999; hit.splash = 100;
  assert.equal(firstMap(wild).pets.kinds.kind1.skills[1].dmg, 9999);
});

test('a missing enemy, its element and a road are reported in the same repair turn', async () => {
  const raw = structuredClone(moon);
  raw.partners[0].skills[1].beats = '雷';
  raw.waves[0].kinds = ['飞蛾'];
  raw.waves[1].from = ['北路'];
  const r = await firstGeneration(R, wish, { answer: () => raw, rounds: 0 });
  assert.equal(r.rejected.length, 1);
  const { reason } = r.rejected[0];
  assert.match(reason, /kinds.*飞蛾.*partners\[\].name.*石球/);
  assert.match(reason, /from.*北路.*roads\[\].name.*南山路/);
  assert.match(reason, /beats.*雷.*partners\[\].element.*岩/);
});

test('the editor sees the actual flight property and element for an existing species', () => {
  const g = game(firstMap(moon));
  const flyer = () => describe(FIRST_LEVEL, g).levels[0].wild.find((p) => p.type === 'kind1');
  assert.equal(flyer().name, '薄荷蝶');
  assert.equal(flyer().flies, true);
  assert.equal(flyer().element, '风');
  g.camp.foeKinds.kind1.notProps = ['flies'];
  assert.equal(flyer().flies, false);
});

test('one repair names the missing element and gives both bounds for the entire last-night row', () => {
  const raw = structuredClone(moon);
  raw.partners[0].skills[1].beats = '雷';
  raw.roads[0].path[0][0] = 16;
  assert.throws(() => firstMap(raw), /beats.*雷.*roads\[0\].*南山路.*\[-7.2, 7.2\]/);
  raw.partners[0].skills[1].beats = '岩';
  for (const x of [-7.2, 7.2]) {
    raw.roads[0].path[0][0] = x;
    assert.equal(firstMap(raw).line.lanes[0].path[0][0], x);
  }
});

test('the output budget goes to JSON and a truncated reply is distinguished from invalid JSON', async () => {
  const r = await makeFirst(R, { text: wish, key: 'offline-test', fetchImpl: async (_, req) => {
    const body = JSON.parse(req.body);
    assert.equal(body.thinking.type, 'disabled');
    assert.equal(body.response_format.type, 'json_object');
    if (body.messages.length > 2) {
      assert.match(body.messages.at(-1).content, /长度上限/);
      assert.ok(!JSON.stringify(body).includes('unusable fragment'));
      return response({ cannot: ['结束测试'] });
    }
    return Response.json({ choices: [{ finish_reason: 'length', message: { content: 'unusable fragment' } }] });
  } });
  assert.equal(r.calls, 2);
  assert.match(r.rejected[0].reason, /长度上限/);
  assert.deepEqual(r.cannot, ['结束测试']);
});

test('a skill accepts both its menu choice and its actual boolean across creation, edits and replay', () => {
  const raw = structuredClone(moon);
  raw.partners[0].skills[1].pierce = 'no';
  raw.tower.upgrade.pierce = 'yes';
  let g = game(firstMap(raw));
  assert.equal(g.camp.pets.kinds.kind1.skills[1].pierce, false);
  assert.equal(g.camp.line.builds[0].upgrades[0].shoots.pierce, true);
  for (const [v, expected] of [[true, true], ['no', false], ['yes', true], [false, false]]) {
    const result = apply(FIRST_LEVEL, g, [{ ...spell, k: 'pierce', v }]);
    assert.equal(result.why, undefined, result.why);
    g = result.game;
    assert.equal(g.camp.pets.kinds.kind1.skills[1].pierce ?? false, expected);
  }
  assert.ok(apply(FIRST_LEVEL, g, [{ ...spell, k: 'pierce', v: 'maybe' }]).why);
  assert.ok(apply(FIRST_LEVEL, g, [{ op: 'set', of: 'line', id: FIRST_LEVEL, k: 'free', v: true }]).why);
});

test('a rejected trial tears down the ground, flying crowds and physics world, even if the strategy fails', () => {
  const released = [];
  const strategy = { prepare({ sc }) {
    const { nav } = sc.cb; const { world } = sc.phys;
    for (const overBodies of [false, true]) {
      const map = nav.for({ radius: 0.4, height: 1.2, stepUp: 0.3, maxSlope: 45 }, { overBodies });
      const dispose = map.dispose;
      map.dispose = () => { released.push(overBodies ? 'fly' : 'ground'); dispose(); };
    }
    const free = world.free.bind(world);
    world.free = () => { released.push('physics'); free(); };
    throw new Error('failed preparation');
  } };
  assert.throws(() => proveNights(R, firstMap(moon), { strategy }), /failed preparation/);
  assert.deepEqual(released, ['ground', 'fly', 'physics']);
});

test('offline sample uses a real catch, builds, skill, wallet and ten stored nights, without contacting a service', async () => {
  const before = structuredClone(FIRST_EXAMPLE);
  const r = await makeFirst(R, { sample: true, diagnose: true, fetchImpl: () => assert.fail() });
  assertPlayed(r);
  assert.equal(r.calls, 0); assert.equal(r.report.cost, 0);
  assert.deepEqual(FIRST_EXAMPLE, before);
  assert.match(r.said.join(''), /跳电.*穿甲.*6 米/);
  assert.equal(r.nights[0].gold.spent.pets, 55);
  assert.deepEqual(r.cannot, []);
});

test('a basic draft runs one input, skips route and gameplay checks, and keeps the requested difficulty', async () => {
  const hard = structuredClone(moon);
  hard.guard.hp = 1; hard.startGold = 0; hard.pets.gift = 0;
  const steps = [];
  const r = await makeFirst(R, { text: wish, key: 'offline-test', onStep: (s) => steps.push(s),
    fetchImpl: async () => response(hard) });
  assert.equal(r.why, undefined);
  assert.equal(r.calls, 1);
  assert.equal(r.report.checks, 'basic');
  assert.equal(r.solved, undefined);
  assert.equal(r.game.camp.line.guard.hp, 1);
  assert.equal(r.game.camp.start.gold, 0);
  assert.deepEqual(r.report.nights, []);
  assert.equal(r.journey, null);
  assert.doesNotMatch(steps.join(''), /守夜|守住|试守|通路|收服|失手/);
  assert.ok(r.experience.items.every((e) => e.basis !== '试跑'));
});

test('only malformed data needs repair. Optional diagnostics report a lost wave without rewriting the draft', async () => {
  const bad = structuredClone(moon); bad.guard.hp = 1; bad.startGold = 0; bad.pets.gift = 0;
  for (const p of bad.partners) p.foeHp = 800;
  const replies = [{ ...moon, waves: [] }, bad];
  const messages = [];
  const r = await makeFirst(R, { diagnose: true, text: wish, key: 'offline-test', fetchImpl: async (_, req) => {
    messages.push(JSON.parse(req.body).messages);
    return response(replies.shift());
  } });
  assert.ok(r.game && !r.why);
  assert.equal(r.game.camp.line.guard.hp, 1);
  assert.equal(r.report.checks, 'diagnostic');
  assert.equal(r.calls, 2); assert.equal(r.report.cost, null);
  assert.ok(messages.every((m) => m[1].content === wish));
  assert.match(messages[1].at(-1).content, /map.waves/);
  assert.equal(r.report.issue.stage, '守夜');
  assert.match(r.report.issue.reason, /第 1 夜第 1 波/);
  assert.deepEqual(r.rejected.map((v) => v.stage), ['格式']);
  assert.deepEqual(r.report.usage.map((v) => v.total_tokens), [1100, 1100]);
  assert.doesNotMatch(JSON.stringify(r.report), /private|offline-test/);
  assert.deepEqual(r.cannot, moon.cannot);
  assert.deepEqual(r.partial, moon.partial);
  assert.match(r.said.join(''), /月棱.*培养一次 15 金/);
});

test('stop on an unavailable feature, invalid reply or rejected credential without handing out a draft or leaking the response', async () => {
  const cannot = ['还不能种田'];
  const denied = await firstGeneration(R, '种田', { answer: () => ({ cannot }) });
  assert.equal(denied.calls, 1); assert.deepEqual(denied.cannot, cannot);
  const failed = await firstGeneration(R, wish, { answer: () => JSON.parse('[') });
  assert.equal(failed.calls, 3); assert.match(failed.why, /JSON/);
  const auth = await makeFirst(R, { text: wish, key: 'offline-test', fetchImpl: () => new Response('private', { status: 401 }) });
  assert.equal(auth.calls, 1); assert.match(auth.why, /401/);
  assert.doesNotMatch(JSON.stringify(auth), /offline-test|private/);
  const missing = await makeFirst(R, { text: wish });
  assert.equal(missing.calls, 0);
  for (const r of [denied, failed, auth, missing]) assert.ok(r.why && !r.game);
});

test('new works stand alone through two chat edits, a fork, undo, file import, reload and a blind comparison on another device', async () => {
  const store = shelf();
  const first = game(firstMap(FIRST_EXAMPLE));
  const p = await projectOf(ORIGINAL, first, { R, designs: [], load: noLevel });
  assert.deepEqual(p.playNames, ['塔防', '捉宠养成']);
  assert.ok(p.solve.done && p.parts.length);
  const source = { history: [{ text: FIRST_WISH, said: ['开局捉电栗'] }] };
  const { work, edits } = createWork(store, FIRST_LEVEL, '我的暮钟', first, { source, brief: FIRST_WISH });
  assert.ok(edits.snapshot);
  const own = asWork(p, work);
  assert.match(own.play, /level=original&as=original~work-/);
  const change = async (text, c) => {
    const e = readEdits(store, own.game);
    const r = await remakeAndKeep(R, store, FIRST_LEVEL, e.game, e.history, text, { as: own.game, before: e, answer: (m) => {
      assert.ok(m[1].content.includes(FIRST_WISH));
      return { changes: [c] };
    } });
    assert.equal(r.why, undefined, r.why);
  };
  await change('把跳电范围扩大到九米', { ...spell, k: 'splash', v: 9 });
  await change('再给这招加七成减速', { ...spell, k: 'slow', v: 70 });
  const saved = readEdits(store, own.game);
  const seen = await gameOf(FIRST_LEVEL, noLevel, saved.game);
  assert.equal(seen.camp.pets.kinds.kind1.skills[1].splash, 9);
  assert.ok(Math.abs(seen.camp.pets.kinds.kind1.skills[1].slow.by - 0.3) < 1e-5);
  assert.deepEqual(seen.camp.waves, first.camp.waves);
  assert.deepEqual(seen.camp.pieces, first.camp.pieces);
  const fork = createWork(store, FIRST_LEVEL, '副本', seen, { source: saved });
  assert.ok(fork.edits.snapshot);
  assert.equal(workList(store).length, 2);
  const file = workFile(own, seen);
  assert.ok(file.body, file.why); assert.ok(!file.body.includes(FIRST_WISH));
  assert.deepEqual(parseWork(file.body).game, seen);
  const { hash, test: sides } = await makeBlind(own, saved, [0, 2]);
  const body = await readBlind(hash);
  assert.deepEqual(body.snapshot, first);
  assert.ok((await blindGame({ ...body, snapshot: null }, 'a', noLevel)).why);
  for (const side of ['a', 'b']) assert.deepEqual((await blindGame(body, side, noLevel)).game, versionOf(saved, sides[side].k));
  assert.ok(!undoLast(store, own.game).why);
  assert.equal(readEdits(store, own.game).game.camp.pets.kinds.kind1.skills[1].slow, undefined);
  assert.deepEqual(readEdits(store, fork.work.id).game, seen);
});
