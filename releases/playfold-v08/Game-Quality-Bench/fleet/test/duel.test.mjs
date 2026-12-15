import { highlight, playFrom, filmRate } from '../src/duelReel.ts'
import { decodeEntry } from '../src/duel.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDuel, stepDuel, readDuel, refit, neutral, bonus, trackNeeded, canUpload } from '../src/duel.ts'
import { duelBench, runStats, DUEL_HOLDOUT, DUEL_SCREEN } from '../src/duelBench.ts'
import { duelPilot, trial } from '../src/duelPilot.ts'
import { DEFAULT, validateSpec, create } from '../src/rules.ts'
import { createMission, restore, planFrom, beginBattle, checkpointKey } from '../src/saga.ts'
import { simulate } from '../src/flight.ts'
const d = {
  ...DEFAULT,
  seed: 2050117,
  mechanic: 'return',
  story: true,
  deep: true,
  pursuit: true,
  counter: true,
  logistics: true,
  duel: true,
  harbor: true,
}
test('V08 gets an independent control journal and V07 has no phantom combat awards', () => {
  const old = { ...d, duel: undefined }
  assert.notEqual(checkpointKey(d), checkpointKey(old))
  assert.equal(checkpointKey(old), checkpointKey({ ...d, duel: false }))
  assert.throws(() => validateSpec({ ...d, duel: 1 }))
  const plan = { signals: 0, protocol: null, rescue: 2, track: 2 }
  const v = create(old, undefined, plan)
  assert.equal(v.power, 0)
  assert.equal(v.sync, 1)
  assert.throws(() => readDuel(old, trial(d, 'relay').s.record))
})
test('A rescue and a track have different effects on fleet command after a real save/load', () => {
  const m = createMission(d)
  m.inbound = simulate(d, 'contact', 'adaptive')
  m.memory.contact = m.inbound.log
  const v = beginBattle(m),
    s = trial(d, 'relay', 12).s
  assert.equal(s.state, 'won')
  assert.equal(s.done, 6)
  assert.equal(s.boxes, 3)
  m.memory.crossing = s.record
  const loaded = restore(d, structuredClone(m.memory))
  assert.deepEqual(runStats(loaded.crossing), runStats(s))
  assert.equal(loaded.battle.power, v.power + 2)
  assert.equal(loaded.battle.sync, v.sync + 2)
  assert.deepEqual(bonus(loaded.crossing), { rescue: 2, track: 2 })
  const forged = structuredClone(m.memory)
  forged.crossing.done = 999
  forged.crossing.hull = 111
  forged.crossing.boxes = 2000
  assert.deepEqual(planFrom(restore(d, forged)), planFrom(loaded))
})
test('Mid-mission checkpoint reconstructs a refit choice without spending it or inventing a win', () => {
  const s = createDuel(d),
    pilot = duelPilot(d.seed, 'relay')
  while (s.state === 'playing') stepDuel(s, pilot(s))
  const resumed = readDuel(d, structuredClone(s.record))
  assert.equal(resumed.state, 'refit')
  assert.deepEqual(bonus(resumed), { rescue: 0, track: 0 })
  assert.equal(refit(resumed, 2), true)
  assert.equal(refit(resumed, 0), false)
  while (resumed.state === 'playing') stepDuel(resumed, pilot(resumed))
  assert.equal(refit(resumed, 2), false)
  assert.equal(refit(resumed, 1), true)
  while (resumed.state === 'playing') stepDuel(resumed, pilot(resumed))
  assert.deepEqual(runStats(readDuel(d, resumed.record)), runStats(resumed))
})
test('Timed guard returns fragments and charges the relay, never cancels the mirror', () => {
  const s = createDuel(d)
  s.bolts.push({
    id: 401,
    x: s.x + 4,
    y: s.y,
    kind: 'gold',
    vx: -0.35,
    vy: 0,
    ttl: 65,
    target: -1,
    power: 1,
    born: 0,
  })
  stepDuel(s, { ...neutral(), guard: true })
  assert.deepEqual([s.parries, s.returned, s.charge, s.hull], [1, 1, 1, 7])
  assert.ok(s.bolts.some(b => b.kind === 'return'))
  s.traces.push({
    x: s.x,
    y: s.y,
    vx: 1,
    vy: 0,
    at: 2,
    leg: 0,
    length: 44,
    hit: false,
    distance: 999,
    announce: 0,
  })
  stepDuel(s, neutral())
  assert.equal(s.hull, 5)
  assert.equal(s.pierces, 1)
  stepDuel(s, { ...neutral(), relay: true })
  assert.equal(s.calls, 1)
  assert.equal(s.charge, 0)
  const e = createDuel(d)
  e.traces = [{ ...s.traces[0], hit: false, at: 1, distance: 999 }]
  stepDuel(e, { ...neutral(), dash: true, x: 0, y: 1 })
  assert.equal(e.hull, 7)
  assert.equal(e.perfect, 1)
})
test('A relay charge can transmit a log immediately, otherwise the ship must dwell within the ring', () => {
  for (const relay of [false, true]) {
    const s = createDuel(d)
    s.charge = 1
    s.core = { x: s.x + (relay ? 11 : 3), y: s.y, ready: true, progress: 0, got: false, until: 120 }
    assert.equal(canUpload(s), true)
    stepDuel(s, { ...neutral(), relay })
    assert.equal(s.boxes, Number(relay))
    assert.equal(s.charge, 1 - Number(relay))
    for (let i = 1; i < trackNeeded(s) + 8; i++) stepDuel(s, neutral())
    assert.equal(s.boxes, 1)
    assert.equal(s.uploads, Number(relay))
    assert.equal(s.calls, 0)
  }
})
test('Paired pilot trials replay in both difficulties and never count automatic or idle victories', () => {
  assert.notEqual(DUEL_SCREEN, DUEL_HOLDOUT)
  for (const hard of [false, true]) {
    const report = duelBench({ ...d, hard }, 15)
    assert.equal(report.stable, 120)
    assert.equal(report.total, 120)
    assert.equal(report.policies[0].wins, 0)
    assert.ok(report.policies[3].wins > 0)
    for (const effect of [report.guard, report.link, report.dash]) {
      assert.equal(effect.gain + effect.loss + effect.unchanged, 15)
      assert.ok(effect.flips >= effect.gain + effect.loss)
    }
  }
})
test('Replay accepts controls only, rejects unbounded or inconsistent histories', () => {
  const tape = trial(d, 'archive', 14).s.record
  assert.equal(tape.legs.length, 3)
  for (const patch of [
    t => t.legs.push({ actions: [] }),
    t => (t.legs[0].actions[1][0] = 0),
    t => (t.legs[1].refit = t.legs[0].refit),
    t => (t.legs[0].actions[0][1] = Infinity),
    t => (t.legs[1].actions[0][3] = 16),
    t => (t.legs[1].actions[0][4] = -2),
    t => (t.legs[0].actions[0][0] = 10000),
    t => (t.legs[0].actions = [...Array(3000)].map(() => [0, 0, 0, 0, 0])),
  ]) {
    const val = structuredClone(tape)
    patch(val)
    assert.throws(() => readDuel(d, val))
  }
})

test('The highlight seeker replays real input, upgrades and event ticks without altering the tape', () => {
  for (const lag of [0, 9, 12, 18, 22]) {
    const { record } = trial(d, 'relay', lag).s
    const before = JSON.stringify(record),
      m = highlight(d, record)
    assert.ok(m && m.out > m.in && m.at >= m.in && m.out >= m.at)
    assert.ok(filmRate(m, m.at) < filmRate(m, m.out + 40))
    const tape = record.legs[m.leg]
    let { s, index, input } = playFrom(d, record, m)
    assert.equal(s.stage, m.leg)
    assert.equal(s.tick, m.in)
    for (; s.tick < m.out && s.state === 'playing'; ) {
      const u = tape.actions[index]
      if (u && u[0] === s.tick) {
        input = decodeEntry(u)
        index++
      }
      stepDuel(s, input)
    }
    assert.equal(s.tick, m.out)
    assert.deepEqual(
      s.record.legs[m.leg].actions,
      tape.actions.filter(x => x[0] < m.out),
    )
    assert.equal(JSON.stringify(record), before)
  }
})

test('Head-on wake riding offers one choice per pass, never one per leg or simulation frame', () => {
  for (const pulse of [false, true]) {
    const s = createDuel(d),
      old = s.foes.map(f => f.seal)
    const t = {
      x: s.x - 11,
      y: s.y,
      vx: 1,
      vy: 0,
      at: 3,
      leg: 0,
      length: 47,
      hit: false,
      distance: 999,
      announce: 0,
    }
    s.traces = [t, { ...t, leg: 1 }]
    for (let j = 0; j < 28; j++) stepDuel(s, { ...neutral(), dash: j === 0, pulse })
    assert.equal(s.slips, 1)
    assert.equal(s.cuts, Number(pulse))
    assert.equal(s.skims, Number(!pulse))
    assert.equal(s.boxes, Number(!pulse))
    assert.equal(s.hull, 7)
    assert.equal(
      s.foes.some((f, k) => old[k] - f.seal >= 4),
      pulse,
    )
    assert.equal(t.vx, 1)
  }
})
test('Practice accepts real reaction windows on independent routes and resets a missed attempt', async () => {
  const { practice, stepPractice, opportunity } = await import('../src/duelLesson.ts')
  for (const hard of [false, true])
    for (let n = 0; n < 40; n++)
      for (let i = 0; i < 3; i++) {
        const l = practice({ ...d, hard, seed: 1 + n * 971 }, i)
        let result = 'play'
        for (let j = 0; j < 490 && result === 'play'; j++)
          result = stepPractice(l, { ...neutral(), [['guard', 'dash', 'relay'][i]]: opportunity(l) })
        assert.equal(result, i === 2 ? 'done' : 'next')
        assert.equal(l.s.done, 0)
      }
  const early = practice(d)
  let missed = 'play'
  for (let j = 0; j < 400 && missed === 'play'; j++)
    missed = stepPractice(early, { ...neutral(), guard: j === 1 })
  assert.equal(missed, 'again')
})
