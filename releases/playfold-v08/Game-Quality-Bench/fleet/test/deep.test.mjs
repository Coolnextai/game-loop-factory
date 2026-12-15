import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT,
  MECHANICS,
  advance,
  command,
  departed,
  available,
  replay,
  create,
  makeSchedule,
} from '../src/rules.ts'
import { course, simulate, fly, travel, HZ } from '../src/flight.ts'
import { checkpointKey, restore, windowTime, forkTime, towUnits } from '../src/saga.ts'
import { pilot, Transport } from '../src/pilot.ts'
import { campaignProof } from '../src/proof.ts'
const spec = { ...DEFAULT, story: true, deep: true }
const plan = { signals: 3, protocol: 'keep', sampled: true, early: -1 }

test('The sample requires two actual beacons and accumulated alignment, even at 90 Hz', () => {
  const active = fly(course(spec, 'contact'))
  active.target = 3
  active.signals = 1
  active.course.rocks = []
  travel(active, 1.4)
  assert.equal(active.focus, 0)
  active.signals = 2
  active.x = 8
  travel(active, 1.24)
  assert.equal(active.focus, 0)
  active.x = 0
  travel(active, 1.2 - 1 / HZ)
  assert.ok(active.focus < 1 && active.focus > 0.95)
  travel(active, 1)
  assert.equal(active.focus, 1)
  assert.equal(active.events.filter(e => e.k === 'scan').length, 1)
  assert.notEqual(checkpointKey(spec), checkpointKey({ ...spec, deep: false }))
})

test('Evacuation is effective only after wave eight, costs one slot and cannot be cancelled', () => {
  for (const mechanic of MECHANICS) {
    const d = { ...spec, mechanic }
    const s = makeSchedule(d),
      target = s.waves[8].hits[0]
    const p = { ...plan, early: target.group }
    const f = create(d, s, p)
    advance(f, windowTime(f))
    assert.equal(departed(f), -1)
    assert.equal(available(f), 3)
    const before = f.units[target.group]
    advance(f, s.waves[8].start + 0.02)
    assert.equal(f.stock, 2)
    assert.equal(departed(f), target.group)
    assert.ok(command(f, target.group))
    for (let i = 0; i < 5; i++) {
      command(f, i)
      command(f, i)
      assert.ok(f.stock >= 0 && f.stock <= 2)
    }
    advance(f, s.duration)
    const after = f.results.filter(r => r.i >= 8 && r.group === target.group)
    assert.ok(after.length && after.every(r => r.method === 'away' && r.loss === 0))
    assert.equal(f.units[target.group], before)
    assert.deepEqual(replay(d, f.log, Infinity, p).results, f.results)
  }
})

test('Loading the strategy fork, the evacuation pause and a finished plan replays the correct controls', () => {
  const s = makeSchedule(spec)
  const early = s.waves[8].hits[0].group
  const contact = simulate(spec, 'contact', 'adaptive').log
  const f = pilot(spec, 'focus', s, { ...plan, early })
  const save = {
    schema: 1,
    stage: 'window',
    protocol: 'keep',
    contact,
    log: f.log.filter(k => k.t <= windowTime(f)),
  }
  const reload = restore(spec, save)
  assert.equal(reload.battle.t, windowTime(f))
  assert.equal(reload.battle.plan.sampled, true)
  assert.equal(departed(reload.battle), -1)
  for (const stage of ['contact', 'handover', 'fork', 'window'])
    assert.throws(() => restore(spec, { ...save, early, stage }))
  assert.throws(() => restore(spec, { ...save, stage: 'evac' }))
  assert.throws(() => restore(spec, { ...save, stage: 'evac', early: 5 }))
  assert.throws(() => restore({ ...spec, deep: false }, save))
  const final = restore(spec, { ...save, stage: 'evac', early, log: f.log })
  assert.deepEqual(final.battle.results, f.results)
  const film = new Transport(spec, f.log, f.plan)
  for (const t of [windowTime(f) + 4, windowTime(f) - 3, f.schedule.duration, forkTime(f)]) {
    assert.deepEqual(film.seek(t).results, replay(spec, f.log, t, f.plan).results)
  }
})

test('Coasting and sprinting are distinct skills. Match each route against a single acceleration policy', () => {
  for (const hard of [false, true]) {
    const d = { ...spec, hard }
    const rescue = simulate(d, 'return', 'adaptive'),
      carry = simulate(d, 'carry', 'adaptive')
    assert.equal(towUnits(rescue), 5)
    assert.ok(towUnits(simulate(d, 'return', 'path')) < 5)
    assert.equal(carry.linked, 4)
    assert.ok(carry.gained > simulate(d, 'carry', 'path').gained)
    const evidence = campaignProof(d, 32)
    assert.ok(evidence.reachable && evidence.replay)
    assert.equal(evidence.steady, 96)
    assert.equal(evidence.loaded, 128)
    for (const row of evidence.tradeoffs) {
      assert.equal(row.gained + row.lost + row.unchanged, row.eligible)
      assert.ok(row.eligible <= 32)
    }
    assert.ok(evidence.tradeoffs.find(x => x.style === 'reserve').mean > 0)
    assert.ok(evidence.tradeoffs.find(x => x.style === 'focus').mean <= 0)
  }
})
