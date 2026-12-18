// Same ground and waves, first with the tower card alone and then with both cards.
// The opening is played through the normal interaction, not a prefilled roster.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { run } from '../src/act/sim.js';
import { proveNights } from '../src/act/hold.js';
import { withParts } from '../src/act/parts.js';

const load = (k) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${k}.json`, import.meta.url)));
export function compareNights(R, together, nights = 10) {
  const get = (id) => together ? load(id) : withParts(load(id), { pets: false });
  const spec = get('beacon'); const levels = { moonpass: get('moonpass') };
  const strategy = {
    tree: ['bolts', 'breath'],
    prepare({ sc, line, partners, night }) {
      if (!partners) return;
      run(sc, 0.4, (t) => ({ talk: t > 0.1 && t < 0.2 }));
      const roster = partners.readout().roster;
      assert.equal(roster.length, night > 3 ? 2 : 1, 'the captured individuals remain across maps');
      if (night === 1) assert.ok(partners.equip('bank', 'snow'));
      if (night === 4) assert.ok(partners.equip('crystal', 'bolt'));
      assert.ok(line.station('bank', 'east'));
      if (night > 3) assert.ok(line.station('crystal', 'west'));
      // A knocked-out partner vacates its post and returns to the player.
      // Check the deployment at the moment it is ordered.
      assert.deepEqual(partners.readout().roster.map((p) => p.post), night > 3 ? ['east', 'west'] : ['east']);
    },
    plan: () => [...(together ? [] : ['east']), 'home', 'cliff', 'hill', 'south', 'maple'].map((post) => ({ post, what: 'reed' })),
    spend({ line, grow, partners, gold, planned, t, night }) {
      if (!planned) return;
      const first = partners?.readout().roster[0];
      if (first && first.training < night && gold() >= 25) partners.train(first.id);
      for (const b of line.readout().put) if (b.lv < 2 && gold() >= (b.lv ? 30 : 20)) line.upgrade(b.id, b.lv ? 1 : 0);
      if (t >= 8 && gold() >= 25) grow.buy('blade');
    },
  };
  const rows = proveNights(R, spec, { levels, nights, strategy, secs: 150 });
  for (const r of rows) {
    assert.equal(r.gold.start + r.gold.in - r.gold.out, r.gold.left);
    assert.equal(Object.values(r.gold.spent).reduce((x, n) => x + n, 0), r.gold.out);
    if (r.pets) assert.equal(new Set(r.pets.roster.map((p) => p.id)).size, r.pets.roster.length);
  }
  return rows;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await R.init();
  for (const together of [false, true]) {
    for (const row of compareNights(R, together)) console.log(JSON.stringify({ together, ...row }));
  }
}
