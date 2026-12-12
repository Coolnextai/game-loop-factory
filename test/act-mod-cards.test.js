// Gameplay: picking cards (src/act/mods/cards.js) and the modifiers under it (src/act/modifiers.js).
// A modifier changes the base's numbers and taking it off gives them back; the floaty cards make a
// jump last longer, the double jump goes higher than one jump, the heavy hand hits harder; an altar
// offers three cards, the pick becomes a modifier, the next visit offers others, "clear" clears.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { MOVE } from '../src/act/controller.js';
import { createModifiers, checkModifier } from '../src/act/modifiers.js';
import { CARDS } from '../src/act/mods/cards.js';
import { checkDungeon, buildDungeon, solveDungeon, checkCard } from '../src/act/dungeon.js';
import { playPlan } from '../src/act/dungeonbot.js';

await R.init();
const gym = JSON.parse(fs.readFileSync(new URL('../src/act/levels/gym.json', import.meta.url), 'utf8'));
const card = (id) => CARDS.find((c) => c.id === id);
const flat = (extra = []) => ({ name: 'flat', spawn: [0, 0, 0], spawnYaw: 0, killY: -20, pieces: [{ kind: 'box', at: [0, -1, 0], size: [60, 1, 60] }, ...extra] });
const cardsOf = (sc) => sc.mods.find((m) => m.id === 'cards');

/** One jump from standing: how long the feet are off the ground, and how high they get. */
function jump(sc, { again = false } = {}) {
  run(sc, 0.5);
  const y0 = sc.ch.feet[1]; let top = y0; let air = 0; let left = false;
  for (let i = 0; i < 600; i++) {
    const t = i / 60;
    run(sc, 1 / 60, () => ({ jump: i < 2 || (again && i >= 24 && i < 26) }));
    top = Math.max(top, sc.ch.feet[1]);
    if (!sc.ch.grounded) { left = true; air += 1 / 60; } else if (left && t > 0.1) break;
  }
  return { air, height: top - y0 };
}

test('modifiers change the base numbers and give them back; bad ones are refused', () => {
  const sc = makeScene(R, flat(), { combat: true });
  const md = createModifiers({ hero: sc.ch, combat: sc.cb });
  md.add({ id: 'a', name: 'A', move: { jumpHeight: 'x2', airJumps: '+1' }, fight: { dmgMul: 'x1.5', staminaMax: '+20' } });
  assert.equal(sc.ch.T.jumpHeight, MOVE.jumpHeight * 2);
  assert.equal(sc.ch.T.airJumps, 1);
  assert.equal(sc.cb.hero.dmgMul, 1.5);
  assert.equal(sc.cb.hero.staminaMax, 120);
  md.add({ id: 'b', name: 'B', move: { jumpHeight: 'x1.5' } });
  assert.equal(sc.ch.T.jumpHeight, MOVE.jumpHeight * 3);
  md.clear();
  assert.equal(sc.ch.T.jumpHeight, MOVE.jumpHeight);
  assert.equal(sc.ch.T.airJumps, 0);
  assert.equal(sc.cb.hero.dmgMul, 1);
  assert.equal(sc.cb.hero.staminaMax, 100);
  assert.ok(checkModifier({ id: 'x', name: 'X', move: { flying: 'x2' } }).length);
  assert.ok(checkModifier({ id: 'x', name: 'X', move: { run: '2' } }).length);
  assert.throws(() => md.add({ id: 'x', name: 'X', fight: { luck: '+1' } }));
  for (const c of CARDS) assert.deepEqual(checkModifier(c), [], c.id);
});

test('the floaty cards: a jump lasts longer; the spring goes higher; the double jump goes higher still', () => {
  const base = jump(makeScene(R, flat()));
  const feather = makeScene(R, flat()); createModifiers({ hero: feather.ch }).add(card('feather'));
  const moon = makeScene(R, flat()); createModifiers({ hero: moon.ch }).add(card('moon'));
  const spring = makeScene(R, flat()); createModifiers({ hero: spring.ch }).add(card('spring'));
  const f = jump(feather); const m = jump(moon); const s = jump(spring);
  assert.ok(f.air > base.air * 1.4, `feather ${f.air.toFixed(2)} s against ${base.air.toFixed(2)} s`);
  assert.ok(Math.abs(f.height - base.height) < 0.15, 'the same height, only slower');
  assert.ok(m.air > base.air * 2 && m.height > base.height * 1.3, `moon ${m.air.toFixed(2)} s, ${m.height.toFixed(2)} m`);
  assert.ok(s.height > base.height * 1.6, `spring ${s.height.toFixed(2)} m`);
  // a second press in the air: nothing without the card, higher with it
  const once = jump(makeScene(R, flat()), { again: true });
  const dbl = makeScene(R, flat()); createModifiers({ hero: dbl.ch }).add(card('double'));
  const twice = jump(dbl, { again: true });
  assert.ok(Math.abs(once.height - base.height) < 0.1, 'no air jump in the base');
  assert.ok(twice.height > base.height * 1.5, `double jump ${twice.height.toFixed(2)} m against ${base.height.toFixed(2)} m`);
});

test('the heavy hand: the same blow takes more off a dummy', () => {
  const hit = (withCard) => {
    const sc = makeScene(R, flat([{ kind: 'foe', type: 'dummy', at: [0, 0, 1.8] }]), { combat: true });
    if (withCard) createModifiers({ hero: sc.ch, combat: sc.cb }).add(card('heavy'));
    const d = sc.cb.fighters.find((x) => x.type === 'dummy');
    const hp0 = d.hp;
    run(sc, 1.2, (t) => ({ attack: t < 0.05 }));
    return hp0 - d.hp;
  };
  const a = hit(false); const b = hit(true);
  assert.ok(a > 0, 'the blow lands');
  assert.ok(Math.abs(b - a * 1.6) < 1e-6, `${b} against ${a}`);
});

test('an altar offers three, the pick becomes a modifier, the next visit offers others, clear clears', () => {
  const sc = makeScene(R, flat([{ kind: 'altar', id: 'al', at: [0, 0, 2], reset: true }]), { combat: true });
  const cm = cardsOf(sc);
  assert.ok(cm, 'the altar brings the cards module');
  run(sc, 0.3);
  assert.equal(cm.readout().near?.id, 'al');
  run(sc, 1 / 60, () => ({ talk: true })); run(sc, 1 / 60);
  const c1 = cm.readout().choice;
  assert.deepEqual(c1.options.map((o) => o.id), ['feather', 'moon', 'spring']);
  // the world waits for the pick in the page; here: a pick
  assert.ok(cm.choose(1));
  assert.equal(cm.readout().choice, null);
  assert.deepEqual(cm.readout().cards.map((c) => c.id), ['moon']);
  assert.ok(sc.ch.T.apexTime > MOVE.apexTime * 2);
  run(sc, 1 / 60, () => ({ talk: true })); run(sc, 1 / 60);
  const c2 = cm.readout().choice;
  assert.ok(!c2.options.some((o) => o.id === 'moon'), 'a held card is not offered again');
  assert.notDeepEqual(c2.options.map((o) => o.id), c1.options.map((o) => o.id).filter((id) => id !== 'moon'));
  assert.equal(c2.options.at(-1).id, 'clear');
  assert.ok(cm.choose(c2.options.length - 1));
  assert.deepEqual(cm.readout().cards, []);
  assert.equal(sc.ch.T.apexTime, MOVE.apexTime);
  // walked away from: nothing offered
  run(sc, 2, () => ({ move: [0, -1] }));
  assert.equal(cm.readout().near, null);
});

test('the test field has an altar by the start, with every card and clear', () => {
  const sc = makeScene(R, gym, { combat: true, view: 'cards' });
  const cm = cardsOf(sc);
  run(sc, 0.3);
  assert.equal(cm.readout().near?.id, 'gym-altar', 'the spot stands by the altar');
  run(sc, 1 / 60, () => ({ talk: true })); run(sc, 1 / 60);
  assert.equal(cm.readout().choice.options.length, 3);
});

test('a room\'s altar is dark while its foes stand, lights up when they are down, and gives one pick', () => {
  const sc = makeScene(R, flat([
    { kind: 'foe', type: 'dummy', id: 'd1', at: [3, 0, 3] }, { kind: 'foe', type: 'dummy', id: 'd2', at: [-3, 0, 3] },
    { kind: 'altar', id: 'al', at: [0, 0, 2], when: { down: ['d1', 'd2'] }, once: true },
  ]), { combat: true });
  const cm = cardsOf(sc);
  run(sc, 0.3);
  assert.equal(cm.readout().near?.state, 'locked');
  run(sc, 1 / 60, () => ({ talk: true })); run(sc, 1 / 60);
  assert.equal(cm.readout().choice, null, 'nothing offered while the room\'s foes stand');
  const [d1, d2] = ['d1', 'd2'].map((id) => sc.cb.foes.find((f) => f.id === id));
  d1.gone = true; run(sc, 0.1);
  assert.equal(cm.states().al, 'locked', 'one still stands');
  d2.gone = true;
  const tr = run(sc, 0.1);
  assert.ok(tr.some((x) => x.mods?.some((e) => e.type === 'altar-ready')), 'it says it lit up');
  assert.equal(cm.states().al, 'ready');
  run(sc, 1 / 60, () => ({ talk: true })); run(sc, 1 / 60);
  assert.ok(cm.choose(0));
  assert.equal(cm.states().al, 'spent');
  run(sc, 0.2); run(sc, 1 / 60, () => ({ talk: true })); run(sc, 1 / 60);
  assert.equal(cm.readout().choice, null, 'a spent altar offers nothing');
  assert.equal(cm.readout().cards.length, 1);
  assert.throws(() => makeScene(R, flat([{ kind: 'altar', id: 'x', at: [0, 0, 2], when: { down: ['nobody'] } }]), { combat: true }), /no foe nobody/);
});

test('a dungeon\'s own cards: checked to only make the hero stronger, offered first', () => {
  assert.deepEqual(checkCard({ id: 'lava', name: '熔岩之刃', text: '伤害翻倍', fight: { dmgMul: 'x2' } }), []);
  assert.deepEqual(checkCard({ id: 'wings', name: '风翼', text: '空中多跳一次，落得慢', move: { airJumps: '+1', fallMul: 'x0.7' } }), []);
  for (const bad of [
    { id: 'a', name: 'A', text: 't', move: { jumpHeight: 'x0.5' } }, // weaker
    { id: 'b', name: 'B', text: 't', move: { jumpHeight: '=3' } }, // set
    { id: 'c', name: 'C', text: 't', move: { radius: 'x1.2' } }, // not for cards
    { id: 'd', name: 'D', text: 't', move: { airJumps: '+5' } }, // too much
    { id: 'e', name: 'E', text: 't', move: { fallMul: 'x1.5' } }, // heavier
    { id: 'f', name: 'F', text: 't' }, // nothing
  ]) assert.ok(checkCard(bad).length, JSON.stringify(bad));
  const spec = {
    id: 'rg', name: '试炼', start: 'a', goal: 'c',
    rooms: [{ id: 'a', at: [0, 0] }, { id: 'b', at: [1, 0], foes: ['dummy', 'dummy'], reward: 'card' }, { id: 'c', at: [2, 0], reward: 'card' }],
    links: [{ a: 'a', b: 'b', via: 'open' }, { a: 'b', b: 'c', via: 'open' }],
    cards: [{ id: 'lava', name: '熔岩之刃', text: '伤害翻倍', fight: { dmgMul: 'x2' } }],
  };
  assert.deepEqual(checkDungeon(spec).problems, []);
  assert.ok(solveDungeon(spec).ok);
  const bad = { ...spec, rooms: spec.rooms.map((r) => (r.id === 'c' ? { ...r, reward: 'gold' } : r)), cards: [...spec.cards, { id: 'moon', name: 'x', text: 't', move: { run: 'x0.5' } }] };
  const probs = checkDungeon(bad).problems.join(' | ');
  assert.match(probs, /reward can only be 'card'/); assert.match(probs, /two cards are called moon/); assert.match(probs, /only makes the hero stronger/);
  const { level } = buildDungeon(spec);
  const altars = level.pieces.filter((p) => p.kind === 'altar');
  assert.equal(altars.length, 2);
  assert.deepEqual(altars[0].when, { down: ['rg-b-foe0', 'rg-b-foe1'] });
  assert.equal(altars[1].when, undefined, 'a room with no foes: lit from the start');
  assert.equal(altars[0].pool[0], 'lava', 'the dungeon\'s own card comes first');
  assert.ok(!altars[0].pool.includes('rope'), 'no hook in this dungeon: no card for the hook');
  // played: the altar in b lights up once both dummies are down, and offers the dungeon's card
  const sc = makeScene(R, level, { combat: true, at: altars[0].at.map((v, i) => v + (i === 2 ? 1.5 : 0)) });
  const cm = cardsOf(sc);
  run(sc, 0.3);
  assert.equal(cm.states()['rg-b-altar'], 'locked');
  assert.equal(cm.states()['rg-c-altar'], 'ready');
  for (const f of sc.cb.foes) f.gone = true;
  run(sc, 0.1);
  run(sc, 1 / 60, () => ({ talk: true })); run(sc, 1 / 60);
  assert.equal(cm.readout().choice?.options[0].id, 'lava');
});

test('the roguelike dungeon (levels/rogue-1.json): solved, played to the goal; three altars, the goal waits for the boss', () => {
  const spec = JSON.parse(fs.readFileSync(new URL('../src/act/levels/rogue-1.json', import.meta.url), 'utf8'));
  const s = solveDungeon(spec);
  assert.ok(s.ok, s.problems.join('; '));
  { // the solver's plan played by a player's inputs (foes off, as for every dungeon)
    const b = buildDungeon(spec, { foes: false });
    const sp = makeScene(R, b.level, { combat: true }); run(sp, 0.5);
    const res = playPlan(sp, b.geo, s.plan);
    assert.ok(res.ok, `played to the goal: ${res.steps.filter((x) => !x.ok).map((x) => `${x.do} ${x.id ?? x.link}`).join(', ')}`);
  }
  const { level } = buildDungeon(spec);
  const altars = level.pieces.filter((p) => p.kind === 'altar');
  assert.deepEqual(altars.map((a) => a.id), ['rg1-yard-altar', 'rg1-hall-altar', 'rg1-shrine-altar']);
  assert.equal(altars[2].when, undefined, 'the shrine\'s card is free');
  const goal = level.pieces.find((p) => p.kind === 'goal');
  assert.deepEqual(goal.when, { down: ['rg1-throne-foe0'] });
  // the goal: not while the boss stands, then yes
  const sc = makeScene(R, level, { combat: true, at: goal.at });
  run(sc, 0.3);
  assert.ok(!sc.mx.readout().goal, 'the boss still stands');
  const boss = sc.cb.foes.find((f) => f.type === 'boss');
  boss.gone = true; run(sc, 0.2);
  assert.ok(sc.mx.readout().goal, 'reached once the boss is down');
  // each altar offers its own three (the first lit one: the dungeon's own cards first)
  const sc2 = makeScene(R, level, { combat: true });
  const cm = cardsOf(sc2);
  for (const f of sc2.cb.foes) if (f.type !== 'boss') f.gone = true;
  run(sc2, 0.1);
  const offers = altars.map((a) => { sc2.ch.teleport([a.at[0], a.at[1], a.at[2] + 1.5], 0); run(sc2, 0.2); run(sc2, 1 / 60, () => ({ talk: true })); run(sc2, 1 / 60); const o = cm.readout().choice.options.map((x) => x.id); cm.cancel(); return o; });
  assert.deepEqual(offers[0], ['rg-blade', 'rg-heart', 'feather']);
  assert.notDeepEqual(offers[1], offers[0]); assert.notDeepEqual(offers[2], offers[1]);
});

test('the generator\'s words (specgen.js) teach the roguelike parts and judge a roguelike dungeon as fine', async () => {
  const { specSystem, SPEC_SCHEMA, judgeSpec } = await import('../src/act/specgen.js');
  const read = (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));
  const sys = specSystem([read('dungeon-1'), read('rogue-1')]);
  for (const w of ['reward', '"card"', 'boss', 'cards', 'hook', 'person', 'sign', 'dmgMul', 'airJumps', '羽落']) assert.ok(sys.includes(w), `the prompt says ${w}`);
  assert.ok(!sys.includes('"about"'), 'the examples go without their notes');
  const dprops = SPEC_SCHEMA.properties.dungeon.properties;
  assert.ok(dprops.cards && dprops.rooms.items.properties.reward, 'the answer format has cards and rewards');
  assert.equal(judgeSpec(read('rogue-1')).stage, 'ok');
  const two = read('rogue-1'); two.rooms[1].foes = ['boss'];
  assert.match(judgeSpec(two).problems.join(' | '), /more than one boss/);
});

test('roguelike dungeons DeepSeek wrote (docs/data/rogue/run1): nothing solid stands on the way; played to the goal', () => {
  // these three once had an altar or a sign on the player's way (docs/19 2.3)
  for (const id of ['rongchao', 'hongfan', 'shajing']) {
    const rec = JSON.parse(fs.readFileSync(new URL(`../docs/data/rogue/run1/${id}.json`, import.meta.url), 'utf8'));
    const spec = rec.rounds.filter((x) => x.answer).at(-1).answer.dungeon;
    const s = solveDungeon(spec);
    assert.ok(s.ok, `${id}: ${s.problems.join('; ')}`);
    const b = buildDungeon(spec, { foes: false });
    const sc = makeScene(R, b.level, { combat: true }); run(sc, 0.5);
    const res = playPlan(sc, b.geo, s.plan);
    assert.ok(res.ok, `${id}: ${res.steps.filter((x) => !x.ok).map((x) => `${x.do} ${x.id ?? x.link}`).join(', ')}`);
  }
});

test('the level reset (R) takes the cards back and makes every altar new', () => {
  const sc = makeScene(R, flat([{ kind: 'altar', id: 'al', at: [0, 0, 2], once: true }]), { combat: true });
  const cm = cardsOf(sc);
  run(sc, 0.3); run(sc, 1 / 60, () => ({ talk: true })); run(sc, 1 / 60);
  assert.ok(cm.choose(1));
  assert.equal(cm.states().al, 'spent');
  for (const m of sc.mods) m.reset();
  assert.deepEqual(cm.readout().cards, []);
  assert.equal(sc.ch.T.apexTime, MOVE.apexTime);
  assert.equal(cm.states().al, 'ready');
});
