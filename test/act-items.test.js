// Items, the bag and the wallet (src/act/items.js, docs/21 3.4, plan W2.4): wrong items are caught
// with what is wrong; things stack up to their stack and take slots; a full bag takes nothing and an
// effect list that would not fit changes nothing (gold too); a quest item stays; a potion drunk in a
// real fight really gives the hero blood back.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { checkItem, itemTable, createBag } from '../src/act/items.js';
import { createWorld } from '../src/act/world.js';
import { apply, envOf, test as holds } from '../src/act/rules.js';

await R.init();
const ITEMS = [
  { id: 'potion', name: '回春药', kind: 'consumable', stack: 5, value: 8, use: [{ heal: 5 }] },
  { id: 'pelt', name: '狼皮', kind: 'material', stack: 10, value: 4 },
  { id: 'blade', name: '铁刃', kind: 'gear', slot: 'weapon', value: 30, fight: { dmgMul: 'x1.3' } },
  { id: 'seal', name: '王印', kind: 'quest' },
];

test('wrong items are caught, each with what is wrong', () => {
  const ids = new Set(['potion']);
  const bad = (it) => checkItem(it, ids).join(' | ');
  assert.deepEqual(ITEMS.flatMap((i) => checkItem(i, new Set(ITEMS.map((x) => x.id)))), []);
  assert.match(bad({ id: 'x', kind: 'material' }), /needs an id and a name/);
  assert.match(bad({ id: 'x', name: 'x', kind: 'food' }), /kind is one of/);
  assert.match(bad({ id: 'x', name: 'x', kind: 'material', stack: 0 }), /stack must be/);
  assert.match(bad({ id: 'x', name: 'x', kind: 'material', value: -1 }), /value must be/);
  assert.match(bad({ id: 'x', name: 'x', kind: 'consumable' }), /needs use/);
  assert.match(bad({ id: 'x', name: 'x', kind: 'consumable', use: [{ give: 'nothing' }] }), /use\[0\]: no item nothing/);
  assert.match(bad({ id: 'x', name: 'x', kind: 'material', use: [{ heal: 1 }] }), /only a consumable has use/);
  assert.match(bad({ id: 'x', name: 'x', kind: 'gear', slot: 'hat' }), /gear goes in a slot/);
  assert.match(bad({ id: 'x', name: 'x', kind: 'gear', slot: 'body', stack: 3 }), /gear does not stack/);
  assert.match(bad({ id: 'x', name: 'x', kind: 'gear', slot: 'body', fight: { luck: 'x2' } }), /fight.luck should be one of/);
  assert.match(bad({ id: 'x', name: 'x', kind: 'material', fight: { dmgMul: 'x2' } }), /only gear has/);
  assert.throws(() => itemTable([ITEMS[0], ITEMS[0]]), /same id/);
  // a level with a wrong item is not built
  assert.throws(() => makeScene(R, { name: 'w', spawn: [0, 0, 0], pieces: [{ kind: 'box', at: [0, -1, 0], size: [5, 1, 5] }], items: [{ id: 'x', name: 'x', kind: 'food' }] }), /kind is one of/);
});

test('things stack up to their stack and take slots; a full bag takes nothing; a quest item stays', () => {
  const state = { bag: [] };
  const got = [];
  const bag = createBag({ state, items: itemTable(ITEMS), size: 4, emit: (type, e) => got.push({ type, ...e }) });
  assert.ok(bag.give('pelt', 12)); // 10 + 2: two slots
  assert.deepEqual(state.bag, [{ item: 'pelt', n: 10 }, { item: 'pelt', n: 2 }]);
  assert.ok(bag.give('pelt', 3)); // tops the second stack up
  assert.deepEqual(state.bag.map((s) => s.n), [10, 5]);
  assert.ok(bag.give('blade') && bag.give('blade')); // gear: one a slot
  assert.equal(bag.free(), 0);
  assert.equal(bag.give('potion'), false, 'no slot for a new kind');
  assert.ok(bag.give('pelt', 5), 'but a stack with room still takes more');
  assert.equal(bag.give('pelt', 1), false, 'and not one more');
  assert.equal(bag.count('pelt'), 20);
  assert.deepEqual(got.map((e) => `${e.type}:${e.item}:${e.n}`), ['got:pelt:12', 'got:pelt:3', 'got:blade:1', 'got:blade:1', 'got:pelt:5']);
  // throwing away frees a slot; more than there is, nothing
  assert.equal(bag.drop('pelt', 21), false);
  assert.ok(bag.drop('blade'));
  assert.equal(bag.free(), 1);
  assert.equal(got.at(-1).type, 'dropped');
  // a quest item cannot be thrown away
  assert.ok(bag.give('seal'));
  assert.equal(bag.drop('seal'), false);
  assert.equal(bag.count('seal'), 1);
  // taking from the bag: from the last stack first, an empty slot goes
  assert.ok(bag.take('pelt', 12));
  assert.deepEqual(state.bag.filter((s) => s.item === 'pelt').map((s) => s.n), [8]);
  assert.throws(() => bag.give('ghost'), /no item ghost/);
});

test('effects through the world: a reward that does not fit in the bag changes nothing, gold too', () => {
  const world = createWorld({ items: ITEMS });
  world.state.wallet.gold = 10;
  const env = envOf({ world });
  const reward = [{ earn: 30 }, { give: 'pelt', n: 15 }];
  assert.ok(apply(reward, env));
  assert.equal(world.state.wallet.gold, 40);
  assert.equal(world.bag.count('pelt'), 15);
  assert.ok(holds({ has: 'pelt', n: 15 }, env) && !holds({ has: 'pelt', n: 16 }, env));
  // fill the bag: gear in every slot left
  for (let i = world.bag.free(); i > 0; i--) assert.ok(world.bag.give('blade'));
  assert.equal(world.bag.free(), 0);
  assert.equal(apply([{ earn: 30 }, { give: 'potion' }], env), false, 'no room for the potion');
  assert.equal(world.state.wallet.gold, 40, 'and so no gold either');
  // a trade that takes before it gives fits: 5 pelts out make room on the stack... the potion still needs a slot
  assert.equal(apply([{ take: 'pelt', n: 5 }, { give: 'potion' }], env), false);
  assert.ok(apply([{ take: 'pelt', n: 15 }, { give: 'potion' }], env), 'the whole stack out frees its slot');
  assert.equal(world.bag.count('potion'), 1);
  assert.equal(world.bag.count('pelt'), 0);
  // what the bus counted: got by item and n
  assert.equal(world.state.counts['got:pelt'], 15);
  assert.equal(world.state.counts['got:potion'], 1);
  // what is kept between runs is the bag and the wallet
  world.reset();
  assert.deepEqual(world.meta().bag, world.state.bag);
  assert.equal(world.meta().wallet.gold, 40);
});

test('a potion drunk in a real fight gives the hero blood back; none left or not a consumable, nothing', () => {
  const sc = makeScene(R, {
    name: 'w', spawn: [0, 0, 0], spawnYaw: 0, killY: -20, items: ITEMS,
    pieces: [{ kind: 'box', at: [0, -1, 5], size: [30, 1, 30] }, { kind: 'foe', type: 'brute', id: 'b', at: [0, 0, 2.5] }],
  }, { combat: true });
  const H = sc.cb.hero;
  // stand still until the brute has really hit the hero
  for (let t = 0; t < 12 && H.hp >= H.hpMax - 2; t += 0.25) run(sc, 0.25);
  const hurt = H.hp;
  assert.ok(hurt > 0 && hurt <= H.hpMax - 2, `the brute hit the hero (${hurt}/${H.hpMax})`);
  // the brute goes, the fight goes on with the potion
  sc.cb.foes[0].hp = 0; sc.cb.foes[0].gone = true;
  const bag = sc.world.bag;
  assert.equal(bag.use('potion'), false, 'none in the bag');
  bag.give('potion', 2); bag.give('pelt');
  assert.equal(bag.use('pelt'), false, 'a pelt is not drunk');
  const tr = [];
  assert.ok(bag.use('potion'));
  tr.push(...run(sc, 1 / 60));
  assert.equal(H.hp, Math.min(H.hpMax, hurt + 5), 'five back, no more than full');
  assert.equal(bag.count('potion'), 1);
  assert.ok(tr.flatMap((s) => s.world || []).some((e) => e.type === 'used' && e.item === 'potion'), 'the bus heard it');
  // a full hero drinks to no gain but it is still drunk (the player's choice)
  H.hp = H.hpMax;
  assert.ok(bag.use('potion'));
  assert.equal(H.hp, H.hpMax);
  assert.equal(bag.count('potion'), 0);
});
