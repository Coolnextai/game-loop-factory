import { test } from 'node:test'
import assert from 'node:assert/strict'
import { graph, connectionError, defaultRequest } from '../src/pipeline/plan.ts'
import { wire, createLine, produce, start, ready, setMode, complete, revise } from '../src/pipeline/line.ts'
import { checkLine } from '../src/pipeline/check.ts'

const make = () => createLine({ ...defaultRequest, mode: 'pro', rounds: 1 })
test('professional links order the actual queue and invalidate downstream tasks, including reverse spatial links', async () => {
  const p = wire(make(), 'sound', 'narrative')
  const q = await produce(start(p))
  assert(!ready(q).some(t => t.id === 'narrative'))
  assert.throws(() => start(q, { node: 'narrative' }), /上游/)
  const v = await produce(start(q, { node: 'visual' }))
  const n = await produce(start(v, { node: 'sound' }))
  assert(ready(n).some(t => t.id === 'narrative'))
  const full = await produce(start(n, { kind: 'produce' }))
  assert(complete(full))
  checkLine(full)
  const revision = revise(full, { ...full.d, music: full.d.music === 'strings' ? 'bells' : 'strings' })
  assert(!revision.deliveries.narrative && !revision.deliveries.box && !revision.deliveries.build)
  const unlink = wire(full, 'sound', 'narrative', true)
  checkLine(unlink)
  assert(unlink.versions.length && unlink.deliveries.sound && !unlink.deliveries.narrative)
  assert(ready(unlink).some(t => t.id === 'narrative'))
  assert.equal(unlink.order.links?.length, 0)
  const auto = await produce(start(setMode(unlink, 'auto')))
  assert(complete(auto))
  checkLine(auto)
})
test('reject cycles, lost proof gates, redundant connections, unauthorized edits and hostile imported coordinates', () => {
  const p = wire(make(), 'narrative', 'visual')
  assert.throws(() => wire(p, 'sound', 'narrative'), /循环/)
  assert.throws(() => wire(p, 'narrative', 'narrative'), /自己/)
  assert.throws(() => wire(p, 'producer', 'box'), /上游/)
  assert.throws(() => wire(p, 'narrative', 'visual'), /已经连接/)
  assert.throws(() => wire(p, 'box', 'build', true), /不可删除/)
  assert.throws(() => wire(setMode(p, 'auto'), 'visual', 'mix'), /专业/)
  assert.throws(() => wire(start(p), 'visual', 'mix'), /暂停/)
  assert(connectionError(p.order, 'rsi', 'producer'))
  assert.throws(() => graph({ ...p.order, links: [{ from: 'build', to: 'box' }] }), /循环/)
  assert.throws(() => checkLine({ ...p, wiring: { map: { x: NaN, y: 0 } } }), /位置/)
  checkLine({ ...p, wiring: { map: { x: 70, y: 200 } } })
})
