// SR.4 武器轮盘 (docs/26 §3, after the exemplar game): Tab held opens a ring, time slows; the slots are kinds of
// weapon worked out from what each does (aims: 远程, thrown: 投掷, else 近战), the middle is 收起, the last slot the
// things to use. Let go takes it up: really in the hand, really drawn, a potion really drunk.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { timeScaleOf, WHEEL_SLOW, WEAPONS } from '../src/act/combat.js';
import { wheelOf, createWheel, applyChoice, slotAt, barsOf, KINDS } from '../src/act/wheel.js';
import { BUTTONS, ACTIONS, checkActions } from '../src/act/actions.js';

await R.init();
const HARBOR = JSON.parse(fs.readFileSync(new URL('../src/act/levels/harbor.json', import.meta.url)));
const scene = () => { const sc = makeScene(R, HARBOR, { combat: true }); run(sc, 0.2); return sc; };
const slot = (r, id) => r.slots.find((s) => s.id === id);
const RIGHT = 1; // with four slots: 近战 up, 远程 right, 投掷 down, 物品 left

test('the ring: 近战 holds the cutlass in hand, 远程 the pistol in the bag, 物品 the potions; the middle is 收起', () => {
  const sc = scene(); sc.world.bag.give('pistol', 1);
  const r = wheelOf(sc.world);
  assert.deepEqual(r.slots.map((s) => s.name), ['近战', '远程', '投掷', '物品']);
  assert.deepEqual(slot(r, 'melee').entries.map((e) => [e.name, e.worn]), [['弯刀', true]]);
  assert.deepEqual(slot(r, 'gun').entries.map((e) => e.name), ['燧发手枪']);
  assert.equal(slot(r, 'throw').entries.length, 0);
  assert.deepEqual(slot(r, 'items').entries.map((e) => [e.name, e.n]), [['刀伤药', 2]]);
  assert.equal(r.center.name, '收起');
});

test('a new weapon falls into its kind by what it does, with no change to the wheel', () => {
  const items = new Map([['axe', { kind: 'gear', slot: 'weapon', name: '飞斧', fight: { weapon: 'spear' } }], ['club', { kind: 'gear', slot: 'weapon', name: '棍', fight: {} }]]);
  const world = { items, equip: { slots: { weapon: 'club' } }, bag: { slots: [{ item: 'axe', n: 1 }] } };
  const r = wheelOf(world);
  assert.deepEqual(slot(r, 'throw').entries.map((e) => e.name), ['飞斧'], 'thrown (it has throw): 投掷');
  assert.deepEqual(slot(r, 'melee').entries.map((e) => e.name), ['棍'], 'names no weapon: a blade, 近战');
  assert.equal(KINDS.length, 3);
});

test('pushed right and let go: the pistol is in the hand and drawn; the cutlass back in the bag', () => {
  const sc = scene(); sc.world.bag.give('pistol', 1);
  const w = createWheel(); w.open(wheelOf(sc.world));
  assert.equal(w.readout().at, -1, 'opens in the middle');
  w.aim(200, 0);
  assert.equal(w.readout().at, RIGHT);
  assert.equal(w.readout().pick.name, '燧发手枪');
  const word = applyChoice(w.close(), { world: sc.world, hero: sc.cb.hero });
  assert.equal(word, '拿起燧发手枪');
  run(sc, 0.1);
  assert.equal(sc.world.equip.slots.weapon, 'pistol');
  assert.equal(sc.cb.weapon, 'pistol');
  assert.equal(sc.cb.hero.armed, true);
  assert.equal(sc.world.bag.count('cutlass'), 1);
  // raised and pressed it fires, so it really is the gun in the hand
  const tr = run(sc, 1.2, (t) => ({ guard: true, attack: t > 0.5 && t < 0.55 }));
  assert.ok(tr.flatMap((s) => s.events || []).some((e) => e.type === 'shot' || e.type === 'shoot' || e.kind === 'shot'), 'a shot');
});

test('the middle puts the weapon away; an empty slot does nothing', () => {
  const sc = scene(); sc.cb.hero.armed = true;
  const w = createWheel(); w.open(wheelOf(sc.world));
  assert.equal(applyChoice(w.close(), { world: sc.world, hero: sc.cb.hero }), '收起武器');
  assert.equal(sc.cb.hero.armed, false);
  w.open(wheelOf(sc.world)); w.aim(0, 200); // down: 投掷, empty
  assert.equal(w.readout().pick, null);
  assert.equal(applyChoice(w.close(), { world: sc.world, hero: sc.cb.hero }), null);
  assert.equal(sc.world.equip.slots.weapon, 'cutlass');
});

test('物品: a potion picked is drunk on letting go (hp up, one fewer)', () => {
  const sc = scene(); sc.cb.hero.hp = 3;
  const w = createWheel(); w.open(wheelOf(sc.world)); w.aim(-200, 0);
  assert.equal(w.readout().pick.name, '刀伤药');
  applyChoice(w.close(), { world: sc.world, hero: sc.cb.hero });
  run(sc, 0.1);
  assert.ok(sc.cb.hero.hp > 3, `hp ${sc.cb.hero.hp}`);
  assert.equal(sc.world.bag.count('potion'), 1);
});

test('two of one kind: the mouse wheel goes round them; a tap again on the slot does too', () => {
  const items = new Map([['a', { kind: 'gear', slot: 'weapon', name: '刀甲', fight: { weapon: 'blade' } }], ['b', { kind: 'gear', slot: 'weapon', name: '刀乙', fight: { weapon: 'cutlass' } }]]);
  const world = { items, equip: { slots: { weapon: 'a' } }, bag: { slots: [{ item: 'b', n: 1 }] } };
  const w = createWheel(); w.open(wheelOf(world)); w.aim(0, -200);
  assert.equal(w.readout().pick.name, '刀甲');
  w.cycle(1); assert.equal(w.readout().pick.name, '刀乙');
  w.cycle(1); assert.equal(w.readout().pick.name, '刀甲');
  w.point(0); assert.equal(w.readout().pick.name, '刀乙', 'a tap on the slot picked goes round');
});

test('slots by direction: up first, then clockwise; near the middle is the middle', () => {
  assert.equal(slotAt(0, -1, 4), 0); assert.equal(slotAt(1, 0, 4), 1); assert.equal(slotAt(0, 1, 4), 2); assert.equal(slotAt(-1, 0, 4), 3);
  assert.equal(slotAt(0.1, 0.1, 4), -1);
});

test('any choosing on the wheel slows time (as aiming in the air does; they do not stack)', () => {
  assert.equal(timeScaleOf({ aiming: false, mode: 'ground', wheel: true }), WHEEL_SLOW);
  assert.equal(timeScaleOf({ aiming: true, mode: 'air', wheel: true }), 0.3);
  assert.equal(timeScaleOf({ aiming: false, mode: 'ground' }), 1);
});

test('the bars come from the feel data: a gun reaches far and reloads, a blade has no reload', () => {
  const b = (id) => Object.fromEntries(barsOf(WEAPONS[id]).map((x) => [x.id, x.v]));
  assert.ok(b('pistol').reach > b('cutlass').reach);
  assert.ok(b('pistol').dmg > b('cutlass').dmg);
  assert.equal(b('cutlass').reload, null);
  assert.ok(b('pistol').reload > 0);
  for (const id of ['cutlass', 'pistol', 'fists']) for (const v of Object.values(b(id))) assert.ok(v == null || (v >= 0 && v <= 1));
});

test('keys: Tab / LB / 武器 hold the wheel; the guard on the left trigger, the bag is B (and I); no conflict', () => {
  assert.deepEqual(BUTTONS.wheel.keys, ['Tab']); assert.deepEqual(BUTTONS.wheel.pad, [4]); assert.equal(BUTTONS.wheel.touch, '武器');
  assert.deepEqual(BUTTONS.guard.pad, [6]); assert.deepEqual(BUTTONS.attack.pad, [2, 7]);
  assert.ok(BUTTONS.bag.keys.includes('KeyB'));
  assert.ok(ACTIONS.some((a) => a.id === 'wheel'));
  assert.deepEqual(checkActions(), []);
});

test('isOpen says whether it is open (open() opens it)', () => {
  const w = createWheel(); assert.equal(w.isOpen, false);
  w.open({ slots: [{ id: 'melee', name: '近战', entries: [] }], center: { kind: 'away', name: '收起' } });
  assert.equal(w.isOpen, true); w.close(); assert.equal(w.isOpen, false);
});
