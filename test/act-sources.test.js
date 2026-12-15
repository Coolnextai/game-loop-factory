// Where things come from (plan SC.18, src/act/sources.js): the design says, for each class of thing, which ways
// it comes by (掉落, 箱子, 商店, 奖励, 起手) and why; the check reads from the levels where every thing really comes
// from, by what the pieces are, and holds them to it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sourcesOf, neededOf, usedOf, classOf, checkSources } from '../src/act/sources.js';
import { checkDesign, designPage } from '../src/act/design.js';

const design = () => JSON.parse(fs.readFileSync('src/act/design/harbor.json', 'utf8'));
const levelsOf = (d) => d.acts.flatMap((a) => a.levels).map((id) => ({ id, spec: JSON.parse(fs.readFileSync(`src/act/levels/${id}.json`, 'utf8')) }));
const itemsOf = (levels) => levels.flatMap((l) => l.spec.items || []);
const harbor = (levels) => levels.find((l) => l.id === 'harbor').spec;

test('sources: the harbor\'s things all come from somewhere, each in its class, by the ways the design says', () => {
  const d = design(); const levels = levelsOf(d);
  const r = checkDesign(d, { levels });
  assert.deepEqual(r.bad, []);
  const by = Object.fromEntries(r.sources.rows.map((x) => [x.class.id, x.items.map((i) => i.item.id)]));
  assert.deepEqual(by.weapons, ['cutlass', 'pistol']);
  assert.ok(by.relics.length === 6 && by.goods.includes('silver') && by.tools.includes('lockpick'));
  for (const it of itemsOf(levels)) assert.ok(r.sources.rows.some((x) => x.items.some((i) => i.item.id === it.id)), `${it.id} is in a class`);
  // read from what the pieces are: the pistol from the shop, a potion from the guards' loot (by chance) and the start
  const src = sourcesOf(levels);
  assert.deepEqual([...new Set(src.pistol.map((s) => s.way))], ['shop']);
  assert.ok(src.potion.some((s) => s.way === 'drop' && s.random) && src.potion.some((s) => s.way === 'start'));
  // what opens the way: the plan a flag-giving quest wants, the powder a bomb wall needs, the lockpick for the
  // locked chest the plan is in; the silver a bounty for gold wants is not needed
  const need = neededOf(levels);
  for (const id of ['fort-plan', 'powder', 'lockpick']) assert.ok(need.has(id), id);
  assert.ok(!need.has('silver'));
  assert.ok(usedOf(levels).has('draught'), 'a cask uses the draught');
  assert.match(designPage(d, { levels }), /东西从哪来[\s\S]*燧发手枪：商店/);
});

test('sources: a weapon dropped by the guards, or put in a chest, breaks the class\'s ways (攒钱挑武器 would be crushed)', () => {
  const d = design(); const levels = levelsOf(d);
  harbor(levels).loot.find((t) => t.id === 'guard').entries.push({ item: 'pistol', w: 1 });
  const bad = checkSources(d, levels, itemsOf(levels)).bad;
  assert.ok(bad.some((b) => /燧发手枪.*从掉落拿得到.*武器只走起手、商店/.test(b)), bad.join('\n'));
  assert.ok(bad.some((b) => /燧发手枪.*随机给它.*不靠运气/.test(b)));
});

test('sources: a thing needed to open the way that only luck gives is caught; so is a thing from nowhere and one in no class', () => {
  const d = design(); const levels = levelsOf(d);
  // the fort plan only in a random table, not the chest
  const fort = levels.find((l) => l.id === 'harbor-fort').spec;
  const box = fort.pieces.find((p) => p.id === 'plan-box');
  box.drops = box.drops.filter((x) => x.item !== 'fort-plan');
  harbor(levels).loot.push({ id: 'maybe', entries: [{ item: 'fort-plan', w: 1 }, { w: 9 }] });
  fort.pieces.push({ kind: 'chest', id: 'odd', at: [0, 0, 0], loot: 'maybe' });
  d.items.find((c) => c.id === 'quest').random = true; // even a class that allows luck: needed things may not hang on it
  const items = [...itemsOf(levels), { id: 'kite', name: '风筝', kind: 'material' }, { id: 'pet', name: '小狗', kind: 'pet' }];
  const bad = checkSources(d, levels, items).bad;
  assert.ok(bad.some((b) => /要塞布防图.*推进要它，可它只能随机拿到/.test(b)), bad.join('\n'));
  assert.ok(bad.some((b) => /风筝.*哪儿都拿不到/.test(b)));
  assert.ok(bad.some((b) => /小狗.*不在任何物品分类里/.test(b)));
});

test('sources: a class is known by its properties: a new weapon in the shop is a weapon, with no list of ids to add it to', () => {
  const d = design(); const levels = levelsOf(d);
  const axe = { id: 'axe', name: '斧头', kind: 'gear', slot: 'weapon', value: 60 };
  assert.equal(classOf(d.items, axe).id, 'weapons');
  harbor(levels).pieces.find((p) => p.shop).shop.stock.push({ item: 'axe', n: 1 });
  const r = checkSources(d, levels, [...itemsOf(levels), axe]);
  assert.deepEqual(r.bad, []);
  assert.ok(r.rows.find((x) => x.class.id === 'weapons').items.some((i) => i.item.id === 'axe'));
});

test('sources: a class must say its ways, why, how the world answers, and its checks', () => {
  const d = design(); const levels = levelsOf(d);
  const w = d.items.find((c) => c.id === 'weapons');
  delete w.why; delete w.answer; w.ways = ['loot']; w.checks.fair = '缺';
  const bad = checkSources(d, levels, itemsOf(levels)).bad;
  for (const re of [/武器：要写为什么/, /武器：有回应/, /武器：没有 loot 这条路/, /武器：有没过的关/]) assert.ok(bad.some((b) => re.test(b)), `${re}\n${bad.join('\n')}`);
  delete d.items;
  assert.match(checkSources(d, levels, itemsOf(levels)).bad[0], /没写物品分类/);
});
