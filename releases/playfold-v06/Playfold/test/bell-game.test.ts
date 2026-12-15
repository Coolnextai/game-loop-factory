import test from 'node:test'
import assert from 'node:assert/strict'
import {
  defaults as spec,
  signature,
  area,
  chord,
  pointDistance,
  checkSpec,
  type Spec,
} from '../src/bell/rules.ts'
import {
  start,
  tick,
  practice,
  hashGame,
  summary,
  till,
  tuned,
  glow,
  onBeat,
  fullMelody,
  birdCount,
  LEFT,
  RIGHT,
  DASH,
  CAST,
  JUMP,
  STILL,
  RETRY,
  ONE,
  TWO,
  type Game,
} from '../src/bell/game.ts'
import { attempt, witness, replay, cue } from '../src/bell/pilot.ts'
import { saveTake, pack, unpack, verifyTake, revisit, maxInputFrames } from '../src/bell/session.ts'
import { verifyRoutes, repairDraft, issue } from '../src/bell/verification.ts'
import { proofOf } from '../src/bell/review.ts'
import { decisionPoints, explore, split, drift } from '../src/canvas/decisions.ts'
import { tape } from '../src/canvas/reel.ts'

function wait(g: Game, n: number, key = 0) {
  for (let i = 0; i < n; i++) tick(g, key)
}
function ready(g = start(spec)) {
  tick(g, DASH)
  wait(g, 15)
  assert(tuned(g))
  return g
}
test('short input is buffered through the dash, a held button never triggers both roles', () => {
  const g = start(spec)
  tick(g, DASH)
  tick(g, CAST)
  wait(g, 12)
  assert.equal(g.completed, 1)
  assert(g.x > 320)
  assert(!g.echo)
  const r = start(spec)
  wait(r, 28, DASH)
  assert(r.echo)
  assert.equal(r.step, 0)
  assert.equal(r.back, 0)
  tick(r, 0)
  tick(r, DASH)
  assert.equal(r.wrong, 1)
  assert(r.echo)
  tick(r, CAST)
  assert.equal(r.completed, 1)
})
test('gold, blue and white bells distinguish forward progress, recall and free choice', () => {
  const a = ready(practice(spec, 1))
  const x = a.echo!.x
  tick(a, CAST)
  assert.equal(a.wrong, 1)
  assert(a.echo)
  tick(a, DASH)
  assert.equal(a.x, x)
  assert.equal(a.step, 1)
  assert.equal(a.back, 1)
  const b = ready(practice({ ...spec, voice: 'free' }, 1))
  tick(b, CAST)
  assert.equal(b.forward, 1)
  assert(b.x > x)
  const c = ready()
  tick(c, CAST)
  wait(c, 15)
  tick(c, DASH)
  wait(c, 19)
  assert.equal(glow(c), 1)
  assert(!tuned(c))
  wait(c, 46, RIGHT)
  assert(tuned(c))
  tick(c, DASH)
  assert.equal(c.duos, 1)
  assert.equal(c.step, 2)
})
test('spatial checks use a finite segment and moving bells follow the simulation clock', () => {
  assert.equal(pointDistance({ x: 20, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }), 10)
  assert.equal(pointDistance({ x: 3, y: 4 }, { x: 0, y: 0 }, { x: 0, y: 0 }), 5)
  const f = area(spec, 3, 'garden').phrases[1]
  assert.deepEqual(chord(f, 20, 55), chord(f, 20, 55))
  assert.notDeepEqual(chord(f, 20, 55), chord(f, 29, 55))
})
test('jump height varies with release, coyote and wind control do not give unlimited jumps', () => {
  const low = start(spec),
    high = start(spec)
  tick(low, JUMP)
  wait(low, 14)
  wait(high, 15, JUMP)
  assert(high.y < low.y - 40)
  const g = practice(spec, 4)
  tick(g, JUMP)
  wait(g, 6)
  tick(g, JUMP)
  assert(!g.second)
  assert(g.dy < -13)
  wait(g, 3)
  const v = g.dy
  tick(g, JUMP)
  assert(g.dy >= v)
})
test('motion carries over an edge, failed falls return the player to a genuine landing', () => {
  const g = practice(spec, 1)
  g.x = 541
  g.dx = 6
  wait(g, 4, RIGHT)
  assert(!g.floor)
  assert(g.coyote > 0)
  tick(g, JUMP)
  assert(g.dy < 0)
  const h = practice(spec, 1)
  h.x = 601
  h.y = 795
  h.floor = false
  tick(h, 0)
  assert.equal(h.falls, 1)
  assert(h.floor)
  assert(h.zone.platforms.some(p => h.x >= p.left && h.x <= p.right && h.y === p.y))
})
test('wrong beat preserves the echo, an on-beat release advances and earns timing credit', () => {
  const g = ready(practice({ ...spec, voice: 'tide' }, 1, 'garden', 1))
  assert(!onBeat(g))
  tick(g, CAST)
  assert(g.echo)
  assert.equal(g.wrong, 1)
  while ((g.local + g.seed) % 84 !== 41) tick(g, 0)
  tick(g, CAST)
  assert.equal(g.completed, 1)
  assert.equal(g.beats, 1)
})
test('borrowing a tide has a real timing cost and only cancels one eligible wave', () => {
  const danger = (n: number) => ({
    kind: 'shower' as const,
    start: n,
    life: 16,
    passed: false,
    x: 224,
    dir: 1,
  })
  const early = ready(practice(spec, 1)),
    late = structuredClone(early)
  early.waves = [danger(early.local + 31)]
  late.waves = [danger(late.local + 24), danger(late.local + 90)]
  tick(early, DASH)
  tick(late, DASH)
  assert.equal(early.borrowed, 0)
  assert.equal(late.borrowed, 1)
  assert.equal(late.score - early.score, 300)
  assert.equal(late.harmony, early.harmony + 1)
  assert.equal(late.waves.length, 1)
  assert(late.waves[0].start > late.local + 80)
  const disabled = ready(practice({ ...spec, counter: 0 }, 1))
  disabled.waves.push(danger(disabled.local + 6))
  tick(disabled, DASH)
  assert.equal(disabled.borrowed, 0)
})
test('static tide spends two pips while preserving the echo clock, transient inputs are deterministic', () => {
  const g = ready()
  g.harmony = 3
  const left = till(g),
    local = g.local
  tick(g, STILL)
  wait(g, 89)
  assert.equal(g.local, local)
  assert.equal(g.harmony, 1)
  assert.equal(till(g), left)
  tick(g, 0)
  assert.equal(g.local, local + 1)
  assert.equal(till(g), left - 1)
  tick(g, STILL)
  assert.equal(g.stills, 1)
})
test('full resonance heals, a capped amount carries between rooms, retry restores entry resources', () => {
  const a = ready()
  a.harmony = 3
  a.fire = 2
  tick(a, CAST)
  assert.equal(a.harmony, 0)
  assert.equal(a.fire, 3)
  const b = ready()
  tick(b, CAST)
  wait(b, 15)
  tick(b, DASH)
  wait(b, 57, RIGHT)
  tick(b, DASH)
  assert.equal(b.harmony, 3)
  wait(b, 140, RIGHT)
  assert.equal(b.stage, 1)
  assert.equal(b.harmony, 2)
  b.harmony = 0
  tick(b, RETRY)
  assert.equal(b.harmony, 2)
  assert.equal(b.completed, 2)
})
test('route and gift are independent, retry never duplicates a collected bird score', () => {
  const a = start(spec),
    b = start(spec)
  a.phase = 'route'
  a.stage = 1
  b.phase = 'route'
  b.stage = 1
  tick(a, ONE)
  tick(b, TWO)
  assert.notEqual(a.zone.name, b.zone.name)
  assert.notDeepEqual(a.zone.platforms, b.zone.platforms)
  a.phase = 'gift'
  b.phase = 'gift'
  tick(a, TWO)
  tick(b, ONE)
  assert.equal(a.gift, 'ward')
  assert.equal(b.gift, 'wind')
  const c = start(spec)
  c.x = c.zone.bird.x
  c.y = c.zone.bird.y + 58
  tick(c, 0)
  assert.equal(birdCount(c.finds), 1)
  assert(c.score > 0)
  tick(c, RETRY)
  assert.equal(c.score, 0)
  assert.equal(c.finds, 0)
})
test('six chapters have 21 groups on either path, all six birds and both endings are reachable using inputs alone', () => {
  for (const route of ['garden', 'canal'] as const) {
    assert.equal(
      Array.from({ length: 6 }, (_, i) => area(spec, i, route).phrases.length).reduce((x, y) => x + y, 0),
      21,
    )
    const demo = witness(spec, route)!,
      full = witness(spec, route, true)!
    for (const r of [demo, full]) {
      const g = replay(spec, r.seed, r.trace)
      assert.equal(g.phase, 'won')
      assert.equal(g.route, route)
      assert.equal(g.completed, 21)
      assert.equal(g.t, r.trace.length)
      assert.equal(hashGame(g), r.hash)
      assert.equal(g.retries, 0)
      assert(g.back >= 4 && g.forward >= 5)
      assert(g.borrowed >= 1)
      assert.deepEqual(summary(g), r.result)
    }
    const g = replay(spec, full.seed, full.trace)
    assert(fullMelody(g))
    assert.equal(g.finds, 63)
  }
  const a = witness(spec)!
  assert(!fullMelody(replay(spec, a.seed, a.trace)))
})
test('all branch proofs need two genuine wins; raw one-key and alternating spam do not reach either ending', () => {
  for (const voice of ['duet', 'free', 'tide'] as const)
    for (const layout of ['isles', 'arch'] as const) {
      const s = { ...spec, voice, layout },
        proof = proofOf(s)!
      assert(verifyRoutes(s, proof))
      assert(!verifyRoutes(s, { ...proof, canal: { ...proof.canal, hash: '00000000' } }))
      for (const style of ['tap', 'one', 'wander'] as const)
        for (const seed of [1, 4, 9]) assert(!attempt(s, seed, style).result.won)
    }
  assert(!attempt(spec, 7, 'noBack').result.won)
  assert(attempt({ ...spec, voice: 'free' }, 7, 'noBack').result.won)
})
test('a whitebox offset can target just one fork, repair isolates it and honors locked fields', () => {
  const s: Spec = { ...spec, notes: [{ stage: 2, line: 0, dx: 0, dy: 78, route: 'canal' }] }
  checkSpec(s)
  assert.notEqual(signature(s), signature(spec))
  assert.deepEqual(area(s, 2, 'garden'), area(spec, 2, 'garden'))
  assert.notDeepEqual(area(s, 2, 'canal'), area(spec, 2, 'canal'))
  assert(!proofOf(s))
  assert.equal(issue(s).places[0].route, 'canal')
  const fixed = repairDraft(s, [])
  assert(verifyRoutes(fixed.spec, fixed.proof))
  assert(fixed.spec.notes[0].dy < 78)
  assert.equal(s.notes[0].dy, 78)
  const frozen = repairDraft(s, ['notes', 'radius', 'stay', 'dash', 'pulse', 'health', 'warning'])
  assert(!frozen.proof)
  assert.deepEqual(frozen.spec, s)
  assert.throws(() => checkSpec({ ...s, notes: [...s.notes, ...s.notes] }))
  assert.throws(() => checkSpec({ ...s, notes: [{ stage: 4, route: 'garden', line: 0, dx: 8, dy: 4 }] }))
})
test('each of the 24 distinct phrases can be entered from a real input prefix', () => {
  let count = 0
  for (const route of ['garden', 'canal'] as const)
    for (let stage = 0; stage < 6; stage++) {
      if (route === 'canal' && stage !== 2) continue
      const zone = area(spec, stage, route)
      for (let i = 0; i < zone.phrases.length; i++) {
        const c = cue(spec, route, stage, i)!
        assert(c)
        const g = replay(spec, c.seed, c.trace)
        assert.equal(g.stage, stage)
        assert.equal(g.step, i)
        assert.equal(g.phase, 'play')
        assert.equal(g.zone.name, zone.name)
        count++
      }
    }
  assert.equal(count, 24)
})
test('the decision viewer changes one release only, starts in the same state and shows actual resources', () => {
  const row = explore(spec, 7)
  assert(row.list.length >= 6)
  const branch = split(row, row.best)!
  const [a, b] = branch.lanes,
    t = branch.chosen.at
  assert.deepEqual(a.reel.inputs.slice(0, t), b.reel.inputs.slice(0, t))
  assert.equal(a.reel.inputs[t] ^ b.reel.inputs[t], CAST | DASH)
  assert.deepEqual(a.reel.inputs.slice(t + 1), Array(drift).fill(0))
  assert.deepEqual(hashGame(a.reel.read(t)), hashGame(b.reel.read(t)))
  assert(a.game.completed === b.game.completed && a.game.completed === branch.before.completed + 1)
  assert.notEqual(a.next, b.next)
  assert.notEqual(a.charge, b.charge)
  assert.equal(hashGame(a.reel.read(branch.end)), hashGame(a.game))
  assert.equal(hashGame(b.reel.read(branch.end)), hashGame(b.game))
  assert.equal(decisionPoints(spec, 7, [DASH, CAST]).length, 0)
})
test('arbitrary seeking and RLE preserve the recorded game, even after scrubbing backwards', () => {
  const a = witness(spec)!
  const inputs = [...a.trace],
    bytes = pack(inputs)
  assert.deepEqual(unpack(bytes), inputs)
  assert(bytes.length < inputs.length)
  const timeline = tape(spec, a.seed, inputs)
  for (const at of [0, 10, 1400, 70, 2200, 626, inputs.length]) {
    assert.equal(hashGame(timeline.read(at)), hashGame(replay(spec, a.seed, inputs, at)))
  }
  const t = saveTake(timeline.save, inputs, false, 'again')
  assert(verifyTake(t))
  assert.deepEqual(summary(revisit(t)), t.result)
  assert(!verifyTake({ ...t, hash: 'ffffdddd' }))
  assert.throws(() => unpack([0, -1]))
  assert.throws(() => unpack([(maxInputFrames + 1) * 1024]))
  const g = start(spec)
  tick(g, LEFT)
  assert.throws(() => saveTake(g, [], false))
})
test('late white bells change the next entire movement and trade stationary bells for an extra second', () => {
  const journey = explore(spec, 7)
  const points = journey.list
    .map((d, i) => (d.stage === 5 && [1, 3].includes(d.line) ? i : -1))
    .filter(i => i >= 0)
  assert.equal(points.length, 2)
  for (const at of points) {
    const { lanes } = split(journey, at)!
    const [a, b] = lanes.map(l => structuredClone(l.game))
    assert.equal(a.reply, 'anchor')
    assert.equal(b.reply, 'breath')
    assert.equal(b.next - a.next, 60)
    const A = structuredClone(a.spots),
      B = structuredClone(b.spots)
    wait(a, 30)
    wait(b, 30)
    assert.deepEqual(a.spots, A)
    assert.notDeepEqual(b.spots, B)
    assert(a.waves.length > 0)
    assert.equal(b.waves.length, 0)
    tick(a, RETRY)
    assert.equal(a.reply, null)
    assert.equal(a.step, 0)
  }
})
test('J-only control receives the mandatory K tutorial but makes every later release with J', () => {
  for (const voice of ['duet', 'free', 'tide'] as const) {
    const r = attempt({ ...spec, voice }, 71, 'noCast', { record: true })
    assert.equal(r.result.forward, 1)
    assert(r.result.back >= 2)
    assert.equal(r.result.won, voice !== 'duet')
  }
})
