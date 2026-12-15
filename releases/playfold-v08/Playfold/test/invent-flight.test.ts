import assert from 'node:assert/strict'
import test from 'node:test'
import { type Line, block, revise, restore } from '../src/pipeline/line.ts'
import { flightStudy, flightDiff, naive, exampleTracks, solveCourse } from '../src/tide/aerobatics.ts'
import {
  type Law,
  type Wind,
  flightTick,
  goalRing,
  startFlight,
  windPlay,
  replayFlight,
  windID,
  checkWind,
  trackShape,
  structure,
  planInput,
} from '../src/tide/wind.ts'
import {
  airIntent,
  airChallengers,
  family,
  generateAir,
  inventAir,
  checkAirLab,
  validateAir,
  obeyAir,
} from '../src/pipeline/flightLab.ts'
import { base, plain, withWind, fingerprint, checkDesign } from '../src/tide/design.ts'
import { type Game, create, tick, JUMP, LEFT, RIGHT, K, L } from '../src/tide/world.ts'
import { drive, hash, replay } from '../src/tide/pilot.ts'
import { verifyRecord, routeProof, evaluate } from '../src/pipeline/evidence.ts'
import { checkLine, importLine, portable } from '../src/pipeline/check.ts'
import { labCompare, offersOf } from '../src/pipeline/concepts.ts'
import { restorePair, writePair } from '../src/pipeline/links.ts'
import { singleFactor, designControl, recordControl } from '../src/pipeline/hypothesis.ts'
import { labPair, question } from '../src/pipeline/producer.ts'
import { testFacts, testsOf } from '../src/pipeline/experiments.ts'
import { requestOrder } from '../server/tideModel.ts'
import { localOrder } from '../src/pipeline/plan.ts'
import raw from '../src/pipeline/wind.json' with { type: 'json' }
const p = raw as unknown as Line,
  lab = p.air!,
  w = lab.options[0]
const use = (source: Law['source']): Law => ({ source, impulse: 'rise', trigger: 'beat', link: 'loft' })
const run = (g: Game, frames: number, mask = 0) => {
  for (let n = 0; n < frames; n++) tick(g, mask)
}
test('real-time language routes natural-language edits and applies explicit exclusions', () => {
  assert.equal(family('我要做一个平台跳跃游戏，不要星台解谜'), 'wind')
  assert.equal(family('动作冒险，灯灵慢我两步，按 K 换位'), 'board')
  assert.equal(family('保留落地蓄能，去掉冲刺，空中再跳'), 'wind')
  const i = airIntent('先落地储风，空中冲刺，到最高点时悬停')
  assert.deepEqual(i.set, { source: 'land', impulse: 'rush', trigger: 'crest', link: 'hold' })
  const r = airIntent('不要冲刺，改成二段跳，松开方向时缓降，宽松一些', i)
  assert.deepEqual(r.set, { source: 'land', impulse: 'rise', trigger: 'free', link: 'sail' })
  assert.equal(r.pace, 'easy')
  assert(r.avoid.includes('impulse.rush'))
  assert(obeyAir({ source: 'land', impulse: 'rise', trigger: 'free', link: 'sail' }, r))
  assert.throws(() => validateAir({ ...r, avoid: ['trigger.free'] }))
  assert.throws(() => validateAir({ ...i, set: { source: 'fog' } } as never))
  assert.deepEqual(airIntent('自由发挥', r).set, {})
})
test('three wind routes are playable, have progressive gates, and rely on the linked action', () => {
  checkLine(p, true)
  assert.deepEqual(
    lab,
    inventAir({ seed: lab.seed, brief: lab.brief, generation: 1, intent: airIntent(lab.brief) }),
  )
  for (const x of lab.options) {
    checkWind(x)
    assert.equal(trackShape(x), trackShape(w))
    const stats = flightStudy(x)
    assert.equal(stats.tries, 18)
    assert(stats.link > 0)
    assert(stats.hasty <= 18 && stats.adapt <= 18 && stats.noise <= 18)
    assert.deepEqual(
      x.routes.map(r => r.gates.length),
      [1, 2, 2],
    )
    for (const [i, r] of x.routes.entries()) {
      assert(replayFlight(x, i).done)
      assert(!replayFlight(x, i, r.plan, 0, 0, 'charge').done)
      assert(!replayFlight(x, i, r.plan, 0, 0, 'launch').done)
      assert.equal(!replayFlight(x, i, r.plan, 0, 0, 'link').done, stats.rooms[i].needed)
      for (const bit of [LEFT, RIGHT, JUMP, L, K]) {
        const f = startFlight(x, i)
        for (let n = 0; n < 300; n++) flightTick(f, n % 9 ? 0 : bit)
        assert(!f.done)
      }
      const bad = structuredClone(x)
      bad.routes[i].plan = { jump: 125, fire: 129, coast: 161, steer: -1 }
      assert.equal(naive(x, i, 4, 'adapt').done, naive(bad, i, 4, 'adapt').done)
    }
    const d = withWind(p.d, x)
    const { game, trace } = drive(d, 59, 'keeper', {}, true)
    assert.equal(game.flights.length, 3)
    assert(game.flights.every(f => !f.assisted))
    assert.equal(game.screen, 'won')
    assert.equal(hash(game), hash(replay(d, 59, trace)))
    assert(
      !verifyRecord({
        axis: 'depth',
        d,
        keys: '',
        seed: 59,
        at: 445,
        note: '',
        entry: {},
        end: hash(game),
        won: true,
      }),
    )
    assert(routeProof(d).ok)
  }
  assert(lab.options.slice(1).every(value => flightDiff(w.law, value.law) > 1))
  assert.equal(flightDiff(w.law, w.law), 0)
  assert.equal(fingerprint(plain(withWind(base, w))), fingerprint(base))
})
test('all four sources change how a flight is prepared, and the ability transfers to ordinary movement', () => {
  for (const s of ['land', 'run', 'turn', 'crest'] as const) {
    const law = use(s)
    const x = solveCourse(law, exampleTracks)!
    assert(x && x.routes.every((_, i) => replayFlight(x, i).done))
    const g = create(withWind(base, x))
    assert(g.flight)
    const f = g.flight
    for (let j = 0; j < 290 && g.flight; j++) tick(g, planInput(law, goalRing(f).plan, j))
    assert(!g.flight && g.wing?.charge === true)
    assert(g.flights.length === 1 && !g.flights[0].assisted)
    assert.equal(g.dust, 3)
    tick(g, JUMP)
    run(g, 17)
    tick(g, JUMP)
    assert(g.wing?.casts === 1 && g.vy < 0)
    tick(g, 0)
    tick(g, JUMP)
    assert.equal(g.wing?.casts, 1)
    run(g, 60)
    assert.equal(g.wing?.combos, 1)
  }
})
test('requesting navigation requires two failed attempts, cannot be spammed or counted as unassisted', () => {
  const f = startFlight(w)
  windPlay(f, K)
  assert(!f.assisted)
  const g = create(withWind(base, w))
  for (let j = 0; j < 3; j++) {
    tick(g, JUMP | LEFT)
    run(g, 17, LEFT)
    tick(g, JUMP | LEFT)
    run(g, 84, LEFT)
  }
  assert(g.flight && g.flight.wing.casts === 2)
  tick(g, K)
  assert(g.flight.assisted)
  run(g, 256)
  assert(g.flights[0].assisted)
  assert.equal(g.dust, 1)
  assert(!g.wing?.charge)
})
test('tampered evidence and limits are rejected, a stored plan cannot alter the identity of the action', () => {
  const broken = (fn: (w: Wind) => void) => {
    const v = structuredClone(w)
    fn(v)
    return v
  }
  assert.throws(() =>
    checkWind(
      broken(o => {
        o.routes[1].gates[0][0] = -1
      }),
    ),
  )
  assert.throws(() =>
    checkWind(
      broken(o => {
        o.routes[2].plan.jump = o.routes[2].plan.fire
      }),
    ),
  )
  assert.throws(() =>
    checkWind(
      broken(o => {
        o.routes[1].plan.steer = 9 as never
      }),
    ),
  )
  assert.throws(() =>
    checkWind(
      broken(o => {
        o.routes.pop()
      }),
    ),
  )
  assert.throws(() => checkDesign({ ...base, wind: { ...w, code: 'invalid' } as Wind }))
  const alt = broken(o => {
    o.name = '新的名字'
    o.routes[0].plan.jump = 127
  })
  assert.equal(windID(w), windID(alt))
  assert.throws(() => checkAirLab({ ...lab, options: [w, w] }))
  assert.throws(() => checkAirLab({ ...lab, examined: -10 }))
  assert.throws(() => revise(block(p, 'wind'), withWind(p.d, lab.options[1])))
})
test('a controlled counterfactual changes one operation without replacing the master, preserves the same physics trial', () => {
  for (const { d } of offersOf(p)) {
    const candidate = designControl(p, d)
    assert(candidate?.wind && d.wind)
    assert.equal(trackShape(candidate.wind), trackShape(d.wind))
    const pair = { a: d, b: candidate }
    assert(singleFactor(pair))
    assert(testFacts(pair).isolated)
    const next = recordControl(p, pair)
    assert.equal(next.d, p.d)
    assert.equal(next.protocols?.[0].right, fingerprint(candidate))
    const reopened = importLine(portable(next))
    const saved = testsOf(reopened)
    assert(saved.some(x => x.key === fingerprint(candidate)))
  }
  assert.throws(() => recordControl(p, labPair(p)!))
  const plan = labCompare(p, 2)!
  const q = new URLSearchParams()
  writePair(q, plan)
  assert.equal(restorePair(p, q)?.a, 'wind-2')
  assert(
    question(p, '哪个玩法有什么区别？')?.reply.includes('穿过') ||
      question(p, '什么区别')?.reply.includes('风环'),
  )
  const restored = restore(p, 1)
  assert(restored.d.wind)
  assert(evaluate(p.d, 3, true).timing)
})
test('constrained local search and RSI can change the program on the same track', async () => {
  const i = airIntent('落地蓄能，二段跳，不要悬停')
  const b = await generateAir({ intent: i, brief: '落地蓄风', seed: 39, generation: 2, parent: w })
  checkAirLab(b)
  assert(
    b.options.length >= 2 &&
      b.options.every(x => x.law.source === 'land' && x.law.impulse === 'rise' && x.law.link !== 'hold'),
  )
  const variants = airChallengers(w, lab.intent, 101)
  assert(variants.length >= 1)
  for (const n of variants) {
    assert.equal(trackShape(n), trackShape(w))
    assert.notEqual(structure(w.law), structure(n.law))
    assert(obeyAir(n.law, lab.intent))
    checkWind(n)
  }
})
test('Astra sky grammar is opt-in and has structured output only', async () => {
  const { source: _, ...order } = localOrder(p.q)
  const inspect: typeof fetch = async (url, init) => {
    assert(url)
    const input = JSON.parse(String(init?.body))
    assert.equal(input.text.format.name, 'playfold_air')
    assert(input.text.format.strict && input.store === false)
    assert(!input.input.includes('LOCAL_TEST_ONLY'))
    return new Response(
      JSON.stringify({
        status: 'completed',
        usage: { total_tokens: 905 },
        output: [
          {
            type: 'message',
            content: [{ type: 'output_text', text: JSON.stringify({ order, laws: [w.law] }) }],
          },
        ],
      }),
    )
  }
  const response = await requestOrder(
    { kind: 'tide', q: p.q, air: { intent: lab.intent } },
    'LOCAL_TEST_ONLY',
    2300,
    new AbortController().signal,
    inspect,
  )
  assert.deepEqual(response.laws, [w.law])
})
