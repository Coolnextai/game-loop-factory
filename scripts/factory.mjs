// The eight steps describe creation. Only qualification + deps determine the next engineering task.
import { allExperiences } from '../src/act/plays.js';

const text = (x) => typeof x === 'string' && x.trim().length > 0;
const list = (a) => Array.isArray(a) ? a : [];
const fingerprint = (s) => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
const open = (i) => i && ['todo', 'doing'].includes(i.status);

// A blocked review cannot turn an unrelated ready item into the new priority.
// The two solo reviews are peers. A prerequisite added to a review inherits its priority.
export function priorities(plan) {
  if (!plan.factory || !plan.qualification) return [];
  const q = plan.qualification;
  // Keep outstanding gameplay reviews and their feedback. A focused round
  // of creator work must not automatically start one of those reviews.
  const groups = [q.direction, q.foundation];
  if (plan.factory.current) groups.push(plan.factory.current);
  else groups.push(q.solo, q.fusion, q.generation,
    ...list(q.gameplay).map((id) => [id]), ...list(q.product).map((id) => [id]));
  const items = new Map(plan.items.map((i) => [i.id, i]));
  const next = groups.map((ids) => list(ids).filter((id) => open(items.get(id)))).find((ids) => ids.length);
  if (!next) return [];
  const seen = new Set();
  function leaves(id) {
    if (seen.has(id)) return [];
    seen.add(id);
    const deps = list(items.get(id)?.deps).filter((d) => open(items.get(d)));
    return deps.length ? deps.flatMap(leaves) : [id];
  }
  return next.flatMap(leaves);
}

export function checkFocus(plan, localProof, blocked = new Set()) {
  if (!plan.route) return ['工厂主线缺少创作路线'];
  const errors = [];
  const f = plan.factory;
  if (!f || !list(f.layers).length) return ['缺少工厂主线与停手条件'];
  const next = priorities(plan);
  const items = new Map(plan.items.map((i) => [i.id, i]));
  if (f.current !== undefined && (!list(f.current).length || f.current.some(id=>!items.has(id) || items.get(id).status==='closed')))
    errors.push('当前创作主线缺少有效工作项');
  for (const it of plan.items) {
    if (it.stage !== items.get(plan.routeEnd)?.stage || it.status === 'closed') continue;
    if (it.status === 'done' && list(f.legacy).includes(it.id)) continue;
    const fail = (s) => { blocked.add(it.id); errors.push(it.id + '：' + s); };
    const task = it.factory;
    if (!list(f.layers).includes(task?.layer)) fail('未定位创作缺口');
    if (!text(task?.gain)) fail('没有说明创作者能多做什么');
    if (!text(task?.stop)) fail('缺少停手条件');
    const follow = items.get(task?.followUp);
    if (task?.followUp && (!follow || follow.status === 'closed' || follow === it)) fail('后续验证项无效');
    if (it.status === 'doing' && (next.length || f.current) && !next.includes(it.id))
      fail(next.length ? '请先处理主线 ' + next.join('、') : '当前主线已结束，先更新下一项');
    if (it.status === 'done' && !it.acceptance && (!localProof(task?.proof) || !text(it.note))) fail('缺少完成记录或可复查的证据');
  }
  return errors;
}

// Start from the final choices locked in the plan. Walk backwards through
// declared changes, so a later restoration cannot conceal an intermediate loss.
// These are structural checks only. A snapshot never proves a player action.
export function editGaps(record, f) {
  const gaps = [];
  const needed = new Set(list(record.checks));
  const check = (keys, name) => {
    if (!Array.isArray(keys)) { gaps.push(name + '缺少作品经历对照'); return; }
    for (const id of needed) if (!keys.includes(id)) gaps.push(name + '丢失已选经历 ' + id);
  };
  const changes = list(record.transitions);
  if (changes.some((t) => !Number.isInteger(t?.edit) || t.edit < 1 || t.edit > list(f.edits).length))
    gaps.push('取舍未对应实际追改');
  for (const [i, edit] of [...list(f.edits).entries()].reverse()) {
    check(edit?.available, '第 ' + (i + 1) + ' 次追改');
    for (const change of changes.filter((t) => t?.edit === i + 1)) {
      if (change.by !== 'user' || !text(change.source) || change.request !== edit?.request
        || !allExperiences().some((e) => e.id === change.id)) {
        gaps.push('追改取舍缺少本人要求或来源'); continue;
      }
      if (change.action === 'add' && needed.has(change.id)) needed.delete(change.id);
      else if (change.action === 'remove' && !needed.has(change.id)) needed.add(change.id);
      else gaps.push('追改取舍与保留范围冲突 ' + change.id);
    }
  }
  check(f.available, '首版');
  return gaps;
}

// These observations belong to the exact revision in the existing acceptance receipt.
// The offline fixtures never yield a fresh generation or a player's decision.
export function factoryGaps(row, record, minimum, loadReport, replayed = new Set()) {
  const f = row?.factory;
  if (!f) return ['缺工厂实测记录'];
  const gaps = editGaps(record, f);
  if (replayed.has(f.first)) gaps.push('历史稿不能代替陌生愿望');
  if (f.origin !== 'fresh' || !text(f.wish) || !Number.isFinite(f.playableMs) || f.playableMs <= 0
    || !Number.isSafeInteger(f.calls) || f.calls < 1) gaps.push('缺陌生愿望、请求数或首次可玩耗时');
  if (!Array.isArray(f.interventions) || !f.interventions.every(text)) gaps.push('人工介入未记录');
  const promises = list(f.promises);
  if (!promises.length || promises.some((p) => !text(p?.want) || !text(p.actual)
    || !['met', 'partial', 'missing'].includes(p.result))) gaps.push('缺愿望逐项对照');
  if (promises.some((p) => p?.result !== 'met') && !text(list(record.feedback).at(-1)?.addressed?.promises))
    gaps.push('未满足的愿望待本人回应');
  const edits = list(f.edits);
  const chain = new Set([f.first]);
  if (!fingerprint(f.first) || edits.length < minimum) gaps.push('缺首版或连续 ' + minimum + ' 次追改');
  let last = f.first;
  for (const edit of edits) {
    if (!text(edit?.request) || !text(edit.actual) || !text(edit.preserved) || !list(edit.changed).length || edit.before !== last
      || !fingerprint(edit.after) || chain.has(edit.after)) {
      gaps.push('追改记录断开、重复或未说明改动与保留内容');
      break;
    }
    chain.add(edit.after);
    last = edit.after;
  }
  if (edits.some((e) => !Array.isArray(e?.unintended) || !e.unintended.every(text))) gaps.push('未核对误改');
  else if (edits.some((e) => e.unintended.length) && !text(list(record.feedback).at(-1)?.addressed?.edits))
    gaps.push('追改有意外变化待本人回应');
  if (last !== row.fingerprint || f.reopened !== row.fingerprint) gaps.push('末版、重开与实测作品不一致');
  const other = f.reuse;
  const ref = other && loadReport(other)?.row;
  if (!ref || !text(other.observed) || ref.limits?.length || ref.title === row.title || ref.fingerprint === row.fingerprint
    || !fingerprint(row.design) || !fingerprint(ref.design) || ref.design === row.design
    || ref.runtime !== row.runtime || !list(record.checks).includes(other.check)
    || ![row, ref].every((r) => r.expected.includes(other.check) && r.review.items.some((m) =>
      m?.id === other.check && m.expected && ['observed', 'risk'].includes(m.status) && text(m.fact)
      && text(m.basis) && !['配置', '未实测'].includes(m.basis)))) {
    gaps.push('缺同一底座另一作品对相同能力的实测');
  }
  return gaps;
}

export function factorySummary(reviews) {
  const lines = ['| 玩家经历 | 底座部件 | 首版字段 | 追改组件 | 版本实测与本人结论 |',
    '|---|---|---|---|---|'];
  const labels = { observed: '已观察', gap: '缺口', risk: '风险', unknown: '待验' };
  const names = (xs) => xs.length ? xs.join('、') : '**未接入**';
  for (const m of allExperiences()) {
    const facts = [];
    for (const { record, gaps, row, observations } of reviews) {
      if (!row || !record.checks?.includes(m.id)) continue;
      const fact = row.review.items.find((x) => x.id === m.id && x.expected);
      const status = gaps.includes('本人未通过')
        ? (record.feedback.at(-1).version === record.version ? '此版未通过' : '作品未通过，反馈版本未指定')
        : gaps.includes('待本人确认这版') ? '待本人确认' : '本人已确认';
      const label = observations?.some((o) => o.key === m.id) ? '试玩参考' : labels[fact?.status];
      facts.push(row.title + ' ' + (row.build || row.revision.slice(0, 7)) + ' ' + (label || '待验') + '，' + status);
    }
    lines.push('| ' + [m.name, names(m.parts), names(m.first), names(m.edit), facts.join(' / ') || '待验'].join(' | ') + ' |');
  }
  const reports = reviews.filter((r) => r.row?.factory?.origin === 'fresh');
  if (!reports.length) lines.push('', '尚无新愿望的完整工厂记录。旧稿回放仅用于检查回归。');
  else lines.push('', '声明为新愿望的记录共 ' + reports.length + ' 份，涉及 ' +
    new Set(reports.map((r) => r.row.design).filter(fingerprint)).size + ' 份不同设计数据。玩法差异还需对照实际决策。');
  for (const { row, gaps } of reviews) {
    const f = row?.factory;
    if (!f) continue;
    const edits = list(f.edits);
    const clean = edits.filter((e) => Array.isArray(e?.unintended) && !e.unintended.length && text(e.preserved));
    lines.push('', row.title + ' · ' + (f.origin === 'fresh' ? '新愿望' : '非新愿望') +
      ' · 首次可玩 ' + (f.playableMs ?? '待测') + ' ms · 请求 ' + (f.calls ?? '待测') + ' 次 · 愿望满足 ' + list(f.promises).filter((p) => p?.result === 'met').length +
      '/' + list(f.promises).length + ' · 未见误改 ' + clean.length + '/' + edits.length + ' 次 · 复用对照 ' + (f.reuse?.work || '待测') + ' · 人工介入 ' +
      (Array.isArray(f.interventions) ? f.interventions.length + ' 次' : '未记录') + (gaps.length ? ' · 未通过全部验收' : ' · 已验收'));
  }
  return lines.join('\n');
}
