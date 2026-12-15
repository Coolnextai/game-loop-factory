import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT,
  random,
  command,
  create,
  makeSchedule,
  advance,
  partner,
  validateSpec,
} from '../src/rules.ts'
import { checkpointKey } from '../src/saga.ts'
import { checkRoute, bridgeProof } from '../src/proof.ts'
import {
  supply,
  embark,
  advancePort,
  steer,
  quote,
  recordPort,
  replayPort,
  finished,
  verdict,
  possible,
  contracts,
  CIRCUITS,
  JUNCTIONS,
} from '../src/harbor.ts'
import { pilotPort, portBench, portPolicies, verifyPassage } from '../src/portBench.ts'
const spec = {
  ...DEFAULT,
  seed: 2050117,
  tempo: 1,
  mechanic: 'return',
  hard: false,
  story: true,
  deep: true,
  pursuit: true,
  counter: true,
  harbor: true,
  logistics: true,
  grid: 'standard',
}
const plan = { signals: 3, protocol: 'keep', early: -1 }
test('Command: do not spend power outside an active watch, spend exactly once inside it, reset after four waves', () => {
  const schedule = makeSchedule(spec)
  const f = create(spec, schedule, plan)
  assert.ok(command(f, 'bond12'))
  advance(f, schedule.waves[0].start + 0.07)
  f.power = 1
  assert.ok(command(f, 'bond12'))
  f.power = 3
  assert.ok(command(f, 'bond11'))
  assert.equal(f.power, 3)
  assert.equal(command(f, 'bond12'), '')
  assert.equal(f.power, 1)
  assert.equal(partner(f, 1), 2)
  assert.equal(partner(f, 2), 1)
  f.power = 3
  assert.ok(command(f, 'store'))
  assert.equal(f.power, 3)
  advance(f, schedule.waves[4].start + 0.05)
  assert.equal(f.assignment, undefined)
  f.power = 2
  assert.equal(command(f, 'store'), '')
  assert.equal(f.stored, 1)
  assert.equal(f.power, 0)
  assert.equal(f.events.filter(x => x.type === 'route').length, 2)
  const old = { ...spec, logistics: false, harbor: false }
  const legacy = advance(create(old, makeSchedule(old), plan), schedule.waves[0].start + 0.07)
  legacy.power = 3
  assert.ok(command(legacy, 'store'))
  assert.equal(legacy.stored, 0)
  assert.notEqual(checkpointKey(old), checkpointKey(spec))
})
test('Cross-chapter stock is earned, bounded and survives a full mission replay', () => {
  assert.deepEqual(supply(), { power: 3, links: 1, from: 'exercise', contract: 'joint' })
  const outbound = {
    result: 'arrived',
    course: { id: 'return' },
    signals: 3,
    linked: 3,
    damage: 0,
    ghosts: 2,
  }
  assert.deepEqual(supply({ memory: { stage: 'final' }, outbound }), {
    power: 5,
    links: 3,
    from: 'convoy',
    contract: 'convoy',
  })
  assert.deepEqual(
    supply({ memory: { stage: 'final' }, outbound: { ...outbound, result: 'failed' } }),
    supply(),
  )
  const r = checkRoute(spec)
  assert.equal(r.decisions.length, 4)
  for (const x of r.decisions) {
    assert.ok(x.reloaded && x.port.same)
    assert.equal(x.port.stock.from, x.leg === 'return' ? 'convoy' : 'archive')
  }
  const b = bridgeProof(spec, [12, 102, 160, 192, 756, 702])
  assert.ok(b.stable)
  for (const row of b.stats) {
    assert.ok(row.calls > 0)
    assert.equal(row.increased + row.reduced + row.unchanged, row.count)
  }
})
test('Same chart for every task, grid and difficulty. Every chart is solvable at minimum stock', () => {
  const rng = random(0x948cc5)
  for (let i = 0; i < 35; i++) {
    const seed = Math.floor(rng() * 4294967295) + 1
    const chart = embark({ ...spec, seed }).route
    for (const contract of Object.keys(contracts))
      for (const grid of Object.keys(CIRCUITS)) {
        const t = embark(
          { ...spec, seed, grid, hard: true, tempo: 1.35 },
          { ...supply(undefined, contract), power: 2 },
        )
        assert.deepEqual(t.route, chart)
        assert.ok(possible(t), [seed, contract, grid].join(' '))
        t.route[0][0].cost = 80
        assert.deepEqual(embark({ ...spec, seed }).route, chart)
      }
  }
})
test('A pair is only paid upon passage, cancels on steering away, and cannot buy energy', () => {
  const t = embark(spec)
  const lane = t.route[0].findIndex(x => x.kind === 'crew'),
    charge = t.route[0].findIndex(x => x.kind === 'charge')
  steer(t, charge)
  assert.equal(steer(t, 3), false)
  steer(t, lane)
  assert.equal(steer(t, 3), true)
  assert.equal(quote(t).archive, 1)
  assert.equal(t.links, 1)
  steer(t, charge)
  assert.equal(t.dual, false)
  steer(t, lane)
  steer(t, 3)
  advancePort(t, 128)
  assert.deepEqual(replayPort(spec, recordPort(t)), t)
  advancePort(t, t.span - t.tick)
  assert.deepEqual([t.links, t.archive, t.power, t.dual], [0, 1, 1, false])
  const late = embark(spec)
  advancePort(late, late.span - 1)
  steer(late, 0)
  advancePort(late)
  assert.equal(late.history[0].miss, true)
  assert.equal(late.links, 1)
})
test('Exchange refunds only an alternating handover. Buffer changes storage, charge and double costs', () => {
  const exchange = embark({ ...spec, grid: 'exchange' })
  exchange.route[0][1] = { kind: 'crew', cost: 1, value: 2 }
  exchange.route[1][1] = { kind: 'archive', cost: 2, value: 2 }
  advancePort(exchange, exchange.span)
  assert.equal(quote(exchange).rebate, 1)
  advancePort(exchange, exchange.span)
  assert.equal(exchange.power, 1)
  const buffer = embark({ ...spec, grid: 'buffer' })
  assert.equal(buffer.capacity, 7)
  assert.equal(quote(buffer).linkCost, 2)
  buffer.route[0][1] = { kind: 'charge', cost: 0, value: 2 }
  assert.equal(quote(buffer).power, 3)
})
test('Every pilot goes through the same clock and input log at both extreme cadences', () => {
  for (const grid of Object.keys(CIRCUITS))
    for (const [hard, tempo] of [
      [true, 1.35],
      [false, 0.72],
    ])
      for (const policy of Object.keys(portPolicies)) {
        const d = { ...spec, grid, hard, tempo }
        const t = pilotPort(d, supply(), policy)
        assert.ok(finished(t))
        assert.equal(t.tick, t.span * JUNCTIONS)
        assert.deepEqual(replayPort(d, recordPort(t)), t)
        assert.equal(verifyPassage(d, t.log, t.supply).clear, verdict(t).clear)
        assert.ok(t.history.every(p => p.power >= 0 && p.power <= t.capacity))
        if (policy === 'solo') assert.ok(!t.history.some(x => x.dual))
        if (policy === 'fixed') assert.equal(t.log.length, 0)
      }
})
test('Invalid saves and forged commands cannot create a complete passage', () => {
  const save = recordPort(embark(spec))
  for (const update of [
    { schema: 0 },
    { tick: 50000 },
    { tick: -1 },
    { log: [{ at: -2, key: 1 }] },
    { log: [{ at: 0, key: 8 }] },
    { log: [{ at: 1, key: 2 }] },
    { log: [{ at: 0, key: 1 }] },
    {
      tick: 10,
      log: [
        { at: 5, key: 0 },
        { at: 2, key: 1 },
      ],
    },
  ])
    assert.throws(() => replayPort(spec, { ...save, ...update }))
  for (const fields of [
    { links: 4 },
    { power: 0 },
    { power: 2.1 },
    { contract: 'alien' },
    { from: 'convoy' },
  ])
    assert.throws(() => embark(spec, { ...supply(), ...fields }))
  assert.throws(() => validateSpec({ ...spec, grid: 'fuel' }))
})
test('Matched policies use unseen charts and the rule veto cannot be bypassed on a small sample', () => {
  const r = portBench(spec, 12)
  assert.equal(new Set([...r.train, ...r.test, spec.seed]).size, 19)
  assert.equal(r.base.n, 36)
  assert.equal(r.base.replays, r.base.n)
  assert.equal(r.impossible, 0)
  assert.equal(r.adopt, false)
  assert.equal(r.interval.preview.clusters, r.test.length)
  assert.equal(r.gained - r.lost, r.alt.wins - r.base.wins)
  assert.deepEqual(
    r.base.rows.map(x => [x.seed, x.contract]),
    r.alt.rows.map(x => [x.seed, x.contract]),
  )
  const other = portBench(spec, 12, 1)
  assert.notDeepEqual(other.test, r.test)
  assert.throws(() => portBench(spec, 1))
  assert.throws(() => portBench(spec, 4, -1))
})
