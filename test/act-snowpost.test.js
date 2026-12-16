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

// a player that puts things down, stands by the fire and fights what comes close (the headless check of "can it be held")
function defender(sc, plan) {
  const L = sc.mods.find((m) => m.id === 'line');
  let i = 0;
  return (t) => {
    while (i < plan.length && plan[i][0] <= t) { if (!L.build(plan[i][1], plan[i][2])) break; i++; } // not enough gold yet: later
    const H = sc.ch.feet; const near = sc.cb.foes.filter((f) => !f.dormant && f.hp > 0).map((f) => [f, Math.hypot(f.ch.feet[0] - H[0], f.ch.feet[2] - H[2])]).sort((a, b) => a[1] - b[1])[0];
    if (near && near[1] < 9) {
      const f = near[0]; const d = [f.ch.feet[0] - H[0], f.ch.feet[2] - H[2]]; const l = Math.hypot(...d) || 1;
      return { move: near[1] > 1.8 ? [d[0] / l, d[1] / l] : [0, 0], attack: Math.floor(t * 4) % 2 === 0, camYaw: Math.atan2(d[0], d[1]) };
    }
    const home = [0 - H[0], -24 - H[2]]; const hl = Math.hypot(...home);
    return { move: hl > 1.5 ? [home[0] / hl, home[1] / hl] : [0, 0] };
  };
}

test('snowpost: the night is held for real by a player who puts things down and fights', { timeout: 240000 }, () => {
  const sc = makeScene(R, spec, { combat: true });
  const plan = [[0, 'mid-gate', 'brazier'], [0.1, 'east-gate', 'brazier'], [0.2, 'west-gate', 'brazier'], [60, 'mid-side', 'crossbow'], [95, 'east-side', 'crossbow'],
    [130, 'west-side', 'crossbow'], [170, 'yard-ne', 'fence'], [175, 'yard-nw', 'fence'], [200, 'yard-e', 'crossbow'], [240, 'yard-w', 'crossbow']];
  const L = sc.mods.find((m) => m.id === 'line');
  const tr = run(sc, 330, defender(sc, plan));
  const held = tr.some((x) => x.mods?.some((e) => e.type === 'held'));
  assert.ok(!L.next(), `not lost (the fire at ${L.readout().guard.hp})`);
  assert.ok(held, `held: ${sc.mods.find((m) => m.id === 'waves').text()}, fire ${L.readout().guard.hp}`);
});

test('snowpost: with nothing put down and nobody by the fire, the night is lost', { timeout: 240000 }, () => {
  const sc = makeScene(R, spec, { combat: true, at: [22, 0, -48] }); // near enough that the night starts, away from the fire
  const L = sc.mods.find((m) => m.id === 'line');
  let lost = false;
  run(sc, 300, () => { if (L.next()) lost = true; return {}; });
  assert.ok(lost, `lost (the fire at ${L.readout().guard.hp})`);
});
