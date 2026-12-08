// Judge: paired-seed comparison of baseline vs candidate.
// Lives in the evaluator folder so it is frozen and fingerprinted with it.
//
// Rule (diagram row "判定"): same seeds for both, significant improvement,
// guardrails must not regress.
//   1. candidate must pass every guardrail;
//   2. bootstrap over seeds (same resample for both sides) the loss difference;
//   3. accept if P(improvement > 0) >= confidence AND mean improvement >= minImprovement.
//   4. if the gain is big enough but P(better) only reaches extension.minP,
//      the verdict is "inconclusive": the caller adds extra seeds to both
//      sides and judges again at stage 2 with the stricter
//      extension.confidence (a second look at the data must clear a higher
//      bar, so the extra look does not inflate false accepts).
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

export function judge(baseline, candidate, evalConfig, { stage = 1 } = {}) {
  const cfg = evalConfig.judge;
  const confidence = stage === 2 ? (cfg.extension?.confidence ?? cfg.confidence) : cfg.confidence;
  const tag = stage === 2 ? `with ${candidate.seedCount} seeds: ` : '';
  const failed = candidate.guardrails.filter((g) => !g.ok);
  if (failed.length) {
    return {
      accept: false,
      reason: `${tag}guardrail failed: ${failed.map((g) => `${g.metric}=${typeof g.value === 'number' ? Math.round(g.value * 1000) / 1000 : g.value}`).join(', ')}`,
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
  const lo = diffs[Math.floor(diffs.length * (1 - confidence))];
  const hi = diffs[Math.floor(diffs.length * confidence) - 1];
  const accept = pImprove >= confidence && observed >= cfg.minImprovement;
  const inconclusive = !accept && stage === 1 && cfg.extension !== undefined
    && observed >= cfg.minImprovement && pImprove >= cfg.extension.minP;
  let reason;
  if (accept) reason = `${tag}loss ${baseline.loss.toFixed(3)} -> ${candidate.loss.toFixed(3)} (P(better)=${pImprove.toFixed(3)})`;
  else if (observed <= 0) reason = `${tag}not better: loss ${baseline.loss.toFixed(3)} -> ${candidate.loss.toFixed(3)}`;
  else reason = `${tag}improvement not significant: P(better)=${pImprove.toFixed(3)}, Δ=${observed.toFixed(3)}`;
  return { accept, inconclusive, stage, reason, improvement: observed, pImprove, ci: [lo, hi], guardrailFailures: [] };
}
