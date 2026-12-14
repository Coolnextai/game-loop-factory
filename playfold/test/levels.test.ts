import test from 'node:test'
import assert from 'node:assert/strict'
import { localAnswer, proposal } from '../src/core/producer.ts'
import { makeSpec, pinLayout, verify, verifyChange, diff } from '../src/core/spec.ts'
import { start } from '../src/core/play.ts'
import { translate } from '../server/astra.ts'

test('pinning one road segment preserves downstream procedural generation and changes only requested fields', () => {
  const s = makeSpec('rally')
  const v = localAnswer(proposal('第 2 段近路移到左侧，节省 120 米，改成右弯', 'rally', s)).idea!.spec
  assert.deepEqual(v.layout?.[2], { gate: -1, skip: 120, turn: 1 })
  for (let seed = 0; seed < 20; seed++) {
    const r = start(s, seed).road,
      a = start(v, seed).road
    assert.equal(a[1].gate, -0.56)
    assert.equal(a[1].skip, 120)
    assert(a[1].curve > 0)
    assert.deepEqual(r.slice(2), a.slice(2))
    assert.deepEqual(r[0], a[0])
  }
  assert.throws(() => verifyChange(s, v, ['seed']))
  assert.equal(diff(s, pinLayout(v, 2)).length, 0)
})
test('a specified date does not change horizon, goal or unselected dates', () => {
  const s = makeSpec('grow')
  const v = localAnswer(proposal('第 3 天设为雨天，市价 7 金', 'grow', s)).idea!.spec
  assert.equal(v.length, s.length)
  assert.equal(v.goal, s.goal)
  for (let seed = 0; seed < 5; seed++) {
    const a = start(v, seed).days,
      b = start(s, seed).days
    assert.deepEqual(a[2], { rain: true, price: 7 })
    assert.deepEqual(a.slice(3), b.slice(3))
  }
  assert(!localAnswer(proposal('第 3 天设为雨天，市价 7 金', 'grow', s, ['seed'])).idea)
  assert.throws(() => verify(pinLayout(s, 0, { rain: true })))
  assert.throws(() => verify(pinLayout(s, 1, { price: 9 })))
  assert.throws(() => verify(pinLayout(s, 5, { turn: 1 })))
  assert.throws(() => verify(pinLayout(makeSpec('rally'), 1, { rain: true })))
})
test('structured model adjustments cannot bypass layout type, number or lock', () => {
  const t = proposal('调整第三天', 'grow')
  const base = { title: '暴雨', reply: '已调整', risk: '', hypothesis: '', rules: null, unmet: [] }
  const edit = { op: 'rain', value: 1, effectList: [], offsetX: null, offsetY: null, island: 3 }
  const res = translate(t, { ...base, edits: [edit, { ...edit, op: 'price', value: 6 }] })
  assert.deepEqual(res.idea?.spec.layout?.[3], { price: 6, rain: true })
  for (const delta of [{ island: 15 }, { value: 6 }, { op: 'skip' }, { offsetX: 5 }]) {
    assert.throws(() => translate(t, { ...base, edits: [{ ...edit, ...delta }] }))
  }
  assert.throws(() => translate({ ...t, locks: ['seed'] }, { ...base, edits: [edit] }))
})
