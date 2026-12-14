// The test console (src/act/inspect.js and console.js, 12-14, the user: "给个命令台，各种状态都可以自定义"; "电脑手机
// 无论什么都是一致的"): any state is rows walked from the object itself, so a state added later shows with no new
// code; a value typed in goes back where it came from, as the kind that was there; what is worn goes on and off
// through the equip, so the fight follows; it is there in a test build or with ?console, not for players; and the
// one panel (the same on every screen) builds, shows, filters and takes a typed value.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { rows, setAt, addAt, parseAs } from '../src/act/inspect.js';
import { consoleOn, sourceRows, setIn, addIn, wearIn } from '../src/act/console.js';
import { makeScene } from '../src/act/sim.js';

await R.init();

test('rows: every value down the tree, a position as one row; functions, _keys, loops left out', () => {
  const o = { hp: 5, name: 'a', on: true, at: [1, 2, 3], bag: [{ item: 'x', n: 2 }], _secret: 1, fn() {}, deep: { a: { b: { c: 1 } } } };
  o.self = o;
  const rs = rows(o, 3); const at = (p) => rs.find((r) => r.path.join('.') === p);
  assert.equal(at('hp').kind, 'number'); assert.equal(at('on').kind, 'bool'); assert.equal(at('at').kind, 'vector');
  assert.equal(at('bag.0.n').value, 2);
  assert.ok(!at('_secret') && !at('fn') && !at('self'), 'hidden, a function, a loop');
  assert.equal(at('deep.a.b').kind, 'object'); assert.ok(!at('deep.a.b.c'), 'deeper than asked: one row to open');
  // a state added later shows up with nothing else changed
  o.wanted = 3; assert.equal(rows(o).find((r) => r.path[0] === 'wanted').value, 3);
});

test('a typed value goes back as the kind that was there; wrong ones say why; new keys and list entries', () => {
  const o = { hp: 5, on: false, at: [0, 0, 0], name: 'x', flags: {}, list: [] };
  const at = o.at;
  assert.equal(setAt(o, ['hp'], '12.5'), ''); assert.equal(o.hp, 12.5);
  assert.match(setAt(o, ['hp'], 'lots'), /一个数/); assert.equal(o.hp, 12.5);
  assert.equal(setAt(o, ['on'], 'true'), ''); assert.equal(o.on, true);
  assert.equal(setAt(o, ['at'], '1, 2 3'), ''); assert.deepEqual(o.at, [1, 2, 3]); assert.equal(o.at, at, 'the same array');
  assert.equal(setAt(o, ['name'], '老王'), ''); assert.equal(o.name, '老王');
  assert.match(setAt(o, ['flags'], '1'), /一组/);
  assert.equal(addAt(o, ['flags'], 'hook-pull', 'true'), ''); assert.equal(o.flags['hook-pull'], true);
  assert.equal(addAt(o, ['list'], '', '{"item":"potion","n":1}'), ''); assert.deepEqual(o.list, [{ item: 'potion', n: 1 }]);
  assert.equal(parseAs('null', 'hello'), 'hello');
});

test('there for testing, not for players: a dev build, debug, or ?console (kept until ?console=0)', () => {
  const kept = new Map(); const store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  const pub = { commit: 'abc' };
  assert.equal(consoleOn({ build: null }), true, 'no build.json: a test build');
  assert.equal(consoleOn({ build: pub, store }), false, 'the published game: off');
  assert.equal(consoleOn({ build: pub, debug: true, store }), true);
  assert.equal(consoleOn({ build: pub, search: '?level=harbor&console', store }), true);
  assert.equal(consoleOn({ build: pub, search: '?level=harbor', store }), true, 'remembered in this browser');
  assert.equal(consoleOn({ build: pub, search: '?console=0', store }), false);
  assert.equal(consoleOn({ build: pub, store }), false, 'forgotten');
  assert.equal(consoleOn({ build: pub, hash: '#level=camp&console', store }), true);
});

test('on the real game: the save, the hero and a foe are rows; what is worn goes on and off through the equip', () => {
  const ITEMS = [{ id: 'cutlass', name: '弯刀', kind: 'gear', slot: 'weapon', fight: { weapon: 'cutlass' } }, { id: 'potion', name: '药', kind: 'consumable', stack: 5, use: [{ heal: 5 }] }];
  const sc = makeScene(R, { name: 'c', spawn: [0, 0, 0], spawnYaw: 0, killY: -20, items: ITEMS, pieces: [{ kind: 'box', at: [0, -1, 5], size: [30, 1, 30] }, { kind: 'foe', type: 'brute', id: 'b1', at: [0, 0, 6] }] }, { combat: true });
  const { world, cb } = sc;
  const state = { id: 'state', get: () => world.state, depth: 4, set: (p, t) => (p[0] === 'equip' && p.length === 2 ? wearIn(world, p[1], t) : undefined) };
  const hero = { id: 'hero', get: () => ({ 战斗: cb.hero }), skip: ['ch'] };
  const foes = { id: 'foes', get: () => Object.fromEntries(cb.foes.map((f) => [f.id, f])), depth: 2, skip: ['ch'] };
  assert.ok(sourceRows(state).some((r) => r.path.join('.') === 'wallet.gold'));
  assert.ok(sourceRows(state, 'gold').every((r) => r.path.join('.').includes('gold')), 'the filter');
  assert.ok(sourceRows(foes).some((r) => r.path.join('.') === 'b1.hp'));
  // the hero's health typed in
  assert.equal(setIn(hero, ['战斗', 'hp'], '3'), ''); assert.equal(cb.hero.hp, 3);
  // a foe's
  assert.equal(setIn(foes, ['b1', 'hp'], '1'), ''); assert.equal(cb.foes[0].hp, 1);
  // a weapon typed into the save's equip: given, put on, in the hand; emptied: bare fists
  assert.equal(cb.weapon, 'fists');
  assert.equal(setIn(state, ['equip', 'weapon'], 'cutlass'), ''); assert.equal(cb.weapon, 'cutlass'); assert.equal(world.state.equip.weapon, 'cutlass');
  assert.equal(setIn(state, ['equip', 'weapon'], ''), ''); assert.equal(cb.weapon, 'fists'); assert.equal(world.bag.count('cutlass'), 1, 'back in the bag');
  assert.match(setIn(state, ['equip', 'weapon'], 'potion'), /没有叫 potion 的装备/);
  // a flag added, a read-only group refused
  assert.equal(addIn(state, ['flags'], 'boss-seen', 'true'), ''); assert.equal(world.state.flags['boss-seen'], true);
  assert.match(setIn({ get: () => ({ a: 1 }), readOnly: true }, ['a'], '2'), /只能看/);
});

// a fake page: enough of the DOM for the panel to build, draw its rows and take a typed value
function fakeDom() {
  const all = [];
  const make = (tag) => {
    const e = { tagName: tag.toUpperCase(), children: [], parent: null, dataset: {}, style: {}, hidden: false, textContent: '', value: '', type: 'text', className: '', on: {},
      classList: { set: new Set(), toggle(c, on) { if (on ?? !this.set.has(c)) this.set.add(c); else this.set.delete(c); } },
      appendChild(c) { c.parent = this; this.children.push(c); return c; },
      set innerHTML(_) { this.children = []; }, get innerHTML() { return ''; },
      addEventListener(t, fn) { this.on[t] = fn; },
      querySelector(sel) { const m = /data-p="(.*)"/.exec(sel); const walk = (n) => { for (const c of n.children) { if (c.dataset.p === m?.[1]) return c; const r = walk(c); if (r) return r; } return null; }; return walk(this); },
      blur() {}, focus() {},
    };
    all.push(e); return e;
  };
  return { all, document: { createElement: make, body: make('body'), activeElement: null } };
}

test('the panel: one button opens it; the groups as tabs; rows follow the game; a value typed in is set', () => {
  const { all, document } = fakeDom();
  globalThis.document = document; globalThis.CSS = { escape: (s) => s };
  return import('../src/act/console.js').then(({ createConsole }) => {
    const live = { hp: 10, flags: {} };
    let opened = 0;
    const con = createConsole({ sources: [{ id: 'a', name: '主角', get: () => live }], actions: [{ id: 'heal', name: '回满', run: () => { live.hp = 10; return '满了'; } }], onOpen: () => opened++ });
    const btn = all.find((e) => e.className === 'console-btn');
    assert.equal(btn.textContent, '台');
    btn.onclick({ stopPropagation() {} });
    assert.ok(con.open); assert.equal(opened, 1);
    const val = () => all.find((e) => e.dataset.p === 'hp' && e.tagName === 'INPUT' && e.parent);
    assert.equal(val().value, '10');
    live.hp = 4; con.frame(0.6);
    assert.equal(val().value, '4', 'the value follows the game');
    const i = val(); i.value = '7'; i.onchange();
    assert.equal(live.hp, 7, 'typed in: set');
    all.find((e) => e.tagName === 'BUTTON' && e.textContent === '回满').onclick({ stopPropagation() {} });
    assert.equal(live.hp, 10);
    // a new state shows with no new code
    live.wanted = 2; con.frame(0.6);
    assert.ok(all.some((e) => e.dataset.p === 'wanted' && e.parent), 'a new state got its row');
    con.toggle(false); assert.ok(!con.open);
    delete globalThis.document; delete globalThis.CSS;
  });
});
