// Same entrances, enemy rosters and change of map. Player taste is not a pass condition.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { compareNights } from '../scripts/partner-nights.mjs';

await R.init();

test('a companion can serve for ten nights, on the same wave schedule and budget rules as a tower-only run', { timeout: 600000 }, () => {
  const towers = compareNights(R, false);
  const team = compareNights(R, true);
  for (const rows of [towers, team]) {
    for (const r of rows) {
      assert.ok(!r.timedOut, `${r.map} night ${r.night} stalled: ${JSON.stringify(r.remaining)}`);
      assert.equal(r.held, r.guard > 0);
      assert.equal(r.map, r.night <= 3 ? 'beacon' : 'moonpass');
    }
    const last = rows.at(-1);
    if (last.held) assert.equal(rows.length, 10);
    else {
      assert.equal(last.tries, 2);
      assert.ok(Object.keys(last.left).length > 0, 'record which foes broke through');
      assert.equal(last.gold.retry, last.gold.start);
    }
    for (const power of [(r) => r.enemy, (r) => r.ours, (r) => r.hero.power]) {
      assert.ok(rows.slice(3).some((r) => power(r) > power(rows[0])));
    }
  }
  assert.equal(team.length, 10, 'exercise all ten nights of progression with the partner card enabled');
  assert.deepEqual(team.slice(0, towers.length).map((r) => r.enemy), towers.map((r) => r.enemy));
  assert.ok(towers.every((r) => !r.pets && !r.gold.spent.pets));
  assert.ok(team.some(({ gold }) => gold.spent.pets > 0 && gold.spent.upgrade > 0));
  for (const r of team) {
    const [first, other] = r.pets.roster;
    assert.equal(first.id, 'bank'); assert.equal(first.skill, 'snow');
    if (r.night > 3) {
      assert.equal(other.id, 'crystal'); assert.equal(other.skill, 'bolt');
    } else assert.equal(other, undefined);
    if (r.night > 1) {
      const prior = team[r.night - 2].pets.roster[0];
      assert.ok(first.xp >= prior.xp && first.training >= prior.training);
    }
  }
  const [a, b] = team.at(-1).pets.roster;
  assert.ok(team[0].pets.roster[0].damage > 0 && a.lv > team[0].pets.roster[0].lv);
  assert.ok(b.xp > 0 && b.lv > team[3].pets.roster[1].lv);
  assert.ok(a.training > 0 && a.learned.includes('snow'));
});
