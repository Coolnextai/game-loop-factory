import test from 'node:test'
import assert from 'node:assert/strict'
import { newBudget, observeFrame } from '../src/runtime/space/budget.ts'

test('adaptive renderer keeps full detail through pauses, scrubbing and transient stalls', () => {
  const g = newBudget(1440)
  for (let n = 0; n < 150; n++) observeFrame(g, n, n * 17, 8)
  // A display capped at 30 Hz should not force low detail when drawing is cheap.
  for (let n = 150; n < 210; n++) observeFrame(g, n, 149 * 17 + (n - 149) * 33.33, 9)
  const before = { ...g }
  observeFrame(g, 209, 5000, 500)
  assert.deepEqual(g, before)
  observeFrame(g, 210, 8510, 1)
  observeFrame(g, 211, 8640, 103)
  observeFrame(g, 390, 9100, 109)
  observeFrame(g, 0, 9400, 5)
  assert.equal(g.res, 1440)
  assert.equal(g.fallback, false)
})
test('slow frames reduce resolution first, recover at speed and activate compatibility only after repeated stalls at the floor', () => {
  const g = newBudget(1440)
  let t = 0,
    n = 0
  const paint = (ms: number, dt: number) => observeFrame(g, ++n, (t += dt), ms)
  for (let i = 0; i < 5; i++) paint(36, 40)
  assert(g.res < 1440 && g.res >= 528)
  assert(!g.fallback)
  for (let i = 0; i < 350; i++) paint(7, 17)
  assert.equal(g.res, 1440)
  assert(!g.fallback)
  for (let i = 0; i < 5; i++) paint(240, 260)
  assert.equal(g.res, 528)
  assert(!g.fallback)
  for (let i = 0; i < 24; i++) paint(18, 25)
  assert(!g.fallback)
  for (let i = 0; i < 6; i++) paint(4, 95)
  assert(!g.fallback)
  paint(4, 95)
  assert(g.fallback)
})
