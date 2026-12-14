import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaults as s } from '../src/bell/rules.ts'
import { attempt, replay } from '../src/bell/pilot.ts'
import { hashGame } from '../src/bell/game.ts'
import { saveTake } from '../src/bell/session.ts'
import { explore, drift, split } from '../src/canvas/decisions.ts'
import { follow, horizon } from '../src/canvas/after.ts'

test('continuations preserve both original prefixes, replay exactly and stop at a common gameplay objective', () => {
  for (const seed of [7, 12]) {
    const journey = explore(s, seed)
    assert.equal(journey.list.length, 8)
    for (const [i, mark] of journey.list.entries()) {
      const c = split(journey, i)!
      const old = hashGame(c.before)
      const out = follow(c)
      for (const [index, l] of out.lanes.entries()) {
        assert.ok(l.arrived)
        assert(l.elapsed >= 1 && l.elapsed <= horizon + drift + 1)
        assert.equal(l.game.t, l.reel.inputs.length)
        assert.deepEqual(l.reel.inputs.slice(0, mark.at), journey.inputs.slice(0, mark.at))
        const short = c.lanes[index].reel.inputs
        const overlap = Math.min(short.length, l.reel.inputs.length)
        assert.deepEqual(l.reel.inputs.slice(0, overlap), short.slice(0, overlap))
        assert.equal(l.game.completed, c.before.completed + 1 + out.count)
        assert.equal(l.score, l.game.score - c.before.score)
        assert.equal(l.elapsed, l.game.t - c.chosen.at)
        const loaded = replay(s, seed, l.reel.inputs)
        assert.equal(hashGame(loaded), hashGame(l.game))
        assert.equal(hashGame(l.reel.read(out.end)), hashGame(l.game))
        assert.equal(hashGame(l.reel.read(mark.at)), old)
      }
      assert.equal(hashGame(c.before), old)
    }
  }
})
test('a faster exit can cost points, and completing the chosen route can reverse the tradeoff', () => {
  const row = explore(s, 7)
  const gate = follow(split(row, row.best)!)
  assert.equal(gate.count, 0)
  assert.equal(gate.lanes[1].elapsed, 1)
  const last = row.list.map((m, i) => ({ m, i })).filter(x => x.m.stage === 5)
  const early = follow(split(row, last[0].i)!)
  assert.deepEqual(
    early.lanes.map(x => [x.elapsed, x.score]),
    [
      [348, 2540],
      [269, 2240],
    ],
  )
  const late = follow(split(row, last[1].i)!)
  assert(late.lanes[1].score > late.lanes[0].score)
  assert(late.lanes[0].elapsed < late.lanes[1].elapsed)
  assert(early.lanes[0].elapsed > early.lanes[1].elapsed)
})
test('on a hard player trace every takeover point reproduces the hard simulation and never appends to the input', () => {
  const a = attempt(s, 7, 'guide', { hard: true, record: true })
  const take = saveTake(replay(s, 7, a.trace, a.trace.length, true), a.trace, false)
  const row = explore(s, 7, take)
  const last = structuredClone(take)
  const c = split(row, row.list.length - 1)!
  const after = follow(c)
  for (const l of after.lanes) {
    for (const pos of [c.begin, c.chosen.at, c.chosen.at + 1, c.end, after.end]) {
      const restored = replay(s, 7, l.reel.inputs, pos, true)
      assert(restored.hard)
      assert.equal(hashGame(l.reel.read(pos)), hashGame(restored))
    }
  }
  assert.deepEqual(take, last)
})

import { auditChoices } from '../src/bell/fork.ts'
import { gate } from '../src/bell/review.ts'
import type { Book } from '../src/canvas/flow.ts'
import example from '../src/canvas/example.json' with { type: 'json' }
const fixture = example as unknown as Book
test('both endpoints have shortcuts and slower paths can earn more on a matched development rollout', () => {
  const a = fixture.reviews[0].candidates[0]
  assert.deepEqual(a.forks, { points: 8, paired: 8, back: 3, forward: 5, trade: 7 })
  for (const c of fixture.reviews[0].candidates) {
    assert.deepEqual(auditChoices(c.spec, c.hold.proof!.seed), c.forks)
  }
  const fast = {
    ...a,
    train: { ...a.train, score: a.train.score + 3 },
    hold: { ...a.hold, score: a.hold.score + 3 },
  }
  assert.deepEqual(gate(fast, a, 'depth'), [])
  for (const patch of [{ back: 0 }, { forward: 0 }, { paired: 2 }, { trade: 0 }]) {
    const bad = { ...fast, forks: { ...a.forks!, ...patch } }
    assert(gate(bad, a, 'depth').includes('白铃推演缺少两种落点各自的捷径或取舍'))
    assert(!gate(bad, a, 'ease').some(t => t.includes('白铃')))
  }
})
test('the scorecard mirrors the actual time and score outcomes, excluding very small timing differences', () => {
  for (const c of fixture.reviews[0].candidates) {
    const q = explore(c.spec, c.hold.proof!.seed)
    const rows = q.list.map((_, i) => follow(split(q, i)!).lanes).filter(list => list.every(l => l.arrived))
    const faster = rows.filter(([j, k]) => k.elapsed - j.elapsed >= 12)
    const other = rows.filter(([j, k]) => j.elapsed - k.elapsed >= 12)
    assert.equal(faster.length, c.forks?.back)
    assert.equal(other.length, c.forks?.forward)
    assert.equal(
      c.forks?.trade,
      faster.filter(([j, k]) => k.score - j.score >= 100).length +
        other.filter(([j, k]) => j.score - k.score >= 100).length,
    )
  }
})
test('the separation marker is the maximum measured while both branches remain playable, not a fixed edit point', () => {
  const q = explore(s, 7)
  const scene = split(
    q,
    q.list.findIndex(c => c.stage === 5 && c.line === 1),
  )!
  const f = follow(scene)
  const [left, right] = f.lanes
  assert(f.peak !== undefined && f.peak >= scene.end && f.peak < f.end)
  const spread = (at: number) => {
    const j = replay(s, 7, left.reel.inputs, at)
    const k = replay(s, 7, right.reel.inputs, at)
    return Math.round(Math.hypot(j.x - k.x, j.y - k.y))
  }
  assert.equal(spread(f.peak), f.distance)
  assert.equal(f.distance, 633)
  for (let t = scene.end; t < Math.min(left.game.t, right.game.t); t += 13) assert(spread(t) <= f.distance)
  const gate = follow(split(q, q.best)!)
  assert.equal(gate.peak, undefined)
})
