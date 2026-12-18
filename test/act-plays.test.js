// Gameplays (plan SB.5, src/act/plays.js; docs/28 §1). A gameplay is declared, not coded per game: its goal and how it
// is won and lost (read from the modules' own readouts), its loop, the mode each phase of a run starts in, the base it
// stands on. Tower defence is the first: before the first wave the view goes up to put things down, when the foes come
// it goes down to the body; the win and the loss are said once. On a made-up yard (no game's) and on the snow post.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { buildLevel } from '../src/act/level.js';
import { PLAYS, BASES, AFTER, checkPlay, checkGrowOf, GROW_SIDES, checkPlaysOf, playWords, nextWords } from '../src/act/plays.js';
import { nextRun } from '../src/act/world.js';
import { configOf } from '../src/act/config.js';
import { MODS } from '../src/act/mods/index.js';
import { MODES } from '../src/act/modes.js';
import { gameOf, describe } from '../src/act/remake.js';

await R.init();
const load = (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));
const plays = (tr) => tr.flatMap((s) => s.plays || []);

// a yard: a kept well in the south, one way in from the north; foes come from a spawn point in two waves
const bow = { id: 'bow', name: '弓台', cost: 30, hp: 8, shoots: { r: 12, every: 0.8, dmg: 1 } };
const yard = ({ prep = 2, guardHp = 10 } = {}) => ({
  name: 'yard', spawn: [30, 0, -30], start: { gold: 100 }, plays: ['td'],
  foeKinds: { walker: { base: 'dog', name: '走的', hp: 3, speed: 3, notice: 0, gnaw: 1 } },
  line: { guard: { name: '水井', at: [0, -20], hp: guardHp, r: 2 }, lanes: [{ id: 'a', name: '北门', path: [[0, 30], [0, -16]] }], builds: [bow], free: true },
  waves: { at: [0, -20], r: 60, gap: 2, prep, name: '水井', table: [{ budget: 3, kinds: ['walker'] }, { budget: 3, kinds: ['walker'] }] },
  pieces: [
    { kind: 'box', id: 'floor', at: [0, -1, 0], size: [90, 1, 90] },
    { kind: 'spawner', id: 'gate-n', at: [0, 0, 30], lane: 'a' },
  ],
});

test('a gameplay is declared: goal, loop, the mode of each phase, the base it stands on; tower defence is the first', () => {
  const td = PLAYS.td;
  assert.deepEqual(checkPlay(td, { modes: MODES.map((m) => m.id), mods: MODS.map((m) => m.id) }), []);
  assert.deepEqual(td.modes.phases, { prep: 'top', fight: 'body' });
  for (const b of td.needs) assert.ok(BASES[b], b);
  const bad = checkPlay({ id: 'x', name: '怪', goal: { win: 'a', lose: 'b', won: { mod: 'nope', is: 'x' } }, loop: {}, modes: { phases: { prep: 'fly' } }, needs: ['magic'], mods: ['nope'] }, { modes: ['body'], mods: ['line'] }).join('；');
  for (const w of ['赢由 nope 说', '一趟', '操作模式 fly', '底座', '没有 nope 这个模块']) assert.ok(bad.includes(w), `${w}: ${bad}`);
  assert.match(checkPlaysOf(['farm']).join(), /没有叫 farm 的玩法/);
  assert.match(checkPlaysOf(['td'], ['waves']).join(), /要有模块 line/);
  assert.throws(() => buildLevel({ name: 'x', pieces: [], plays: ['farm'] }), /玩法：/);
  const w = playWords(td);
  assert.match(w, /^塔防：/); assert.match(w, /赢：守住每一波；输：守的东西被打穿/); assert.match(w, /底座：.*放置/);
});

test('a run of tower defence: up to put things before the first wave, down to the body when it comes, the win said once', { timeout: 180000 }, () => {
  const sc = makeScene(R, yard(), { combat: true });
  assert.deepEqual(sc.plays.list.map((p) => p.id), ['td']);
  assert.deepEqual(sc.modes.list.map((m) => m.id), ['body', 'top'], 'something can be put: the view from above is there');
  const first = run(sc, 0.1);
  assert.equal(sc.plays.wanted, 'top', 'getting ready: from above');
  assert.match(plays(first)[0].text, /布防/);
  const L = sc.mods.find((m) => m.id === 'line');
  for (const at of [[3, 0, -4], [-3, 0, -4], [0, 0, -10]]) assert.ok(L.buildAt(at, 'bow'));
  const tr = [];
  for (let t = 0; t < 70 && !sc.plays.readout().td.end; t += 1) tr.push(...run(sc, 1));
  const ev = plays(tr);
  assert.deepEqual(ev.filter((e) => e.type === 'play-phase').map((e) => e.phase), ['fight'], 'one phase change: the fight');
  assert.equal(sc.plays.wanted, 'body', 'the foes came: down to the body');
  assert.deepEqual(ev.filter((e) => e.type.startsWith('play-') && e.type !== 'play-phase').map((e) => e.type), ['play-won']);
  assert.match(ev.at(-1).text, /第 1 夜赢了：守住每一波/);
  run(sc, 1); assert.equal(plays(run(sc, 1)).length, 0, 'said once');
});

test('nothing put, a thin well: the loss is said, and nothing after it', { timeout: 180000 }, () => {
  const sc = makeScene(R, yard({ prep: 0, guardHp: 2 }), { combat: true });
  const tr = [];
  for (let t = 0; t < 70 && !sc.plays.readout().td.end; t += 1) tr.push(...run(sc, 1));
  const ends = plays(tr).filter((e) => e.type !== 'play-phase');
  assert.deepEqual(ends.map((e) => e.type), ['play-lost'], JSON.stringify(plays(tr)));
  assert.match(ends[0].text, /守的东西被打穿/);
});

test('a game without the modules a gameplay needs does not play it; the model is told what the game is played for', async () => {
  const sc = makeScene(R, { name: 'x', spawn: [0, 0, 0], plays: ['td'], pieces: [{ kind: 'box', at: [0, -1, 0], size: [20, 1, 20] }] }, { combat: true });
  assert.deepEqual(sc.plays.list, []);
  run(sc, 0.2); assert.equal(sc.plays.wanted, undefined);
  const g = await gameOf('snowpost', async (n) => load(n)); g.camp.plays = ['td'];
  const d = describe('snowpost', g);
  assert.match(d.levels[0].plays[0], /^塔防：.*赢：守住每一波/);
  assert.equal(describe('ranch', await gameOf('ranch', async (n) => load(n))).levels[0].plays, undefined, 'the ranch is not one');
});

test('the snow post as tower defence: at night it starts from above, the fight brings the body', { timeout: 120000 }, () => {
  const sc = makeScene(R, { ...load('snowpost'), plays: ['td'] }, { combat: true, phase: 'night' });
  assert.deepEqual(sc.plays.list.map((p) => p.id), ['td']);
  run(sc, 0.1);
  assert.equal(sc.plays.wanted, 'top');
});

// every gameplay says what comes after a run (the user, 12-16: "打完之后就没有后续了，这是一个问题"): one without it is
// refused; tower defence goes on to the next night, harder, and the run won says so; on the snow post too (not one game's)
test('a gameplay says what comes after a run; the run won goes on to the next, harder (the yard, the snow post)', async () => {
  const { after, ...bare } = PLAYS.td;
  assert.ok(checkPlay(bare, { modes: ['body', 'top'], mods: ['line', 'waves'] }).some((b) => /赢了以后接着是什么/.test(b)));
  assert.ok(checkPlay({ ...PLAYS.td, after: { won: { go: 'end' }, lost: { go: 'again' } } }, { modes: ['body', 'top'], mods: ['line', 'waves'] }).length);
  assert.deepEqual(Object.keys(AFTER), ['stay', 'next', 'again']);
  assert.equal(PLAYS.pets.after.won.go, 'stay');
  assert.match(playWords(PLAYS.td), /赢了以后：接着下一趟/);
  // the yard won: the play says it, with what comes after and which run it was
  const sc = makeScene(R, { ...yard(), harder: { hp: 0.3, carry: 0.5 } }, { combat: true });
  const L = sc.mods.find((m) => m.id === 'line');
  L.buildAt([0, 0, -10], 'bow'); L.buildAt([3, 0, -12], 'bow');
  const won = plays(run(sc, 120)).find((e) => e.type === 'play-won');
  assert.ok(won, 'the yard is held');
  assert.deepEqual([won.after, won.run, won.text], ['next', 1, '第 1 夜赢了：守住每一波']);
  const n = nextRun(sc.world.meta(), { ...yard(), harder: { hp: 0.3, carry: 0.5 } });
  assert.equal(n.meta.stats.cycle, 1);
  const sc2 = makeScene(R, { ...yard(), harder: { hp: 0.3, carry: 0.5 } }, { combat: true, meta: n.meta });
  assert.equal(sc2.cb.foes.find((f) => f.type === 'walker').hpMax, 4, 'thicker the next night: 3 → 4');
  assert.equal(sc2.world.state.wallet.gold, 100 + n.carried);
  // the snow post: from the second night the repeater, from the third the big snowballs
  const snow = (await gameOf('snowpost', load)).camp;
  assert.deepEqual(nextWords(snow, 0, { unit: '夜' }), ['敌人比第一夜血多 20%、打人疼 15%', '能用上新的：连弩台']);
  assert.deepEqual(nextWords(snow, 1, { unit: '夜' }), ['敌人比第一夜血多 40%、打人疼 30%', '新敌人：大雪滚子（替下雪滚子）']);
  const s0 = makeScene(R, snow, { combat: true }); const s1 = makeScene(R, snow, { combat: true, meta: nextRun(s0.world.meta(), snow).meta });
  const post = snow.pieces.find((p) => p.kind === 'post').id;
  assert.equal(s0.mods.find((m) => m.id === 'line').build(post, 'repeater'), false, 'the first night: no repeater');
  assert.equal(s1.mods.find((m) => m.id === 'line').build(post, 'repeater'), true, 'the second: there it is');
  assert.ok(buildLevel(snow, { meta: { ...nextRun(s0.world.meta(), snow).meta, stats: { cycle: 2 } } }).foes.some((f) => f.type === 'bigball'));
  // what each round adds is set like anything else (config.js: the model reads it and changes it with op set)
  const h = configOf('oasis', await gameOf('oasis', load)).find((c) => c?.id === 'harder');
  assert.ok(h && h.entries[0].values.carry === 0.5 && h.entries[0].values.more === 0.25, JSON.stringify(h?.entries?.[0]?.values));
});

test('a gameplay says what keeps growing (SB.5b): the foes, ours and the hero; money with two uses at least', () => {
  const td = PLAYS.td;
  assert.deepEqual(checkGrowOf(td), []);
  for (const k of Object.keys(GROW_SIDES)) assert.ok(td.grow[k].in && td.grow[k].across, `${k}: in a night and from night to night`);
  assert.ok(td.grow.money.to.length >= 3, 'put, make better, the hero: one purse three ways (T5)');
  const { grow, ...bare } = td;
  assert.match(checkPlay(bare, { modes: MODES.map((m) => m.id), mods: MODS.map((m) => m.id) }).join(' '), /什么在涨/);
  const one = { ...td, grow: { ...grow, hero: {} } };
  assert.match(checkGrowOf(one).join(' '), /人物不涨/);
  const stuck = { ...td, grow: { ...grow, enemy: { in: 'x' }, ours: { in: 'y' }, hero: { in: 'z' } } };
  assert.match(checkGrowOf(stuck).join(' '), /一趟接一趟什么都不涨/);
  const poor = { ...td, grow: { ...grow, money: { from: ['杀怪'], to: ['摆新的'] } } };
  assert.match(checkGrowOf(poor).join(' '), /两个去处/);
  assert.match(playWords(td), /越打越强/);
});
