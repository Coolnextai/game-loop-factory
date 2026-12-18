// 《沙泉守卫》 night after night (plan SB.5b, docs/29 §2.6): the growth the user picked (T1–T8) played for real,
// headless, ten nights, two ways of spending — many things put and little on the hero, or few things put and the
// hero bought up — each night written down: how strong the foes came, how strong our side stood, the gold in and out.
// Held here: both sides climb; the map changes after the third night and what was bought comes along; the two ways
// play out differently (the hero way's hero far stronger, its things put weaker). Test failure with an unattended lane.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { proveNights } from '../src/act/hold.js';
import { towerNights } from '../scripts/tower-nights.mjs';

const rows = await towerNights('oasis');
const say = (r) => r.map((x) => `${x.night}${x.map === 'oasis2' ? '盐' : '沙'}${x.held ? '' : '输'} 敌${x.enemy} 我${x.ours} 人${x.hero.power} 进${x.gold.in}`).join(' | ');

test('spending on placement, upgrading and the hero adds up and each night resolves', () => {
  for (const [style, nights] of Object.entries(rows)) for (const r of nights) {
    const g = r.gold;
    assert.ok(!r.timedOut && r.held === (r.guard > 0), JSON.stringify(r));
    assert.equal(g.spent.build + g.spent.upgrade + g.spent.hero, g.out);
    assert.ok(g.spent.build > 0);
    assert.equal(g.spent.hero > 0, style === 'hero');
    assert.equal(g.start + g.in - g.out, g.left, JSON.stringify(r));
    if (!r.held) assert.equal(g.retry, g.start);
  }
});

test('leaving one tower unattended loses the light and restores the opening purse on retry', () => {
  const spec = JSON.parse(fs.readFileSync(new URL('../src/act/levels/oasis.json', import.meta.url)));
  const [r] = proveNights(R, spec, { nights: 1, strategy: {
    fight: false, plan: () => [{ what: 'tower', at: [-8, 0, -10] }],
  } });
  assert.ok(!r.held && !r.timedOut && r.guard === 0 && r.tries === 2);
  assert.ok(Object.keys(r.left).length, 'what broke it is said');
  assert.ok(r.gold.spent.build > 0);
  assert.equal(r.gold.start + r.gold.in - r.gold.out, r.gold.left);
  assert.equal(r.gold.retry, r.gold.start);
});

test('ten nights, many things put: every night held; the foes, the things put, the hero and the gold all climb; the map changes after the third', { timeout: 600000 }, () => {
  const r = rows.towers; const why = say(r);
  assert.equal(r.length, 10, why); assert.ok(r.every((x) => x.held), why);
  assert.deepEqual(r.map((x) => x.map), [...Array(3).fill('oasis'), ...Array(7).fill('oasis2')], 'T1: the salt lake from the fourth night');
  for (let i = 1; i < 10; i++) assert.ok(r[i].enemy > r[i - 1].enemy * 0.85, `the foes never fall back much (night ${i + 1}): ${why}`);
  assert.ok(r[9].enemy > r[0].enemy * 5, why);
  assert.ok(r[9].ours > r[0].ours * 2.5, `the things put: ${why}`);
  assert.ok(r[9].hero.power > r[0].hero.power * 1.5, `the hero: ${why}`);
  assert.ok(r[9].gold.in > r[0].gold.in * 2, `the gold: ${why}`);
  assert.ok(r[9].tree.length > r[3].tree.length && r[3].tree.length > 0, 'the tree grows, and crosses to the salt lake (T4, T1)');
});

test('buying hero upgrades produces a stronger hero and weaker structures on the same route', { timeout: 600000 }, () => {
  const a = rows.towers; const b = rows.hero; const why = `${say(a)}\n${say(b)}`;
  const both = b.filter((x) => x.held).length;
  assert.ok(both >= 5, `the hero way holds the first nights: ${why}`);
  for (let i = 0; i < both; i++) {
    assert.ok(b[i].hero.power > a[i].hero.power * 1.5, `night ${i + 1}: the hero bought up (T3, T5) ${why}`);
    assert.ok(b[i].ours < a[i].ours, `night ${i + 1}: fewer things put ${why}`);
  }
  assert.deepEqual(b.map((r) => r.map), a.slice(0, b.length).map((r) => r.map));
  assert.ok(b.length === 10 || !b.at(-1).held, why);
  if (!b.at(-1).held) assert.ok(Object.keys(b.at(-1).left).length, 'what broke it is said');
});
