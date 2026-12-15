import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT, random, validateSpec } from '../src/rules.ts'
import { pilot } from '../src/pilot.ts'
import { fly, course, simulate, recover, travel, pilotStick, crossingState } from '../src/flight.ts'
import { report, checkpointKey, ghostsEarned, restore } from '../src/saga.ts'
import { campaignProof } from '../src/proof.ts'

const d = { ...DEFAULT, mechanic: 'return', story: true, deep: true, counter: true, pursuit: true }
const plan = { signals: 3, protocol: 'keep', early: -1, sampled: true }
const legs = ['return', 'carry']

test('Two clearable intercepts, only during evacuation and only in the new edition', () => {
  assert.throws(() => validateSpec({ ...d, pursuit: 'on' }))
  assert.notEqual(checkpointKey(d), checkpointKey({ ...d, pursuit: false }))
  assert.notEqual(checkpointKey(d), checkpointKey({ ...d, counter: false }))
  assert.equal(course(d, 'contact', 2).crossings.length, 0)
  for (const id of legs) {
    assert.equal(course({ ...d, pursuit: false }, id, 2).crossings.length, 0)
    assert.equal(course({ ...d, deep: false }, id, 2).crossings.length, 0)
    const c = course(d, id, 37)
    assert.equal(c.ghosts, 2)
    assert.equal(c.crossings.length, 2)
    for (const p of c.crossings) {
      assert.ok(p.span / c.cruise / 1.96 > 1.5)
      assert.ok(c.rocks.every(x => x.s <= p.s - p.span - 4 || x.s >= p.s + 72))
      assert.ok(c.gates.every(x => x.s < p.s - p.span || x.s > p.s + 72))
    }
  }
})
test('Holding Q cannot repeat the command. The locked plane stays fixed when the pilot moves', () => {
  const f = fly(course(d, 'return', 2))
  const till = condition => {
    let i = 0
    while (!condition() && i++ < 800 && f.result === 'flying')
      travel(f, 0.07, { ...pilotStick(f, 'straight'), ghost: true })
    assert.ok(condition())
  }
  till(() => crossingState(f))
  assert.equal(f.ghosts, 2)
  const origin = crossingState(f).p.origin
  travel(f, 0.21, { x: 1, y: -1, boost: false })
  assert.equal(crossingState(f).p.origin, origin)
  till(() => f.passes[0].spent != null)
  assert.equal(f.ghosts, 1)
  till(() => f.passes[1]?.finish != null)
  assert.equal(f.ghosts, 1)
  assert.equal(f.passes[1].spent, undefined)
  assert.ok(f.passes[0].clear)
  assert.equal(f.events.filter(e => e.k === 'ghost').length, 1)
  assert.throws(() => recover(course(d, 'return', 2), [{ step: 0, dx: 0, dy: 0, up: 0, q: 3 }]))
})

test('Identical control logs restore hits, timings, charges and outcomes', () => {
  for (const id of legs)
    for (const hard of [true, false])
      for (const style of ['straight', 'adaptive', 'decoy']) {
        const f = simulate({ ...d, hard }, id, style, style === 'decoy' ? 2 : 0)
        const echo = recover(f.course, JSON.parse(JSON.stringify(f.log)))
        for (const field of ['passes', 'damage', 'signals', 'result', 'ghosts', 'events', 'step'])
          assert.deepEqual(echo[field], f[field])
        if (style === 'straight') assert.ok(f.damage > 0)
        else {
          assert.equal(f.damage, 0)
          assert.ok(f.passes.every(x => x.clear))
          assert.equal(f.signals, f.course.gates.length)
          assert.equal(f.events.filter(e => e.k === 'ghost').length, style === 'decoy' ? 2 : 0)
        }
      }
})

test('The flight inherits actual resolved diversions, even when the save invents extra charges', () => {
  const contact = simulate(d, 'contact', 'adaptive').log
  for (const style of ['cinema', 'reserve', 'early']) {
    const b = pilot(d, style, undefined, plan, style === 'reserve' ? 0.06 : undefined)
    const earned = ghostsEarned(b)
    assert.equal(earned, style === 'cinema' ? 1 : style === 'reserve' ? 2 : 0)
    for (const exit of legs) {
      const f = simulate(d, exit, 'decoy', earned)
      const data = {
        schema: 1,
        contact,
        stage: 'final',
        protocol: 'keep',
        log: b.log,
        early: -1,
        exit,
        last: f.log,
        ghosts: 18,
      }
      const a = restore(d, JSON.parse(JSON.stringify(data))).outbound
      assert.equal(a.course.ghosts, earned)
      assert.equal(a.ghosts, 0)
      assert.deepEqual(a.events, f.events)
      assert.ok(a.passes.every(x => x.clear))
    }
  }
})

test('Replay receipts include crossings, both endings and a real benefit over staying on the guide line', () => {
  const stream = random(0x1710832)
  for (const hard of [false, true]) {
    const proof = campaignProof({ ...d, hard, seed: (stream() * 0xffffffff) >>> 0 }, 32)
    assert.ok(proof.replay && proof.reachable)
    assert.equal(proof.pursuit.length, 2)
    for (const p of proof.pursuit) {
      assert.equal(p.manual, p.routes)
      assert.equal(p.decoy, p.routes)
      assert.ok(p.used > 0)
      assert.ok(p.straight < p.routes)
    }
  }
})

test('All 2,000 ships can answer, only on a perfect unbroken rescue', () => {
  const battle = pilot(d, 'focus', undefined, plan, 0.08, 0.23)
  const outbound = simulate(d, 'return', 'adaptive')
  assert.equal(battle.left, 2000)
  assert.equal(report({ spec: d, battle, outbound }).grade, 'constellation')
  for (const delta of [{ damage: 1 }, { linked: 4 }, { passes: [outbound.passes[0]] }]) {
    assert.notEqual(report({ spec: d, battle, outbound: { ...outbound, ...delta } }).grade, 'constellation')
  }
  assert.notEqual(report({ spec: d, battle: { ...battle, left: 1999 }, outbound }).grade, 'constellation')
})
