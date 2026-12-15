import test from 'node:test'
import assert from 'node:assert/strict'
import {
  type Sheet,
  type TestPair,
  type PickSide,
  type Review,
  checkReview,
  readSheet,
  idOf,
  surveySeed,
  testRun,
} from '../src/tide/survey.ts'
import { replay } from '../src/tide/pilot.ts'
import { RIGHT, LEFT, J, K } from '../src/tide/world.ts'
import { type Design, base, partner, fingerprint } from '../src/tide/design.ts'
import {
  type Line,
  acceptSurvey,
  beginReplication,
  finishReplication,
  cancelReplication,
  produce,
  start,
  block,
} from '../src/pipeline/line.ts'
import { confirmDecision } from '../src/pipeline/evolve.ts'
import { qualityBench } from '../src/pipeline/bench/report.ts'
import {
  bounds,
  judge,
  learn,
  verified,
  pairReviews,
  playerDirection,
  ordered,
  designs,
} from '../src/pipeline/enjoy.ts'
import { checkLine, importLine, portable } from '../src/pipeline/check.ts'
import { labPair } from '../src/pipeline/producer.ts'
import { mentionsReplication, replicationSize } from '../src/pipeline/replication.ts'
import data from '../src/pipeline/spire.json' with { type: 'json' }

// Synthetic fixtures measure the decision procedure, never human taste. No sample is persisted.
const p = data as unknown as Line
const pair = labPair(p)!
function play(d: Design, n: number, extra = false, offset = 0) {
  const keys = Array<number>(347 + offset).fill(0)
  const seq = [RIGHT, J, K, LEFT, J, K, RIGHT]
  seq.forEach((k, i) => {
    keys[offset + 4 + i * 38 + (i === 1 ? n % 31 : i === 2 ? Math.floor(n / 31) : 0)] = k
  })
  const g = replay(d, surveySeed + (extra ? 313 : 0), keys)
  return testRun(g, keys)
}
function paper(pair: TestPair, i: number, reverse = !!(i % 2)): Sheet {
  const a = play(pair.a, i),
    b = play(pair.b, i + 100)
  const pick = reverse ? 'a' : 'b'
  return {
    format: 'playfold-tide-pair-1',
    runs: reverse ? [b, a] : [a, b],
    choice: pick,
    enjoy: pick,
    again: { side: pick, run: play(pair.b, i + 217, true) },
    ratings: { depth: pick },
  }
}
const many = (pair: TestPair, n = 16) => Array.from({ length: n }, (_, i) => paper(pair, i))
const visible: TestPair = { a: p.d, b: { ...p.d, hero: partner(p.d) } }
const rows = many(visible).map(x => readSheet(visible, x))
test('blind answers round trip, side, exposure, active play and opt-out survive reverse presentation', () => {
  const a = readSheet(pair, paper(pair, 0, false))
  const b = readSheet(pair, paper(pair, 0, true))
  checkReview(a)
  checkReview(b)
  assert.deepEqual({ ...a, reversed: true }, b)
  assert(a.first.exposed && a.second.exposed)
  assert.equal(a.again?.side, 'b')
  const reversed = ordered([a], a.b, a.a)[0]
  assert.equal(reversed.enjoy, 'a')
  assert.equal(reversed.again?.side, 'a')
  assert.equal(reversed.ratings.depth, 'a')
  assert.equal(idOf(reversed), idOf(a))
  const skip = readSheet(pair, { ...paper(pair, 3), again: { side: 'skip' } })
  assert.equal(skip.again?.side, 'skip')
  const raw = paper(pair, 0)
  assert.throws(() => readSheet(pair, { ...raw, again: { side: 'b', run: raw.runs[1] } }), /重复/)
  assert.throws(
    () => readSheet(pair, { ...raw, again: { side: 'b', run: play(pair.b, 217, false) } }),
    /复现/,
  )
  assert.throws(() => readSheet(pair, { ...raw, again: { side: 'a', run: play(pair.b, 9, true) } }))
  assert.throws(() => checkReview({ ...b, first: { ...a.first, exposed: 0 as unknown as boolean } }))
  assert.throws(() => checkReview({ ...a, again: { side: 'skip', trial: true } as any }))
})
test('an unseen ending cannot be distinguished from the opening by either trace', () => {
  const x = { a: p.d, b: { ...p.d, lines: { ...p.d.lines, farewell: '初夏再会。' } } }
  const data = many(x).map(k => readSheet(x, k))
  assert(data.every(r => r.first.exposed === false && r.second.exposed === false))
  const r = judge(data)
  assert.equal(r.unseen, 16)
  assert.equal(r.direct.valid, 0)
  assert.equal(r.again.valid, 0)
  assert.equal(r.call, 'thin')
  assert.equal(playerDirection(data, x.a).seen, 0)
  assert.equal(learn(data, new Map([x.a, x.b].map(x => [fingerprint(x), x]))).labels, 0)
  assert.equal(judge(rows.map(r => ({ ...r, first: { ...r.first, exposed: false } }))).n, 0)
})
test('same run cannot earn votes by swapping sides, appending idle frames, recycling an extra run or changing a vote', () => {
  const one = paper(pair, 0, false),
    two = paper(pair, 1, false)
  const first = acceptSurvey(p, pair, [one, paper(pair, 0, true), { ...one, choice: 'a' }])
  assert.equal(first.reviews?.length, 1)
  for (const other of [
    { ...two, runs: [play(pair.a, 0, false, 10), two.runs[1]] },
    { ...two, again: one.again },
    one,
  ]) {
    assert.throws(() => acceptSurvey(first, pair, [other]), /已收录/)
  }
  const loaded = acceptSurvey(first, pair, [two])
  checkLine(loaded)
  assert.equal(verified(loaded).length, 2)
  const portableFile = portable(loaded)
  assert(!JSON.stringify(portableFile).includes(two.runs[1].keys))
  const copy = importLine(portableFile)
  checkLine(copy)
  assert.equal(verified(copy).length, 0)
  const returned = acceptSurvey(copy, pair, [two, one])
  checkLine(returned)
  assert.equal(returned.reviews?.length, 2)
  assert.equal(pairReviews(returned, pair).length, 2)
  assert.equal(pairReviews(returned, { a: pair.b, b: pair.a })[0].enjoy, 'a')
  assert.equal(judge([...rows, ...rows]).n, rows.length)
})
test('an apparent win among exposed players cannot override a reversed overall preference', () => {
  const reached = rows.map((r, i) => ({ ...r, enjoy: i < 3 ? ('a' as const) : ('b' as const) }))
  assert.equal(judge(reached).call, 'b')
  const missed = rows
    .slice(0, 11)
    .map((r, i) => ({ ...r, enjoy: 'a' as const, second: { ...r.second, key: 'early' + i, exposed: false } }))
  const list = [...reached, ...missed, ...missed]
  const outcome = judge(list)
  assert.equal(outcome.n, 16)
  assert.equal(outcome.returned, 27)
  assert.equal(outcome.all.first, 27)
  assert.equal(outcome.all.second, 16)
  assert.equal(outcome.direct.b, 13)
  assert.equal(outcome.all.preference.a, 14)
  assert.equal(outcome.call, 'mixed')
  assert(outcome.reasons.some(r => r.includes('方向反转')))
  const reverse = judge(ordered(list, list[0].b, list[0].a))
  assert.equal(reverse.call, 'mixed')
  assert.equal(reverse.all.preference.b, 14)
  assert.equal(reverse.all.first, 16)
  const intent = judge([...reached, ...missed.map(r => ({ ...r, enjoy: 'b' as const }))])
  assert.equal(intent.call, 'b')
})
test('preference gate refuses thin, ambiguous, one-order, contradictory and frustrating evidence', () => {
  assert.equal(judge([]).call, 'waiting')
  assert.equal(judge(rows.slice(1)).call, 'thin')
  assert.equal(judge(rows).call, 'b')
  const unseen = rows.map((r, i) => ({ ...r, first: { ...r.first, key: 'unseen' + i, exposed: false } }))
  const skew = judge([...rows, ...unseen])
  assert.equal(skew.call, 'mixed')
  assert.equal(skew.unseen, rows.length)
  assert(skew.reasons.some(t => t.includes('未超过一半')))
  assert.equal(judge(ordered(rows, rows[0].b, rows[0].a)).call, 'a')
  assert.equal(judge(rows.map(r => ({ ...r, reversed: false }))).call, 'thin')
  assert.equal(judge(rows.map(r => ({ ...r, again: { side: 'skip' } }))).call, 'thin')
  assert.equal(judge(rows.map(r => ({ ...r, choice: 'tie' }))).call, 'thin')
  assert.equal(judge(rows.map(r => ({ ...r, choice: 'a' }))).call, 'mixed')
  assert.equal(judge(rows.map(r => ({ ...r, enjoy: r.reversed ? 'a' : 'b' }))).call, 'mixed')
  const changed = rows.map(r => ({
    ...r,
    second: { ...r.second, board: { ...r.second.board!, attempts: 9 } },
  }))
  assert.equal(judge(changed).call, 'mixed')
  assert(judge(changed).reasons.some(s => s.includes('卡在星台')))
  const warning = rows.map(r => ({
    ...r,
    second: { ...r.second, flight: { done: 1, assists: 1, casts: 1, combos: 0, resets: 1, frames: 150 } },
  }))
  assert(judge(warning).reasons.some(s => s.includes('求助引航')))
  const partial = rows.map((r, i) => ({ ...r, again: i < 8 ? ({ side: 'skip' } as const) : r.again }))
  assert.equal(judge(partial).call, 'b')
  assert(bounds(9, 16)[0] < 0.5)
  assert(bounds(14, 16)[0] > 0.5)
  assert.deepEqual(bounds(0, 0), [0, 1])
  const conflict = rows.map((r, i) => ({
    ...r,
    again: i < 8 ? ({ side: 'skip' } as const) : r.again,
    enjoy: (i >= 12 ? 'a' : 'b') as PickSide,
  }))
  assert(judge(conflict).reasons.some(s => s.includes('过半加玩记录')))
})
test('RSI can recheck the exact blind winner against the mainline without changing neutral machine scores or bypassing locks', async () => {
  const candidate = acceptSurvey(p, visible, many(visible))
  checkLine(candidate)
  const selected = playerDirection(verified(candidate), candidate.d)
  const key = fingerprint(visible.b)
  assert.deepEqual(selected.preferred, [key])
  assert.equal(designs(candidate).has(key), true)
  const out = await produce(start(candidate, { kind: 'study', limit: 1 }))
  checkLine(out)
  const r = out.rounds[0]
  assert.equal(r.origin, '双版盲测', JSON.stringify([r.reason, r.candidates.map(x => x.blocked)]))
  assert.equal(fingerprint(r.candidates[r.best].d), key)
  assert.equal(r.gate, 'ready', r.reason)
  assert.equal(confirmDecision(r, [], selected.preferred), true)
  assert.equal(confirmDecision(r, []), false)
  assert.equal(fingerprint(out.d), key)
  assert.deepEqual(playerDirection(verified(out), out.d).rejected, [fingerprint(p.d)])
  const from = out.versions.find(v => fingerprint(v.d) === fingerprint(p.d))!
  assert(from)
  const comparison = qualityBench(out, from)
  assert.equal(comparison.blind.call, 'b')
  assert.equal(comparison.blind.again.valid, 16)
  assert.deepEqual(
    comparison.blind.orders.map(o => o.valid),
    [8, 8],
  )
  assert.equal(qualityBench(importLine(portable(out)), from).blind.returned, 0)
  const swap = { a: out.d, b: p.d }
  const contrary = acceptSurvey({ ...out, reviews: [] }, swap, many(swap))
  const report = qualityBench(contrary, from)
  assert.equal(report.findings.fun.state, 'fail')
  assert(!report.productionReady)
  assert(report.missing.some(item => item.includes('盲测支持旧版')))
  const fixed = await produce(start(block(candidate, 'hero'), { kind: 'study', limit: 1 }))
  assert.equal(fixed.d.hero, p.d.hero)
  assert(fixed.rounds[0].candidates.every(x => x.d.hero === p.d.hero))
  assert(!fixed.rounds[0].candidates.some(x => fingerprint(x.d) === key))
  checkLine(fixed)
  const copy = importLine(portable(candidate))
  assert.equal(playerDirection(verified(copy), copy.d).seen, 0)
})
test('ranking learns only from groups with unseen test pairs, both presentation orders and out-of-sample improvement', () => {
  const known = new Map<string, Design>()
  const fixtures: Review[] = []
  let i = 0
  for (const hero of ['courier', 'warden'] as const)
    for (const terrain of ['bank', 'terrace', 'isles'] as const) {
      const a: Design = { ...base, hero, terrain, signal: 'plain' }
      const b: Design = { ...a, signal: 'stage' }
      known.set(fingerprint(a), a)
      known.set(fingerprint(b), b)
      for (let n = 0; n < 4; n++)
        fixtures.push({
          ...rows[i++ % rows.length],
          a: fingerprint(a),
          b: fingerprint(b),
          first: { ...rows[0].first, key: i + '-a' },
          second: { ...rows[0].second, key: i + '-b' },
        })
    }
  const report = learn(fixtures, known)
  assert(report.active)
  assert.equal(report.pairs, 6)
  assert.equal(report.labels, 24)
  assert(report.error! < 0.24)
  assert.equal(report.ranked[0].name, '信号预演')
  const [a, b] = [...known.values()]
  assert(report.estimate(a, b)! > 0.5)
  assert(Math.abs(report.estimate(a, b)! + report.estimate(b, a)! - 1) < 1e-10)
  assert(!learn(fixtures.slice(1), known).ready)
  assert(
    !learn(
      fixtures.map(r => ({ ...r, reversed: true })),
      known,
    ).ready,
  )
  const mixed = learn(
    fixtures.map((r, i) => ({ ...r, enjoy: i % 2 ? 'a' : 'b' })),
    known,
  )
  assert(mixed.ready && !mixed.active)
  assert.equal(mixed.estimate(a, b), null)
  assert(!learn(fixtures, new Map()).ready)
})

test('tolerating the better of two bad versions and explicitly noticing no change cannot certify fun', () => {
  const raw = paper(visible, 1, true)
  const r = readSheet(visible, { ...raw, motive: 'rescue', impressions: ['want', 'stop'] })
  checkReview(r)
  assert.equal(r.first.impression, 'stop')
  assert.equal(r.second.impression, 'want')
  assert.equal(ordered([r], r.b, r.a)[0].motive, 'rescue')
  const dislike = judge(rows.map(item => ({ ...item, second: { ...item.second, impression: 'stop' } })))
  assert.equal(dislike.call, 'mixed')
  assert(dislike.reasons.some(s => s.includes('提前结束')))
  const equal = judge(rows.map(item => ({ ...item, motive: 'same' })))
  assert.equal(equal.unnoticed, 16)
  assert.equal(equal.direct.valid, 0)
  assert.equal(equal.n, 0)
  const reasons = judge(rows.map(item => ({ ...item, motive: 'craft' })))
  assert.equal(reasons.drivers[0].b, 16)
  assert.throws(() => readSheet(pair, { ...raw, motive: 'owner' }))
  assert.throws(() => readSheet(visible, { ...raw, impressions: ['want', false] }))
  assert.throws(() => checkReview({ ...r, first: { ...r.first, impression: 'bogus' } } as any))
})

test('fixed-size studies reserve both cohorts before seeing votes and reject partial or duplicate replies', () => {
  const locked = beginReplication(p, visible, 16)
  checkLine(locked)
  assert.equal(locked.replications?.[0].size, 16)
  assert.equal(verified(locked).length, 0)
  assert.throws(() => beginReplication(p, visible, 15))
  assert.throws(() => beginReplication(locked, { a: visible.b, b: visible.a }, 24))
  assert.throws(() => acceptSurvey(locked, visible, [paper(visible, 0)]), /同时交回/)
  const orig = many(visible)
  const more = Array.from({ length: 16 }, (_, i) => paper(visible, i + 16))
  assert.throws(() => finishReplication(locked, visible, orig.slice(1), more), /各选满/)
  assert.throws(() => finishReplication(locked, visible, orig, orig), /重复/)
  const replayed = { ...more[0], runs: [orig[0].runs[0], more[0].runs[1]] }
  assert.throws(() => finishReplication(locked, visible, orig, [replayed, ...more.slice(1)]), /重复/)
  assert.throws(() =>
    finishReplication(locked, visible, orig, [{ ...more[0], again: undefined }, ...more.slice(1)]),
  )
  assert.equal(locked.reviews?.length || 0, 0)
  assert.equal(verified(beginReplication(acceptSurvey(p, visible, orig), visible, 16)).length, 0)
  const stop = cancelReplication(locked, visible)
  assert.equal(acceptSurvey(stop, visible, orig).reviews?.length, 16)
  const prior = beginReplication(acceptSurvey(p, visible, [orig[0]]), visible, 16)
  assert.throws(() => finishReplication(prior, visible, orig, more), /重复/)
})

test('a precommitted study gates the aggregate, reproduces after import, and never counts one reverified half', () => {
  const first = many(visible)
  const other = Array.from({ length: 16 }, (_, i) => paper(visible, i + 16))
  const start = beginReplication(p, visible, 16)
  const x = finishReplication(start, visible, first, other)
  checkLine(x)
  const r = judge(pairReviews(x, visible))
  assert.equal(r.replication?.winner, 'b')
  assert.equal(r.call, 'b')
  assert.equal(r.replication?.first.returned, 16)
  assert.equal(r.replication?.second.returned, 16)
  const swap = { a: visible.b, b: visible.a }
  assert.equal(judge(pairReviews(x, swap)).replication?.winner, 'a')
  assert.equal(playerDirection(verified(x), visible.a).preferred[0], fingerprint(visible.b))
  assert.throws(() => cancelReplication(x, visible))
  const restored = importLine(portable(x))
  assert.equal(verified(restored).length, 0)
  const half = acceptSurvey(restored, visible, other)
  checkLine(half)
  assert.equal(verified(half).length, 0)
  assert.equal(judge(pairReviews(half, visible)).call, 'waiting')
  assert.throws(() => acceptSurvey(half, visible, [{ ...first[0], enjoy: 'tie' }]), /分批摘要不一致/)
  assert.throws(() => acceptSurvey(half, visible, [paper(visible, 33)]), /请先复核/)
  const all = acceptSurvey(half, swap, first)
  checkLine(all)
  assert.deepEqual(judge(pairReviews(all, visible)), r)
  const broken = structuredClone(x)
  broken.replications![0].groups![1][0] = broken.replications![0].groups![0][0]
  assert.throws(() => checkLine(broken), /分批复验/)
  const noInput = structuredClone(x)
  noInput.reviews!.pop()
  assert.throws(() => checkLine(noInput))
  assert(!JSON.stringify(portable(x)).includes(other[0].runs[0].keys))
})

test('a majority in the pooled replies cannot rescue a failed second cohort or quietly influence RSI', () => {
  const first = many(visible)
  const other = Array.from({ length: 16 }, (_, i) => paper(visible, i + 16))
  const questionable = other.map((x, i) =>
    i < 8 ? x : { ...x, enjoy: (x.enjoy === 'a' ? 'b' : 'a') as PickSide },
  )
  const ordinary = judge([...first, ...questionable].map(r => readSheet(visible, r)))
  assert.equal(ordinary.call, 'b')
  const project = finishReplication(beginReplication(p, visible, 16), visible, first, questionable)
  checkLine(project)
  const combo = judge(pairReviews(project, visible))
  assert.equal(combo.replication?.first.call, 'b')
  assert.equal(combo.replication?.second.call, 'mixed')
  assert.equal(combo.replication?.pooled.call, 'b')
  assert.equal(combo.call, 'mixed')
  assert.equal(combo.replication?.winner, null)
  assert.deepEqual(playerDirection(verified(project), visible.a).preferred, [])
  const skipped = other.map(x => ({ ...x, again: { side: 'skip' } }))
  const thin = finishReplication(beginReplication(p, visible, 16), visible, first, skipped)
  assert.equal(judge(pairReviews(thin, visible)).call, 'thin')
  assert.equal(judge(pairReviews(thin, visible)).returned, 32)
  assert.equal(judge(pairReviews(thin, visible)).replication?.second.again.skip, 16)
})

test('asking about replication never registers it or steals a request for another batch of rules', () => {
  assert(!mentionsReplication('再想两批新玩法，保留操作要求'))
  assert.equal(replicationSize('怎么分批盲测，每批 24 份可以吗？'), undefined)
  assert.equal(replicationSize('不要分批复验，每批16人也不行'), undefined)
  assert.equal(replicationSize('先不做分批复验'), undefined)
  assert.equal(replicationSize('开启分批复验，每批回收二十四份'), 24)
  assert.equal(replicationSize('分批盲测，首测与复测各 48 位玩家'), 48)
  assert.throws(() => replicationSize('分批复验，每批 8 人'), /每批可以/)
})
