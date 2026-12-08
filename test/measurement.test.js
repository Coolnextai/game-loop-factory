// Measurement precision (M1): seed sets, pooled reports, two-stage judging,
// dev-seed rotation and the extension path in the loop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedsFor, combineReports } from '../src/evaluator/index.js';
import { computeMetrics, targetGaps, lossOf, checkGuardrails } from '../src/evaluator/metrics.js';
import { judge } from '../src/evaluator/judge.js';
import { runLoop } from '../src/producer/loop.js';
import { createMockProvider } from '../src/providers/mock.js';
import { readJsonl } from '../src/core/util.js';
import path from 'node:path';
import { makeProject } from './helpers.js';

const CFG = {
  seeds: { dev: 20, extension: 20, heldout: 20 },
  tiers: ['idle', 'weak', 'reference'],
  targets: [
    { metric: 'reference.winRate', min: 0.9, weight: 4, goal: 1 },
    { metric: 'weak.winRate', min: 0.35, max: 0.65, weight: 3, goal: 2 },
    { metric: 'idle.winRate', max: 0.02, weight: 2, goal: 3 },
  ],
  guardrails: [{ metric: 'stability.crashes', max: 0 }],
  judge: { bootstrapSamples: 2000, confidence: 0.99, minImprovement: 0.02, extension: { minP: 0.6, confidence: 0.97 } },
};

// A synthetic report: idle always loses, reference always wins, weak wins on
// the seeds where weakWins(seed) is true.
function fakeReport(key, seedSet, weakWins) {
  const seeds = seedsFor(CFG, seedSet, 7);
  const run = (seed, tier, won) => ({
    seed, tier, status: won ? 'won' : 'lost', endReason: won ? 'exit' : 'hp',
    ticks: 780, timeLimitTicks: 1200, hpLost: 1, collected: won ? 7 : 3, msPerTick: 0.05,
  });
  const runs = seeds.flatMap((s) => [run(s, 'idle', false), run(s, 'reference', true), run(s, 'weak', weakWins(s))]);
  const metrics = computeMetrics(runs, CFG.tiers);
  metrics.structure = { allReachable: true };
  metrics.stability.selfTestsFailed = 0;
  const targets = targetGaps(metrics, CFG.targets);
  const guardrails = checkGuardrails(metrics, CFG.guardrails);
  return { candidateKey: key, seedSet, seedCount: seeds.length, durationMs: 1, metrics, targets, loss: lossOf(targets), guardrails, guardrailsOk: true, runs };
}

test('seed sets: dev epochs, extension and held-out never overlap', () => {
  const sets = ['dev', 'dev@1', 'dev@2', 'ext@0', 'ext@1'].map((s) => seedsFor(CFG, s, 7));
  sets.push(seedsFor(CFG, 'heldout', 12345));
  const all = sets.flat();
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(seedsFor(CFG, 'dev', 7), seedsFor(CFG, 'dev@0', 7));
  assert.throws(() => seedsFor(CFG, 'test', 7), /unknown seed set/);
});

test('judge: a likely but unproven gain is inconclusive; extra seeds settle it at the stricter bar', () => {
  // base: weak wins every 5th seed (0.20); candidate also wins seeds ≡ 1, 2, 3 (mod 20): 0.35
  const baseWins = (s) => s % 5 === 0;
  const candWins = (s) => baseWins(s) || [1, 2, 3].includes(s % 20);
  const b1 = fakeReport('base', 'dev', baseWins);
  const c1 = fakeReport('cand', 'dev', candWins);
  const first = judge(b1, c1, CFG);
  assert.equal(first.accept, false);
  assert.equal(first.inconclusive, true, first.reason);
  assert.ok(first.pImprove >= 0.6 && first.pImprove < 0.99);

  const b2 = combineReports(b1, fakeReport('base', 'ext@0', baseWins), CFG);
  const c2 = combineReports(c1, fakeReport('cand', 'ext@0', candWins), CFG);
  assert.equal(c2.seedCount, 40);
  assert.equal(c2.seedSet, 'dev+ext@0');
  const second = judge(b2, c2, CFG, { stage: 2 });
  assert.equal(second.accept, true, second.reason);
  assert.equal(second.inconclusive, false);
  assert.match(second.reason, /^with 40 seeds: /);

  // without an extension block there is no inconclusive verdict
  const { extension, ...plain } = CFG.judge;
  assert.equal(judge(b1, c1, { ...CFG, judge: plain }).inconclusive, false);
});

test('combineReports refuses to pool two different candidates', () => {
  assert.throws(() => combineReports(fakeReport('a', 'dev', () => true), fakeReport('b', 'ext@0', () => true), CFG), /different candidates/);
});

test('loop rotates dev seeds and compares start and end on the same seeds', async () => {
  const project = await makeProject({ seeds: { rotateEvery: 2 } });
  const { summary, runDir } = await runLoop(project, { iterations: 4 });
  const iters = await readJsonl(path.join(runDir, 'iterations.jsonl'));
  assert.deepEqual(iters.map((r) => r.seedSet), ['dev', 'dev', 'dev@1', 'dev@1']);
  assert.equal(summary.seeds.epochs, 2);
});

test('loop settles an inconclusive verdict on extension seeds', async () => {
  // stage 1 can never accept (confidence > 1), so any real gain goes to stage 2
  const project = await makeProject({ seeds: { extension: 8 }, judge: { confidence: 1.01, extension: { minP: 0, confidence: 0.5 } } });
  const provider = createMockProvider({ script: [{ changes: [{ param: 'drone_count', value: 2 }, { param: 'drone_speed', value: 100 }], rationale: 'r', predictions: [] }] });
  const { summary, runDir } = await runLoop(project, { improver: 'llm', providerInstance: provider, iterations: 1 });
  const [rec] = await readJsonl(path.join(runDir, 'iterations.jsonl'));
  assert.equal(rec.decision.stage, 2);
  assert.ok(rec.decision.stage1, 'stage-1 verdict kept for the record');
  assert.match(rec.decision.reason, /^with 16 seeds: /);
  assert.equal(summary.accepted, 1);
});
