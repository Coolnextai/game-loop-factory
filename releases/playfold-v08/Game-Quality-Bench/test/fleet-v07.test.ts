import test from 'node:test'
import assert from 'node:assert/strict'
import { brief, commission, tune, revise, step } from '../src/pipeline/fleet/producer.ts'
import {
  checkFleetProject,
  current,
  economical,
  edition,
  type PortSession,
} from '../src/pipeline/fleet/record.ts'
import { quality } from '../src/pipeline/bench/fleet.ts'
import { grade, expert, type Ratings } from '../src/pipeline/bench/review.ts'
import { supply, recordPort } from '../fleet/src/harbor.ts'
import { pilotPort } from '../fleet/src/portBench.ts'

const original = commission(brief, 'fleet-local')
const before = current(original)
const d = tune(before, '开启舰桥调度，回声港独立供电，第三人称')
const p = revise(original, d, '回声港')
const run = edition(d)
test('The fleet producer edits mechanics, cockpit, cues and logistics without changing earlier trials', () => {
  checkFleetProject(p)
  assert.ok(d.logistics && d.harbor && !d.cockpit)
  assert.notEqual(edition(before), run)
  for (const prompt of ['改为交替回充', '启用蓄能舱', '关闭回声港', '关闭调度', '精简提示', '切换第一人称'])
    assert.notEqual(edition(tune(d, prompt)), run, prompt)
  assert.equal(
    edition(tune(tune(d, '关闭调度，蓄能舱，座舱，精简提示'), '开启调度，独立供电，舷外，详细提示')),
    run,
  )
  assert.deepEqual(current(original), before)
  assert.equal(p.versions.length, original.versions.length + 1)
})
test('The shelf accepts replayable interactive passages only for an existing harbor revision', () => {
  const tape = recordPort(pilotPort(d, supply()))
  const receipt: PortSession = {
    run,
    tape,
    frames: 500,
    seconds: 25,
    p95ms: 50,
    over50: 20,
    renderer: 'test',
    audio: false,
  }
  const check = (v: PortSession) => checkFleetProject({ ...p, passages: [v] })
  check(receipt)
  for (const patch of [
    { run: edition(before) },
    { run: 'unknown' },
    { frames: 0 },
    { over50: 501 },
    { p95ms: NaN },
    { seconds: 0 },
    { tape: { ...tape, tick: tape.tick - 1 } },
    { tape: { ...tape, log: [] } },
  ]) {
    assert.throws(() => check({ ...receipt, ...patch }))
  }
})
test('Unverified or over-budget repeats never count as an approved production unit', () => {
  const record = {
    run,
    budget: 40,
    first: 55,
    repeat: 35,
    hours: 8,
    hoursRepeat: 5,
    checked: true,
    note: 'test fixture',
  }
  assert.ok(economical(record))
  assert.ok(!economical({ ...record, checked: false }) && !economical({ ...record, repeat: 50 }))
  checkFleetProject({ ...p, costs: [record] })
  for (const costs of [
    [record, record],
    [{ ...record, run: 'bad' }],
    [{ ...record, budget: 0 }],
    [{ ...record, note: ' ' }],
  ]) {
    assert.throws(() => checkFleetProject({ ...p, costs }))
  }
})
test('Independent ratings are versioned. Evidenced gate failures override automatic play, missing players are not filled in', () => {
  const blank = quality(d)
  assert.equal(blank.review.Q, null)
  assert.equal(blank.findings.fun.state, 'pending')
  assert.ok(blank.port && blank.campaign?.bridge?.stable)
  const failed = quality(d, undefined, { g1: 0, g2: 0, g3: 0, evidence: 'fixture' })
  assert.equal(failed.findings.engineering.state, 'fail')
  assert.equal(failed.findings.gameplay.state, 'fail')
  const ratings: Ratings = { g1: 1, g2: 1, g3: 1, evidence: 'fixture', p1: 0, p2: 1 }
  for (const id of expert) {
    ratings['r1_' + id] = 3
    ratings['r2_' + id] = 3
  }
  assert.equal(grade(ratings).status, '缺玩家分')
  ratings.p3 = 4
  ratings.r1_D07 = 0
  assert.equal(grade(ratings).status, '待复核')
  ratings.r3_D07 = 1
  const low = quality(d, undefined, ratings)
  assert.equal(low.review.scores.D10, 1)
  for (const dim of ['fun', 'visual', 'audio'] as const) assert.equal(low.findings[dim].state, 'fail')
  checkFleetProject({ ...p, reviews: { [run]: ratings }, inspections: { [run]: { audio: 1, visual: 0 } } })
  assert.throws(() => checkFleetProject({ ...p, inspections: { wrong: { audio: 1 } } }))
  assert.throws(() => checkFleetProject({ ...p, inspections: { [run]: { visual: 44 } } }))
  const proto = { ...original, active: 0 }
  const blocked = step(
    { ...proto, reviews: { [edition(current(proto))]: { g1: 0, evidence: 'fixture' } } },
    'timing',
    true,
  )
  assert.equal(blocked.active, proto.active)
  assert.match(blocked.turns.at(-1)!.text, /验收门槛未通过/)
  assert.throws(() => checkFleetProject({ ...p, reviews: { foreign: ratings } }))
  assert.throws(() => checkFleetProject({ ...p, reviews: { [run]: { p3: 8 } } }))
})
