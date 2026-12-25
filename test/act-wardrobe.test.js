// 装备栏（src/act/wardrobe.js）和武器材质（src/act/temper.js）：数字从改动表里读，不另记一份；品质只换材质，不动形状和规则。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workshop } from '../scripts/daybreak.mjs';
import { twilight } from '../scripts/twilight.mjs';
import { attackOf, outfitValues, powerOf, statRows } from '../src/act/wardrobe.js';
import { bagPanel, createPanel } from '../src/act/panel.js';
import { LOOKS } from '../src/act/looks.js';
import { METALS, boxed, tempered, tierable } from '../src/act/temper.js';
import { createModifiers } from '../src/act/modifiers.js';
import { createBag, createEquip } from '../src/act/items.js';

const spec = twilight(workshop()), table = new Map(spec.items.map((d) => [d.id, d]));
/** Only the things and the numbers: no scene is needed to dress. */
function dressing(forged = () => null) {
  const hero = { T: { run: 5.5 } }, H = { hp: 10, hpMax: 10, stamina: 100, staminaMax: 100 };
  const modifiers = createModifiers({ hero, combat: { hero: H, bare: 'fists', setWeapon() {}, setShield() {} } });
  const state = { bag: [], equip: { weapon: null, off: null, body: null, charm: null }, wallet: { gold: 0 }, quests: {} };
  const bag = createBag({ state, items: table, size: 24 });
  const equip = createEquip({ state, bag, items: table, modifiers, forged });
  H.ch = hero;
  return { world: { bag, equip, items: table, modifiers, state }, hero: H };
}

test('战力和各项数字都从改动表读：穿上一件，涨的正好是试穿时说的；看一眼不改任何东西', () => {
  const { world, hero } = dressing(), wear = (id) => { world.bag.give(id); return world.equip.put(id); };
  wear('camp-blade');
  assert.equal(powerOf(outfitValues(world).now), 100);
  for (const id of ['axe', 'vest', 'seal', 'iron-shield', 'star-robe', 'star-ring']) {
    world.bag.give(id);
    const before = JSON.stringify([world.state, world.modifiers.list, hero.hpMax]), v = outfitValues(world, table.get(id));
    assert.equal(JSON.stringify([world.state, world.modifiers.list, hero.hpMax]), before);
    const said = powerOf(v.next); assert.ok(world.equip.put(id));
    assert.equal(powerOf(outfitValues(world).now), said, id);
  }
  const rows = statRows(outfitValues(world)), hp = rows.find((r) => r.id === 'hpMax');
  assert.equal(hp.now, 17); assert.equal(hp.plus, '+7'); assert.equal(hero.hpMax, 17);
  assert.deepEqual(hp.from.map((f) => f.name + f.op), ['基础10', '铁边盾+3', '星纹长袍+4']);
  assert.ok(rows.some((r) => r.id === 'elementMul' && r.from.some((f) => f.name === table.get('star-robe').set.name)), '套装的加成也写着来源');
  assert.ok(!/undefined|NaN/.test(JSON.stringify(rows)));
});

test('战力不偏向哪一种武器；锻过的算进去，弓的加成算在弓上', () => {
  const plain = dressing().world;
  for (const id of ['camp-blade', 'field-bow', 'staff']) { plain.bag.give(id); plain.equip.put(id); assert.equal(powerOf(outfitValues(plain).now), 100, id); }
  const mod = (d) => (d?.id === 'field-bow' ? { id: 'forge:weapon', name: '星纹', from: 'gear', fight: { rangedMul: 'x1.24' } } : null);
  const { world } = dressing(mod); world.bag.give('field-bow'); world.equip.put('field-bow');
  const v = outfitValues(world); assert.ok(powerOf(v.now) > 100);
  const hit = statRows(v)[0]; assert.ok(hit.from.some((f) => f.name === '锻造' && f.op === '+24%'), JSON.stringify(hit));
  assert.ok(Math.abs(attackOf(v.now) - statRows(v)[0].now) < .06);
});

test('换上以后还停在原来那页，眼前是刚穿上的这件；点穿戴格也不翻页', () => {
  const { world, hero } = dressing(); for (const id of ['camp-blade', 'vest']) { world.bag.give(id); world.equip.put(id); }
  world.bag.give('axe'); world.bag.give('seal');
  const box = { addEventListener(type, f) { this[type] = f; } };
  globalThis.document = { createElement: () => box, body: { appendChild() {} } };
  try {
    const p = createPanel(); p.open(bagPanel(world, { hero })); const at = p.readout();
    assert.equal(at.cell, '赤铜弯刀');
    p.key('KeyE');
    assert.deepEqual([p.readout().tab, p.readout().cell, p.readout().actions], ['all', '赤铜弯刀', ['脱下']]);
    assert.equal(world.equip.slots.weapon, 'axe');
    const tap = (dataset) => box.click({ target: { closest: () => ({ dataset }) }, stopPropagation() {} });
    tap({ slot: 'body' }); assert.deepEqual([p.readout().tab, p.readout().cell], ['all', '猎手软甲']);
    tap({ slot: 'charm' }); assert.deepEqual(p.readout().actions, ['穿上锐锋坠饰']);
    p.key('ArrowRight'); assert.notEqual(p.readout().cell, '空');
    assert.match(box.innerHTML, /战力/); assert.match(box.innerHTML, /data-stat="hpMax"/);
    p.close();
  } finally { delete globalThis.document; }
});

test('七阶是七种材质：颜色各不相同，形状一点不变；不能锻的不受影响', () => {
  assert.equal(METALS.length, 7);
  for (const id of ['blade', 'cutlass', 'spear', 'bow', 'staff']) {
    assert.ok(tierable(id), id);
    const plain = boxed(LOOKS[id].parts), shape = [...plain.attributes.position.array], seen = new Set();
    for (let t = 0; t < 7; t++) {
      const g = tempered(plain, id, t); seen.add([...g.attributes.color.array].map((c) => c.toFixed(3)).join());
      const a = g.attributes.position; g.computeBoundingBox(); plain.computeBoundingBox();
      for (const k of ['x', 'y', 'z']) for (const e of ['min', 'max']) assert.ok(Math.abs(g.boundingBox[e][k] - plain.boundingBox[e][k]) < 1e-5, id + t);
      assert.ok(a.count > 0);
    }
    assert.equal(seen.size, 7, id + '有两阶长得一样'); assert.deepEqual([...plain.attributes.position.array], shape);
  }
  assert.ok(!tierable('vest'));
});
