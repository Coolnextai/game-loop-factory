import test from 'node:test'
import assert from 'node:assert/strict'
import wind from '../src/pipeline/wind.json' with { type: 'json' }
import star from '../src/pipeline/spire.json' with { type: 'json' }
import { planPreview, productionMode } from '../src/pipeline/previewPlan.ts'
import {
  group,
  nodeGroup,
  cards,
  broadWires,
  narrowWires,
  initial,
  type Layout,
  type Rect,
  type Wire,
} from '../src/pipeline/flowMap.ts'
import { type DraftLab } from '../src/pipeline/directions.ts'
import { commissioned } from '../src/pipeline/producer.ts'
import { graph, localOrder } from '../src/pipeline/plan.ts'
import { type Point } from '../src/pipeline/line.ts'
import { checkLine } from '../src/pipeline/check.ts'

const pairs = [
  'producer-design',
  'producer-content',
  'design-box',
  'content-box',
  'content-build',
  'box-build',
  'build-trial',
  'trial-rsi',
  'rsi-design',
]
function onBorder(p: Point, r: Rect) {
  const x = (p.x - r.x) / r.w,
    y = (p.y - r.y) / r.h
  const between = (v: number) => v >= -1e-6 && v <= 1 + 1e-6
  assert(between(x) && between(y) && [x, x - 1, y, y - 1].some(v => Math.abs(v) < 1e-6))
}
function connected(r: Layout, links: Wire[]) {
  assert.deepEqual(
    links.map(w => w.from + '-' + w.to),
    pairs,
  )
  for (const w of links) {
    onBorder(w.start, r[w.from])
    onBorder(w.end, r[w.to])
    assert(!/undefined|NaN|Infinity/.test(w.d))
    assert.equal(!!w.arrow, w.from === 'rsi')
  }
}
test('The same seven groups account for each scheduled task exactly once', () => {
  const all = cards.flatMap(k => group[k])
  assert.equal(all.length, new Set(all).size)
  for (const count of [1, 2, 3, 4] as const) {
    const { line } = planPreview('设计横版冒险，只用经典玩法。', { count })
    assert(line)
    const tasks = graph(line.order)
    assert.equal(line.order.workflow, 'staged')
    assert.equal(tasks.length, 21 + count)
    for (const t of tasks) {
      assert(group[nodeGroup(t.id)].includes(t.id))
      for (const id of t.needs) assert(tasks.find(x => x.id === id))
    }
  }
})
test('Drag moves both endpoints of adjacent branches, leaving independent wires alone', () => {
  const orig = broadWires(initial)
  connected(initial, orig)
  for (const id of cards) {
    const m = { ...initial, [id]: { ...initial[id], x: initial[id].x - 208, y: initial[id].y + 310 } }
    const now = broadWires(m)
    connected(m, now)
    now.forEach((w, i) => assert.equal(w.d !== orig[i].d, w.from === id || w.to === id))
  }
})
test('Tablet, phone and narrow desktop layouts retain both forks, join, trial and RSI return', () => {
  for (const w of [320, 390, 576, 605, 725, 940, 1008]) {
    const phone = w < 605,
      l = 18,
      r = 23,
      b = w - l - r,
      half = (b - 24) * 0.46
    let y = 14
    const item = (x: number, width: number, h: number, top?: number) => {
      const z = top ?? y
      y = Math.max(y, z + h + 24)
      return { x, y: z, w: width, h }
    }
    const producer = item(l, phone ? b : half, 352)
    const design = phone ? item(l, b, 388) : item(l + half + 24, b - half - 24, 352, producer.y)
    const box = item(phone ? l : l + half + 24, phone ? b : b - half - 24, 368)
    const content = phone ? item(l, b, 245) : item(l, half, 368, box.y)
    const build = item(phone ? l : l + half + 24, phone ? b : b - half - 24, 368)
    const trial = phone ? item(l, b, 368) : item(l, half, 368, build.y)
    const rsi = item(l, b, 240)
    const rects = { producer, design, content, box, build, trial, rsi }
    connected(rects, narrowWires(rects, w))
  }
})
for (const [name, lab] of [
  ['stars', star.lab as unknown as DraftLab],
  ['wind', wind.air as unknown as DraftLab],
] as const) {
  test(name + ' proposals bind the displayed rule to the real order without manufacturing deliveries', () => {
    const brief = '做《长风》，给我两种解法，失误也能补救。'
    const before = JSON.stringify(lab)
    for (const [i, option] of lab.options.entries()) {
      const { line, issue } = planPreview(brief, { mode: 'director' }, lab, i)
      assert(!issue && line)
      assert.deepEqual(line.d.sigil || line.d.wind, option)
      assert.equal(line.q.title, '长风')
      assert.equal(line.job, undefined)
      assert.deepEqual(line.deliveries, {})
      assert.equal(line.events.length + line.versions.length + line.rounds.length, 0)
      const actual = commissioned(line.q, lab, localOrder(line.q), 'tide-plan-test', 10, i)
      assert.deepEqual(line.order, actual.order)
      assert.deepEqual(line.d, actual.d)
      checkLine({ ...actual, layout: { design: { x: 306, y: -86 } } })
    }
    assert.equal(JSON.stringify(lab), before)
  })
}
test('Unclear or unsupported briefs cannot use prior rules or start a pipeline', () => {
  for (const text of ['想', '我想做一款游戏', '设计一个多人联机游戏。', '全自动'.repeat(201)]) {
    const v = planPreview(text, {}, star.lab as unknown as DraftLab)
    assert(v.issue)
    assert(!v.line)
  }
  const bad = planPreview('帮我设计一个冒险。', {}, wind.air as unknown as DraftLab, 9)
  assert(bad.issue && !bad.line)
})
test('Plan mode and loop limit track the same preferences as submission', () => {
  for (const [word, mode, does] of [
    ['导演模式', 'director', '确认'],
    ['专业模式', 'pro', '逐项'],
    ['全自动', 'auto', '4 轮'],
  ] as const) {
    const { line, classic } = planPreview('只用经典玩法。' + word + '，做四轮。', {})
    assert(line && classic)
    assert.equal(line.q.mode, mode)
    assert(productionMode(line.q).includes(does))
    assert(!line.d.sigil && !line.d.wind)
  }
})
