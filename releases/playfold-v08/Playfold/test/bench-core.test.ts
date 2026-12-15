import test from 'node:test'
import assert from 'node:assert/strict'
import type { Line } from '../src/pipeline/line.ts'
import { portable, importLine, checkLine } from '../src/pipeline/check.ts'
import {
  currentBook,
  edition,
  issueProduction,
  saveBook,
  productionReport,
  type Receipt,
} from '../src/pipeline/production.ts'
import { study, confirmDecision, recheck } from '../src/pipeline/evolve.ts'
import { switchTest, toggleGrace } from '../src/pipeline/bench/choice.ts'
import { experiment } from '../src/pipeline/bench/reels.ts'
import { checks, mechanisms, compareCases, validReceipt } from '../src/pipeline/bench/mechanisms.ts'
import { qualityBench } from '../src/pipeline/bench/report.ts'
import { guideBench } from '../src/pipeline/bench/guidance.ts'
import { recordReview } from '../src/pipeline/bench/actions.ts'
import {
  reviewRows,
  reviewVersion,
  expert,
  grade,
  type Review,
  type Ratings,
} from '../src/pipeline/bench/review.ts'
import { fingerprint } from '../src/tide/design.ts'
import voyage from '../src/pipeline/voyage74.json' with { type: 'json' }
import old from '../src/pipeline/voyage.json' with { type: 'json' }
import wind from '../src/pipeline/wind.json' with { type: 'json' }
import sigil from '../src/pipeline/spire.json' with { type: 'json' }

const [p, legacy, air, board] = [voyage, old, wind, sigil] as unknown as Line[]
const pick = p.rounds.find(r => r.bench?.core?.gained.includes('X07'))!
const base = pick.candidates[0].d
const next = pick.candidates[pick.best].d
const sheet = (ratings: Ratings): Review => ({ version: reviewVersion, edition: edition(p), ratings })
// Boundary cases only. No entries go into a workspace, artifact or real session.
function complete(): Ratings {
  const r: Ratings = { evidence: 'automated test fixture', g1: 1, g2: 1, g3: 1, p1: 3, p2: 4, p3: 3 }
  for (const k of expert) {
    r['r1_' + k] = 3
    r['r2_' + k] = 3
  }
  return r
}

test('paired inputs reverse the useful payoff within, and only within, the actual two-second window', () => {
  const id = fingerprint(p.d)
  const x = switchTest(p.d, 17, true)!
  assert(x.changed)
  assert.deepEqual(x.keys, { dust: '>J<', shield: '>JJ' })
  assert.deepEqual(
    x.rows.map(r => r.hold),
    [0, 246, 247, 300, 366, 367, 420],
  )
  assert.deepEqual(
    x.rows.map(r => r.winner),
    ['dust', 'dust', 'shield', 'shield', 'shield', 'neither', 'neither'],
  )
  const b = toggleGrace(p.d)
  const lost = switchTest(b, 17, true)!
  assert(!lost.changed)
  assert.equal(lost.chart, x.chart)
  assert.deepEqual(lost.keys, x.keys)
  assert.equal(lost.rows[3].winner, 'neither')
  const original = experiment(p.d)!,
    altered = experiment(p.d, 1, true)!
  assert.deepEqual(
    original.shots.map(s => s.passed),
    [false, true],
  )
  assert.deepEqual(
    altered.shots.map(s => s.passed),
    [false, false],
  )
  assert.deepEqual(
    original.shots.map(s => s.reel.trace),
    altered.shots.map(s => s.reel.trace),
  )
  assert.equal(fingerprint(p.d), id)
  assert.equal(fingerprint(toggleGrace(b)), id)
})

test('only applicable tests run, and the two non-voyage replays use real input ablations', () => {
  const all = new Set([p, air, board].flatMap(x => mechanisms(x.d).proven))
  assert.deepEqual([...all].sort(), Object.keys(checks))
  for (const project of [air, board]) {
    assert.equal(switchTest(project.d), undefined)
    const shots = experiment(project.d)!.shots
    assert.deepEqual(
      shots.map(s => s.passed),
      [true, false],
    )
    assert.equal(shots[0].reel.trace.length, shots[1].reel.trace.length)
    assert.notDeepEqual(shots[0].reel.trace, shots[1].reel.trace)
  }
  const audit = qualityBench(p).mechanisms
  assert.equal(audit.candidate.length, 7)
  assert(audit.candidate.every(x => x.confirmed === 6 && x.total === 6))
  assert.deepEqual(audit.lost, [])
  assert.deepEqual(p.contrasts?.map(fingerprint), [fingerprint(legacy.d)])
  assert.equal(fingerprint(p.versions.at(-1)!.d), fingerprint(legacy.versions.at(-1)!.d))
})

test('a manual choice cannot restore a regression by removing the new receipt', async () => {
  const trial = toggleGrace(next)
  const options = { d: base, trial, focus: pick.focus, no: pick.no, from: pick.from, locks: [], feedback: [] }
  const previous = await study({ ...options, bench: { media: p.media, core: false } })
  assert.equal(previous.gate, 'ready')
  assert.equal(confirmDecision(previous, [], [], undefined, p.media, true), false)
  const current = await study({ ...options, bench: { media: p.media, core: true } })
  assert.notEqual(current.gate, 'ready')
  assert(current.candidates[1].blocked.some(x => x.includes('星砂与护幕')))
  assert.equal(await recheck(current, undefined, p.media), current.tests)
  const r = compareCases(base, trial, 17, 41)
  assert.deepEqual(r.lost, ['X01'])
  assert(validReceipt(r, true))
  assert(!validReceipt({ ...r, lost: [] }, true))
  assert(!validReceipt({ ...r, hold: r.sample }, true))
})

test('restore pre-core history, reject invalid seeds and recompute tampered choice evidence', async () => {
  checkLine(importLine(portable(legacy)), true)
  assert(legacy.rounds.every(r => !r.bench?.core))
  assert.equal(await recheck(legacy.rounds[0], undefined, legacy.media), legacy.rounds[0].tests)
  const restored = importLine(portable(structuredClone(p)))
  const r = restored.rounds.find(x => x.no === pick.no)!
  const saved = r.bench!.core!
  saved.hold.seed++
  assert.throws(() => checkLine(restored, true))
  const changed = structuredClone(pick)
  for (const group of [changed.bench!.core!.sample, changed.bench!.core!.hold]) {
    group.from = group.from.filter(k => k !== 'X00')
    group.to = group.to!.filter(k => k !== 'X00')
  }
  assert(validReceipt(changed.bench!.core!, true))
  await assert.rejects(recheck(changed, undefined, p.media), /Bench/)
  assert.equal(confirmDecision(changed, [], [], undefined, p.media, true), false)
})

test('a bound rubric survives portable saves without implying player votes or production readiness', () => {
  const ratings = complete()
  const rows = reviewRows({ version: '1.0', data: { 'A-P01-1': {}, 'C-P11-2': ratings } }, edition(p))
  assert.equal(rows.length, 1)
  assert.equal(rows[0].slot, 'C-P11-2')
  const copy = recordReview(p, rows[0])
  const restored = importLine(portable(copy))
  const report = qualityBench(restored)
  assert.equal(report.review.result.Q, 75)
  assert.equal(report.review.result.priority, true)
  assert.equal(report.blind.returned, 0)
  assert.equal(report.productionReady, false)
  assert.equal(currentBook(p).review, undefined)
  assert.deepEqual(currentBook(restored).review, rows[0])
  assert.equal(currentBook({ ...legacy, book: restored.book }).review, undefined)
  assert.throws(() => recordReview(legacy, rows[0]), /本版/)
  assert.throws(() => recordReview(p, sheet({ ...ratings, r1_D01: 5 })))
  assert.throws(() => reviewRows({ version: '1.0', data: { 'A-P12-3': ratings } }, edition(p)))
  assert.throws(() => reviewRows({ ...rows[0], edition: edition(legacy) }, edition(p)))
})

test('only a resolved, evidenced low score steers the next automatic recommendation', () => {
  const partial = { ...complete(), r1_D02: 0 }
  assert.equal(grade(partial).status, '待复核')
  assert.equal(grade(partial).Q, null)
  assert.notEqual(guideBench(recordReview(p, sheet(partial))).source, 'review')
  const resolved = { ...partial, r3_D02: 1 }
  const reviewed = recordReview(p, sheet(resolved))
  assert.equal(grade(resolved).scores.D02, 1)
  assert.equal(guideBench(reviewed).source, 'review')
  assert.equal(guideBench(reviewed).axis, 'depth')
  assert.notEqual(guideBench(recordReview(p, sheet({ ...resolved, evidence: ' ' }))).source, 'review')
  const player = { ...complete(), p1: 0, p2: 1 }
  assert.equal(guideBench(recordReview(p, sheet(player))).axis, 'loop')
  assert.equal(
    qualityBench(recordReview(p, sheet({ ...complete(), r1_D09: 1, r2_D09: 1 }))).intervention?.target,
    'engineering',
  )
})

test('evidenced gate failures override even a prior release, and changing costs cannot hide them', () => {
  const unit: Receipt = {
    people: 5,
    retry: 3,
    understood: 4,
    read: 'pass',
    style: 'pass',
    sound: 'pass',
    stable: 'pass',
    frame: 20,
    load: 1.5,
    memory: 72,
    hours: 1,
    fees: 2,
    rework: 0,
    pixels: 93,
    shots: 10,
  }
  const book = {
    spec: { budget: 101, rate: 80, device: 'test' },
    original: { ...unit },
    repeat: { ...unit },
    setup: 12,
  }
  const approved = issueProduction(saveBook(p, book))
  assert(productionReport(approved).issued)
  for (const key of ['g1', 'g2', 'g3']) {
    const unrated = recordReview(approved, sheet({ [key]: 0 }))
    assert.equal(grade(currentBook(unrated).review!.ratings).Y, null)
    assert(productionReport(unrated).issued)
    const stopped = recordReview(approved, sheet({ [key]: 0, evidence: 'QA only' }))
    assert.equal(currentBook(stopped).issued, undefined)
    const report = qualityBench(stopped)
    assert.equal(report.review.result.Y, 0)
    assert.equal(report.review.result.Q, null)
    assert.equal(report.productionReady, false)
    assert(report.missing[0].includes(key.toUpperCase()))
    assert.equal(report.findings[key === 'g2' ? 'gameplay' : 'engineering'].state, 'fail')
    assert.throws(() => issueProduction(stopped), /人工评审/)
    assert(!productionReport(saveBook(stopped, book)).ready)
    const retested = recordReview(stopped, sheet(complete()))
    assert(productionReport(retested).ready)
    assert(!productionReport(retested).issued)
  }
})
