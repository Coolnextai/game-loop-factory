// One sentence changes the game, with the model (样板关 SP.19, docs/22 §4). The model's part is stood in
// for by answers written the way it is asked to write them (remake.js SYSTEM), for the three sentences of
// the plan: "加个捉精灵" (a new kind of play: creatures that run, are stunned and caught, and a bounty for
// them), "夜里改成守城" (the night becomes holding the square against three waves, the last with a new,
// tougher kind of foe), "镇子改成雪山" (the world: snow, white ground, a new name, wolves for dogs).
// Each is applied to the real sample level, played through by the solver and must still be finishable
// with what was added reached. The new play is played for real in the physics: the waves come and are
// held, a creature runs, is stunned (never killed) and caught into the bag. A broken game is refused with
// the reason, a bad answer goes back to the model with what was wrong, and a kept sentence can be undone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { apply, check, gameOf, describe, remake, remakeAndKeep, ask } from '../src/act/remake.js';
import { readEdits, undoLast } from '../src/act/edit.js';
import { makeScene, run } from '../src/act/sim.js';
import { buildLevel } from '../src/act/level.js';

await R.init();
const load = async (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));
const game = await gameOf('harbor', load);

const SAY = {
  '加个捉精灵': { said: ['镇上多了会跑的海精灵'], changes: [{ op: 'critters', id: 'sprite', name: '海精灵', level: 'harbor', places: ['灯塔', '镇子广场', '码头'], phase: 'day', n: 3, color: '#7fd6ff', bounty: { who: 'keeper', n: 3, gold: 60 } }], cannot: [] },
  '夜里改成守城': { said: ['夜里要守住广场'], changes: [{ op: 'kind', id: 'raider', base: 'brute', name: '夜袭头目', hp: 30, dmg: 1.5, scale: 1.3, color: '#7a2b2b' }, { op: 'waves', level: 'harbor', place: '镇子广场', phase: 'night', waves: [['skirmisher', 'skirmisher'], ['skirmisher', 'brute', 'dog'], ['raider', 'skirmisher']], gold: 80 }], cannot: ['城墙和城门还盖不出来'] },
  '镇子改成雪山': { said: ['下雪了'], changes: [{ op: 'theme', levels: 'all', colors: { sand: '#e9edf2', grass: '#f4f7fa', rock: '#a9b0b8', path: '#cfc8bf', stone: '#d9dde2' }, sky: '#dfe6ee', weather: 'snow' }, { op: 'rename', level: 'harbor', name: '雪山小镇' }, { op: 'kind', id: 'wolf', base: 'dog', name: '雪狼', hp: 5, color: '#e8eef5' }, { op: 'swap', level: 'all', from: 'dog', to: 'wolf' }], cannot: ['山还是原来的高度，地形改不了'] },
};
const tried = (text) => { const a = apply('harbor', game, SAY[text].changes); assert.ok(!a.why, a.why); return a; };

test('remake: what the model is told is the game by name: its places, foes, items, bounties, people', () => {
  const d = describe('harbor', game);
  assert.deepEqual(d.levels.map((l) => l.id).sort(), ['harbor', 'harbor-flagship', 'harbor-fort', 'harbor-keep', 'harbor-sewer', 'harbor-storm']);
  const h = d.levels.find((l) => l.id === 'harbor');
  assert.equal(h.name, '外港岛'); assert.deepEqual(h.phases, ['day', 'night']);
  for (const p of ['镇子广场', '灯塔', '码头']) assert.ok(h.places.includes(p), p);
  assert.equal(d.levels.find((l) => l.id === 'harbor-fort').name, '礁石要塞');
  assert.ok(d.foeKinds.brute && d.items.some((i) => i.id === 'ledger') && d.bounties.some((q) => q.id === 'q-ledger') && d.people.some((p) => p.id === 'keeper'));
  assert.ok(JSON.stringify(d).length < 6000, 'short enough to send every time');
});

test('remake: "加个捉精灵": three creatures round the town, a bounty for them; still finishable, every one caught by the solver', () => {
  const a = tried('加个捉精灵');
  assert.equal(a.added.critters.length, 3);
  assert.ok(a.game.camp.foeKinds.sprite.critter && a.game.camp.items.some((i) => i.id === 'sprite'));
  assert.ok(a.game.camp.pieces.find((p) => p.id === 'keeper').quests.includes('q-sprite'));
  assert.match(a.said.join('\n'), /3 只海精灵/);
  assert.deepEqual(check(R, 'harbor', a.game, a.added), []);
});

test('remake: "夜里改成守城": at night the square is held against three waves, the last with a new, tougher kind; still finishable', () => {
  const a = tried('夜里改成守城');
  const h = a.game.camp;
  assert.equal(h.waves.phase, 'night'); assert.equal(h.waves.name, '镇子广场');
  assert.equal(new Set(h.pieces.filter((p) => p.wave).map((p) => p.wave)).size, 3);
  assert.ok(h.foeKinds.raider.attacks[0].dmg > 3, 'the new kind hits harder than a brute');
  const night = buildLevel(h, { phase: 'night' }); const day = buildLevel(h, { phase: 'day' });
  assert.ok(night.waves && !day.waves, 'held only at night');
  assert.deepEqual(check(R, 'harbor', a.game, a.added), []);
});

test('remake: "镇子改成雪山": snow over every place, white ground, the town renamed, wolves for dogs; still finishable', () => {
  const a = tried('镇子改成雪山');
  for (const s of [a.game.camp, ...Object.values(a.game.dungeons)]) assert.equal(s.theme.weather, 'snow');
  assert.equal(a.game.camp.title, '雪山小镇'); assert.equal(a.game.camp.name, 'harbor', 'the id stays (saves, the guide)');
  assert.equal(buildLevel(a.game.camp).theme.colors.grass, '#f4f7fa');
  assert.ok(a.game.camp.pieces.some((p) => p.type === 'wolf') && !a.game.camp.pieces.some((p) => p.type === 'dog'));
  assert.deepEqual(check(R, 'harbor', a.game, a.added), []);
});

test('remake: a changed game that can no longer be finished is refused, with why', () => {
  const a = tried('镇子改成雪山');
  a.game.camp.pieces = a.game.camp.pieces.filter((p) => p.id !== 'ledger-box');
  const why = check(R, 'harbor', a.game, a.added);
  assert.ok(why.some((w) => /通不了关/.test(w) && /走私账本|ledger/.test(w)), why.join('\n'));
  // and answers that name what is not there never get as far as the solver
  assert.match(apply('harbor', game, [{ op: 'waves', level: 'harbor', place: '火山口', waves: [['brute']] }]).why, /火山口/);
  assert.match(apply('harbor', game, [{ op: 'kind', id: 'ghost', base: 'dragon' }]).why, /dragon/);
  assert.match(apply('harbor', game, [{ op: 'theme', weather: 'sandstorm' }]).why, /sandstorm/);
});

test('remake: a bad answer goes back to the model with what was wrong; the next is kept, undone in one step', async () => {
  const asked = [];
  const answers = [{ said: [], changes: [{ op: 'critters', id: 'sprite', name: '海精灵', level: 'harbor', places: ['火山口'], n: 3 }], cannot: [] }, SAY['加个捉精灵']];
  const store = new Map(); const ls = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  const r = await remakeAndKeep(R, ls, 'harbor', game, [], '加个捉精灵', { answer: async (m) => { asked.push(m.map((x) => x.content).join('\n')); return answers.shift(); } });
  assert.ok(!r.why, r.why);
  assert.equal(asked.length, 2);
  assert.match(asked[0], /玩家说：「加个捉精灵」/); assert.match(asked[0], /镇子广场/);
  assert.match(asked[1], /火山口/, 'the problem was sent back');
  const kept = readEdits(ls, 'harbor');
  assert.equal(kept.history.length, 1); assert.ok(kept.game.camp.foeKinds.sprite);
  assert.deepEqual(undoLast(ls, 'harbor').text, '加个捉精灵');
  assert.equal(readEdits(ls, 'harbor'), null, 'back to the game as it was');
  // a sentence the model cannot do: nothing changes, and it says what it cannot do
  const no = await remake(R, 'harbor', game, '加一座会飞的城堡', { answer: async () => ({ said: [], changes: [], cannot: ['会飞的城堡还做不出来'] }) });
  assert.ok(no.why); assert.deepEqual(no.cannot, ['会飞的城堡还做不出来']);
});

// ------------------------------------------------------------ the new play, played for real

const ITEMS = [{ id: 'sprite', name: '海精灵', kind: 'material', stack: 10, value: 15 }];
const arena = (pieces, more = {}) => ({ name: 't', spawn: [0, 0, 0], killY: -20, items: ITEMS, pieces: [{ kind: 'box', at: [0, -1, 0], size: [80, 1, 80] }, ...pieces], ...more });
const evs = (tr, type) => tr.flatMap((s) => [...(s.events || []), ...(s.mods || [])]).filter((e) => e.type === type); // the fight's and the modules' (the world's echo left out)
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
// the hero goes at the nearest of these foes still up and cuts at it (real blows), its own life kept full
const fight = (sc, ids, seconds) => run(sc, seconds, (t, ch) => {
  sc.cb.hero.hp = sc.cb.hero.hpMax;
  const live = sc.cb.foes.filter((f) => ids.includes(f.id) && !f.dormant && !sc.cb.isDown(f.id)).sort((a, b) => flat(a.ch.feet, ch.feet) - flat(b.ch.feet, ch.feet));
  const f = live[0]; if (!f) return {};
  const d = flat(f.ch.feet, ch.feet);
  return { move: d > 1.5 ? [(f.ch.feet[0] - ch.feet[0]) / d, (f.ch.feet[2] - ch.feet[2]) / d] : [0, 0], lock: Math.round(t * 60) % 120 === 0, attack: d < 2.4 && Math.round(t * 60) % 18 === 0 };
});

test('waves, played: walking up to the square starts them; each wave comes only when the last is down; held, the flag and the gold', () => {
  const ids = ['a1', 'a2', 'b1', 'b2', 'c1'];
  const wave = (id, n, at) => ({ kind: 'foe', id, type: 'dog', at, yaw: 180, wave: n });
  const spec = arena([wave('a1', 1, [3, 0, 20]), wave('a2', 1, [-3, 0, 20]), wave('b1', 2, [4, 0, 18]), wave('b2', 2, [-4, 0, 18]), wave('c1', 3, [0, 0, 21])],
    { waves: { at: [0, 12], r: 6, gap: 2, gold: 50, flag: 'held', name: '广场' }, start: { gold: 0 } });
  const sc = makeScene(R, spec, { combat: true });
  const cb = sc.cb;
  run(sc, 1); assert.ok(cb.foes.every((f) => f.dormant), 'nobody before the hero comes');
  const tr = run(sc, 3, (t, ch) => ({ move: ch.feet[2] < 9 ? [0, 1] : [0, 0] }));
  assert.equal(evs(tr, 'waves-start').length, 1);
  assert.ok(!cb.foes.find((f) => f.id === 'a1').dormant && cb.foes.find((f) => f.id === 'b1').dormant, 'the first wave only');
  const tr2 = fight(sc, ids, 40);
  const order = evs(tr2, 'wave').map((e) => e.n);
  assert.deepEqual(order, [2, 3]);
  assert.equal(evs(tr2, 'held').length, 1);
  assert.ok(ids.every((id) => cb.isDown(id)), 'all felled by real blows');
  assert.ok(sc.world.state.flags.held); assert.equal(sc.world.state.wallet.gold, 50);
});

test('catching, played: the creature runs from the hero; struck down it is stunned, not killed; F catches it into the bag', () => {
  const spec = arena([{ kind: 'foe', id: 's1', type: 'sprite', at: [0, 0, 8], yaw: 0, catch: 'sprite', watch: false }],
    { foeKinds: { sprite: { base: 'dog', name: '海精灵', critter: true, hp: 4, speed: 4.2, flee: 7, notice: 9, dazed: 6, scale: 0.6 } }, start: { gold: 0 } });
  const sc = makeScene(R, spec, { combat: true });
  const s = sc.cb.foes.find((f) => f.id === 's1');
  run(sc, 0.5);
  const d0 = flat(s.ch.feet, sc.ch.feet);
  run(sc, 1.5, () => ({ move: [0, 1], walk: true }));
  assert.ok(s.ch.feet[2] > 9.5, `it ran (${s.ch.feet[2].toFixed(1)}, started 8; ${d0.toFixed(1)} m off)`);
  // F while it is up: not yet
  const early = run(sc, 0.2, () => ({ talk: true }));
  assert.ok(!evs(early, 'caught').length);
  // chased down at a sprint and cut: stunned, never killed
  let dazed = false;
  const tr = run(sc, 20, (t, ch) => {
    sc.cb.hero.hp = sc.cb.hero.hpMax;
    if (s.dazed > 0) { dazed = true; return {}; }
    const d = flat(s.ch.feet, ch.feet);
    return { move: [(s.ch.feet[0] - ch.feet[0]) / d, (s.ch.feet[2] - ch.feet[2]) / d], sprint: d > 2, attack: d < 2.3 && Math.round(t * 60) % 16 === 0 };
  });
  assert.ok(dazed && evs(tr, 'dazed').length, 'stunned');
  assert.ok(s.hp > 0 && !sc.cb.isDown('s1'), 'not killed');
  const tr2 = run(sc, 1.2, (t, ch) => { const d = flat(s.ch.feet, ch.feet); return d > 1.2 ? { move: [(s.ch.feet[0] - ch.feet[0]) / d, (s.ch.feet[2] - ch.feet[2]) / d], walk: true } : { talk: Math.round(t * 60) % 10 < 5 }; });
  assert.equal(evs(tr2, 'caught').length, 1);
  assert.ok(sc.world.state.bag.some((x) => x.item === 'sprite' && x.n === 1), JSON.stringify(sc.world.state.bag));
  assert.ok(s.gone);
});

test('remake: where the page cannot reach the model, it says so and where it does work; the key goes only to the model', async () => {
  const seen = [];
  await assert.rejects(ask('k', [], { fetchImpl: async (url) => { seen.push(url); throw new TypeError('Failed to fetch'); } }), /连不上模型.*命令行/);
  assert.deepEqual(seen, ['https://api.deepseek.com/chat/completions']);
});
