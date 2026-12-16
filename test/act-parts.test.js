// A game is made of parts (plan SU.18, src/act/parts.js): each declared where its code is, first 要不要 / 选哪种,
// then 好不好 on its stage, with its knobs. Held on two games (山谷牧场 and the sample): the same tree on both,
// every knob in exactly one part, a module a part by its own declaration; a part turned off is out of the game
// where a level is made (runtime, solver, checks) and its data is kept; a part the game cannot be finished without,
// a part another one needs, a view not made yet, a part every game has, are refused with the reason.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { PARTS, GROUPS, STAGES, partsOf, withParts, checkParts, partsContext } from '../src/act/parts.js';
import { MODS } from '../src/act/mods/index.js';
import { COMPONENTS } from '../src/act/config.js';
import { gameOf, apply, check, firstPrompt } from '../src/act/remake.js';
import { buildLevel } from '../src/act/level.js';
import { makeScene } from '../src/act/sim.js';
import { withGame } from '../src/act/trip.js';
import { sourcesOf } from '../src/act/sources.js';

await R.init();
const read = (p) => JSON.parse(fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const load = async (n) => read(`src/act/levels/${n}.json`);
const ranch = await gameOf('ranch', load);
const harbor = await gameOf('harbor', load);
const row = (rows, id) => rows.find((r) => r.id === id);

test('every part declares what it is; every module is a part by its own declaration; every knob is in exactly one part', () => {
  for (const p of PARTS) {
    assert.ok(p.id && p.name && p.about, `${p.id}: id, name, about`);
    assert.ok(GROUPS[p.group], `${p.id}: group ${p.group}`);
    assert.ok(p.stage === null || STAGES[p.stage], `${p.id}: stage ${p.stage}`);
    assert.ok(p.pick === 'always' || p.pick === 'switch' || (p.pick?.one?.length && p.pick.one.some((o) => o.id === p.pick.default)), `${p.id}: pick`);
    if (p.pick === 'switch') assert.equal(typeof p.off, 'function', `${p.id}: a switch says how it is off`);
    for (const n of p.needs || []) assert.ok(PARTS.some((x) => x.id === n), `${p.id} needs ${n}`);
  }
  assert.equal(new Set(PARTS.map((p) => p.id)).size, PARTS.length);
  for (const m of MODS) {
    const p = PARTS.find((x) => x.id === m.id);
    assert.ok(p?.module, `module ${m.id} is a part`);
    assert.equal(p.pick, m.off ? 'switch' : 'always');
    assert.equal(p.about, m.part.about);
  }
  for (const c of COMPONENTS) assert.equal(PARTS.filter((p) => (p.components || []).includes(c.id)).length, 1, `component ${c.id} in one part`);
  // the parts the user named (12-15): moves, fight, buildings, each gameplay, the view, the screen; the hook a switch
  for (const id of ['moves', 'fight', 'build', 'view', 'ui', 'hook']) assert.ok(PARTS.some((p) => p.id === id), id);
  assert.equal(PARTS.find((p) => p.id === 'hook').pick, 'switch');
});

test('the same tree on two games, each with what it has; the skeleton\'s names', () => {
  const r = partsOf('ranch', ranch, { names: { catch: '捉团子兽' } });
  const h = partsOf('harbor', harbor);
  assert.deepEqual(r.map((x) => x.id), h.map((x) => x.id));
  assert.deepEqual(r.map((x) => x.id), PARTS.map((p) => p.id));
  const state = (rows) => Object.fromEntries(rows.map((x) => [x.id, x.state]));
  const rs = state(r); const hs = state(h);
  assert.equal(rs.catch, 'on'); assert.equal(rs.waves, 'on'); assert.equal(rs.hook, 'none'); assert.equal(rs.tide, 'none'); assert.equal(rs.cards, 'none');
  assert.equal(hs.hook, 'on'); assert.equal(hs.tide, 'on'); assert.equal(hs.catch, 'none'); assert.equal(hs.waves, 'none');
  for (const rows of [r, h]) {
    assert.equal(row(rows, 'moves').state, 'always');
    assert.equal(row(rows, 'view').state, 'picked'); assert.equal(row(rows, 'view').value, 'third');
    assert.deepEqual(row(rows, 'view').options.map((o) => [o.id, o.ready]), [['third', true], ['first', true]]);
  }
  assert.equal(row(r, 'catch').name, '捉团子兽'); assert.equal(row(r, 'catch').base, '捉精灵');
  // a part only where the data has it: 悬赏 in both of these; a game with no bounties has none (雪夜驿站)
  assert.equal(rs.bounties, 'always'); assert.equal(hs.bounties, 'always');
  const snow = { camp: JSON.parse(fs.readFileSync(new URL('../src/act/levels/snowpost.json', import.meta.url), 'utf8')) };
  const ss = state(partsOf('snowpost', snow));
  assert.equal(ss.bounties, 'none'); assert.equal(ss.line, 'on'); assert.equal(ss.waves, 'on');
  assert.deepEqual(row(r, 'fight').neededBy, ['守城']); // waves needs the fight
});

test('a part off is out of the game where a level is made — runtime, solver, sources — and its data is kept', () => {
  const a = apply('ranch', ranch, [{ op: 'part', id: 'life', v: false }]);
  assert.deepEqual(a.said, ['关掉地方的生气（东西还在，打开就回来）']);
  assert.deepEqual(a.game.camp.parts, { life: false });
  assert.equal(a.game.camp.pieces.length, ranch.camp.pieces.length); // the data stays
  assert.equal(row(partsOf('ranch', a.game), 'life').state, 'off');
  assert.deepEqual(check(R, 'ranch', a.game), []);
  // the runtime: the module is not made
  const on = makeScene(R, ranch.camp, { combat: true, phase: 'night' }).mods.map((m) => m.id);
  const off = makeScene(R, a.game.camp, { combat: true, phase: 'night' }).mods.map((m) => m.id);
  assert.ok(on.includes('life')); assert.ok(!off.includes('life'));
  // on again: the game as it was
  const b = apply('ranch', a.game, [{ op: 'part', id: 'life', v: true }]);
  assert.deepEqual(b.said, ['打开地方的生气']);
  assert.deepEqual(b.game.camp, ranch.camp);
  // the sources see it too: the creatures off, nothing gives a puff
  const c = apply('ranch', ranch, [{ op: 'part', id: 'catch', v: false }]);
  assert.ok(sourcesOf([{ id: 'ranch', spec: ranch.camp }]).puff);
  assert.ok(!sourcesOf([{ id: 'ranch', spec: c.game.camp }]).puff);
  // the game's choice goes to every level behind its gates (trip.js)
  const dungeon = Object.values(harbor.dungeons)[0];
  assert.deepEqual(withGame(dungeon, { ...harbor.camp, parts: { hook: false } }).parts, { hook: false });
});

test('the hook off on the sample: it builds, no hook is given, and the solver still plays it through', () => {
  const a = apply('harbor', harbor, [{ op: 'part', id: 'hook', v: false }]);
  assert.deepEqual(a.said, ['关掉钩索（东西还在，打开就回来）']);
  const level = buildLevel(withParts(a.game.camp));
  assert.ok(!level.give.includes('hook'));
  assert.ok(!MODS.find((m) => m.id === 'hook').uses(level));
  assert.deepEqual(check(R, 'harbor', a.game), []);
});

test('refused with the reason: a part the game cannot be finished without, one another needs, a view that is not one, a part every game has; first person is made', () => {
  const c = apply('ranch', ranch, [{ op: 'part', id: 'catch', v: false }]);
  assert.match(check(R, 'ranch', c.game).join('；'), /通不了关：悬赏「肥团子」做不完/);
  const f = apply('ranch', ranch, [{ op: 'part', id: 'fight', v: false }]);
  assert.deepEqual(checkParts('ranch', f.game), ['守城要有战斗，战斗关了']);
  assert.match(apply('ranch', ranch, [{ op: 'part', id: 'view', v: 'top' }]).why, /没有“top”这一种/); // from above is a way of playing (modes.js), not the body's camera
  assert.equal(apply('ranch', ranch, [{ op: 'part', id: 'view', v: 'first' }]).why, undefined); // SU.20: made
  assert.match(apply('ranch', ranch, [{ op: 'part', id: 'moves', v: false }]).why, /不能关/);
  assert.match(apply('ranch', ranch, [{ op: 'part', id: 'hook', v: true }]).why, /还没有钩索的东西/);
  assert.match(apply('ranch', ranch, [{ op: 'part', id: 'nope', v: false }]).why, /没有叫 nope 的部件/);
  assert.match(checkParts('ranch', { ...ranch, camp: { ...ranch.camp, parts: { view: 'top' } } }).join(), /视角没有“top”这一种/);
});

test('the model reads the parts and how to set them', () => {
  for (const [name, game] of [['ranch', ranch], ['harbor', harbor]]) {
    const text = partsContext(name, game);
    assert.match(text, /"op":"part"/);
    for (const p of PARTS) assert.ok(text.includes(`- ${p.id} `), `${name}: ${p.id}`);
    assert.ok(firstPrompt(name, game, '不要钩索').includes(text));
  }
  assert.match(partsContext('ranch', ranch), /- hook 钩索：.*现在：这个游戏里没有/);
  assert.match(partsContext('harbor', harbor), /- hook 钩索：.*现在：开着；能开关/);
  // where each gameplay hangs, from its own declaration (SC.14)
  assert.match(partsContext('ranch', ranch), /- waves 守城：.*挂在一局那层：玩家选在哪儿守、先打哪一个，代价是守不住就丢了这地方/);
});
