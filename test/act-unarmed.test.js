// Bare hands (12-14, the user: "开局没装备为什么还有剑？脱光了也有默认剑？"): in a level with weapons to wear, the
// hand holds only what is worn. Nothing worn is fists, not a blade: nothing is drawn in the hand, the status line
// says 空手, the rules can read it ({ not: { wears: "weapon" } }). What a level starts with is its data (start.equip).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { resolveLevel } from '../src/act/dungeon.js';
import { wornLooks } from '../src/act/looks.js';
import { test as holds, checkCond } from '../src/act/rules.js';

await R.init();
const dir = new URL('../src/act/levels/', import.meta.url);
const read = (n) => JSON.parse(fs.readFileSync(new URL(`${n}.json`, dir), 'utf8'));
const loadLevel = async (n) => read(n);
const scene = async (name) => makeScene(R, await resolveLevel(read(name), loadLevel), { combat: true });
const drawn = (sc) => wornLooks(sc.world.state.equip, sc.world.items, sc.cb.weapon);

test('harbor starts with what its data gives (a cutlass in the hand); stripped, bare fists and nothing drawn', async () => {
  const sc = await scene('harbor');
  assert.equal(sc.world.state.equip.weapon, 'cutlass');
  assert.equal(sc.cb.weapon, 'cutlass');
  assert.equal(drawn(sc).weapon?.id, 'cutlass');
  assert.ok(sc.world.equip.off('weapon'), 'taken off into the bag');
  assert.equal(sc.cb.weapon, 'fists', 'no sword left in the hand');
  assert.equal(drawn(sc).weapon, undefined, 'nothing drawn in the hand or on the back');
  assert.ok(holds({ not: { wears: 'weapon' } }, { state: sc.world.state }), 'the rules read bare hands');
  assert.ok(sc.world.equip.put('cutlass'));
  assert.equal(sc.cb.weapon, 'cutlass', 'put back on: in the hand again');
});

test('camp and gym start with nothing worn: bare fists, and the first blow lands as a punch', async () => {
  for (const name of ['camp', 'gym']) {
    const sc = await scene(name);
    assert.equal(sc.world.state.equip.weapon, null, `${name}: nothing worn at the start`);
    assert.equal(sc.cb.weapon, 'fists', `${name}: bare-handed, not a blade`);
    assert.equal(drawn(sc).weapon, undefined);
  }
});

test('a level with nothing to wear keeps its fighter\'s blade (there is no gear to be without)', async () => {
  const sc = await scene('dungeon-1');
  assert.equal(sc.cb.weapon, 'blade');
  run(sc, 0.1);
  assert.equal(sc.cb.weapon, 'blade');
});

test('wears: a slot or an item; a slot or item that is not there is named', () => {
  const state = { equip: { weapon: 'cutlass', body: null, charm: null } };
  assert.ok(holds({ wears: 'weapon' }, { state }));
  assert.ok(holds({ wears: 'cutlass' }, { state }));
  assert.ok(!holds({ wears: 'body' }, { state }));
  assert.ok(!holds({ wears: 'vest' }, { state }));
  assert.deepEqual(checkCond({ wears: 'weapon' }, { items: new Set() }), []);
  assert.match(checkCond({ wears: 'crown' }, { items: new Set(['cutlass']) }).join(), /no item crown/);
});
