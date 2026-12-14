import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../src/generator/index.js';
import { evaluate, evaluatorFingerprint, publicView, seedsFor } from '../src/evaluator/index.js';
import { judge } from '../src/evaluator/judge.js';
import { makeProject } from './helpers.js';

test('held-out seeds are disjoint from dev seeds and depend on the project secret', () => {
  const cfg = { seeds: { dev: 24, heldout: 24 } };
  const dev = new Set(seedsFor(cfg, 'dev', 1));
  const a = seedsFor(cfg, 'heldout', 12345);
  const b = seedsFor(cfg, 'heldout', 999);
  assert.ok(a.every((s) => !dev.has(s)));
  assert.notDeepEqual(a, b);
});

test('the public view hides seeds, per-run data and the fingerprint', async () => {
  const project = await makeProject();
  const cand = await generate({ project, params: project.params });
  const report = await evaluate({ candidate: cand, evalConfig: project.evalConfig, secret: project.secret });
  const view = publicView(report);
  const text = JSON.stringify(view);
  assert.ok(!('runs' in view));
  assert.ok(!text.includes('"seed"'));
  assert.ok(!text.includes(report.fingerprint));
});

test('a changed evaluator aborts the evaluation', async () => {
  const project = await makeProject();
  const cand = await generate({ project, params: project.params });
  const fp = await evaluatorFingerprint(project.evalConfig);
  await assert.rejects(
    evaluate({ candidate: cand, evalConfig: project.evalConfig, secret: project.secret, expectFingerprint: `${fp}x` }),
    (e) => e.code === 'EVALUATOR_CHANGED',
  );
  const changedConfig = { ...project.evalConfig, targets: project.evalConfig.targets.slice(1) };
  assert.notEqual(await evaluatorFingerprint(changedConfig), fp);
});

test('judge accepts a clear improvement and rejects an identical candidate', async () => {
  const project = await makeProject({ dev: 12 });
  const base = await generate({ project, params: project.params });
  const better = await generate({ project, params: { ...project.params, player_speed: 140 } });
  const r0 = await evaluate({ candidate: base, evalConfig: project.evalConfig, secret: project.secret });
  const r1 = await evaluate({ candidate: better, evalConfig: project.evalConfig, secret: project.secret });
  const yes = judge(r0, r1, project.evalConfig);
  assert.equal(yes.accept, true, yes.reason);
  const same = judge(r0, r0, project.evalConfig);
  assert.equal(same.accept, false);
});

test('judge rejects a candidate that breaks a guardrail even if its loss is lower', async () => {
  const project = await makeProject();
  const base = await generate({ project, params: project.params });
  const better = await generate({ project, params: { ...project.params, player_speed: 140 } });
  const r0 = await evaluate({ candidate: base, evalConfig: project.evalConfig, secret: project.secret });
  const r1 = await evaluate({ candidate: better, evalConfig: project.evalConfig, secret: project.secret });
  const broken = { ...r1, guardrails: r1.guardrails.map((g, i) => (i === 0 ? { ...g, ok: false } : g)) };
  const d = judge(r0, broken, project.evalConfig);
  assert.equal(d.accept, false);
  assert.match(d.reason, /guardrail/);
});
