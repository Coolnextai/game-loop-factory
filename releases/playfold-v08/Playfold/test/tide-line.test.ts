import test from 'node:test'
import assert from 'node:assert/strict'
import { verbs, variant, fingerprint, type Verb, type Design } from '../src/tide/design.ts'
import {
  defaultRequest,
  briefIntent,
  checkOrder,
  localOrder,
  checkRequest,
  graph,
  starts,
  type Request,
} from '../src/pipeline/plan.ts'
import {
  createLine,
  produce,
  start,
  approve,
  ready,
  pending,
  decide,
  setMode,
  gate,
  revise,
  restore,
  addBranch,
  resume,
  block,
  pause,
  num,
  complete,
  waiting,
  type Line,
  type Pulse,
} from '../src/pipeline/line.ts'
import { atEvent } from '../src/pipeline/history.ts'
import { importLine, portable, checkLine, checkPipeline } from '../src/pipeline/check.ts'
import { requestOrder, validateOrder } from '../server/tideModel.ts'
import sample from '../src/pipeline/example.json' with { type: 'json' }
const p = sample as unknown as Line
const q = defaultRequest
const quick = (patch: Partial<Request> = {}) => createLine({ ...q, ...patch, rounds: 1, mode: 'pro' })
const finished = async (patch: Partial<Request> = {}) => {
  let x = quick(patch)
  while (!complete(x)) {
    x = await produce(start(x))
    checkLine(x)
  }
  return x
}
test('one to four explicit prototypes, priorities and composition constraints survive planning', () => {
  for (const first of verbs)
    for (let count = 1; count <= 4; count++)
      for (const mix of ['all', 'producer', 'main'] as const) {
        const branches = [first, ...verbs.filter(v => v !== first)].slice(0, count)
        const request = { ...q, count, first, branches, mix, focus: 'level' as const }
        const o = localOrder(request)
        assert.equal(o.design.main, first)
        assert.equal(o.focus, 'level')
        assert.deepEqual(o.rank, branches)
        assert.equal(
          o.design.side.length,
          mix === 'all' ? count - 1 : mix === 'main' ? 0 : Math.min(2, count - 1),
        )
        if (count > 1)
          assert.throws(() =>
            checkOrder({ ...o, design: { ...o.design, main: o.rank[1], side: [] } }, request),
          )
        assert.throws(() => checkOrder({ ...o, focus: 'art' }, request))
        const order = new Set<string>()
        for (const n of graph(o)) {
          assert(n.needs.every(x => order.has(x)))
          assert(!order.has(n.id))
          order.add(n.id)
        }
        assert.equal(order.size, 14 + count)
      }
})
test('different briefs affect the lead mechanic, combat, setting, NPC writing and the explicit backlog', () => {
  const orders = starts.map(([, brief]) => localOrder({ ...q, brief }))
  assert.equal(new Set(orders.map(o => o.design.main)).size, 4)
  assert.equal(new Set(orders.map(o => o.design.lines.ask)).size, 4)
  assert.equal(orders[1].design.sky, 'lunar')
  assert.equal(orders[2].design.difficulty, 'gentle')
  const unmatched = localOrder({
    ...q,
    count: 1,
    brief: '我要联机 3D 开放世界，有配音、太空、塔防，先反击再留影。',
  })
  assert.equal(unmatched.design.main, 'counter')
  assert.equal(unmatched.unmet.length, 7)
  assert(unmatched.unmet.at(-1)?.includes('留影'))
  for (const x of [
    { count: 5 },
    { count: 0 },
    { branches: ['echo', 'echo'], count: 2 },
    { mix: 'alloy' },
    { title: ' ' },
    { brief: '' },
    { rounds: NaN },
    { rounds: 7 },
    { first: 'echo', count: 1, branches: ['guide'] },
  ]) {
    assert.throws(() => checkRequest({ ...q, ...x } as Request))
  }
})
test('director mode signs the main loop and the actual whitebox before synthesis, manual choice can be declined', async () => {
  let x = await produce(start(createLine({ ...q, mode: 'director' })))
  assert.equal(gate(x), 'mix')
  assert.equal(x.deliveries.map, undefined)
  assert.deepEqual(ready(x), [])
  assert.throws(() => start(x))
  x = await produce(approve(x))
  assert.equal(gate(x), 'box')
  assert.equal(x.deliveries.build, undefined)
  assert.equal(x.deliveries.box?.proof?.trivial, 0)
  assert.throws(() =>
    approve({ ...x, deliveries: { ...x.deliveries, box: { ...x.deliveries.box!, proof: undefined } } }),
  )
  x = await produce(approve(x))
  const r = pending(x)!
  assert(r && r.best)
  assert.equal(num(x), 1)
  assert.throws(() => start(x))
  const reject = decide(x, false)
  checkLine(reject)
  assert.equal(reject.rounds[0].accepted, 1)
  assert(reject.avoid.includes(fingerprint(r.candidates[r.best].d)))
  assert.throws(() => decide(reject, true))
  const accepted = decide(x, true)
  assert.equal(accepted.versions[0].source, '导演选择')
  assert.equal(num(accepted), 2)
  checkLine(accepted)
  const draft = revise(x, { ...x.d, sky: 'lunar' })
  assert(!pending(draft))
  assert.equal(draft.rounds[0].accepted, draft.rounds[0].from)
  checkLine(draft)
})
test('pro mode runs exactly one permitted delivery and a late prototype invalidates only its dependents', async () => {
  let x = quick({ count: 1, first: 'echo', branches: ['echo'] })
  assert.throws(() => start(x, { node: 'map' }))
  x = await produce(start(x))
  assert.deepEqual(Object.keys(x.deliveries), ['producer'])
  x = await produce(start(x, { node: 'echo' }))
  assert(x.deliveries.echo?.proof?.ok)
  assert(!x.deliveries.visual)
  while (!complete(x)) x = await produce(start(x))
  assert.equal(num(x), 1)
  assert.equal(x.rounds.length, 0)
  const y = addBranch(x, 'counter')
  assert.deepEqual(y.order.rank, ['echo', 'counter'])
  assert.equal(y.deliveries.echo, x.deliveries.echo)
  assert.equal(y.deliveries.visual, x.deliveries.visual)
  assert(!y.deliveries.mix && !y.deliveries.trial)
  assert.equal(ready(y)[0].id, 'counter')
  assert.throws(() => revise(y, { ...y.d, main: 'salvage' }))
  checkLine(y)
  const z = await produce(start(setMode(y, 'auto')))
  assert(z.deliveries.counter?.proof?.ok)
  assert.equal(z.versions.at(-1)?.no, 1)
  checkLine(z)
})
test('topology, pace and encounters re-check even unused prototypes, music and a single mechanic are surgical', async () => {
  const p = await produce(start(createLine({ ...defaultRequest, rounds: 3 })))
  assert(!p.d.side.includes('salvage'))
  for (const patch of [
    { terrain: 'isles' },
    { foe: 'moth' },
    { difficulty: 'gentle' },
  ] as Partial<Design>[]) {
    const n = revise(p, { ...p.d, ...patch })
    assert(verbs.every(v => !n.deliveries[v]))
    assert(!n.deliveries.trial && !n.deliveries.box)
    assert.equal(n.deliveries.visual, p.deliveries.visual)
    checkLine(n)
  }
  const tune = revise(p, { ...p.d, music: p.d.music === 'bells' ? 'strings' : 'bells' })
  assert.equal(tune.deliveries.box, p.deliveries.box)
  assert(!tune.deliveries.sound && !tune.deliveries.build && !tune.deliveries.rsi)
  const n = revise(p, { ...p.d, load: variant.load })
  assert(!n.deliveries.salvage && !n.deliveries.mix)
  assert.deepEqual(n.deliveries.echo, p.deliveries.echo)
  checkLine(n)
})
test('a paused checkpoint resumes outstanding rounds using new tokens and preserves committed work', async () => {
  const started = start(createLine(q))
  const log: Pulse[] = []
  const final = await produce(started, async u => {
    log.push(u)
  })
  const at = log.find(v => v.committed?.rounds.length === 1 && v.committed.versions.length === 2)!
  assert(at)
  const partial = pause(started, at)
  checkLine(partial)
  assert.equal(num(partial), 2)
  assert.equal(partial.paused?.limit, q.rounds - 1)
  assert(!partial.job)
  const running = resume(partial)
  assert.notEqual(running.job?.token, started.job?.token)
  const again = await produce(running)
  assert.equal(again.versions.at(-1)?.at, partial.versions.at(-1)?.at)
  assert.deepEqual(again.rounds, final.rounds)
  assert.deepEqual(again.d, final.d)
  assert.deepEqual(pause(started, { ...at, token: 'wrong' }).versions, [])
  assert.equal(waiting(started).token, started.job!.token)
  assert.throws(() => setMode(started, 'pro'))
  assert.throws(() => revise(started, started.d))
  checkLine(again)
})
test('process history reconstructs prior frames, order and version numbers without copying future work', () => {
  const copy = JSON.stringify(p)
  const stages = p.events
    .slice()
    .reverse()
    .map(e => atEvent(p, e))
  assert.equal(stages[0].p.versions.length, 0)
  assert.deepEqual(Object.keys(stages[0].p.deliveries), ['producer'])
  const z = stages.find(v => v.live.nodes.includes('box') && !v.p.versions.length)
  assert(z)
  assert(!z.p.deliveries.build && !z.p.rounds.length)
  assert.equal(stages.at(-1)?.p.versions.length, 6)
  assert(stages.some(t => t.p.rounds[0]?.no === 1 && !t.p.rounds[0].accepted))
  assert.equal(JSON.stringify(p), copy)
})
test('locking controls changes, experiments and rollback, history remains append-only', () => {
  const locked = block(p, 'form')
  const old = p.versions.at(-1)!.d
  assert.throws(() => restore(locked, 1))
  assert.throws(() => revise(locked, old))
  assert.throws(() => start(locked, { trial: old }))
  const undone = restore(block(locked, 'form'), 1)
  checkLine(undone)
  assert.equal(num(undone), num(p) + 1)
  assert.equal(undone.versions[0].from, 1)
  assert.deepEqual(undone.versions.slice(1), p.versions)
  assert.equal(undone.deliveries.build?.stamp, fingerprint(old))
  assert.throws(() => restore(undone, 100))
  assert.throws(() => start(undone, { limit: NaN }))
})
test('saved projects roundtrip to new ids, validate evidence links and drop queued work on import', async () => {
  const snapshot = portable(p)
  const dup = importLine(structuredClone(snapshot))
  assert.notEqual(dup.id, p.id)
  assert.deepEqual(dup.versions, p.versions)
  checkPipeline({ projects: [dup, p], selected: dup.id })
  assert.throws(() => checkPipeline({ projects: [dup, dup], selected: dup.id }))
  assert.throws(() => checkPipeline({ projects: [dup], selected: 'lost' }))
  const x = await finished({ count: 1, first: 'guide' })
  const run = start(x)
  assert(!importLine(portable(run)).job)
  for (const bad of [
    (n: Line) => (n.d.main = 'unknown' as Verb),
    (n: Line) => (n.versions[0].no = 20),
    (n: Line) => (n.rounds[0].gate = 'blocked'),
    (n: Line) => (n.rounds[0].accepted = 2),
    (n: Line) => (n.rounds[0].proof!.ok = false),
    (n: Line) => (n.deliveries.box!.proof = undefined),
    (n: Line) => (n.events[0].stage!.rank = []),
    (n: Line) => delete n.deliveries.visual,
    (n: Line) => (n.order.rank = []),
    (n: Line) => (n.versions[0].results.passes = -1),
    (n: Line) => (n.rounds[0].check[1]!.distinct = 1000),
  ]) {
    const n = structuredClone(snapshot)
    bad(n.project)
    assert.throws(() => importLine(n))
  }
})
test('Astra producer uses a bounded single structured call and rejects fields or substitutions outside the request', async () => {
  const request = {
    ...q,
    first: 'counter' as const,
    count: 2,
    branches: ['counter', 'guide'] as Verb[],
    secrets: 'DROP_TEST_FIELD',
  }
  const order = localOrder(request)
  const { source, ...result } = order
  assert.equal(source, 'local')
  let calls = 0
  const fn: typeof fetch = async (_u, opts) => {
    calls++
    const b = JSON.parse(String(opts?.body))
    assert.equal(b.store, false)
    assert.equal(b.text.format.strict, true)
    assert.equal(b.max_output_tokens, 1850)
    assert.equal(b.input.includes('DROP_TEST_FIELD'), false)
    assert.equal(b.input.includes('KEY_TEST'), false)
    return new Response(
      JSON.stringify({
        status: 'completed',
        output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(result) }] }],
        usage: { total_tokens: 212 },
      }),
    )
  }
  const ctrl = new AbortController()
  const x = await requestOrder({ kind: 'tide', q: request }, 'KEY_TEST', 1850, ctrl.signal, fn)
  assert.equal(calls, 1)
  assert.equal(x.tokens, 212)
  assert.equal(x.order.source, 'astra')
  assert.throws(() => validateOrder(request, { ...result, unknown: 'no' }))
  assert.throws(() => validateOrder(request, { ...result, rank: ['salvage', 'counter'] }))
  assert.throws(() => validateOrder(request, { ...result, design: { ...order.design, main: 'guide' } }))
  await assert.rejects(() => requestOrder({ kind: 'tide', q: request }, 'KEY_TEST', 799, ctrl.signal, fn))
  await assert.rejects(() =>
    requestOrder(
      { kind: 'tide', q: request },
      'KEY_TEST',
      1850,
      ctrl.signal,
      async () => new Response('{}', { status: 500 }),
    ),
  )
  assert.equal(calls, 1)
})

test('count, exclusions and prior-run choices resolve into a feasible branch plan', () => {
  const brief = '不要联机和配音，不想要护送和拾星，只做留影和反击。'
  const spec = briefIntent(brief)
  assert.equal(spec.requested, 2)
  assert.deepEqual(new Set(spec.negative), new Set(['guide', 'salvage']))
  const o = localOrder({ ...defaultRequest, brief, count: spec.requested })
  assert.deepEqual(o.rank, ['echo', 'counter'])
  assert(!o.unmet.length)
  assert.equal(briefIntent('我希望试三个平行玩法').requested, 3)
  const mail = localOrder({ ...defaultRequest, brief: '云海的双岸来信，换岸送信。' })
  assert.equal(mail.design.crossing, 'letters')
  assert.equal(mail.design.cycle, 'return')
  assert.notEqual(mail.design.story, 'letter')
  const no = localOrder({ ...defaultRequest, count: 1, brief: '跨局选路，换岸送信' })
  assert.equal(no.design.crossing, 'relay')
  assert(no.unmet.some(x => x.includes('渡口选路')))
})
