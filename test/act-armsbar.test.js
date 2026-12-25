// The weapons at hand (src/act/armsbar.js): a number is always the same weapon, the scroll wheel goes round what is there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { armsOf, nextArm } from '../src/act/armsbar.js';

const weapon = (id, w) => ({ id, name: id, kind: 'gear', slot: 'weapon', fight: { weapon: w } });
const items = new Map([weapon('sword', 'blade'), { id: 'hat', kind: 'gear', slot: 'body' }, weapon('bow', 'bow'), weapon('spear', 'spear')].map((d) => [d.id, d]));
const world = (worn, ...packed) => ({ items, equip: { slots: { weapon: worn } }, bag: { count: (id) => (packed.includes(id) ? 1 : 0) } });

test('weapons keep their order whichever is worn, and a thrown one keeps its place', () => {
  assert.deepEqual(armsOf(world('bow', 'spear', 'sword', 'hat')).map((a) => a.item), ['sword', 'bow', 'spear']);
  assert.deepEqual(armsOf(world('spear', 'bow', 'sword')).map((a) => a.item), ['sword', 'bow', 'spear']);
  const out = armsOf(world(null, 'bow', 'sword'), ['spear']);
  assert.deepEqual(out.map((a) => [a.item, !!a.flung]), [['sword', false], ['bow', false], ['spear', true]]);
  assert.deepEqual(armsOf(world('sword')).map((a) => a.item), ['sword'], 'only what is carried');
});

test('the scroll goes to the next and round, passes over a thrown one, and does nothing with a single weapon', () => {
  const all = armsOf(world('bow', 'sword', 'spear'));
  assert.equal(nextArm(all, 1).item, 'spear'); assert.equal(nextArm(all, -1).item, 'sword');
  assert.equal(nextArm(armsOf(world('spear', 'sword', 'bow')), 1).item, 'sword');
  assert.equal(nextArm(armsOf(world('bow', 'sword'), ['spear']), 1).item, 'sword');
  assert.equal(nextArm(armsOf(world(null, 'sword', 'bow')), 1).item, 'sword');
  assert.equal(nextArm(armsOf(world('bow')), 1), null);
});
