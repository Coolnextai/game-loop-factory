import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { audit } from './rules.mjs'
import { spec, score, grade } from './grade.mjs'
import { review, examples } from './revision.mjs'
import { keys } from './inputs.mjs'
const file = n => readFileSync(new URL(n, import.meta.url), 'utf8')
const json = n => JSON.parse(file(n))
const fixture = (v = 3) => ({
  evidence: 'FIXTURE',
  g1: 1,
  g2: 1,
  g3: 1,
  cost: 5,
  p1: v,
  p2: v,
  p3: v,
  ...Object.fromEntries(
    spec.dims.slice(0, 9).flatMap(d =>
      [
        [1, v],
        [2, v],
      ].map(([n, x]) => ['r' + n + '_' + d.id, x]),
    ),
  ),
})
const failure = { evidence: 'FIXTURE', g1: 0, cost: 5 }
const pair = ['A', 'B']
function all(f) {
  const data = Object.fromEntries(
    spec.slots.filter(s => pair.includes(s.tag)).map(s => [[s.tag, s.task, s.run].join('-'), f(s)]),
  )
  return { version: '1.0', data }
}
test('answers and revision tests stay separate from generation prompts', () => {
  for (const [f, count] of [
    ['first', 11],
    ['open', 4],
  ]) {
    const items = file('design/' + f + '.jsonl')
      .trim()
      .split('\n')
      .map(x => JSON.parse(x))
    assert.equal(items.length, count)
    assert(items.every(t => Object.keys(t).every(k => ['id', 'category', 'prompt'].includes(k))))
    for (const t of items) assert(!spec.tasks.some(q => t.prompt.includes(q.reg) || t.prompt.includes(q.b)))
  }
})
test('33 initial checks and 11 revised checks, one mutated answer is detected', () => {
  const a = audit(spec)
  assert.equal(a.first, 33)
  assert.equal(a.revision, 11)
  assert.deepEqual(a, json('results/answers.json'))
  const changed = structuredClone(spec)
  changed.tasks[3].probes[0].expected++
  assert.deepEqual(audit(changed).failed, ['P04-1'])
})
test('failure, no evidence and missing players are different', () => {
  assert.equal(grade(failure).Y, 0)
  assert.equal(grade(failure).Q, null)
  for (const x of [
    {},
    { ...failure, evidence: ' ' },
    { ...fixture(), g2: null },
    { ...fixture(), p3: null },
  ]) {
    const row = grade(x)
    assert.equal(row.Y, null)
    assert.equal(row.Q, null)
  }
  assert.equal(grade(fixture(0)).Q, 0)
})
test('player median and adjudication', () => {
  const x = { ...fixture(), r1_D01: 0, r2_D01: 4, p1: 4, p2: 0, p3: 3 }
  assert.deepEqual(grade(x).review, ['D01'])
  assert.equal(grade(x).Y, null)
  const y = grade({ ...x, r3_D01: 3 })
  assert.equal(y.Q, 75)
  assert(y.priority)
  assert.equal(y.scores.D10, 3)
  assert.equal(grade({ ...fixture(), r1_D02: 2, r3_D02: 4 }).scores.D02, 2.5)
})
test('large Q cannot override critical weakness', () => {
  for (const id of ['D01', 'D02', 'D04', 'D09', 'D10']) {
    const x = fixture(4)
    if (id === 'D10') x.p2 = x.p1 = 1
    else x['r1_' + id] = x['r2_' + id] = 1
    const r = grade(x)
    assert(r.Q >= 75 && !r.priority)
  }
})
test('partial batches never receive a delivery score, failed attempts stay in costs', () => {
  const x = all(t => (t.tag === 'A' && t.run === 3 ? failure : fixture()))
  const s = score(x, { pair })
  assert.equal(s.groups.A.Q, 75)
  assert.equal(s.groups.A.Y, 50)
  assert.equal(s.groups.A.costPerPass, 7.5)
  assert.equal(s.comparison.commonPass, 6)
  assert.equal(s.comparison.interval95, null)
  delete x.data['A-P03-2']
  const m = score(x, { pair })
  assert.equal(m.groups.A.Y, null)
  assert.equal(m.comparison.deltaY, null)
})
test('all failures have no quality or per-pass cost', () => {
  const t = score(
    all(() => failure),
    { pair, full: true },
  )
  assert.equal(t.groups.A.Y, 0)
  assert.equal(t.groups.A.Q, null)
  assert.equal(t.groups.A.costPerPass, null)
  assert.equal(t.comparison.commonPass, 0)
  assert.equal(t.comparison.dimDelta, null)
})
test('bootstrap by task, preserve pair direction, run only on full batches', () => {
  const x = all(s => fixture(s.tag === 'A' ? 4 : 3))
  const result = score(x, { full: true, pair }).comparison
  assert.deepEqual(result.interval95, [25, 25])
  assert.equal(result.method.n, 11)
  const y = all(s => fixture(s.tag === 'A' ? (s.task === 'P01' ? 4 : 2) : 2))
  const t = score(y, { full: true, pair }).comparison
  assert.equal(t.deltaY, 50 / 11)
  assert.equal(t.interval95[0], 0)
  assert.deepEqual(t, score(y, { full: true, pair }).comparison)
})
test('reject malformed data', () => {
  for (const x of [
    { g2: 2 },
    { r2_D01: 2.5 },
    { p2: 5 },
    { minutes: NaN },
    { cost: -1 },
    { r1_D10: 4 },
    { unknown: 1 },
  ])
    assert.throws(() => grade(x))
  assert.throws(() => score({ version: '1.0', data: { 'A-P02-99': failure } }))
  assert.throws(() =>
    score(
      all(() => failure),
      { pair: ['A', 'A'] },
    ),
  )
})
test('specified ending loss is a requirements check, not a free pass', () => {
  const r = examples()
  assert.deepEqual(r, json('results/revision.json'))
  assert.equal(r.specified.outcome.benefits.length, 0)
  assert.equal(r.specified.outcome.regressions.length, 0)
  assert.equal(r.unspecified.regressions.length, 2)
  assert.deepEqual(r.unexpectedLoss.regressions, ['未满足 · reunion'])
})
test('same sample cannot be its own independent confirmation', () => {
  const r = examples(),
    { plan, evidence } = r.game
  assert.equal(r.negativeControl.decision, '拒绝本轮候选')
  assert.deepEqual(r.negativeControl.missing, [])
  assert.deepEqual(r.negativeControl.regressions, ['未满足 · 策略反转'])
  assert.equal(r.noCountercheck.decision, '等待证据')
  assert.equal(review(plan, { ...evidence, hold: evidence.train }).decision, '等待证据')
  assert.equal(
    review(plan, { ...evidence, hold: { 预警轮廓达标率: { group: 'hold', from: 4, to: 7 } } }).decision,
    '未复现收益',
  )
  assert.throws(() => review(plan, { ...evidence, candidate: plan.source }))
})
test('browser results use the same inputs, observe both outcomes and check restarts', () => {
  const model = json('results/X01.json')
  const docs = ['chromium', 'webkit'].map(e => json('results/X01-' + e + '.json'))
  assert.equal(docs[0].gameSHA256, docs[1].gameSHA256)
  assert.equal(model.uniqueLayouts, 1)
  assert.equal(model.blind, 0)
  assert.equal(model.ablation.equal, 42)
  assert.equal(model.ablation.from, model.ids[1].id)
  assert.equal(model.ablation.to, model.results[2].id)
  assert.deepEqual(
    model.results.map(x => x.switches.length),
    [3, 3, 0],
  )
  for (const b of docs) {
    assert.deepEqual(b.versionId, model.ids[1])
    assert.equal(b.externalRequests, 0)
    assert.equal(b.controlled.length, 6)
    assert.equal(b.realClock.length, 2)
    assert(b.resetChecks >= 2)
    assert.equal(new Set(b.endings.map(x => x.result)).size, 2)
    for (const c of b.controlled) {
      const shot = model.results[1].rows
        .find(r => r.seed === 17 && r.hold === c.hold)
        .shots.find(q => q.route === c.route)
      assert.equal(c.opened, shot.opened)
      assert.equal(c.dust, shot.dust)
      assert.equal(shot.inputSHA256, c.trace)
      assert.equal(
        c.trace,
        createHash('sha256')
          .update(Buffer.from(keys(c.route, c.hold)))
          .digest('hex'),
      )
    }
  }
})
