// The scorecard (docs/13 section 7): from jobs (jobs.js) to the numbers the
// bench compares run against run, and how to print and compare them.
import { CLASSES, classInfo, classify } from './classify.js';

const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;
const share = (a, b) => (b ? Math.round((a / b) * 100) / 100 : null);

/**
 * @param {object[]} jobs      from readJobs
 * @param {object} [meta]      { mode: records|replay|run, platform, sources, accept }
 */
export function scorecard(jobs, meta = {}) {
  const counted = jobs.filter((j) => j.outcome === 'ready' || j.outcome === 'failed');
  const sum = (list, f) => list.reduce((s, j) => s + f(j), 0);
  const kind = (k) => {
    const list = counted.filter((j) => j.kind === k);
    return {
      jobs: list.length,
      ready: list.filter((j) => j.outcome === 'ready').length,
      firstPass: list.filter((j) => j.firstPass).length,
      avgMinutes: list.length ? r1(sum(list, (j) => j.seconds) / list.length / 60) : null,
      avgCost: list.length ? r2(sum(list, (j) => j.cost) / list.length) : null,
    };
  };
  const stages = {};
  for (const g of ['design', 'world', 'code']) {
    const list = counted.filter((j) => g in j.first);
    stages[g] = { jobs: list.length, first: list.filter((j) => j.first[g]).length, avgTries: list.length ? r2(sum(list, (j) => j.tries[g]) / list.length) : null };
  }
  // rules tries: whole modules and fixes with edits (patch.js), how long and how much each
  const codeTries = counted.flatMap((j) => j.attempts.filter((a) => a.group === 'code'));
  const tryStats = (list) => ({
    n: list.length,
    avgSeconds: list.length ? r1(sum(list, (a) => a.modelSeconds + a.localSeconds) / list.length) : null,
    avgCost: list.length ? r2(sum(list, (a) => a.cost) / list.length) : null,
  });
  // asked for edits and answered with edits (a whole module given instead counts as one)
  const edits = (a) => (a.mode === 'patch' || a.mode === 'change') && !a.whole;
  const codeKinds = { whole: tryStats(codeTries.filter((a) => !edits(a))), patch: tryStats(codeTries.filter(edits)) };
  const classes = new Map();
  for (const j of counted) {
    for (const r of j.rejections) {
      for (const id of r.classes) {
        const c = classes.get(id) || { id, rejections: 0, jobs: new Set(), wastedSeconds: 0, wastedCost: 0, examples: [] };
        c.rejections++;
        c.jobs.add(j);
        const line = r.problems.find((p) => classify(r.stage, p) === id);
        if (c.examples.length < 3 && line && !c.examples.includes(line.slice(0, 160))) c.examples.push(line.slice(0, 160));
        classes.set(id, c);
      }
    }
    // what a class cost: the answers thrown away for it and the ones a fix then had to rework
    for (const a of j.attempts.filter((x) => (x.wasted || x.rework) && x.classes.length)) {
      for (const id of a.classes) {
        const c = classes.get(id) || { id, rejections: 0, jobs: new Set(), wastedSeconds: 0, wastedCost: 0, examples: [] };
        c.wastedSeconds += (a.modelSeconds + a.localSeconds) / a.classes.length;
        c.wastedCost += a.cost / a.classes.length;
        classes.set(id, c);
      }
    }
  }
  const seconds = sum(counted, (j) => j.seconds);
  const cost = sum(counted, (j) => j.cost);
  const wastedSeconds = sum(counted, (j) => j.wastedSeconds);
  const wastedCost = sum(counted, (j) => j.wastedCost);
  const reworkSeconds = sum(counted, (j) => j.reworkSeconds || 0);
  const reworkCost = sum(counted, (j) => j.reworkCost || 0);
  return {
    format: 'glf-bench-score/1',
    mode: meta.mode || 'records',
    at: meta.at || new Date().toISOString(),
    platform: meta.platform || null,
    sources: meta.sources || [],
    jobs: counted.length,
    excluded: { interrupted: jobs.filter((j) => j.outcome === 'interrupted').length, open: jobs.filter((j) => j.outcome === 'open').length },
    ready: counted.filter((j) => j.outcome === 'ready').length,
    firstPass: counted.filter((j) => j.firstPass).length,
    byKind: { create: kind('create'), revise: kind('revise') },
    stages,
    codeTries: codeKinds,
    // a change judging itself: what its design said it moves (src/core/expect.js)
    selfAccept: (() => {
      const revs = counted.filter((j) => j.kind === 'revise');
      const said = revs.filter((j) => (j.expect || []).length);
      return { changes: revs.length, said: said.length, met: said.filter((j) => j.outcome === 'ready' && !(j.unmet || []).length).length, shippedUnmet: revs.filter((j) => (j.unmet || []).length).length };
    })(),
    minutes: r1(seconds / 60),
    wastedMinutes: r1(wastedSeconds / 60),
    wasteShareTime: share(wastedSeconds, seconds),
    cost: r2(cost),
    wastedCost: r2(wastedCost),
    wasteShareCost: share(wastedCost, cost),
    // sent back, but kept: a fix edited it (patch.js)
    reworkMinutes: r1(reworkSeconds / 60),
    reworkShareTime: share(reworkSeconds, seconds),
    reworkCost: r2(reworkCost),
    reworkShareCost: share(reworkCost, cost),
    currency: counted.find((j) => j.currency)?.currency || null,
    classes: [...classes.values()]
      .map((c) => ({ id: c.id, label: classInfo(c.id).label, rejections: c.rejections, jobs: c.jobs.size, wastedMinutes: r1(c.wastedSeconds / 60), wastedCost: r2(c.wastedCost), fix: classInfo(c.id).fix, examples: c.examples }))
      .sort((a, b) => b.wastedCost - a.wastedCost || b.rejections - a.rejections),
    ...(meta.accept ? { accept: meta.accept } : {}),
    perJob: counted.map((j) => ({
      wish: j.wish || null, case: j.case || null, kind: j.kind, text: String(j.text || '').slice(0, 40), outcome: j.outcome,
      tries: j.tries, minutes: r1(j.seconds / 60), cost: r2(j.cost), wastedCost: r2(j.wastedCost),
      classes: [...new Set(j.rejections.flatMap((r) => r.classes))],
    })),
  };
}

/** What the change sentences of a bench run did: judged, met, met already before. */
export function acceptSummary(run) {
  const steps = (run?.cases || []).flatMap((c) => c.steps.filter((s) => s.kind === 'revise').map((s) => ({ ...s, case: c.id })));
  const judged = steps.filter((s) => 'accept' in s);
  return {
    changes: steps.length,
    made: steps.filter((s) => s.ok).length,
    judged: judged.length,
    passed: judged.filter((s) => s.accept?.pass).length,
    alreadyBefore: judged.filter((s) => s.before?.pass).length,
    failed: judged.filter((s) => s.ok && !s.accept?.pass).map((s) => `${s.case}: ${s.text.slice(0, 24)}（${s.accept?.got ?? '无'} vs ${s.accept?.want ?? '无'}）`),
  };
}

const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
const frac = (a, b) => `${a}/${b}${b ? `（${Math.round((a / b) * 100)}%）` : ''}`;
const yuan = (x, cur) => (cur === 'USD' ? `$${x}` : `¥${x}`);

/** The scorecard as Chinese text for the terminal. */
export function formatScorecard(s) {
  const mode = { records: '记录', replay: '重放', run: '重新生成' }[s.mode] || s.mode;
  const p = s.platform || {};
  const lines = [];
  lines.push(`基准成绩单（${mode}，${s.jobs} 次生成${s.excluded.interrupted ? `，另有 ${s.excluded.interrupted} 次被打断不算` : ''}${p.commit ? `，平台 ${p.commit}` : ''}${p.engine ? ` · 引擎 ${p.engine}` : ''}）`);
  const k = s.byKind;
  lines.push(`  做成          ${frac(s.ready, s.jobs)}：新做 ${k.create.ready}/${k.create.jobs}，改一句 ${k.revise.ready}/${k.revise.jobs}`);
  lines.push(`  每一步一次过   ${frac(s.firstPass, s.jobs)}`);
  lines.push(`  分步一次过     设计 ${s.stages.design.first}/${s.stages.design.jobs} · 世界 ${s.stages.world.first}/${s.stages.world.jobs} · 规则 ${s.stages.code.first}/${s.stages.code.jobs}（规则平均写 ${s.stages.code.avgTries ?? '—'} 次）`);
  const ct = s.codeTries;
  if (ct) lines.push(`  规则每写一次   整份 ${ct.whole.n} 次${ct.whole.n ? `，平均 ${ct.whole.avgSeconds} 秒、${yuan(ct.whole.avgCost, s.currency)}` : ''}${ct.patch.n ? ` · 改动（补丁）${ct.patch.n} 次，平均 ${ct.patch.avgSeconds} 秒、${yuan(ct.patch.avgCost, s.currency)}` : ''}`);
  lines.push(`  平均用时       新做 ${k.create.avgMinutes ?? '—'} 分钟 · 改一句 ${k.revise.avgMinutes ?? '—'} 分钟`);
  lines.push(`  浪费           时间 ${s.wastedMinutes}/${s.minutes} 分钟（${pct(s.wasteShareTime)}）· 花费 ${yuan(s.wastedCost, s.currency)}/${yuan(s.cost, s.currency)}（${pct(s.wasteShareCost)}）：扔掉的回答`);
  if (s.reworkMinutes) lines.push(`  返工           时间 ${s.reworkMinutes} 分钟（${pct(s.reworkShareTime)}）· 花费 ${yuan(s.reworkCost, s.currency)}（${pct(s.reworkShareCost)}）：被退回、补丁接着在上面改的`);
  const sa = s.selfAccept;
  if (sa?.said) lines.push(`  改一句自己验收 ${sa.said}/${sa.changes} 句说了要动哪个数，动到了 ${sa.met}；没动到但交付了能玩的版本 ${sa.shippedUnmet}`);
  if (s.accept) lines.push(`  改一句的验收   改成 ${s.accept.made}/${s.accept.changes}，能判的 ${s.accept.judged} 句里过 ${s.accept.passed}（旧版就已满足 ${s.accept.alreadyBefore}）`);
  if (s.classes.length) {
    lines.push('退回的原因（按花掉的钱排序：扔掉的加返工的）：');
    for (const c of s.classes) {
      lines.push(`  ${c.label}：退回 ${c.rejections} 次，涉及 ${c.jobs} 次生成，花掉 ${yuan(c.wastedCost, s.currency)}、${c.wastedMinutes} 分钟`);
      lines.push(`      → ${c.fix}`);
    }
  }
  return lines.join('\n');
}

/** Two scorecards side by side: the numbers docs/13 section 7 tracks. */
export function compareScorecards(a, b) {
  const row = (label, x, y, better) => {
    const d = typeof x === 'number' && typeof y === 'number' ? y - x : null;
    const mark = d == null || d === 0 ? '' : (better === 'up' ? d > 0 : d < 0) ? '  好了' : '  差了';
    return `  ${label.padEnd(14, '　')} ${String(x ?? '—').padStart(8)} → ${String(y ?? '—').padEnd(8)}${mark}`;
  };
  const rate = (s, k) => (s.jobs ? Math.round((s[k] / s.jobs) * 100) : null);
  const lines = [`对比：${a.mode} ${a.platform?.commit || ''}（${a.jobs} 次） → ${b.mode} ${b.platform?.commit || ''}（${b.jobs} 次）`];
  lines.push(row('做成率 %', rate(a, 'ready'), rate(b, 'ready'), 'up'));
  lines.push(row('一次过率 %', rate(a, 'firstPass'), rate(b, 'firstPass'), 'up'));
  for (const g of ['design', 'world', 'code']) {
    const f = (s) => (s.stages[g].jobs ? Math.round((s.stages[g].first / s.stages[g].jobs) * 100) : null);
    lines.push(row(`${{ design: '设计', world: '世界', code: '规则' }[g]}一次过 %`, f(a), f(b), 'up'));
  }
  lines.push(row('浪费的钱 %', a.wasteShareCost == null ? null : Math.round(a.wasteShareCost * 100), b.wasteShareCost == null ? null : Math.round(b.wasteShareCost * 100), 'down'));
  // thrown away plus reworked: what not being right the first time cost, comparable across whole rewrites and patches
  const sent = (s) => (s.wasteShareCost == null ? null : Math.round(((s.wasteShareCost || 0) + (s.reworkShareCost || 0)) * 100));
  lines.push(row('退回花掉的钱 %', sent(a), sent(b), 'down'));
  lines.push(row('新做 分钟', a.byKind.create.avgMinutes, b.byKind.create.avgMinutes, 'down'));
  lines.push(row('改一句 分钟', a.byKind.revise.avgMinutes, b.byKind.revise.avgMinutes, 'down'));
  if (a.accept || b.accept) lines.push(row('验收过', a.accept?.passed ?? null, b.accept?.passed ?? null, 'up'));
  const ids = [...new Set([...a.classes, ...b.classes].map((c) => c.id))];
  if (ids.length) lines.push('各类退回（次数）：');
  for (const id of CLASSES.map((c) => c.id).filter((x) => ids.includes(x))) {
    const n = (s) => s.classes.find((c) => c.id === id)?.rejections ?? 0;
    lines.push(row(classInfo(id).label.slice(0, 14), n(a), n(b), 'down'));
  }
  return lines.join('\n');
}
