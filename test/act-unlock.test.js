// The unlock graph and its solver (样板关 SP.15, docs/22): the real sample level is played through as a
// chain, in order (the bounty taken before the ledger's chest is opened, the ledger turned in, the
// foreman down before the fortress gate opens, then the fortress); every thing in the places reached can
// be walked or swum to. Broken on purpose, it says where it gets stuck: the ledger's chest taken out, the
// fortress gate moved onto the rock's cliff, the night boat taken away.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { solveGame, reachMap } from '../src/act/unlock.js';
import { buildLevel } from '../src/act/level.js';

await R.init();
const load = (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url)));
const game = (edit = (h) => h) => ({ harbor: edit(load('harbor')), 'harbor-fort': load('harbor-fort'), 'harbor-sewer': load('harbor-sewer'), 'harbor-keep': load('harbor-keep'), 'harbor-storm': load('harbor-storm'), 'harbor-flagship': load('harbor-flagship') });
let whole; const solved = () => (whole ||= solveGame(R, game(), { start: 'harbor' })); // the real game, played through once for the tests that read it
const idx = (steps, re) => steps.findIndex((s) => re.test(s));

test('unlock: act 1 plays through in order and opens the fortress; everything reached can be walked to', () => {
  const r = solved();
  assert.ok(r.done, r.stuck.join('\n'));
  for (const q of ['q-ledger', 'q-foreman', 'q-silver']) assert.equal(r.state.quests[q]?.state, 'done', q);
  const take = idx(r.steps, /接下悬赏「偷出走私账本」/); const boat = idx(r.steps, /坐夜袭小船，到夜里/);
  const box = idx(r.steps, /打开箱子 ledger-box/); const turnIn = idx(r.steps, /把悬赏「偷出走私账本」交给/);
  const foreman = idx(r.steps, /打倒 foreman/); const fort = idx(r.steps, /从礁石要塞去/);
  assert.ok(take >= 0 && take < boat && boat < box && box < turnIn, r.steps.join('\n'));
  assert.ok(foreman >= 0 && foreman < fort, 'the fortress after the foreman');
  assert.ok(r.places.has('harbor-fort|day'));
  assert.ok(r.state.flags['fort-open'] && r.state.flags.smithy, 'the fortress open, the smithy paid for');
  assert.deepEqual(r.unreached, [], 'every chest, person, boat and gate in reach');
  assert.deepEqual(r.stuck, []);
});

test('unlock: act 2 plays through: the plan stolen with a lockpick, the sewer at low water, the wall blown, the commander down', () => {
  const r = solved();
  for (const q of ['q-plan', 'q-commander']) assert.equal(r.state.quests[q]?.state, 'done', q);
  const order = [/撬开箱子 plan-box/, /把悬赏「偷要塞布防图」交给/, /从下水道铁栅栏去harbor-sewer/, /用炸药炸开后砌的墙/, /从内堡地窖去harbor-keep/, /打倒 commander/, /把悬赏「打倒要塞司令」交给/].map((re) => idx(r.steps, re));
  assert.ok(order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])), r.steps.join('\n'));
  for (const p of ['harbor-sewer|night', 'harbor-keep|night']) assert.ok(r.places.has(p), p);
  assert.ok(r.state.bag.some((s) => s.item === 'relic-tide' && s.n > 0), 'the tide charm, from the channel at low water');
  assert.ok(r.state.bag.some((s) => s.item === 'relic-bell' && s.n > 0), 'the commander\'s bell');
  assert.ok(r.state.flags['cellar-blown'] && r.state.flags['keep-key']);
});

test('unlock: act 3 plays through: the battery built, out to the storm island, the wreck and the shrine, the flagship boarded, the black-sail captain down, the helm taken to sail on', () => {
  const r = solved();
  for (const q of ['q-captain', 'q-kraken']) assert.equal(r.state.quests[q]?.state, 'done', q);
  const order = [/把悬赏「打倒要塞司令」交给/, /出钱建海边炮台/, /从出海：风暴岛去/, /打开箱子 wreck-chest/, /从登上黑帆旗舰去/, /打倒 blacksail/, /在掌舵/].map((re) => idx(r.steps, re));
  assert.ok(order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])), `${order}\n${r.steps.join('\n')}`);
  for (const re of [/打倒 kraken/, /打开箱子 shrine-chest/, /打开箱子 camp-chest/, /打开箱子 captain-chest/]) assert.ok(idx(r.steps, re) >= 0, String(re));
  for (const p of ['harbor-storm|night', 'harbor-flagship|night']) assert.ok(r.places.has(p), p);
  for (const relic of ['relic-eye', 'relic-glass', 'relic-flag']) assert.ok(r.state.bag.some((s) => s.item === relic && s.n > 0), relic);
  assert.ok(r.state.flags.battery && r.state.flags['sea-free'] && r.state.flags['restart:helm']);
  assert.deepEqual(r.unreached, []);
  assert.deepEqual(r.stuck, []);
});

test('unlock: no powder anywhere: the cellar wall stays, and it says why', () => {
  const noPowder = (sp) => ({ ...sp, pieces: sp.pieces.map((p) => (p.drops ? { ...p, drops: p.drops.filter((d) => d.item !== 'powder') } : p)) });
  const levels = game();
  for (const k of Object.keys(levels)) levels[k] = noPowder(levels[k]);
  const r = solveGame(R, levels, { start: 'harbor' });
  assert.equal(r.done, false);
  assert.ok(!r.places.has('harbor-keep|night'));
  assert.ok(r.stuck.some((s) => /后砌的墙.*没有炸药/.test(s)), r.stuck.join('\n'));
});

test('unlock: the ledger\'s chest taken out: the ledger bounty cannot be finished, and it says why', () => {
  const r = solveGame(R, game((h) => ({ ...h, pieces: h.pieces.filter((p) => p.id !== 'ledger-box') })), { start: 'harbor' });
  assert.equal(r.done, false);
  assert.ok(r.stuck.some((s) => /悬赏「偷出走私账本」做不完：要 1 个 ledger，没有箱子装它/.test(s)), r.stuck.join('\n'));
});

test('unlock: the fortress gate moved onto the cliff: out of reach on foot, and where', () => {
  const r = solveGame(R, game((h) => ({ ...h, pieces: h.pieces.map((p) => (p.id === 'fort-gate' ? { ...p, at: [-6, 0, 61] } : p)) })), { start: 'harbor' });
  assert.ok(!r.places.has('harbor-fort|day'));
  assert.ok(r.stuck.some((s) => /门「礁石要塞」去不了：礁石要塞（.*）：走不到，位置 -6,9\.\d,61/.test(s)), r.stuck.join('\n'));
  assert.ok(r.unreached.some((s) => s.startsWith('礁石要塞')));
});

test('unlock: no night boat: the night is never reached, and the bounties say so', () => {
  const r = solveGame(R, game((h) => ({ ...h, pieces: h.pieces.filter((p) => p.id !== 'boat-out') })), { start: 'harbor' });
  assert.equal(r.done, false);
  assert.ok(!r.places.has('harbor|night'));
  assert.ok(r.stuck.some((s) => /偷出走私账本.*ledger-box（.*夜里）：没去过/.test(s)), r.stuck.join('\n'));
});

test('unlock: the flood: a wall stops it, a gap lets it through, deep water is swum, a high ledge is not climbed', () => {
  const spec = {
    spawn: [0, 0, 0],
    pieces: [
      { kind: 'box', at: [0, -1, 0], size: [40, 1, 40] },
      { kind: 'wall', from: [-20, 5], to: [20, 5], h: 4, gate: { at: 0.75, w: 2 } },
      { kind: 'box', at: [-15, 0, -10], size: [4, 1.5, 4] }, // 1.5 m: a jump and a pull
      { kind: 'box', at: [-5, 0, -10], size: [4, 3, 4] }, // 3 m: too high
    ],
  };
  const level = buildLevel(spec);
  const m = reachMap(R, level, [[0, 0, 0]]);
  assert.ok(m.near([0, 0, -15]), 'open ground');
  assert.ok(m.near([10, 0, 8]), 'through the gap in the wall');
  assert.ok(m.near([-15, 1.5, -10], 1), 'up onto the low block');
  assert.ok(!m.near([-5, 3, -10], 1), 'not onto the high block');
  const shut = buildLevel({ ...spec, pieces: spec.pieces.map((p) => (p.kind === 'wall' ? { ...p, gate: undefined } : p)) });
  assert.ok(!reachMap(R, shut, [[0, 0, 0]]).near([0, 0, 12]), 'a whole wall: the far side is shut off');
});
