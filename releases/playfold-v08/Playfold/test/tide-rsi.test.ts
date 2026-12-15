import test from 'node:test'
import assert from 'node:assert/strict'
import { axisList, labels, type ChangeKey, fingerprint, type Design } from '../src/tide/design.ts'
import { take, hash } from '../src/tide/pilot.ts'
import { seedsFor, recording, evaluate, scripts, firstRun } from '../src/pipeline/evidence.ts'
import { proposals, study, recheck, tradeoffs, compareInputs, type Study } from '../src/pipeline/evolve.ts'
import { defaultRequest, starts } from '../src/pipeline/plan.ts'
import { checkLine, portable, importLine } from '../src/pipeline/check.ts'
import {
  createLine,
  produce,
  start,
  num,
  pending,
  observe,
  decide,
  vote,
  block,
  current,
  type Line,
} from '../src/pipeline/line.ts'
import preset from '../src/pipeline/example.json' with { type: 'json' }
const p = preset as unknown as Line
const d = p.versions.at(-1)!.d
const task: Study = { d, no: 1, focus: 'content', locks: [], feedback: [], from: 1 }
function record(a: Design, seed = 17) {
  const x = take(a, 'keeper', seed)
  const obs = recording(x.game, x.trace, {}, 'like', '回归用例')
  assert(obs.won)
  return obs
}
async function v1() {
  const line = createLine({ ...defaultRequest, mode: 'director' })
  const { approve } = await import('../src/pipeline/line.ts')
  const a = await produce(start(line))
  const b = await produce(approve(a))
  const c = await produce(approve(b))
  return decide(c, false)
}
test('five round study reproduces every candidate, holdout, whitebox and inheritance replay from source', async () => {
  let calls = 0,
    checked = 0
  for (const r of p.rounds) {
    checked += await recheck(r, async () => {
      calls++
    })
    const train = r.candidates[0].sample.seeds
    assert(r.candidates.every(c => c.sample.seeds.join() === train.join()))
    assert(r.check[0].seeds.every(x => !train.includes(x)))
    assert.deepEqual(r.check[1]!.seeds, r.check[0].seeds)
    assert.equal(
      r.tests,
      r.candidates.reduce((s, c) => s + scripts(c.sample), 0) +
        r.check.reduce((s, m) => s + scripts(m!), 0) +
        r.proof!.runs,
    )
    assert.equal(r.accepted, r.from + 1)
  }
  assert.equal(checked, 1584)
  assert(calls > 15)
  const refs = new Set<number>()
  for (let r = 0; r <= 150; r++)
    for (const x of [...seedsFor(r, false), ...seedsFor(r, true)]) {
      assert(!refs.has(x))
      refs.add(x)
    }
  const old = structuredClone(p.rounds[1])
  old.candidates[1].sample.damage++
  await assert.rejects(() => recheck(old), /不一致/)
})
test('headlines refer to verifiable play and patch outcomes and omit hype scores', () => {
  const src = p.versions[0],
    begin = p.versions.at(-1)!
  const a = begin.results,
    b = src.results
  assert.equal(a.proof.depth.length, 0)
  assert(b.proof.depth.includes('中途点灯'))
  assert(b.proof.loop.includes('工坊回礼生效并通关'))
  assert(b.proof.content.includes('完成朱弦的委托'))
  assert(b.proof.level.includes('上下两路均可通关'))
  assert(b.eye.percent > a.eye.percent && b.eye.lead > a.eye.lead)
  const m = evaluate(src.d, src.round!, true, true)
  const replayed = m.sample!.filter(x => x.next)
  assert.equal(replayed.length, b.starts)
  assert.equal(replayed.filter(x => x.returned).length, b.returned)
  assert.equal(replayed.filter(x => x.returned && x.next?.gift === 'double').length, b.joint)
  assert.equal(b.spam, 0)
  assert.equal(b.novice, 6)
})
test('explicit axes only pass if the focused change improves and reproduces', async () => {
  for (const pin of axisList) {
    const r = await study({ ...task, pin })
    assert.equal(r.focus, pin)
    assert.equal(r.gate, 'ready')
    assert(r.candidates[r.best].benefit.includes(pin))
    assert(r.targets.length > 0)
    assert.equal(r.broken, 0)
  }
  const full = await study({ ...task, d: p.d, pin: 'art' })
  assert.equal(full.gate, 'keep')
  assert.equal(full.best, 0)
  assert(full.candidates.slice(1).every(x => x.blocked.length))
})
test('locking and rejection are obeyed by combinations, manual experiments and follow-up proposals', async () => {
  const locks = Object.keys(labels) as ChangeKey[]
  const r = await study({ ...task, locks })
  assert.equal(r.gate, 'keep')
  assert.equal(r.candidates.length, 1)
  const fixed = proposals({ ...task, locks: ['story', 'signal'] })
  assert(fixed.choices.every(c => c.d.story === d.story && c.d.signal === d.signal))
  const rejected = proposals(task).choices[1].d
  assert(
    !proposals({ ...task, exclude: [fingerprint(rejected)] }).choices.some(
      x => fingerprint(x.d) === fingerprint(rejected),
    ),
  )
  assert.throws(() => proposals({ ...task, locks, trial: rejected }))
  const user = await study({ ...task, trial: { ...d, music: 'strings' } })
  assert.equal(user.origin, '手动实验')
  assert.equal(user.gate, 'keep')
})
test('a recommendation can introduce a reserve prototype and must show the measured downside', async () => {
  const p = await produce(start(createLine({ ...defaultRequest, rounds: 3 })))
  const n = await produce(start(p, { kind: 'study', limit: 1 }))
  assert.equal(n.versions.length, 5)
  assert.equal(n.d.main, p.d.main)
  assert.deepEqual(n.d.side, [...p.d.side, 'salvage'])
  const r = current(n)
  assert.equal(r.gate, 'ready')
  assert(r.targets.includes('salvage') && r.targets.includes('mix'))
  const costs = tradeoffs(r.check[0], r.check[1]!)
  assert(costs.some(x => x.includes('受击')))
  assert(costs.some(x => x.includes('成功打法组合少')))
  checkLine(n)
  const locked = proposals({ ...task, d: p.d, reserve: p.order.rank, stalled: true, locks: ['side'] })
  assert(!locked.choices.some(x => x.d.side.includes('salvage')))
  const capped = await produce(start(n, { limit: 6 }))
  assert.equal(current(capped).gate, 'keep')
  assert.equal(num(capped), num(n) + 1)
  assert.equal(capped.d.crossing, 'letters')
})
test('an early quest regression stops a multi-step job without applying the regressing branch', async () => {
  const x = await produce(start(createLine({ ...defaultRequest, brief: starts[3][1], rounds: 6 })))
  const r = current(x)
  assert.equal(r.gate, 'keep')
  assert(r.reason.includes('委托'))
  assert(r.candidates.some(c => c.blocked.some(x => x.includes('委托完成率'))))
  assert(r.check[0].fulfilled > 0)
  assert.equal(r.check.length, 1)
  assert.equal(num(x), r.from)
  assert.equal(r.accepted, r.from)
  assert(!pending(x))
  assert.throws(() => decide(x, true))
  checkLine(x)
})
test('replayable manual clears block automation and survive unrelated music changes', async () => {
  const base = await v1()
  const feedback = { ...record(base.d), axis: 'depth' as const }
  const flip = { ...base.d, music: 'strings' as const }
  const input = compareInputs(flip, p.d, [feedback])
  assert.equal(input.sessions, 1)
  assert.equal(input.broken, 1)
  assert.equal(compareInputs(flip, base.d, [feedback]).broken, 0)
  const ready = observe({ ...base, q: { ...base.q, mode: 'auto' } }, feedback)
  const decision = await produce(start(ready, { limit: 4 }))
  checkLine(decision)
  const r = pending(decision)!
  assert.equal(r.gate, 'human')
  assert.equal(r.origin, '试玩反馈')
  assert.equal(r.focus, 'depth')
  assert.equal(num(decision), 1)
  assert.equal(r.broken, 1)
  assert.throws(() => decide(decision, true))
  const picked = vote(decision, r.no, 'candidate')
  assert.throws(() => decide(picked, true))
  const c = r.candidates[r.best]
  const valid = observe(picked, record(c.d))
  assert.throws(() => decide(block(valid, 'form'), true))
  const yes = decide(valid, true)
  assert.deepEqual(yes.d, c.d)
  assert.equal(num(yes), 2)
  checkLine(yes)
  assert(!firstRun({ lap: 1, gift: 'feather' }))
  assert(!firstRun({ room: 1 }))
  assert(!firstRun({ solo: true }))
  assert.throws(() => observe(yes, { ...feedback, entry: { solo: true } }))
  const data = portable(yes)
  const tampered = structuredClone(data)
  tampered.project.observed[0].end = hash(take(d, 'trader', 13).game)
  assert.throws(() => importLine(tampered))
})
test('a new clear submitted while reviewing a candidate immediately updates the pending decision', async () => {
  const base = await v1()
  const x = await produce(start(base, { pin: 'depth' }))
  assert.equal(pending(x)?.gate, 'ready')
  const y = observe(x, record(base.d))
  assert.equal(pending(y)?.gate, 'human')
  assert.throws(() => decide(y, true))
  const altered = structuredClone(x)
  current(altered).check[1]!.damage++
  assert.throws(() => decide(altered, true), /复算/)
})
test('the evidence links point to genuine moments within successful runs, including inheritance', async () => {
  const { highlights } = await import('../src/pipeline/witness.ts')
  const m = p.versions[0].results
  for (const k of axisList) {
    const a = highlights(p.d, m.seeds, k)
    assert(a.length >= 2)
    for (const x of a) {
      assert.equal(x.reel.game.screen, 'won')
      assert(x.reel.game.logs.includes(x.event))
      assert(x.frame >= 0 && x.frame <= x.reel.trace.length)
      assert(m.seeds.includes(x.reel.seed - (x.reel.entry.lap ? 97 : 0)))
    }
  }
  const loop = highlights(p.d, m.seeds, 'loop')
  assert(loop.some(x => x.reel.entry.gift === 'double'))
  assert(loop.some(x => x.label === '星港加赠'))
  const level = highlights(p.d, m.seeds, 'level')
  assert(level.some(x => x.where === '星落港') && level.some(x => x.where === '回音栈道'))
})

test('art decisions use calibrated gameplay, separately from the background patch audit', async () => {
  const { optics, measured } = await import('../src/pipeline/evidence.ts')
  const old = evaluate(d, 0, true),
    now = evaluate(p.d, 0, true)
  assert.equal(old.eye.film.percent, 3)
  assert.equal(now.eye.film.percent, 96)
  assert.equal(now.eye.percent, 100)
  assert.equal(measured(now, 'art'), now.eye.film.percent)
  for (const hero of ['courier', 'warden'] as const)
    for (const sky of ['dawn', 'lunar', 'dusk'] as const)
      for (const foe of ['ray', 'moth', 'both'] as const) {
        const card = { ...p.d, hero, sky, foe }
        for (const hold of [false, true]) {
          const a = optics({ ...card, signal: 'plain' }, hold)
          const b = optics(card, hold)
          assert(
            b.film.total === b.film.count * 48 && b.film.total === a.film.total && b.film.hits > a.film.hits,
          )
        }
      }
})
test('the cross-run finale remains an optional verified proposal and respects locks', async () => {
  const draft = p.versions.find(v => v.no === 5)!
  const input: Study = { ...task, d: draft.d, previous: draft.results, no: 5, from: 5, pin: 'loop' }
  const result = await study(input)
  assert.equal(result.gate, 'ready')
  assert.equal(result.candidates[result.best].d.crossing, 'letters')
  const [a, b] = result.check
  assert.equal(a.delivered, 0)
  assert.deepEqual([b!.letters, b!.accepts, b!.delivered], [18, 12, 12])
  assert(
    result.targets.includes('quest') &&
      result.targets.includes('mix') &&
      result.targets.includes('narrative'),
  )
  assert(!proposals({ ...input, locks: ['crossing'] }).choices.some(x => x.d.crossing === 'letters'))
  assert(!proposals({ ...input, exclude: [fingerprint(p.d)] }).choices.some(x => x.d.crossing === 'letters'))
})
