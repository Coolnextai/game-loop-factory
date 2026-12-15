// Local, retrospective examples only. Plans in the live system would be signed
// and frozen before producing a candidate. The generator never picks exceptions.
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checks } from './rules.mjs'
const present = x => x !== null && x !== undefined
export function review(plan, observed) {
  const missing = [],
    regressions = [],
    intent = [],
    benefits = [],
    unproven = []
  const names = new Set()
  assert(plan.facts.length > 0 && plan.id === observed.id, '缺少基准或计划不匹配')
  assert(
    plan.source === observed.source &&
      plan.candidate === observed.candidate &&
      plan.source !== plan.candidate,
    '版本不匹配',
  )
  for (const rule of plan.facts) {
    assert(!names.has(rule.key) && present(rule.before) && present(rule.after))
    names.add(rule.key)
    const a = observed.before[rule.key],
      b = observed.after[rule.key]
    if (!present(a) || !present(b)) missing.push(rule.key)
    else if (!isDeepStrictEqual(a, rule.before)) regressions.push('基准不符 · ' + rule.key)
    else if (!isDeepStrictEqual(b, rule.after)) regressions.push('未满足 · ' + rule.key)
    else if (!isDeepStrictEqual(a, b)) intent.push(rule.key)
  }
  for (const metric of plan.benefits || []) {
    const { key, minDelta } = metric
    assert(!names.has(key) && Number.isFinite(minDelta) && minDelta >= 0)
    names.add(key)
    const train = observed.train?.[key],
      hold = observed.hold?.[key]
    const valid = row =>
      row &&
      typeof row.group === 'string' &&
      row.group.length > 0 &&
      Number.isFinite(row.from) &&
      Number.isFinite(row.to)
    if (!valid(train) || !valid(hold) || train.group === hold.group) {
      missing.push(key)
      continue
    }
    if (train.to - train.from > minDelta && hold.to - hold.from > minDelta) benefits.push(key)
    else unproven.push(key)
  }
  const decision = regressions.length
    ? '拒绝本轮候选'
    : missing.length
      ? '等待证据'
      : unproven.length
        ? '未复现收益'
        : benefits.length
          ? '检测到指定指标的改善'
          : '满足改版要求，体验收益待验证'
  return {
    id: plan.id,
    source: plan.source,
    candidate: plan.candidate,
    decision,
    intent,
    regressions,
    missing,
    benefits,
    unproven,
  }
}
const same = (key, v) => ({ key, before: v, after: v })
const change = (key, before, after) => ({ key, before, after })
const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url)))
export function examples() {
  const { details } = checks()
  const end = d => ({
    max: d.maximum,
    boat: d.ends.includes('boat'),
    reunion: d.ends.includes('reunion'),
    neither: d.ends.includes('neither'),
    both: d.ends.includes('both'),
  })
  const base = { id: 'P11', source: 'threshold-4', candidate: 'threshold-6' }
  const p11 = {
    ...base,
    facts: [
      change('max', 5, 4),
      same('boat', true),
      same('reunion', true),
      same('neither', true),
      change('both', true, false),
    ],
  }
  const actual = { ...base, before: end(details.P11[0]), after: end(details.P11[1]) }
  const r = read('results/X01.json')
  const [old, newer] = r.contrastByVersion
  const [v4, v5, control] = r.results
  const title = { id: 'X01', source: v4.id, candidate: v5.id }
  const plan = {
    ...title,
    facts: [same('策略反转', true), same('固定通关案例', 42)],
    benefits: [{ key: '预警轮廓达标率', minDelta: 3 }],
  }
  const info = (group, a, b) => ({ 预警轮廓达标率: { group, from: a.percent, to: b.percent } })
  const evidence = {
    ...title,
    before: { 策略反转: v4.switches.length === 3, 固定通关案例: r.regression.total },
    after: { 策略反转: v5.switches.length === 3, 固定通关案例: r.regression.equal },
    train: info('seed-17', old.training, newer.training),
    hold: info('seed-71', old.holdout, newer.holdout),
  }
  const results = {
    scope: '事后验证判定规则。P11 取题面枚举，X01 取实际版本和记录。未改写生产判定，未做预注册。',
    specified: { plan: p11, actual, outcome: review(p11, actual) },
    unspecified: review({ ...p11, facts: p11.facts.map(f => same(f.key, f.before)) }, actual),
    unexpectedLoss: review(p11, { ...actual, after: { ...actual.after, reunion: false } }),
    game: { plan, evidence, outcome: review(plan, evidence) },
    noCountercheck: review(plan, { ...evidence, hold: undefined }),
    negativeControl: review(
      { ...plan, source: v5.id, candidate: control.id, benefits: [] },
      {
        ...title,
        source: v5.id,
        candidate: control.id,
        before: evidence.after,
        after: { 策略反转: control.switches.length === 3, 固定通关案例: r.ablation.equal },
      },
    ),
  }
  return results
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = examples()
  if (process.argv.includes('--check')) assert.deepEqual(result, read('results/revision.json'))
  else
    writeFileSync(new URL('results/revision.json', import.meta.url), JSON.stringify(result, null, 2) + '\n')
  console.log('P11', result.specified.outcome.decision, '/ 未声明', result.unspecified.decision)
  console.log(
    'X01',
    result.game.outcome.decision,
    result.game.outcome.benefits,
    '/ 缺复验',
    result.noCountercheck.decision,
  )
}
