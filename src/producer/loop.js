// The producer loop: improver -> generator -> evaluator -> judge -> commit.
// It schedules and records; it never scores (evaluator) and never decides
// what to change (improver).
import { promises as fs, existsSync } from 'node:fs';
import path from 'node:path';
import { newId, writeJson, appendJsonl, readJson, readJsonl, getPath, round, GlfError } from '../core/util.js';
import { log } from '../core/log.js';
import { changesText, verdictText, stopText } from '../core/labels.js';
import * as git from '../core/git.js';
import { generate, readSources } from '../generator/index.js';
import { evaluate, evaluatorFingerprint, publicView, combineReports } from '../evaluator/index.js';
import { judge } from '../evaluator/judge.js';
import { createRuleImprover } from '../improver/rule.js';
import { createLlmImprover } from '../improver/llm.js';
import { createProvider } from '../providers/index.js';
import { briefForImprover } from '../project.js';
import { createBudget } from './budget.js';
import { rateCandidate, loadQuestionnaire, panelView, panelDelta } from '../rating/index.js';

// ------------------------------------------------------------ run lock

async function acquireLock(glfDir) {
  const file = path.join(glfDir, 'loop.lock');
  if (existsSync(file)) {
    const { pid } = await readJson(file);
    let alive = false;
    try { process.kill(pid, 0); alive = true; } catch { alive = false; }
    if (alive && pid !== process.pid) throw new GlfError('LOCKED', `another glf loop (pid ${pid}) is running on this project`);
  }
  await writeJson(file, { pid: process.pid, since: new Date().toISOString() });
  return () => fs.rm(file, { force: true });
}

// ------------------------------------------------------------ helpers

function scorePredictions(predictions, before, after) {
  let correct = 0;
  let total = 0;
  for (const p of predictions || []) {
    const a = getPath(before.metrics, p.metric);
    const b = getPath(after.metrics, p.metric);
    if (typeof a !== 'number' || typeof b !== 'number') continue;
    const d = b - a;
    const actual = d > 0.02 ? 'up' : d < -0.02 ? 'down' : 'same';
    total++;
    if (actual === p.direction) correct++;
  }
  return { correct, total };
}

function nextVersionNumber(root) {
  const nums = git.listTags(root).map((t) => Number(t.split('/v')[1])).filter(Number.isFinite);
  return nums.length ? Math.max(...nums) + 1 : 1;
}

async function commitAccepted(project, cand, decision, iteration, runId, prevLoss, newLoss) {
  const n = nextVersionNumber(project.root);
  await writeJson(path.join(project.root, 'params.json'), cand.params);
  const record = {
    version: n,
    candidate: cand.id,
    key: cand.key,
    runId,
    iteration,
    decision: { reason: decision.reason, pImprove: round(decision.pImprove), improvement: round(decision.improvement) },
    lossBefore: round(prevLoss),
    lossAfter: round(newLoss), // both on the dev seeds; decision.improvement may come from more seeds (stage 2)
    params: cand.params,
    manifest: cand.manifest,
  };
  await writeJson(path.join(project.root, 'history', `v${String(n).padStart(3, '0')}-${cand.id}.json`), record);
  if (git.isRepo(project.root)) {
    git.commitAll(project.root, `glf: accept ${cand.id} as v${n} (${decision.reason})`, ['params.json', 'history']);
    git.tag(project.root, `glf/v${n}`, decision.reason);
  }
  return n;
}

function atBound(schema, before, after) {
  return Object.entries(after)
    .filter(([k, v]) => schema.params[k] && v !== before[k] && (v === schema.params[k].min || v === schema.params[k].max))
    .map(([k, v]) => ({ param: k, value: v, bound: v === schema.params[k].max ? 'max' : 'min' }));
}

// ------------------------------------------------------------ cost

async function readBalance(provider, { failFast = false } = {}) {
  if (!provider?.balance) return null;
  try {
    return await provider.balance();
  } catch (e) {
    if (failFast && e.fatal) throw new GlfError('PROVIDER', e.message);
    log.warn(`[glf] could not read ${provider.name} balance: ${e.message}`);
    return null;
  }
}

async function costSummary(budget, provider, before) {
  const out = { amount: round(budget.spent, 4), currency: budget.currency, allTime: round(budget.allTime, 4) };
  if (before) {
    const after = await readBalance(provider);
    out.balance = { before: before.total, after: after?.total ?? null, currency: before.currency };
    // The provider may post deductions with a delay; a delta of 0 right after
    // a run does not mean the calls were free.
    if (after && Number.isFinite(after.total)) out.balance.delta = round(before.total - after.total, 4);
  }
  return out;
}

// ------------------------------------------------------------ main loop

export async function runLoop(project, opts = {}) {
  const {
    iterations = 20,
    minutes = 30,
    budget: budgetAmount = opts.budgetUsd ?? Infinity, // in the provider's currency
    improver: improverKind = 'rule',
    provider: providerName = 'anthropic',
    providerOptions = {},
    providerInstance = null,
    browser = false,
    browserCheck = null,
    allowDirty = false,
    rate = 0, // AI raters per build, rating the initial and final versions (0 = off)
    raterProvider = null,
  } = opts;

  if (git.isRepo(project.root) && !allowDirty) {
    const dirty = git.dirtyFiles(project.root);
    if (dirty.length) {
      throw new GlfError('DIRTY', `uncommitted changes (${dirty.slice(0, 5).join(', ')}). Run "glf baseline" to accept your manual edits first, or commit them.`);
    }
  }

  const releaseLock = await acquireLock(project.glfDir);
  const runId = newId('run');
  const runDir = path.join(project.glfDir, 'runs', runId);
  const iterFile = path.join(runDir, 'iterations.jsonl');
  const evalCache = path.join(project.glfDir, 'evals');
  let stopRequested = false;
  const onSigint = () => { stopRequested = true; log.warn('\n[glf] 收到停止请求：做完这一轮就停，报告照常生成…'); };
  process.once('SIGINT', onSigint);

  try {
    const fingerprint = await evaluatorFingerprint(project.evalConfig);
    const provider = improverKind === 'llm' ? (providerInstance || createProvider(providerName, providerOptions)) : null;
    const rater = rate > 0 ? (raterProvider || provider || createProvider(providerName, providerOptions)) : null;
    const questionnaire = rater ? await loadQuestionnaire(project) : null;
    const billing = provider || rater;
    // Real account balance before the run (providers that expose it), so the
    // ledger can be reconciled with what the provider actually deducted. A bad
    // key fails here, before any work.
    const balanceBefore = await readBalance(billing, { failFast: true });
    const currency = billing?.currency ?? 'USD';
    const budget = await createBudget({
      glfDir: project.glfDir, maxCost: budgetAmount, currency, firstCallEstimate: billing?.typicalCallCost ?? 0.25,
      maxMinutes: minutes, maxIterations: iterations, runId,
    });
    const improver = improverKind === 'llm'
      ? createLlmImprover({ provider, schema: project.schema, locks: project.locks, brief: briefForImprover(project.brief), gameMd: project.gameMd })
      : createRuleImprover({ schema: project.schema, locks: project.locks });

    const baseFiles = await readSources(project.gameDir);
    const baselineRef = { params: project.params, files: baseFiles };
    let base = await generate({ project, params: project.params, origin: { by: 'human', note: 'current project state' } });
    if (!base.ok) {
      throw new GlfError('BASELINE_BROKEN', `current version fails its self-check: ${base.selfCheck.checks.filter((c) => !c.pass).map((c) => c.detail || c.name).join('; ')}`);
    }
    // Dev seeds rotate every seeds.rotateEvery rounds (epoch 0 = "dev"), so a
    // run cannot keep tuning to one fixed batch of games.
    let epoch = 0;
    const devSet = () => (epoch ? `dev@${epoch}` : 'dev');
    const rotateEvery = project.evalConfig.seeds.rotateEvery || 0;
    const evalOn = (candidate, seedSet) => evaluate({ candidate, evalConfig: project.evalConfig, seedSet, secret: project.secret, cacheDir: evalCache, expectFingerprint: fingerprint });
    let baseReport = await evalOn(base, devSet());
    const initial = { candidate: base, report: baseReport };

    await writeJson(path.join(runDir, 'run.json'), {
      runId,
      startedAt: new Date().toISOString(),
      project: project.root,
      improver: improver.name,
      evaluatorFingerprint: fingerprint,
      evalConfig: project.evalConfig,
      provider: provider ? { name: provider.name, model: provider.model, currency } : null,
      limits: { iterations, minutes, budget: Number.isFinite(budgetAmount) ? budgetAmount : null, currency },
      baseline: { id: base.id, loss: baseReport.loss },
    });
    log.info(`[glf] 开始 ${runId}：改进器 ${improver.name}，起点差距 ${baseReport.loss.toFixed(3)}（0 表示目标全部达成）`);
    log.debug(`[glf] evaluator=${fingerprint} baseline=${base.id}`);

    const history = [];
    let stopReason = null;
    let consecutiveErrors = 0;
    let params = { ...project.params };

    for (let i = 1; ; i++) {
      if (stopRequested) { stopReason = 'stopped by user'; break; }
      if (baseReport.loss === 0) { stopReason = 'all targets met'; break; }
      // The judge never accepts a gain smaller than minImprovement, so a
      // remaining loss below it cannot be closed: stop instead of burning rounds.
      const resolution = project.evalConfig.judge?.minImprovement ?? 0;
      if (baseReport.loss < resolution) {
        stopReason = `targets met within judge resolution (loss ${round(baseReport.loss)} < minImprovement ${resolution})`;
        break;
      }
      stopReason = budget.stopReason({ paidCall: !!provider });
      if (stopReason) break;
      budget.countIteration();
      const t0 = Date.now();
      if (rotateEvery && i > 1 && (i - 1) % rotateEvery === 0) {
        epoch++;
        baseReport = await evalOn(base, devSet());
        log.info(`[glf] 换一批开发种子（第 ${epoch + 1} 批，免得只对一批局面调参）：当前版本在新种子上的差距 ${baseReport.loss.toFixed(3)}`);
      }
      const rec = { iteration: i, startedAt: new Date().toISOString(), baseline: base.id, seedSet: devSet(), lossBefore: baseReport.loss };

      // 1. improver (sees only the public view)
      let proposal;
      try {
        proposal = await improver.propose({ params, publicReport: publicView(baseReport), history });
        consecutiveErrors = 0;
      } catch (e) {
        consecutiveErrors++;
        rec.error = `improver: ${e.message}`;
        if (e.usage) await budget.record({ worker: 'improver', model: provider?.model, kind: 'llm', failed: true, ...e.usage });
        await appendJsonl(iterFile, rec);
        log.warn(`[${i}] 改进器出错：${e.message}`);
        if (e.fatal) { stopReason = `improver: ${e.message}`; break; }
        if (consecutiveErrors >= 3) { stopReason = 'improver failed 3 times in a row (circuit breaker)'; break; }
        continue;
      }
      if (proposal?.usage) {
        await budget.record({ worker: 'improver', model: provider?.model, kind: 'llm', ...proposal.usage });
      }
      if (!proposal || Object.keys(proposal.changes).length === 0) {
        if (proposal?.violations?.length) {
          rec.proposal = proposal;
          rec.error = `improver proposal invalid: ${proposal.violations.join('; ')}`;
          await appendJsonl(iterFile, rec);
          history.push({ iteration: i, changes: {}, accepted: false, reason: rec.error });
          continue;
        }
        stopReason = 'improver has nothing left to try (converged)';
        break;
      }
      rec.proposal = proposal;
      const candParams = { ...params, ...proposal.changes };

      // 2. generator (contract self-check only)
      const cand = await generate({ project, params: candParams, baseline: baselineRef, parentKey: base.key, origin: { by: 'improver', worker: proposal.worker } });
      rec.candidate = { id: cand.id, cacheHit: cand.cacheHit, ok: cand.ok };
      if (!cand.ok) {
        rec.decision = { accept: false, reason: `self-check failed: ${cand.selfCheck.checks.filter((c) => !c.pass).map((c) => c.detail || c.name).join('; ')}` };
      } else {
        // 3. evaluator (frozen; fingerprint re-checked) + 4. judge
        const report = await evalOn(cand, devSet());
        let decision = judge(baseReport, report, project.evalConfig);
        if (decision.inconclusive) {
          // Settle it on extra seeds for both sides, judged at the stricter stage-2 bar.
          const ext = `ext@${epoch}`;
          const [baseExt, candExt] = [await evalOn(base, ext), await evalOn(cand, ext)];
          const stage1 = { pImprove: round(decision.pImprove), reason: decision.reason };
          decision = judge(combineReports(baseReport, baseExt, project.evalConfig), combineReports(report, candExt, project.evalConfig), project.evalConfig, { stage: 2 });
          decision.stage1 = stage1;
        }
        rec.lossAfter = report.loss;
        rec.evalMs = report.durationMs;
        rec.decision = decision;
        rec.predictionScore = scorePredictions(proposal.predictions, baseReport, report);
        rec.targetsAfter = report.targets.map((t) => ({ metric: t.metric, value: round(t.value), met: t.met }));
        rec.guardrailsBroken = report.guardrails.filter((g) => !g.ok).map((g) => ({ metric: g.metric, value: typeof g.value === 'number' ? round(g.value) : g.value }));
        if (decision.accept) {
          rec.version = await commitAccepted(project, cand, decision, i, runId, baseReport.loss, report.loss);
          base = cand;
          baseReport = report;
          params = candParams;
          baselineRef.params = candParams;
        }
      }
      improver.feedback({ accepted: !!rec.decision?.accept, lossBefore: rec.lossBefore, lossAfter: rec.lossAfter });
      history.push({
        iteration: i, changes: proposal.changes, accepted: !!rec.decision?.accept, reason: rec.decision?.reason,
        outcome: rec.targetsAfter ? { loss: round(rec.lossAfter), targets: rec.targetsAfter, guardrailsBroken: rec.guardrailsBroken } : null, // aggregates only
      });
      rec.durationMs = Date.now() - t0;
      await appendJsonl(iterFile, rec);
      log.info(`[${i}] ${changesText(proposal.changes, project.schema, project.tickRate)} → ${verdictText(rec, { schema: project.schema, evalConfig: project.evalConfig })}`);
    }

    const initialDev = epoch === 0 ? initial.report : await evalOn(initial.candidate, devSet());
    // held-out check: did improvements on dev seeds generalise?
    const heldoutInitial = await evaluate({ candidate: initial.candidate, evalConfig: project.evalConfig, seedSet: 'heldout', secret: project.secret, cacheDir: evalCache, expectFingerprint: fingerprint });
    const heldoutFinal = base.id === initial.candidate.id ? heldoutInitial
      : await evaluate({ candidate: base, evalConfig: project.evalConfig, seedSet: 'heldout', secret: project.secret, cacheDir: evalCache, expectFingerprint: fingerprint });

    // Playtest panel (AI raters now, human testers later): rate the initial and
    // final versions with the same questionnaire. Recorded and reported, not judged.
    let ratings = null;
    if (rater) {
      const panel = {};
      const onUsage = (u, model) => budget.record({ worker: 'rater', model, kind: 'llm', ...u });
      const builds = base.id === initial.candidate.id ? [['initial', initial.candidate]] : [['initial', initial.candidate], ['final', base]];
      try {
        for (const [role, cand] of builds) {
          if (Number.isFinite(budgetAmount) && budget.spent + rate * budget.estimateNext() > budgetAmount) {
            panel.skipped = `budget: rating the ${role} version would exceed it`;
            break;
          }
          const { records, errors } = await rateCandidate({ project, candidate: cand, provider: rater, raters: rate, questionnaire, onUsage, context: { runId, role } });
          panel[role] = { ...panelView(records, questionnaire), errors: errors.length ? errors : undefined, notes: records.map((r) => r.notes) };
        }
      } catch (e) {
        panel.error = e.message;
        log.warn(`[glf] rating failed: ${e.message}`);
      }
      if (base.id === initial.candidate.id && panel.initial) panel.final = panel.initial;
      ratings = { questionnaire: questionnaire.version, rater: `${rater.name}:${rater.model}`, raters: rate, ...panel, delta: panelDelta(panel.initial, panel.final, questionnaire) };
      if (ratings.delta) log.info(`[glf] AI 评分员：最终版本比初始版本 ${Object.entries(ratings.delta).map(([k, v]) => `${questionnaire.questions.find((x) => x.id === k)?.short || k} ${v >= 0 ? '+' : ''}${v}`).join('，')}`);
    }

    let browserResult = null;
    if (browser && browserCheck) {
      try {
        browserResult = await browserCheck(base, { screenshot: path.join(runDir, `final-${base.id}.png`) });
      } catch (e) {
        browserResult = { ok: false, error: e.message };
      }
      log.info(`[glf] 浏览器检查：${browserResult.ok ? '通过' : `失败 ${browserResult.error || ''}`}`);
    }

    const iters = await readJsonl(iterFile);
    const accepted = iters.filter((r) => r.decision?.accept);
    const preds = iters.reduce((a, r) => ({ correct: a.correct + (r.predictionScore?.correct || 0), total: a.total + (r.predictionScore?.total || 0) }), { correct: 0, total: 0 });
    const summary = {
      runId,
      finishedAt: new Date().toISOString(),
      stopReason,
      improver: improver.name,
      evaluatorFingerprint: fingerprint,
      iterations: iters.length,
      accepted: accepted.length,
      // initial and final compared on the same (latest) dev seeds
      initial: { id: initial.candidate.id, params: project.params, dev: publicView(initialDev), heldout: publicView(heldoutInitial) },
      seeds: { epochs: epoch + 1, dev: project.evalConfig.seeds.dev, extension: project.evalConfig.seeds.extension ?? null, heldout: project.evalConfig.seeds.heldout },
      final: { id: base.id, dir: base.dir, params, dev: publicView(baseReport), heldout: publicView(heldoutFinal) },
      // Parameters the run pushed onto a range bound: often a sign of score
      // chasing ("drones stunned as long as allowed"); the report flags them.
      atBound: atBound(project.schema, project.params, params),
      scorecard: {
        acceptanceRate: iters.length ? round(accepted.length / iters.length) : 0,
        predictionAccuracy: preds.total ? round(preds.correct / preds.total) : null,
        predictions: preds.total,
      },
      ratings,
      cost: await costSummary(budget, billing, balanceBefore),
      minutes: round(budget.minutes, 2),
      browser: browserResult,
      overfitWarning: heldoutFinal.loss > heldoutInitial.loss + 1e-9 && baseReport.loss < initialDev.loss,
    };
    await writeJson(path.join(runDir, 'summary.json'), summary);
    const remeasured = epoch > 0 ? '（起点按最后一批种子重测）' : '';
    log.info(`[glf] 结束：${stopText(stopReason)}。${iters.length} 轮里接受 ${accepted.length} 个。差距：开发种子 ${initialDev.loss.toFixed(3)} → ${baseReport.loss.toFixed(3)}${remeasured}，留出种子 ${heldoutInitial.loss.toFixed(3)} → ${heldoutFinal.loss.toFixed(3)}`);
    return { runId, runDir, summary };
  } finally {
    process.removeListener('SIGINT', onSigint);
    await releaseLock();
  }
}
