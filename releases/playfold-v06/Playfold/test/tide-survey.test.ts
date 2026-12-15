import test from 'node:test'
import assert from 'node:assert/strict'
import {
  readSheet,
  type Sheet,
  type PickSide,
  checkReview,
  idOf,
  availableRating,
  surveyHint,
  summarizeRatings,
  testRun,
  surveySeed,
} from '../src/tide/survey.ts'
import { type Design, fingerprint } from '../src/tide/design.ts'
import { type Line, acceptSurvey, produce, start, createLine, approve } from '../src/pipeline/line.ts'
import { checkLine, portable, importLine } from '../src/pipeline/check.ts'
import { defaultRequest } from '../src/pipeline/plan.ts'
import { take, replay } from '../src/tide/pilot.ts'
import preset from '../src/pipeline/example.json' with { type: 'json' }
const p = preset as unknown as Line
const round = p.rounds.find(x => x.no === 2)!
const pair = { a: round.candidates[0].d, b: round.candidates[round.best].d }
// Test fixtures only. They never enter the example or a user workspace.
function run(d: Design, delay = 1) {
  const t = take(d, 'keeper', surveySeed)
  const keys = [...Array<number>(delay).fill(0), ...t.trace]
  const g = replay(d, surveySeed, keys)
  return testRun(g, keys.slice(0, g.t))
}
const sheet = (choice: PickSide = 'b', delay = 1): Sheet => ({
  format: 'playfold-tide-pair-1',
  runs: [run(pair.a, delay), run(pair.b, delay)],
  choice,
  ratings: { loop: 'a', content: 'tie', level: 'b' },
})
test('a blind sheet can be reversed without reversing the canonical side of the vote', () => {
  const item = sheet()
  const direct = readSheet(pair, item)
  const reversed = readSheet(pair, {
    ...item,
    runs: [...item.runs].reverse(),
    choice: 'a',
    ratings: { loop: 'b', content: 'tie', level: 'a' },
  })
  checkReview(direct)
  assert.equal(direct.a, fingerprint(pair.a))
  assert.equal(direct.b, fingerprint(pair.b))
  assert.equal(idOf(direct), idOf(reversed))
  assert.deepEqual(direct, { ...reversed, reversed: false })
  assert.equal(direct.choice, 'b')
  assert.equal(direct.ratings.loop, 'a')
  assert.equal(direct.ratings.content, 'tie')
  assert(!('keys' in direct.first))
  const stats = summarizeRatings([direct, reversed], 'loop')
  assert.deepEqual(stats, { left: 2, right: 0, tie: 0, missing: 0 })
  assert.equal(summarizeRatings([reversed], 'depth').missing, 1)
})
test('only a playable replay from each side is eligible, and unseen choices stay unscored', () => {
  const original = sheet()
  const t = take(pair.a, 'keeper', surveySeed)
  const robot = testRun(t.game, t.trace)
  assert.throws(() => readSheet(pair, { ...original, runs: [robot, original.runs[1]] }), /内置脚本/)
  assert.throws(() => readSheet(pair, { ...original, runs: [{ ...robot, end: 'bad' }, original.runs[1]] }))
  assert.throws(() => readSheet(pair, { ...original, ratings: { unknown: 'a' } }))
  assert.throws(() => readSheet(pair, { ...original, email: 'nobody' }))
  assert.throws(() => readSheet(pair, { ...original, runs: [...original.runs, robot] }))
  assert.throws(() => readSheet({ a: pair.a, b: p.d }, original))
  const empty = Array<number>(620).fill(0)
  assert.throws(() => testRun(replay(pair.b, surveySeed, empty), empty))
  const trial = readSheet(pair, original)
  const short = { ...trial.first, rooms: 0 }
  assert(!availableRating(short, trial.second, 'content'))
  assert(!availableRating(short, trial.second, 'loop'))
  assert(availableRating(short, trial.second, 'art'))
})
test('import replays both sessions, stores only a deduplicated summary and influences the next objective', () => {
  const response = sheet()
  const base = acceptSurvey(p, pair, [response, response])
  assert.equal(base.reviews!.length, 1)
  assert.throws(() => acceptSurvey(base, pair, [response]), /已收录/)
  const n = acceptSurvey(base, pair, [response, sheet('b', 2)])
  assert.equal(n.reviews?.length, 2)
  assert.equal(surveyHint(n.reviews!, pair.b).weak, 'loop')
  assert.deepEqual(surveyHint(n.reviews!, pair.b).rejected, [fingerprint(pair.a)])
  assert.equal(surveyHint(n.reviews!, p.d).seen, 0)
  checkLine(n)
  const x = portable(n)
  assert(!JSON.stringify(x.project.reviews).includes(response.runs[0].keys))
  assert.deepEqual(importLine(x).reviews, n.reviews)
  assert.throws(() => checkLine({ ...n, reviews: [base.reviews![0], base.reviews![0]] }))
})
test('a vote against a pending concept does not silently authorize that concept or bypass a designer gate', async () => {
  const a = await produce(start(createLine({ ...defaultRequest, mode: 'director' })))
  const b = await produce(approve(a))
  const pending = await produce(approve(b))
  const r = pending.rounds[0]
  const ab = { a: pending.d, b: r.candidates[r.best].d }
  const answer: Sheet = {
    format: 'playfold-tide-pair-1',
    runs: [run(ab.a), run(ab.b)],
    choice: 'a',
    ratings: { depth: 'b' },
  }
  const added = acceptSurvey(pending, ab, [answer])
  checkLine(added)
  assert.deepEqual(added.rounds, pending.rounds)
  assert.equal(added.rounds[0].accepted, undefined)
  assert.equal(added.versions.length, 1)
  assert.equal(surveyHint(added.reviews!, added.d).weak, 'depth')
})

test('blind comparisons of the return episode must reach the branch in a valid inherited state', async () => {
  const { testStart, isReturnTrial, eligibility } = await import('../src/tide/survey.ts')
  const { create, tick } = await import('../src/tide/world.ts')
  const { input, control } = await import('../src/tide/pilot.ts')
  const pair = { a: p.versions[1].d, b: p.versions[0].d }
  assert(isReturnTrial(pair))
  function play(d: Design) {
    const { seed, entry } = testStart(d, true)
    const g = create(d, seed, entry)
    assert.equal(g.lap, 1)
    const actor = control('saver', seed)
    const keys: number[] = []
    assert(eligibility(g, keys))
    for (let i = 0; i < 4300 && g.screen !== 'lost' && g.screen !== 'won'; i++) {
      const k =
        i < 3 ? 0 : g.screen === 'route' || g.screen === 'post' ? (g.prior & 24 ? 0 : 16) : input(g, actor)
      keys.push(k)
      tick(g, k)
    }
    assert.equal(g.stage.i, 5)
    assert(g.saved && !g.port)
    return testRun(g, keys)
  }
  const raw: Sheet = {
    format: 'playfold-tide-pair-1',
    runs: [play(pair.a), play(pair.b)],
    choice: 'b',
    ratings: { loop: 'a' },
  }
  const vote = readSheet(pair, raw)
  assert.equal(vote.second.decisions, vote.first.decisions + 1)
  checkReview(vote)
  assert.throws(() => readSheet(pair, { ...raw, runs: [run(pair.a), run(pair.b)] }))
})
