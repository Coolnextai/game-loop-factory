// Product qualification, separate from starting a playable draft. A plan row
// can finish technical work without signing off a game on the player's behalf.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectReceipt, verifyReceipt } from './review-receipt.mjs';
import { allExperiences } from '../src/act/plays.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const stages = {
  direction: ['设计取舍'],
  foundation: ['基础工程', '完整经历'],
  solo: ['基础工程', '完整经历', '手工样例'],
  fusion: ['基础工程', '完整经历', '融合对照'],
  generation: ['基础工程', '完整经历', '手工对照', '陌生愿望', '追改与重开'],
  gameplay: ['设计取舍', '基础工程', '完整经历', '手工样例', '陌生愿望', '追改与重开', '融合对照'],
};
const text = (s) => typeof s === 'string' && !!s.trim();
const list = (a) => Array.isArray(a) ? a : [];
function localProof(source) {
  if (!text(source)) return false;
  const name = source.split('#')[0];
  if (!/^(docs|test|scripts)\//.test(name) || /\\|\.\.|:/.test(name)) return false;
  return fs.statSync(path.join(root, name), { throwIfNoEntry: false })?.isFile();
}

function loadReport(record) {
  if (!localProof(record.report) || !record.report.endsWith('.json')) return { error: '缺少实测记录' };
  try {
    const { results } = JSON.parse(fs.readFileSync(path.join(root, record.report), 'utf8'));
    return { results, ...verifyReceipt(results, record) };
  } catch { return { error: '实测记录无法核对' }; }
}

const required = (scope, record) => scope === 'generation' && list(record.checks).includes('together')
  ? [...stages[scope], '融合对照'] : stages[scope];
const evidenceFor = (record, stage) => list(record.evidence).findLast((r) =>
  r?.work === record.work && r?.version === record.version && r?.stage === stage);

// A candidate is the actual work + revision under review. A change needs
// new observations. History stays, including a later refusal of the same build.
export function reviewGaps(scope, record = {}, report) {
  const gaps = [];
  const { work, version } = record;
  const current = (r) => r && r.work === work && r.version === version;
  if (!text(work) || !/^[a-f0-9]{7,64}$/i.test(version || '')) gaps.push('待指定作品和版本');
  if (!['direction', 'foundation'].includes(scope) || record.checks) {
    if (!list(record.checks).length) gaps.push('未选定关键经历');
    else {
      report ??= loadReport(record);
      if (report.error) gaps.push(report.error);
      else gaps.push(...inspectReceipt(report.results, record));
    }
  }
  for (const stage of required(scope, record)) {
    const row = evidenceFor(record, stage);
    if (row?.result !== 'passed' || !text(row.observed) || !localProof(row.source)) gaps.push(stage);
  }
  const last = list(record.feedback).at(-1);
  if (last?.decision === 'rejected') gaps.push('本人未通过');
  else if (!current(last) || last.decision !== 'accepted' || last.by !== 'user' || !text(last.source) || !text(last.reason)) gaps.push('待本人确认这版');
  return gaps;
}

export function qualification(plan) {
  const errors = []; const blocked = new Set(); const notices = []; const reviews = [];
  const order = plan.qualification;
  if (!order && !plan.route) return { errors, blocked, notices, reviews };
  const items = new Map(plan.items.map((it) => [it.id, it]));
  const enrolled = new Set();
  const moments = new Set(allExperiences().map((e) => e.id));
  const fail = (id, reason) => { blocked.add(id); errors.push(id + '：' + reason); };
  let previous = [];
  for (const scope of Object.keys(stages)) {
    const ids = list(order?.[scope]);
    if (!ids.length) errors.push('验收路线缺少 ' + scope);
    // The two solo trials are peers. A later gameplay batch follows the
    // previous one, and must cover each gameplay separately.
    for (const id of ids) {
      const it = items.get(id);
      if (!it || enrolled.has(id) || it.status === 'closed') { fail(id, '验收项缺失、重复或已收起'); continue; }
      enrolled.add(id);
      if (!previous.length && scope !== 'direction') fail(id, '缺前一步验收');
      for (const dep of previous) if (!it.deps.includes(dep)) fail(id, '必须依赖验收 ' + dep);
      if (it.status !== 'todo' && previous.some((d) => blocked.has(d) || items.get(d)?.status !== 'done'))
        fail(id, '前一步验收未通过');
      const cases = it.acceptance || {};
      if (!Object.keys(cases).length) fail(id, '缺少验收场景');
      if (scope === 'solo' || scope === 'gameplay') {
        for (const name of it.why?.gameplay || []) if (!Object.hasOwn(cases, name)) fail(id, name + ' 缺独立验收');
      }
      if (scope === 'generation') {
        if (!list(order.samples).length) fail(id, '缺少生成对照样本');
        for (const sample of list(order.samples)) {
          try {
            if (!/^[a-z][a-z0-9-]*$/.test(sample)) throw new Error();
            const file = path.join(root, 'docs/data/acceptance', sample + '.json');
            const { scenario, checks } = JSON.parse(fs.readFileSync(file, 'utf8'));
            if (!checks.length || checks.some((k) => !list(cases[scenario]?.checks).includes(k)))
              fail(id, scenario + ' 未覆盖原先要求的经历');
          } catch { fail(id, '无法核对生成样本 ' + sample); }
        }
      }
      const versions = new Set();
      for (const [name, record] of Object.entries(cases)) {
        if (!text(name) || !record || typeof record !== 'object') { fail(id, '验收场景无效'); continue; }
        const checks = list(record.checks);
        if (!['direction', 'foundation'].includes(scope) && it.status === 'doing' && !checks.length)
          fail(id, name + ' 开工前须选定关键经历');
        if (checks.some((x) => !moments.has(x)) || new Set(checks).size !== checks.length) fail(id, name + ' 有未声明或重复的经历');
        const report = record.report && loadReport(record);
        if (report?.error) fail(id, name + ' ' + report.error);
        if (record.version && versions.has(record.version)) fail(id, name + ' 不能重复使用另一个场景的版本');
        versions.add(record.version);
        const gaps = reviewGaps(scope, record, report);
        reviews.push({ id, name, scope, record, gaps });
        if (it.status === 'done' && gaps.length) fail(id, name + ' 尚缺 ' + gaps.join('、'));
        const last = list(record?.feedback).at(-1);
        if (last?.decision === 'rejected') notices.push(id + ' ' + name + ' · ' + last.work + ' 本人未通过。' + last.reason);
      }
      if (scope === 'gameplay') previous = [id];
    }
    if (scope !== 'gameplay') previous = ids;
  }
  for (const it of plan.items) {
    if (it.acceptance && !enrolled.has(it.id)) fail(it.id, '验收场景未接入路线');
    if (it.reviewFor && !items.get(it.reviewFor)?.deps.includes(it.id)) fail(it.id, '后续验收未依赖这项工作');
  }
  for (const id of plan.route?.find((r) => r.step === 2)?.items || []) {
    const it = items.get(id);
    if (it && it.status !== 'closed' && !(it.status === 'done' && list(order?.legacy).includes(id))
      && !enrolled.has(id) && !enrolled.has(it.reviewFor)) fail(id, '新玩法未指定实际验收项');
  }
  return { errors, blocked, notices, reviews };
}

// Keep uncovered evidence visible while a qualification is still open.
export function reviewSummary(plan) {
  const labels = { passed: '有记录', partial: '部分', failed: '未过' };
  return qualification(plan).reviews.map(({ id, name, scope, record, gaps }) => {
    const rows = required(scope, record).map((k) => k + ' ' + (labels[evidenceFor(record, k)?.result] || '待验'));
    const by = record.feedback?.at(-1);
    rows.push('本人' + (by?.decision === 'rejected' ? '未通过' : gaps.includes('待本人确认这版') ? '待确认' : '已确认'));
    return id + ' ' + name + ' · ' + rows.join(' / ') + (gaps.length ? '\n  尚缺 ' + gaps.join('、') : '');
  }).join('\n');
}
