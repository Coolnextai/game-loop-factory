// Evaluator entry point. Frozen during a loop: its fingerprint (code + eval
// config) is recorded at the start and re-checked before every evaluation.
// Improvers only ever receive publicView(report): aggregate numbers, no seeds,
// no per-run data, no evaluator code.
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { hashDir, hashObject, readJson, writeJson, round, GlfError } from '../core/util.js';
import { runMany } from './sandbox.js';
import { probeStructure } from './structure.js';
import { computeMetrics, targetGaps, lossOf, checkGuardrails } from './metrics.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const EVALUATOR_VERSION = '0.5.0';

export async function evaluatorFingerprint(evalConfig) {
  const code = await hashDir(here);
  return hashObject({ code: code.hash, config: evalConfig, version: EVALUATOR_VERSION }).slice(0, 16);
}

// Seed sets:
//   dev, dev@<epoch>  the seeds the loop optimises on; the epoch changes when
//                     the loop rotates them (seeds.rotateEvery rounds)
//   ext@<epoch>       extra seeds, used only to settle an inconclusive verdict
//   ext@<epoch>/a-b   extra seeds a+1..b of that epoch: the judge's later
//                     looks (judge.looks) add them slice by slice
//   heldout           never used during the loop; final generalisation check
export function seedsFor(evalConfig, seedSet, secret) {
  const m = /^(dev|ext)(?:@(\d+))?(?:\/(\d+)-(\d+))?$/.exec(seedSet);
  if (m) {
    const epoch = Number(m[2] || 0);
    const offset = epoch * 100000 + (m[1] === 'ext' ? 50000 : 0);
    if (m[3] !== undefined) {
      const [from, to] = [Number(m[3]), Number(m[4])];
      if (m[1] !== 'ext' || !(to > from) || to > 49999) throw new Error(`bad seed slice ${seedSet}`);
      return Array.from({ length: to - from }, (_, i) => offset + from + i + 1);
    }
    const n = m[1] === 'dev' ? evalConfig.seeds.dev : (evalConfig.seeds.extension ?? evalConfig.seeds.dev);
    return Array.from({ length: n }, (_, i) => offset + i + 1);
  }
  if (seedSet !== 'heldout') throw new Error(`unknown seed set ${seedSet}`);
  const n = evalConfig.seeds.heldout;
  // held-out seeds come from a per-project secret the improver never sees
  const base = (secret >>> 0) % 1000000007;
  return Array.from({ length: n }, (_, i) => ((base + (i + 1) * 7919) % 2000000000) + 100000000);
}

export async function evaluate({ candidate, evalConfig, seedSet = 'dev', secret = 0, cacheDir, expectFingerprint }) {
  const fingerprint = await evaluatorFingerprint(evalConfig);
  if (expectFingerprint && fingerprint !== expectFingerprint) {
    throw new GlfError('EVALUATOR_CHANGED',
      `evaluator changed during the run (${expectFingerprint} -> ${fingerprint}); stop, review, and re-run all baselines`);
  }
  const cacheFile = cacheDir ? path.join(cacheDir, `${candidate.key}-${fingerprint}-${seedSet.replaceAll('/', '_')}.json`) : null;
  if (cacheFile && existsSync(cacheFile)) return { ...(await readJson(cacheFile)), cached: true };

  const t0 = Date.now();
  const tiers = evalConfig.tiers;
  const seeds = seedsFor(evalConfig, seedSet, secret);
  const runs = [];
  for (const seed of seeds) for (const tier of tiers) runs.push({ seed, tier });
  const { results, errors } = await runMany(
    { params: candidate.params, level: candidate.level, stuckTicks: 300 },
    runs,
    { gameDir: candidate.dir, workers: evalConfig.sandbox?.workers, timeoutMs: evalConfig.sandbox?.runTimeoutMs ?? 20000 },
  );

  const structure = probeStructure(candidate.level, candidate.params, evalConfig.structure);
  const metrics = computeMetrics(results, tiers);
  metrics.structure = { allReachable: structure.allReachable, tourTimeRatio: round(structure.tourTimeRatio) };
  metrics.stability.selfTestsFailed = candidate.selfCheck?.selfTestsFailed ?? 0;
  const gaps = targetGaps(metrics, evalConfig.targets);
  // a held-out set larger than the dev set judges stuck runs per dev-size evaluation, like the judge's pooled looks
  const guardrails = checkGuardrails(metrics, evalConfig.guardrails, { seedCount: seeds.length, devSeeds: evalConfig.seeds?.dev });
  const report = {
    candidateId: candidate.id,
    candidateKey: candidate.key,
    evaluatorVersion: EVALUATOR_VERSION,
    fingerprint,
    seedSet,
    seedCount: seeds.length,
    durationMs: Date.now() - t0,
    metrics,
    structure,
    targets: gaps,
    loss: lossOf(gaps),
    guardrails,
    guardrailsOk: guardrails.every((g) => g.ok),
    sandboxErrors: errors,
    runs: results, // private: judge only
  };
  if (cacheFile) await writeJson(cacheFile, report);
  return report;
}

// Pool two reports of the same candidate on different seed sets (dev + ext)
// into one, recomputing every metric from the pooled runs.
export function combineReports(a, b, evalConfig) {
  if (a.candidateKey !== b.candidateKey) throw new Error('combineReports: different candidates');
  const runs = [...a.runs, ...b.runs];
  const seedCount = a.seedCount + b.seedCount;
  const metrics = computeMetrics(runs, evalConfig.tiers);
  metrics.structure = a.metrics.structure;
  metrics.stability.selfTestsFailed = a.metrics.stability.selfTestsFailed;
  const gaps = targetGaps(metrics, evalConfig.targets);
  const guardrails = checkGuardrails(metrics, evalConfig.guardrails, { seedCount, devSeeds: evalConfig.seeds?.dev });
  return {
    ...a,
    seedSet: `${a.seedSet}+${b.seedSet}`,
    seedCount,
    durationMs: a.durationMs + b.durationMs,
    metrics,
    targets: gaps,
    loss: lossOf(gaps),
    guardrails,
    guardrailsOk: guardrails.every((g) => g.ok),
    sandboxErrors: [...(a.sandboxErrors || []), ...(b.sandboxErrors || [])],
    runs,
    cached: false,
  };
}

// What an improver is allowed to see.
export function publicView(report) {
  const tierNames = Object.keys(report.metrics).filter((k) => !['perf', 'stability', 'structure'].includes(k));
  const tiers = {};
  for (const t of tierNames) {
    const m = report.metrics[t];
    tiers[t] = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, round(v)]));
  }
  return {
    loss: round(report.loss),
    targets: report.targets.map((g) => ({ metric: g.metric, goal: g.goal, value: round(g.value), min: g.min, max: g.max, met: g.met })),
    tiers,
    guardrails: report.guardrails.map((g) => ({
      metric: g.metric, value: typeof g.value === 'number' ? round(g.value) : g.value, ok: g.ok,
      ...(g.rule.min !== undefined && { min: g.rule.min }), ...(g.rule.max !== undefined && { max: g.rule.max }), ...(g.rule.equals !== undefined && { equals: g.rule.equals }),
    })),
    structure: { allReachable: report.structure.allReachable, tourTimeRatio: round(report.structure.tourTimeRatio) },
  };
}
