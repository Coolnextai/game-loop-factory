// A recruited individual belongs to the world. It is never a second victim, tower or bounty.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { buildLevel } from '../src/act/level.js';
import { startMeta, nextRun } from '../src/act/world.js';
import { createSaver, readSave, writeSave } from '../src/act/save.js';
import { cleanCrew, checkPets } from '../src/act/crew.js';
import { checkLinks } from '../src/act/campaign.js';
import { solveGame } from '../src/act/unlock.js';
import { apply, describe, gameOf, check, hintsOf, remakeAndKeep } from '../src/act/remake.js';
import { aiContext } from '../src/act/config.js';
import { readEdits, undoLast } from '../src/act/edit.js';
import { stageOf } from '../src/act/stage.js';
import { howTo } from '../src/act/stagebar.js';
import { withParts } from '../src/act/parts.js';
import { checkSources } from '../src/act/sources.js';

await R.init();
const load = (name) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${name}.json`, import.meta.url)));
const kv = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const mod = (sc, id) => sc.mods.find((m) => m.id === id);
const crew = (sc) => mod(sc, 'pets').readout().roster;
const gold = (sc) => sc.world.state.wallet.gold;
const scene = (s, meta) => makeScene(R, s, { combat: true, meta });
const pressF = (sc) => run(sc, 0.2, (t) => ({ talk: t > 0.04 && t < 0.08 }));
const skills = (trace) => trace.flatMap((t) => t.mods || []).filter((e) => e.type === 'skill');
const duel = () => ({
  name: 'duel', spawn: [0, 0, 0], start: { gold: 80 }, plays: ['pets'],
  foeKinds: { ice: { base: 'dog', name: '冰团', hp: 2, speed: 2, notice: 0 }, fire: { base: 'dog', name: '赤狐', speed: 3, hp: 18, notice: 7 } },
  pets: { goal: 2, cost: 25, rest: 1, gift: 5, xpStep: 3, advantage: 2, kinds: {
    ice: { hp: 12, home: '湖边', element: '霜', speed: 4, skills: [
      { id: 'ice', name: '冰刺', dmg: 2, r: 8, every: 0.8, beats: '炎' },
      { id: 'wind', name: '风暴', dmg: 3, r: 10, every: 1, cost: 35, splash: 4, slow: { by: 0.4, secs: 2 }, color: '#22aaff' },
    ] },
    fire: { hp: 10, home: '林间', element: '炎', speed: 4, skills: [{ id: 'fire', name: '火球', dmg: 2, r: 8, every: 1, beats: '雷' }] },
  } },
  pieces: [
    { kind: 'box', id: 'floor', at: [0, -1, 0], size: [52, 1, 52] },
    { kind: 'foe', type: 'ice', pet: true, resting: true, at: [0, 0, 1.35], id: 'x' },
    { kind: 'foe', type: 'fire', pet: true, id: 'y', at: [3, 0, 5] },
  ],
});

test('an asleep wild partner is seen, caught once and fights another with its actual attribute, on either side', () => {
  const s = duel(); const sc = scene(s); const p = mod(sc, 'pets');
  run(sc, 0.1);
  assert.deepEqual(p.readout().seen.sort(), ['fire', 'ice']); assert.deepEqual(crew(sc), []);
  const trace = [...pressF(sc), ...run(sc, 0.65)];
  const hits = skills(trace);
  assert.ok(hits.some((e) => e.by === 'ally:x' && e.to === 'y' && e.strong && e.dmg === 4));
  assert.ok(hits.some((e) => e.by === 'y' && e.to === 'ally:x' && !e.strong && e.dmg === 2));
  assert.equal(sc.cb.foes.find((f) => f.id === 'y').hp, 14);
  assert.equal(crew(sc)[0].hp, 10); assert.equal(crew(sc)[0].xp, 1);
  assert.deepEqual(sc.world.state.bag, []); assert.equal(gold(sc), 85);
  assert.equal(sc.cb.foes[0].ch.collider.isEnabled(), false);
  assert.equal(p.recruit(sc.cb.foes[0]), false); assert.equal(p.focus('x', 'x'), false);
  assert.equal(p.focus('x', 'y'), true); assert.equal(crew(sc)[0].target, 'y');
  s.pets.kinds.fire.element = '雷';
  const unboosted = scene(s);
  assert.equal(skills(pressF(unboosted)).find((e) => e.by === 'ally:x').dmg, 2);
});

test('learning a move changes the real area, slow and visual. Switching back and forth never charges again', () => {
  const s = duel(); s.pieces.push({ ...s.pieces[2], at: [5, 0, 5], id: 'z' });
  const sc = scene(s); const p = mod(sc, 'pets');
  assert.equal(skills(pressF(sc)).length, 1);
  assert.equal(p.equip('x', 'wind'), true);
  assert.equal(p.equip('x', 'ice'), true); assert.equal(p.equip('x', 'wind'), true);
  assert.equal(gold(sc), 50);
  let hits = [];
  for (let i = 0; !hits.length && i < 40; i++) hits = skills(run(sc, 0.05)).filter((e) => e.by === 'ally:x');
  assert.deepEqual(hits.map((e) => e.to).sort(), ['y', 'z']);
  assert.ok(hits.every((e) => e.dmg === 3));
  for (const f of sc.cb.foes.slice(1)) { assert.equal(f.slowBy, 0.4); assert.ok(f.slowT > 0); }
  assert.ok(p.shapes().some((s) => s.type === 'cast' && s.radius === 4 && s.color === '#22aaff'));
  assert.equal(crew(sc)[0].xp, 2, 'only the first hit on a new opponent counts');
  assert.ok(p.train('x')); assert.ok(p.train('x')); assert.equal(p.train('x'), false);
  assert.equal(gold(sc), 0); assert.equal(crew(sc)[0].lv, 3); assert.equal(crew(sc)[0].dmg, 4.5);
});

test('collect and train completes the standalone goal. One identity survives a save, the hero falling and a new scene', () => {
  const s = duel(); s.pieces[2].at = [0, 0, -1.7];
  const sc = scene(s); const p = mod(sc, 'pets');
  pressF(sc);
  assert.equal(p.recruit(sc.cb.foes[1]), false, 'still alert');
  sc.cb.strike('y', { dmg: 100 }, sc.ch.feet);
  assert.ok(sc.cb.foes[1].dazed > 0); assert.ok(sc.cb.foes[1].hp > 0);
  pressF(sc); assert.deepEqual(p.readout().caught.sort(), ['fire', 'ice']);
  assert.equal(p.readout().complete, false); assert.ok(p.train('x'));
  const won = run(sc, 0.2).flatMap((t) => t.plays || []).filter((e) => e.type === 'play-won');
  assert.equal(won.length, 1); assert.equal(won[0].after, 'stay');
  const hp = crew(sc).map((r) => r.hp);
  sc.cb.thunder(20, { dmg: 100, poise: 2 }); run(sc, 0.9, (t) => ({ attack: t < 0.1 }));
  assert.deepEqual(crew(sc).map((r) => r.hp), hp, 'no friendly fire');
  sc.cb.respawn(); pressF(sc); assert.equal(crew(sc).length, 2);
  const store = kv(); assert.ok(writeSave(store, 'duel', sc.world.meta()));
  const restored = scene(s, readSave(store, 'duel').meta);
  pressF(restored);
  assert.deepEqual(crew(restored).map((r) => [r.id, r.lv]), [['x', 2], ['y', 1]]);
  assert.equal(gold(restored), 65);
  assert.equal(mod(restored, 'catch').readout().left.length, 0);
  assert.equal(restored.cb.allies.filter((a) => !a.gone).length, 2);
  assert.equal(restored.world.state.counts['foe-down'] || 0, 0);
});

test('orders move a living unit, reserve one real spot, and release it on recall or recovery', () => {
  const s = load('beacon'); const sc = scene(s);
  const p = mod(sc, 'pets'); const line = mod(sc, 'line'); const w = mod(sc, 'waves');
  pressF(sc); assert.equal(crew(sc)[0].id, 'bank'); assert.equal(w.readout().wave, 0);
  assert.ok(line.station('bank', 'east')); assert.equal(line.station('bank', 'west'), false);
  const t = line.placer.onSpot('east');
  assert.equal(t.unit.id, 'bank'); assert.equal(line.remove(t.id), false);
  assert.equal(line.upgrade(t.id), false); assert.equal(line.build('east', 'reed'), false);
  assert.equal(gold(sc), 95);
  run(sc, 0.6); assert.ok(Math.hypot(crew(sc)[0].at[0] + 4, crew(sc)[0].at[2] + 4) < 0.5);
  assert.ok(p.recall('bank')); assert.ok(line.build('east', 'reed'));
  assert.equal(gold(sc), 65); assert.equal(crew(sc)[0].post, null);
  const at = crew(sc)[0].at;
  run(sc, 1.6, () => ({ move: [0, -1] }));
  assert.ok(Math.hypot(crew(sc)[0].at[0] - at[0], crew(sc)[0].at[2] - at[2]) > 1, 'really follows on its own body');
  assert.ok(line.station('bank', 'west'));
  sc.cb.strike('ally:bank', { dmg: 500 }, [0, 0, 0], 'attacker');
  sc.world.step();
  assert.ok(sc.world.events.some((e) => e.type === 'ally-down'));
  run(sc, 0.1);
  assert.ok(crew(sc)[0].rest > 0); assert.equal(crew(sc)[0].post, null);
  assert.equal(p.recall('bank'), false); assert.equal(line.station('bank', 'home'), false);
  assert.ok(line.build('west', 'reed'));
  run(sc, s.pets.rest + 0.1);
  assert.equal(crew(sc)[0].rest, 0); assert.equal(crew(sc)[0].hp, crew(sc)[0].hpMax);
  assert.equal(crew(sc)[0].post, null); assert.equal(line.readout().put.length, 2); assert.equal(gold(sc), 35);
  assert.equal(sc.world.state.counts['foe-down'] || 0, 0);
});

test('same entrance, same wave. Guarding hits earlier than recall, and putting that money into two towers saves the light', () => {
  const s = load('beacon'); const opening = startMeta(s);
  const play = (kind) => {
    const store = kv();
    const sc = scene(kind === 'alone' ? withParts(s, { pets: false }) : s, opening);
    const line = mod(sc, 'line'); const p = mod(sc, 'pets'); const waves = mod(sc, 'waves');
    const saver = createSaver({ store, game: 'beacon', world: sc.world, canSave: () => sc.plays.canSave });
    if (p) {
      pressF(sc); assert.ok(p.equip('bank', 'snow')); assert.ok(line.station('bank', 'east'));
      if (kind === 'recall') assert.ok(p.recall('bank'));
      if (kind === 'both') { assert.ok(line.build('west', 'reed')); assert.ok(line.build('home', 'reed')); assert.equal(gold(sc), 0); }
    } else run(sc, 0.2);
    assert.equal(saver.now(), false, 'no partial payment or roster written before the result');
    assert.ok(waves.call()); assert.equal(waves.call(), null);
    let first = null; let hp = null; const ends = [];
    for (let i = 0; i < 80 && !line.lost && !waves.held; i++) {
      const tr = run(sc, 1);
      if (!first) first = skills(tr).find((e) => e.by === 'ally:bank' && e.dmg > 0) && i + 1;
      ends.push(...tr.flatMap((s) => s.plays || []).filter((e) => e.type === 'play-won' || e.type === 'play-lost'));
      if (i === 19) hp = line.readout().guard.hp;
    }
    assert.equal(line.lost, line.readout().lost);
    assert.equal(waves.held, waves.readout().held);
    assert.equal(ends.length, 1, 'a fusion has a single night result'); assert.equal(ends[0].play, 'td');
    assert.equal(sc.plays.canSave, waves.held);
    assert.equal(saver.now(), waves.held);
    assert.equal(line.build('south', 'reed'), false);
    if (p) assert.equal(p.train('bank'), false, 'closed economy');
    assert.equal(mod(sc, 'grow').buy('blade'), false);
    const save = readSave(store, 'beacon').meta;
    if (line.lost) {
      assert.equal(gold(sc), s.start.gold);
      assert.equal(save, null, 'a retry cannot inherit captures or payments from a lost attempt');
    }
    return { first, hp, held: waves.held, save, summary: p?.summary(), stats: sc.world.state.stats, gold: gold(sc) };
  };
  const alone = play('alone'); const station = play('station'); const recall = play('recall');
  assert.equal(alone.held, false);
  assert.ok(station.first > 0 && station.first < recall.first, 'only a body at the post hits the front this early');
  assert.ok(station.hp > alone.hp, 'same first wave, real damage to the light differs');
  assert.equal(recall.held, false, 'recalled, alone and without a tower, this defence falls');
  const both = play('both'); assert.ok(both.held);
  assert.equal(opening.wallet.gold, 85); assert.equal(opening.crew, undefined);
  const won = both.save;
  assert.equal(won.wallet.gold, both.gold); assert.ok(won.stats.points > 0);
  assert.equal(won.crew.roster[0].skill, 'snow');
  const restored = scene(s, won); run(restored, 0.7);
  assert.deepEqual(mod(restored, 'pets').summary(), both.summary);
  assert.equal(mod(restored, 'line').build('east', 'reed'), false);
  assert.equal(mod(restored, 'pets').train('bank'), false);
  assert.equal(restored.world.state.stats.points, won.stats.points, 'no duplicate rewards');
  assert.equal(gold(restored), both.gold);
  const next = nextRun(won, s, { to: load('moonpass') }).meta;
  assert.equal(next.crew.results, undefined);
  const shifted = scene(load('moonpass'), next);
  assert.equal(crew(shifted)[0].post, null);
  assert.deepEqual(crew(shifted)[0].learned, ['snow']);
  assert.equal(crew(shifted)[0].xp, won.crew.roster[0].xp);
  assert.equal(crew(shifted)[0].hits, 0);
  pressF(shifted);
  assert.deepEqual(crew(shifted).map((r) => r.id), ['bank', 'crystal']);
  assert.equal(mod(shifted, 'line').station('bank', 'west'), true);
  assert.ok(mod(shifted, 'pets').train('crystal'));
  const retried = scene(load('moonpass'), next);
  assert.deepEqual(crew(retried).map((r) => r.id), ['bank']);
  assert.equal(gold(retried), next.wallet.gold);
});

test('empty catalogues, duplicate bodies, impossible training and a species lost when moving are explained before play', () => {
  const s = duel();
  const cases = [
    (s) => { s.pets.kinds.ice.skills = []; },
    (s) => { s.pets.kinds.fire.skills = [null]; },
    (s) => { s.pets.kinds.fire.skills[0].slow = { by: 2 }; },
    (s) => { s.pets.kinds.ice.skills[1].cost = 0; },
    (s) => { s.pets.kinds.ice.skills[1].id = 'ice'; },
    (s) => { s.pieces[2].id = 'x'; },
    (s) => { s.pieces[2].wave = 1; },
    (s) => { s.pieces[1].catch = 'seal'; },
    (s) => { s.foeKinds.ice.notProps = ['catchable']; },
    (s) => { s.pets.goal = 3; },
  ];
  for (const change of cases) { const spec = duel(); change(spec); assert.ok(checkPets(spec).length); assert.throws(() => buildLevel(spec), /伙伴/); }
  s.start.gold = 0;
  const poor = solveGame(R, { duel: s }, { start: 'duel' });
  assert.equal(poor.done, false); assert.match(poor.stuck.join(), /培养或学招/);
  s.pets.kinds.ice.skills[1].cost = 10;
  assert.ok(solveGame(R, { duel: s }, { start: 'duel' }).done);
  s.pieces[2].at[0] = 80;
  assert.equal(solveGame(R, { duel: s }, { start: 'duel' }).done, false);
  const levels = { beacon: load('beacon'), moonpass: load('moonpass') };
  levels.moonpass.pets.kinds.bell.skills.pop();
  levels.moonpass.pieces.find((p) => p.id === 'bank').type = 'volt';
  const why = checkLinks(levels).join();
  assert.match(why, /snow/); assert.match(why, /bank/);
  assert.deepEqual(cleanCrew({ seen: ['ghost'], roster: [null, { id: 'x', type: 'ice', xp: -2, skill: 'wind' }, { id: 'x', type: 'ice' }] }, duel().pets.kinds),
    { seen: ['ice'], roster: [{ id: 'x', type: 'ice', xp: 0, training: 0, learned: [], skill: 'ice' }] });
  assert.deepEqual(checkSources({ items: [] }, [], []).bad, []);
  assert.ok(checkSources({ items: [] }, [], [{ id: 'key' }]).bad.length);
});

test('the creator can change a particular skill, see the actual new damage, undo it and keep tower changes out of wild spawns', async () => {
  const name = 'beacon'; const g = await gameOf(name, load);
  const d = describe(name, g); const text = aiContext(name, g);
  assert.deepEqual(d.levels[0].wild.map((p) => p.id), ['bank', 'grove']);
  assert.deepEqual(d.levels[0].foes, {});
  assert.match(text, /beacon\|bell\|snow/); assert.match(text, /moonpass\|bell\|snow/);
  assert.ok(hintsOf(g.camp).some((h) => h.includes('落雪阵')));
  const swapped = apply(name, g, [{ op: 'swap', from: 'ember', to: 'volt', level: name }]);
  assert.equal(swapped.game.camp.pieces.find((p) => p.id === 'grove').type, 'ember');
  assert.deepEqual(swapped.game.camp.waves.table[0].kinds, ['volt']);
  const change = { op: 'set', of: 'skill', id: 'beacon|bell|snow', k: 'splash', v: 12 };
  assert.match(apply(name, g, [{ ...change, level: 'moonpass' }]).why, /地图/);
  const edited = apply(name, g, [change, { ...change, k: 'dmg', v: 180 }, { ...change, k: 'color', v: '#ee7733' }]);
  assert.deepEqual(check(R, name, edited.game), []);
  assert.equal(edited.game.camp.pets.kinds.bell.skills[1].splash, 12);
  assert.deepEqual(edited.game.dungeons, g.dungeons);
  const off = apply(name, g, [{ op: 'part', id: 'pets', v: false }]);
  assert.deepEqual(check(R, name, off.game), []);
  assert.ok(!withParts(off.game.camp).pets && withParts(off.game.camp).line);
  assert.deepEqual(withParts(apply(name, off.game, [{ op: 'part', id: 'pets', v: true }]).game.camp).pets, g.camp.pets);
  const store = kv(); const custom = { camp: duel(), dungeons: {} };
  const answer = async () => ({ changes: [{ ...change, id: 'duel|ice|ice', k: 'dmg', v: 6 }], said: [] });
  const r = await remakeAndKeep(R, store, 'duel', custom, [], '冰刺的伤害改成6', { answer });
  assert.ok(!r.why, r.why);
  const saved = readEdits(store, 'duel'); const sc = scene(saved.game.camp);
  assert.equal(skills(pressF(sc))[0].dmg, 12, 'changed 6, doubled against fire');
  assert.equal(custom.camp.pets.kinds.ice.skills[0].dmg, 2);
  assert.ok(!undoLast(store, 'duel', saved).why);
  assert.equal(readEdits(store, 'duel')?.game?.camp.pets.kinds.ice.skills[0].dmg ?? 2, 2);
});

test('two unrelated play modes get their own living exhibits, including the capture-only component', async () => {
  for (const name of ['grove', 'beacon']) {
    const g = await gameOf(name, load);
    for (const id of ['pets', 'catch']) {
      const st = stageOf(id, [g.camp, ...Object.values(g.dungeons)]);
      assert.ok(!st.none, st.none);
      assert.ok(buildLevel(st.spec).foes.some((p) => p.pet));
      assert.ok(mod(scene(st.spec), 'pets'));
      if (id === 'pets') assert.match(howTo(st), /伙伴/);
    }
  }
});

for (const earlyOrder of [false, true]) test(earlyOrder
  ? 'given a target on the opposite shore, companions round the shallow lake and finish both fights without the hero attacking'
  : 'the open field can be finished on foot by following both habitat hints, fighting and recruiting', () => {
  const sc = scene(load('grove')); const pets = mod(sc, 'pets');
  pressF(sc); assert.ok(pets.train('bank'));
  const ends = [];
  for (const [id, hint] of [['grove', '去赤枫林'], ['crystal', '去紫晶坡']]) {
    const f = sc.cb.foes.find((f) => f.id === id);
    assert.equal(pets.guide().text, hint);
    let sent = earlyOrder && pets.focus('bank', id);
    if (earlyOrder) assert.ok(sent);
    for (let i = 0; i < 60 && !crew(sc).some((u) => u.id === id); i++) {
      const trace = run(sc, 0.3, (t, ch) => {
        const x = f.ch.feet[0] - ch.feet[0]; const z = f.ch.feet[2] - ch.feet[2];
        const d = Math.hypot(x, z);
        return { move: d > 1.2 ? [x / d, z / d] : [0, 0], sprint: !earlyOrder, camYaw: Math.atan2(x, z),
          talk: f.dazed > 0 && d < 1.75 && t < 0.12, attack: !earlyOrder && !f.dazed && d < 1.9 && t < 0.12 };
      });
      ends.push(...trace.flatMap((t) => t.plays || []).filter((e) => e.type === 'play-won'));
      if (!sent && Math.hypot(f.ch.feet[0] - sc.ch.feet[0], f.ch.feet[2] - sc.ch.feet[2]) < 8) sent = pets.focus('bank', id);
    }
    assert.ok(crew(sc).some((u) => u.id === id), id);
  }
  assert.deepEqual(pets.readout().caught.sort(), ['bell', 'ember', 'volt']);
  assert.ok(crew(sc)[0].hits > 0);
  assert.deepEqual(ends.map((e) => e.after), ['stay']);
  assert.equal(sc.plays.readout().pets.phase, 'done');
  assert.equal(pets.guide(), null);
  assert.ok(pets.train('grove'), 'can keep training after finishing the book');
});

test('all five entrants can leave a steep spawn, including bodies sliding off the sides of the first marker', () => {
  const s = load('beacon');
  delete s.progression;
  s.waves.table = [s.waves.table[1]];
  // Keep the sloping entrance independent of the example's future scenery.
  const field = s.pieces.find((p) => p.kind === 'terrain');
  field.features = [{ type: 'plateau', at: [15, 32], r: 9, h: 13, edge: 8.5 }];
  const sc = scene(s); const wave = mod(sc, 'waves');
  assert.ok(sc.level.groundAt(15, 25) - sc.level.groundAt(15, 23) > 1.6);
  for (const { at: [x, y, z] } of sc.level.foes.filter((f) => f.from)) {
    assert.equal(y, sc.level.groundAt(x, z), 'the height of the mouth is never added twice');
  }
  wave.call(); run(sc, 6);
  const row = sc.cb.foes.filter((f) => f.lane && !f.dormant);
  assert.equal(row.length, 5);
  for (const f of row) assert.ok(f.li > 0 && f.ch.feet[2] < 17, f.id);
});

test('a flying wave rounds a solid trunk in the lane and reaches the other side', () => {
  const s = load('beacon');
  delete s.progression;
  s.waves.table = [{ budget: 1, kinds: ['bell'], from: ['west-mouth'] }];
  const [start, end] = s.line.lanes.find((l) => l.id === 'west').path;
  const x = (start[0] + end[0]) / 2; const z = (start[1] + end[1]) / 2;
  s.pieces.push({ kind: 'cyl', id: 'trunk', at: [x, 0, z], r: 1, h: 4, ground: true });
  const sc = scene(s); mod(sc, 'waves').call(); run(sc, 10);
  const flier = sc.cb.foes.find((f) => f.lane);
  assert.ok(flier.ch.overBodies);
  assert.ok(flier.li >= 2 && flier.ch.feet[2] < end[1], JSON.stringify(flier.ch.feet));
});
