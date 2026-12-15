import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { commissioned, requestFrom } from '../src/pipeline/producer.ts'
import { approve, gate, pending, decide, produce, type Line, complete, revise } from '../src/pipeline/line.ts'
import { checkLine, portable, importLine, stagedCopy } from '../src/pipeline/check.ts'
import { planPreview } from '../src/pipeline/previewPlan.ts'
import { graph } from '../src/pipeline/plan.ts'
import {
  experienceGoal,
  assessLanes,
  ruleStudy,
  testReward,
  refinePrototype,
} from '../src/pipeline/prototype.ts'
import { levelKey, levelLanes, levelProof, laneReel } from '../src/pipeline/levels.ts'
import { fieldCount, fieldGame, fieldResult, capture, saveSession } from '../src/pipeline/field.ts'
import {
  productionReport,
  verifyUnits,
  manifest,
  applyPlan,
  briefSpec,
  saveBook,
  currentBook,
  issueProduction,
  edition,
  checkBook,
  unitCost,
  type Receipt,
  type Book,
} from '../src/pipeline/production.ts'
import { compareDesigns, compareRuns } from '../src/pipeline/paired.ts'
import { evaluate } from '../src/pipeline/evidence.ts'
import { unitsFor } from '../src/pipeline/units.ts'
import { queueMedia, finishMedia } from '../src/pipeline/commissionMedia.ts'
import { J, K, LEFT, RIGHT, tick } from '../src/tide/world.ts'
import { steerPlan } from '../src/tide/voyage.ts'
import { fingerprint } from '../src/tide/design.ts'
import { makeAsset } from '../src/tide/media.ts'
import exampleAir from '../src/pipeline/wind.json' with { type: 'json' }
import exampleBoard from '../src/pipeline/spire.json' with { type: 'json' }
import sample from '../src/pipeline/voyage.json' with { type: 'json' }

const project = sample as unknown as Line
const brief =
  '做一个《夜色摆渡》双船冒险，右船重复上一步。航线决定带走星砂还是护幕。希望有 NPC 剧情和继承再战。优化一轮。'
const make = (mode: 'auto' | 'director' | 'pro' = 'auto') => commissioned(requestFrom(brief, {}, mode))
const fixture: Receipt = {
  people: 5,
  understood: 4,
  retry: 3,
  read: 'pass',
  quality: 'pass',
  stable: 'pass',
  frame: 20,
  load: 1.2,
  memory: 120,
  hours: 1,
  rework: 0,
  fees: 0,
}
const evidence: Book = {
  spec: { device: '仅测试', budget: 200, rate: 100 },
  setup: 0,
  note: '测试目标',
  original: fixture,
  repeat: { ...fixture, hours: 0.5, rework: 0.25, fees: 5 },
}

test('director keeps all three independently playable blockouts before the core choice, with no early art', async () => {
  const p = await produce(make('director'))
  checkLine(p, true)
  assert.equal(gate(p), 'mix')
  assert(!p.deliveries.scope && !p.deliveries.build && !p.deliveries.sound)
  assert(p.deliveries.refine && p.deliveries.probe && p.deliveries.box)
  const lanes = levelLanes(p, p.d)
  assert.deepEqual(
    lanes.map(x => x.code),
    ['A', 'B', 'C'],
  )
  for (let i = 0; i < 3; i++) {
    assert.equal(new Set(lanes.map(l => levelKey(l, i))).size, 3)
    for (const lane of lanes) assert(levelProof(laneReel(lane, i), i))
  }
  const rows = assessLanes(p)
  assert(
    rows.every(
      x => x.total === 18 && x.kind === '逐步探索' && x.passed === x.segments.reduce((a, b) => a + b),
    ),
  )
  const q = await produce(approve(p))
  assert(complete(q))
  assert.equal(gate(q), 'trial')
  assert(!q.book && !verifyUnits(q) && !q.deliveries.rsi)
  const tasks = graph(q.order)
  for (const id of ['map', 'code', 'visual', 'animate', 'tech', 'hud', 'sound']) {
    assert.deepEqual(tasks.find(x => x.id === id)?.needs, ['scope'])
    assert(Object.hasOwn(q.deliveries, id))
  }
  const after = await produce(approve(q))
  const done = pending(after) ? decide(after, false) : after
  assert(verifyUnits(done)?.units.length)
  assert(done.book?.registered)
  assert(!productionReport(done).ready)
  checkLine(done, true)
})

test('the media handoff cannot run during prototyping, twice or from an imported project', async () => {
  const controller = new AbortController()
  const send = (p: Line) => finishMedia(p, controller.signal, () => {})
  let calls = 0
  const file = makeAsset('scene', '本地测试图', readFileSync('docs/images/70-orbit.jpg').toString('base64'))
  const queued = queueMedia(make('director'), ['scene', 'scene'], async () => {
    calls++
    return [file]
  })
  const held = await produce(queued)
  assert.deepEqual(held.mediaPlan, ['scene'])
  assert.equal(await send(held), held)
  assert.equal(calls, 0)
  const ready = await produce(approve(held))
  assert(ready.deliveries.scope && !ready.deliveries.visual && !ready.deliveries.build)
  const copy = importLine(portable(ready))
  assert(!copy.mediaPlan)
  await send(copy)
  assert.equal(calls, 0)
  const [first, duplicate] = await Promise.all([send(ready), send(ready)])
  assert.equal(first, duplicate)
  assert.equal(calls, 1)
  assert(first.job && !first.mediaPlan)
  assert.equal(first.d.materials?.scene, file.id)
  const done = await produce(first)
  assert.equal(gate(done), 'trial')
  checkLine(done, true)
  const stale = await send(ready)
  assert(stale.issue && !stale.job && !stale.mediaPlan)
  assert.equal(calls, 1)
})

test('gameplay evolution changes a live reward, checks control trials, and respects locks and the chosen goal', async () => {
  const base = make()
  const experiment = testReward(base.d)!
  assert.deepEqual([experiment.before, experiment.after, experiment.controls], [0, 3, 9])
  assert.equal(refinePrototype({ ...base, locks: ['voyage'] }).d, base.d)
  const p = await produce(base)
  assert.equal(p.d.voyage?.grace, true)
  assert(p.deliveries.refine && p.deliveries.probe)
  const goal = '先观察玩家是否主动换路'
  assert.equal(experienceGoal({ ...p, order: { ...p.order, goal } }).target, goal)
  assert.equal(edition(p), p.book?.edition)
  assert(p.events.some(x => x.name.includes('同品质复做')))
  assert.equal(p.book?.issued, undefined)
})

test('independent prototype observations must replay and stay isolated by lane and segment', () => {
  const lanes = levelLanes(project, project.d)
  const lane = lanes[0]
  function attempt(dust: boolean) {
    const g = fieldGame(lane, 0)
    const keys: number[] = []
    for (const k of steerPlan(g.voyage!, dust).keys) {
      const n = k === '<' ? LEFT : k === '>' ? RIGHT : k === 'K' ? K : J
      keys.push(n)
      tick(g, n)
      if (g.voyage?.won) break
      keys.push(0)
      tick(g, 0)
    }
    return capture(g, keys)
  }
  const s = { d: lane.d, segment: 0, at: 102, first: attempt(true), again: attempt(false) }
  const result = fieldResult(s)
  assert(result.first.passed && result.again?.passed)
  const p = saveSession(project, s)
  assert.equal(fieldCount(p, lane, 0).switched, 1)
  assert.equal(fieldCount(p, lane, 0).repeat, 1)
  assert.equal(fieldCount(p, lanes[1], 0).total, 0)
  assert.equal(fieldCount(p, lane, 1).total, 0)
  assert.throws(() => saveSession(p, s))
  assert.throws(() => fieldResult({ ...s, first: { ...s.first, end: 'forged' } }))
  assert.throws(() => fieldResult({ ...s, segment: 3 }))
  checkLine(p, true)
  assert.equal(fieldCount(importLine(portable(p)), lane, 0).total, 1)
  assert(!productionReport(p).ready)
})

test('reproduction requires an independently replayable layout under the same rules and assets', () => {
  const { base, units } = unitsFor(project.d, 3)
  assert.equal(units.length, 3)
  const variants = [project.d, ...units.map(u => u.d)]
  assert.equal(new Set(variants.map(fingerprint)).size, 4)
  for (const u of units) {
    assert.deepEqual(u.d.materials, project.d.materials)
    assert.equal(u.d.voyage?.motion, project.d.voyage?.motion)
    assert.equal(u.d.voyage?.grace, project.d.voyage?.grace)
    assert.equal(u.test.consistent, 18)
    assert(u.test.ok && u.test.wins >= base.wins)
    assert(Math.abs(u.test.duration / base.duration - 1) <= 0.25)
    assert((u.test.exploration ?? 0) >= (base.exploration ?? 0) - 2)
  }
  assert.equal(manifest(project).replica?.index, units[0].index)
})

test('script success never substitutes for independent play, presentation, real-device checks or cost', () => {
  assert.equal(productionReport(project).base?.wins, 18)
  assert.equal(productionReport(project).ready, false)
  assert.throws(() => issueProduction(project))
  assert.equal(unitCost(evidence.spec!, fixture), 100)
  assert.equal(unitCost(evidence.spec!, { ...fixture, fees: undefined }), undefined)
  assert.throws(() => checkBook({ ...evidence, original: { ...fixture, people: 2 } }))
  assert.throws(() => checkBook({ ...evidence, setup: -1 }))
  for (const [k, patch] of [
    ['play', { retry: 2 }],
    ['play', { understood: 3 }],
    ['visual', { read: 'fail' }],
    ['visual', { quality: 'fail' }],
    ['engine', { frame: 40 }],
    ['engine', { stable: 'fail' }],
    ['engine', { load: 4 }],
    ['engine', { memory: 257 }],
    ['cost', { fees: 210 }],
  ] as const) {
    const p = saveBook(project, { ...evidence, repeat: { ...evidence.repeat, ...patch } })
    assert.equal(productionReport(p)[k], false, k)
    assert.throws(() => issueProduction(p))
  }
  assert.throws(() => issueProduction(saveBook(project, { ...evidence, setup: undefined })))
  assert.throws(() => issueProduction(saveBook(project, { ...evidence, repeat: { ...fixture, people: 4 } })))
  const held = { ...project, deliveries: { ...project.deliveries, rsi: undefined } }
  assert(!verifyUnits(held))
  assert.throws(() => saveBook(held, evidence))
  assert.throws(() => issueProduction(held))
})
test('production permission belongs to one revision, device, quality standard and explicit local decision', () => {
  const ready = saveBook(project, evidence)
  assert(productionReport(ready).ready && !productionReport(ready).issued)
  const issued = issueProduction(ready, Date.now())
  assert(productionReport(issued).issued)
  assert.equal(manifest(issued).costs.repeat, 80)
  assert.equal(manifest(issued).recent?.length, 2)
  checkLine(issued, true)
  const imported = importLine(portable(issued))
  assert(!productionReport(imported).issued)
  const changed = saveBook(issued, { ...currentBook(issued), spec: { ...evidence.spec, device: '新设备' } })
  assert(!changed.book?.original?.frame && !changed.book?.repeat?.stable)
  assert.equal(changed.book.original?.read, 'pass')
  assert(!productionReport(changed).ready)
  const art = saveBook(issued, { ...currentBook(issued), note: '新标准' })
  assert(!art.book?.original?.quality && !art.book?.repeat?.read)
  assert(art.book.original?.stable)
  const next = revise(issued, { ...issued.d, terrain: issued.d.terrain === 'bank' ? 'isles' : 'bank' })
  assert(!edition(next))
  assert(!currentBook(next).issued && !currentBook(next).original)
  assert.equal(currentBook(next).note, evidence.note)
  assert.throws(() => saveBook(next, issued.book!))
  const other = { ...issued, order: { ...issued.order, goal: '不同目标' } }
  assert(!productionReport(other).ready)
})

test('an explicit production target can be stated in a single brief, and never implies a measurement', () => {
  const s =
    '做一个双船冒险。重点验收鲸眠之门，目标设备为 Mac Safari，最低帧率30，内存上限256MB，加载不超过2.5秒，单关预算500元，工时单价60元。'
  assert.deepEqual(briefSpec(s), {
    focusRoom: 5,
    device: 'Mac Safari',
    fps: 30,
    memory: 256,
    load: 2.5,
    budget: 500,
    rate: 60,
  })
  assert.equal(briefSpec('预算3万元。单件预算100美元。实测加载上限3秒。取消内存上限。'), undefined)
  assert.equal(briefSpec('预算是多少？愿意继续5人。单关预算为500万。'), undefined)
  const p = applyPlan(commissioned(requestFrom(s)), { spec: { budget: 300 } })
  assert.equal(p.book?.spec?.budget, 300)
  assert.equal(p.book?.spec?.load, 2.5)
  assert(!p.book?.original && !p.book?.repeat && !p.book?.issued)
  checkLine(p, true)
  assert.throws(() => checkBook({ spec: { focusRoom: 4 } }))
  const done = saveBook(project, evidence)
  const another = saveBook(done, { ...done.book, spec: { ...done.book.spec, focusRoom: 5 } })
  assert.equal(manifest(another).representative.i, 5)
  assert(!another.book.original?.people && !another.book.repeat?.quality)
  assert(!productionReport(another).ready)
})
test('wind and puzzle rule studies compare actual changes and respect the original play space', () => {
  for (const fixture of [exampleAir, exampleBoard]) {
    const line = fixture as unknown as Line
    const lane = levelLanes(line, line.d)[0]
    const study = ruleStudy({ ...line, d: lane.d })!
    assert(study.trials.length > 0)
    for (const candidate of study.trials) {
      assert.notEqual(fingerprint(candidate.d), fingerprint(lane.d))
      for (let i = 0; i < 3; i++) assert.equal(levelKey({ ...lane, d: candidate.d }, i), levelKey(lane, i))
    }
    if (study.best) assert(study.best.after >= study.before && study.best.reason)
  }
})

test('choosing a classic fourth route preserves its letter and commissions the selected branch', () => {
  const s = '只用经典玩法，四种主线玩法。全自动。'
  const original = planPreview(s, {}, undefined, 0).line!
  const p = planPreview(s, {}, undefined, 3).line!
  assert.deepEqual(p.order.rank, original.order.rank)
  assert.equal(p.order.rank.length, 4)
  assert.equal(p.d.main, original.order.rank[3])
  const next = commissioned(p.q, undefined, p.order)
  assert.equal(next.d.main, p.d.main)
  checkLine(next)
})

test('legacy designs can opt into a staged copy without changing history, reusing a review or re-requesting media', async () => {
  for (const item of [exampleAir, exampleBoard, project]) {
    const source = item as unknown as Line
    const old: Line = { ...source, order: { ...source.order, workflow: undefined }, book: evidence }
    const json = JSON.stringify(old)
    const copy = stagedCopy(old)
    assert.equal(copy.order.workflow, 'staged')
    assert.notEqual(copy.id, old.id)
    assert.notEqual(copy.d, old.d)
    assert.deepEqual(copy.d, old.d)
    assert.deepEqual(copy.media, old.media)
    assert.deepEqual(copy.locks, old.locks)
    assert.deepEqual(copy.book?.spec, old.book?.spec)
    assert(!copy.book?.issued && !copy.book?.repeat && !copy.book?.registered && !copy.mediaPlan)
    assert.deepEqual(copy.sign, [])
    assert.equal(copy.versions.length, 0)
    assert.equal(copy.rounds.length, 0)
    assert.equal(copy.field, undefined)
    assert.equal(copy.observed.length, 0)
    assert.deepEqual(copy.deliveries, {})
    assert.throws(() => stagedCopy(copy))
    const result = await produce(copy)
    assert(result.deliveries.probe && result.deliveries.refine)
    checkLine(result)
    assert(!productionReport(result).ready)
    assert.equal(JSON.stringify(old), json)
  }
})

test('paired audit exposes individual script losses even when another run improves and the total stays unchanged', () => {
  const d = project.d
  const result = evaluate(d, 7201, true, true)
  const previous = structuredClone(result),
    current = structuredClone(result)
  const rows = (x: typeof result) => x.sample!.filter(r => r.actor !== 'spam')
  rows(previous)[0].won = false
  rows(current)[1].won = false
  const paired = compareRuns(previous, current)
  assert.equal(paired.lost, 1)
  assert.equal(paired.gained, 1)
  assert.equal(paired.worse[0].seed, rows(current)[1].seed)
  assert.equal(paired.worse[0].actor, rows(current)[1].actor)
  assert(paired.notices.some(t => t.includes('失败')))
  rows(current)[0].seed++
  assert.throws(() => compareRuns(previous, current), /同一组/)
  assert.deepEqual(compareDesigns(d, d).worse, [])
  const info = manifest(project)
  assert(info.paired?.repeat && info.paired.original)
  assert.deepEqual(info.paired.original.seeds, info.paired.repeat.seeds)
  assert(!project.versions[0].results.seeds.some(n => info.paired!.original!.seeds.includes(n)))
})
