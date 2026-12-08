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

export function checkGuardrails(all, guardrails) {
  return guardrails.map((g) => {
    const value = getPath(all, g.metric);
    let ok = true;
    if (g.equals !== undefined) ok = value === g.equals;
    if (g.max !== undefined) ok = ok && typeof value === 'number' && value <= g.max;
    if (g.min !== undefined) ok = ok && typeof value === 'number' && value >= g.min;
    return { metric: g.metric, value, ok, rule: g };
  });
}
