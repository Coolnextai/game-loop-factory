// Where foes come from and when (plan SB.4, src/act/spawns.js): a wave table says each wave's budget, its kinds and
// its spawn points, and the level makes the foes asleep there; the waves module wakes them wave by wave, tells the
// player what comes next and from which side, and lets a hurt hero breathe longer. A made-up field (no game's), and
// the two games that place their waves by hand still play as they did.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { buildLevel } from '../src/act/level.js';
import { checkTable, fillTable, dirWord, waveWords, threatOf } from '../src/act/spawns.js';
import { gameOf, apply, check, describe } from '../src/act/remake.js';

await R.init();
const evs = (tr, type) => tr.flatMap((s) => [...(s.events || []), ...(s.mods || [])]).filter((e) => e.type === type);
const mod = (sc, id) => sc.mods.find((m) => m.id === id);
const load = (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));

// a field with a camp in the middle; one way in from the north (+z), one from the east (-x)
const field = (table, more = {}) => ({
  name: 'field', spawn: [0, 0, 0], killY: -20,
  foeKinds: { ogre: { base: 'brute', name: '食人魔', threat: 3 }, imp: { base: 'skirmisher', name: '小鬼' } },
  waves: { at: [0, 0], r: 6, gap: 3, name: '营地', table },
  pieces: [
    { kind: 'box', at: [0, -1, 0], size: [80, 1, 80] },
    { kind: 'spawner', id: 'north', at: [0, 0, 28] },
    { kind: 'spawner', id: 'east', at: [-28, 0, 0] },
  ],
  ...more,
});
const TABLE = [
  { budget: 3, kinds: ['imp'], from: ['north'] },
  { budget: 5, kinds: ['imp', 'ogre'], from: ['east'] },
];

test('the words: which side, what comes', () => {
  assert.equal(dirWord([0, 0, 0], [0, 0, 20]), '北边');
  assert.equal(dirWord([0, 0, 0], [-20, 0, 0]), '东边');
  assert.equal(dirWord([0, 0, 0], [20, 0, -20]), '西南');
  assert.equal(dirWord([0, 0, 0], [1, 0, 1]), '近处');
  assert.equal(waveWords([{ name: '狼', at: [0, 0, 20] }, { name: '狼', at: [1, 0, 20] }, { name: '头狼', at: [0, 0, 22] }], [0, 0, 0]), '狼×2、头狼，从北边来');
  assert.equal(threatOf({ threat: 3 }), 3); assert.equal(threatOf(null), 1);
});

test('a table is checked: budget, kinds, spawn points, a budget too small for any kind', () => {
  const sp = [{ id: 'north', at: [0, 0, 28] }];
  const kindOf = (k) => ({ ogre: { threat: 3 } }[k] || null);
  assert.deepEqual(checkTable(TABLE.slice(0, 1), sp, { kindOf }), []);
  const bad = checkTable([{ budget: 0, kinds: [] }, { budget: 2, kinds: ['ogre'], from: ['south'] }, { budget: 2, kinds: ['ghost'] }], sp, { kindOf, known: (k) => k !== 'ghost' });
  assert.ok(bad.some((b) => b.includes('预算（budget）要大于 0')), bad.join('；'));
  assert.ok(bad.some((b) => b.includes('kinds')));
  assert.ok(bad.some((b) => b.includes('没有叫 south 的刷怪点')));
  assert.ok(bad.some((b) => b.includes('连一个最便宜的敌人（3）都不够')));
  assert.ok(bad.some((b) => b.includes('没有叫 ghost 的敌人种类')));
  assert.ok(checkTable([], sp)[0].includes('至少要有一波'));
  assert.ok(checkTable(TABLE, [])[0].includes('没有刷怪点'));
  assert.throws(() => buildLevel(field([{ budget: 3, kinds: ['imp'], from: ['west'] }])), /波次表：.*没有叫 west 的刷怪点/);
});

test('a table fills the waves: each budget spent on its kinds, at its spawn points, asleep; the same every time', () => {
  const kindOf = (k) => ({ ogre: { threat: 3 } }[k] || null);
  const sp = [{ id: 'north', at: [0, 0, 28] }, { id: 'east', at: [-28, 0, 0] }];
  const a = fillTable(TABLE, sp, kindOf, 3); const b = fillTable(TABLE, sp, kindOf, 3);
  assert.deepEqual(a, b, 'seeded');
  const w1 = a.filter((f) => f.wave === 1); const w2 = a.filter((f) => f.wave === 2);
  assert.equal(w1.length, 3); assert.ok(w1.every((f) => f.type === 'imp' && f.from === 'north'));
  const spent = w2.reduce((n, f) => n + threatOf(kindOf(f.type)), 0);
  assert.ok(spent <= 5 && spent >= 4, `wave 2 spent ${spent} of 5`);
  assert.ok(w2.every((f) => f.from === 'east' && Math.abs(f.at[2]) < 6), 'from the east');
  assert.equal(new Set(a.map((f) => f.id)).size, a.length, 'ids differ');
  assert.equal(new Set(w1.map((f) => f.at.join())).size, w1.length, 'not on top of each other');
  const L = buildLevel(field(TABLE));
  assert.equal(L.foes.filter((f) => f.wave).length, L.foes.length);
  assert.ok(L.foes.every((f) => f.wake === `wave-${f.wave}`), 'asleep till its wave');
  assert.ok(L.spots.some((s) => s.kind === 'spawner' && s.id === 'north'));
});

test('played: the next wave is told before it comes (what, from where); it comes from there and makes for the camp', () => {
  const sc = makeScene(R, field(TABLE, { waves: { at: [0, 0], r: 6, gap: 3, prep: 2, name: '营地', table: TABLE } }), { combat: true });
  const tr = run(sc, 0.5);
  const told = evs(tr, 'wave-next')[0];
  assert.ok(told && told.n === 1 && told.what === '小鬼×3，从北边来', JSON.stringify(told));
  assert.ok(mod(sc, 'waves').chips().some((c) => c.text === '下一波：小鬼×3，从北边来'));
  const tr2 = run(sc, 2);
  assert.equal(evs(tr2, 'waves-start').length, 1);
  const w1 = sc.cb.foes.filter((f) => f.id.startsWith('w1-'));
  assert.equal(w1.length, 3); assert.ok(w1.every((f) => !f.dormant && f.aware), 'awake and coming');
  const z0 = Math.min(...w1.map((f) => f.ch.feet[2]));
  run(sc, 3);
  const z1 = Math.min(...w1.map((f) => f.ch.feet[2]));
  assert.ok(z0 > 24 && z1 < z0 - 5, `from the north toward the camp: ${z0.toFixed(1)} -> ${z1.toFixed(1)}`);
  assert.ok(sc.cb.foes.filter((f) => f.id.startsWith('w2-')).every((f) => f.dormant), 'the next wave still asleep');
  // the first wave down: the next is told at once, from the east, before it comes
  for (const f of w1) f.gone = true;
  const tr3 = run(sc, 0.2);
  const next = evs(tr3, 'wave-next')[0];
  assert.ok(next && next.n === 2 && /从东边来$/.test(next.what) && /食人魔|小鬼/.test(next.what), JSON.stringify(next));
  assert.equal(evs(tr3, 'wave').length, 0, 'not yet: the lull first');
  const tr4 = run(sc, 3.2);
  assert.equal(evs(tr4, 'wave')[0]?.n, 2);
  assert.equal(mod(sc, 'waves').readout().next, null, 'nothing told while a wave is on');
});

test('a hurt hero gets a longer lull before the next wave', () => {
  const lullOf = (hp) => {
    const sc = makeScene(R, field(TABLE), { combat: true });
    run(sc, 0.3);
    for (const f of sc.cb.foes.filter((x) => x.id.startsWith('w1-'))) f.gone = true;
    sc.cb.hero.hp = hp * sc.cb.hero.hpMax;
    let t = 0;
    for (; t < 10; t += 0.1) { const tr = run(sc, 0.1); if (evs(tr, 'wave').length) break; sc.cb.hero.hp = hp * sc.cb.hero.hpMax; }
    return t;
  };
  const well = lullOf(1); const hurt = lullOf(0.3);
  assert.ok(Math.abs(well - 3) < 0.4, `well: ${well.toFixed(1)} s`);
  assert.ok(Math.abs(hurt - 3 * 1.6) < 0.5, `hurt: ${hurt.toFixed(1)} s`);
});

test('games that place their waves by hand play as before, and are told what comes next', () => {
  for (const [name, phase] of [['ranch', 'night'], ['snowpost', null]]) {
    const spec = load(name);
    const L = buildLevel(spec, { phase });
    const hand = (spec.pieces || []).filter((p) => p.kind === 'foe' && p.wave && (!p.phase || p.phase === L.phase)).length;
    assert.equal(L.foes.filter((f) => f.wave).length, hand, `${name}: the same foes in its waves`);
    const sc = makeScene(R, spec, { combat: true, ...(phase ? { phase } : {}) });
    const w = mod(sc, 'waves');
    const at = sc.level.waves.at;
    sc.ch.teleport([at[0], (sc.level.groundAt?.(at[0], at[1]) ?? 0) + 0.1, at[1]], 0);
    const tr = run(sc, 0.5);
    const told = evs(tr, 'wave-next')[0] || evs(tr, 'waves-start')[0];
    assert.ok(told, `${name}: the waves begin`);
    if (sc.level.waves.prep) assert.match(w.readout().next, /，从.+来$/, `${name}: told what comes`);
  }
});

test('a wave\'s spare foes come only when the hero has it easy, and are told so; else the wave is held without them', () => {
  const table = [TABLE[0], { ...TABLE[1], spare: 2 }];
  const play = (hp) => {
    const sc = makeScene(R, field(table), { combat: true });
    run(sc, 0.3);
    for (const f of sc.cb.foes.filter((x) => x.id.startsWith('w1-'))) f.gone = true;
    sc.cb.hero.hp = hp * sc.cb.hero.hpMax;
    const told = evs(run(sc, 0.2), 'wave-next')[0];
    run(sc, 3.5);
    const spares = sc.cb.foes.filter((f) => f.wake === 'wave-2-spare');
    return { sc, told, spares };
  };
  const easy = play(1);
  assert.equal(easy.spares.length, 2, 'two imps of spare');
  assert.ok(easy.told.more && easy.told.text.endsWith('（打得轻松，多来几个）'), JSON.stringify(easy.told));
  assert.ok(easy.spares.every((f) => !f.dormant), 'they came');
  const hard = play(0.6);
  assert.ok(!hard.told.more);
  assert.ok(hard.spares.every((f) => f.dormant), 'they stay away');
  for (const f of hard.sc.cb.foes.filter((x) => x.id.startsWith('w2-') && x.wake !== 'wave-2-spare')) f.gone = true;
  const tr = run(hard.sc, 0.2);
  assert.equal(evs(tr, 'held').length, 1, 'held without them');
});

test('a boss with the last wave: over its budget, named before it comes, a warning when it comes, its health on the status line, its rage its kind\'s', () => {
  const table = [TABLE[0], { budget: 2, kinds: ['imp'], from: ['east'], boss: 'boss' }];
  assert.match(checkTable([{ budget: 2, kinds: ['imp'], boss: 'ghost' }], [{ id: 'n', at: [0, 0, 9] }], { known: (k) => k !== 'ghost' }).join(), /首领（boss）.*ghost/);
  const L = buildLevel(field(table));
  const b = L.foes.find((f) => f.boss);
  assert.ok(b && b.wave === 2 && b.type === 'boss' && b.id === 'w2-boss-boss', JSON.stringify(b));
  assert.equal(L.foes.filter((f) => f.wave === 2).length, 3, 'two imps and the boss');
  const sc = makeScene(R, field(table), { combat: true });
  run(sc, 0.3);
  for (const f of sc.cb.foes.filter((x) => x.id.startsWith('w1-'))) f.gone = true;
  const told = evs(run(sc, 0.2), 'wave-next')[0];
  assert.match(told.what, /^小鬼×2，从东边来；还有首领：首领$/, told.what);
  const tr = run(sc, 3.5);
  const come = evs(tr, 'boss-come')[0];
  assert.ok(come && come.id === 'w2-boss-boss' && /首领来了：首领，从东边来/.test(come.text), JSON.stringify(come));
  const w = mod(sc, 'waves');
  assert.deepEqual(w.readout().boss, { id: 'w2-boss-boss', name: '首领', hp: 40, hpMax: 40 });
  assert.ok(w.chips().some((c) => c.id === 'waves-boss' && c.text === '首领 首领：40/40' && c.tone === 'warn'));
  // struck to under half: it rages (its kind's), and the chip follows
  const f = sc.cb.foes.find((x) => x.id === 'w2-boss-boss');
  f.hp = 21; sc.cb.strike(f.id, { dmg: 2, knock: 0, poise: 0 }, sc.ch.feet, 'hero');
  assert.ok(f.raged, 'raged at half');
  assert.match(w.chips().find((c) => c.id === 'waves-boss').text, /19\/40/);
  for (const x of sc.cb.foes.filter((y) => y.id.startsWith('w2-'))) x.gone = true;
  f.hp = 0;
  const end = run(sc, 0.2);
  assert.equal(evs(end, 'held').length, 1); assert.equal(w.readout().boss, null);
});

test('the model writes a wave table: where they come in by place names; wrong names said; the game is still finishable', async () => {
  const loadJ = async (n) => load(n);
  const ranch = await gameOf('ranch', loadJ);
  const op = (waves, more = {}) => ({ op: 'waves', level: 'ranch', place: '羊圈', phase: 'night', waves, gold: 60, ...more });
  const a = apply('ranch', ranch, [op([{ budget: 2, kinds: ['wolf'], from: ['西坡草地'] }, { budget: 4, kinds: ['wolf', 'rustler'], from: ['西坡草地', '东边洼地'], spare: 2 }])]);
  assert.equal(a.why, undefined, a.why);
  const spec = a.game.camp;
  assert.equal(spec.pieces.filter((p) => p.kind === 'foe' && p.wave).length, 0, 'the hand-placed waves gone');
  assert.deepEqual(spec.pieces.filter((p) => p.kind === 'spawner').map((p) => p.name), ['西坡草地', '东边洼地']);
  assert.equal(spec.waves.flag, 'held:ranch', 'the bounty still waits on it');
  assert.match(a.said.at(-1), /分 2 波来.*从西坡草地、东边洼地来，打得轻松再多 2 份/);
  const L = buildLevel(spec, { phase: 'night' });
  assert.equal(L.foes.filter((f) => f.wave === 1).length, 2);
  assert.equal(L.foes.filter((f) => f.wave === 2 && !f.wake.endsWith('-spare')).length >= 2, true);
  assert.deepEqual(describe('ranch', a.game).levels[0].waves.waves[1], { budget: 4, kinds: ['wolf', 'rustler'], from: ['西坡草地', '东边洼地'], spare: 2 });
  assert.deepEqual(check(R, 'ranch', a.game, a.added), []);
  // played: told before it comes, from the side the place is on
  const sc = makeScene(R, spec, { combat: true, phase: 'night' });
  const at = sc.level.waves.at;
  sc.ch.teleport([at[0], (sc.level.groundAt?.(at[0], at[1]) ?? 0) + 0.1, at[1]], 0);
  const tr = run(sc, 0.5);
  assert.equal(evs(tr, 'waves-start').length, 1);
  // wrong: a place that is not there, a kind that is not there, a budget too small
  assert.match(apply('ranch', ranch, [op([{ budget: 2, kinds: ['wolf'], from: ['火山口'] }])]).why, /没有叫「火山口」的地方/);
  assert.match(apply('ranch', ranch, [op([{ budget: 2, kinds: ['dragon'], from: ['西坡草地'] }])]).why, /没有叫 dragon 的敌人种类/);
  assert.match(apply('ranch', ranch, [op([{ budget: 2, kinds: ['wolf'] }])]).why, /从哪儿来/);
  // and the same op on another game (one with no waves yet)
  const harbor = await gameOf('harbor', loadJ);
  const h = apply('harbor', harbor, [{ op: 'waves', level: 'harbor', place: '镇子广场', phase: 'night', waves: [{ budget: 3, kinds: ['skirmisher'], from: ['码头', '灯塔'] }], gold: 30 }]);
  assert.equal(h.why, undefined, h.why);
  assert.equal(buildLevel(h.game.camp, { phase: 'night' }).foes.filter((f) => f.wave === 1).length, 3);
  assert.deepEqual(check(R, 'harbor', h.game, h.added), []);
});

test('the waves\' stage of a game with a table: the places foes come in keep their side of the place held; the next wave is told', async () => {
  const { stageOf } = await import('../src/act/stage.js');
  const ranch = await gameOf('ranch', async (n) => load(n));
  const a = apply('ranch', ranch, [{ op: 'waves', level: 'ranch', place: '羊圈', phase: 'night', waves: [{ budget: 3, kinds: ['wolf'], from: ['西坡草地'] }, { budget: 3, kinds: ['wolf'], from: ['东边洼地'] }], gold: 40 }]);
  const levels = [a.game.camp, ...Object.values(a.game.dungeons || {})];
  const st = stageOf('waves', levels);
  assert.ok(!st.none, st.none);
  const ins = st.spec.pieces.filter((p) => p.kind === 'spawner');
  assert.equal(ins.length, 2);
  const hold = st.spec.waves.at;
  const real = a.game.camp.pieces.filter((p) => p.kind === 'spawner');
  for (const q of ins) {
    const r = real.find((x) => x.id === q.id);
    assert.equal(dirWord([hold[0], 0, hold[1]], q.at), dirWord([a.game.camp.waves.at[0], 0, a.game.camp.waves.at[1]], r.at), `${r.name} on its side`);
  }
  const sc = makeScene(R, st.spec, { combat: true, phase: st.spec.phase });
  sc.ch.teleport([hold[0], 0.1, hold[1]], 0);
  const tr = run(sc, 1);
  assert.equal(evs(tr, 'waves-start').length, 1, 'the waves come on the stage');
  assert.equal(sc.cb.foes.filter((f) => f.id.startsWith('w1-') && !f.dormant).length, 3);
});
