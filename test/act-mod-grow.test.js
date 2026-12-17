// Getting stronger in a run (mods/grow.js, SB.5b: T3, T5, T7, T8 of docs/29 §2.5, picked by the user 12-17), on a
// made-up yard (a well at the end of one way, foes in waves; no game's data): what the hero brings down gives xp and
// levels the hero up (stronger, and a new thing learnt); the purse buys the hero a boon at the well; the hero finishing
// what a thing put touched pays more, and kills one after another do; the next wave called early pays for the time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { checkGrow, levelOf, pointsFor, buyNode, whyNotNode, treeBuilds, opsOn, nextMapOf } from '../src/act/mods/grow.js';
import { nextRun } from '../src/act/world.js';
import { buildLevel } from '../src/act/level.js';
import { checkProgression } from '../src/act/plays.js';

await R.init();
const grow = {
  hero: { xp: [3, 6], per: { fight: { dmgMul: 'x1.5' } }, learn: [{ at: 3, name: '铁骨', fight: { hpMax: '+5' } }] },
  boons: [{ id: 'whet', name: '磨刀', cost: 10, fight: { dmgMul: 'x1.2' }, max: 1 }, { id: 'salve', name: '药膏', cost: 5, heal: 0.5 }],
  combo: { secs: 3, gold: 2 }, streak: { gap: 3, every: 3, gold: 4 },
};
const yard = ({ n = 4, g = grow } = {}) => ({
  name: 'yard', spawn: [1.5, 0, -17.5], start: { gold: 50 },
  foeKinds: { walker: { base: 'dog', name: '走的', hp: 3, speed: 2, notice: 0, worth: 2 } },
  line: { guard: { name: '水井', at: [0, -20], hp: 10, r: 2 }, lanes: [{ id: 'a', path: [[0, 30], [0, -16]] }], builds: [{ id: 'bow', name: '弓台', cost: 10, hp: 5, shoots: { r: 1, every: 9, dmg: 0.1 } }], free: true },
  waves: { at: [0, -20], r: 30, prep: 30, gap: 8, early: 1 },
  grow: g,
  pieces: [{ kind: 'box', id: 'floor', at: [0, -0.5, 0], size: [90, 1, 90] },
    ...Array.from({ length: n }, (_, i) => ({ kind: 'foe', id: `w${i}`, type: 'walker', at: [i * 2 - 3, 0, 28], lane: 'a', watch: false, wave: i < 2 ? 1 : 2 }))],
});
const scene = (spec) => makeScene(R, spec, { combat: true });
const growOf = (sc) => sc.mods.find((m) => m.id === 'grow');
const gold = (sc) => sc.world.state.wallet.gold;
const kill = (sc, id, by = 'hero') => { const f = sc.cb.foes.find((x) => x.id === id); if (f.dormant) { sc.cb.wake('wave-1'); sc.cb.wake('wave-2'); } assert.equal(sc.cb.strike(id, { dmg: 99 }, f.ch.feet, by), 'down', id); };
const said = (sc, tr) => tr.flatMap((s) => (s.mods || []).filter((e) => e.mod === 'grow').map((e) => e.text));

test('a ranged bonus never arms a fence and only changes fields replaced by an upgrade', () => {
  const fence = { id: 'fence', hp: 5, upgrades: [{ hp: 9 }] };
  const bow = { id: 'bow', shoots: { dmg: 2, r: 3 }, upgrades: [{ shoots: { r: 4 } }, { pick: [{ shoots: { dmg: 4 } }, { hp: 8 }] }] };
  const before = structuredClone(bow);
  const [wall, built] = treeBuilds([fence, bow], [{ builds: { '*': { shoots: { dmg: '+1', r: '=6' } } } }]);
  assert.deepEqual(wall, fence);
  assert.deepEqual(bow, before);
  assert.deepEqual(built.shoots, { dmg: 3, r: 6 });
  assert.deepEqual(built.upgrades, [{ shoots: { r: 6 } }, { pick: [{ shoots: { dmg: 5 } }, { hp: 8 }] }]);
  assert.throws(() => opsOn({}, { shoots: { dmg: 'wrong' } }, true));
});

test('grow is checked: levels that climb, what each gives, what a boon gives', () => {
  assert.deepEqual(checkGrow(grow), []);
  const bad = checkGrow({ hero: { xp: [5, 3], per: {} }, boons: [{ id: 'x', name: '空', cost: 5 }], streak: { every: 1, gap: 2, gold: 1 } }).join('；');
  for (const w of ['一级比一级多', 'hero.per', '空：要写它给人物什么', '连杀']) assert.ok(bad.includes(w), `${w}: ${bad}`);
  assert.deepEqual(levelOf(0, [3, 6]), { lv: 1, need: 3 }); assert.deepEqual(levelOf(7, [3, 6]), { lv: 3, need: null });
});

test('T3: what the hero brings down levels the hero up, stronger each level, and learns something; a thing put\'s kills give none', () => {
  const sc = scene(yard()); const G = growOf(sc); const H = sc.cb.hero; const hp0 = H.hpMax;
  kill(sc, 'w0', 'bow-x'); let tr = run(sc, 0.1);
  assert.equal(G.readout().xp, 0, 'not the hero\'s');
  kill(sc, 'w1'); kill(sc, 'w2'); tr = run(sc, 0.1);
  assert.equal(G.readout().lv, 2); assert.equal(H.dmgMul, 1.5);
  assert.ok(said(sc, tr).includes('升到 2 级'));
  kill(sc, 'w3'); tr = run(sc, 0.1);
  assert.equal(G.readout().lv, 3); assert.equal(H.dmgMul, 2.25); assert.equal(H.hpMax, hp0 + 5);
  assert.ok(said(sc, tr).includes('升到 3 级，学会了铁骨'));
});

test('T5: the same purse buys the hero a boon at the well; at most what it says; too poor: said', () => {
  const sc = scene(yard()); const G = growOf(sc);
  run(sc, 0.1, () => ({ talk: true }));
  const c = G.choice();
  assert.match(c.title, /强化人物（1 级，有 50 金）/);
  assert.deepEqual(c.options.slice(0, 2).map((o) => o.name), ['磨刀　10 金', '药膏　5 金']);
  G.choose(0); assert.equal(gold(sc), 40); assert.equal(sc.cb.hero.dmgMul, 1.2);
  assert.equal(G.buy('whet'), false, 'once only');
  sc.world.state.wallet.gold = 3; assert.equal(G.buy('salve'), false);
});

test('T7: the hero finishing what a thing put touched pays more; three kills one after another pay a streak', () => {
  const sc = scene(yard()); const G = growOf(sc);
  sc.cb.foes[0].touchedAt = 0.3; run(sc, 0.5); // a thing put touched it (line.js: slowed or shot)
  const g0 = gold(sc);
  kill(sc, 'w0'); let tr = run(sc, 0.2);
  assert.ok(said(sc, tr).includes('配合补刀 +2 金')); assert.equal(gold(sc), g0 + 2 + 2, 'its worth and the combo (line.js pays the worth)');
  kill(sc, 'w1'); run(sc, 0.2); kill(sc, 'w2'); tr = run(sc, 0.2);
  assert.ok(said(sc, tr).includes('3 连杀 +4 金'));
  assert.equal(G.readout().chain, 3);
});

test('a promised call needs an actual preparation or inter-wave window, including runtime defaults', () => {
  const check = (waves, pieces = []) => checkProgression({ progression: ['early'], grow, waves, pieces });
  assert.deepEqual(check({ prep: 5 }), []);
  assert.deepEqual(check({ table: [{}, {}] }), []);
  assert.deepEqual(check({}, [{ wave: 1 }, { wave: 2 }]), []);
  assert.ok(check({ gap: 9 }, [{ wave: 1 }, { wave: 1 }]).length);
  assert.ok(check({ prep: 0.7 }).length);
  assert.ok(check({ prep: 5, early: 0 }).length);
  assert.ok(check({ prep: 5, early: 'bad' }).length);
});

test('T8: the next wave called early pays a gold a second saved; offered at the well while there is time', () => {
  const sc = scene(yard()); const G = growOf(sc);
  run(sc, 2);
  const W = sc.mods.find((m) => m.id === 'waves');
  const c = W.canCall(); assert.ok(c && c.secs > 25, `before the first wave: ${JSON.stringify(c)}`);
  run(sc, 0.1, () => ({ talk: true }));
  const o = G.choice().options.at(-1); assert.match(o.name, /提前叫下一波　\+2\d 金/);
  const g0 = gold(sc); G.choose(G.choice().options.length - 1);
  assert.ok(gold(sc) >= g0 + 25); assert.equal(W.readout().wave, 1, 'the first wave is on');
  assert.equal(W.canCall(), null, 'mid-wave: nothing to call');
});

test('T4: a night held gives points, more when held well; they buy nodes of a tree that stays, for things put and the hero', () => {
  const tree = [{ id: 'bolt', name: '硬弩', cost: 2, builds: { bow: { shoots: { dmg: '+1' } } } }, { id: 'all', name: '加固', cost: 1, need: 'bolt', builds: { '*': { hp: 'x2' } } },
    { id: 'arm', name: '臂力', cost: 3, hero: { fight: { dmgMul: 'x1.3' } } }];
  const g = { ...grow, tree, points: { base: 1, held: 2 } };
  assert.deepEqual(checkGrow(g), []);
  assert.match(checkGrow({ tree: [{ id: 'x', name: '空', cost: 1, need: 'nope' }] }).join(), /强化什么.*不在树上/);
  assert.equal(pointsFor(g, 1), 3); assert.equal(pointsFor(g, 0.2), 1);
  // a night held: points on the kept stats, carried into the next night with the nodes
  const sc = scene(yard({ n: 2, g }));
  for (const f of sc.cb.foes) { sc.cb.wake('wave-1'); sc.cb.strike(f.id, { dmg: 99 }, f.ch.feet, 'hero'); }
  const tr = run(sc, 40, () => ({}));
  assert.ok(tr.some((s) => (s.mods || []).some((e) => e.type === 'points' && e.n === 3)), 'held with the well whole: 3');
  const st = sc.world.state.stats; assert.equal(st.points, 3);
  assert.match(whyNotNode(g, st, 'all'), /要先点硬弩/);
  assert.equal(buyNode(g, st, 'bolt'), null); assert.equal(st.points, 1); assert.match(buyNode(g, st, 'arm'), /还差 2 点/);
  const next = nextRun(sc.world.meta(), yard({ n: 2, g })).meta;
  assert.deepEqual([next.stats.points, next.stats.tree], [1, ['bolt']], 'kept from night to night');
  assert.equal(buildLevel(yard({ g }), { meta: next }).line.builds[0].shoots.dmg, 1.1, 'the bow\'s bolt one harder');
  assert.deepEqual(treeBuilds([{ id: 'w', hp: 5 }], [tree[1]])[0], { id: 'w', hp: 10 });
  assert.deepEqual(opsOn({ shoots: { r: 4, dmg: 1 } }, { shoots: { dmg: 'x1.5' } }), { shoots: { r: 4, dmg: 1.5 } });
  // the hero's node: on from the night's start
  const sc2 = makeScene(R, yard({ g }), { combat: true, meta: { ...next, stats: { ...next.stats, tree: ['arm'] } } });
  assert.equal(sc2.cb.hero.dmgMul, 1.3);
});

test('T1: after the nights it names the next run is on another map, from that map\'s start, the round counted on and the tree carried', () => {
  const g = { ...grow, next: { at: 2, to: 'yard2', name: '盐湖' }, tree: [{ id: 'arm', name: '臂力', cost: 1, hero: { fight: { dmgMul: 'x1.3' } } }] };
  assert.deepEqual(checkGrow(g), []);
  assert.match(checkGrow({ next: { at: 2 } }).join(), /换图要写/);
  assert.equal(nextMapOf(g, 1), null, 'the first night won: the same map');
  assert.equal(nextMapOf(g, 2).to, 'yard2');
  const there = { ...yard({ g: { ...g, next: undefined } }), name: 'yard2', start: { gold: 90 } };
  const meta = { ...nextRun({ wallet: { gold: 40 }, bag: [], stats: { cycle: 1, points: 2, tree: ['arm'] } }, { ...yard({ g }), harder: { carry: 0.5 } }, { to: there }).meta };
  assert.deepEqual([meta.wallet.gold, meta.stats.cycle, meta.stats.points, meta.stats.tree], [90 + 20, 2, 2, ['arm']], 'its start, half the gold left, the round and the tree');
});
