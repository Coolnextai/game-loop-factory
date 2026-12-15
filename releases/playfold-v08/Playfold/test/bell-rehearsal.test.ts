import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaults as s, signature, type Spec } from '../src/bell/rules.ts'
import { start, practice, tick, hashGame, CAST, DASH, RIGHT, RETRY } from '../src/bell/game.ts'
import { attempt, replay } from '../src/bell/pilot.ts'
import { friction, incident, beforeIssue, alignProposal, placeName } from '../src/bell/incident.ts'
import { proposals, feedbackFor, personalResults } from '../src/bell/review.ts'
import { saveTake } from '../src/bell/session.ts'
import { projectReel, compatible } from '../src/canvas/reel.ts'
import { type Book, execute, addSession, begin, validReview } from '../src/canvas/flow.ts'
import { checkBook } from '../src/canvas/check.ts'
import example from '../src/canvas/example.json' with { type: 'json' }
const b = example as unknown as Book
function miss(k = 31) {
  const keys = [
    ...Array(120).fill(0),
    DASH,
    ...Array(15).fill(0),
    CAST,
    ...Array(19).fill(0),
    DASH,
    ...Array(k).fill(RIGHT),
    CAST,
  ]
  const g = replay(s, 7, keys)
  return { keys, g, take: saveTake(g, keys, false, 'stuck') }
}
test('practice rewinds to the exact input prefix on the unfinished phrase, with previous achievements intact', () => {
  const { g, keys, take } = miss()
  const f = friction(take)!
  assert.equal(f.kind, 'miss')
  assert.equal(f.line, 1)
  assert.equal(f.stage, 0)
  const previous = beforeIssue(start(s), keys, f)
  assert.equal(previous.completed, 1)
  assert.equal(hashGame(previous), hashGame(replay(s, 7, keys, f.from)))
  for (let i = f.from; i < keys.length; i++) tick(previous, keys[i])
  assert.equal(hashGame(previous), hashGame(g))
  assert.equal(placeName(s, f), '闻风埠 · 第 2 组')
  assert.throws(() => beforeIssue(practice(s, 4), keys, f))
  tick(g, RETRY)
  assert(!incident(g))
})
test('targeted repair moves just the one missed chord and makes the original input work', () => {
  const { take, keys } = miss()
  const point = friction(take)!
  const out = alignProposal(take, point)!
  assert.deepEqual(out, [{ stage: 0, line: 1, dx: -14, dy: 0 }])
  assert.equal(replay({ ...s, notes: out }, 7, keys).completed, 2)
  assert.equal(personalResults({ ...s, notes: out }, s, [take]).improved, 1)
  assert(!alignProposal({ ...take, assisted: true }, point))
  const mistake = miss(17)
  assert(!alignProposal(mistake.take, friction(mistake.take)!))
  const r = proposals(s, 'depth', 'adaptive', [], 2, b.reviews[0].candidates[0].hold, 'stuck', take)
  assert.deepEqual(r[1].spec.notes, out)
  assert(r[1].note.includes('闻风埠'))
  const protectedRows = proposals(s, 'depth', 'adaptive', ['notes'], 2, undefined, 'stuck', take)
  assert(protectedRows.every(v => !v.spec.notes.length))
})
test('feedback is bounded to a valid matching unassisted trace and flows into the next adaptive review', async () => {
  const { take } = miss()
  const wrong = { ...take, hash: '00000000' }
  const assisted = { ...take, assisted: true }
  assert.equal(feedbackFor(s, [assisted, wrong, take]), take)
  assert(!friction(assisted))
  assert(!friction(wrong))
  assert(!feedbackFor({ ...s, radius: 34 }, [take]))
  const reviewed = await execute(begin(addSession(b, take), 'review', 'adaptive'))
  const [r] = reviewed.reviews
  assert.equal(r.candidates[1].spec.notes[0].dx, -14)
  assert.equal(r.candidates[1].improved, 1)
  assert.equal(r.candidates[1].regressionCount, 1)
  assert(!r.applied)
  assert.equal(reviewed.head, 1)
  assert.equal(signature(r.candidates[0].spec), signature(b.draft))
  assert(validReview(reviewed, r))
  checkBook(reviewed)
})
test('each sampled failure opens the same script as the scorecard, then allows taking over just before the incident', () => {
  const r = b.reviews[0]
  for (const bucket of ['train', 'hold'] as const)
    for (let i = 0; i < 3; i++) {
      const item = r.candidates[i]
      const capture = item[bucket].example!
      assert(capture)
      const film = projectReel(r, true, bucket + '-' + i)
      assert.equal(film.source, i)
      assert.equal(film.total, capture.frames)
      assert.equal(film.list[i].seed, capture.seed)
      assert.equal(film.list[i].save.step, capture.line)
      assert.equal(film.list[i].save.stage, capture.stage)
      assert.deepEqual(
        film.list[i].inputs,
        attempt(item.spec, capture.seed, capture.style, { record: true }).trace,
      )
      assert(film.list.every(l => l.inputs === film.list[i].inputs))
      assert.equal(film.list[i].read(film.focus!).phase, 'play')
      assert(film.focus! < film.total)
    }
})
test('a same-input manual replay survives reordering and never silently reverts to standard difficulty', () => {
  const r = b.reviews[0]
  const key = attempt(s, 7, 'novice', { record: true, hard: true }).trace.slice(0, 450)
  const g = replay(s, 7, key, key.length, true)
  const t = saveTake(g, key, false)
  const other = miss().take
  assert(compatible(r, t))
  assert(!compatible(r, { ...t, assisted: true }))
  assert(!compatible(r, { ...t, spec: { ...s, layout: 'arch' } as Spec }))
  for (const rows of [
    [t, other],
    [other, t],
  ]) {
    const film = projectReel(r, true, 'local-' + t.hash, rows)
    assert(film.note?.includes('手动'))
    assert(film.list.every(x => x.hard && x.seed === 7))
    assert.deepEqual(film.list[0].inputs, key)
    assert.equal(hashGame(film.list[0].save), t.hash)
  }
  const unseen = projectReel(r, true, 'local-' + t.hash, [])
  assert(unseen.note?.includes('无法匹配'))
  const canal = projectReel(r, true, 'canal')
  assert.equal(canal.list[0].save.route, 'canal')
  assert.equal(canal.list[0].save.phase, 'won')
})
