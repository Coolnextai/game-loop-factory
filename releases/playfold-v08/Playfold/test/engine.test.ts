import test from 'node:test'
import assert from 'node:assert/strict'
import { makeSpec, kinds, verify, key, rand, allowed, controls, has } from '../src/core/spec.ts'
import {
  start,
  tick,
  replay,
  ACTION,
  LEFT,
  RIGHT,
  EXTRA,
  BRAKE,
  options,
  progress,
} from '../src/core/play.ts'
import { newSpace } from '../src/core/project.ts'
import { evaluate, experiment } from '../src/core/evaluate.ts'
import { probe, choiceTrace } from '../src/core/choice.ts'
import { emit } from '../src/core/logic.ts'
import { indexTrace, robotTrace, compare } from '../src/core/replay.ts'
import { routeOverlay, witness } from '../src/core/route.ts'
const games = newSpace().list
test('all 12 opening revisions have a winning input on the exact map shipped', () => {
  for (const p of games)
    for (const v of p.versions) {
      const s = v.spec
      assert.doesNotThrow(() => verify(s))
      const { proof } = witness(s)
      assert(proof, v.title)
      const trace = robotTrace(s, 0, proof.policy)
      const end = replay(s, trace.inputs)
      assert.equal(end.state.status, 'won', v.title)
      assert.equal(end.state.t, proof.frames)
      const finished = structuredClone(end.state)
      tick(end, ACTION)
      assert.deepEqual(end.state, finished)
    }
})
test('720 seeded sessions are deterministic, seek checkpoints reproduce the same final and intermediate states', () => {
  let count = 0
  for (const p of games)
    for (const v of p.versions) {
      const r = evaluate(v.spec)
      assert.equal(r.n, 60)
      for (const x of r.samples) {
        const trace = robotTrace(v.spec, x.seed, x.policy)
        assert.deepEqual(x, trace.meta)
        const idx = indexTrace(v.spec, trace)
        assert.equal(idx.length, x.frames)
        assert.equal(idx.final.state.status === 'won', x.win)
        assert.equal(idx.final.state.score, x.score)
        for (const d of [0, Math.floor(x.frames * 0.67), x.frames]) {
          const a = replay(v.spec, trace.inputs, d, x.seed),
            b = idx.at(d)
          assert.deepEqual(b.state, a.state, v.title + ' ' + x.seed + ' at ' + d)
        }
        count++
      }
    }
  assert.equal(count, 720)
})
test('a matching trace reveals the first actual physics difference and ignores cosmetics', () => {
  const [a, b] = games[0].versions.map(v => v.spec)
  const t = robotTrace(b, 0, 0)
  const r = compare(a, b, t)
  assert(r.change)
  assert.equal(r.frame, 41)
  const theme = { ...a, theme: 'moon' as const }
  assert.equal(compare(a, theme, t).change, '')
  assert.deepEqual(compare(a, a, t).A.final.state, compare(a, a, t).B.final.state)
})
test('jump projection follows the same tick implementation and predicts each default gap', () => {
  const s = makeSpec()
  for (let i = 1; i < s.length; i++) {
    const p = routeOverlay(s, i)
    assert(p.best.valid)
    const g = p.g
    for (let frame = 0; frame < p.best.ticks; frame++) {
      const target = g.islands[i]
      tick(
        g,
        (target.x + target.w * 0.49 - g.state.x > g.state.vx * 4 ? RIGHT : 0) | (frame === 0 ? ACTION : 0),
      )
    }
    assert.equal(g.state.ground, i)
  }
  const hard = { ...s, gravity: 130, difficulty: 5, speed: 75, offsets: { 1: { x: 45, y: -55 } } }
  assert.equal(routeOverlay(hard, 1).best.valid, false)
})
test('drift requires an actual turn and earns only one charge per sector', () => {
  const s = makeSpec('rally')
  s.rules = [{ on: 'drift', every: 1, when: 'always', give: 'refill' }]
  const g = start(s)
  g.state.y = 250
  g.state.vy = 1.3
  for (let i = 0; i < 17; i++) tick(g, BRAKE)
  assert.equal(g.state.drifts, 0)
  const steer = g.road[0].curve > 0 ? RIGHT : LEFT
  for (let i = 0; i < 24; i++) tick(g, BRAKE | steer)
  assert.equal(g.state.drifts, 1)
  assert.equal(g.state.energy, 3)
  assert.equal(g.state.fired[0], 1)
})
test('equal controllers produce a real short-vs-long route tradeoff under shared energy', () => {
  const [a, b] = games[1].versions.map(r => r.spec)
  const first = probe(a),
    second = probe(b)
  assert.equal(first.first, 20)
  assert(second.first && second.second)
  assert.equal(second.tie, 0)
  assert.equal(second.invalid, 0)
  for (const x of second.rows) {
    assert.equal(x.outcome === 1, x.a.context.includes('65 米'))
    const trace = choiceTrace(b, x.seed, true)
    const g = replay(b, trace.inputs, trace.inputs.length, x.seed)
    assert.equal(g.state.stage, 1)
    assert.equal(g.state.bypasses, 1)
  }
})
test('no soft lock when every plot is immature and the farmer has no money', () => {
  const s = { ...makeSpec('grow'), difficulty: 5 }
  const g = start(s)
  g.state.cash = 0
  g.state.plants.fill(1)
  assert.equal(options(g)[3].label, '休息')
  tick(g, EXTRA)
  assert.equal(g.state.day, 2)
  assert.equal(g.state.cash, 0)
})
test('farm ends after exactly one valid action per day, press and hold is never repeated', () => {
  const s = makeSpec('grow')
  const g = start(s)
  tick(g, RIGHT)
  assert.equal(g.state.day, 1)
  tick(g, LEFT)
  tick(g, LEFT)
  assert.equal(g.state.day, 2)
  while (g.state.status === 'playing') {
    tick(g, 0)
    tick(g, options(g).find(x => !x.disabled)!.value)
  }
  assert.equal(g.state.day, s.length)
  assert.equal(g.state.t, 3 + 2 * (s.length - 1))
})
test('event rules count qualifying events, cap rewards, cannot recursively trigger themselves', () => {
  const s = makeSpec()
  s.rules = [
    { on: 'pickup', when: 'critical', every: 2, give: 'heal' },
    { on: 'pickup', when: 'always', every: 1, give: 'coin' },
  ]
  const g = start(s)
  g.state.hearts = 1
  emit(g, 'pickup')
  emit(g, 'pickup')
  emit(g, 'pickup')
  assert.deepEqual(g.state.counts, [2, 3])
  assert.deepEqual(g.state.fired, [1, 3])
  assert.equal(g.state.hearts, 2)
  assert.equal(g.state.score, 3)
  const trace = robotTrace(s)
  const index = indexTrace(s, trace)
  const full = index.at(index.length)
  const partial = index.at(20)
  assert.deepEqual(full.state, index.final.state)
  assert.deepEqual(partial.state, replay(s, trace.inputs, 20).state)
})
test('all allowed parameter extremes remain finite with randomized human input', () => {
  const random = rand(1623)
  for (const kind of kinds)
    for (let n = 0; n < 14; n++) {
      const s = makeSpec(kind)
      s.effects = allowed[kind].filter(() => random() > 0.4)
      if ((has(s, 'siphon') || has(s, 'charge')) && !has(s, 'impulse')) {
        assert.throws(() => verify(s), /相位推进/)
        s.effects.push('impulse')
      }
      for (const [field, min, max] of controls(kind))
        Object.assign(s, { [field]: random() < 0.5 ? min : max })
      s.seed = 1 + Math.floor(random() * 999998)
      verify(s)
      const g = start(s)
      const initial = key(s)
      for (let i = 0; i < 1300 && g.state.status === 'playing'; i++) {
        tick(g, Math.floor(random() * (kind === 'space' ? 512 : 32)))
        const z = g.state
        assert([z.x, z.y, z.vx, z.vy, z.energy, z.cash, z.score].every(Number.isFinite))
        if (z.orbit) assert([z.orbit.h, z.orbit.air, z.orbit.dh, z.orbit.solarAt].every(Number.isFinite))
        assert(
          z.stock >= 0 &&
            z.cash >= 0 &&
            z.hearts >= 0 &&
            z.hearts <= s.lives &&
            z.energy >= 0 &&
            z.energy <= 3,
        )
        assert(progress(g) >= 0 && progress(g) <= 1)
        if (kind === 'grow' && z.status === 'playing') assert(options(g).some(o => !o.disabled))
      }
      assert.equal(key(s), initial)
    }
})
test('bounded rule search improves shared-energy choice coverage on independent maps', async () => {
  const s = makeSpec('rally'),
    initial = structuredClone(s)
  const e = await experiment('ref', s, [], 'depth', 3, async () => {})
  assert.deepEqual(s, initial)
  assert(e.rounds.length > 0 && e.rounds.length <= 3)
  assert(e.rounds.every(r => r.examined <= 9 && r.changes.length === 1))
  assert.equal(e.base.offset, 1001)
  assert(e.holdout && e.holdout.safe && e.holdout.gain > 0)
  assert.equal(e.holdout.final.offset, 2001)
  assert.equal(has(e.winner, 'shared'), true)
})
test('fully locked evolution terminates and an aborted run never mutates the original', async () => {
  const s = makeSpec()
  const e = await experiment(
    'ref',
    s,
    ['seed', 'speed', 'difficulty', 'effects', 'lives', 'gravity', 'length', 'goal'],
    'balance',
    4,
    async () => {},
  )
  assert.equal(e.rounds.length, 0)
  assert.deepEqual(s, e.winner)
  const before = structuredClone(s)
  let steps = 0
  await assert.rejects(
    () =>
      experiment('ref', s, [], 'ease', 3, async () => {
        if (++steps === 2) throw new Error('cancel')
      }),
    /cancel/,
  )
  assert.deepEqual(s, before)
})
