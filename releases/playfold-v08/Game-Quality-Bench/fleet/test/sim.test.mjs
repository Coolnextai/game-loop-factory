import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import {
  DEFAULT,
  create,
  advance,
  command,
  victory,
  current,
  upcoming,
  active,
  obscured,
  slowed,
  makeSchedule,
  MECHANICS,
  replay,
  target,
  sum,
  helpFor,
  MAX_ECHO,
  LINK,
  CLEAR,
  random,
} from '../src/rules.ts'
import { pilot, Transport, pilots } from '../src/pilot.ts'
const round = (f, n) => advance(f, f.schedule.waves[n].start + 0.000001)
test('twelve waves, fixed roster and opaque fake signals', () => {
  const f = create()
  assert.equal(f.left, 2000)
  assert.equal(sum(f.units), f.left)
  assert.equal(f.schedule.waves.length, 12)
  assert.equal(f.schedule.waves.flatMap(x => x.hits).length, 28)
  for (const [i, w] of f.schedule.waves.entries()) {
    assert.equal(new Set([...w.hits.map(x => x.group), ...w.feints]).size, w.hints.length)
    assert.ok(w.hits.every(x => x.at > w.start && x.at < w.end))
    if (i) assert.ok(f.schedule.waves[i - 1].end < w.start)
  }
  assert.equal(active(f), false)
  assert.ok(command(f, 0))
  round(f, 4)
  assert.ok(obscured(f))
  const falseId = current(f).feints[0]
  command(f, falseId)
  const left = f.left
  assert.ok(f.stock < 3)
  assert.equal(command(f, 'sync'), '')
  assert.ok(!obscured(f) && slowed(f))
  assert.ok(command(f, 'sync'))
  command(f, falseId)
  assert.equal(f.stock, 3)
  assert.ok(!helpFor(f, falseId))
  advance(f, upcoming(f).at + 0.1)
  assert.ok(f.left < left)
})
test('perfect, late, cancellation and phase refills are exact', () => {
  const input = (time, expected) => {
    const f = round(create(), 0),
      h = upcoming(f)
    advance(f, h.at - time)
    assert.equal(command(f, h.group), '')
    advance(f, h.at)
    assert.equal(f.results[0].method, expected)
    return f
  }
  assert.equal(input(CLEAR, 'perfect').left, 2000)
  assert.equal(input(0.95, 'perfect').stock, 3)
  assert.equal(input(1.4, 'pass').stock, 2)
  const late = input(0.26, 'late')
  assert.ok(late.results[0].loss > 0 && late.results[0].loss < upcoming(round(create(), 0)).danger)
  const f = round(create(), 0),
    id = upcoming(f).group
  for (let i = 0; i < 12; i++) {
    command(f, id)
    command(f, id)
  }
  assert.equal(f.stock, 3)
  for (let i = 0; i < 3; i++) command(f, i)
  assert.ok(command(f, 4))
  round(f, 1)
  assert.equal(f.stock, 1)
  round(f, 4)
  assert.equal(f.stock, 3)
  assert.ok(command(f, 'echo'))
})
test('relay delay, independent split and mirror rules change actual protection', () => {
  for (const [mechanic, second] of [
    ['relay', 1],
    ['mirror', 4],
    ['split', -1],
  ]) {
    const f = round(create({ ...DEFAULT, mechanic }), 0)
    command(f, 0)
    if (second >= 0) assert.ok(Math.abs(helpFor(f, second).t - f.t - LINK) < 1e-8)
    assert.equal(f.ordered.length, second < 0 ? 1 : 2)
    command(f, 0)
    assert.equal(f.ordered.length, 0)
    assert.equal(f.stock, 3)
  }
})
test('resonance is earned, redirects the remaining wave, and never refunds itself', () => {
  const f = round(create(), 0)
  for (let i = 0; i <= 2; i++) {
    round(f, i)
    for (const hit of current(f).hits) {
      advance(f, hit.at - 0.92)
      command(f, hit.group)
      advance(f, hit.at)
    }
  }
  assert.equal(f.power, MAX_ECHO)
  round(f, 3)
  const left = f.left
  assert.equal(command(f, 'echo'), '')
  assert.ok(command(f, 'echo'))
  round(f, 4)
  assert.equal(f.power, 0)
  assert.equal(f.left, left)
  assert.equal(f.results.filter(x => x.method === 'echo').length, 2)
})
test('one large time step and small frames produce the same input history', () => {
  for (const mechanic of MECHANICS) {
    const d = { ...DEFAULT, mechanic }
    const full = pilot(d, 'cinema')
    const tr = new Transport(d, full.log)
    for (let t = 0; t < tr.f.schedule.duration; t += 0.071) tr.seek(t)
    for (const t of [300, 2, 18.6, 30, 52.1, 18.61, 80, 0, 300]) {
      const f = tr.seek(t)
      assert.deepEqual(f, replay(d, full.log, t))
      assert.equal(f.left, sum(f.units))
      assert.ok(f.stock <= 3 && f.stock >= 0)
    }
    assert.deepEqual(tr.f, full)
  }
})
test('bounded commands and deterministic replay across random schedules', () => {
  const r = random(961)
  for (let i = 0; i < 180; i++) {
    const d = {
      ...DEFAULT,
      mechanic: MECHANICS[i % MECHANICS.length],
      hard: i % 3 === 0,
      seed: 1 + ((r() * 1e8) | 0),
      tempo: 0.72 + 0.61 * r(),
    }
    const f = create(d)
    const s = makeSchedule(d)
    assert.deepEqual(s, f.schedule)
    for (let t = 0; t < s.duration; t += 0.23 + r() * 0.5) {
      advance(f, t)
      command(f, [0, 1, 2, 3, 4, 'echo', 'sync'][(r() * 7) | 0])
      assert.ok(f.stock >= 0 && f.stock <= 3)
      assert.ok(f.power >= 0 && f.power <= 4)
      assert.ok(f.units.every(n => Number.isInteger(n) && n >= 0 && n <= 400))
      assert.equal(f.left, sum(f.units))
    }
    advance(f, 200)
    assert.deepEqual(replay(d, JSON.parse(JSON.stringify(f.log))), f)
  }
})
test('controls cannot pass idle, focus can win, malformed imports are rejected', () => {
  for (const hard of [false, true]) {
    const spec = { ...DEFAULT, hard }
    for (const style of pilots) {
      const f = pilot(spec, style)
      if (['idle', 'panic'].includes(style)) assert.equal(victory(f), false)
      if (style === 'focus') assert.ok(f.left >= target(spec))
    }
  }
  assert.throws(() => replay(DEFAULT, [{ t: 0, key: 8 }]))
  for (const invalid of [
    { tempo: -1 },
    { goal: 400 },
    { activity: NaN },
    { seed: 0 },
    { mechanic: 'constructor' },
  ])
    assert.throws(() => create({ ...DEFAULT, ...invalid }))
})
