// Judge: paired-seed comparison of baseline vs candidate.
// Lives in the evaluator folder so it is frozen and fingerprinted with it.
//
// Rule (diagram row "判定"): same seeds for both, significant improvement,
// guardrails must not regress.
//   1. candidate must pass every guardrail;
//   2. bootstrap over seeds (same resample for both sides) the loss difference;
//   3. accept if P(improvement > 0) >= confidence AND mean improvement >= minImprovement.
import { computeMetrics, targetGaps, lossOf } from './metrics.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function bySeed(runs) {
  const m = new Map();
  for (const r of runs) {
    if (!m.has(r.seed)) m.set(r.seed, []);
    m.get(r.seed).push(r);
  }
  return m;
}

export function judge(baseline, candidate, evalConfig) {
  const cfg = evalConfig.judge;
  const failed = candidate.guardrails.filter((g) => !g.ok);
  if (failed.length) {
    return {
      accept: false,
      reason: `guardrail failed: ${failed.map((g) => `${g.metric}=${g.value}`).join(', ')}`,
      guardrailFailures: failed.map((g) => g.metric),
    };
  }
  if (baseline.seedSet !== candidate.seedSet || baseline.seedCount !== candidate.seedCount) {
    return { accept: false, reason: 'seed sets differ; comparison would not be paired' };
  }
  const a = bySeed(baseline.runs);
  const b = bySeed(candidate.runs);
  const seeds = [...a.keys()].filter((s) => b.has(s)).sort((x, y) => x - y);
  const tiers = evalConfig.tiers;
  const loss = (groups, picks) => {
    const runs = [];
    for (const s of picks) runs.push(...groups.get(s));
    return lossOf(targetGaps(computeMetrics(runs, tiers), evalConfig.targets));
  };

  const observed = baseline.loss - candidate.loss;
  const r = rng(0xb007 ^ seeds.length);
  const diffs = [];
  for (let i = 0; i < cfg.bootstrapSamples; i++) {
    const picks = Array.from({ length: seeds.length }, () => seeds[Math.floor(r() * seeds.length)]);
    diffs.push(loss(a, picks) - loss(b, picks));
  }
  diffs.sort((x, y) => x - y);
  const pImprove = diffs.filter((d) => d > 0).length / diffs.length;
  const lo = diffs[Math.floor(diffs.length * (1 - cfg.confidence))];
  const hi = diffs[Math.floor(diffs.length * cfg.confidence) - 1];
  const accept = pImprove >= cfg.confidence && observed >= cfg.minImprovement;
  let reason;
  if (accept) reason = `loss ${baseline.loss.toFixed(3)} -> ${candidate.loss.toFixed(3)} (P(better)=${pImprove.toFixed(3)})`;
  else if (observed <= 0) reason = `not better: loss ${baseline.loss.toFixed(3)} -> ${candidate.loss.toFixed(3)}`;
  else reason = `improvement not significant: P(better)=${pImprove.toFixed(3)}, Δ=${observed.toFixed(3)}`;
  return { accept, reason, improvement: observed, pImprove, ci: [lo, hi], guardrailFailures: [] };
}
