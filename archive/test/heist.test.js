// Second template (M1-4): a stealth game on the same contracts. The same
// evaluator, scripted players, judge, guardrails and rating panel must work
// without template-specific code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../src/generator/index.js';
import { evaluate, publicView } from '../src/evaluator/index.js';
import { judge } from '../src/evaluator/judge.js';
import { probeStructure } from '../src/evaluator/structure.js';
import { runLoop } from '../src/producer/loop.js';
import { loadQuestionnaire, playDigests, buildRaterPrompt } from '../src/rating/index.js';
import { makeProject } from './helpers.js';

const FAIR = { guard_count: 3, vision_range: 5, vision_cone: 2, suspicion_ticks: 20, alert_ticks: 120, chase_speed: 110, player_hp: 3, time_limit_s: 60 };
// allowed by the parameter ranges, but the guards barely ever raise the alarm
const DEAF = { guard_count: 3, vision_range: 3, vision_cone: 0, suspicion_ticks: 30, alert_ticks: 30, player_hp: 3, time_limit_s: 60 };

const evalParams = async (project, overrides) => {
  const cand = await generate({ project, params: { ...project.params, ...overrides } });
  assert.ok(cand.ok, JSON.stringify(cand.selfCheck.checks.filter((c) => !c.pass)));
  return evaluate({ candidate: cand, evalConfig: project.evalConfig, seedSet: 'dev', secret: project.secret });
};

test('shadow-heist: builds, passes its self-check and the generic structure probe', async () => {
  const project = await makeProject({ template: 'shadow-heist' });
  const report = await evalParams(project, {});
  assert.equal(report.metrics.structure.allReachable, true);
  assert.equal(report.structure.required, project.params.loot_required);
  assert.equal(report.metrics.stability.crashes, 0);
  // the probe names this template's params through eval.config.json "structure"
  const bad = probeStructure({ grid: ['#####', '#S.E#', '#####'] }, { player_speed: 100, time_limit_s: 30 });
  assert.match(bad.problems.join(), /param cells_required missing/);
});

test('shadow-heist: the shared scripted players rank as intended; the start is off target', async () => {
  const project = await makeProject({ template: 'shadow-heist', dev: 16 });
  const start = await evalParams(project, {});
  assert.ok(start.loss > 1, `the template should start off target, loss ${start.loss}`);
  const fair = await evalParams(project, FAIR);
  const m = fair.metrics;
  assert.equal(m.idle.winRate, 0);
  assert.ok(m.reference.winRate > m.weak.winRate, `${m.reference.winRate} vs ${m.weak.winRate}`);
  assert.ok(fair.loss < start.loss);
  assert.equal(fair.guardrailsOk, true);
});

test('shadow-heist: deaf guards meet the targets but break the stealth guardrail', async () => {
  const project = await makeProject({ template: 'shadow-heist', dev: 16 });
  const start = await evalParams(project, {});
  const deaf = await evalParams(project, DEAF);
  assert.ok(deaf.loss < start.loss);
  const decision = judge(start, deaf, project.evalConfig);
  assert.equal(decision.accept, false);
  assert.deepEqual(decision.guardrailFailures, ['weak.chaseStartsMean']);
  const g = publicView(deaf).guardrails.find((x) => x.metric === 'weak.chaseStartsMean');
  assert.equal(g.min, 0.9);
});

test('shadow-heist: the loop and the rating panel run unchanged', async () => {
  const project = await makeProject({ template: 'shadow-heist' });
  const { summary } = await runLoop(project, { iterations: 4 });
  assert.ok(summary.final.dev.loss <= summary.initial.dev.loss);
  const q = await loadQuestionnaire(project);
  const cand = await generate({ project, params: project.params });
  const prompt = buildRaterPrompt({ questionnaire: q, digests: await playDigests({ candidate: cand, project, plays: q.plays }) });
  assert.match(prompt, /正在追玩家的守卫/);
  assert.match(prompt, /战利品/);
  for (const word of ['chaseStarts', 'winRate', 'vision_range', 'suspicion_ticks']) assert.ok(!prompt.includes(word), word);
});
