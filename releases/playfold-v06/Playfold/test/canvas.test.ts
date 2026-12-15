import test from 'node:test'
import assert from 'node:assert/strict'
import * as F from '../src/canvas/flow.ts'
import { checkBook, importBook } from '../src/canvas/check.ts'
import { arrange, place, network, encodePosition } from '../src/canvas/geometry.ts'
import {
  cueSet,
  pairFor,
  parseMoment,
  defaultMoment,
  canvasState,
  evidence,
  batchStory,
  gain,
  resultIndex,
  selectionPath,
} from '../src/canvas/lens.ts'
import { projectReel } from '../src/canvas/reel.ts'
import { signature } from '../src/bell/rules.ts'
import { testSeed, controlStart, nominate } from '../src/bell/review.ts'
import sample from '../src/canvas/example.json' with { type: 'json' }
const book = () => structuredClone(sample) as unknown as F.Book
const other = (b: F.Book) => b.reviews[0].candidates[2].spec
test('production remains seven steps, the live editor exposes an eighth node and a focused experiment', () => {
  for (const w of [320, 375, 390, 681, 699, 700, 836, 1060, 1119, 1120, 1280, 1440, 1920]) {
    for (const f of ['make', 'all', 'focus'] as const) {
      const layout = arrange(w, f)
      const { rects, keys } = layout
      const { paths, back } = network(layout, rects)
      assert.equal(keys.length, f === 'make' ? 7 : f === 'all' ? 8 : 3)
      for (let i = 0; i < keys.length; i++) {
        const left = rects[keys[i]]
        assert(left.w > 0 && left.h > 0)
        for (const k of keys.slice(i + 1)) {
          const right = rects[k]
          assert(
            left.x + left.w <= right.x ||
              right.x + right.w <= left.x ||
              left.y + left.h <= right.y ||
              right.y + right.h <= left.y,
            [w, f, keys[i], k].join(' '),
          )
        }
        assert(
          keys[i] === 'idea' || (f === 'focus' && keys[i] === 'loop') || paths.some(p => p.n === keys[i]),
        )
      }
      assert(paths.every(p => !p.d.includes('NaN') && keys.includes(p.from) && keys.includes(p.n)))
      assert(!back.d.includes('NaN'))
      if (f !== 'make') assert(paths.some(p => p.from === 'test' && p.n === 'evolve'))
    }
  }
})
test('moving the current canvas preserves 4.0 offsets and isolates the phone layout', () => {
  const b = book()
  for (const w of [890, 1440]) {
    const p = arrange(w, 'all')
    for (const key of p.keys) {
      const pos = { x: p.rects[key].x + 17, y: p.rects[key].y - 15 }
      const stored = encodePosition(p, key, pos)
      const saved = { [key]: stored }
      const actual = place(p, saved, {})[key]
      assert.equal(actual.x, pos.x)
      assert.equal(actual.y, pos.y)
      if (key !== 'evolve') {
        const old = arrange(w, 'make').rects[key]
        assert.deepEqual(stored, { x: old.x + 17, y: old.y - 15 })
      }
      const phone = arrange(390, 'all')
      assert.deepEqual(place(phone, saved, {}), phone.rects)
      checkBook({ ...b, layout: saved })
    }
  }
})
test('pin by location, never by proposal index, on changing the rule', () => {
  const list = book().reviews[0].candidates.map(c => pairFor(cueSet(c.spec, 'garden'), defaultMoment)!)
  assert(list.every(p => p.exact && p.fork.chosen.stage === 5 && p.fork.chosen.line === 1))
  assert.equal(new Set(list.map(p => p.pos)).size, 2)
  assert.equal(list[0].finding, '拨弦快 1.32 秒，回身多 300 分')
  assert.equal(list[2].finding, '拨弦快 0.82 秒，回身多 500 分')
  const next = pairFor(cueSet(book().draft, 'garden'), parseMoment('encore'))!
  assert.match(next.finding, /回身快 1.40 秒，拨弦多 320 分/)
  assert.deepEqual(parseMoment('broken'), defaultMoment)
  assert.equal(pairFor(cueSet(book().draft, 'garden'), parseMoment('1-1'))?.exact, false)
})
test('whitebox actions are immutable frames of the actual branch, not timings copied from another replay', () => {
  const b = book()
  for (const s of [b.draft, other(b)])
    for (const route of ['garden', 'canal'] as const) {
      const p = pairFor(cueSet(s, route), defaultMoment)!
      const frames = p.steps.map(a => a.frame)
      assert.deepEqual(
        [...frames].sort((a, b) => a - b),
        frames,
      )
      assert.equal(frames[2], p.fork.chosen.at)
      assert.equal(frames[3], frames[2] + 1)
      const expected = structuredClone(p.steps)
      const tape = p.later.lanes[0].reel
      assert(p.steps[0].take.echo && p.steps[2].take.echo)
      for (const shot of p.steps) assert.deepEqual(shot.take, structuredClone(tape.read(shot.frame)))
      for (let n = frames[0]; n <= p.later.end; n++) tape.read(n)
      assert.deepEqual(p.steps, expected)
    }
})
test('the single-move finding opens its exact holdout seed with one shared input', () => {
  const r = book().reviews[0]
  const clue = evidence(r)
  assert.deepEqual(clue, { label: '复现单招', key: 'backless-2' })
  const reel = projectReel(r, true, clue.key)
  assert.equal(reel.source, 2)
  assert(reel.list.every(c => c.inputs === reel.list[0].inputs && c.seed === reel.list[0].seed))
  assert([0, 1, 2].map(i => testSeed(r.seed, controlStart + i, true)).includes(reel.list[0].seed))
  assert.deepEqual(
    reel.list.map(c => c.save.completed),
    [3, 3, 21],
  )
  assert.deepEqual(
    reel.list.map(c => c.save.phase),
    ['fallen', 'fallen', 'won'],
  )
  assert(reel.first && reel.first.at < reel.total)
})
test('previews do not mutate versions; director, auto, draft and locks restrict writes', () => {
  const b = book(),
    saved = structuredClone(b)
  const s = other(b)
  const state = canvasState(b, s, b.reviews[0])
  assert.equal(state.available, true)
  assert.equal(state.canTest, true)
  assert.equal(state.name, '预览 C 案')
  assert.deepEqual(b, saved)
  assert.throws(() => F.trialRun(b, b.draft))
  assert.throws(() => F.trialRun(b, { ...b.draft, dash: 212 }))
  const pro = F.setMode(b, 'pro')
  assert.throws(() => F.trialRun(pro, { ...b.draft, landscape: 'dusk' }))
  const locked = F.toggleLock(pro, 'voice')
  const auto = F.setMode(b, 'auto')
  for (const p of [locked, auto, F.editBook(b, { draft: { ...b.draft, health: 4 } }, 'loop')]) {
    const l = canvasState(p, s, b.reviews[0])
    assert(!l.canTest && !l.available)
    assert.throws(() => F.trialRun(p, s))
  }
})
test('a custom trial is a serializable two-arm review; pause or completion leaves the main build intact', async () => {
  const b = book(),
    s = other(b)
  const j = F.trialRun(b, s)
  checkBook(j)
  const paused = F.halt(j)
  checkBook(paused)
  const resumed = F.resume(paused)
  checkBook(resumed)
  assert.notEqual(resumed.job?.token, j.job?.token)
  assert.deepEqual(resumed.job?.trial, s)
  const events: F.Live[] = []
  const complete = await F.execute(resumed, async x => {
    events.push(x)
  })
  checkBook(complete)
  const r = complete.reviews[0]
  assert.equal(r.tests, 180)
  assert.equal(r.applied, false)
  assert.equal(r.candidates.length, 2)
  assert.deepEqual(
    r.candidates.map(c => c.spec),
    [b.draft, s],
  )
  assert.deepEqual(complete.draft, b.draft)
  assert.equal(complete.head, b.head)
  assert.deepEqual(
    events.map(e => e.tests),
    [0, 90, 180],
  )
  assert.equal(events.at(-1)?.batch?.target, 180)
  assert.deepEqual(
    events.at(-1)?.batch?.rows.map(row => row.score),
    r.candidates.map(c => c.hold.score),
  )
  const adopted = F.adoptReading(complete, r.candidates[1], '导演', r.cycle)
  assert.equal(adopted.head, b.head + 1)
  assert.equal(signature(adopted.draft), signature(s))
  assert.equal(resultIndex(adopted.reviews[0]), 1)
  checkBook(adopted)
  checkBook(importBook(F.portableBook(adopted)))
})
test('a professional trial cannot survive a conflicting lock or a forged multi-round ticket', () => {
  const pro = F.setMode(book(), 'pro'),
    s = { ...pro.draft, dash: 212 }
  const trial = F.trialRun(pro, s)
  assert.equal(trial.job?.lever, 'feel')
  assert.throws(() => checkBook({ ...trial, job: { ...trial.job!, rounds: 3 } }))
  assert.throws(() => checkBook({ ...trial, locks: ['dash'] }))
  const locked = F.toggleLock(F.halt(trial), 'dash')
  assert.equal(locked.paused, undefined)
  checkBook(locked)
})
test('batch history groups by run and computes improvements only from paired candidates', async () => {
  const j = F.begin(F.newBook('回看验证', '自由收弦的云海平台冒险', 'auto', 'depth'))
  const b = await F.execute(j)
  checkBook(b)
  const story = batchStory(b.reviews, b.reviews[0])
  assert.equal(story.batch.length, 3)
  assert.equal(story.tests, 810)
  const first = story.batch[0]
  assert.equal(first.applied, true)
  assert.equal(first.selectedBy, '自动优化')
  assert.equal(gain(first), 9.3)
  assert.equal(story.wins.length, 1)
  assert.equal(story.stable, true)
  const state = canvasState(b, first.candidates[0].spec, first)
  assert(state.archived && state.editing && state.playable && !state.available && !state.canTest)
  const imported = importBook(F.portableBook(b))
  assert.equal(batchStory(imported.reviews, imported.reviews[0]).tests, 810)
})

import history from '../src/canvas/evolution.json' with { type: 'json' }
import { rejectedShortcut } from '../src/canvas/lens.ts'
import { active, type Project } from '../src/core/project.ts'
import starters from '../src/starters.json' with { type: 'json' }
import {
  choiceReels,
  choicesBySeed,
  maps,
  startMap,
  scenarios,
  editionReels,
  quickReport,
} from '../src/canvas/projectLens.ts'
import { probe } from '../src/core/choice.ts'
import { stateHash } from '../src/core/play.ts'
import { featuredVersions } from '../src/core/production.ts'

test('the included automation history uses one paired score gain and can replay a winning baseline trace', () => {
  const demo = structuredClone(history) as unknown as F.Book
  checkBook(demo)
  const r = demo.reviews[2]
  assert.deepEqual(rejectedShortcut(r), { label: '只拨弦通关 3/3 → 0/3', key: 'backless-0' })
  const tape = projectReel(r, true, evidence(r).key)
  assert.equal(tape.list[0].save.phase, 'won')
  assert.notEqual(tape.list[1].save.phase, 'won')
  assert.equal(demo.versions.length, 2)
  assert.equal(r.candidates[0].hold.completed, r.candidates[1].hold.completed)
  assert.equal(demo.reviews[1].pick, 0)
  assert(demo.reviews[1].candidates[1].hold.score > demo.reviews[1].candidates[0].hold.score)
  assert.equal(demo.reviews[0].pick, 0)
})
test('provisional rule changes feed the next round but cancellation keeps the original design', async () => {
  const p = F.newBook('批内验证', '自由收弦', 'auto', 'depth')
  const live: F.Live[] = []
  const queued = F.begin(p)
  const complete = await F.execute(queued, async x => {
    live.push(x)
  })
  assert.equal(live.find(x => x.batch?.stage === 'accepted')?.batch?.base.voice, 'duet')
  assert.equal(live.find(x => x.round === 2)?.batch?.base.voice, 'duet')
  assert.equal(complete.draft.voice, 'duet')
  assert.equal(queued.draft.voice, 'free')
  assert.equal(F.halt(queued).draft.voice, 'free')
})
test('legacy strategy filters lead to the exact tested input on all four engines', () => {
  for (const p of starters as unknown as Project[]) {
    const v = active(p)
    const groups = choicesBySeed(v.spec)
    assert.equal(
      groups.reduce((sum, r) => sum + r.number, 0),
      scenarios,
    )
    const all = probe(v.spec, scenarios, startMap)
    for (const g of groups) {
      for (const n of g.indexes) {
        const pair = choiceReels(v.spec, startMap + n - 1)
        const row = all.rows[n - 1]
        assert.deepEqual(
          pair.lanes.map(l => l.result),
          [row.a, row.b],
        )
        assert(pair.first <= pair.next && pair.next <= pair.highlight && pair.highlight <= pair.last)
        for (const lane of pair.lanes) {
          assert.equal(stateHash(lane.film.at(pair.last).state), lane.film.hash)
        }
      }
    }
    const score = quickReport(v.spec)
    assert.equal(score.n, maps * 3)
    assert.equal(score.offset, startMap)
    const other = featuredVersions(p).find(x => x !== v)!
    const comparison = editionReels(v, other)
    for (const l of comparison.lanes) {
      assert.equal(stateHash(l.film.at(comparison.last).state), l.film.hash)
    }
  }
})

test('a higher holdout never changes the nominated arm in the canvas explanation', () => {
  const r = (structuredClone(history) as unknown as F.Book).reviews[1]
  assert.equal(nominate(r.candidates), r.candidates[2])
  const trace = selectionPath(r)
  assert.equal(trace.leader, 2)
  assert.match(trace.summary, /B 案复验分更高/)
  assert.equal(r.pick, 0)
  r.candidates[1].hold.score = 100
  assert.equal(selectionPath(r).leader, 2)
  r.selected = 1
  r.applied = true
  r.selectedBy = '导演'
  assert.match(selectionPath(r).summary, /创作者最终选版/)
  assert.equal(selectionPath(r).leader, 2)
})
test('nomination is stable on a tie and never reorders the baseline or candidates', () => {
  const r = book().reviews[0]
  const original = r.candidates.slice()
  r.candidates[1].train.score = r.candidates[2].train.score = 60
  r.candidates[1].hold.score = 55
  r.candidates[2].hold.score = 88
  assert.equal(nominate(r.candidates), original[1])
  assert.match(selectionPath(r).summary, /同分/)
  assert.deepEqual(r.candidates, original)
})
test('a locked control-only round and a two-arm custom trial have accurate nomination labels', () => {
  const r = book().reviews[0]
  r.candidates = r.candidates.slice(0, 2)
  assert.match(selectionPath(r).summary, /比较 A 和 B/)
  assert.equal(selectionPath(r).leader, 1)
  r.candidates.pop()
  assert.equal(nominate(r.candidates), undefined)
  assert.equal(selectionPath(r).leader, 0)
  assert.match(selectionPath(r).summary, /只有对照/)
})
