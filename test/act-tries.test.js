// The gameplays to try one at a time (src/act/tries.js, SC.9): every one opens with its gameplay right there.
// Its module is on in the level as it opens (at night for the night's), its place is one of the level's views,
// one a sentence adds (守城, 捉精灵) still leaves the game finishable with what was added reached (the same
// check the chat's changes get), and the home page has a way into every one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { TRIES, tryOf, tryMeta } from '../src/act/tries.js';
import { apply, check, gameOf } from '../src/act/remake.js';
import { resolveLevel } from '../src/act/dungeon.js';
import { buildLevel } from '../src/act/level.js';
import { startMeta } from '../src/act/world.js';
import { MODS } from '../src/act/mods/index.js';

await R.init();
const load = async (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));

test('tries: every one has its own id and name, a level, a module that exists, and says what you do', () => {
  assert.equal(new Set(TRIES.map((t) => t.id)).size, TRIES.length);
  assert.equal(new Set(TRIES.map((t) => t.name)).size, TRIES.length);
  for (const t of TRIES) {
    assert.ok(fs.existsSync(new URL(`../src/act/levels/${t.level}.json`, import.meta.url)), `${t.name}: no level ${t.level}`);
    assert.ok(MODS.some((m) => m.id === t.mod), `${t.name}: no module ${t.mod}`);
    assert.ok(t.text?.length > 10, `${t.name}: says nothing`);
    assert.ok(!t.id.includes('~'), 'a try id makes a game name <level>~<id>');
  }
  assert.equal(tryOf('waves').name, '守城'); assert.equal(tryOf('nope'), null);
});

for (const t of TRIES) {
  test(`tries: ${t.name} opens with its gameplay there${t.changes ? ', added by one sentence, still finishable' : ''}`, async () => {
    let raw = await load(t.level);
    if (t.changes) {
      const game = await gameOf(t.level, load);
      const a = apply(t.level, game, t.changes);
      assert.ok(!a.why, a.why);
      assert.deepEqual(check(R, t.level, a.game, a.added), []);
      raw = a.game.camp;
    }
    const spec = await resolveLevel(raw, load);
    const meta = tryMeta(t, startMeta(spec));
    const level = buildLevel(spec, { meta, phase: meta.stats.raid ? 'night' : null });
    assert.ok(MODS.find((m) => m.id === t.mod).uses(level), `${t.name}: ${t.mod} is not on in ${t.level}`);
    if (t.view) assert.ok(level.views[t.view], `${t.name}: no view ${t.view}`);
  });
}

test('tries: the studio has a way into every one, and the page opens ?try=', async () => {
  // the studio (platform/, SU.1) lists a project for every try, playing act/?level=<level>&try=<id>
  const { studioData } = await import('../scripts/studio-data.mjs');
  const d = await studioData({ solve: false });
  for (const t of TRIES) assert.equal(d.projects.find((p) => p.id === t.id)?.play, `act/?level=${t.level}&try=${t.id}`, t.name);
  const main = fs.readFileSync(new URL('../src/act/main.js', import.meta.url), 'utf8');
  assert.match(main, /params\.get\('try'\)/);
});
