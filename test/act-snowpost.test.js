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
import { proveHold } from '../src/act/hold.js';
import { buildLevel } from '../src/act/level.js';
import { MODS } from '../src/act/mods/index.js';
import { checkDesign, modsUsed } from '../src/act/design.js';
import { gameOf, check } from '../src/act/remake.js';
import { bodiesOf } from '../src/act/bodies.js';
import { makeScene, run } from '../src/act/sim.js';
import { startMeta, nextRun } from '../src/act/world.js';
import { createSaver, readSave, writeSave } from '../src/act/save.js';
import { buyNode } from '../src/act/mods/grow.js';

await R.init();
const read = (p) => JSON.parse(fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const load = async (n) => read(`src/act/levels/${n}.json`);
const game = await gameOf('snowpost', load);
const spec = game.camp;

test('snowpost: builds, first person, the line and the waves on; its creatures are bodies it made itself', () => {
  const L = buildLevel(spec);
  assert.deepEqual(MODS.filter((m) => m.uses(L)).map((m) => m.id), ['people', 'things', 'powers', 'waves', 'line', 'grow']);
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
  assert.deepEqual(r.issues.map((i) => i.id), ['line', 'grow', 'powers'], 'these interactions await a playtest');
  assert.ok(seen.solved.steps.some((s) => /守住烽火（5 波）/.test(s)));
  assert.equal(game.dungeons.snowpass.line.lanes.length, 2);
  assert.equal(buildLevel(game.dungeons.snowpass).foes.length, 32);
  for (const s of [spec, game.dungeons.snowpass]) {
    assert.ok(s.progression.includes('early'));
    assert.ok(s.grow.hero.learn.some((l) => s.items.find((x) => x.id === l.give)?.power === 'slow'));
  }
  const broken = structuredClone(game);
  broken.dungeons.snowpass.waves.early = 0;
  assert.match(check(R, 'snowpost', broken).join(), /提前叫波/);
});

test('snowpost: the night is held for real by a player who puts things down and fights (hold.js)', { timeout: 240000 }, () => {
  const plan = [[0, 'mid-gate', 'brazier'], [0.1, 'east-gate', 'brazier'], [0.2, 'west-gate', 'brazier'], [60, 'mid-side', 'crossbow'], [95, 'east-side', 'crossbow'],
    [130, 'west-side', 'crossbow'], [170, 'yard-ne', 'fence'], [175, 'yard-nw', 'fence'], [200, 'yard-e', 'crossbow'], [240, 'yard-w', 'crossbow']].map(([t, post, what]) => ({ t, post, what }));
  const r = proveHold(R, spec, { plan, fight: true, secs: 330 });
  assert.ok(r.held && !r.lost, `held: ${JSON.stringify(r)}`);
  assert.equal(r.of, 5);
});

test('snowpost: with nothing put down and nobody by the fire, the night is lost', { timeout: 240000 }, () => {
  // Stand away from the fire, on the snow. At y=0 the body was buried a metre in the terrain,
  // forcing the physics engine to resolve a penetration every frame, even after the loss.
  const at = [22, buildLevel(spec).groundAt(22, -48), -48];
  const r = proveHold(R, spec, { at, secs: 300 });
  assert.ok(r.lost && !r.held && r.guard <= 0 && r.wave > 0, JSON.stringify(r));
});

test('the hero earns the hourglass in a real wave, and its button actually slows the foes', () => {
  const sc = makeScene(R, spec, { combat: true });
  const grow = sc.mods.find((m) => m.id === 'grow');
  const powers = sc.mods.find((m) => m.id === 'powers');
  const gold = sc.world.state.wallet.gold;
  assert.ok(!powers.has('slow'));
  run(sc, 0.1);
  const c = grow.call();
  assert.ok(c && c.gold > 0);
  assert.equal(sc.world.state.wallet.gold, gold + c.gold);
  for (const p of sc.level.foes.filter((x) => x.wave === 1)) {
    const f = sc.cb.foes.find((x) => x.id === p.id);
    assert.equal(sc.cb.strike(f.id, { dmg: 100 }, f.ch.feet, 'hero'), 'down');
    run(sc, 0.1);
  }
  assert.equal(grow.readout().lv, 3);
  assert.ok(powers.has('slow'));
  powers.fill();
  const before = sc.cb.foeTime;
  run(sc, 0.1, () => ({ slow: true }));
  assert.ok(sc.cb.foeTime < before && powers.readout().slowLeft > 0);
  run(sc, 5.1);
  assert.equal(sc.cb.foeTime, before);
  assert.ok(!nextRun(sc.world.meta(), spec).meta.bag.some((x) => x.item === 'winter-glass'));
});

test('a permanent arrow bonus survives upgrading, both fork choices, switching maps and reloading', () => {
  const start = startMeta(spec);
  start.stats = { cycle: 2, points: 5 };
  assert.equal(buyNode(spec.grow, start.stats, 'barb'), null);
  assert.equal(buyNode(spec.grow, start.stats, 'winder'), null);
  const next = game.dungeons.snowpass;
  const meta = nextRun(start, spec, { to: next }).meta;
  const files = new Map();
  const store = { getItem: (k) => files.get(k), setItem: (k, s) => files.set(k, s) };
  writeSave(store, spec.name, meta);
  for (const way of [0, 1]) {
    const saved = readSave(store, spec.name).meta;
    const sc = makeScene(R, next, { combat: true, meta: saved });
    const line = sc.mods.find((m) => m.id === 'line');
    const grow = sc.mods.find((m) => m.id === 'grow');
    const saver = createSaver({ store, game: spec.name, world: sc.world, canSave: () => sc.plays.canSave });
    assert.equal(sc.level.cycle, 3);
    assert.equal(sc.world.state.wallet.gold, 140);
    assert.ok(line.build('east-side', 'crossbow'));
    const t = [...line.placer.things.values()][0];
    assert.equal(t.def.shoots.dmg, 1.6);
    assert.ok(line.upgrade(t.id));
    assert.equal(t.def.shoots.dmg, 2.4);
    assert.ok(line.upgrade(t.id, way));
    assert.equal(t.def.shoots.dmg, way ? 4.6 : 2.4);
    if (way) assert.ok(t.def.shoots.pierce);
    else assert.equal(t.def.shoots.every, 0.3);
    assert.ok(!line.upgrade(t.id, 1 - way));
    assert.ok(grow.buy('tip'));
    assert.equal(sc.world.state.wallet.gold, 44);
    assert.equal(saver.now(), false);
    assert.equal(readSave(store, spec.name).meta.wallet.gold, 140, 'a reload cannot take away gold and the towers it paid for');
    assert.equal(sc.plays.canSave, false);
  }
  const won = structuredClone(meta);
  won.flags[next.waves.flag] = true;
  const sc = makeScene(R, next, { combat: true, meta: won });
  const saver = createSaver({ store, game: spec.name, world: sc.world, canSave: () => sc.plays.canSave });
  run(sc, .1);
  assert.equal(sc.plays.canSave, true);
  sc.world.state.stats.points = 3;
  assert.equal(buyNode(next.grow, sc.world.state.stats, 'grip'), null);
  assert.ok(saver.now());
  assert.deepEqual(readSave(store, spec.name).meta.stats.tree, ['barb', 'winder', 'grip']);
});
