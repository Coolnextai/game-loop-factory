// Measurement precision (M1): seed sets, pooled reports, two-stage judging,
// dev-seed rotation and the extension path in the loop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedsFor, combineReports } from '../src/evaluator/index.js';
import { computeMetrics, targetGaps, lossOf, checkGuardrails } from '../src/evaluator/metrics.js';
import { judge, decide, checkLooks } from '../src/evaluator/judge.js';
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
function fakeReport(key, seedSet, weakWins, { cfg = CFG, stuck = () => false } = {}) {
  const seeds = seedsFor(cfg, seedSet, 7);
  const run = (seed, tier, won) => ({
    seed, tier, status: won ? 'won' : 'lost', endReason: won ? 'exit' : 'hp',
    ticks: 780, timeLimitTicks: 1200, hpLost: 1, collected: won ? 7 : 3, msPerTick: 0.05,
    ...(tier === 'reference' && stuck(seed) && { stuck: true }),
  });
  const runs = seeds.flatMap((s) => [run(s, 'idle', false), run(s, 'reference', true), run(s, 'weak', weakWins(s))]);
  const metrics = computeMetrics(runs, cfg.tiers);
  metrics.structure = { allReachable: true };
  metrics.stability.selfTestsFailed = 0;
  const targets = targetGaps(metrics, cfg.targets);
  const guardrails = checkGuardrails(metrics, cfg.guardrails);
  return { candidateKey: key, seedSet, seedCount: seeds.length, durationMs: 1, metrics, targets, loss: lossOf(targets), guardrails, guardrailsOk: guardrails.every((g) => g.ok), runs };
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

test('loop judges in batches of seeds when judge.looks is set', async () => {
  // the same large gain as above: the first look (dev seeds) never accepts,
  // so it is accepted at the second look, on 8 dev + 16 extra seeds
  const looks = [{ seeds: 8, futility: 0.2 }, { seeds: 24, confidence: 0.9, futility: 0.3 }, { seeds: 40, confidence: 0.9 }];
  const project = await makeProject({ judge: { looks } });
  const provider = createMockProvider({ script: [{ changes: [{ param: 'drone_count', value: 2 }, { param: 'drone_speed', value: 100 }], rationale: 'r', predictions: [] }] });
  const { runDir } = await runLoop(project, { improver: 'llm', providerInstance: provider, iterations: 1 });
  const [rec] = await readJsonl(path.join(runDir, 'iterations.jsonl'));
  const d = rec.decision;
  assert.deepEqual([d.accept, d.stopped, d.stage, d.seedCount], [true, 'accepted', 2, 24], d.reason);
  assert.deepEqual(d.looks.map((l) => l.seeds), [8, 24]);
  assert.match(d.reason, /^with 24 seeds: /);
  const evals = (await import('node:fs')).readdirSync(path.join(project.glfDir, 'evals'));
  assert.equal(evals.filter((f) => f.endsWith('-ext@0_0-16.json')).length, 2, evals.join(',')); // baseline and candidate
  assert.ok(rec.evalMs > 0);
});

// ---------------------------------------------------------------- judge.looks

const LOOKS = {
  ...CFG,
  guardrails: [{ metric: 'stability.crashes', max: 0 }, { metric: 'stability.referenceStuckRuns', max: 0 }],
  judge: {
    bootstrapSamples: 1000, minImprovement: 0.02,
    looks: [{ seeds: 20, futility: 0.2 }, { seeds: 60, confidence: 0.975, futility: 0.5 }, { seeds: 140, confidence: 0.97 }],
  },
};

// a decide() call on synthetic versions; records which seed sets it asked for
async function decideFake(baseWins, candWins, { candStuck } = {}) {
  const asked = [];
  const make = (key, set) => fakeReport(key, set, key === 'base' ? baseWins : candWins, { cfg: LOOKS, stuck: key === 'cand' ? candStuck : undefined });
  const evalOn = async (c, set) => { asked.push(`${c.key}:${set}`); return make(c.key, set); };
  const d = await decide({ base: { key: 'base' }, cand: { key: 'cand' }, baseReport: make('base', 'dev'), candReport: make('cand', 'dev'), evalOn, evalConfig: LOOKS });
  return { d, asked };
}

test('seed slices: later looks add disjoint extra seeds, slice by slice', () => {
  const a = seedsFor(LOOKS, 'ext@0/0-40', 7);
  const b = seedsFor(LOOKS, 'ext@0/40-120', 7);
  assert.equal(a.length, 40);
  assert.equal(b[0], a.at(-1) + 1);
  assert.deepEqual(seedsFor(LOOKS, 'ext@0/0-20', 7), seedsFor(LOOKS, 'ext@0', 7));
  const all = [...a, ...b, ...seedsFor(LOOKS, 'dev', 7), ...seedsFor(LOOKS, 'dev@1', 7), ...seedsFor(LOOKS, 'ext@1/0-120', 7)];
  assert.equal(new Set(all).size, all.length);
  assert.throws(() => seedsFor(LOOKS, 'dev/0-40', 7), /bad seed slice/);
  assert.throws(() => seedsFor(LOOKS, 'ext@0/40-40', 7), /bad seed slice/);
});

test('stuck runs on pooled seeds count per dev-size evaluation; crashes stay absolute', () => {
  const rules = [{ metric: 'stability.referenceStuckRuns', max: 0 }, { metric: 'stability.crashes', max: 0 }];
  const m = (stuck, crashes) => ({ stability: { referenceStuckRuns: stuck, crashes } });
  assert.equal(checkGuardrails(m(1, 0), rules)[0].ok, false); // one dev evaluation: any stuck run fails
  const pooled = checkGuardrails(m(2, 1), rules, { seedCount: 480, devSeeds: 48 });
  assert.deepEqual([pooled[0].ok, pooled[0].value, pooled[0].raw], [true, 0, 2]);
  assert.equal(pooled[1].ok, false);
  assert.equal(checkGuardrails(m(8, 0), rules, { seedCount: 480, devSeeds: 48 })[0].ok, false);
});

test('decide with judge.looks: a clear gain earns more seeds and is accepted at a later look', async () => {
  const { d, asked } = await decideFake((s) => s % 5 === 0, (s) => s % 2 === 0);
  assert.equal(d.accept, true, d.reason);
  assert.ok(d.stage >= 2 && d.seedCount >= 60, `accepted at look ${d.stage}`);
  assert.deepEqual(asked.slice(0, 2), ['base:ext@0/0-40', 'cand:ext@0/0-40']);
  assert.match(d.reason, /^with \d+ seeds: /);
  assert.equal(d.looks[0].seeds, 20);
});

test('decide with judge.looks: a clear loser stops after the dev seeds', async () => {
  const { d, asked } = await decideFake((s) => s % 2 === 0, (s) => s % 10 === 0);
  assert.equal(d.accept, false);
  assert.equal(d.stopped, 'futility');
  assert.equal(d.seedCount, 20);
  assert.deepEqual(asked, []);
});

test('decide with judge.looks: no change is never accepted', async () => {
  const same = (s) => s % 3 === 0;
  const { d } = await decideFake(same, same);
  assert.equal(d.accept, false);
});

test('decide with judge.looks: a stuck run in the dev seeds is re-checked on more seeds', async () => {
  // one stuck reference run on dev seed 3, none after: fails at 20 seeds, passes pooled
  const { d } = await decideFake((s) => s % 5 === 0, (s) => s % 2 === 0, { candStuck: (s) => s === 3 });
  assert.equal(d.accept, true, d.reason);
  assert.deepEqual(d.looks[0].guardrailFailures, ['stability.referenceStuckRuns']);
  // stuck everywhere: still rejected
  const bad = await decideFake((s) => s % 5 === 0, (s) => s % 2 === 0, { candStuck: () => true });
  assert.equal(bad.d.accept, false);
  assert.equal(bad.d.stopped, 'guardrail');
});

test('decide without judge.looks keeps the two-stage rule', async () => {
  const baseWins = (s) => s % 5 === 0;
  const candWins = (s) => baseWins(s) || [1, 2, 3].includes(s % 20);
  const make = (key, set) => fakeReport(key, set, key === 'base' ? baseWins : candWins);
  const d = await decide({ base: { key: 'base' }, cand: { key: 'cand' }, baseReport: make('base', 'dev'), candReport: make('cand', 'dev'), evalOn: async (c, set) => make(c.key, set), evalConfig: CFG });
  assert.equal(d.accept, true, d.reason);
  assert.equal(d.stage, 2);
  assert.equal(d.seedCount, 40);
  assert.ok(d.stage1.pImprove >= 0.6);
});

test('judge.looks is checked', () => {
  const bad = (looks) => () => checkLooks({ ...LOOKS, judge: { ...LOOKS.judge, looks } });
  assert.throws(bad([{ seeds: 30, confidence: 0.97 }]), /must equal seeds.dev/);
  assert.throws(bad([{ seeds: 20 }, { seeds: 20, confidence: 0.97 }]), /must grow/);
  assert.throws(bad([{ seeds: 20 }, { seeds: 60 }]), /last judge look needs a confidence/);
  assert.equal(checkLooks(CFG), null);
});

test('a held-out set bigger than the dev set counts stuck runs per dev-size evaluation', async () => {
  const { evaluate } = await import('../src/evaluator/index.js');
  const { generate } = await import('../src/generator/index.js');
  const project = await makeProject({ dev: 4, heldout: 12 });
  const cand = await generate({ project, params: project.params, origin: { by: 'test' } });
  const r = await evaluate({ candidate: cand, evalConfig: project.evalConfig, seedSet: 'heldout', secret: project.secret });
  const g = r.guardrails.find((x) => x.metric === 'stability.referenceStuckRuns');
  assert.equal(g.value, Math.round(r.metrics.stability.referenceStuckRuns * 4 / 12));
});
