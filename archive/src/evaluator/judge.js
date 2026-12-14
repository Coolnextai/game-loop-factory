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
// decide() runs the whole procedure, including the sequential form
// (judge.looks) that adds seeds in batches; see there.
import { computeMetrics, targetGaps, lossOf, PER_EVALUATION_COUNTS } from './metrics.js';
import { combineReports } from './index.js';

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

// `confidence` overrides the bar (null: this look cannot accept, it only
// measures); `ignoreGuardrails` measures P(better) even when a guardrail is
// broken (decide() uses it to see whether more seeds are worth running).
export function judge(baseline, candidate, evalConfig, { stage = 1, confidence: bar, ignoreGuardrails = false } = {}) {
  const cfg = evalConfig.judge;
  const confidence = bar !== undefined ? bar : stage === 2 ? (cfg.extension?.confidence ?? cfg.confidence ?? 0.95) : (cfg.confidence ?? 0.95);
  const dev = evalConfig.seeds?.dev;
  const tag = stage === 2 || (dev && candidate.seedCount > dev) ? `with ${candidate.seedCount} seeds: ` : '';
  const failed = ignoreGuardrails ? [] : candidate.guardrails.filter((g) => !g.ok);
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
  const level = confidence ?? 0.95;
  const lo = diffs[Math.floor(diffs.length * (1 - level))];
  const hi = diffs[Math.floor(diffs.length * level) - 1];
  const accept = confidence !== null && pImprove >= confidence && observed >= cfg.minImprovement;
  const inconclusive = !accept && stage === 1 && bar === undefined && cfg.extension !== undefined
    && observed >= cfg.minImprovement && pImprove >= cfg.extension.minP;
  let reason;
  if (accept) reason = `${tag}loss ${baseline.loss.toFixed(3)} -> ${candidate.loss.toFixed(3)} (P(better)=${pImprove.toFixed(3)})`;
  else if (observed <= 0) reason = `${tag}not better: loss ${baseline.loss.toFixed(3)} -> ${candidate.loss.toFixed(3)}`;
  else reason = `${tag}improvement not significant: P(better)=${pImprove.toFixed(3)}, Δ=${observed.toFixed(3)}`;
  return { accept, inconclusive, stage, reason, improvement: observed, pImprove, ci: [lo, hi], guardrailFailures: [] };
}

// judge.looks: seeds are added in batches and every look pools all seeds so
// far, the same seeds for both versions. Runs are cheap (a few ms a game) but
// the loss is noisy, so a promising candidate gets more seeds instead of a
// coin-flip verdict, and a clear loser stops after the first batch.
//   { seeds }        total seeds at this look; the first look is the dev seeds
//   { confidence }   accept here if P(better) >= confidence, the gain is at
//                    least minImprovement and every guardrail holds on the
//                    pooled seeds; no confidence: this look never accepts
//   { futility }     stop and reject here if P(better) < futility
// A broken guardrail stops the candidate at once, with one exception: stuck
// runs (PER_EVALUATION_COUNTS), a rare-event count that more seeds measure
// better, when the loss looks promising (P(better) >= max(futility, 0.5));
// the next look checks it again on the pooled seeds. Re-checking the rate
// guardrails too (pressure, invulnerability) let candidates that break them
// by a hair through in the benchmark, so those stay final. Each later look
// must clear its own bar, so the bars are set higher than one look's 0.95.
export function checkLooks(evalConfig) {
  const looks = evalConfig.judge?.looks;
  if (!looks) return null;
  const dev = evalConfig.seeds.dev;
  const problems = [];
  if (!Array.isArray(looks) || looks.length === 0) problems.push('judge.looks must be a non-empty list');
  else {
    if (looks[0].seeds !== dev) problems.push(`judge.looks[0].seeds must equal seeds.dev (${dev})`);
    looks.forEach((l, i) => {
      if (i > 0 && !(l.seeds > looks[i - 1].seeds)) problems.push(`judge.looks[${i}].seeds must grow`);
      if (l.confidence !== undefined && !(l.confidence > 0.5 && l.confidence < 1)) problems.push(`judge.looks[${i}].confidence must be in (0.5, 1)`);
    });
    if (looks.at(-1).confidence === undefined) problems.push('the last judge look needs a confidence');
    if (looks.at(-1).seeds - dev > 49999) problems.push('judge looks use at most 49999 extra seeds');
  }
  if (problems.length) throw new Error(`eval.config.json: ${problems.join('; ')}`);
  return looks;
}

// The whole verdict for one candidate: the dev reports are already there;
// evalOn(candidate, seedSet) evaluates (and caches) more seeds when needed.
export async function decide({ base, cand, baseReport, candReport, evalOn, evalConfig, epoch = 0 }) {
  const looks = checkLooks(evalConfig);
  if (!looks) {
    let decision = judge(baseReport, candReport, evalConfig);
    let evalMs = candReport.durationMs;
    if (decision.inconclusive) {
      // settle it on extra seeds for both sides, judged at the stricter stage-2 bar
      const ext = `ext@${epoch}`;
      const [baseExt, candExt] = [await evalOn(base, ext), await evalOn(cand, ext)];
      evalMs += candExt.durationMs;
      const stage1 = { pImprove: Math.round(decision.pImprove * 1000) / 1000, reason: decision.reason };
      decision = judge(combineReports(baseReport, baseExt, evalConfig), combineReports(candReport, candExt, evalConfig), evalConfig, { stage: 2 });
      decision.stage1 = stage1;
      decision.seedCount = candReport.seedCount + candExt.seedCount;
    } else decision.seedCount = candReport.seedCount;
    decision.evalMs = evalMs;
    return decision;
  }
  const dev = evalConfig.seeds.dev;
  const finalBar = looks.at(-1).confidence;
  let [b, c] = [baseReport, candReport];
  let evalMs = candReport.durationMs;
  const trace = [];
  for (let k = 0; k < looks.length; k++) {
    const look = looks[k];
    if (look.seeds > c.seedCount) {
      const slice = `ext@${epoch}/${c.seedCount - dev}-${look.seeds - dev}`;
      const [bx, cx] = [await evalOn(base, slice), await evalOn(cand, slice)];
      evalMs += cx.durationMs;
      [b, c] = [combineReports(b, bx, evalConfig), combineReports(c, cx, evalConfig)];
    }
    const last = k === looks.length - 1;
    const bar = look.confidence ?? null;
    const d = judge(b, c, evalConfig, { stage: k + 1, confidence: bar });
    const done = (extra) => ({ ...d, ...extra, stage: k + 1, seedCount: c.seedCount, confidence: bar ?? finalBar, looks: [...trace, { seeds: c.seedCount, pImprove: d.pImprove, improvement: d.improvement }], evalMs });
    if (d.guardrailFailures.length) {
      if (last || !d.guardrailFailures.every((m) => PER_EVALUATION_COUNTS.includes(m))) return done({ stopped: 'guardrail' });
      const loose = judge(b, c, evalConfig, { stage: k + 1, confidence: bar, ignoreGuardrails: true });
      if (loose.pImprove < Math.max(look.futility ?? 0, 0.5)) return done({ stopped: 'guardrail' });
      trace.push({ seeds: c.seedCount, pImprove: loose.pImprove, improvement: loose.improvement, guardrailFailures: d.guardrailFailures });
      continue;
    }
    if (d.accept) return done({ stopped: 'accepted' });
    if (last) return done({ stopped: 'final' });
    if (d.pImprove < (look.futility ?? 0)) return done({ stopped: 'futility' });
    trace.push({ seeds: c.seedCount, pImprove: d.pImprove, improvement: d.improvement });
  }
  throw new Error('unreachable');
}
