// Conditions and effects (src/act/rules.js, docs/21 3.3, plan W2.3): a mistake is caught when the level
// is built and says what is wrong; a condition holds by the world's state and the fight; effects are
// all or nothing; a goal and an altar wait on real conditions (a flag set, foes really felled).
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { checkCond, checkEffects, test as holds, apply, canApply } from '../src/act/rules.js';
import { emptyMeta } from '../src/act/world.js';

await R.init();
const floor = { kind: 'box', at: [0, -1, 5], size: [30, 1, 30] };
const lvl = (pieces) => ({ name: 'r', spawn: [0, 0, 0], spawnYaw: 0, killY: -20, pieces: [floor, ...pieces] });
const bus = (tr) => tr.flatMap((s) => s.world || []);

test('a wrong condition or effect is caught and says what is wrong', () => {
  const ctx = { items: new Set(['potion']), foes: new Set(['b1']), quests: new Set(['q1']), doors: new Set(['gate']), cards: new Set(['moon']) };
  assert.deepEqual(checkCond({ all: [{ has: 'potion', n: 2 }, { not: { flag: 'x' } }, { down: ['b1'] }, { quest: 'q1', state: 'done' }, { count: 'foe-down:archer', n: 3 }, { gold: 5 }] }, ctx), []);
  const bad = (c) => checkCond(c, ctx).join(' | ');
  assert.match(bad({ hass: 'potion' }), /is no condition/);
  assert.match(bad({ has: 'elixir' }), /no item elixir/);
  assert.match(bad({ all: [{ has: 'potion' }, { down: ['b9'] }] }), /condition\.all\[1\]: no foe b9/);
  assert.match(bad({ quest: 'q1', state: 'finished' }), /one of offered, active, ready, done/);
  assert.match(bad({ quest: 'q7', state: 'done' }), /no bounty q7/);
  assert.match(bad({ has: 'potion', n: 0 }), /whole number above 0/);
  assert.match(bad({ count: 'foe-down:archer' }), /count needs a name and n/);
  assert.deepEqual(checkEffects([{ give: 'potion', n: 2 }, { earn: 30 }, { pay: 5 }, { flag: 'met' }, { open: 'gate' }, { mod: 'moon' }, { heal: 3 }, { say: '好。' }], ctx), []);
  const badE = (l) => checkEffects(l, ctx).join(' | ');
  assert.match(badE([{ give: 'elixir' }]), /effects\[0\]: no item elixir/);
  assert.match(badE([{ earn: -3 }]), /earn must be a whole number above 0/);
  assert.match(badE([{ open: 'nowhere' }]), /no door nowhere/);
  assert.match(badE([{ teleport: 1 }]), /is no effect/);
  assert.match(badE({ earn: 3 }), /effects are a list/);
  // the level is not built with a wrong condition
  assert.throws(() => makeScene(R, lvl([{ kind: 'goal', id: 'g', at: [0, 0, 3], when: { downs: ['x'] } }])), /goal g: .* is no condition/);
});

test('conditions hold by the state and the fight; effects are all or nothing', () => {
  const state = { ...emptyMeta(), counts: { 'foe-down:archer': 2 } };
  state.wallet.gold = 20; state.bag.push({ item: 'pelt', n: 3 }); state.quests.q1 = { state: 'active', n: 1 };
  const env = { state, felled: (id) => id === 'b1' };
  assert.equal(holds({ has: 'pelt', n: 3 }, env), true); assert.equal(holds({ has: 'pelt', n: 4 }, env), false);
  assert.equal(holds({ gold: 20 }, env), true); assert.equal(holds({ gold: 21 }, env), false);
  assert.equal(holds({ count: 'foe-down:archer', n: 3 }, env), false);
  assert.equal(holds({ quest: 'q1', state: 'active' }, env), true); assert.equal(holds({ quest: 'q2', state: 'offered' }, env), true, 'a bounty not taken is offered');
  assert.equal(holds({ down: ['b1'] }, env), true); assert.equal(holds({ down: ['b1', 'b2'] }, env), false);
  assert.equal(holds({ any: [{ flag: 'x' }, { gold: 1 }] }, env), true);
  assert.equal(holds({ not: { flag: 'x' } }, env), true);
  // all or nothing: paying more than there is changes nothing, not even the effects before it
  assert.equal(canApply([{ flag: 'paid' }, { pay: 30 }], env), false);
  assert.equal(apply([{ flag: 'paid' }, { pay: 30 }], env), false);
  assert.equal(state.flags.paid, undefined); assert.equal(state.wallet.gold, 20);
  const said = []; const opened = [];
  assert.equal(apply([{ pay: 15 }, { earn: 4 }, { flag: 'paid' }, { say: '成交。' }, { open: 'gate' }], { ...env, emit: (t, e) => said.push([t, e.text]), open: (id) => opened.push(id) }), true);
  assert.equal(state.wallet.gold, 9); assert.equal(state.flags.paid, true);
  assert.deepEqual(said, [['say', '成交。']]); assert.deepEqual(opened, ['gate']);
  assert.throws(() => apply([{ give: 'potion' }], env), /need a bag/);
});

test('a goal waits on a flag; an altar lights on foes really felled, counted on the bus', () => {
  const sc = makeScene(R, lvl([{ kind: 'goal', id: 'g', at: [0, 0, 3], when: { flag: 'gate-open' }, lockedText: '门还没开' }]));
  let ev = bus(run(sc, 3, (t, ch) => (ch.feet[2] < 2.8 ? { move: [0, 1] } : {}))); // walks up to the goal and stands at it
  assert.deepEqual(ev.filter((e) => e.type.startsWith('goal')).map((e) => e.type), ['goalLocked']);
  assert.equal(sc.mx.events.length + ev.filter((e) => e.type === 'goal').length, 0);
  assert.ok(apply([{ flag: 'gate-open' }], { state: sc.world.state }));
  ev = bus(run(sc, 0.5));
  assert.deepEqual(ev.filter((e) => e.type === 'goal').map((e) => e.id), ['g'], 'reached once the flag is set');

  const sc2 = makeScene(R, lvl([
    { kind: 'foe', type: 'dummy', id: 'd1', at: [-0.4, 0, 1.4] }, { kind: 'foe', type: 'dummy', id: 'd2', at: [0.4, 0, 1.4] },
    { kind: 'altar', id: 'al', at: [4, 0, 0], when: { count: 'foe-down:dummy', n: 2 } },
  ]), { combat: true });
  const cards = sc2.mods.find((m) => m.id === 'cards');
  assert.equal(cards.states().al, 'locked');
  for (const f of sc2.cb.foes) f.hp = 1;
  const tr = [];
  for (let i = 0; i < 6 && sc2.cb.foes.some((f) => f.hp > 0); i++) tr.push(...run(sc2, 1 / 60, () => ({ attack: true })), ...run(sc2, 0.7));
  tr.push(...run(sc2, 0.2));
  assert.equal(sc2.world.state.counts['foe-down:dummy'], 2);
  assert.equal(cards.states().al, 'ready');
  assert.ok(bus(tr).some((e) => e.type === 'altar-ready' && e.id === 'al'), 'lit, and said so on the bus');
});
