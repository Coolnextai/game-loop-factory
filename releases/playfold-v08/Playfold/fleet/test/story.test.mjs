import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT,
  advance,
  alternate,
  command,
  create,
  mechanicOf,
  replay,
  validateSpec,
} from '../src/rules.ts'
import { course, fly, recover, simulate, travel, HZ } from '../src/flight.ts'
import {
  beginBattle,
  checkpointKey,
  createMission,
  forkTime,
  report,
  restore,
  startExit,
  planFrom,
  rescueLimit,
} from '../src/saga.ts'
import { pilot, Transport } from '../src/pilot.ts'
import { campaignProof } from '../src/proof.ts'

const legs = ['contact', 'return', 'carry']
test('Same stick history at different rendering rates yields identical events', () => {
  for (const leg of legs) {
    const c = course(DEFAULT, leg)
    const f = fly(c),
      g = fly(c)
    const drive = (a, n, stick) => {
      for (let i = 0; i < n; i++) travel(a, 1 / n, stick)
    }
    for (let i = 0; i < 42; i++) {
      const stick = { x: Math.sin(i * 1.89), y: Math.cos(i), boost: i % 3 < 2 }
      drive(f, 24, stick)
      drive(g, 144, stick)
    }
    const q = recover(c, g.log)
    assert.deepEqual(f.log, g.log)
    assert.deepEqual(f.events, g.events)
    assert.deepEqual(q.events, g.events)
    assert.equal(f.result, g.result)
    assert.equal(f.s, g.s)
  }
})
test('Steering, collisions, propulsion, route and hard mode affect results', () => {
  for (const leg of legs) {
    const f = simulate(DEFAULT, leg)
    const idle = simulate(DEFAULT, leg, 'idle')
    const cruise = simulate(DEFAULT, leg, 'cruise')
    assert.equal(f.result, 'arrived')
    assert.equal(f.signals, f.course.gates.length)
    assert.ok(f.signals > idle.signals)
    assert.ok(f.step < cruise.step)
    assert.ok(f.course.gates[0].r > course({ ...DEFAULT, hard: true }, leg).gates[0].r)
    if (leg !== 'contact') assert.equal(cruise.result, 'time')
  }
  const f = fly(course(DEFAULT, 'contact'))
  f.course.rocks = [250, 400, 600].map(s => ({ x: 0, y: 0, s, r: 3, phase: 0, roll: 0, dir: 0, kind: 0 }))
  travel(f, 34)
  assert.equal(f.damage, 3)
  assert.equal(f.result, 'lost')
  const s = f.step
  travel(f, 12)
  assert.equal(f.step, s)
})
test('Prologue telemetry affects available charges. The fork never changes prior rounds', () => {
  const a = create(DEFAULT, undefined, { signals: 0, protocol: null })
  const b = create(DEFAULT, undefined, { signals: 3, protocol: 'keep' })
  assert.equal(a.sync + 1, b.sync)
  assert.equal(b.power, 1)
  const c = create(DEFAULT, undefined, { signals: 3, protocol: 'link' })
  advance(b, forkTime(b))
  advance(c, forkTime(c))
  assert.deepEqual(b.results, c.results)
  assert.equal(mechanicOf(b), mechanicOf(c))
  const t = b.schedule.waves[4].start + 0.02
  advance(b, t)
  advance(c, t)
  assert.equal(b.sync, c.sync + 1)
  assert.equal(mechanicOf(c), alternate(DEFAULT))
  command(c, 0)
  assert.equal(c.ordered.length, 2)
  const d = replay(DEFAULT, c.log, t, c.plan)
  assert.deepEqual(d.ordered, c.ordered)
})
test('A checkpoint replays controls. Replaying one ending cannot add rescued ships to the other.', () => {
  for (const protocol of ['keep', 'link']) {
    const m = createMission(DEFAULT)
    m.inbound = simulate(DEFAULT, 'contact')
    m.memory.contact = m.inbound.log
    beginBattle(m)
    m.memory.protocol = protocol
    const f = (m.battle = pilot(m.spec, 'cinema', undefined, planFrom(m)))
    const head = forkTime(f)
    m.memory.stage = 'fork'
    m.memory.log = f.log.filter(x => x.t < head)
    const resume = restore(DEFAULT, m.memory)
    assert.equal(resume.battle.plan.protocol, null)
    assert.equal(resume.battle.t, head)
    m.memory.stage = 'evac'
    m.memory.log = f.log
    const t = new Transport(DEFAULT, f.log, f.plan)
    for (const u of [13, 21, 61, 8, 72, 1, 90, Infinity]) {
      const now = Math.min(f.schedule.duration, u)
      assert.deepEqual(t.seek(now).results, replay(DEFAULT, f.log, now, f.plan).results)
    }
    for (const leg of ['return', 'carry', 'return']) {
      startExit(m, leg)
      m.outbound = simulate(DEFAULT, leg)
      m.memory.last = m.outbound.log
      m.memory.stage = 'final'
      const from = restore(DEFAULT, { ...m.memory, left: 2000 })
      const q = report(from)
      assert.deepEqual(q, report(m))
      assert.equal(q.found, leg === 'return' ? rescueLimit(f) : 0)
      assert.equal(q.total, f.left + q.found)
      assert.ok(q.total <= 2000)
    }
  }
})
test('Malformed histories and bad blueprints are rejected', () => {
  assert.throws(() => recover(course(DEFAULT, 'contact'), [{ step: 0, dx: Infinity, dy: 1, up: 0 }]))
  assert.throws(() => recover(course(DEFAULT, 'contact'), Array(HZ * 80 + 1)))
  assert.throws(() =>
    restore(DEFAULT, { schema: 1, stage: 'final', contact: [], log: [], protocol: 'forged' }),
  )
  assert.throws(() => validateSpec({ ...DEFAULT, story: 'yes' }))
  assert.notEqual(checkpointKey(DEFAULT), checkpointKey({ ...DEFAULT, hard: true }))
})
test('Both difficulty levels clear the independent route sample and replay all decisions', () => {
  for (const hard of [true, false]) {
    const p = campaignProof({ ...DEFAULT, hard }, 20)
    assert.ok(p.replay)
    assert.ok(p.reachable)
    assert.equal(p.loaded, 80)
  }
})
