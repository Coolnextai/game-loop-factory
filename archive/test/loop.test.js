import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { runLoop } from '../src/producer/loop.js';
import { createMockProvider } from '../src/providers/mock.js';
import { readJsonl } from '../src/core/util.js';
import * as git from '../src/core/git.js';
import { makeProject } from './helpers.js';

test('rule loop improves the game, commits each accepted version, and writes a summary', async () => {
  const project = await makeProject();
  const { summary, runDir } = await runLoop(project, { iterations: 6, minutes: 5 });
  assert.ok(summary.accepted >= 1, 'expected at least one accepted candidate');
  assert.ok(summary.final.dev.loss < summary.initial.dev.loss);
  assert.ok(existsSync(path.join(runDir, 'iterations.jsonl')));
  const tags = git.listTags(project.root);
  assert.ok(tags.includes('glf/v1'));
  const committed = JSON.parse(readFileSync(path.join(project.root, 'params.json'), 'utf8'));
  assert.deepEqual(committed, summary.final.params);
  assert.deepEqual(git.dirtyFiles(project.root), []);
});

test('llm improver: locked params are refused, valid ones evaluated, cost recorded, budget enforced', async () => {
  const project = await makeProject();
  const provider = createMockProvider({
    usdPerCall: 0.4,
    script: [
      { changes: [{ param: 'cells_required', value: 2 }], rationale: 'make it easier', predictions: [] },
      { changes: [{ param: 'player_speed', value: 140 }], rationale: 'faster courier', predictions: [{ metric: 'reference.winRate', direction: 'up' }] },
      { changes: [{ param: 'drone_speed', value: 120 }], rationale: 'slower drones', predictions: [{ metric: 'weak.winRate', direction: 'up' }] },
    ],
  });
  const { summary, runDir } = await runLoop(project, { improver: 'llm', providerInstance: provider, iterations: 10, budget: 1.0 });
  const iters = await readJsonl(path.join(runDir, 'iterations.jsonl'));
  assert.match(iters[0].error, /locked param cells_required/);
  assert.equal(iters[1].decision.accept, true);
  assert.equal(iters[1].predictionScore.total, 1);
  assert.match(summary.stopReason, /budget/);
  assert.ok(summary.cost.amount <= 1.0 + 1e-9);
  assert.equal(summary.cost.currency, 'USD');
  assert.equal(provider.calls, 2);
  const ledger = await readJsonl(path.join(project.glfDir, 'ledger.jsonl'));
  assert.equal(ledger.filter((e) => e.worker === 'improver').length, 2);
});

test('loop refuses to start on uncommitted manual edits', async () => {
  const project = await makeProject();
  writeFileSync(path.join(project.root, 'params.json'), JSON.stringify({ ...project.params, player_hp: 5 }));
  await assert.rejects(runLoop(project, { iterations: 1 }), (e) => e.code === 'DIRTY');
});

test('three improver failures in a row trip the circuit breaker', async () => {
  const project = await makeProject();
  const provider = createMockProvider({ script: [new Error('upstream 529')] });
  const { summary } = await runLoop(project, { improver: 'llm', providerInstance: provider, iterations: 10 });
  assert.match(summary.stopReason, /circuit breaker/);
});

test('summary and report flag parameters pushed onto a range bound', async () => {
  const project = await makeProject();
  const max = project.schema.params.drone_stun_ticks.max;
  const provider = createMockProvider({
    script: [{ changes: [{ param: 'drone_count', value: 2 }, { param: 'drone_speed', value: 100 }, { param: 'drone_stun_ticks', value: max }], rationale: 'r', predictions: [] }],
  });
  const { summary, runDir } = await runLoop(project, { improver: 'llm', providerInstance: provider, iterations: 1 });
  assert.equal(summary.accepted, 1);
  assert.deepEqual(summary.atBound, [{ param: 'drone_stun_ticks', value: max, bound: 'max' }]);
  const { buildReport } = await import('../src/report/html.js');
  await buildReport(runDir, { project });
  assert.match(readFileSync(path.join(runDir, 'report.html'), 'utf8'), /无人机撞人后瘫痪（帧）<br><small><code>drone_stun_ticks<\/code>.*推到了上限/);
});

test('loop stops when the remaining loss is below what the judge can accept', async () => {
  const project = await makeProject();
  project.evalConfig.judge.minImprovement = 100; // any loss is "within resolution"
  const { summary } = await runLoop(project, { iterations: 5 });
  assert.match(summary.stopReason, /within judge resolution/);
  assert.equal(summary.iterations, 0);
});
