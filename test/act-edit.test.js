// One sentence changes the game (src/act/edit.js, plan W2.20; A14): five typical sentences, each
// played for real in the changed game (bought from the merchant, opened, taken, met in the dungeon),
// each leaving the game finishable and each undone back to the game as it was; sentences that would
// make the game unfinishable are turned down, saying why; sentences not understood say what can be said.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { buildDungeon } from '../src/act/dungeon.js';
import { withGame } from '../src/act/trip.js';
import { read, check, tryEdit, readEdits, editAndKeep, undoLast, num } from '../src/act/edit.js';

await R.init();
const load = (n) => JSON.parse(readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url)));
const GAME = { camp: load('camp'), dungeons: { 'dungeon-1': load('dungeon-1'), 'rogue-1': load('rogue-1') } };
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const camp = (game) => makeScene(R, game.camp, { combat: true });
const shop = (sc) => sc.mods.find((m) => m.id === 'people').shop('camp-peddler');
const go = (x, z) => (t, ch) => { const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.3 ? {} : { move: [dx / d, dz / d], walk: d < 1 }; };
const walk = (sc, x, z) => { for (let t = 0; t < 8 && Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > 0.35; t += 1 / 60) run(sc, 1 / 60, go(x, z)); };
const press = (sc) => [...run(sc, 1 / 60, () => ({ talk: true })), ...run(sc, 1 / 60)];
// a sentence kept, then undone: the game as it was
function keepAndUndo(text) {
  const store = memory();
  const r = editAndKeep(store, 'camp', GAME, [], text);
  assert.ok(!r.why, `${text}: ${r.why}`);
  assert.deepEqual(check(r.game), [], 'still finishable');
  assert.deepEqual(readEdits(store, 'camp').game, r.game, 'kept');
  assert.deepEqual(readEdits(store, 'camp').history.map((h) => h.text), [text]);
  const u = undoLast(store, 'camp');
  assert.deepEqual(u.said, r.said, 'undone, saying what');
  assert.equal(readEdits(store, 'camp'), null, 'back to the game as it was');
  return r;
}

test('numbers as said', () => {
  assert.deepEqual(['3', '一', '两', '十', '十二', '二十', '二十五', 'x', ''].map(num), [3, 1, 2, 10, 12, 20, 25, null, null]);
});

test('the camp as it comes is finishable', () => assert.deepEqual(check(GAME), []));

test('“货郎多卖一把铁刃”: two blades can be bought for real', () => {
  const r = keepAndUndo('货郎多卖一把铁刃');
  assert.deepEqual(r.said, ['货郎卖的铁刃：1 个 → 2 个']);
  const sc = camp(r.game); sc.world.state.wallet.gold = 100;
  assert.equal(shop(sc).buy('blade'), ''); assert.equal(shop(sc).buy('blade'), '');
  assert.equal(sc.world.bag.count('blade'), 2);
  assert.notEqual(shop(sc).buy('blade'), '', 'only two');
  assert.equal(shop(camp(GAME)).stock().find((s) => s.item === 'blade').n, 1, 'the game as it was: one');
});

test('“回春药改成 5 块”: the merchant sells it for 5', () => {
  const r = keepAndUndo('回春药改成 5 块');
  assert.deepEqual(r.said, ['回春药的价格：8 → 5（卖给商人得一半）']);
  const sc = camp(r.game); sc.world.state.wallet.gold = 12;
  assert.equal(shop(sc).buy('potion'), '');
  assert.equal(sc.world.state.wallet.gold, 7);
});

test('“莽汉的赏金改成打 2 个射手”: the bounty asks two archers, and the dungeons have archers', () => {
  const r = keepAndUndo('莽汉的赏金改成打 2 个射手');
  assert.deepEqual(r.said, ['「莽汉的赏金」：打倒 1 个莽汉 → 打倒 2 个射手']);
  const sc = camp(r.game);
  sc.world.quests.take('q-brute');
  assert.equal(sc.world.quests.readout().find((q) => q.id === 'q-brute').progress, '0/2');
  assert.equal(tryEdit(GAME, '莽汉的赏金改成打 3 个').said[0], '「莽汉的赏金」：1 → 3');
});

test('“营地加一个箱子，里面有 2 瓶回春药和 10 金”: the chest is in the camp and opens to them', () => {
  const r = keepAndUndo('营地加一个箱子，里面有 2 瓶回春药和 10 金');
  assert.deepEqual(r.said, ['营地加了一个箱子，里面有：2 个回春药、10 金']);
  const sc = camp(r.game);
  const chest = r.game.camp.pieces.find((p) => p.kind === 'chest');
  walk(sc, chest.at[0], chest.at[2] - 1.6);
  press(sc); run(sc, 0.4);
  assert.equal(sc.world.bag.count('potion'), 2);
  assert.equal(sc.world.state.wallet.gold, 10);
});

test('“墓室多一个射手”: the first dungeon, built again, has an archer in the crypt; still reaches its goal', () => {
  const r = keepAndUndo('墓室多一个射手');
  assert.deepEqual(r.said, ['第一座地牢的墓室：莽汉 → 莽汉、射手']);
  const { level } = buildDungeon(r.game.dungeons['dungeon-1']);
  assert.deepEqual(level.pieces.filter((p) => p.kind === 'foe' && p.room === 'crypt').map((p) => p.type), ['brute', 'archer']);
  const sc = makeScene(R, withGame(level, r.game.camp), { combat: true });
  assert.deepEqual(sc.cb.foes.filter((f) => f.room === 'crypt').map((f) => f.type), ['brute', 'archer'], 'met for real in the dungeon');
});

test('sentences that would make the game unfinishable are turned down, saying why; the game stays as it was', () => {
  const one = tryEdit(GAME, '去掉墓室的莽汉');
  assert.ok(one.game, 'one brute gone: the second dungeon still has one');
  const both = tryEdit(one.game, '去掉箭厅的莽汉');
  assert.equal(both.why, '没改：改了以后「莽汉的赏金」做不完：能去的地牢里没有莽汉');
  assert.match(tryEdit(GAME, '收狼皮改成收 999 块').why, /背包装不下 999 个狼皮/);
  assert.match(tryEdit(GAME, '货郎不卖锁子甲').why || '', /^$/, 'not selling the mail is fine: nothing needs it');
  const store = memory();
  assert.ok(editAndKeep(store, 'camp', GAME, [], '去掉墓室的莽汉').game);
  const e = readEdits(store, 'camp');
  assert.ok(editAndKeep(store, 'camp', e.game, e.history, '去掉箭厅的莽汉').why);
  assert.equal(readEdits(store, 'camp').history.length, 1, 'a sentence turned down is not kept');
});

test('sentences not understood, or about things the game does not have, say what can be said', () => {
  assert.match(read(GAME, '今天天气不错').why, /现在能改五种/);
  assert.match(read(GAME, '商人多卖一把刀').why, /“刀”这个游戏里还没有.*回春药、狼皮、铁刃、锁子甲/);
  assert.match(read(GAME, '悬赏改成打 5 个').why, /哪条悬赏？/);
  assert.match(tryEdit(GAME, '货郎多卖一把铁刃').said[0], /2 个/);
  assert.match(tryEdit(GAME, '回春药改成 8 块').why, /本来就值 8/);
});

test('two sentences, undone one at a time', () => {
  const store = memory();
  const a = editAndKeep(store, 'camp', GAME, [], '货郎多卖一把铁刃');
  const e = readEdits(store, 'camp');
  editAndKeep(store, 'camp', e.game, e.history, '回春药改成 5 块');
  assert.equal(readEdits(store, 'camp').game.camp.items.find((i) => i.id === 'potion').value, 5);
  assert.deepEqual(undoLast(store, 'camp').said, ['回春药的价格：8 → 5（卖给商人得一半）']);
  assert.deepEqual(readEdits(store, 'camp').game, a.game, 'back to after the first');
  undoLast(store, 'camp');
  assert.equal(readEdits(store, 'camp'), null);
  assert.match(undoLast(store, 'camp').why, /没有可以撤销的/);
});
