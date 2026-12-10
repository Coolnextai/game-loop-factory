// adventure3d family, offline: engine, example game, probe and reachability,
// static checks, build + sandboxed play checks, the staged job with a scripted
// provider, and a wish through the service.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as E from '../src/families/adventure3d/engine/index.js';
import { probeMovement, probeMoment } from '../src/families/adventure3d/probe.js';
import { reachability } from '../src/families/adventure3d/reach.js';
import { checkDesign, checkWorld, checkLogic } from '../src/families/adventure3d/checks.js';
import { normalizeDesign, normalizeWorld, normalizeCode } from '../src/families/adventure3d/normalize.js';
import { buildGame } from '../src/families/adventure3d/build.js';
import { runPlayChecks } from '../src/families/adventure3d/gates.js';
import { runAdventureJob } from '../src/families/adventure3d/job.js';
import * as adv from '../src/families/adventure3d/index.js';
import { createMockProvider } from '../src/providers/mock.js';
import { createWishService } from '../src/wish/index.js';

const tmp = (p) => mkdtempSync(path.join(os.tmpdir(), `glf-adv-${p}-`));
const ex = await adv.exampleAnswer();
const flat = (extra = {}) => ({ size: [16, 16], cell: 2, quantize: 0.5, base: { height: 1, material: 'g' }, materials: { g: { color: '#888888' } }, ops: [], objects: [], regions: [], spawn: [16, 16], ...extra });

// the example's rules, loaded the way a build loads them (logic.js next to engine/)
async function exampleLogic() {
  const b = await buildGame({ sources: { 'logic.js': ex.logic_js, 'world.json': JSON.stringify(ex.world), 'design.json': JSON.stringify(ex.design), 'params.json': JSON.stringify(ex.params) }, outRoot: path.join(tmp('lb'), 'builds') });
  return { logic: await import(path.join(b.dir, 'logic.js')), build: b };
}

test('engine: same spec, same world; bodies fall, land, stop at walls, step up', () => {
  const spec = flat({ ops: [{ op: 'rect', min: [20, 0], max: [32, 32], height: 4 }, { op: 'rect', min: [10, 0], max: [12, 32], height: 1.5 }] });
  const a = E.loadWorld(spec);
  assert.equal(E.loadWorld(JSON.parse(JSON.stringify(spec))), a, 'cached by content');
  assert.equal(E.columnHeight(a, 21, 5), 4);
  const b = E.makeBody({ pos: [5, 3, 5] });
  for (let i = 0; i < 30; i++) E.moveBody(a, b);
  assert.ok(b.onGround && b.pos[1] === 1, 'fell and landed on the ground');
  let top = 0;
  for (let i = 0; i < 120; i++) { b.vel[0] = 5; E.moveBody(a, b); top = Math.max(top, b.pos[1]); }
  assert.equal(top, 1.5, 'stepped up the 0.5 m ledge');
  assert.ok(b.pos[0] < 20 && b.hitWall, 'stopped at the 2.5 m wall');
  assert.equal(E.hashValue({ b: 1, a: [1, 2] }), E.hashValue({ a: [1, 2], b: 1 }), 'hash ignores key order');
});

test('example game: its self-tests pass and it is deterministic', async () => {
  const { logic } = await exampleLogic();
  const failed = logic.selfTests().filter((t) => !t.pass);
  assert.deepEqual(failed, []);
  const run = () => {
    const s = logic.init(ex.params, ex.world, 9);
    for (let i = 0; i < 300; i++) logic.step(s, { move: [Math.sin(i / 20), Math.cos(i / 30)], a: i % 40 < 3, b: i % 25 === 0 });
    return logic.hashState(s);
  };
  assert.equal(run(), run());
});

test('second example (冰原点火): the world physics is the game, and every gate passes', async () => {
  const ig = await adv.exampleAnswer('ignite');
  assert.deepEqual(checkDesign(ig.design), []);
  assert.deepEqual(checkWorld(ig.world, ig.design).problems, []);
  assert.deepEqual(checkLogic(ig.logic_js), []);
  const b = await buildGame({ sources: { 'logic.js': ig.logic_js, 'world.json': JSON.stringify(ig.world), 'design.json': JSON.stringify(ig.design), 'params.json': JSON.stringify(ig.params) }, outRoot: path.join(tmp('ig'), 'builds') });
  const r = await runPlayChecks({ buildDir: b.dir, design: ig.design, world: ig.world, params: ig.params });
  assert.deepEqual(r.checks.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`), []);
  const logic = await import(path.join(b.dir, 'logic.js'));
  // the sky reports Jupiter, and it grows with the pull
  const s = logic.init(ig.params, ig.world, 1);
  const size = () => logic.observe(s).sky.bodies.find((x) => x.id === 'jupiter').size;
  const before = size();
  s.pull = 1.5;
  assert.ok(size() > before + 10);
  // a removed world object stops holding bodies up: the bridge falls when the east furnace lights
  const world = E.loadWorld(ig.world);
  const body = E.makeBody({ pos: [90, 3, 72] });
  for (let i = 0; i < 30; i++) E.moveBody(world, body);
  assert.equal(body.pos[1], 2, 'stands on the bridge');
  for (let i = 0; i < 60; i++) E.moveBody(world, body, [], E.DT, ['bridge-e']);
  assert.ok(body.pos[1] < 0, 'falls once the bridge is gone');
  assert.equal(E.topAt(world, 90, 72, Infinity, ['bridge-e']), -6);
});

test('a world that changes how the player moves: a tide that comes back opens what it reaches; a wall the player clears is passable', async () => {
  const ig = await adv.exampleAnswer('ignite');
  // no bridge: the east furnace is across an 8 m crevasse, a jump only the tide's low gravity makes
  const world = structuredClone(ig.world);
  world.objects = world.objects.filter((o) => o.id !== 'bridge-e');
  const play = async (logicJs) => {
    const b = await buildGame({ sources: { 'logic.js': logicJs, 'world.json': JSON.stringify(world), 'design.json': JSON.stringify(ig.design), 'params.json': JSON.stringify(ig.params) }, outRoot: path.join(tmp('phase'), 'builds') });
    return runPlayChecks({ buildDir: b.dir, design: ig.design, world, params: ig.params });
  };
  const r = await play(ig.logic_js);
  const reach = r.checks.find((c) => c.name === 'objectives reachable');
  assert.ok(reach.pass, reach.detail);
  const tide = r.metrics.movement.phases.tide;
  assert.ok(tide.recurs && tide.start.gap[0] >= 8 && r.metrics.movement.start.gap[0] < 8, JSON.stringify(r.metrics.movement));
  assert.ok(r.metrics.movement.phases.late.start.climb < r.metrics.movement.start.climb, 'the late pull is measured, and only reported');
  // the same rules with the phases not exported: the probe cannot see the tide, and says so
  const hidden = await play(ig.logic_js.replace('export const phases', 'const phases').replace('export function setPhase', 'function setPhase'));
  const blocked = hidden.checks.find((c) => c.name === 'objectives reachable');
  assert.equal(blocked.pass, false);
  assert.match(blocked.detail, /东炉/);
  assert.match(blocked.detail, /the design names phase "tide" but the rules do not export it/);

  // an obstacle the player clears (props.clears) is passable for reachability
  const spec = (props) => flat({ objects: [{ id: 'icewall', kind: 'ice', pos: [16, 0, 16], size: [2, 6, 32], props }], spawn: [6, 16] });
  const walk = { climb: 0.55, gap: { 0: 0, 4: 0, 10: 0 }, swim: false };
  const goal = [{ id: 'far', label: 'far', pos: [26, 1, 16] }];
  assert.equal(reachability(E.loadWorld(spec({})), walk, goal).unreachable.length, 1);
  assert.deepEqual(reachability(E.loadWorld(spec({ clears: 'thaw' })), walk, goal).reachable, ['far']);

  // a wall the rules forbid climbing (the hero kit's noClimb) is passed only as high as a jump
  const mesa = E.loadWorld(flat({ ops: [{ op: 'rect', min: [20, 0], max: [32, 32], height: 7 }], spawn: [6, 16] }));
  const climber = { climb: 8, gap: { 0: 3, 4: 4, 10: 6 }, swim: false };
  const onTop = [{ id: 'top', label: 'on the mesa', pos: [26, 7, 16], rise: 2.2 }];
  assert.deepEqual(reachability(mesa, climber, onTop).reachable, ['top']);
  assert.equal(reachability(mesa, { ...climber, noClimb: (x) => x >= 19, step: 1.4 }, onTop).reachable.length, 0);
  assert.equal(reachability(mesa, { ...climber, noClimb: true, step: 1.4 }, onTop).reachable.length, 0);
  assert.deepEqual(reachability(mesa, { ...climber, noClimb: (x) => x < 0, step: 1.4 }, onTop).reachable, ['top']);
  // rise: a foe on the mesa is not "reached" from the ground below it
  assert.equal(reachability(mesa, { climb: 0.55, gap: { 0: 0, 4: 0, 10: 0 } }, onTop).reachable.length, 0);
});

test('skill moments: timing must decide the outcome, in a window a person can hit', async () => {
  // a bare scene: pressing a while the target is in [from, to] (ticks) hits it
  const logic = { step(s, a) { if (a.a && s.t >= s.from && s.t <= s.to) s.hit = true; s.t++; }, status: (s) => s.status };
  const moment = (from, to, extra = {}) => ({ id: 'm', core: 'c', ticks: 300, setup: () => ({ t: 0, from, to, hit: false, status: 'running' }), input: (t) => ({ a: t === Math.round((from + to) / 2) }), done: (s) => s.hit, ...extra });
  const ok = probeMoment(logic, {}, moment(50, 58));
  assert.ok(ok.ok, ok.why);
  assert.ok(ok.window >= 0.2 && ok.window <= 0.4, `window ${ok.window}`);
  assert.match(probeMoment(logic, {}, moment(50, 58, { done: () => true })).why, /pressing nothing succeeds too/);
  assert.match(probeMoment(logic, {}, moment(0, 400)).why, /does not depend on when the player acts/);
  assert.match(probeMoment(logic, {}, moment(54, 54)).why, /window is too tight/);
  assert.match(probeMoment(logic, {}, moment(50, 58, { input: () => ({}) })).why, /does not succeed/);
  // both examples carry real ones: the tide leap, the anchor, the crab counter
  for (const which of ['windchime', 'ignite']) {
    const a = await adv.exampleAnswer(which);
    const b = await buildGame({ sources: { 'logic.js': a.logic_js, 'world.json': JSON.stringify(a.world), 'design.json': JSON.stringify(a.design), 'params.json': JSON.stringify(a.params) }, outRoot: path.join(tmp('mom'), 'builds') });
    const L = await import(path.join(b.dir, 'logic.js'));
    for (const m of L.moments) { const r = probeMoment(L, a.params, m); assert.ok(r.ok, `${which} ${m.id}: ${r.why}`); }
  }
});

test('probe measures the example movement; reachability finds every objective', async () => {
  const { logic } = await exampleLogic();
  const env = probeMovement(logic, ex.params, { gravity: 24, budgetMs: 8000 });
  assert.ok(env.climb >= 1.5 && env.climb < 2, `climb ${env.climb}`);
  assert.ok(env.gap[0] >= 5 && env.gap[10] > env.gap[0] * 2, `gaps ${JSON.stringify(env.gap)}`);
  assert.equal(env.swim, false);
  const world = E.loadWorld(ex.world);
  const obs = logic.observe(logic.init(ex.params, ex.world, 1));
  const r = reachability(world, env, obs.objectives);
  assert.deepEqual(r.unreachable, []);
  // a world with the far objective behind a wide sea is caught
  const cut = reachability(world, { climb: 1.6, gap: { 0: 2, 4: 2, 10: 2 }, swim: false }, obs.objectives);
  assert.ok(cut.unreachable.some((u) => u.id === 'bell-high'));
  // a marker in the middle of a big hut is reached from beside the hut
  const hut = E.loadWorld({ size: [30, 30], cell: 2, ops: [], spawn: [10, 10], objects: [{ id: 'hut', kind: 'hut', pos: [40, 0, 40], size: [10, 4, 10] }] });
  const walk = { climb: 0.55, gap: { 0: 0, 4: 0, 10: 0 }, swim: false };
  const at = { id: 'hut', label: '砸开小屋', pos: hut.objects[0].pos };
  assert.equal(reachability(hut, walk, [at]).reachable.length, 0);
  assert.deepEqual(reachability(hut, walk, [{ ...at, size: [10, 4, 10] }]).reachable, ['hut']);
  // a slot 12 m up a tower is out of reach, unless the objective is done from afar (a thrown letter)
  const slot = { id: 'slot', label: '投信', pos: [20, 13, 20], size: [1, 1, 1] };
  assert.equal(reachability(hut, walk, [slot]).reachable.length, 0);
  assert.deepEqual(reachability(hut, walk, [{ ...slot, range: 14 }]).reachable, ['slot']);
});

test('design checks: the example passes; missing pieces and copies are named', () => {
  assert.deepEqual(checkDesign(ex.design), []);
  const bad = structuredClone(ex.design);
  bad.verbs = bad.verbs.slice(0, 2);
  bad.verbs[0].uses = bad.verbs[0].uses.slice(0, 1);
  bad.actors[0].telegraph = '';
  bad.principles = bad.principles.slice(0, 3);
  const p = checkDesign(bad).join('\n');
  assert.match(p, /3 to 6 verbs/);
  assert.match(p, /2 uses in 2 different contexts/);
  assert.match(p, /telegraph/);
  assert.match(p, /at least 5 principles/);
  assert.match(checkDesign(ex.design, { others: [{ title: '别的', verbs: ex.design.verbs }] }).join(), /too close/);
});

test('world checks: the example passes; unreachable objectives and missing markers are named', () => {
  assert.deepEqual(checkWorld(ex.world, ex.design).problems, []);
  const far = structuredClone(ex.world);
  far.ops = far.ops.filter((o) => !(o.op === 'plateau' && o.radius === 2.2)); // remove the stepping stones
  const p = checkWorld(far, ex.design).problems.join('\n');
  assert.match(p, /敲响高塔岛的风铃.*cannot be reached/);
  // a place an unlocked ability reaches is progression, not a broken world
  const gated = structuredClone(ex.design);
  gated.movement.unlocked = { swim: true };
  assert.deepEqual(normalizeDesign(gated).value.movement.unlocked, { climb: 1.5, gap: 6, glide: 5, swim: true });
  assert.doesNotMatch(checkWorld(far, normalizeDesign(gated).value).problems.join('\n'), /cannot be reached/);
  // but something must be reachable at the start
  const onlyFar = normalizeDesign(gated).value;
  for (const o of onlyFar.objectives) if (!['bell-high', 'bell-far'].includes(o.id)) o.optional = true;
  assert.match(checkWorld(far, onlyFar).problems.join('\n'), /no required objective can be reached with the movement at the start/);
  const noBell = structuredClone(ex.world);
  noBell.objects = noBell.objects.filter((o) => o.id !== 'bell-far' && o.kind !== 'crab');
  const q = checkWorld(noBell, ex.design).problems.join('\n');
  assert.match(q, /objective "bell-far" needs a world object/);
  assert.match(q, /kind "crab"/);
});

test('logic checks: only the engine may be imported; no clock, no Math.random', () => {
  assert.deepEqual(checkLogic(ex.logic_js), []);
  const p = checkLogic(`import fs from 'node:fs';\n${ex.logic_js.replace('E.rand(state)', 'Math.random()')}\nconst t = Date.now();`).join('\n');
  assert.match(p, /only from \.\/engine/);
  assert.match(p, /Math\.random/);
  assert.match(p, /wall-clock/);
  // a syntax error is found before a build, with its line; a module on one line still parses
  const lines = ex.logic_js.split('\n'); const at = lines.findIndex((l) => /^export function step/.test(l));
  lines.splice(at + 1, 0, '  const broken = [1,,;');
  assert.match(checkLogic(lines.join('\n')).join('\n'), new RegExp(`does not parse: .* at line ${at + 2}: "const broken`));
  const oneLine = ex.logic_js.replace(/\/\/[^\n]*/g, '').replace(/\n/g, ' ');
  assert.deepEqual(checkLogic(oneLine).filter((x) => /parse/.test(x)), []);
});

test('mechanics library: complete entries, named by what they do, cited ones reach the world and code stages', async () => {
  const { MECHANICS, mechanicsText, mechanicsIndexText } = await import('../src/families/adventure3d/mechanics.js');
  const prompts = await import('../src/families/adventure3d/prompts.js');
  assert.equal(new Set(MECHANICS.map((m) => m.id)).size, MECHANICS.length);
  for (const m of MECHANICS) {
    assert.ok(m.for && m.state && m.steps.length && m.tests.length, m.id);
    for (const p of m.params) assert.ok(p[1] <= p[2] && p[2] <= p[3], `${m.id}: ${p[0]} low <= start <= high`);
  }
  const all = JSON.stringify(MECHANICS);
  assert.doesNotMatch(all, /glider|grappl|\bwanted\b|zelda|elden|tsushima/i, 'entries describe kinds of mechanics, not features of existing games');
  for (const m of MECHANICS) assert.match(mechanicsIndexText(), new RegExp(`- ${m.id} `));

  // the design may cite; unknown ids are dropped; a bare id is accepted
  const d = normalizeDesign({ ...structuredClone(ex.design), mechanics: ['tether-and-swing', { id: 'jetpack', for: 'x' }, { id: 'tether-and-swing', for: 'dup' }] });
  assert.deepEqual(d.value.mechanics, [{ id: 'tether-and-swing', for: '' }]);
  assert.ok(d.fixes.some((f) => /jetpack/.test(f)));
  // a how-to id put among the principles moves to mechanics; a reach past the limit is the limit
  const m2 = normalizeDesign({ ...structuredClone(ex.design), mechanics: undefined, principles: [...ex.design.principles, { id: 'search-by-signs', how: 'tracks' }], objectives: [{ ...ex.design.objectives[0], range: 70 }] });
  assert.deepEqual(m2.value.mechanics, [{ id: 'search-by-signs', for: 'tracks' }]);
  assert.ok(!m2.value.principles.some((p) => p.id === 'search-by-signs'));
  assert.equal(m2.value.objectives[0].range, 30);

  // cited entries go to the world stage (what they need) and the code stage (in full)
  assert.match(prompts.worldPrompt({ wish: 'w', design: ex.design }), /slow-descent: Launch heights/);
  const code = prompts.codePrompt({ wish: 'w', design: ex.design, world: ex.world });
  assert.ok(code.includes(mechanicsText(['slow-descent'])));
  assert.ok(!code.includes('### tether-and-swing'));
  // off: no library in the design stage, no citation in the example
  assert.ok(!prompts.designSystem({ mechanics: false }).includes('How-to library'));
  assert.ok(prompts.designSystem().includes('How-to library'));
  assert.ok(!prompts.designPrompt({ wish: 'w', mechanics: false }).includes('"mechanics"'));
});

test('normalize: ids, sizes, spawn, fences and param ranges are repaired', () => {
  const d = normalizeDesign({ verbs: [{ id: 'Big Jump', name: '跳' }], combos: [{ verbs: ['Big Jump'] }], movement: { climb: '2', gap: 4, swim: 'false' } });
  assert.equal(d.value.verbs[0].id, 'big-jump');
  assert.deepEqual(d.value.combos[0].verbs, ['big-jump']);
  assert.equal(d.value.movement.climb, 2);
  assert.equal(d.value.movement.swim, false);
  const w = normalizeWorld({ size: [40.2, 40], spawn: [1, 2, 3], objects: [{ id: 'a', size: 2 }] });
  assert.deepEqual(w.value.size, [40, 40]);
  assert.deepEqual(w.value.spawn, [1, 3]);
  assert.deepEqual(w.value.objects[0].size, [2, 2, 2]);
  const c = normalizeCode({ logic_js: '```js\nexport const x = 1;\n```', params_schema: { speed: { min: 1, max: 5 } }, params: { speed: 9 } });
  assert.equal(c.value.logic_js, 'export const x = 1;');
  assert.equal(c.value.params.speed, 5);
});

test('build + sandboxed play checks: the example passes every gate', async () => {
  const b = await buildGame({ sources: { 'logic.js': ex.logic_js, 'world.json': JSON.stringify(ex.world), 'design.json': JSON.stringify(ex.design), 'params.json': JSON.stringify(ex.params) }, outRoot: path.join(tmp('b'), 'builds') });
  for (const f of ['index.html', 'main.js', 'view.js', 'hud.js', 'config.js', 'engine/index.js', 'vendor/three.module.js']) assert.ok(existsSync(path.join(b.dir, f)), f);
  const r = await runPlayChecks({ buildDir: b.dir, design: ex.design, world: ex.world, params: ex.params });
  assert.deepEqual(r.checks.filter((c) => !c.pass), []);
  assert.ok(r.metrics.parityHash);
  assert.deepEqual(r.metrics.reach.unreachable, []);
  // the world's link (rise on the vent, sail to the far reef) carries the player
  assert.deepEqual(r.metrics.links.map((l) => [l.id, l.ok]), [['updraft-far', true]]);
});

test('links: a route the rules make counts for reachability, once playing shows it works', async () => {
  // without the stepping stones the high island is out of reach; a link from home brings it back
  const far = structuredClone(ex.world);
  far.ops = far.ops.filter((o) => !(o.op === 'plateau' && o.radius === 2.2));
  assert.match(checkWorld(far, ex.design).problems.join('\n'), /敲响高塔岛的风铃.*cannot be reached/);
  far.objects.push({ id: 'ferry-post', kind: 'post', pos: [56, 100], size: [0.6, 2, 0.6] });
  far.links = [...far.links, { id: 'ferry', from: 'ferry-post', to: 'bell-high', verb: 'strike' }];
  assert.deepEqual(checkWorld(far, ex.design).problems, []);
  // a link must name a design verb and real ends
  const bad = structuredClone(far);
  bad.links.push({ id: 'x', from: 'nowhere', to: [9999, 1], verb: 'teleport' });
  const p = checkWorld(bad, ex.design).problems.join('\n');
  assert.match(p, /verb "teleport" is not one of the design's verbs/);
  assert.match(p, /"nowhere" is not an object id/);
  // the rules do not make a ferry: the sandbox says so and does not count it
  const b = await buildGame({ sources: { 'logic.js': ex.logic_js, 'world.json': JSON.stringify(far), 'design.json': JSON.stringify(ex.design), 'params.json': JSON.stringify(ex.params) }, outRoot: path.join(tmp('ln'), 'builds') });
  const r = await runPlayChecks({ buildDir: b.dir, design: ex.design, world: far, params: ex.params });
  const failed = r.checks.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`).join('\n');
  assert.match(failed, /links carry the player: link ferry \(strike\): from \[56, 100\] the player does not get to \[68, 32\]/);
  // and says what playing it did: how close it came, whether the verb fired
  assert.match(failed, /link ferry \(strike\): [^;]*\(closest: [\d.]+ m short of the end, at \[[-\d., ]+\] by "[^"]+"[^)]*\); verb:strike fired \d+ times/);
  assert.ok(r.metrics.links.find((l) => l.id === 'ferry').near.startsWith('closest: '));
  assert.match(failed, /objectives reachable: .*敲响高塔岛的风铃/);
});

test('play checks catch broken rules: a crash, a missing verb event, an idle win', async () => {
  const broken = ex.logic_js
    .replace("emit(state, 'verb:strike')", "emit(state, 'swing')")
    .replace('export function step(state, action) {', 'export function step(state, action) {\n  if (state.tick > 900) { state.status = \'won\'; }');
  assert.notEqual(broken, ex.logic_js);
  const b = await buildGame({ sources: { 'logic.js': broken, 'world.json': JSON.stringify(ex.world), 'design.json': JSON.stringify(ex.design), 'params.json': JSON.stringify(ex.params) }, outRoot: path.join(tmp('x'), 'builds') });
  const r = await runPlayChecks({ buildDir: b.dir, design: ex.design, world: ex.world, params: ex.params });
  const failed = r.checks.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`).join('\n');
  assert.match(failed, /idle does not win/);
  assert.match(failed, /verbs are used: .*strike/);
});

test('staged job: design, world and code problems go back to the model; the result is a playable build', async () => {
  const dir = tmp('job');
  await adv.initGameProject(dir, '测试');
  const calls = [];
  const badDesign = { ...structuredClone(ex.design), verbs: ex.design.verbs.slice(0, 2) };
  const provider = createMockProvider({
    script: (req) => {
      calls.push(req.label);
      const n = calls.filter((l) => l === req.label).length;
      if (req.label === 'design') return n === 1 ? badDesign : ex.design;
      if (req.label === 'world') return { world: ex.world };
      return n === 1 ? { logic_js: 'nope', params: {}, params_schema: {} } : { logic_js: ex.logic_js, params: ex.params, params_schema: ex.params_schema };
    },
  });
  provider.answersWithExample = true;
  const events = [];
  const r = await runAdventureJob({ provider, projectDir: dir, text: '测试', browser: false, emit: (e) => events.push(e) });
  assert.equal(r.ok, true, r.problems.join('\n'));
  assert.deepEqual(calls, ['design', 'design', 'world', 'code', 'code']);
  assert.ok(events.some((e) => e.type === 'problems' && e.stage === 'design' && /3 to 6 verbs/.test(e.problems.join())));
  assert.ok(events.some((e) => e.type === 'problems' && e.stage === 'code'));
  assert.ok(existsSync(path.join(r.candidate.dir, 'index.html')));
  assert.equal(JSON.parse(readFileSync(path.join(dir, 'game.json'), 'utf8')).title, '风铃群岛');
});

test('staged job: a link whose verb works on other links goes back to the world, not the code', async () => {
  const dir = tmp('job-link');
  await adv.initGameProject(dir, '测试');
  const calls = []; const worldPrompts = [];
  const farWorld = structuredClone(ex.world);
  farWorld.links.push({ id: 'updraft-reed', from: 'vent-high', to: 'conch', verb: 'sail', oneWay: true });
  const provider = createMockProvider({
    script: (req) => {
      calls.push(req.label);
      if (req.label === 'design') return ex.design;
      if (req.label === 'world') { worldPrompts.push(req.prompt); return { world: worldPrompts.length === 1 ? farWorld : ex.world }; }
      return { logic_js: ex.logic_js, params: ex.params, params_schema: ex.params_schema };
    },
  });
  provider.answersWithExample = true;
  const events = [];
  const r = await runAdventureJob({ provider, projectDir: dir, text: '测试', browser: false, emit: (e) => events.push(e) });
  assert.equal(r.ok, true, r.problems.join('\n'));
  assert.deepEqual(calls, ['design', 'world', 'code', 'world']);
  assert.match(worldPrompts[1], /link updraft-reed \(sail\): the rules carry the player on updraft-far \([\d.]+ m across/);
});

test('design: the world\'s own rule comes first; a premise with no system that changes movement or space is refused', () => {
  const d = structuredClone(ex.design);
  delete d.premise; delete d.core; delete d.reskin;
  const p = checkDesign(d);
  assert.ok(p.some((x) => /^premise:/.test(x)), p.join('\n'));
  assert.ok(p.some((x) => /^core: 1 to 3 systems/.test(x)));
  assert.ok(p.some((x) => /^reskin:/.test(x)));
  // a backdrop is not a system: it must change what the player can do or where they can go, over time
  const flat = structuredClone(ex.design);
  flat.core = [{ id: 'jupiter', name: '木星', rule: 'Jupiter hangs in the sky, very large and close', changes: 'none', changesWhat: ['sky'], decision: 'none at all, it is a view', skill: 'none' }];
  const q = checkDesign(flat);
  assert.ok(q.some((x) => /core jupiter: say what changes it/.test(x)), q.join('\n'));
  assert.ok(q.some((x) => /changesWhat: movement or space/.test(x)));
  assert.ok(q.some((x) => /skill moment/.test(x)));
  // the model's loose shapes are put right: one system as an object, changesWhat as a sentence
  const loose = structuredClone(ex.design);
  loose.core = { id: 'Wind Height', name: '风高', rule: loose.core[0].rule, changes: loose.core[0].changes, changesWhat: 'Movement, space', decision: loose.core[0].decision, skill: loose.core[0].skill };
  const n = normalizeDesign(loose);
  assert.equal(n.value.core.length, 1);
  assert.equal(n.value.core[0].id, 'wind-height');
  assert.deepEqual(n.value.core[0].changesWhat, ['movement', 'space']);
});

test('staged job: a review that finds a reskin sends the design back once, with what to change', async () => {
  const dir = tmp('job-review');
  await adv.initGameProject(dir, '测试');
  // the example under another name and other verb ids, so it is not "the same game" as the examples
  let s = JSON.stringify(ex.design);
  for (const [a, b] of [['sail', 'soar'], ['strike', 'smash'], ['gust', 'blow']]) s = s.split(`"${a}"`).join(`"${b}"`);
  const design = { ...JSON.parse(s), title: '别的岛' };
  const calls = []; const designPrompts = []; const reviewPrompts = [];
  const reskin = { verdict: 'reskin', generic: ['collect three things, return home'], missing: ['nothing about the wish changes how you move'], sameAs: '风铃群岛', action: 'none', adventure: 'go to the three marks', fix: 'make the cold close the routes as it spreads' };
  const own = { verdict: 'own', generic: [], missing: [], sameAs: '', action: 'time the crossing', adventure: 'choose which route to open', fix: '' };
  const provider = createMockProvider({
    script: (req) => {
      calls.push(req.label);
      if (req.label === 'design') { designPrompts.push(req.prompt); return design; }
      if (req.label === 'review') { reviewPrompts.push(req.prompt); return reviewPrompts.length === 1 ? reskin : own; }
      return null; // stop here: the world stage is not what this test is about
    },
  });
  const r = await runAdventureJob({ provider, projectDir: dir, text: '测试', browser: false, attempts: 1, review: true });
  assert.deepEqual(calls.slice(0, 4), ['design', 'review', 'design', 'review']);
  assert.match(designPrompts[1], /A review found this design is a skin on the usual skeleton/);
  assert.match(designPrompts[1], /make the cold close the routes as it spreads/);
  assert.match(reviewPrompts[0], /冰原点火/, 'the critic sees the games it must not be');
  assert.deepEqual(r.review.map((x) => x.verdict), ['reskin', 'own']);
  assert.equal(r.stages.design.review, 'own');
  // the offline provider answers with the example: nothing is reviewed
  const off = createMockProvider({ script: (req) => { calls.push(`off:${req.label}`); return null; } });
  off.answersWithExample = true;
  await runAdventureJob({ provider: off, projectDir: tmp('job-review-off'), text: '测试', browser: false, attempts: 1 });
  assert.ok(!calls.includes('off:review'));
});

test('wish service with the adventure3d family: create, then a change keeps the world', async () => {
  const home = tmp('svc');
  const calls = [];
  const parts = { design: await adv.fakeStageAnswer('design'), world: await adv.fakeStageAnswer('world'), code: await adv.fakeStageAnswer('code') };
  const provider = createMockProvider({ script: (req) => { calls.push(req.label); return req.label === 'design' && calls.length > 3 ? { ...parts.design, revise: { world: false } } : parts[req.label]; }, costPerCall: 0, currency: 'CNY' });
  provider.answersWithExample = true;
  const svc = createWishService({ home, provider, browser: false, family: 'adventure3d' });
  const w = await svc.create('海边的守铃人');
  const done = await svc.wait(w.id);
  assert.equal(done.status, 'ready', JSON.stringify(done.error));
  assert.equal(done.family, 'adventure3d');
  assert.ok(await svc.buildDir(w.id, 1));
  await svc.revise(w.id, '螃蟹再多一点');
  const v2 = await svc.wait(w.id);
  assert.equal(v2.current, 2, JSON.stringify(v2.error));
  assert.deepEqual(calls, ['design', 'world', 'code', 'design', 'code'], 'the change did not rebuild the world');
});
