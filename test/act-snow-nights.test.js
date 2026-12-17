// A gameplay check on the second tower game. No assertion that the two styles are equally strong.
import test from 'node:test';
import assert from 'node:assert/strict';
import { towerNights } from '../scripts/tower-nights.mjs';

test('two spending strategies really cross to the pass and keep growing on fixed posts', { timeout: 1200000 }, async () => {
  const { towers, hero } = await towerNights('snowpost');
  for (const rows of [towers, hero]) {
    const why = JSON.stringify(rows.at(-1));
    assert.equal(rows.length, 10, why);
    assert.ok(rows.every((r) => r.held), why);
    assert.deepEqual(rows.map((r) => r.map), [...Array(3).fill('snowpost'), ...Array(7).fill('snowpass')]);
    assert.ok(rows[9].enemy > rows[0].enemy && rows[9].ours > rows[0].ours, why);
    assert.ok(rows[9].hero.power > rows[0].hero.power && rows[0].hero.lv >= 3, why);
    assert.ok(rows[3].tree.length && rows[2].tree.every((id) => rows[3].tree.includes(id)));
    for (const [i, r] of rows.entries()) {
      const g = r.gold;
      assert.ok(g.out > 0 && g.early > 0 && r.put > 0, JSON.stringify(r));
      assert.equal(g.start + g.in - g.out, g.left, JSON.stringify(r));
      assert.equal(g.spent.build + g.spent.upgrade + g.spent.hero, g.out);
      assert.ok(g.spent.build > 0 && g.spent.upgrade > 0);
      assert.equal(g.spent.hero > 0, rows === hero);
      if (i) assert.equal(g.start, (i < 3 ? 80 : 100) + Math.floor(rows[i - 1].gold.left / 2));
    }
  }
  assert.ok(hero.some((r) => r.gold.combo && r.gold.streak), 'joint finishing blow and chain rewards');
  assert.ok(hero[9].hero.power > towers[9].hero.power);
  assert.ok(towers[9].ours > hero[9].ours);
  assert.notDeepEqual(towers[3].tree, hero[3].tree);
});
