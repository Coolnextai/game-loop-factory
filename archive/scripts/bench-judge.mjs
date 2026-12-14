#!/usr/bin/env node
// Judge benchmark: how often does the paired judge decide right, and what does
// a decision cost?
//
//   node scripts/bench-judge.mjs --work <dir> [--truth 1000] [--epochs 3,4,5,6,7]
//        [--limit N] [--out file.json] [--judge judge.json --label name] <project dir> ...
//
// 1. Pairs: every round of every finished loop run in the given project dirs:
//    the baseline's and the candidate's exact params, read from the build
//    manifests in .glf/builds. Rebuilt with the current template code.
// 2. Truth: each version plays `--truth` seeds per tier from a range no other
//    seed set uses (dev, ext, held-out, rating). The loss difference on those
//    is the ground truth; its own noise is estimated by a paired bootstrap.
// 3. Replay: each pair is judged exactly as the loop does (decide(): dev
//    seeds, then more seeds while the verdict is open), once per epoch in
//    `--epochs`: fresh seed batches the original runs never saw.
//    --judge replaces the judge block of every template's eval config (to
//    compare a new judge on the same pairs); --label names its results file.
// Everything is cached under --work, so a second run only does what is new.
import path from 'node:path';
import { promises as fs, existsSync, readFileSync } from 'node:fs';
import { initProject, loadProject } from '../src/project.js';
import { generate } from '../src/generator/index.js';
import { evaluate } from '../src/evaluator/index.js';
import { decide as judgeDecide } from '../src/evaluator/judge.js';
import { runMany } from '../src/evaluator/sandbox.js';
import { probeStructure } from '../src/evaluator/structure.js';
import { computeMetrics, targetGaps, lossOf, checkGuardrails } from '../src/evaluator/metrics.js';
import { readJson, writeJson, hashObject } from '../src/core/util.js';
import { setLogLevel } from '../src/core/log.js';

setLogLevel('error');
const TRUTH_SEED_BASE = 20000000; // dev/ext < 2e6 for any sane epoch, rating 5e7..1e8, held-out >= 1e8
const TEMPLATES = ['spark-courier', 'shadow-heist'];

function parseArgs(argv) {
  const a = { _: [], truth: 1000, epochs: '3,4,5,6,7', limit: Infinity };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k.startsWith('--')) a[k.slice(2)] = argv[++i];
    else a._.push(k);
  }
  a.truth = Number(a.truth);
  a.limit = Number(a.limit);
  a.epochs = String(a.epochs).split(',').map(Number);
  return a;
}

const args = parseArgs(process.argv.slice(2));
if (!args.work || !args._.length) {
  console.error('usage: bench-judge.mjs --work <dir> [--truth N] [--epochs 3,4,5] [--limit N] [--out file] <project dir> ...');
  process.exit(2);
}
const work = path.resolve(args.work);
const say = (...m) => console.error(`[bench ${new Date().toISOString().slice(11, 19)}]`, ...m);

// ---------------------------------------------------------------- projects
const projects = {};
for (const tpl of TEMPLATES) {
  const dir = path.join(work, 'projects', tpl);
  if (!existsSync(path.join(dir, 'brief.md'))) await initProject(dir, tpl);
  projects[tpl] = await loadProject(dir);
  if (args.judge) projects[tpl].evalConfig.judge = await readJson(path.resolve(args.judge));
}
const schemaKeys = Object.fromEntries(TEMPLATES.map((t) => [t, Object.keys(projects[t].schema.params).sort().join(',')]));

function templateOf(params) {
  const keys = Object.keys(params).sort().join(',');
  return TEMPLATES.find((t) => schemaKeys[t] === keys) || null;
}

function inRange(tpl, params) {
  return Object.entries(params).every(([k, v]) => {
    const s = projects[tpl].schema.params[k];
    return s && v >= s.min && v <= s.max;
  });
}

// ---------------------------------------------------------------- pairs
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const pairs = new Map(); // id -> pair
const skipped = { noBuild: 0, otherTemplate: 0, outOfRange: 0, noDecision: 0 };
const runsSeen = [];
for (const projDir of args._.map((d) => path.resolve(d))) {
  const runsDir = path.join(projDir, '.glf', 'runs');
  if (!existsSync(runsDir)) continue;
  const builds = path.join(projDir, '.glf', 'builds');
  const paramsOf = (id) => {
    const f = path.join(builds, id, 'params.json');
    return id && existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
  };
  for (const run of (await fs.readdir(runsDir)).sort()) {
    const dir = path.join(runsDir, run);
    if (!existsSync(path.join(dir, 'summary.json')) || !existsSync(path.join(dir, 'iterations.jsonl'))) continue;
    const runInfo = await readJson(path.join(dir, 'run.json'));
    const summary = await readJson(path.join(dir, 'summary.json'));
    const tpl = summary.initial?.params ? templateOf(summary.initial.params) : null;
    const sameConfig = tpl ? sameJson(runInfo.evalConfig, projects[tpl].evalConfig) : false;
    const source = `${path.basename(path.dirname(projDir))}/${path.basename(projDir)}/${run}`;
    runsSeen.push({ source, tpl, sameConfig, improver: runInfo.improver, summary: { dev: summary.final?.dev, heldout: summary.final?.heldout } });
    const lines = readFileSync(path.join(dir, 'iterations.jsonl'), 'utf8').trim().split('\n').filter(Boolean);
    for (const line of lines) {
      const r = JSON.parse(line);
      if (!r.decision || r.error || !r.candidate?.ok) { skipped.noDecision++; continue; }
      const base = paramsOf(r.baseline);
      const cand = paramsOf(r.candidate.id);
      if (!base || !cand) { skipped.noBuild++; continue; }
      const t = templateOf(base);
      if (!t || templateOf(cand) !== t) { skipped.otherTemplate++; continue; }
      if (!inRange(t, base) || !inRange(t, cand)) { skipped.outOfRange++; continue; }
      const id = hashObject({ t, base, cand }).slice(0, 16);
      if (!pairs.has(id)) pairs.set(id, { id, tpl: t, base, cand, sources: [] });
      pairs.get(id).sources.push({ source, iteration: r.iteration, accept: !!r.decision.accept, stage: r.decision.stage ?? 1, sameConfig });
    }
  }
}
let pairList = [...pairs.values()].filter((p) => !sameJson(p.base, p.cand));
say(`${pairList.length} distinct pairs from ${runsSeen.length} runs (${TEMPLATES.map((t) => `${t} ${pairList.filter((p) => p.tpl === t).length}`).join(', ')}; skipped: ${JSON.stringify(skipped)})`);
await fs.mkdir(work, { recursive: true });
await writeJson(path.join(work, 'pairs.json'), pairList.map(({ id, tpl, base, cand }) => ({ id, tpl, base, cand })));
if (Number.isFinite(args.limit)) pairList = pairList.slice(0, args.limit);

// ---------------------------------------------------------------- builds
const builds = new Map(); // tpl|paramsHash -> candidate
async function build(tpl, params) {
  const k = `${tpl}|${hashObject(params)}`;
  if (!builds.has(k)) builds.set(k, await generate({ project: projects[tpl], params, origin: { by: 'bench' } }));
  return builds.get(k);
}

// ---------------------------------------------------------------- truth
const COMPACT = ['seed', 'tier', 'status', 'endReason', 'ticks', 'timeLimitTicks', 'hpLost', 'collected', 'stuck', 'pressureShare', 'enemyActiveShare', 'invulnShare', 'chaseStarts', 'msPerTick', 'crash'];
async function truthRuns(tpl, cand) {
  const file = path.join(work, 'truth', tpl, `${cand.key}-${args.truth}.json`);
  if (existsSync(file)) return readJson(file);
  const cfg = projects[tpl].evalConfig;
  // in batches the size of one dev evaluation: the sandbox timeout applies to
  // a whole worker process, so one huge batch would time out as "crashes"
  const results = [];
  const batch = cfg.seeds.dev;
  for (let from = 1; from <= args.truth; from += batch) {
    const runs = [];
    for (let i = from; i < Math.min(from + batch, args.truth + 1); i++) for (const tier of cfg.tiers) runs.push({ seed: TRUTH_SEED_BASE + i, tier });
    const out = await runMany({ params: cand.params, level: cand.level, stuckTicks: 300 }, runs,
      { gameDir: cand.dir, workers: cfg.sandbox?.workers, timeoutMs: cfg.sandbox?.runTimeoutMs ?? 20000 });
    results.push(...out.results);
  }
  const crashes = results.filter((r) => r.crash);
  if (crashes.length) say(`warning: ${crashes.length} crashed truth games for ${cand.id}: ${crashes[0].crash}`);
  const compact = results.map((r) => Object.fromEntries(COMPACT.filter((f) => r[f] !== undefined).map((f) => [f, r[f]])));
  await fs.mkdir(path.dirname(file), { recursive: true });
  await writeJson(file, compact);
  return compact;
}

// the same report the evaluator builds, from any set of runs. With `scaleTo`
// (a seed count), the count-type stability metrics (crashes, stuck runs, ...)
// are scaled to what one evaluation of that many seeds would expect: "no stuck
// run" on 1000 seeds is a much stricter test than on 48.
function reportOf(tpl, cand, runs, { scaleTo } = {}) {
  const cfg = projects[tpl].evalConfig;
  const metrics = computeMetrics(runs, cfg.tiers);
  if (scaleTo) {
    const seeds = new Set(runs.map((r) => r.seed)).size;
    for (const k of ['crashes', 'noTermination', 'referenceStuckRuns']) metrics.stability[k] = Math.round((metrics.stability[k] * scaleTo) / seeds);
  }
  const structure = probeStructure(cand.level, cand.params, cfg.structure);
  metrics.structure = { allReachable: structure.allReachable, tourTimeRatio: Math.round(structure.tourTimeRatio * 1000) / 1000 };
  metrics.stability.selfTestsFailed = cand.selfCheck?.selfTestsFailed ?? 0;
  const gaps = targetGaps(metrics, cfg.targets);
  const guardrails = checkGuardrails(metrics, cfg.guardrails);
  return { metrics, gaps, loss: lossOf(gaps), guardrails, guardrailsOk: guardrails.every((g) => g.ok) };
}

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// loss difference base - cand on the truth seeds, and its bootstrap s.e.
function truthDelta(tpl, bc, cc, bRuns, cRuns, B = 200) {
  const group = (runs) => { const m = new Map(); for (const r of runs) { if (!m.has(r.seed)) m.set(r.seed, []); m.get(r.seed).push(r); } return m; };
  const gb = group(bRuns);
  const gc = group(cRuns);
  const seeds = [...gb.keys()].filter((s) => gc.has(s));
  const delta = reportOf(tpl, bc, bRuns).loss - reportOf(tpl, cc, cRuns).loss;
  const r = rng(seeds.length * 7919);
  const ds = [];
  for (let i = 0; i < B; i++) {
    const pb = [];
    const pc = [];
    for (let j = 0; j < seeds.length; j++) { const s = seeds[Math.floor(r() * seeds.length)]; pb.push(...gb.get(s)); pc.push(...gc.get(s)); }
    ds.push(reportOf(tpl, bc, pb).loss - reportOf(tpl, cc, pc).loss);
  }
  const mean = ds.reduce((a, b) => a + b, 0) / ds.length;
  const se = Math.sqrt(ds.reduce((a, b) => a + (b - mean) ** 2, 0) / (ds.length - 1));
  return { delta, se };
}

// ---------------------------------------------------------------- replay
async function evalOn(tpl, cand, seedSet) {
  const p = projects[tpl];
  return evaluate({ candidate: cand, evalConfig: p.evalConfig, seedSet, secret: p.secret, cacheDir: path.join(work, 'evals', tpl) });
}

async function decide(tpl, bc, cc, epoch) {
  const cfg = projects[tpl].evalConfig;
  const devSet = `dev@${epoch}`;
  const [bDev, cDev] = [await evalOn(tpl, bc, devSet), await evalOn(tpl, cc, devSet)];
  const seen = { cand: [], base: [] };
  const on = async (c, set) => { const r = await evalOn(tpl, c, set); seen[c === bc ? 'base' : 'cand'].push(r); return r; };
  const d = await judgeDecide({ base: bc, cand: cc, baseReport: bDev, candReport: cDev, evalOn: on, evalConfig: cfg, epoch });
  const tiers = cfg.tiers.length;
  // the baseline's dev games are shared by every proposal against it; its
  // extra seeds are too, within one epoch, but count them separately
  const games = (cDev.seedCount + seen.cand.reduce((a, r) => a + r.seedCount, 0)) * tiers;
  const baseExtGames = seen.base.reduce((a, r) => a + r.seedCount, 0) * tiers;
  const ms = cDev.durationMs + seen.cand.reduce((a, r) => a + r.durationMs, 0);
  return { epoch, accept: !!d.accept, stage: d.stage ?? 1, seeds: d.seedCount, stopped: d.stopped ?? null, pImprove: d.pImprove ?? null, guardrailReject: !!d.guardrailFailures?.length, devLossDelta: bDev.loss - cDev.loss, games, baseExtGames, ms };
}

// ---------------------------------------------------------------- main
const resultsFile = path.join(work, `results-${args.truth}${args.label ? `-${args.label}` : ''}.jsonl`);
const done = new Map();
if (existsSync(resultsFile)) for (const l of readFileSync(resultsFile, 'utf8').trim().split('\n').filter(Boolean)) { const r = JSON.parse(l); done.set(r.id, r); }

const t0 = Date.now();
let n = 0;
for (const p of pairList) {
  n++;
  const prev = done.get(p.id);
  const need = args.epochs.filter((e) => !prev?.decisions?.some((d) => d.epoch === e));
  if (prev && !need.length) continue;
  const bc = await build(p.tpl, p.base);
  const cc = await build(p.tpl, p.cand);
  if (!bc.ok || !cc.ok) { say(`skip ${p.id}: self-check failed`); continue; }
  const [bRuns, cRuns] = [await truthRuns(p.tpl, bc), await truthRuns(p.tpl, cc)];
  const truth = prev?.truth || truthDelta(p.tpl, bc, cc, bRuns, cRuns);
  const dev = projects[p.tpl].evalConfig.seeds.dev;
  const ct = reportOf(p.tpl, cc, cRuns, { scaleTo: dev });
  const bt = reportOf(p.tpl, bc, bRuns, { scaleTo: dev });
  const ctStrict = reportOf(p.tpl, cc, cRuns);
  const decisions = [...(prev?.decisions || [])];
  for (const e of need) decisions.push(await decide(p.tpl, bc, cc, e));
  const rec = {
    id: p.id, tpl: p.tpl, sources: p.sources,
    changes: Object.fromEntries(Object.entries(p.cand).filter(([k, v]) => p.base[k] !== v)),
    truth: { ...truth, baseLoss: bt.loss, candLoss: ct.loss, candGuardrailsOk: ct.guardrailsOk, baseGuardrailsOk: bt.guardrailsOk, candGuardrailFailures: ct.guardrails.filter((g) => !g.ok).map((g) => g.metric), candStrictFailures: ctStrict.guardrails.filter((g) => !g.ok).map((g) => `${g.metric}=${g.value}`) },
    decisions,
  };
  await fs.appendFile(resultsFile, `${JSON.stringify(rec)}\n`);
  done.set(p.id, rec);
  if (n % 10 === 0) say(`${n}/${pairList.length} pairs, ${Math.round((Date.now() - t0) / 1000)} s`);
}

// ---------------------------------------------------------------- summary
const cfgOf = (tpl) => projects[tpl].evalConfig.judge;
function classify(rec) {
  const { delta, se, candGuardrailsOk } = rec.truth;
  const minImp = cfgOf(rec.tpl).minImprovement;
  if (!candGuardrailsOk) return 'breaksGuardrail';
  if (delta <= 0) return 'notBetter';
  if (delta < minImp) return 'tiny';
  if (delta >= 2 * minImp && delta - 2 * se > minImp) return 'clearlyBetter';
  return 'better';
}

const recs = pairList.map((p) => done.get(p.id)).filter(Boolean);
function summarize(list) {
  const ds = list.flatMap((r) => r.decisions.map((d) => ({ ...d, cls: classify(r), rec: r })));
  const by = (cls) => ds.filter((d) => d.cls === cls);
  const rate = (xs, f) => (xs.length ? xs.filter(f).length / xs.length : null);
  const bad = (d) => d.cls === 'notBetter' || d.cls === 'breaksGuardrail';
  const accepted = ds.filter((d) => d.accept);
  return {
    pairs: list.length,
    decisions: ds.length,
    truthClasses: Object.fromEntries(['breaksGuardrail', 'notBetter', 'tiny', 'better', 'clearlyBetter'].map((c) => [c, list.filter((r) => classify(r) === c).length])),
    truthNoise: { medianSe: median(list.map((r) => r.truth.se)), ambiguous: rate(list, (r) => Math.abs(r.truth.delta) < 2 * r.truth.se) },
    acceptRate: rate(ds, (d) => d.accept),
    falseAccept: {
      perDecisionWhenNotBetter: rate(ds.filter(bad), (d) => d.accept),
      notBetterDecisions: ds.filter(bad).length,
      shareOfAccepts: rate(accepted, bad),
      acceptsBreakingGuardrailAtTruth: accepted.filter((d) => d.cls === 'breaksGuardrail').length,
      acceptsTiny: rate(accepted, (d) => d.cls === 'tiny'),
      perDecisionWhenClearlyWorse: rate(ds.filter((d) => d.rec.truth.delta + 2 * d.rec.truth.se < 0), (d) => d.accept),
      clearlyWorseDecisions: ds.filter((d) => d.rec.truth.delta + 2 * d.rec.truth.se < 0).length,
    },
    strictGuardrails: { pairsFailingStrictOnly: list.filter((r) => r.truth.candGuardrailsOk && r.truth.candStrictFailures?.length).length },
    falseReject: { clearlyBetterRejected: rate(by('clearlyBetter'), (d) => !d.accept), clearlyBetterDecisions: by('clearlyBetter').length, betterRejected: rate([...by('better'), ...by('clearlyBetter')], (d) => !d.accept) },
    whyClearlyBetterRejected: (() => {
      const out = {};
      const minImp = list.length ? cfgOf(list[0].tpl).minImprovement : 0;
      for (const d of by('clearlyBetter').filter((x) => !x.accept)) {
        if (d.stopped) { const k = `${d.stopped}@${d.seeds}`; out[k] = (out[k] || 0) + 1; continue; }
        const why = d.guardrailReject ? 'devGuardrailTripped' : d.devLossDelta <= 0 ? 'devShowedNoGain'
          : d.stage === 1 && d.devLossDelta < minImp ? 'gainBelowMinImprovement' : d.stage === 1 ? 'pTooLowForStage2' : 'stage2BelowConfidence';
        out[why] = (out[why] || 0) + 1;
      }
      return out;
    })(),
    acceptedByTrueGain: Object.fromEntries([[0.02, 0.1], [0.1, 0.2], [0.2, 0.4], [0.4, 1], [1, Infinity]].map(([lo, hi]) => {
      const xs = ds.filter((d) => d.rec.truth.candGuardrailsOk && d.rec.truth.delta >= lo && d.rec.truth.delta < hi);
      return [`${lo}-${hi}`, { decisions: xs.length, accepted: rate(xs, (d) => d.accept) }];
    })),
    verdictFlipsAcrossSeedBatches: rate(list, (r) => new Set(r.decisions.map((d) => d.accept)).size > 1),
    devGuardrailFalseAlarms: rate(ds.filter((d) => d.rec.truth.candGuardrailsOk), (d) => d.guardrailReject),
    closeCalls: (() => {
      const xs = ds.filter((d) => d.cls === 'notBetter' && d.rec.truth.delta > -0.05);
      return { decisions: xs.length, accepted: xs.filter((d) => d.accept).length, maxP: Math.max(0, ...xs.map((d) => d.pImprove || 0)) };
    })(),
    cost: {
      stage2Rate: rate(ds, (d) => d.stage === 2),
      moreSeedsRate: rate(ds, (d) => d.stage > 1),
      seedsPerDecision: ds.reduce((a, d) => a + (d.seeds ?? 0), 0) / (ds.length || 1),
      candidateEvalSecondsMedian: median(ds.filter((d) => d.ms !== undefined).map((d) => d.ms / 1000)),
      candidateEvalSecondsP90: (() => { const xs = ds.filter((d) => d.ms !== undefined).map((d) => d.ms / 1000).sort((a, b) => a - b); return xs.length ? xs[Math.floor(xs.length * 0.9)] : null; })(),
      candidateGamesPerDecision: ds.reduce((a, d) => a + d.games, 0) / (ds.length || 1),
      withBaselineExtGames: ds.reduce((a, d) => a + d.games + d.baseExtGames, 0) / (ds.length || 1),
    },
  };
}
function median(xs) { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; }

// per run: replay each original run's sequence of proposals, one epoch at a time
function perRun(list) {
  const bySource = new Map();
  for (const r of list) for (const s of r.sources) {
    const key = s.source;
    if (!bySource.has(key)) bySource.set(key, []);
    bySource.get(key).push(r);
  }
  let runs = 0;
  let flagged = 0;
  for (const [, rs] of bySource) for (const e of args.epochs) {
    runs++;
    if (rs.some((r) => { const d = r.decisions.find((x) => x.epoch === e); const c = classify(r); return d?.accept && (c === 'notBetter' || c === 'breaksGuardrail'); })) flagged++;
  }
  return { runReplays: runs, withAnyFalseAccept: flagged, rate: runs ? flagged / runs : null, runs: bySource.size };
}

// what the original runs decided, where they used today's eval config
function historical(list) {
  const out = { decisions: 0, accepts: 0, acceptsNotBetter: 0, acceptsBreakingGuardrail: 0, clearlyBetterRejected: 0, clearlyBetter: 0 };
  for (const r of list) for (const s of r.sources.filter((x) => x.sameConfig)) {
    const c = classify(r);
    out.decisions++;
    if (s.accept) { out.accepts++; if (c === 'notBetter') out.acceptsNotBetter++; if (c === 'breaksGuardrail') out.acceptsBreakingGuardrail++; }
    if (c === 'clearlyBetter') { out.clearlyBetter++; if (!s.accept) out.clearlyBetterRejected++; }
  }
  return out;
}

// dev vs held-out at the end of each run: same number of targets met?
function heldoutAgreement() {
  const rows = runsSeen.filter((r) => r.summary.dev?.targets && r.summary.heldout?.targets).map((r) => ({
    source: r.source, tpl: r.tpl, dev: r.summary.dev.targets.filter((t) => t.met).length, heldout: r.summary.heldout.targets.filter((t) => t.met).length, of: r.summary.dev.targets.length,
  }));
  return { runs: rows.length, mismatched: rows.filter((r) => r.dev !== r.heldout).length, rows: rows.filter((r) => r.dev !== r.heldout) };
}

const summary = {
  date: new Date().toISOString().slice(0, 10),
  truthSeeds: args.truth,
  epochs: args.epochs,
  label: args.label || null,
  judge: Object.fromEntries(TEMPLATES.map((t) => [t, projects[t].evalConfig.judge])),
  seeds: Object.fromEntries(TEMPLATES.map((t) => [t, projects[t].evalConfig.seeds])),
  skipped,
  overall: summarize(recs),
  byTemplate: Object.fromEntries(TEMPLATES.map((t) => [t, summarize(recs.filter((r) => r.tpl === t))])),
  perRun: perRun(recs),
  historical: historical(recs),
  heldoutAgreement: heldoutAgreement(),
  minutes: Math.round((Date.now() - t0) / 600) / 100,
};
if (args.out) await writeJson(path.resolve(args.out), summary);
console.log(JSON.stringify(summary, null, 2));
