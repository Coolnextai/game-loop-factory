// Turns raw playtest runs into metrics, target gaps, loss and guardrail
// results. Pure functions: the judge reuses them on bootstrap resamples.
// Self-contained on purpose: everything that decides a score lives inside the
// evaluator folder, so the evaluator fingerprint covers it.

function getPath(obj, dotted) {
  return dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function quantile(sorted, q) {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

const mean = (runs, k) => (runs.length ? runs.reduce((a, r) => a + (r[k] ?? 0), 0) / runs.length : 0);

export function tierMetrics(runs) {
  const n = runs.length;
  if (n === 0) return { runs: 0 };
  const ok = runs.filter((r) => !r.crash);
  const wins = ok.filter((r) => r.status === 'won');
  const ratios = wins.map((r) => r.ticks / r.timeLimitTicks).sort((a, b) => a - b);
  return {
    runs: n,
    winRate: wins.length / n,
    // any loss that is not a timeout: 'hp' in spark-courier, 'caught' in
    // shadow-heist (0.4.0 counted only 'hp', so heist always showed 0)
    deathRate: ok.filter((r) => r.status === 'lost' && r.endReason !== 'time').length / n,
    timeoutRate: ok.filter((r) => r.endReason === 'time').length / n,
    // no wins -> treat as "used all the time" so the gap is visible, not hidden
    timeUsedRatio: ratios.length ? quantile(ratios, 0.5) : 1,
    hpLostMean: ok.length ? ok.reduce((a, r) => a + r.hpLost, 0) / ok.length : 0,
    collectedMean: ok.length ? ok.reduce((a, r) => a + r.collected, 0) / ok.length : 0,
    // experience signals (means over runs; see sim-worker.js)
    pressureShare: mean(ok, 'pressureShare'),
    enemyActiveShare: mean(ok, 'enemyActiveShare'),
    invulnShare: mean(ok, 'invulnShare'),
    chaseStartsMean: mean(ok, 'chaseStarts'),
  };
}

export function computeMetrics(runs, tiers) {
  const metrics = {};
  for (const tier of tiers) metrics[tier] = tierMetrics(runs.filter((r) => r.tier === tier));
  const ms = runs.filter((r) => !r.crash && r.msPerTick > 0).map((r) => r.msPerTick).sort((a, b) => a - b);
  metrics.perf = { msPerTickP95: ms.length ? quantile(ms, 0.95) : 0 };
  metrics.stability = {
    crashes: runs.filter((r) => r.crash).length,
    noTermination: runs.filter((r) => r.endReason === 'no-termination').length,
    referenceStuckRuns: runs.filter((r) => r.tier === 'reference' && r.stuck).length,
  };
  return metrics;
}

export function targetGaps(metrics, targets) {
  return targets.map((t) => {
    const value = getPath(metrics, t.metric);
    let gap = 0;
    if (typeof value !== 'number' || Number.isNaN(value)) gap = 1;
    else if (t.min !== undefined && value < t.min) gap = t.min - value;
    else if (t.max !== undefined && value > t.max) gap = value - t.max;
    return { metric: t.metric, goal: t.goal, value, min: t.min, max: t.max, weight: t.weight, gap, met: gap === 0 };
  });
}

export function lossOf(gaps) {
  return gaps.reduce((a, g) => a + g.weight * g.gap, 0);
}

// Count-type stability metrics grow with the number of seeds, and "at most 0
// stuck runs" was written for one dev evaluation. When a report pools more
// seeds than that (the judge's later looks), a stuck-run count is judged as
// the count one dev-size evaluation would expect, so a quirk that shows up
// once in 500 games does not fail a guardrail that 48 seeds would pass.
// Crashes and endless games stay absolute: one is a bug at any seed count.
export const PER_EVALUATION_COUNTS = ['stability.referenceStuckRuns'];

export function checkGuardrails(all, guardrails, { seedCount, devSeeds } = {}) {
  const scale = seedCount && devSeeds && seedCount > devSeeds ? devSeeds / seedCount : 1;
  return guardrails.map((g) => {
    let value = getPath(all, g.metric);
    const raw = value;
    if (scale !== 1 && PER_EVALUATION_COUNTS.includes(g.metric) && typeof value === 'number') value = Math.round(value * scale);
    let ok = true;
    if (g.equals !== undefined) ok = value === g.equals;
    if (g.max !== undefined) ok = ok && typeof value === 'number' && value <= g.max;
    if (g.min !== undefined) ok = ok && typeof value === 'number' && value >= g.min;
    return { metric: g.metric, value, ok, rule: g, ...(raw !== value && { raw, perSeeds: devSeeds }) };
  });
}
