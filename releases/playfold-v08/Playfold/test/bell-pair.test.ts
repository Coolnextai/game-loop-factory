import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  tasks,
  pairSeed,
  checkPair,
  recordLeg,
  buildAnswer,
  verifyAnswer,
  tally,
  appendVotes,
  humanGuard,
  type Leg,
  type Pair,
  type Vote,
  type Ballot,
  finished,
  passed,
} from '../src/bell/pair.ts'
import { practice, tick, DASH, CAST } from '../src/bell/game.ts'
import { defaults, type Spec } from '../src/bell/rules.ts'
import { pilot } from '../src/bell/pilot.ts'
import { checkBook, importBook } from '../src/canvas/check.ts'
import { type Book, portableBook, newBook, execute, begin } from '../src/canvas/flow.ts'
import example from '../src/canvas/example.json' with { type: 'json' }
const free: Spec = { ...defaults, voice: 'free' }
const pair: Pair = { base: free, other: defaults, scope: 'mirror' }
const game = (s: Spec, n: number) => {
  const g = practice(s, 4, 'garden', pairSeed)
  const inputs = [DASH, ...Array(20 + n).fill(0), CAST, ...Array(180).fill(0)]
  for (const x of inputs) tick(g, x)
  return recordLeg(g, 'mirror', inputs)!
}
function fixture(n: number, reverse = false, prefer: Ballot = 0) {
  const legs: [Leg, Leg] = [game(free, n), game(defaults, n + 10)]
  if (reverse) legs.reverse()
  return buildAnswer(
    pair,
    reverse,
    legs,
    prefer === 2 ? 2 : reverse ? (prefer === 0 ? 1 : 0) : prefer,
    'control',
  )
}
test('paired studies can reach each segment exit using the playable game simulation', () => {
  for (const k of ['intro', 'mirror', 'finale'] as const) {
    const g = practice(defaults, tasks[k].stage, 'garden', pairSeed)
    const bot = pilot(),
      keys: number[] = []
    while (!finished(g, k)) {
      const input = bot(g)
      keys.push(input)
      tick(g, input)
    }
    assert(passed(g, k))
    const result = recordLeg(g, k, keys)!
    assert(result && result.hash)
    assert.equal(result.frames, g.t)
  }
})
test('answers must match the original rules, segment, trace and amount of input', () => {
  const t = fixture(1)
  const v = verifyAnswer(pair, t)
  assert.equal(v.order.length, 2)
  assert(!('runs' in v))
  assert.throws(() => checkPair({ ...pair, other: free }))
  assert.throws(() => verifyAnswer({ ...pair, scope: 'intro' }, t))
  assert.throws(() => verifyAnswer({ ...pair, other: { ...defaults, pulse: 118 } }, t))
  const tampered = structuredClone(t)
  tampered.runs[1].inputs[0] = 1024
  assert.throws(() => verifyAnswer(pair, tampered))
  const shallow = structuredClone(t)
  shallow.runs[1].frames = 20
  assert.throws(() => verifyAnswer(pair, shallow))
  const tooMuch = structuredClone(t)
  tooMuch.runs[0].inputs.push(1024 * 100000)
  assert.throws(() => verifyAnswer(pair, tooMuch))
  assert.throws(() => verifyAnswer(pair, { ...t, choice: 'none' }))
  assert.throws(() => verifyAnswer(pair, { ...t, reason: 'other' }))
  assert.throws(() => verifyAnswer(pair, { ...t, order: [...t.order].reverse() }))
})
test('reversing presentation preserves the preference, duplicate outcomes cannot add votes', () => {
  const v = verifyAnswer(pair, fixture(1))
  const same = verifyAnswer(pair, fixture(1, true))
  const other = verifyAnswer(pair, fixture(2, true))
  const tie = verifyAnswer(pair, fixture(3, true, 2))
  const x = appendVotes([v], [same, v, other, tie])
  assert.equal(x.duplicates, 2)
  assert.equal(x.added, 2)
  const count = tally(x.list, free, defaults, 'mirror')
  assert.equal(count.left, 2)
  assert.equal(count.right, 0)
  assert.equal(count.draws, 1)
  assert.equal(count.both, true)
  assert.equal(count.protectedBase, false)
  assert.equal(tally(x.list, free, defaults, 'intro').total, 0)
  assert.equal(tally(x.list, defaults, free, 'mirror').right, 2)
})
test('blind preference protects the exact baseline only after four decisions and both orders', async () => {
  const votes: Vote[] = [0, 1, 2, 3].map(n => verifyAnswer(pair, fixture(n, false, n === 3 ? 1 : 0)))
  assert.equal(humanGuard(votes, free, defaults).length, 0)
  const order = [...votes.slice(0, 3), verifyAnswer(pair, fixture(6, true, 1))]
  const v = tally(order, free, defaults, 'mirror')
  assert(v.left === 3 && v.right === 1 && v.both && v.protectedBase)
  assert(!humanGuard(order, defaults, free).length)
  assert(!humanGuard(order, free, { ...defaults, radius: 44 }).length)
  const base = { ...newBook('盲测', '白发、晴空、自由收弦', 'auto'), rounds: 1, votes: order }
  const b = await execute(begin(base))
  assert.equal(b.reviews[0].pick, 0)
  assert(b.reviews[0].reason.includes('盲测'))
  assert.equal(b.head, 1)
  assert(!b.reviews[0].applied)
  checkBook(b)
  const restored = importBook(portableBook(b))
  assert.deepEqual(restored.votes, [])
  assert.throws(() => checkBook({ ...(example as unknown as Book), votes: [...order, order[0]] }))
})
