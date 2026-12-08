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
export const EVALUATOR_VERSION = '0.1.0';

export async function evaluatorFingerprint(evalConfig) {
  const code = await hashDir(here);
  return hashObject({ code: code.hash, config: evalConfig, version: EVALUATOR_VERSION }).slice(0, 16);
}

export function seedsFor(evalConfig, seedSet, secret) {
  const n = evalConfig.seeds[seedSet];
  if (seedSet === 'dev') return Array.from({ length: n }, (_, i) => i + 1);
  // held-out seeds come from a per-project secret the improver never sees
  const base = (secret >>> 0) % 1000000007;
  return Array.from({ length: n }, (_, i) => ((base + (i + 1) * 7919) % 2147483647) + 1000);
}

export async function evaluate({ candidate, evalConfig, seedSet = 'dev', secret = 0, cacheDir, expectFingerprint }) {
  const fingerprint = await evaluatorFingerprint(evalConfig);
  if (expectFingerprint && fingerprint !== expectFingerprint) {
    throw new GlfError('EVALUATOR_CHANGED',
      `evaluator changed during the run (${expectFingerprint} -> ${fingerprint}); stop, review, and re-run all baselines`);
  }
  const cacheFile = cacheDir ? path.join(cacheDir, `${candidate.key}-${fingerprint}-${seedSet}.json`) : null;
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

  const structure = probeStructure(candidate.level, candidate.params);
  const metrics = computeMetrics(results, tiers);
  metrics.structure = { allReachable: structure.allReachable, tourTimeRatio: round(structure.tourTimeRatio) };
  metrics.stability.selfTestsFailed = candidate.selfCheck?.selfTestsFailed ?? 0;
  const gaps = targetGaps(metrics, evalConfig.targets);
  const guardrails = checkGuardrails(metrics, evalConfig.guardrails);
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
    guardrails: report.guardrails.map((g) => ({ metric: g.metric, value: typeof g.value === 'number' ? round(g.value) : g.value, ok: g.ok })),
    structure: { allReachable: report.structure.allReachable, tourTimeRatio: round(report.structure.tourTimeRatio) },
  };
}
