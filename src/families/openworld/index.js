// openworld family: a big world, about a kilometre across, to live in rather than to
// finish. Each wish gets its own premise and the systems that carry it over the whole
// map (weather, creatures with routines, things that spread), biomes, places every
// hundred meters, landmarks that pull, finds that change what the player can do, and
// at most one far goal; never a list of tasks. The model writes a compact blueprint the
// engine expands; the rules run on the same engine and shell as adventure3d. The gates
// measure size, reach, density, horizon, a world that runs on its own, a curious
// walker's finds, death loops, skill moments and speed.
import { runStagedJob } from '../adventure3d/job.js';
import * as prompts from './prompts.js';
import { normalizeDesign, normalizeWorld, normalizeCode } from './normalize.js';
import { checkDesign, checkWorld, checkLogic } from './checks.js';
import { runPlayChecks, browserCheck } from './gates.js';
import { writeGameFiles, sourcesOf, controlsLine, gameMd, initGameProject, readCurrentAnswer } from './files.js';

export const id = 'openworld';
export const label = '开放世界';
export const description = '一公里见方的大世界：地形、生物、天气和这个愿望自己的规则一起运转，到处是可去的地方和远处看得见的地标；没有任务清单，玩法来自探索和世界本身。';
export const STAGES = ['design', 'review', 'world', 'code', 'build', 'play', 'browser'];
export const examples = [
  { label: '冰原', text: '地表冻成冰原，木星越来越近，要在暴风雪里把燃料送到熄火的行星发动机' },
  { label: '潮汐', text: '一颗被两个月亮拉扯的海洋星球，潮水一天涨落四次，陆地时有时无' },
  { label: '菌林', text: '巨型蘑菇森林，孢子随风飘，落到哪里就长出新的路' },
  { label: '沙海', text: '一片会移动的沙丘海，风暴把废墟埋了又挖出来' },
];

export { initGameProject, writeGameFiles, readCurrentAnswer, controlsLine, gameMd };

// the play checks report reach, density and horizon with the movement the rules deliver;
// when the rules deliver what the design promised and only those fail, the world is at fault
// play checks the world's layout fails (where the sites are, what lies between): the rules cannot fix them
const WORLD_CHECKS = ['reach: the land is open', 'density: places are near', 'horizon: a landmark is in sight', 'wanderer: places on the way'];
function worldFault(r, design) {
  if (r.stage !== 'play' || !r.failed?.length || !r.failed.every((c) => WORLD_CHECKS.includes(c.name))) return null;
  const got = r.play?.metrics?.movement; const want = design.movement || {};
  const delivers = got && got.climb >= (want.climb ?? 0) - 0.15 && (got.gap?.[0] ?? 0) >= (want.gap ?? 0) * 0.85 && (got.swim || !want.swim);
  if (!delivers) return null;
  return { measured: { start: got }, problems: r.failed.map((c) => `${c.name}: ${c.detail}`) };
}

export const KIT = {
  prompts,
  normalizeDesign, normalizeWorld, normalizeCode,
  checkDesign, checkWorld, checkLogic,
  runPlayChecks, browserCheck,
  writeGameFiles, sourcesOf, controlsLine,
  avoid: () => [prompts.example.design()],
  worldFault,
  designSummary: (d) => ({ verbs: d.verbs.map((v) => v.id), core: (d.core || []).map((c) => c.id), biomes: (d.biomes || []).map((b) => b.id), sites: (d.sites || []).reduce((n, s) => n + (Number(s.count) || 0), 0), goal: d.goal?.label || null }),
  reviewSummary: (r) => ({ verdict: r.verdict, generic: r.generic, missing: r.missing, errands: r.errands, action: r.action, adventure: r.adventure }),
  checkSummary: (m) => ({ world: m.world, movement: m.movement, reach: m.reach, density: m.density, horizon: m.horizon, alive: m.alive && { eventTypes: m.alive.eventTypes?.length, entitiesMoved: m.alive.entitiesMoved }, wanderer: m.wanderer?.placesFound, straight: m.straight && !m.straight.error ? { tried: m.straight.tried, reached: m.straight.reached, goal: m.straight.goal && { reached: m.straight.goal.reached, seconds: m.straight.goal.seconds, walkedM: m.straight.goal.walkedM, distM: m.straight.goal.distM, doneS: m.straight.goal.doneS } } : undefined, verbs: m.verbs?.seen, perf: m.perf?.msPerTickP95, foes: m.foes, fight: m.fight, foeReach: m.foeReach, gear: m.gear && { weapons: m.gear.weapons?.length, types: m.gear.types, loot: m.gear.loot }, wake: m.wake }),
};

/** One wish job: design, review, world, code, build, play, browser (see adventure3d/job.js). */
export function runJob(opts) {
  return runStagedJob(KIT, { ...opts, mechanics: false });
}

/** The hand-written example (燎原) as a full answer. */
export async function exampleAnswer() {
  const design = prompts.example.design();
  return {
    title: design.title,
    controls: controlsLine(design),
    design,
    world: prompts.example.world(),
    logic_js: prompts.example.logic(),
    params: prompts.example.params(),
    params_schema: prompts.example.paramsSchema(),
  };
}

/** What a stage's model call returns in offline mode: the example game's part. */
export async function fakeStageAnswer(stage) {
  const ex = await exampleAnswer();
  if (stage === 'design') return ex.design;
  if (stage === 'world') return { world: ex.world, notes: 'fake: the example world' };
  if (stage === 'code') return { logic_js: ex.logic_js, params: ex.params, params_schema: ex.params_schema, notes: 'fake: the example rules' };
  if (stage === 'review') return { verdict: 'own', generic: [], missing: [], errands: [], sameAs: '', action: 'fake: the example', adventure: 'fake: the example', fix: '' };
  return null;
}

