// What a game can be set to, from the components' own declarations (plan SU.12; the user, 12-15: "不要为这个游戏
// 专门做，而是我们的思路所衍生的这个组件的配置"). Every component says where it is written what of it can be set
// (config.js gathers them); the studio's 配置 page, the one 'set' change and its said line are made from that, so
// a new component is set once it declares itself and a game other than the pirate island shows its own. A
// module's numbers reach the running game (level.tune → mods/index.js); hand changes are kept like a sentence.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { COMPONENTS, configOf, contextOf, setValue } from '../src/act/config.js';
import { gameOf, apply, keepChanges } from '../src/act/remake.js';
import { readEdits, undoLast } from '../src/act/edit.js';
import { buildLevel } from '../src/act/level.js';
import { withGame } from '../src/act/trip.js';
import { makeScene } from '../src/act/sim.js';

const load = async (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));
const harbor = await gameOf('harbor', load);
await R.init();
const mem = () => ({ m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = v; }, removeItem(k) { delete this.m[k]; } });
const cfg = configOf('harbor', harbor);
const C = (id) => cfg.find((c) => c.id === id);
const E = (c, id) => C(c).entries.find((e) => e.id === id);
const TYPES = ['number', 'text', 'color', 'counts', 'choice', 'clip', 'boxes'];

test('every component declares itself well: a known store, typed fields with sane ranges, no two the same', () => {
  const ids = new Set();
  for (const c of COMPONENTS) {
    assert.ok(c.id && c.name && !ids.has(c.id), `${c.id}: an id of its own and a name`); ids.add(c.id);
    assert.ok(['kinds', 'list', 'levelList', 'pieces', 'levelKey', 'places', 'tune', 'entries'].includes(Object.keys(c.store)[0]), `${c.id}: a known store`);
    for (const f of c.fields) {
      assert.ok(TYPES.includes(f.type), `${c.id}.${f.k}: type ${f.type}`);
      if (f.type === 'number' || f.type === 'counts') assert.ok(f.min < f.max && (f.step ?? 1) > 0, `${c.id}.${f.k}: min < max, a step`);
      if (c.store.tune) assert.ok(f.k in c.defaults, `${c.id}.${f.k}: a module's field is one of its own numbers`);
    }
  }
  assert.ok(COMPONENTS.filter((c) => c.module).length >= 8, 'the gameplay modules say what of them can be set');
});

test('the pirate island as its components see it: the same numbers as the game, the base under them', () => {
  assert.deepEqual(cfg.filter((c) => !c.module).map((c) => c.id), ['foe', 'item', 'quest', 'loot', 'shop', 'place', 'body', 'look', 'harder']);
  assert.ok(cfg.some((c) => c.module && c.id === 'hook') && !cfg.some((c) => c.id === 'cards'), 'only the modules the game uses');
  assert.equal(E('foe', 'brute').values.hp, 14); assert.equal(E('foe', 'brute').defaults.hp, 14);
  assert.equal(E('item', 'potion').values.value, harbor.camp.items.find((i) => i.id === 'potion').value);
  assert.equal(E('quest', 'q-silver').values.n, 3); assert.equal(E('quest', 'q-silver').values.gold, 90);
  assert.ok(!E('quest', 'q-foreman').fields.includes('n'), 'a boss to fell has no count to change');
  const shop = C('shop').entries[0];
  assert.ok(Object.keys(shop.values.stock).length && shop.add.stock.every((o) => !(o.id in shop.values.stock)), 'what is sold, and what can be put up');
  assert.ok(C('place').entries.some((e) => e.name === '外港岛·夜里' && e.values.foes.foreman === 1));
  for (const c of cfg) for (const e of c.entries) for (const f of c.fields.filter((x) => x.type === 'number' && e.fields.includes(x.k))) assert.ok(e.values[f.k] >= f.min && e.values[f.k] <= f.max, `${c.id}/${e.id}.${f.k} = ${e.values[f.k]} in ${f.min}..${f.max}`);
});

test('every field of every component changes by one step through the one change, and reads back', () => {
  let n = 0;
  for (const c of cfg) {
    for (const e of c.entries.slice(0, 3)) {
      for (const f of c.fields.filter((x) => e.fields.includes(x.k))) {
        let ch;
        if (f.type === 'counts') { const key = Object.keys(e.values[f.k])[0]; if (!key) continue; const was = e.values[f.k][key]; ch = { key, v: was + 1 <= f.max ? was + 1 : was - 1 }; } else if (f.type === 'number') { const was = e.values[f.k]; const s = f.step || 1; ch = { v: +(was + s <= f.max ? was + s : was - s).toFixed(4) }; } else if (f.type === 'text') ch = { v: `${String(e.values[f.k]).slice(0, 3)}改` }; else if (f.type === 'clip') ch = { v: Object.keys(C(c.id).sources.clips).find((x) => x !== e.values[f.k]) }; else if (f.type === 'choice') ch = { v: f.options.find((o) => o.id !== e.values[f.k]).id }; else if (f.type === 'boxes') ch = { v: e.values[f.k].map((b, i) => (i ? b : { ...b, size: [b.size[0], +(b.size[1] * 1.2).toFixed(3), b.size[2]] })) }; else ch = { v: '#336699' };
        const a = apply('harbor', harbor, [{ op: 'set', of: c.id, id: e.id, k: f.k, ...ch }]);
        if (a.why && /放不下/.test(a.why)) continue; // one more foe where there is no room (the foreman on his pier) says so
        assert.ok(!a.why, `${c.id}/${e.id}.${f.k}: ${a.why}`);
        assert.equal(a.said.length, 1); assert.match(a.said[0], f.type === 'boxes' ? /改了 1 块/ : /→/);
        const back = configOf('harbor', a.game).find((x) => x.id === c.id).entries.find((x) => x.id === e.id).values[f.k];
        assert.deepEqual(f.type === 'counts' ? back[ch.key] : back, ch.v, `${c.id}/${e.id}.${f.k} reads back`);
        n++;
      }
    }
  }
  assert.ok(n > 40, `${n} values set`);
  const bad = (ch) => apply('harbor', harbor, [{ op: 'set', ...ch }]).why;
  assert.match(bad({ of: 'foe', id: 'brute', k: 'hp', v: 999 }), /1 到 400/);
  assert.match(bad({ of: 'foe', id: 'brute', k: 'wings', v: 1 }), /没有/);
  assert.match(bad({ of: 'foe', id: 'brute', k: 'hp', v: 20, scope: 'base' }), /SU\.9/);
  assert.match(bad({ of: 'shop', id: C('shop').entries[0].id, k: 'stock', key: 'ledger', v: 1 }), /不能有/, 'a quest item is not put up');
});

test('a component the studio has never seen is set once it declares itself: no page code, no special change', () => {
  const sign = { id: 'gatename', name: '门', about: '通往别处的门叫什么。', store: { list: 'gates' }, fields: [{ k: 'name', name: '名字', type: 'text', max: 10 }] };
  const game = structuredClone(harbor); game.camp.gates = [{ id: 'g1', name: '去要塞' }];
  const components = [...COMPONENTS, sign];
  const mine = configOf('harbor', game, { components }).find((c) => c.id === 'gatename');
  assert.deepEqual(mine.fields, [{ k: 'name', name: '名字', type: 'text', max: 10 }]);
  assert.equal(mine.entries[0].values.name, '去要塞');
  const ctx = contextOf('harbor', game, { components });
  assert.match(setValue(ctx, { op: 'set', of: 'gatename', id: 'g1', k: 'name', v: '去炮台' }).said, /去要塞 → 去炮台/);
  assert.equal(game.camp.gates[0].name, '去炮台');
});

test('another game than the pirate island shows its own components', async () => {
  const camp = await gameOf('camp', load);
  const c = configOf('camp', camp);
  assert.ok(c.find((x) => x.id === 'item').entries.length === camp.camp.items.length);
  assert.ok(c.find((x) => x.id === 'quest').entries.length === camp.camp.quests.length);
  assert.ok(!c.some((x) => x.entries.some((e) => /外港|码头/.test(e.name))), 'nothing of the pirate island');
  const a = apply('camp', camp, [{ op: 'set', of: 'item', id: camp.camp.items[0].id, k: 'name', v: '新名字' }]);
  assert.ok(!a.why, a.why);
});

test('a module\'s numbers set for a game reach the running game, in the camp and the levels behind it', () => {
  const a = apply('harbor', harbor, [{ op: 'set', of: 'life', id: 'life', k: 'birds', v: 6 }, { op: 'set', of: 'powers', id: 'powers', k: 'hit', v: 20 }]);
  assert.ok(!a.why, a.why);
  assert.deepEqual(a.game.camp.tune, { life: { birds: 6 }, powers: { hit: 20 } }, 'the game keeps only what it changed');
  assert.equal(buildLevel(a.game.camp).tune.life.birds, 6);
  const fort = Object.keys(a.game.dungeons)[0];
  assert.equal(buildLevel(withGame(a.game.dungeons[fort], a.game.camp)).tune.powers.hit, 20, 'carried to every level of the game');
  const gulls = (spec) => makeScene(R, spec, { phase: 'day' }).mods.find((m) => m.id === 'life').shapes().filter((s) => s.type === 'gull').length;
  const before = gulls(harbor.camp); const after = gulls(a.game.camp);
  assert.ok(before > 0 && after === (before / 3) * 6, `each flock has 6 birds now (${before} → ${after})`);
});

test('hand changes are kept like a sentence (undo, versions), and a change that breaks the game is not kept', () => {
  const store = mem();
  const ch = [{ op: 'set', of: 'foe', id: 'brute', k: 'hp', v: 20 }, { op: 'set', of: 'quest', id: 'q-silver', k: 'gold', v: 120 }];
  const k = keepChanges(R, store, 'harbor', harbor, [], ch, { text: '手改 2 处' });
  assert.ok(!k.why, k.why);
  assert.ok(k.solved.done, 'the solver played the changed game through');
  const e = readEdits(store, 'harbor');
  assert.equal(e.history[0].text, '手改 2 处');
  assert.deepEqual(e.history[0].changes, ch, 'kept with its changes: the blind link can make it again');
  assert.equal(configOf('harbor', e.game).find((c) => c.id === 'foe').entries.find((x) => x.id === 'brute').values.hp, 20);
  assert.ok(!undoLast(store, 'harbor').why);
  assert.equal(readEdits(store, 'harbor')?.history?.length || 0, 0);
  // the dock foreman taken away: a bounty asks him felled, so the game cannot be finished
  const night = C('place').entries.find((x) => x.values.foes.foreman);
  const bad = keepChanges(R, mem(), 'harbor', harbor, [], [{ op: 'set', of: 'place', id: night.id, k: 'foes', key: 'foreman', v: 0 }]);
  assert.match(bad.why, /通不了关/);
});
