// The clothes in the camp's bag (attire.js): they follow the coat that is worn, a slot can be picked apart from it, the
// pick is kept with the save, and no number ever changes with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { twilight } from '../scripts/twilight.mjs';
import { workshop } from '../scripts/daybreak.mjs';
import { attireOf, pickAttire, cleanAttire, outfitOfGear, wholeOutfit, OUTFITS } from '../src/act/attire.js';
import { buildLevel } from '../src/act/level.js';
import { cleanMeta } from '../src/act/save.js';
import { bagPanel } from '../src/act/panel.js';
import { createWorld, emptyMeta, nextRun } from '../src/act/world.js';
import { makeScene } from '../src/act/sim.js';

await R.init();
const spec = twilight(workshop()), items = new Map(spec.items.map((d) => [d.id, d]));
const world = (meta) => createWorld({ items: spec.items, place: spec.name, ...(meta ? { meta } : {}) });

test('衣服跟着身上那件走；指定过的那一格不跟；四件套装衣服都对得上一套', () => {
  assert.equal(buildLevel(spec).wardrobe, true);
  const coats = spec.items.filter((d) => d.slot === 'body' && d.set).map(outfitOfGear);
  assert.deepEqual([...coats].sort(), OUTFITS.slice(1).map((o) => o.id).sort());
  assert.deepEqual(attireOf(null, items.get('star-robe')), wholeOutfit('mage'));
  assert.deepEqual(attireOf(null, null), wholeOutfit('own'));
  assert.deepEqual(attireOf({ head: 'night' }, items.get('star-robe')), { head: 'night', body: 'mage', legs: 'mage' });
  assert.deepEqual(attireOf({ body: 'own' }, items.get('night-cloak')), { head: 'night', body: 'own', legs: 'night' });
  assert.deepEqual(pickAttire(null, 'all', 'tamer'), wholeOutfit('tamer'));
  assert.deepEqual(pickAttire({ head: 'night', legs: 'mage' }, 'head'), { legs: 'mage' });
  assert.equal(pickAttire({ head: 'night' }, 'all'), null);
});

test('选过的衣服存进存档，过一天还在；没选过的存档一个字都不多；乱写的清掉', () => {
  const tidy = (m) => cleanMeta(JSON.parse(JSON.stringify(m)), { items }).meta;
  const w = world(); assert.ok(!('attire' in tidy(w.meta())));
  w.state.attire = { head: 'mage' };
  const kept = tidy(w.meta()); assert.deepEqual(kept.attire, { head: 'mage' });
  assert.deepEqual(world(kept).state.attire, { head: 'mage' });
  assert.deepEqual(nextRun(kept, spec, { rest: true }).meta.attire, { head: 'mage' });
  w.replace(emptyMeta()); assert.ok(!('attire' in w.state));
  w.replace(kept); assert.deepEqual(w.state.attire, { head: 'mage' });
  assert.deepEqual(cleanAttire({ head: 'crown', body: 'night', feet: 'mage' }), { body: 'night' });
  assert.ok(!('attire' in tidy({ ...emptyMeta(), attire: { head: 'crown' } })));
});

test('背包的外观页：点哪格换哪格，换回去就跟着装备；只有开了换装的关卡才有；数值一点不变', () => {
  const s = makeScene(R, spec, { combat: true }), w = s.world, hero = s.cb.hero;
  assert.ok(!bagPanel(w, { hero }).tabs().some((t) => t.id === 'looks'));
  const attire = { picked: () => w.state.attire, pick(slot, id) { const p = pickAttire(w.state.attire, slot, id); if (p) w.state.attire = p; else delete w.state.attire; } };
  const p = bagPanel(w, { hero, attire }), rows = () => p.sections('looks');
  assert.ok(p.tabs().some((t) => t.id === 'looks'));
  assert.deepEqual(rows().map((r) => r.title), ['整套', '头', '身', '腿脚']);
  assert.ok(rows().every((r) => r.cells.length === OUTFITS.length + 1 && r.cells[0].shown));
  const nums = () => JSON.stringify([hero.hpMax, hero.staminaMax, s.cb.weapon, s.ch.tune ?? null, w.state.equip]), was = nums();
  const pick = (r, name) => { const c = rows()[r].cells.find((x) => x.name === name); assert.ok(p.detail(c).actions.length); assert.equal(p.act(c, 'look'), ''); };
  pick(1, '兜帽'); pick(3, '毛边靴');
  assert.deepEqual(w.state.attire, { head: 'night', legs: 'tamer' });
  assert.deepEqual(rows().map((r) => r.cells.filter((c) => c.shown).map((c) => c.name).join()), ['', '兜帽', '跟着装备', '毛边靴']);
  assert.deepEqual(p.detail(rows()[1].cells.find((c) => c.shown)).actions, []);
  pick(0, '秘法'); assert.deepEqual(w.state.attire, wholeOutfit('mage')); assert.equal(rows()[0].cells.find((c) => c.shown).name, '秘法');
  pick(0, '跟着装备'); assert.ok(!('attire' in w.state));
  assert.equal(nums(), was);
});
