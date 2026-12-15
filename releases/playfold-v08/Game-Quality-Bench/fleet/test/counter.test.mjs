import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT,
  MECHANICS,
  MAX_ECHO,
  advance,
  command,
  interference,
  obscured,
  counterWindow,
  helpFor,
  create,
  replay,
  makeSchedule,
} from '../src/rules.ts'
import { checkpointKey } from '../src/saga.ts'
import { pilot, Transport } from '../src/pilot.ts'
import { campaignProof } from '../src/proof.ts'

const d = { ...DEFAULT, mechanic: 'return', story: true, deep: true, counter: true }
const plan = { signals: 3, protocol: 'keep', sampled: true, early: -1 }
test('At both edges of the pulse, one real strike is diverted without moving a ship or using a slot', () => {
  for (const hard of [false, true])
    for (const tempo of [0.72, 1, 1.35]) {
      const spec = { ...d, hard, tempo }
      const s = makeSchedule(spec),
        w = s.waves[4],
        beat = interference(spec, w),
        first = w.hits[0]
      for (const at of [beat.from, beat.center, beat.to]) {
        const f = advance(create(spec, s, plan), at)
        const { left, stock, sync, power } = f
        assert.ok(obscured(f) && counterWindow(f).open && f.units[first.group] > 0)
        assert.equal(command(f, 'sync'), '')
        assert.equal(obscured(f), false)
        assert.equal(counterWindow(f), null)
        assert.equal(f.sync, sync - 1)
        assert.equal(f.stock, stock)
        assert.equal(f.all.length, 0)
        assert.equal(f.diverted[w.i], first.group)
        assert.equal(helpFor(f, first.group).chain, -2)
        assert.ok(command(f, 'sync'))
        assert.ok(command(f, first.group))
        assert.equal(f.log.length, 1)
        advance(f, first.at)
        assert.equal(f.results.at(-1).method, 'counter')
        assert.equal(f.left, left)
        assert.equal(f.power, power + 1)
        assert.equal(f.events.at(-1).type, 'phantom')
      }
    }
})

test('Early and late sync still identify the threat. A spent charge and a clear contact do nothing', () => {
  const s = makeSchedule(d),
    w = s.waves[4],
    beat = interference(d, w)
  for (const [at, counter] of [
    [beat.from - 0.0001, true],
    [beat.to + 0.0001, true],
    [beat.center, false],
  ]) {
    const f = advance(create({ ...d, counter }, s, plan), at)
    assert.ok(obscured(f) && !counterWindow(f)?.open)
    if (at > beat.to) assert.ok(counterWindow(f).late)
    assert.equal(command(f, 'sync'), '')
    assert.ok(!obscured(f))
    assert.equal(f.events.at(-1).type, 'sync')
    assert.equal(f.diverted[w.i], undefined)
    assert.equal(f.ordered.length, 0)
  }
  const f = advance(create(d, s, plan), s.waves[0].start + 0.1)
  assert.ok(command(f, 'sync'))
  advance(f, beat.center)
  f.sync = 0
  assert.equal(counterWindow(f), null)
  assert.ok(command(f, 'sync'))
  assert.equal(f.log.length, 0)
  assert.notEqual(checkpointKey(d), checkpointKey({ ...d, counter: false }))
})

test('Diversion skips covered and evacuated ships. An echo cannot double-count one strike', () => {
  const s = makeSchedule(d)
  const w = s.waves[4],
    a = w.hits[0].group,
    b = w.hits[1].group
  const f = advance(create(d, s, plan), w.start + 0.02)
  assert.equal(command(f, a), '')
  advance(f, interference(d, w).center)
  assert.equal(command(f, 'sync'), '')
  assert.equal(f.diverted[4], b)
  assert.equal(f.all.length, 1)
  assert.equal(command(f, a), '')
  assert.equal(helpFor(f, b).chain, -2)
  f.power = MAX_ECHO
  assert.equal(command(f, 'echo'), '')
  advance(f, w.end)
  assert.ok(f.results.filter(x => x.i === 4).every(x => x.method === 'echo'))
  assert.equal(f.power, 0)
  assert.ok(!f.events.some(x => x.type === 'phantom'))
  const v = s.waves[8],
    early = v.hits[0].group
  const p = advance(create(d, s, { ...plan, early }), interference(d, v).center)
  assert.equal(command(p, 'sync'), '')
  assert.notEqual(p.diverted[8], early)
  assert.equal(p.ordered[0].chain, -1)
  advance(p, v.end)
  assert.equal(p.results.find(x => x.i === 8 && x.group === early).method, 'away')
})

test('Timeline seeks, skips and replays preserve actual counter inputs across all seven mechanisms', () => {
  for (const mechanic of MECHANICS)
    for (const hard of [false, true])
      for (const protocol of ['keep', 'link']) {
        const spec = { ...d, mechanic, hard }
        const f = pilot(spec, 'reserve', undefined, { ...plan, protocol }, 0.06, 0.52)
        const film = new Transport(spec, f.log, f.plan),
          s = f.schedule
        assert.ok(f.events.some(x => x.type === 'counter'))
        for (const t of [
          s.duration,
          s.waves[4].start,
          interference(spec, s.waves[4]).center + 0.12,
          s.waves[9].start,
          s.duration,
        ]) {
          const expected = replay(spec, f.log, t, f.plan)
          const result = film.seek(t)
          for (const key of ['left', 'results', 'all', 'events', 'diverted', 'power', 'stock', 'sync'])
            assert.deepEqual(result[key], expected[key])
        }
        assert.deepEqual(film.f.results, f.results)
      }
})

test('Paired evidence includes every route, all outcomes and both replays. Legacy games retain their previous behaviour', () => {
  assert.equal(campaignProof({ ...d, counter: false }, 3).counter, undefined)
  for (const hard of [false, true]) {
    const proof = campaignProof({ ...d, hard }, 16)
    assert.ok(proof.replay && proof.reachable)
    assert.equal(proof.counter.length, 3)
    for (const row of proof.counter) {
      assert.equal(row.stable, row.n)
      assert.equal(row.gained + row.unchanged + row.lost, row.n)
      assert.equal(row.rows.length, row.n)
      assert.ok(row.diverted > 0 && row.saved > 0)
      assert.ok(row.rows.every(x => !x.before.turned && x.before.stable && x.after.stable))
    }
  }
})
