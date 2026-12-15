import test from 'node:test'
import assert from 'node:assert/strict'
import lesson from '../src/pipeline/lesson.json' with { type: 'json' }
import spire from '../src/pipeline/spire.json' with { type: 'json' }
import classic from '../src/pipeline/example.json' with { type: 'json' }
import shared from '../src/pipeline/wind.json' with { type: 'json' }
import { type Line, gate, produce, approve, revise } from '../src/pipeline/line.ts'
import { type AirLab, airIntent, checkAirLab, inventAir } from '../src/pipeline/flightLab.ts'
import { type Lab } from '../src/pipeline/synthesize.ts'
import {
  levelLanes,
  levelStart,
  levelFrame,
  levelText,
  mainChoice,
  levelProof,
  levelKey,
  challengeRooms,
  laneReel,
} from '../src/pipeline/levels.ts'
import { planPreview } from '../src/pipeline/previewPlan.ts'
import { commissioned } from '../src/pipeline/producer.ts'
import { checkLine, importLine, portable } from '../src/pipeline/check.ts'
import { broadWires, initial, nodeGroup } from '../src/pipeline/flowMap.ts'
import { runAir, airExperiment } from '../src/pipeline/commonInput.ts'
import { trackShape, replayFlight } from '../src/tide/wind.ts'
import { fingerprint } from '../src/tide/design.ts'
import { create, tick } from '../src/tide/world.ts'
import { replay, hash } from '../src/tide/pilot.ts'

const air = lesson as unknown as AirLab
const stars = spire.lab as unknown as Lab
const base = classic as unknown as Line
test('Layout stores an independent blockout, with its own task group and one port per design', () => {
  assert.equal(nodeGroup('map'), 'box')
  assert.equal(nodeGroup('box'), 'box')
  assert.equal(nodeGroup('build'), 'build')
  assert.equal(nodeGroup('audit'), 'build')
  for (const n of [1, 2, 3, 4]) {
    const links = broadWires(initial, n, true, true)
    const branches = links.filter(k => k.from === 'design' && k.to === 'box')
    assert.deepEqual(
      branches.map(w => w.branch),
      Array.from({ length: n }, (_, i) => i),
    )
    assert.equal(new Set(branches.map(w => w.end.y)).size, n)
    assert(!links.some(k => k.from === 'design' && k.to === 'build'))
    assert(links.some(k => k.from === 'box' && k.to === 'build'))
    assert(links.some(k => k.from === 'content' && k.to === 'build'))
  }
  const layout = { box: { x: 617, y: 15 }, build: { x: 986, y: -45 } }
  const saved = importLine(portable({ ...base, layout }))
  assert.deepEqual(saved.layout, layout)
  assert.throws(() => checkLine({ ...base, layout: { box: { x: Infinity, y: 0 } } }))
})
for (const [family, lab] of [
  ['air', air],
  ['stars', stars],
] as const) {
  test(
    family +
      ' A/B/C use nine playable challenge rooms, with identical spawn and simulation for both renderers',
    () => {
      const { line } = planPreview(lab.brief, {}, lab, 2)
      assert(line)
      assert.equal(mainChoice(line), 2)
      const original = JSON.stringify(line)
      const lanes = levelLanes(line, line.d)
      assert.deepEqual(
        lanes.map(l => l.code),
        ['A', 'B', 'C'],
      )
      for (const [segment, room] of challengeRooms.entries()) {
        assert.equal(new Set(lanes.map(l => levelKey(l, segment))).size, 3)
        for (const [i, lane] of lanes.entries()) {
          const white = levelStart(lane, segment, true),
            rendered = levelStart(lane, segment, false)
          assert(white.white && !rendered.white && white.rehearsal && rendered.rehearsal)
          assert.deepEqual(white.d.wind || white.d.sigil, lab.options[i])
          assert.deepEqual(white.d, rendered.d)
          assert.deepEqual(white.entry, rendered.entry)
          assert.equal(white.seed, rendered.seed)
          assert.equal(white.entry.room, room)
          assert(levelText(lane, segment).goal)
          const reel = laneReel(lane, segment)
          assert(levelProof(reel, segment))
          const frame = levelFrame(reel, room)
          const at = create(white.d, white.seed, white.entry)
          for (const mask of reel.trace.slice(0, frame)) tick(at, mask)
          assert.equal(at.stage.i, room)
          assert.equal((at.flight || at.board)?.index, segment)
          assert.equal(hash(replay(rendered.d, rendered.seed, reel.trace, rendered.entry)), hash(reel.game))
        }
      }
      assert.equal(JSON.stringify(line), original)
      assert.deepEqual(line.deliveries, {})
    },
  )
}
test('A shared course stays fixed on request and same-input experiments never alter individual course data', () => {
  const fixed = (shared as unknown as Line).air!
  checkAirLab(fixed)
  assert.equal(new Set(fixed.options.map(trackShape)).size, 1)
  assert.deepEqual(
    air,
    inventAir({ brief: air.brief, intent: airIntent(air.brief), generation: 1, seed: air.seed }),
  )
  const before = JSON.stringify(air)
  const x = airExperiment(air.options)!
  assert(x && x.distinct > 1)
  const common = air.options.map(w => ({ ...w, routes: air.options[x.owner].routes }))
  assert.deepEqual(runAir(common, x.owner, x.index), x)
  assert.equal(JSON.stringify(air), before)
  const duplicate = structuredClone(air)
  duplicate.options[1].routes = duplicate.options[0].routes
  assert.throws(() => checkAirLab(duplicate))
  assert.throws(() => checkAirLab({ ...air, courses: undefined }))
  assert.throws(() => checkAirLab({ ...air, courses: 'bad' } as never))
})
test('New motion proposals retain valid independent courses across seeds; a fitted route is always beatable', () => {
  const brief = '做一个风环动作冒险，按每种动作单独编排关卡。'
  for (const seed of [0, 17, 281, 6559, 13923, 4294967295]) {
    const list = inventAir({ brief, intent: airIntent(brief), generation: 1, seed })
    checkAirLab(list)
    assert.equal(list.courses, 'individual')
    assert.equal(new Set(list.options.map(trackShape)).size, list.options.length)
    for (const w of list.options) for (let i = 0; i < 3; i++) assert(replayFlight(w, i).done)
  }
})
test('Each classic whitebox exercises its own mechanic, while the mainline remains a combination', () => {
  const lanes = levelLanes(base, base.d)
  assert.deepEqual(
    lanes.map(l => l.code),
    ['A', 'B', 'C', 'D'],
  )
  assert.equal(new Set(lanes.map(l => levelKey(l, 1))).size, 4)
  for (const lane of lanes) {
    const reel = laneReel(lane, 1)
    assert.equal(reel.game.stage.verb, lane.verb)
    assert(reel.entry.solo && levelProof(reel, 1))
    assert.deepEqual(reel.d.side, [])
  }
  assert(base.d.side.length > 0)
})
test('Director approves the selected blockout before assembly. Switching rules invalidates the dependent outputs.', async () => {
  const { line } = planPreview(air.brief, { mode: 'director' }, air, 1)
  assert(line)
  const submitted = commissioned(line.q, air, undefined, 'tide-blockout-test', 50, 1)
  const first = await produce(submitted)
  assert.equal(gate(first), 'mix')
  assert(first.deliveries.box?.proof?.ok && first.deliveries.probe && first.deliveries.refine)
  assert(!first.deliveries.scope && !first.deliveries.visual && !first.versions.length)
  const second = await produce(approve(first))
  assert.equal(gate(second), 'trial')
  assert(second.deliveries.map && second.deliveries.box?.proof?.ok)
  assert(second.deliveries.build && second.deliveries.audit && second.deliveries.trial)
  assert(!second.rounds.length)
  const built = await produce(approve(second))
  checkLine(built, true)
  assert(built.deliveries.build && built.deliveries.audit)
  assert.equal(fingerprint(built.versions.at(-1)!.d), fingerprint(line.d))
  assert.equal(mainChoice(built), 1)
  const changed = revise(built, levelLanes(built, built.d)[2].d)
  for (const k of ['map', 'box', 'build', 'audit', 'trial'] as const) assert(!changed.deliveries[k], k)
  assert.equal(mainChoice(changed), 2)
  assert.equal(mainChoice(built), 1)
})

import { levelRequest } from '../src/pipeline/levels.ts'
import { question } from '../src/pipeline/producer.ts'
import { fixedCourse } from '../src/pipeline/flightLab.ts'
test('Producer distinguishes opening a level from redesigning or asking about it', () => {
  assert.deepEqual(levelRequest('试玩 B 的进阶白模'), {
    index: 1,
    segment: 1,
    play: true,
    white: true,
    main: false,
  })
  assert.deepEqual(levelRequest('查看 C 的终幕实机'), {
    index: 2,
    segment: 2,
    play: false,
    white: false,
    main: false,
  })
  assert.equal(levelRequest('试玩 D 白模')?.index, 3)
  assert(levelRequest('打开主线白模')?.main)
  assert(!levelRequest('查看白模后改成其他玩法'))
  assert(!levelRequest('怎么打开白模？'))
  assert.equal(question(base, '每个玩法是不是对应一个不同的白模？')?.to, 'canvas')
  assert.match(question(shared as unknown as Line, '白模是不是一样？')!.reply, /共用进阶关布局/)
  assert(fixedCourse('几种动作套用同一张地图'))
  assert(!fixedCourse('不要固定风环，每套分别设计白模'))
})
