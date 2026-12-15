import assert from 'node:assert/strict'
import test from 'node:test'
import { decisions, pickPoint, forkAt, isFork, forkNames } from '../src/pipeline/forks.ts'
import { restorePair, writePair } from '../src/pipeline/links.ts'
import type { Line } from '../src/pipeline/line.ts'
import sample from '../src/pipeline/example.json' with { type: 'json' }
import { take, nextTake, replay, hash } from '../src/tide/pilot.ts'
import { scriptFor } from '../src/tide/episode.ts'
import { J, K } from '../src/tide/world.ts'

const project = sample as unknown as Line
const first = take(project.d)
const second = nextTake(first)!
test('Discover only decisions actually offered in this run, including earned return mail', () => {
  const here = decisions(first),
    again = decisions(second)
  assert.deepEqual(
    here.map(p => p.id),
    ['ask', 'forge', 'contract', 'route', 'vow', 'duet'],
  )
  assert.deepEqual(
    again.map(p => p.id),
    ['ask', 'forge', 'contract', 'route', 'post', 'duet'],
  )
  const bonus = decisions(
    take({ ...project.d, episode: { ...scriptFor(project.d, '星夜').episode, sequel: true } }),
  )
  assert.deepEqual(
    bonus.map(x => x.id),
    ['encounter', 'ask', 'reunion', 'forge', 'contract', 'route', 'vow', 'duet'],
  )
  assert.deepEqual(new Set([...here, ...again, ...bonus].map(p => p.id)), new Set(Object.keys(forkNames)))
  assert.equal(pickPoint(here)?.id, 'route')
  assert.equal(pickPoint(again)?.id, 'post')
  assert.equal(pickPoint(decisions(take(project.d, 'spam'))), undefined)
})
test('Decision traces have one controlled intervention, identical history and an unaltered original branch', () => {
  for (const source of [first, second])
    for (const point of decisions(source)) {
      const { a, b } = forkAt(point),
        k = point.frame
      assert.deepEqual(a.reel.trace.slice(0, k), b.reel.trace.slice(0, k))
      assert.equal(a.reel.trace[k], J)
      assert.equal(b.reel.trace[k], K)
      const baseline = (source.trace[k] === J ? a : b).reel
      assert.deepEqual(baseline.trace, source.trace)
      assert.deepEqual(baseline.game, source.game)
      for (const { reel } of [a, b]) {
        assert.deepEqual(reel.entry, source.entry)
        assert.equal(reel.seed, source.seed)
        assert.deepEqual(replay(reel.d, reel.seed, reel.trace, reel.entry), reel.game)
      }
    }
})
test('Costs are enforced. Empty purses and fabricated labels cannot create free upgrades', () => {
  const list = decisions(take(project.d, 'sprinter'))
  const contract = list.find(x => x.id === 'contract')!
  assert.equal(contract.dust, 0)
  assert.equal(contract.canAfford, false)
  assert.notEqual(pickPoint(list, 'contract')?.id, 'contract')
  assert.throws(() => forkAt(contract), /星砂不足/)
  assert.throws(() => forkAt({ ...contract, canAfford: true, dust: 4 }), /当前记录/)
  assert.throws(() => forkAt({ ...decisions(first)[0], id: 'post' }), /当前记录/)
})
test('Deliberately missing the opening impact records the shield, companion and heart separately', () => {
  for (const style of ['keeper', 'sprinter'] as const) {
    const x = take(project.d, style)
    const point = pickPoint(decisions(x), 'route')!
    const result = forkAt(point, true)
    assert.equal(result.a.wave?.result, style === 'keeper' ? '消耗阿璃援护' : '损失心火')
    assert.equal(result.b.wave?.result, '护幕挡潮')
    assert.equal(result.anchor + result.startA, result.a.wave?.at)
    assert.equal(result.anchor + result.startB, result.b.wave?.at)
    for (const branch of [result.a, result.b]) {
      const g = branch.reel.game
      const start = g.logs.find(e => e.i === 5 && e.kind === 'begin')!.at
      const keys = branch.reel.trace.slice(start, branch.wave!.at)
      assert(keys.length > 60)
      assert.ok(keys.every(k => k === 0))
    }
  }
})
test('Accepting a letter changes both the opening action and the ending, using the same first run', () => {
  const offer = pickPoint(decisions(second), 'post')!
  const { a, b, anchor, pause } = forkAt(offer, true)
  assert.equal(pause, false)
  assert.equal(anchor, 0)
  assert.notEqual(a.atBoss, b.atBoss)
  assert.equal(a.reel.game.result, '双岸来信')
  assert.equal(b.reel.game.result, '鲸鸣归海')
  assert.equal(a.reel.game.vow, false)
  assert.equal(b.reel.game.vow, true)
  assert.equal(a.reel.entry.shore, b.reel.entry.shore)
  assert.notEqual(hash(a.reel.game), hash(b.reel.game))
})
test('A pre-fork version and a solo prototype never receive later branches', () => {
  const earlier = project.versions.find(v => v.no === 4)!.d
  assert(!decisions(take(earlier)).some(x => x.id === 'route'))
  const old = project.versions.find(v => v.no === 5)!.d
  assert(!decisions(nextTake(take(old))!).some(x => x.id === 'post'))
  assert.deepEqual(decisions(take(project.d, 'keeper', 23, { room: 1, solo: true })), [])
})
test('A held frame remembers the candidate, fork, response and link back to the original evaluation', () => {
  const q = new URLSearchParams('view=parallel')
  const options = {
    a: 'r4-0',
    b: 'r4-3',
    round: 4,
    axis: 'depth' as const,
    candidate: 3,
    seed: 21,
    fork: 'route' as const,
    hesitate: true,
    frame: 89,
    strategy: 'keeper' as const,
    second: 'keeper' as const,
    repeat: false,
    same: false,
    white: true,
  }
  writePair(q, options)
  assert.deepEqual(restorePair(project, q), options)
  writePair(q, { a: 'V05', b: 'V06', repeat: true })
  assert(!q.has('fork') && !q.has('wait'))
})
test('Invalid shortcuts cannot enable a forced miss or introduce nonexistent decisions', () => {
  for (const k of ['constructor', '__proto__', 'play', 'lost', 'won', 'abc', '']) assert(!isFork(k))
  const get = (v: string) => restorePair(project, new URLSearchParams(v))
  assert.equal(get('fork=route&wait=1')?.hesitate, true)
  assert.equal(get('fork=post&wait=1')?.hesitate, false)
  assert.equal(get('fork=post')?.repeat, true)
  assert.equal(get('fork=constructor&wait=1'), undefined)
  assert.equal(get('v1=V01&v2=verb-guide&fork=ask')?.fork, undefined)
})
