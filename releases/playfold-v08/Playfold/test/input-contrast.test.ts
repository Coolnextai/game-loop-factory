import assert from 'node:assert/strict'
import test from 'node:test'
import sample from '../src/pipeline/spire.json' with { type: 'json' }
import wind from '../src/pipeline/wind.json' with { type: 'json' }
import { type Sigil, type Action, runSequence, objective, actions } from '../src/tide/sigil.ts'
import { type Wind, flightTick, startFlight, airborneCenter, planInput } from '../src/tide/wind.ts'
import {
  starExperiment,
  runStars,
  starObservation,
  positions,
  changeText,
  airExperiment,
  runAir,
  airObservation,
  hints,
  finalRule,
  contrast,
} from '../src/pipeline/commonInput.ts'

const stars = sample.lab.options as Sigil[]
const air = wind.air.options as Wind[]
test('The shortest shared input distinguishes the effects of all three proposals', () => {
  const before = JSON.stringify(stars)
  const probe = starExperiment(stars)!
  assert.equal(probe.distinct, 3)
  assert.deepEqual(probe.keys, ['J'])
  assert.equal(probe.first, 1)
  assert.equal(probe.owner, 0)
  assert.equal(probe.index, 0)
  const [origin, after] = runStars(stars, probe.room, probe.keys)
  assert.equal(new Set(origin.map(starObservation)).size, 1)
  assert.deepEqual(
    after.map(o => positions(o.bits)),
    [[4], [7], [1]],
  )
  assert.deepEqual(
    after.map((o, i) => changeText(origin[i], o)),
    ['点亮第 4 格', '点亮第 7 格', '点亮第 1 格'],
  )
  assert.deepEqual(hints(stars), ['J 点亮灯灵脚下', 'J 点亮镜面格', 'J 点亮脚下'])
  for (const k of actions)
    assert.deepEqual(
      runStars(stars, probe.room, [k])[1],
      stars.map(s => runSequence(s.logic, probe.room, k)),
    )
  assert.equal(JSON.stringify(stars), before)
})
test('A delayed effect needs two steps. Every prefix stops before any proposal finishes', () => {
  const games = structuredClone(stars)
  games.forEach((s, i) => {
    s.logic = {
      delay: 2,
      goals: ['harvest'],
      rules: [['even', 'any', 'light', (['me', 'mirror', 'ally'] as const)[i]]],
    }
    s.rooms = [{ ...stars[0].rooms[0], need: 1 }]
  })
  const probe = starExperiment(games)!
  assert.equal(probe.first, 2)
  assert.equal(probe.keys.length, 2)
  const states = runStars(games, probe.room, probe.keys)
  for (let i = 0; i < states.length; i++)
    for (const [k, s] of games.entries()) {
      assert.deepEqual(states[i][k], runSequence(s.logic, probe.room, probe.keys.slice(0, i).join('')))
      assert(!objective(s.logic, probe.room, states[i][k]))
    }
  for (const s of games) s.rooms[0].limit = 1
  assert.equal(starExperiment(games), undefined)
})
test('No visible novelty from renaming a rule, a different objective, or an invisible phase counter', () => {
  const a = structuredClone(stars[0])
  a.rooms = [{ ...stars[0].rooms[0], limit: 3 }]
  a.logic = { delay: 1, rules: [['J', 'any', 'light', 'me']], goals: ['harvest'] }
  const b = structuredClone(a)
  b.name = '新标题'
  b.logic.rules.push(['even', 'any', 'light', 'me'])
  b.logic.rules[1] = ['even', 'lit', 'light', 'me']
  b.logic.goals = ['glow']
  const [x, y] = runStars([a, b], a.rooms[0], ['>' as Action])[1]
  assert.notEqual(x.phase, y.phase)
  assert.equal(starObservation(x), starObservation(y))
  assert.equal(contrast([a, b]), undefined)
  assert.equal(contrast([]), undefined)
  assert.equal(contrast([a]), undefined)
  assert.equal(contrast([air[0], a]), undefined)
})
test('The shared flight probe agrees frame by frame with three real game instances', () => {
  const original = JSON.stringify(air)
  const probe = airExperiment(air)!
  assert.deepEqual([probe.owner, probe.index, probe.first, probe.best, probe.distinct], [2, 2, 101, 117, 3])
  assert.deepEqual(
    probe.frames[probe.best].map(v => v.x),
    [620, 290, 581],
  )
  assert.equal(new Set(hints(air)).size, 3)
  const ref = air[probe.owner]
  for (const offset of [-6, 0, 6]) {
    const trace = runAir(air, probe.owner, probe.index, offset)
    const actors = air.map(w => startFlight({ ...w, routes: ref.routes }, probe.index))
    assert.equal(trace.frames.length, trace.keys.length + 1)
    assert.equal(trace.fire, probe.fire + offset)
    assert.equal(trace.first, probe.first + offset)
    for (const [i, mask] of trace.keys.entries()) {
      assert.equal(mask, planInput(ref.law, ref.routes[probe.index].plan, i, offset))
      for (const [j, actor] of actors.entries()) {
        assert(!actor.done && !actor.retry)
        flightTick(actor, mask)
        const actual = [Math.round(actor.x), Math.round(airborneCenter(actor)), actor.pass].join('/')
        assert.equal(airObservation(trace.frames[i + 1][j]), actual)
      }
    }
    const counts = trace.frames.map(row => new Set(row.map(airObservation)).size)
    assert.equal(
      trace.first,
      counts.findIndex(x => x > 1),
    )
    assert.equal(trace.distinct, Math.max(...counts))
  }
  assert.equal(JSON.stringify(air), original)
})
test('Different flight maps, button timings or titles cannot make identical motion laws look different', () => {
  const a = structuredClone(air[0])
  const b = { ...air[1], law: a.law, name: '另一个名字' }
  assert.equal(airExperiment([a, b]), undefined)
  assert.equal(contrast([a]), undefined)
})
test('Orders of an action and passive produce a useful label even when the two clauses are identical', () => {
  const a = structuredClone(stars[0])
  a.logic.rules = [
    ['after', 'any', 'repeat', 'ally'],
    ['J', 'any', 'light', 'ally'],
    ['K', 'any', 'warp', 'mirror'],
  ]
  const b = structuredClone(a)
  b.logic.rules[2] = ['K', 'any', 'warp', 'ally']
  const c = structuredClone(a)
  c.logic.rules = [a.logic.rules[1], a.logic.rules[0], a.logic.rules[2]]
  assert.deepEqual(hints([a, b, c]), ['J 跟随 → 点灯', 'K 跃到灯灵脚下', 'J 点灯 → 跟随'])
  const g = runStars([a, b, c], a.rooms[0], ['K'])[1]
  assert.match(finalRule(a, 'J', g[0]), /灯灵重走.+→ 点亮/)
  assert.match(finalRule(c, 'J', g[2]), /点亮.+→ 灯灵重走/)
  assert.match(finalRule(a, '>', { ...g[0], x: 6 }), /不计步/)
})
test('A pair remains a pair and duplicate rules never inflate the count to three', () => {
  assert.equal(starExperiment(stars.slice(0, 2))!.distinct, 2)
  assert.equal(starExperiment([stars[0], stars[1], stars[0]])!.distinct, 2)
  assert.equal(airExperiment(air.slice(0, 2))!.distinct, 2)
  assert.equal(airExperiment([air[0], air[0], air[2]])!.distinct, 2)
})
