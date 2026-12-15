import test from 'node:test'
import assert from 'node:assert/strict'
import { brief, commission, revise, tune } from '../src/pipeline/fleet/producer.ts'
import { current, edition, checkFleetProject, type DuelSession } from '../src/pipeline/fleet/record.ts'
import { quality } from '../src/pipeline/bench/fleet.ts'
import { trial } from '../fleet/src/duelPilot.ts'
import { duelBench, DUEL_HOLDOUT, DUEL_SCREEN } from '../fleet/src/duelBench.ts'
import { readDuel } from '../fleet/src/duel.ts'

const original = commission(brief, 'fleet-helm8')
const before = current(original)
const d = tune(before, '加入近舰交锋，驾驶归航号')
const p = revise(original, d, '近舰交锋')
const run = edition(d)

test('Flight controls, results and the new audio bank stay on their own revision', () => {
  checkFleetProject(p)
  assert.ok(d.duel && d.story)
  assert.notEqual(run, edition(before))
  assert.ok(!tune(d, '关闭近舰交锋').duel)
  assert.equal(edition(tune(tune(d, '关闭近舰交锋'), '打开近舰交锋')), run)
  assert.notEqual(edition(tune(d, '仅字幕')), run)
  assert.notEqual(edition(tune(d, '关闭慢镜头')), run)
  assert.equal(edition(tune(tune(d, '关闭慢镜头'), '开启慢镜头')), run)
  assert.notEqual(edition({ ...d, harbor: false }), edition({ ...d, harbor: false, concise: true }))
  assert.ok(tune({ ...d, story: false, duel: false }, '驾驶归航号').duel)
  assert.deepEqual(current(original), before)
  const q = quality(d)
  assert.ok(q.duel)
  assert.equal(q.duel.n, 10)
  assert.equal(q.duel.salt, DUEL_SCREEN)
  assert.notEqual(q.duel.salt, DUEL_HOLDOUT)
  assert.equal(q.duel.policies.length, 8)
  assert.ok(q.findings.fun.facts.some(v => v.includes('仍需独立试玩')))
  assert.equal(quality({ ...d, duel: false }).duel, undefined)
})

test('Studio accepts a recorded win or loss, but no incomplete sector, wrong version or malformed frame counters', () => {
  const sample: DuelSession = {
    run,
    hard: d.hard,
    tape: trial(d, 'relay', 12).s.record,
    renderer: '3D',
    frames: 700,
    seconds: 23.9,
    p95ms: 32.1,
    over50: 6,
    audio: true,
  }
  const check = (v: DuelSession) => checkFleetProject({ ...p, duels: [v] })
  check(sample)
  check({ ...sample, tape: trial(d, 'idle', 18).s.record })
  const first = structuredClone(sample.tape.legs[0])
  delete first.refit
  assert.equal(readDuel(d, { v: 1, legs: [first] }).state, 'refit')
  for (const patch of [
    { run: edition(before) },
    { renderer: '' },
    { frames: -1 },
    { over50: 701 },
    { seconds: 0 },
    { p95ms: Infinity },
    { tape: { v: 1 as const, legs: [first] } },
    { tape: { v: 1 as const, legs: [] } },
  ]) {
    assert.throws(() => check({ ...sample, ...patch }))
  }
  assert.throws(() => checkFleetProject({ ...p, duels: Array(9).fill(sample) }))
})

test('All wins, full clears and deltas come from matched routes, including negative results', () => {
  const b = duelBench(d, 24)
  assert.equal(b.stable, 24 * 8)
  assert.equal(b.reasons.length, 0)
  for (const effect of [b.guard, b.link, b.dash, b.cut, b.slip]) {
    const delta = b.routes.map(
      r => Number(r.outcomes[effect.right].complete) - Number(r.outcomes[effect.left].complete),
    )
    assert.equal(effect.fullGain, delta.filter(x => x === 1).length)
    assert.equal(effect.fullLoss, delta.filter(x => x === -1).length)
    assert.equal(effect.completePoints, Math.round((10000 * (effect.fullGain - effect.fullLoss)) / b.n) / 100)
    assert.ok(effect.completeInterval[0] <= effect.completeInterval[1])
  }
  assert.equal(b.policies[0].meanSeconds, null)
})
