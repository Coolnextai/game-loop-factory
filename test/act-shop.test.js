// A merchant's shop (src/act/shop.js, the shop panel in src/act/panel.js; docs/21 3.11; plan W2.9):
// gold picked up off the floor buys a potion from the merchant the hero has just talked to, and the
// potion bought heals the hero (in a real fight: test/act-items.test.js); without enough gold nothing is bought; with the
// bag full nothing is bought; selling the pelts really puts gold in the purse; a quest item is not
// bought; sold out is sold out, and the stock comes back when the level starts again.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { shopPanel } from '../src/act/panel.js';
import { BAG_SIZE } from '../src/act/items.js';

await R.init();
const ITEMS = [
  { id: 'potion', name: '回春药', kind: 'consumable', stack: 5, value: 8, use: [{ heal: 5 }] },
  { id: 'pelt', name: '狼皮', kind: 'material', stack: 10, value: 4 },
  { id: 'blade', name: '铁刃', kind: 'gear', slot: 'weapon', value: 30, fight: { dmgMul: 'x1.3' } },
  { id: 'rock', name: '石子', kind: 'material', stack: 1, value: 0 },
  { id: 'seal', name: '王印', kind: 'quest', value: 50 },
];
const SMITH = { kind: 'person', id: 'smith', name: '老铁匠', say: ['要点什么？'], at: [1.4, 0, 2.6], shop: { stock: [{ item: 'potion', n: 2 }, { item: 'blade', n: 1 }], sell: 0.5 } };
const floor = { kind: 'box', at: [0, -1, 5], size: [40, 1, 40] };
const scene = (pieces = []) => makeScene(R, { name: 's', spawn: [0, 0, 0], spawnYaw: 0, killY: -20, items: ITEMS, pieces: [floor, SMITH, ...pieces] }, { combat: true });
const bus = (tr) => tr.flatMap((s) => s.world || []);
const go = (x, z) => (t, ch) => { const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.3 ? {} : { move: [dx / d, dz / d], walk: d < 1 }; };
const walk = (sc, x, z, secs = 6) => { const tr = []; for (let t = 0; t < secs && Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > 0.35; t += 1 / 60) tr.push(...run(sc, 1 / 60, go(x, z))); return tr; };
const press = (sc) => [...run(sc, 1 / 60, () => ({ talk: true })), ...run(sc, 1 / 60)];
const shopOf = (sc) => sc.mods.find((m) => m.id === 'people').shop('smith');

test('gold picked up buys a potion from the merchant just talked to; the potion bought heals', () => {
  const sc = scene([{ kind: 'pickup', id: 'g', at: [0, 0, 1.2], gold: 10 }]);
  walk(sc, 0, 1.2);
  assert.equal(sc.world.state.wallet.gold, 10, 'the gold is picked up');
  walk(sc, 1.3, 1.1);
  const ev = [...bus(press(sc)), ...bus(press(sc))];
  assert.ok(ev.some((e) => e.type === 'shop' && e.person === 'smith'), 'the talk ends in the shop');
  const shop = shopOf(sc);
  assert.equal(shop.buyPrice('potion'), 8);
  assert.equal(shop.buy('potion'), '');
  assert.equal(sc.world.state.wallet.gold, 2);
  assert.equal(sc.world.bag.count('potion'), 1);
  assert.deepEqual(shop.stock().find((x) => x.item === 'potion'), { item: 'potion', n: 1, price: 8 });
  const ev2 = bus(run(sc, 1 / 60));
  assert.ok(ev2.some((e) => e.type === 'bought' && e.item === 'potion' && e.gold === 8 && e.from === 'smith'));
  const H = sc.cb.hero;
  H.hp = 3;
  assert.ok(sc.world.bag.use('potion'));
  assert.equal(H.hp, 8);
});

test('without enough gold, or with the bag full, nothing is bought, and it says why', () => {
  const sc = scene(); const w = sc.world; const shop = shopOf(sc);
  w.state.wallet.gold = 5;
  assert.equal(shop.buy('potion'), '钱不够：要 8 金，你有 5 金');
  assert.equal(w.state.wallet.gold, 5);
  assert.equal(w.bag.count('potion'), 0);
  assert.equal(shop.stock()[0].n, 2, 'the stock is the same');
  w.state.wallet.gold = 100;
  for (let i = 0; i < BAG_SIZE; i++) w.bag.give('rock');
  assert.equal(w.bag.free(), 0);
  assert.equal(shop.buy('potion'), '背包满了');
  assert.equal(w.state.wallet.gold, 100);
  assert.equal(shop.stock()[0].n, 2);
});

test('selling the pelts really puts gold in the purse; a quest item, or one worth nothing, is not bought', () => {
  const sc = scene(); const w = sc.world; const shop = shopOf(sc);
  w.bag.give('pelt', 3); w.bag.give('seal'); w.bag.give('rock');
  assert.equal(shop.sellPrice('pelt'), 2);
  assert.equal(shop.sell('pelt'), '');
  assert.equal(shop.sell('pelt'), '');
  assert.equal(w.state.wallet.gold, 4);
  assert.equal(w.bag.count('pelt'), 1);
  assert.equal(shop.sell('seal'), '任务要用，不能卖');
  assert.equal(shop.sell('rock'), '不值钱，老铁匠不收');
  assert.equal(shop.sell('blade'), '背包里没有这个');
  assert.equal(w.state.wallet.gold, 4);
  assert.equal(w.bag.count('seal'), 1);
  const ev = bus(run(sc, 1 / 60));
  assert.deepEqual(ev.filter((e) => e.type === 'sold').map((e) => `${e.item}:${e.gold}`), ['pelt:2', 'pelt:2']);
});

test('sold out is sold out; the stock comes back when the level starts again', () => {
  const sc = scene(); const w = sc.world; const shop = shopOf(sc);
  w.state.wallet.gold = 100;
  assert.equal(shop.buy('blade'), '');
  assert.equal(shop.buy('blade'), '卖完了');
  assert.equal(w.state.wallet.gold, 70);
  assert.equal(shop.buy('pelt'), '老铁匠不卖这个');
  sc.mods.find((m) => m.id === 'people').reset();
  assert.equal(shop.stock().find((x) => x.item === 'blade').n, 1);
});

test('the shop panel: what it sells with price and stock, the bag with what it pays; its buttons buy and sell', () => {
  const sc = scene(); const w = sc.world; const shop = shopOf(sc);
  w.state.wallet.gold = 12; w.bag.give('pelt', 2); w.bag.give('seal');
  const sp = shopPanel(w, shop);
  const [sells, mine] = sp.sections();
  assert.deepEqual(sells.cells.map((c) => `${c.name} ${c.sub}`), ['回春药 8 金 · 剩 2', '铁刃 30 金 · 剩 1']);
  assert.deepEqual(mine.cells.map((c) => `${c.name} ${c.sub}`), ['狼皮 卖 2 金', '王印 不收']);
  assert.equal(sp.info(), `钱 12　背包 2/${BAG_SIZE} 格`);
  assert.deepEqual(sp.detail(sells.cells[0]).actions.map((a) => a.label), ['买（8 金）']);
  assert.deepEqual(sp.detail(mine.cells[1]).actions, [], 'a quest item: no 卖');
  assert.equal(sp.act(sells.cells[1], 'buy'), '钱不够：要 30 金，你有 12 金');
  assert.equal(sp.act(sells.cells[0], 'buy'), '');
  assert.equal(sp.act(sp.sections()[1].cells.find((c) => c.item === 'pelt'), 'sell'), '');
  assert.equal(w.state.wallet.gold, 12 - 8 + 2);
  assert.equal(w.bag.count('potion'), 1);
  assert.equal(w.bag.count('pelt'), 1);
});

test('买 opens the catalogue (SR.4): the whole screen, a page per class, a list; gear set against what is worn; 卖 the bag by page', () => {
  const sc = scene(); const w = sc.world; const shop = shopOf(sc);
  w.state.wallet.gold = 40; w.bag.give('pelt', 2);
  const cat = shopPanel(w, shop, 'buy');
  assert.equal(cat.full, true, 'the catalogue fills the screen');
  assert.equal(cat.title, '老铁匠的货');
  assert.deepEqual(cat.tabs().map((t) => t.name), ['武器', '药']);
  const [list] = cat.sections('weapons');
  assert.equal(list.kind, 'list');
  assert.deepEqual(list.cells.map((c) => `${c.name} ${c.sub}`), ['铁刃 30 金 · 剩 1']);
  const blade = cat.detail(list.cells[0]);
  assert.ok(blade.lines.includes('比身上的空着：绿的是强了，红的是弱了'));
  const dmg = blade.bars.find((b) => b.name === '伤害');
  assert.ok(dmg.v > dmg.was, 'more than bare hands');
  assert.equal(cat.act(list.cells[0], 'buy'), '');
  assert.equal(w.bag.count('blade'), 1);
  const sell = shopPanel(w, shop, 'sell');
  assert.equal(sell.full, false);
  assert.deepEqual(sell.tabs().map((t) => t.name), ['武器', '货物']);
  assert.deepEqual(sell.sections('goods')[0].cells.map((c) => `${c.name} ${c.sub}`), ['狼皮 卖 2 金']);
});
