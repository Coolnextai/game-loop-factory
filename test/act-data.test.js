// Changing a game's data by hand (plan SU.6): the studio's 改数据 page shows the game as tables, every number
// carries the change that changes it (remake.js, the same changes the model writes), and hand changes are
// applied, checked, played through by the solver and kept like a sentence — with the undo, the versions and
// the blind link that come with it; a change that breaks the game is not kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { gameOf, apply, keepChanges } from '../src/act/remake.js';
import { readEdits, undoLast } from '../src/act/edit.js';
import { dataTables, draftKey } from '../platform/src/tables.js';

const load = async (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));
const game = await gameOf('harbor', load);
await R.init();
const mem = () => ({ m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = v; }, removeItem(k) { delete this.m[k]; } });
const tables = dataTables('harbor', game);
const T = (id) => tables.find((t) => t.id === id);
const cell = (t, rowId, k) => T(t).rows.find((r) => r.id === rowId).cells[k];
const edits = (t) => T(t).rows.flatMap((r) => Object.values(r.cells).filter((c) => c && typeof c === 'object'));

test('the tables are the game as it is: foes, things, bounties, shelves, loot, foes by place', () => {
  assert.deepEqual(tables.map((t) => t.id), ['foes', 'items', 'quests', 'shop', 'loot', 'counts']);
  assert.equal(cell('foes', 'brute', 'hp').v, 14);
  assert.equal(cell('items', 'potion', 'value').v, game.camp.items.find((i) => i.id === 'potion').value);
  assert.equal(cell('quests', 'q-silver', 'n').v, 3);
  assert.equal(cell('quests', 'q-silver', 'gold').v, 90);
  assert.equal(typeof cell('quests', 'q-foreman', 'n'), 'string', 'a boss to fell has no count to change');
  assert.ok(T('shop').rows.length > 0 && T('shop').add[0].options.every((o) => !T('shop').rows.some((r) => r.id.endsWith(`:${o.id}`))));
  assert.ok(T('counts').rows.some((r) => r.cells.where === '外港岛' && r.cells.when === '夜里'));
  for (const t of tables) for (const r of t.rows) for (const c of Object.values(r.cells)) if (c && typeof c === 'object') assert.ok(c.min <= c.v && c.v <= c.max && c.step > 0, `${t.id}/${r.id}: in range`);
});

test('every number in every table changes by one step and the change applies', () => {
  for (const t of tables) {
    for (const c of edits(t.id).slice(0, 6)) {
      const v = +(c.v + c.step <= c.max ? c.v + c.step : c.v - c.step).toFixed(2);
      const a = apply('harbor', game, [{ ...c.ch, [c.f]: v }]);
      // one more of a foe that stands where there is no room (the dock foreman on his pier) says so
      if (a.why && t.id === 'counts' && /放不下/.test(a.why)) continue;
      assert.ok(!a.why, `${t.id} ${JSON.stringify(c.ch)} ${c.f}=${v}: ${a.why}`);
      assert.equal(a.said.length, 1);
      const again = dataTables('harbor', a.game);
      const now = again.find((x) => x.id === t.id).rows.flatMap((r) => Object.values(r.cells)).find((x) => x && typeof x === 'object' && draftKey(x.ch, x.f) === draftKey(c.ch, c.f));
      if (now) assert.equal(now.v, v, `${t.id} ${c.f}: the table shows the new value`);
    }
  }
  assert.ok(apply('harbor', game, [{ ...cell('foes', 'brute', 'hp').ch, hp: 999 }]).why, 'out of range is refused');
});

test('more foes are placed by their own kind, fewer take the last ones; shelves gain and lose things', () => {
  const c = T('counts').rows.find((r) => r.cells.where === '外港岛' && r.cells.when === '夜里').cells.n;
  const more = apply('harbor', game, [{ ...c.ch, n: c.v + 2 }]);
  assert.ok(!more.why, more.why);
  assert.equal(more.added.foes.length, 2, 'the new ones must be reached by the solver');
  const count = (g) => g.camp.pieces.filter((p) => p.kind === 'foe' && p.type === c.ch.type && (p.phase || null) === c.ch.phase && !p.wave && !p.catch).length;
  assert.equal(count(more.game), c.v + 2);
  assert.equal(count(apply('harbor', game, [{ ...c.ch, n: c.v - 1 }]).game), c.v - 1);
  const s = T('shop').rows[0].cells.n; const add = T('shop').add[0];
  const shop = apply('harbor', game, [{ ...s.ch, n: 0 }, { ...add.ch, [add.f]: add.options[0].id, ...add.extra }]);
  assert.ok(!shop.why, shop.why);
  const stock = shop.game.camp.pieces.find((p) => p.id === s.ch.person).shop.stock;
  assert.ok(!stock.some((x) => x.item === s.ch.item) && stock.some((x) => x.item === add.options[0].id));
  // a bounty that asks for more takes as many
  const q = apply('harbor', game, [{ op: 'quest', quest: 'q-silver', n: 5 }]).game.camp.quests.find((x) => x.id === 'q-silver');
  assert.equal(q.goal.n, 5); assert.equal(q.reward.find((r) => r.take).n, 5);
});

test('hand changes are kept like a sentence (undo, versions), and a change that breaks the game is not kept', () => {
  const store = mem();
  const ch = [{ ...cell('foes', 'brute', 'hp').ch, hp: 20 }, { ...cell('quests', 'q-silver', 'gold').ch, gold: 120 }];
  const k = keepChanges(R, store, 'harbor', game, [], ch, { text: '手改 2 处' });
  assert.ok(!k.why, k.why);
  assert.ok(k.solved.done, 'the solver played the changed game through');
  const e = readEdits(store, 'harbor');
  assert.equal(e.history.length, 1);
  assert.equal(e.history[0].text, '手改 2 处');
  assert.deepEqual(e.history[0].changes, ch, 'kept with its changes: the blind link can make it again');
  assert.equal(dataTables('harbor', e.game).find((t) => t.id === 'foes').rows.find((r) => r.id === 'brute').cells.hp.v, 20);
  const u = undoLast(store, 'harbor');
  assert.ok(!u.why);
  assert.equal(readEdits(store, 'harbor')?.history?.length || 0, 0);
  // the dock foreman taken away: a bounty asks him felled, so the game cannot be finished
  const fore = T('counts').rows.find((r) => r.id.endsWith('|foreman')).cells.n;
  const bad = keepChanges(R, mem(), 'harbor', game, [], [{ ...fore.ch, n: 0 }]);
  assert.match(bad.why, /通不了关/);
});
