import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  briefVoyage,
  chart,
  currents,
  helm,
  launch,
  maneuvers,
  payout,
  passage,
  tutorial,
  steerPlan,
  initialRoute,
  bow,
  type Voyage,
  type Helms,
  type Sea,
} from '../src/tide/voyage.ts'
import { commissioned, requestFrom } from '../src/pipeline/producer.ts'
import { complete, produce, start, block, restore, revise } from '../src/pipeline/line.ts'
import { checkLine } from '../src/pipeline/check.ts'
import { offersOf, labCompare } from '../src/pipeline/concepts.ts'
import { levelLanes } from '../src/pipeline/levels.ts'
import { take, hash, replay, nextTake } from '../src/tide/pilot.ts'
import { fingerprint } from '../src/tide/design.ts'
import { routeProof } from '../src/pipeline/evidence.ts'
import {
  focusRequest,
  directPatch,
  lockInstruction,
  coreSwitch,
  optimizeCount,
} from '../src/pipeline/conversation.ts'
import { writePair, restorePair } from '../src/pipeline/links.ts'
import { scriptFor } from '../src/tide/episode.ts'

import { designControl, singleFactor, recordControl } from '../src/pipeline/hypothesis.ts'
import { sameSea, voyageStudy } from '../src/tide/voyage.ts'
import { observeChange } from '../src/tide/exposure.ts'
import { J, K, LEFT, RIGHT } from '../src/tide/world.ts'

import { recurringFriction, recheck } from '../src/pipeline/evolve.ts'
import type { Line } from '../src/pipeline/line.ts'
import { readFileSync } from 'node:fs'
const q = requestFrom('做一个双船冒险，右船重复左船上一步，三段旅途保留星砂和护幕。')
function inspectMap(s: Sea) {
  assert.equal(new Set(s.solutions.map(payout)).size, 2)
  assert(new Set(s.solutions.map(a => a.keys[0])).size >= 2)
  assert(s.solutions.some(a => a.used) && s.solutions.some(a => !a.used))
  assert(!s.solutions.some(a => new Set(a.keys).size === 1))
}
test('all three voyage laws and three abilities give real opening, cost and payout decisions in all segments, including fallback charts', () => {
  for (const motion of Object.keys(currents) as Voyage['motion'][])
    for (const special of Object.keys(maneuvers) as Voyage['special'][])
      for (let phase = 0; phase < 3; phase++) {
        inspectMap(tutorial({ motion, special, seed: 0 }, phase))
        for (const seed of [1, 4567, 17, 80, 101101, 0xffffffff]) {
          const v = { motion, special, seed }
          for (let lap = 0; lap < 2; lap++) {
            inspectMap(chart(v, phase, lap))
            for (const gold of [true, false]) {
              const p = launch(v, phase, 0, lap)
              const plan = steerPlan(p, gold)
              helm(p, plan.keys[0] as Helms, 1)
              helm(p, 'undo', 2)
              assert.deepEqual(bow(p), initialRoute())
              for (const k of plan.keys) helm(p, k as Helms, 3)
              assert(p.won)
              assert.equal(passage(p).reward, gold ? 'dust' : 'shield')
            }
          }
        }
      }
})
test('an authored branch keeps its law, has its own blockout and replays after deep links', () => {
  const s = commissioned(q)
  assert.equal(s.d.voyage?.motion, 'delay')
  const versions = offersOf(s)
  assert.equal(versions.length, 3)
  assert.equal(levelLanes(s, s.d).length, 3)
  assert.equal(new Set(versions.map(o => o.d.voyage?.motion)).size, 3)
  for (const [i, o] of versions.entries()) {
    const line = commissioned(q, undefined, undefined, undefined, Date.now(), i)
    assert.equal(fingerprint(o.d), fingerprint(line.d))
    const pair = labCompare(line, i, (i + 1) % 3)!
    const params = new URLSearchParams()
    writePair(params, pair)
    assert.equal(restorePair(line, params)?.a, pair.a)
    assert.equal(restorePair(line, params)?.b, pair.b)
    const take1 = take(o.d)
    assert.equal(take1.game.screen, 'won')
    assert.equal(take1.game.passages.length, 3)
    assert.equal(hash(replay(o.d, take1.seed, take1.trace)), hash(take1.game))
    assert(routeProof(o.d).ok)
    const second = nextTake(take1)
    if (second) assert.equal(hash(replay(o.d, second.seed, second.trace, second.entry)), hash(second.game))
  }
  assert.notDeepEqual(briefVoyage('双船换位'), briefVoyage('双船翻转'))
})
test('automatic production schedules a content pass and verifies both story paths; manual dialogue and locks survive', async () => {
  const initial = commissioned({ ...q, rounds: 3, mode: 'auto' })
  const p = await produce({ ...initial, studio: true })
  checkLine(p, true)
  assert(complete(p))
  assert.equal(p.rounds.length, 3)
  const content = p.rounds.find(x => x.focus === 'content')
  assert(content)
  assert(content.candidates.some(c => c.d.episode?.sequel))
  const episode = scriptFor(p.d, '冷月').episode
  const d = {
    ...p.d,
    episode: { ...episode, sequel: true },
    lines: { ...p.d.lines, ask: '云海以外还有一座岛吗？' },
  }
  const custom = block(block(revise(p, d), 'lines'), 'episode')
  const u = await produce(start(custom, { pin: 'content', limit: 1 }))
  checkLine(u, true)
  for (const c of u.rounds[0].candidates) {
    assert.deepEqual(c.d.episode, d.episode)
    assert.deepEqual(c.d.lines, d.lines)
  }
  const prev = restore(block(block(u, 'lines'), 'episode'), 1)
  checkLine(prev, true)
  assert.equal(fingerprint(prev.d), fingerprint(initial.d))
})
test('producer distinguishes targeted changes, questions, locking, mode switches and proof requests', () => {
  const p = commissioned(q)
  assert.equal(focusRequest('优化剧情与角色'), 'content')
  assert.equal(coreSwitch(p, '换个核心玩法'), 'wind')
  assert.equal(coreSwitch(p, '换个核心玩法，双船轮流操舵'), 'voyage')
  assert.equal(coreSwitch(p, '能不能换个核心玩法？'), undefined)
  assert.equal(coreSwitch(p, '暂时不要换核心玩法'), undefined)
  assert.equal(optimizeCount('帮我优化两轮'), 2)
  assert.equal(focusRequest('把玩法深度加深'), 'depth')
  assert.equal(focusRequest('怎么优化关卡？'), undefined)
  assert.equal(focusRequest('不要再优化剧情'), undefined)
  assert.equal(directPatch(p, '可以改成月夜吗？'), undefined)
  assert.equal(directPatch(p, '不要改成月夜'), undefined)
  assert.equal(directPatch(p, '换成月夜，难度简单点')?.d.sky, 'lunar')
  assert.equal(directPatch(p, '求救台词改成「我还在等你」')?.d.lines.ask, '我还在等你')
  assert.deepEqual(lockInstruction('锁定生成素材'), { key: 'materials', lock: true })
})

test('the voyage experiment changes one input, keeps all charts, and waits for an observable difference', async () => {
  const line = await produce(commissioned({ ...q, mode: 'pro' }))
  for (const { d: a } of offersOf(line)) {
    const b = designControl(line, a)
    assert(a.voyage && b?.voyage)
    assert.equal(singleFactor({ a, b })?.name, '变轨技能')
    assert(sameSea(a.voyage, b.voyage))
    assert.equal(voyageStudy(a.voyage).divisions, 3)
    assert.equal(voyageStudy(b.voyage).divisions, 3)
    assert.equal(observeChange(a, b, [], 17), false)
    assert.equal(observeChange(a, b, [J, 0, J, 0], 17), false)
    const possible = chart(a.voyage, 0).solutions.concat(chart(b.voyage, 0).solutions)
    const masks = (path: string) =>
      [...path].flatMap(x => [x === '>' ? RIGHT : x === '<' ? LEFT : x === 'J' ? J : K, 0])
    assert(possible.some(r => r.keys.includes('K') && observeChange(a, b, masks(r.keys), 17)))
    assert(!singleFactor({ a, b: { ...b, hero: a.hero === 'warden' ? 'courier' : 'warden' } }))
    const saved = recordControl(line, { a, b })
    assert.equal(saved.protocols?.length, 1)
    const alt = designControl(saved, a)
    assert(alt && fingerprint(alt) !== fingerprint(b))
    assert(!designControl(saved, a, [fingerprint(alt)]))
  }
})

test('explicit NPC requests take effect on the first build, and exclusions and later removals survive production', async () => {
  const setup = (brief: string) => ({
    ...commissioned({ ...requestFrom(brief), rounds: 2, mode: 'auto' }),
    studio: true as const,
  })
  const first = setup('双船冒险，加入 NPC 支线和重逢')
  assert(first.d.episode?.sequel)
  const p = await produce(first)
  assert(p.versions.at(-1)?.d.episode?.sequel)
  const changed = directPatch(p, '移除剧情支线')
  assert(changed && !changed.d.episode)
  const without = await produce(start(revise(p, changed.d), { limit: 1, pin: 'content' }))
  assert(!without.d.episode)
  assert(without.rounds[0].candidates.every(c => !c.d.episode))
  checkLine(without, true)
  const excluded = setup('双船冒险，不要 NPC 支线，不要多结局')
  const result = await produce(excluded)
  checkLine(result, true)
  assert(!result.d.episode)
  for (const r of result.rounds)
    for (const c of r.candidates) {
      assert(!c.d.episode)
      assert.deepEqual(c.d.lines, excluded.d.lines)
      assert.equal(c.d.story, excluded.d.story)
    }
})

test('more recorded mechanics alone cannot justify repeated losses of variety, pace and safety', async () => {
  // Keep the original counterexample frozen even when stricter policies change the live sample.
  const file = new URL('./fixtures/voyage-friction-72.json', import.meta.url)
  const r = JSON.parse(readFileSync(file, 'utf-8')) as Line['rounds'][number]
  const a = r.candidates[0].sample,
    b = r.candidates[r.best].sample
  const [x, y] = r.check
  assert(y && r.best)
  assert(y.proof.depth.length > x.proof.depth.length)
  assert.equal(y.clears, y.played)
  assert.equal(r.gate, 'blocked')
  assert.equal(r.accepted, r.from)
  assert.equal(r.no, 4)
  assert.equal(await recheck(r), r.tests)
  assert(recurringFriction(a, b, x, y))
  assert(!recurringFriction(a, b, { ...x, clears: x.clears - 1 }, y), 'independent clears improved')
  assert(!recurringFriction(a, a, x, y), 'one test group alone is inconclusive')
  assert(!recurringFriction(a, b, x, { ...y, damage: x.damage }))
  assert(!recurringFriction(a, b, x, { ...y, median: x.median + 120 }))
  assert(!recurringFriction(a, b, x, { ...y, distinct: x.distinct }))
})

test('an autonomous round can test another helm without replacing a named motion or manually chosen branch', async () => {
  const named = { ...requestFrom('双城接力的双船冒险，轮流操舵，K 交换航道'), rounds: 1 }
  for (const [brief, index] of [
    [named, 0],
    [{ ...named, brief: '做个双船冒险' }, 1],
  ] as const) {
    const p = {
      ...commissioned(brief, undefined, undefined, undefined, Date.now(), index),
      studio: true as const,
    }
    const x = await produce({ ...p, job: { ...p.job!, pin: 'depth' } })
    const study = x.rounds[0]
    const alternatives = study.candidates.filter(c => c.d.voyage?.motion !== p.d.voyage!.motion)
    assert(alternatives.length === 2)
    assert(alternatives.every(c => c.blocked.includes('保留指定的双船操舵方式')))
    assert.deepEqual(x.d.voyage, p.d.voyage)
  }
})
