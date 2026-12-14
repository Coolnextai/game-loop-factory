import assert from 'node:assert/strict'
import test from 'node:test'
import { restorePair, reviewIndex, writePair } from '../src/pipeline/links.ts'
import type { Line } from '../src/pipeline/line.ts'
import sample from '../src/pipeline/example.json' with { type: 'json' }
const p = sample as unknown as Line
const q = (text: string) => new URLSearchParams(text)
test('Paused review positions are human-readable and bounded by retained stages', () => {
  assert.equal(reviewIndex(q('stage=1'), 19), 0)
  assert.equal(reviewIndex(q('stage=19'), 19), 18)
  for (const t of ['0', '20', '-1', '1.5', '3e0', '__proto__', 'NaN', ''])
    assert.equal(reviewIndex(q('stage=' + t), 19), undefined)
})
test('A paused prototype pair restores both strategies, frame, seed and rendering mode', () => {
  const params = q('showcase=tide&view=parallel')
  const pair = {
    a: 'verb-salvage',
    b: 'verb-guide',
    seed: 41,
    frame: 0,
    strategy: 'saver' as const,
    second: 'artist' as const,
    repeat: false,
    white: true,
    same: false,
  }
  writePair(params, pair)
  assert.deepEqual(restorePair(p, params), pair)
  assert.equal(params.get('view'), 'parallel')
  assert.equal(params.get('showcase'), 'tide')
})
test('The evidence bookmark points to the original round and chosen candidate', () => {
  const params = q('showcase=tide&view=parallel')
  const pair = {
    a: 'r5-0',
    b: 'r5-1',
    round: 5,
    candidate: 1,
    axis: 'loop' as const,
    seed: 151,
    frame: 1631,
    strategy: 'keeper' as const,
    second: 'artist' as const,
    repeat: true,
    white: false,
    same: true,
  }
  writePair(params, pair)
  assert.deepEqual(restorePair(p, params), pair)
  assert.deepEqual(restorePair(p, q('lap=2')), { a: 'V05', b: 'V06', repeat: true })
})
test('Unknown ids or recorded keys are not accepted as shareable comparisons', () => {
  for (const v of [
    'v1=V02',
    'v1=V55&v2=V06',
    'v1=verb-unknown&v2=V01',
    'v1=human-0&v2=V02',
    'v1=r5-9&v2=V01',
  ])
    assert.equal(restorePair(p, q(v)), undefined)
  const x = restorePair(p, q('v1=V01&v2=V06&styleA=constructor&at=-3&seed=999999999'))
  assert.equal(x?.frame, undefined)
  assert.equal(x?.strategy, undefined)
  assert.equal(x?.seed, undefined)
  const params = q('view=parallel&v1=V01&v2=V06&at=337&styleA=keeper&lap=2')
  writePair(params, { a: 'human-0', b: 'V06', same: true })
  assert.equal(String(params), 'view=parallel')
})
