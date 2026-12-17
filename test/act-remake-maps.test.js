// Editing a campaign must preserve actual routes, the other waves and the player's progress (SU.24).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { apply, check, describe, gameOf } from '../src/act/remake.js';
import { buildLevel } from '../src/act/level.js';
import { withGame } from '../src/act/trip.js';
import { proveHold } from '../src/act/hold.js';
import { checkGrowOf, PLAYS } from '../src/act/plays.js';
import { nextRun, startMeta } from '../src/act/world.js';
import { buyNode } from '../src/act/mods/grow.js';
import { readSave, writeSave } from '../src/act/save.js';
import { itemTable } from '../src/act/items.js';

await R.init();
const load = async (id) => JSON.parse(fs.readFileSync(new URL('../src/act/levels/' + id + '.json', import.meta.url)));
const game = await gameOf('oasis', load);
const waves = (id, g) => ({ op: 'waves', level: id, ...structuredClone(describe(id, g).levels[0].waves) });
const other = (s, cycle) => buildLevel(s, { meta: { stats: { cycle } } }).foes.filter((x) => x.wave > 1);

test('writing the wave summary back is lossless, including a night-only farm and a hand-placed wave of eight', async () => {
  for (const id of ['oasis', 'snowpost', 'ranch']) {
    const g = await gameOf(id, load);
    const a = apply(id, g, [waves(id, g)]);
    assert.ifError(a.why);
    assert.deepEqual(a.game, g, id);
  }
});

test('two passes over every wave and appending one preserve other enemies on every night', async () => {
  for (const root of ['oasis', 'ranch', 'snowpost']) {
    const original = await gameOf(root, load);
    for (const { id, waves: view } of describe(root, original).levels.filter((x) => x.waves)) {
      const spawn = (g, cycle) => {
        const map = root === id ? g.camp : withGame(g.dungeons[id], g.camp);
        return buildLevel(map, { phase: view.phase, meta: { stats: { cycle } } }).foes;
      };
      const count = view.waves.length;
      let last = original;
      const verify = (change, keep) => {
        const next = apply(root, last, [{ level: id, ...change }]);
        assert.ifError(next.why);
        for (let night = 0; night < 10; night++) {
          assert.deepEqual(spawn(next.game, night).filter(keep), spawn(last, night).filter(keep), id + ' cycle ' + night);
        }
        last = next.game;
      };
      for (let i = 0; i < count * 2; i++) {
        const n = count - i % count;
        const row = view.waves[n - 1];
        const fields = Array.isArray(row) ? { kinds: [...row, row[i < count ? 0 : row.length - 1]] } : { budget: row.budget + (i < count ? 1 : 3) };
        verify({ op: 'wave', n, ...fields }, (f) => f.wave !== n);
      }
      const back = apply(root, last, [{ op: 'waves', level: id, ...view }]);
      assert.ifError(back.why);
      assert.deepEqual(back.game, original);
      last = back.game;
      verify({ op: 'waves', ...view, waves: [...view.waves, view.waves[0]] }, (f) => !f.wave || f.wave <= count);
    }
  }
});

test('the first wave alone changes, still follows its lane and really breaks an undefended guard', () => {
  const c = waves('oasis', game);
  c.waves[0].budget++;
  const g = structuredClone(game);
  g.camp.pieces.push({ kind: 'spawner', id: 'elsewhere', at: [11, 0, 2] });
  const a = apply('oasis', g, [c]);
  assert.ifError(a.why);
  assert.deepEqual(a.game.camp.pieces, g.camp.pieces);
  assert.deepEqual(a.game.camp.waves.at, [0, -30]);
  assert.deepEqual(a.game.camp.waves.table.slice(1), g.camp.waves.table.slice(1));
  for (const cycle of [0, 1, 2]) assert.deepEqual(other(a.game.camp, cycle), other(g.camp, cycle));
  const first = buildLevel(a.game.camp).foes.filter((f) => f.wave === 1);
  assert.equal(first.length, 5);
  assert.ok(first.every((f) => f.lane === 'east'));
  assert.deepEqual(check(R, 'oasis', a.game, a.added), []);
  const r = proveHold(R, a.game.camp, { secs: 160 });
  assert.ok(r.lost && r.wave === 1 && r.guard <= 0);
  assert.equal(game.camp.waves.table[0].budget, 4);
});

test('one-row changes preserve an existing boss, routes and hand-placed metadata even when a wave is appended', async () => {
  const op = { op: 'wave', level: 'oasis', n: 4, budget: 10 };
  const a = apply('oasis', game, [op]);
  assert.ifError(a.why);
  assert.deepEqual(a.game.camp.waves.table.at(-1), { ...game.camp.waves.table.at(-1), budget: 10 });
  assert.match(apply('oasis', game, [{ ...op, n: 8 }]).why, /波/);
  const g = await gameOf('snowpost', load);
  const edits = waves('snowpost', g);
  edits.waves[0][0] = 'crab';
  edits.waves.push(['moth', 'crab']);
  const b = apply('snowpost', g, [edits]);
  assert.ifError(b.why);
  const original = g.camp.pieces.filter((x) => x.wave);
  for (const [i, x] of original.entries()) assert.deepEqual(b.game.camp.pieces.find((p) => p.id === x.id), i ? x : { ...x, type: 'crab' });
  const f = buildLevel(b.game.camp).foes.filter((x) => x.wave);
  assert.equal(f.length, original.length + 2);
  assert.ok(f.every((x) => x.lane));
});

test('a broken or ambiguous route cannot silently use a similarly named view, or pass the solver', async () => {
  const c = waves('oasis', game);
  c.waves[0].from = ['东沙沟'];
  assert.match(apply('oasis', game, [c]).why, /路线|刷怪点/);
  const g = structuredClone(game);
  const sp = g.camp.pieces.filter((p) => p.kind === 'spawner');
  sp[1].name = sp[0].name;
  c.waves[0].from = [sp[0].name];
  assert.match(apply('oasis', g, [c]).why, /同名|重名/);
  const exact = apply('oasis', g, [waves('oasis', g)]);
  assert.ifError(exact.why);
  assert.deepEqual(exact.game, g);
  delete sp[0].lane;
  assert.match(check(R, 'oasis', g).join(), /路线/);
  sp[0].lane = 'missing';
  assert.throws(() => buildLevel(g.camp), /路线/);
  const snow = await load('snowpost');
  delete snow.pieces.find((x) => x.wave).lane;
  assert.throws(() => buildLevel(snow), /路线/);
});

test('the following map belongs to the same editable game, is actually solved and must be reachable', async () => {
  assert.deepEqual(describe('oasis', game).levels.map((s) => s.id), ['oasis', 'oasis2']);
  const a = apply('oasis', game, [{ op: 'rename', level: 'oasis2', name: '星湖' }, { op: 'set', of: 'harder', id: 'oasis2', k: 'hp', v: 0.12 }]);
  assert.ifError(a.why);
  assert.deepEqual(a.game.camp, game.camp);
  assert.equal(a.game.dungeons.oasis2.title, '星湖');
  assert.equal(a.game.dungeons.oasis2.harder.hp, 0.12);
  const seen = {};
  assert.deepEqual(check(R, 'oasis', a.game, a.added, seen), []);
  assert.ok(seen.solved.steps.some((s) => s.includes('守住盐井')));
  a.game.dungeons.oasis2.waves.at = [3000, 3000];
  assert.match(check(R, 'oasis', a.game).join(), /星湖.*走不到/);
  const g = structuredClone(game);
  g.camp.grow.next.to = 'missing';
  assert.match(check(R, 'oasis', g).join(), /missing/);
  g.camp.grow.next.to = 'oasis';
  assert.match(check(R, 'oasis', g).join(), /循环/);
});

test('growth promises require distinct uses, real upgrades, valid targets and a reachable tree', () => {
  const p = { ...PLAYS.td, grow: structuredClone(PLAYS.td.grow) };
  p.grow.money.to = ['建塔', ' 建塔 '];
  assert.match(checkGrowOf(p).join(), /两个去处/);
  for (const breakIt of [
    (s) => { delete s.grow; }, (s) => { delete s.harder; }, (s) => { s.harder.carry = 4; },
    (s) => { s.grow.tree[0].need = s.grow.tree[0].id; }, (s) => { s.grow.next.at = 1.5; },
    (s) => { s.harder.swap[0].to = 'gone'; }, (s) => { s.grow.boons = []; },
    (s) => { for (const b of s.line.builds) delete b.upgrades; },
  ]) {
    const g = structuredClone(game);
    breakIt(g.camp);
    assert.ok(check(R, 'oasis', g).length, String(breakIt));
  }
});

test('buying a real upgrade survives saving, reloading and going on to the next map', async () => {
  const s = game.camp; const next = await load('oasis2');
  const m = startMeta(s);
  m.stats = { cycle: 2, points: 4 };
  assert.equal(buyNode(s.grow, m.stats, 'bolts'), null);
  const store = new Map(); store.getItem = store.get.bind(store); store.setItem = store.set.bind(store);
  const won = nextRun(m, s, { to: next }).meta;
  assert.ok(writeSave(store, 'oasis', won));
  const { meta } = readSave(store, 'oasis', { items: itemTable(next.items) });
  assert.deepEqual(meta.stats.tree, ['bolts']);
  const tower = (l) => l.line.builds.find((b) => b.id === 'tower').shoots.dmg;
  assert.equal(tower(buildLevel(next, { meta })), tower(next) + 0.5);
});

test('old partial saves load only missing destinations, gates can return, later maps can have a third map', async () => {
  const { runMap } = await import('../src/act/campaign.js');
  const base = { camp: { title: '旧作', pieces: [{ kind: 'gate', to: 'mine' }], grow: { next: { to: 'b', at: 3 } } }, dungeons: { mine: { pieces: [{ kind: 'gate', to: 'a' }] } } };
  const loaded = [];
  const levels = { a: base.camp, b: { grow: { next: { to: 'c', at: 6 } } }, c: { title: '终点' } };
  const g = await gameOf('a', async (k) => { loaded.push(k); return levels[k]; }, base);
  assert.deepEqual(loaded, ['b', 'c']);
  assert.equal(g.dungeons.c.title, '终点');
  assert.equal(g.camp.title, '旧作');
  assert.deepEqual(Object.keys(base.dungeons), ['mine']);
  for (const [n, id] of [[0, 'a'], [2, 'a'], [3, 'b'], [5, 'b'], [6, 'c'], [12, 'c']]) assert.equal(await runMap('a', n, (k) => levels[k]), id);
  await assert.rejects(gameOf('a', async () => null, base), /去不了 b/);
});

test('the later map’s own enemies can be edited without touching their namesakes on the first map', () => {
  const a = apply('oasis', game, [
    { op: 'set', of: 'foe', id: 'oasis2|raider', k: 'hp', v: 37 },
    { op: 'swap', level: 'oasis2', from: 'vulture', to: 'scorpion' },
    { op: 'kind', level: 'oasis2', id: 'vultureking', hp: 44 },
  ]);
  assert.ifError(a.why);
  assert.deepEqual(a.game.camp, game.camp);
  const after = a.game.dungeons.oasis2;
  assert.equal(after.foeKinds.raider.hp, 37);
  assert.equal(after.foeKinds.vultureking.hp, 44);
  assert.ok(!buildLevel(after).foes.some((f) => f.type === 'vulture'));
  assert.deepEqual(check(R, 'oasis', a.game, a.added), []);
  const old = structuredClone(game);
  delete old.camp.progression; delete old.camp.grow;
  assert.doesNotMatch(describe('oasis', old).levels[0].plays[0], /人物升级|局外强化树|换图/);
});
