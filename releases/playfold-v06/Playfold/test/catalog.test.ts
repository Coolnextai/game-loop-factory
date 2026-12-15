import test from 'node:test'
import assert from 'node:assert/strict'
import { makeSpec, kinds, verifyChange } from '../src/core/spec.ts'
import { searchSpace, choices, filterMatches, type Match } from '../src/core/catalog.ts'
import { directory, combine } from '../src/core/designer.ts'

test('combination index checks all non-repeating one, two and three item sets on the chosen version', () => {
  const counts = []
  for (const k of kinds) {
    const s = makeSpec(k)
    const options = directory(s).map(x => x.title)
    const sets = [...choices(options)]
    assert(sets.every(x => x.length > 0 && x.length <= 3 && new Set(x).size === x.length))
    assert.equal(new Set(sets.map(x => x.join('/'))).size, sets.length)
    const list = [...searchSpace(s, [])].filter(Boolean) as Match[]
    counts.push([sets.length, list.length])
    for (const match of list) verifyChange(s, combine(s, [], match.names).spec, [])
  }
  assert.deepEqual(counts, [
    [129, 121],
    [129, 129],
    [129, 129],
    [987, 889],
  ])
})
test('combination search uses all keywords, count, protection and actual rule changes', () => {
  const s = makeSpec('space')
  const all = [...searchSpace(s, [])].filter(Boolean) as Match[]
  const pair = filterMatches(all, '闪避储能   失联电台', 2)
  assert.equal(pair.length, 1)
  assert.equal(filterMatches(all, '失联电台，闪避储能', 2).length, 1)
  assert.equal(filterMatches(all, '闪避储能 失联电台', 1).length, 0)
  assert(filterMatches(all, '磁轨 护盾', 3).length > 0)
  const guarded = [...searchSpace(s, ['rules'])].filter(Boolean) as Match[]
  assert(guarded.length > 0 && guarded.length < all.length)
  assert.equal(filterMatches(guarded, '闪避储能 失联电台', 2).length, 0)
})
