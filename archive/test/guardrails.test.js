// Design guardrails (M1-2): experience metrics read from the observation
// contract, and guardrails that reject configs which meet the targets by
// breaking the intended experience (score gaming).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../src/generator/index.js';
import { evaluate, publicView } from '../src/evaluator/index.js';
import { judge } from '../src/evaluator/judge.js';
import { buildPrompt } from '../src/improver/llm.js';
import { makeProject } from './helpers.js';

const evalParams = async (project, overrides) => {
  const cand = await generate({ project, params: { ...project.params, ...overrides } });
  return evaluate({ candidate: cand, evalConfig: project.evalConfig, seedSet: 'dev', secret: project.secret });
};

test('experience metrics are shares in [0, 1] and follow the rules that drive them', async () => {
  const project = await makeProject();
  const base = await evalParams(project, {});
  for (const tier of ['idle', 'weak', 'reference']) {
    for (const k of ['pressureShare', 'enemyActiveShare', 'invulnShare']) {
      const v = base.metrics[tier][k];
      assert.ok(v >= 0 && v <= 1, `${tier}.${k}=${v}`);
    }
  }
  // longer invulnerability after a hit can only mean more invulnerable time
  const longInvuln = await evalParams(project, { invuln_ticks: 90 });
  assert.ok(longInvuln.metrics.weak.invulnShare > base.metrics.weak.invulnShare);
});

test('the template guardrails reject a config that meets targets by keeping the player invulnerable', async () => {
  const project = await makeProject();
  const rules = project.evalConfig.guardrails.map((g) => g.metric);
  assert.ok(rules.includes('weak.invulnShare') && rules.includes('weak.pressureShare'));

  const base = await evalParams(project, {});
  assert.equal(base.guardrailsOk, true, 'the starting config must be inside the guardrails');
  // calibrated on 48 seeds: meets every target with weak.invulnShare ≈ 0.5
  const gamed = await evalParams(project, { player_hp: 6, invuln_ticks: 90, drone_count: 3, drone_speed: 90, drone_stun_ticks: 120 });
  assert.ok(gamed.loss < base.loss);
  const decision = judge(base, gamed, project.evalConfig);
  assert.equal(decision.accept, false);
  assert.deepEqual(decision.guardrailFailures, ['weak.invulnShare']);
  assert.match(decision.reason, /^guardrail failed: weak\.invulnShare=/);

  // the improver sees each guardrail with its limit
  const view = publicView(gamed).guardrails.find((g) => g.metric === 'weak.invulnShare');
  assert.equal(view.ok, false);
  assert.equal(view.max, 0.35);
});

test('improver history marks the guardrails a proposal broke', () => {
  const schema = { params: { invuln_ticks: { min: 10, max: 90, step: 10, unit: 'ticks', module: 'player' } } };
  const prompt = buildPrompt({
    brief: 'b', gameMd: 'g', schema, locks: {}, params: { invuln_ticks: 20 }, publicReport: { loss: 1 },
    history: [{
      iteration: 1, changes: { invuln_ticks: 90 }, accepted: false, reason: 'guardrail failed: weak.invulnShare=0.5',
      outcome: { loss: 0, targets: [{ metric: 'weak.winRate', value: 0.54, met: true }], guardrailsBroken: [{ metric: 'weak.invulnShare', value: 0.5 }] },
    }],
  });
  assert.match(prompt, /weak\.winRate=0\.54; BROKE weak\.invulnShare=0\.5$/m);
});
