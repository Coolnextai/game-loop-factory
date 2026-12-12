// The way and the map (样板关 SP.13): on the real harbor, the "next thing" follows the story as it is
// played (whoever gives bounties → the boat at dusk → the ledger's chest at night → back to the keeper →
// the fortress gate once it opens), and the picture from above shows the island, the sea, the town's paving
// and the fortress where they are.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildLevel } from '../src/act/level.js';
import { createWorld } from '../src/act/world.js';
import { nextThing, mapPicture } from '../src/act/guide.js';

const HARBOR = JSON.parse(fs.readFileSync(new URL('../src/act/levels/harbor.json', import.meta.url)));
const at = (phase, meta) => {
  const level = buildLevel(HARBOR, { phase, meta });
  const world = createWorld({ meta, items: HARBOR.items, quests: HARBOR.quests, phase });
  return nextThing({ level, world, quests: HARBOR.quests });
};
const meta = (quests = {}, flags = {}) => ({ wallet: { gold: 20 }, bag: [], equip: { weapon: 'cutlass', body: null, charm: null }, flags, quests, stats: {}, world: {} });
const near = (a, b, d = 1.5) => a && Math.hypot(a[0] - b[0], a[2] - b[2]) < d;

test('guide: the next thing follows the first act as it is played', () => {
  const sp = (id) => HARBOR.pieces.find((p) => p.id === id);
  let n = at('day', meta());
  assert.equal(n.why, 'take'); assert.match(n.text, /找独眼老板娘接悬赏/); assert.ok(near(n.at, sp('keeper').at));
  n = at('day', meta({ 'q-ledger': { state: 'active' } }));
  assert.equal(n.why, 'boat'); assert.match(n.text, /偷出走私账本（要等天黑）：坐夜袭小船/); assert.ok(near(n.at, sp('boat-out').at));
  n = at('night', meta({ 'q-ledger': { state: 'active' } }));
  assert.equal(n.why, 'go'); assert.equal(n.text, '偷出走私账本'); assert.ok(near(n.at, sp('ledger-box').at));
  n = at('night', meta({ 'q-ledger': { state: 'ready' } }));
  assert.equal(n.why, 'turn-in'); assert.match(n.text, /办好了：回去交给独眼老板娘/);
  n = at('day', meta({ 'q-ledger': { state: 'ready' } }));
  assert.equal(n.why, 'turn-in'); assert.match(n.text, /回去交给独眼老板娘/);
  n = at('night', meta({ 'q-ledger': { state: 'done' }, 'q-foreman': { state: 'active' } }));
  assert.equal(n.text, '打倒码头监工'); assert.ok(near(n.at, sp('foreman').at));
  const all = { 'q-ledger': { state: 'done' }, 'q-foreman': { state: 'done' }, 'q-silver': { state: 'done' } };
  n = at('day', meta(all, { 'fort-open': true }));
  assert.equal(n.why, 'gate'); assert.equal(n.text, '去礁石要塞');
});

test('guide: the map from above shows the sea round the island, the paved square and the fortress on its rock', () => {
  const level = buildLevel(HARBOR, { phase: 'day' });
  const m = mapPicture(level, { size: 200 });
  const px = (x, z) => { const [a, b] = m.toPx(x, z).map(Math.floor); const i = (b * m.w + a) * 4; return [...m.data.slice(i, i + 3)]; };
  const blue = (c) => c[2] > c[0] + 25; const green = (c) => c[1] > c[0] + 15 && c[1] > c[2];
  assert.ok(blue(px(0, -125)), `sea south of the island ${px(0, -125)}`);
  assert.ok(blue(px(125, 0)), 'sea east of it');
  assert.ok(green(px(-40, 10)), `grass inland ${px(-40, 10)}`);
  const sq = px(-10, -60); assert.ok(!green(sq) && !blue(sq), `the square is paved ${sq}`);
  const keep = px(0, 86); assert.ok(!green(keep) && !blue(keep), `the fortress keep is stone from above ${keep}`);
  // north is up: the fortress is above the town in the picture
  assert.ok(m.toPx(0, 86)[1] < m.toPx(0, -44)[1]);
  // east on the right, as the people say it: the fisher's cove is under the east cliffs, the lighthouse on them
  const fisher = HARBOR.pieces.find((p) => p.id === 'fisher');
  assert.match(fisher.say[0], /东边悬崖/);
  assert.ok(m.toPx(-105, 27)[0] > m.w / 2 && m.toPx(-76, 4)[0] > m.w / 2, 'the cove and the lighthouse on the right (east) of the map');
});
