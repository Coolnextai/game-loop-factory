import assert from 'node:assert/strict'
import test from 'node:test'
import { assignments, placement } from '../src/pipeline/assignments.ts'
import { type Line, restore } from '../src/pipeline/line.ts'
import sample from '../src/pipeline/example.json' with { type: 'json' }
const p = sample as unknown as Line
test('Producer marks the correct admission round of a once-reserved game', () => {
  const info = assignments(p)
  assert.equal(info.title, 'V06')
  assert.match(info.starting, /备选 拾星/)
  assert.match(info.current, /渡口选路 拾星/)
  assert.deepEqual(
    info.rows.filter(k => k.changed).map(k => k.label),
    ['备选 → 渡口选路'],
  )
  assert.deepEqual(info.rows[3].evidence, { round: 4, axis: 'depth', pick: 3, version: 'V05' })
  assert.equal(placement(p.d, 'counter'), '辅玩法')
})
test('The designed slot can be optional only when players choose their shore', () => {
  const d = { ...p.d, crossing: 'relay' as const }
  const info = assignments(p, d)
  assert.equal(info.title, '未合成草案')
  assert.equal(info.rows[3].now, '辅玩法')
  assert.equal(info.rows[3].evidence, undefined)
  assert.ok(!info.current.includes('渡口选路'))
})
test('Restoring a pre-fork version removes the provenance link and preserves the original plan', () => {
  const restored = restore(p, 4)
  assert.equal(assignments(restored).title, 'V07')
  assert.equal(assignments(restored).rows[3].now, '备选')
  assert.equal(assignments(restored).rows[3].evidence, undefined)
  assert.equal(assignments(restored).starting, assignments(p).starting)
  assert.equal(assignments(restore(restored, 6)).rows[3].evidence, undefined)
})
test('A later addition is not incorrectly claimed as an original proposal', () => {
  const events = structuredClone(p.events)
  events.at(-1)!.stage!.rank = ['guide', 'counter', 'echo']
  const report = assignments({ ...p, events })
  assert.ok(!report.starting.includes('拾星'))
  assert.equal(report.rows.at(-1)!.before, '后续追加')
})
