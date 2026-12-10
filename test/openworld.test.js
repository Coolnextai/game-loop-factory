// openworld family, offline: the example 燎原 passes the static checks and every gate,
// the checks name what an errand list or a small world lacks, repairs, the observe
// contract, and the staged job with a scripted provider.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import * as ow from '../src/families/openworld/index.js';
import { checkDesign, checkWorld, checkLogic } from '../src/families/openworld/checks.js';
import { normalizeDesign, normalizeWorld } from '../src/families/openworld/normalize.js';
import { observeProblems, play, heroProblems, walkLog } from '../src/families/openworld/worker.js';
import { LIMITS } from '../src/families/openworld/measure.js';
import { pickFamily, listFamilies } from '../src/families/index.js';
import { createMockProvider } from '../src/providers/mock.js';
import { tempDirSync } from './tmp.js';

const tmp = (p) => tempDirSync(`glf-ow-${p}-`);
const ex = await ow.exampleAnswer();

test('family: openworld is the default; a wish with no family goes to it', () => {
  assert.equal(pickFamily('一个会下雪的世界'), 'openworld');
  assert.equal(listFamilies()[0].id, 'openworld');
  assert.equal(pickFamily('x', 'adventure3d'), 'adventure3d');
});

test('example 燎原: design, blueprint and rules pass the static checks; the world is big, open and full', () => {
  assert.deepEqual(checkDesign(ex.design), []);
  assert.deepEqual(checkLogic(ex.logic_js), []);
  const w = checkWorld(ex.world, ex.design);
  assert.deepEqual(w.problems, []);
  const m = w.measure;
  assert.ok(m.size.sizeM[0] >= LIMITS.sideM && m.size.objects >= LIMITS.objects && m.size.places >= LIMITS.places);
  assert.ok(m.reach.landShare >= LIMITS.landShare);
  assert.ok(m.density.medianM <= LIMITS.placeMedianM && m.horizon.share >= LIMITS.horizonShare);
});

test('design checks: an errand list, a world with no life and a missing goal object are named', () => {
  const errands = { ...structuredClone(ex.design), objectives: [{ id: 'a', label: '点亮五座塔' }], ecology: [], events: [] };
  const p = checkDesign(errands).join('\n');
  assert.match(p, /no objective list/);
  assert.match(p, /ecology: list at least 3/);
  assert.match(p, /events: at least 2/);
  const tame = { ...structuredClone(ex.design), inhabitants: ex.design.inhabitants.map((a) => ({ ...a, hostile: false })) };
  assert.match(checkDesign(tame).join(), /at least one inhabitant is a danger/);
  const few = { ...structuredClone(ex.design), sites: ex.design.sites.map((s) => ({ ...s, count: 1 })) };
  assert.match(checkDesign(few).join(), /add up to less than/);
  // the goal names a world object the blueprint does not have
  const d = { ...structuredClone(ex.design), goal: { ...ex.design.goal, id: 'beacon' } };
  assert.match(checkWorld(ex.world, d).problems.join(), /needs a world object with id "beacon"/);
});

test('world checks: a small world and a site missing from the blueprint are named before any measuring', () => {
  const small = { ...structuredClone(ex.world), size: [120, 120], sites: ex.world.sites.filter((s) => s.id !== 'camp'), scatter: [], objects: [] };
  const design = { ...ex.design, goal: null, biomes: [...ex.design.biomes, { id: 'glacier', name: '冰川', feel: 'cold', offers: 'ice' }] };
  const p = checkWorld(small, design).problems.join('\n');
  assert.match(p, /240 m/);
  assert.match(p, /design site "camp" is missing/);
  assert.match(p, /design biome "glacier" is missing/);
});

test('normalize: objectives dropped, actors become inhabitants, ids slugged; kinds list becomes a map', () => {
  const raw = { ...structuredClone(ex.design), objectives: [{ id: 'x' }], actors: [{ id: 'Sand Worm', name: '沙虫', biomes: 'Dunes, rock', hostile: 'true' }], biomes: [{ id: 'Dunes', name: '沙丘' }, { id: 'Rock', name: '岩' }], goal: '点亮灯塔' };
  delete raw.inhabitants;
  const { value: d, fixes } = normalizeDesign(raw);
  assert.equal(d.objectives, undefined);
  assert.ok(fixes.some((f) => /dropped 1 objectives/.test(f)));
  assert.equal(d.inhabitants[0].id, 'sand-worm');
  assert.deepEqual(d.inhabitants[0].biomes, ['dunes', 'rock']);
  assert.equal(d.inhabitants[0].hostile, true);
  assert.deepEqual(d.goal, { id: 'goal', label: '点亮灯塔', where: '', approaches: [] });
  const w = normalizeWorld({ ...structuredClone(ex.world), kinds: [{ id: 'rock', shape: 'rock', color: '#777777' }], biomes: [{ id: 'a', at: [10, 20], height: '3' }] }).value;
  assert.deepEqual(w.kinds, { rock: { shape: 'rock', color: '#777777', name: undefined } });
  assert.deepEqual(w.biomes[0].at, [[10, 20]]);
  assert.equal(w.biomes[0].height, 3);
});

test('observe contract: an objective list, far entities and a malformed journal are refused', () => {
  const base = { tick: 0, tickRate: 30, status: 'running', events: [], messages: [], hud: [], player: { pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, radius: 0.4, height: 1.8, hp: 3, maxHp: 3, onGround: true, mode: 'walk' }, resources: [], abilities: [], entities: [], journal: [], goal: null };
  assert.deepEqual(observeProblems(base), []);
  assert.match(observeProblems({ ...base, objectives: [{ id: 'a' }] }).join(), /no objective list/);
  assert.match(observeProblems({ ...base, journal: [{ id: 'a', title: 'A', text: 'x' }, { id: 'stone-2', title: '刻石' }] }).join(), /journal\[1\] is \{"id":"stone-2","title":"刻石"\}: text is missing/);
  assert.match(observeProblems({ ...base, journal: null }).join(), /journal must be .*; it is null/);
  const far = Array.from({ length: 50 }, (_, i) => ({ id: `e${i}`, kind: 'x', pos: [900, 0, 0], size: [1, 1, 1], hostile: false, state: 'idle' }));
  assert.match(observeProblems({ ...base, entities: far }).join(), /more than 400 m/);
  assert.match(observeProblems({ ...base, journal: [{ id: 'a' }] }).join(), /journal must be/);
});

test('staged job: design and world problems go back to the model; the result passes every open-world gate', { timeout: 600000 }, async () => {
  const dir = tmp('job');
  await ow.initGameProject(dir, '测试');
  const calls = [];
  const badDesign = { ...structuredClone(ex.design), biomes: ex.design.biomes.slice(0, 2) };
  const smallWorld = { ...structuredClone(ex.world), size: [200, 200] };
  const provider = createMockProvider({
    script: (req) => {
      calls.push(req.label);
      const n = calls.filter((l) => l === req.label).length;
      if (req.label === 'design') return n === 1 ? badDesign : ex.design;
      if (req.label === 'world') return { world: n === 1 ? smallWorld : ex.world };
      return { logic_js: ex.logic_js, params: ex.params, params_schema: ex.params_schema };
    },
  });
  provider.answersWithExample = true;
  const events = [];
  const r = await ow.runJob({ provider, projectDir: dir, text: '测试', browser: false, emit: (e) => events.push(e) });
  assert.equal(r.ok, true, r.problems.join('\n'));
  assert.deepEqual(calls, ['design', 'design', 'world', 'world', 'code']);
  assert.ok(events.some((e) => e.type === 'problems' && e.stage === 'design' && /3 to 7 biomes/.test(e.problems.join())));
  assert.ok(events.some((e) => e.type === 'problems' && e.stage === 'world' && /at least 600 m/.test(e.problems.join())));
  assert.ok(r.check.wanderer.some((n) => n >= LIMITS.wandererPlaces), JSON.stringify(r.check.wanderer));
  assert.ok(r.check.alive.eventTypes >= 3);
  // the hero kit's fight: a plain fighter and a skilled one (parries, heavy blows); foes within reach
  assert.ok(r.check.fight?.skilled?.parries >= 1, JSON.stringify(r.check.fight));
  assert.equal(r.check.foeReach?.unreachable, 0, JSON.stringify(r.check.foeReach));
  // straight walks at the nearest landmarks and the far goal (measured, not a gate): the fire bowl
  // on the black mesa takes the heat lift, so walking straight at it does not get there
  assert.ok(r.check.straight?.tried >= 3 && r.check.straight.reached >= 3, JSON.stringify(r.check.straight));
  assert.equal(r.check.straight.goal?.reached, false);
  assert.equal(r.check.straight.goal?.doneS, null);
  assert.ok(existsSync(path.join(r.candidate.dir, 'index.html')));
  const game = JSON.parse(readFileSync(path.join(dir, 'game.json'), 'utf8'));
  assert.equal(game.family, 'openworld');
  assert.equal(game.title, '燎原');
  assert.match(readFileSync(path.join(dir, 'GAME.md'), 'utf8'), /## 这个世界/);
});

test('the death-loop measure: a slow drain is not a string of hurts, repeated bites are', () => {
  // a stand-in for a game's rules: the player stands still; hp falls by `size` every `every` ticks
  const rules = (size, every) => ({
    init: () => ({ tick: 0, hp: 100 }),
    step: (s) => { s.tick++; if (s.tick % every === 0) s.hp = Math.max(1, s.hp - size); return s; },
    observe: (s) => ({ tick: s.tick, events: [], player: { pos: [10, 0, 10], hp: s.hp, maxHp: 100 } }),
    status: () => 'running',
  });
  const still = () => ({ move: [0, 0] });
  const job = { params: {}, world: {} };
  // cold that takes 0.1 every 8 ticks, and a burn that takes 0.5 every tick: drains
  assert.equal(play(rules(0.1, 8), job, { places: [] }, 1, still, 300).loop.drops, 0);
  assert.ok(play(rules(0.5, 1), job, { places: [] }, 1, still, 300).loop.drops <= 1);
  // a bite of 10 every 5 ticks: a death loop
  assert.ok(play(rules(10, 5), job, { places: [] }, 1, still, 300).loop.drops >= 4);
});

test('staged job: with no usable model key the wish stops at the first call and says what to set', async () => {
  const dir = tmp('nokey');
  await ow.initGameProject(dir, '测试');
  let calls = 0;
  const provider = { currency: 'CNY', json: async () => { calls++; throw Object.assign(new Error('DeepSeek 401 authentication failed (check DEEPSEEK_API_KEY)'), { status: 401 }); } };
  const r = await ow.runJob({ provider, projectDir: dir, text: '冰原', browser: false });
  assert.equal(r.ok, false);
  assert.equal(calls, 1);
  assert.match(r.problems.join('\n'), /DEEPSEEK_API_KEY.*--fake/);
});

test('hero kit checks: a design with no gear, no fight and no start weapon is named; rules that write their own player are named', () => {
  const bare = structuredClone(ex.design);
  bare.gear = [{ id: 'stick', name: '棍', kind: 'weapon', type: 'blade', where: 'start' }];
  bare.start = ['stone'];
  bare.inhabitants = bare.inhabitants.map((a) => { const { fight, ...rest } = a; return rest; });
  const p = checkDesign(bare).join('\n');
  assert.match(p, /give it a fight/);
  assert.match(p, /at least 3 weapons of at least 2 types/);
  assert.match(p, /at least one armor/);
  assert.match(p, /start names unknown gear stone/);
  const n = normalizeDesign({ ...structuredClone(ex.design), gear: [{ id: 'Heat Pick', name: '热镐', kind: 'tool', type: 'axe', dmg: '3', where: 'start' }], start: ['Heat Pick'] }).value;
  assert.deepEqual([n.gear[0].id, n.gear[0].kind, n.gear[0].type, n.gear[0].dmg, n.start[0]], ['heat-pick', 'weapon', 'blade', 3, 'heat-pick']);
  const old = ex.logic_js.replace(/E\.stepHero/g, 'stepMine').replace("contract: 'openworld/2'", "contract: 'openworld/1'");
  assert.match(checkLogic(old).join(), /hero kit.*E\.stepHero/);
  assert.match(heroProblems({ player: { pos: [0, 0, 0] } }).join(), /E\.heroView/);
});

test('openworld design: verb inputs written as the keys a player presses map back to buttons', async () => {
  const d = structuredClone((await ow.exampleAnswer()).design);
  const [v0, v1, v2] = d.verbs;
  v0.input = 'L: press'; v1.input = '按住 U 开渠'; v2.input = 'E: press near a stone';
  const n = normalizeDesign(d).value;
  assert.deepEqual(n.verbs.slice(0, 3).map((v) => v.input), ['b: press', 'x: hold, 开渠', 'use: press near a stone']);
  assert.ok(!checkDesign(n).some((p) => /input must start/.test(p)));
  // a button name is left alone
  assert.equal(normalizeDesign(structuredClone((await ow.exampleAnswer()).design)).value.verbs[0].input, (await ow.exampleAnswer()).design.verbs[0].input);
});

test('openworld straight walks: a far goal done by walking up and pressing E is measured', async () => {
  const { straightWalks } = await import('../src/families/openworld/straight.js');
  const game = (useWorks) => ({
    init: () => ({ pos: [0, 0, 0], done: false }),
    observe: (s) => ({ player: { pos: s.pos, hp: 5 }, goal: { label: 'bell', pos: [60, 0, 0], done: s.done } }),
    step: (s, a) => {
      if (a.move) s.pos = [s.pos[0] + a.move[0] * 0.2, 0, s.pos[2] + a.move[1] * 0.2];
      if (useWorks && a.use && Math.hypot(s.pos[0] - 60, s.pos[2]) < 3) s.done = true;
    },
    status: () => 'running',
  });
  const easy = straightWalks(game(true), { params: {}, world: {} }, { landmarks: [] }, { speed: 6 });
  assert.equal(easy.goal.reached, true);
  assert.ok(easy.goal.doneS > 0 && easy.goal.doneS < 20, JSON.stringify(easy.goal));
  const hard = straightWalks(game(false), { params: {}, world: {} }, { landmarks: [] }, { speed: 6 });
  assert.equal(hard.goal.reached, true);
  assert.equal(hard.goal.doneS, null);
});

test('sites with no room as asked are placed with less spacing and relief, not sent back; a full site is placed as before', async () => {
  const { loadWorld } = await import('../src/families/adventure3d/engine/world.js');
  const base = loadWorld(ex.world);
  // four places a kilometre apart do not fit; the engine halves and quarters the spacing
  const far = structuredClone(ex.world);
  const s0 = far.sites[0];
  const wide = { ...structuredClone(s0), id: 'lookout', name: '望台', count: 4, spacing: 1200 };
  delete wide.at;
  far.sites.push(wide);
  const built = loadWorld(far);
  assert.equal(built.places.filter((p) => p.site === 'lookout').length, 4);
  assert.deepEqual(checkWorld(far, ex.design).problems.filter((p) => /lookout/.test(p)), []);
  // the sites placed in full on the first pass are where they were
  const where = (w, id) => w.places.filter((p) => p.site === id).map((p) => p.pos.map(Math.round).join(','));
  assert.deepEqual(where(built, s0.id), where(base, s0.id));
});

test('a foe drop that names nothing in the world is dropped by the repairs, not sent back', () => {
  const d = structuredClone(ex.design);
  const foe = d.inhabitants.find((a) => a.fight);
  foe.fight.drops = [...(foe.fight.drops || []), 'crabmeat'];
  const n = normalizeDesign(d);
  assert.ok(n.fixes.some((f) => /drop "crabmeat" is not gear, a resource or a find of this world: dropped/.test(f)), n.fixes.join('\n'));
  assert.ok(!n.value.inhabitants.find((a) => a.id === foe.id).fight.drops.includes('crabmeat'));
  assert.deepEqual(checkDesign(n.value).filter((p) => /drops name unknown gear/.test(p)), []);
});

test('the goal: a site that shares the goal object\'s id is that object; a goal reported away from its object is caught', async () => {
  // the site's first place is where the object stands, so either lookup finds the same place
  const twin = { ...structuredClone(ex.world), sites: [...ex.world.sites, { ...structuredClone(ex.world.sites[0]), id: 'brazier', name: '火盆', count: 2 }] };
  const chk = checkWorld(twin, ex.design);
  assert.deepEqual(chk.problems, []);
  const { loadWorld } = await import('../src/families/adventure3d/engine/world.js');
  const built = loadWorld(twin);
  const obj = built.objects.find((o) => o.id === 'brazier');
  const places = built.places.filter((p) => p.site === 'brazier');
  assert.equal(places.length, 2);
  assert.deepEqual([places[0].pos[0], places[0].pos[2]], [obj.pos[0], obj.pos[2]]);
  assert.deepEqual(places[0].parts, ['brazier']);
  assert.ok(Math.hypot(places[1].pos[0] - obj.pos[0], places[1].pos[2] - obj.pos[2]) > 20, 'the other places of the site are placed as usual');
  const { goalPlaceProblem } = await import('../src/families/openworld/worker.js');
  const E = { objectById: (w, id) => w.objects.find((o) => o.id === id) || null };
  const world = { spawn: [295, 10, 700], objects: [{ id: 'bellcape', pos: [690, 12, 280], size: [8, 8, 8] }], places: [{ site: 'bellcape', pos: [334, 11, 544] }] };
  const design = { goal: { id: 'bellcape', label: '敲响潮钟' } };
  const wrong = goalPlaceProblem(design, world, { goal: { label: 'x', pos: [334, 11, 544], done: false } }, E);
  assert.match(wrong, /161 m from the spawn.*577 m from the spawn.*E\.objectById\(world, 'bellcape'\)/);
  assert.equal(goalPlaceProblem(design, world, { goal: { label: 'x', pos: [692, 12, 283], done: false } }, E), '');
  assert.equal(goalPlaceProblem(design, world, { goal: { label: 'x', done: false } }, E), null);
  assert.equal(goalPlaceProblem({ goal: null }, world, { goal: null }, E), null);
});

test('failure: knocked down at the start, where the hero wakes is measured', async () => {
  const { wakeAfterFall } = await import('../src/families/openworld/worker.js');
  const E = await import('../src/families/adventure3d/engine/index.js');
  const game = (home) => ({
    init: () => ({ tick: 0, events: [], hero: E.makeHero({ pos: [100, 1, 100] }), downT: 0 }),
    step: (s) => {
      s.tick++; s.events = [];
      if (s.hero.down && ++s.downT > 45 && home) { s.downT = 0; E.reviveHero(s, home); }
    },
  });
  const near = wakeAfterFall(game([104, 1, 97]), E, { params: {}, world: {} });
  assert.deepEqual([near.revived, near.fromSpawnM], [true, 5]);
  assert.ok(near.afterS > 1 && near.afterS < 2);
  // rules that name a far, unvisited place: the kit wakes the hero at the nearest place they have been
  const far = wakeAfterFall(game([700, 1, 300]), E, { params: {}, world: {} });
  assert.deepEqual([far.revived, far.fromSpawnM], [true, 0]);
  const never = wakeAfterFall(game(null), E, { params: {}, world: {} });
  assert.deepEqual([never.revived, never.afterS], [false, 15]);
});

test('world: a site with several places can name each one', async () => {
  const E = await import('../src/families/adventure3d/engine/index.js');
  const spec = structuredClone(ex.world);
  const site = spec.sites.find((s) => (s.count || 1) >= 2) || Object.assign(spec.sites[0], { count: 2 });
  site.names = Array.from({ length: site.count }, (_, i) => `第${i + 1}处`);
  const world = E.loadWorld(spec);
  const names = world.places.filter((p) => p.site === site.id).map((p) => p.name);
  assert.ok(names.length >= 2);
  assert.deepEqual(names, site.names.slice(0, names.length));
});

test('a play check the world layout fails goes back to the world, not the rules', () => {
  const design = { movement: { climb: 1, gap: 2, swim: false } };
  const r = (names) => ({
    stage: 'play', failed: names.map((name) => ({ name, detail: 'x' })),
    play: { metrics: { movement: { climb: 1, gap: [2], swim: false } } },
  });
  assert.ok(ow.KIT.worldFault(r(['wanderer: places on the way']), design));
  assert.ok(ow.KIT.worldFault(r(['density: places are near', 'wanderer: places on the way']), design));
  assert.equal(ow.KIT.worldFault(r(['wanderer: places on the way', 'fight: brings foes down']), design), null);
});

test('repeating sites put a few places round the spawn; a site added after the others does not move theirs', async () => {
  const { loadWorld } = await import('../src/families/adventure3d/engine/world.js');
  const { NEAR_PLACES, NEAR_M } = await import('../src/families/adventure3d/engine/gen.js');
  const spec = structuredClone(ex.world);
  // a big map where uniform placement alone would leave the start empty
  spec.sites.push({ id: 'cairn', name: '石堆', count: 6, spacing: 60, parts: [{ kind: 'rock', at: [0, 0], size: [3, 3, 3] }] });
  const w = loadWorld(spec);
  const [sx, sz] = spec.spawn;
  const near = w.places.filter((p) => Math.hypot(p.pos[0] - sx, p.pos[2] - sz) <= NEAR_M);
  assert.ok(near.length >= Math.min(NEAR_PLACES, 2), near.map((p) => p.id).join(' '));
  const more = structuredClone(spec);
  more.sites.push({ id: 'post', name: '路标', count: 3, parts: [{ kind: 'post', at: [0, 0], size: [1, 3, 1] }] });
  const where = (x, id) => x.places.filter((p) => p.site === id).map((p) => p.pos.map(Math.round).join(','));
  assert.deepEqual(where(loadWorld(more), 'cairn'), where(w, 'cairn'));
});

test('the walk log says how far a walker got and what held it: a foe by name, else the world\'s event', () => {
  const world = { places: [{ id: 'well-1', pos: [40, 0, 0], radius: 4 }, { id: 'far-1', pos: [400, 0, 0], radius: 4 }] };
  const log = walkLog(world);
  const s = { hero: { lastHurtBy: null }, foes: [{ id: 'f1', name: '盐丁' }] };
  let hp = 10;
  for (let t = 0; t < 300; t++) {
    const x = Math.min(t * 0.2, 20);
    if (t === 50) { hp -= 2; s.hero.lastHurtBy = 'f1'; }
    if (t === 80) { hp -= 1; s.hero.lastHurtBy = null; }
    log.see({ player: { pos: [x, 0, 0], hp, mode: t > 200 ? 'climb' : 'walk' }, events: t === 80 ? ['hero:hit', 'fall-hole'] : [] }, t, s);
  }
  const w = log.sum();
  assert.equal(w.farthestM, 20);
  assert.equal(w.hpLost, 3);
  assert.deepEqual(w.hurtBy, [{ by: '盐丁', hp: 2 }, { by: "'fall-hole'", hp: 1 }]);
  assert.deepEqual(w.near, [{ id: 'well-1', fromSpawnM: 40, closestM: 16 }]);
  assert.ok(w.stillS >= 6);
});

test('a walker held at the start is the rules\' to fix, not the world\'s: its check is not a world check', async () => {
  const { classify } = await import('../src/bench/classify.js');
  assert.equal(classify('play', 'start: a newcomer walks out: a curious player found 0 place(s) and never got farther than 48 m'), 'behavior');
  const design = { movement: { climb: 1, gap: 2, swim: false } };
  const r = { stage: 'play', failed: [{ name: 'start: a newcomer walks out', detail: 'x' }], play: { metrics: { movement: { climb: 1, gap: [2], swim: false } } } };
  assert.equal(ow.KIT.worldFault(r, design), null);
});

test('a swimming walker makes for the nearest shore', async () => {
  const { shoreHeading } = await import('../src/families/openworld/worker.js');
  // a 200 m lake with dry land only to the east (+x)
  const W = 100; const cell = 2;
  const heights = new Float32Array(W * W).fill(-5);
  for (let cz = 0; cz < W; cz++) for (let cx = 70; cx < W; cx++) heights[cz * W + cx] = 2;
  const world = { W, D: W, cell, heights, waterLevel: 0 };
  const a = shoreHeading(world, [100, 0, 100]);
  assert.ok(Math.abs(Math.sin(a) - 1) < 0.05, `heading ${a}`);
  assert.equal(shoreHeading({ ...world, heights: new Float32Array(W * W).fill(-5) }, [100, 0, 100]), null);
});
