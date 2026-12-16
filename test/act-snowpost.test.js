// 《雪夜驿站》 (plan SG.1): the game that had to make what the base did not have (user 12-16: "不是底座，要创造底座
// 没有的东西"). Its creatures are bodies it made of parts in its own data (a rolling ball of snow, a moth, a crab), its
// defenders are things it made of parts too, and what they do is the line's rules (mods/line.js) read off their
// properties. Held here: it builds, opens in the first person, uses the line and the waves and nothing of the samples',
// its bodies are its own and none is a man or a dog, the solver plays it through, its skeleton fits, and the night
// can be held for real by putting things down (and is lost when nothing is).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { proveHold } from '../src/act/hold.js';
import { buildLevel } from '../src/act/level.js';
import { MODS } from '../src/act/mods/index.js';
import { checkDesign, modsUsed } from '../src/act/design.js';
import { gameOf, check } from '../src/act/remake.js';
import { bodiesOf } from '../src/act/bodies.js';

await R.init();
const read = (p) => JSON.parse(fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const load = async (n) => read(`src/act/levels/${n}.json`);
const game = await gameOf('snowpost', load);
const spec = game.camp;

test('snowpost: builds, first person, the line and the waves on; its creatures are bodies it made itself', () => {
  const L = buildLevel(spec);
  assert.deepEqual(MODS.filter((m) => m.uses(L)).map((m) => m.id), ['people', 'things', 'waves', 'line']); // the sign, the pike
  assert.equal(spec.parts.view, 'first');
  const list = bodiesOf(spec.bodies);
  const kinds = Object.values(spec.foeKinds);
  for (const k of kinds) assert.equal(list[k.body].frame, 'made', `${k.name} is made of parts`);
  assert.deepEqual([...new Set(kinds.map((k) => list[k.body].move))].sort(), ['fly', 'roll', 'scuttle']);
  assert.ok(spec.line.builds.every((b) => b.parts?.length), 'its defenders are its own things too');
  assert.equal(L.foes.length, 28);
  assert.equal(L.spots.filter((s) => s.kind === 'post').length, 10);
});

test('snowpost: the solver plays it through, and its skeleton fits', () => {
  const seen = {};
  assert.deepEqual(check(R, 'snowpost', game, undefined, seen), []);
  assert.ok(seen.solved.done && !seen.solved.stuck.length);
  assert.ok(seen.solved.steps.some((s) => /守住驿站（5 波）/.test(s)), seen.solved.steps.join(' / '));
  const d = read('src/act/design/snowpost.json');
  const levels = d.acts.flatMap((a) => a.levels).map((id) => ({ id, spec: read(`src/act/levels/${id}.json`) }));
  const used = modsUsed(levels, MODS);
  const r = checkDesign(d, { mods: MODS, levels, used });
  assert.deepEqual(r.bad, []);
  assert.deepEqual(r.flows, []);
  assert.deepEqual(r.issues.map((i) => i.id), ['line'], 'only the new gameplay waits for the user');
});

test('snowpost: the night is held for real by a player who puts things down and fights (hold.js)', { timeout: 240000 }, () => {
  const plan = [[0, 'mid-gate', 'brazier'], [0.1, 'east-gate', 'brazier'], [0.2, 'west-gate', 'brazier'], [60, 'mid-side', 'crossbow'], [95, 'east-side', 'crossbow'],
    [130, 'west-side', 'crossbow'], [170, 'yard-ne', 'fence'], [175, 'yard-nw', 'fence'], [200, 'yard-e', 'crossbow'], [240, 'yard-w', 'crossbow']].map(([t, post, what]) => ({ t, post, what }));
  const r = proveHold(R, spec, { plan, fight: true, secs: 330 });
  assert.ok(r.held && !r.lost, `held: ${JSON.stringify(r)}`);
  assert.equal(r.of, 5);
});

test('snowpost: with nothing put down and nobody by the fire, the night is lost', { timeout: 240000 }, () => {
  const sc = makeScene(R, spec, { combat: true, at: [22, 0, -48] }); // near enough that the night starts, away from the fire
  const L = sc.mods.find((m) => m.id === 'line');
  let lost = false;
  run(sc, 300, () => { if (L.next()) lost = true; return {}; });
  assert.ok(lost, `lost (the fire at ${L.readout().guard.hp})`);
});
