import test from 'node:test';
import assert from 'node:assert/strict';
import { createTally, createNumberLayer, sayNumber } from '../src/act/numbers.js';

const at = [0, 1, 0];
const one = (hp, more = {}) => [{ id: 'a', hp, hpMax: 20, at, side: 'foe', ...more }];

test('numbers: a blow is said at once, to a tenth when it is small', () => {
  const t = createTally();
  assert.deepEqual(t.look(one(20), .016), [], 'the first look says nothing');
  const [p] = t.look(one(17.6), .016);
  assert.equal(sayNumber(-p.n), '2.4');
  assert.equal(p.side, 'foe');
  assert.equal(sayNumber(12.4), '12');
  assert.deepEqual(t.look(one(17.6), .016), []);
  assert.equal(t.look(one(12.6), .016, new Set(['a']))[0].big, true, 'a hard blow is marked');
});

test('numbers: what trickles is gathered into whole points, healing and burning alike', () => {
  const t = createTally();
  t.look(one(10), .016);
  let healed = 0, times = 0;
  for (let i = 1; i <= 120; i++) for (const p of t.look(one(10 + i * .05), .016)) { healed += p.n; times++; }
  assert.ok(times >= 3 && times <= 7, times + ' numbers for six points of mending, not 120');
  assert.ok(Math.abs(healed - 6) < 1.7);
  for (const p of t.look(one(15.9), .016)) assert.ok(p.n < 0);
});

test('numbers: getting up again and changing armour are not wounds or cures', () => {
  const t = createTally();
  t.look(one(10), .016);
  assert.equal(t.look(one(0), .016)[0].n, -10);
  assert.deepEqual(t.look(one(20), .016), [], 'up again');
  assert.deepEqual(t.look(one(28, { hpMax: 28 }), .016), [], 'a coat put on');
  assert.equal(t.gone('a').n, -28, 'gone with its last blow');
  assert.equal(t.gone('a'), null);
});

test('numbers: one blow in several cuts says each beside the last, never over it', () => {
  const real = globalThis.document, made = [];
  globalThis.document = { createElement: () => { const el = { style: {}, setAttribute() {}, append() {}, appendChild(c) { made.push(c); return c; } }; return el; } };
  try {
    for (let first = 0; first < 5; first++) {
      made.length = 0;
      const layer = createNumberLayer({ project: () => [100, 100], host: { append() {} } });
      const pop = (id) => layer.pop({ id, n: -4, at, side: 'foe' });
      for (let i = 0; i < first; i++) pop('other' + i);
      for (let i = 0; i < 3; i++) { pop('a'); layer.step(.2); }
      const x = made.slice(first).map((el) => +el.style.transform.match(/translate\((-?[\d.]+)px/)[1]);
      for (let i = 0; i < 3; i++) for (let j = 0; j < i; j++) assert.ok(Math.abs(x[i] - x[j]) > 20, `${x.map(Math.round)}`);
    }
  } finally { globalThis.document = real; }
});
