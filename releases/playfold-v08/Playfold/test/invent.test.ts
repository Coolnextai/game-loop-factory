import test from 'node:test'
import assert from 'node:assert/strict'
import {
  type Clause,
  type Logic,
  type Sigil,
  signature,
  findPath,
  shape,
  checkSigil,
  compile,
  transition,
  openState,
  runSequence,
  solves,
  shortcut,
  actions,
  checkLogic,
} from '../src/tide/sigil.ts'
import { startBoard, playStep, orbit, nextStep } from '../src/tide/sigilPlay.ts'
import { type Line, produce, complete, pending, gate, revise, block } from '../src/pipeline/line.ts'
import { checkLine, importLine, portable } from '../src/pipeline/check.ts'
import { type Intent, checkIntent, constraints, fits, signatureFeatures } from '../src/pipeline/intent.ts'
import { synthesize, checkLab, challengers, recertify } from '../src/pipeline/synthesize.ts'
import { coverage, behaviouralID, investigate, distance, stress } from '../src/pipeline/trial.ts'
import {
  requestFrom,
  proposalInput,
  contextOf,
  commissioned,
  generateLab,
  question,
  labPair,
  selection,
  explicitLimits,
} from '../src/pipeline/producer.ts'
import { difference, base, fingerprint, withSigil, withWind, plain, checkDesign } from '../src/tide/design.ts'
import { create, tick, LEFT, RIGHT, J, K, JUMP, L } from '../src/tide/world.ts'
import { actors, drive, hash, replay } from '../src/tide/pilot.ts'
import { routeProof } from '../src/pipeline/evidence.ts'
import { offersOf, labCompare } from '../src/pipeline/concepts.ts'
import { originalLayouts } from '../src/pipeline/experiments.ts'
import { restorePair, writePair } from '../src/pipeline/links.ts'
import { requestOrder, parsePrograms, parseLaws } from '../server/tideModel.ts'
import { localOrder } from '../src/pipeline/plan.ts'
import data from '../src/pipeline/spire.json' with { type: 'json' }
import waves from '../src/pipeline/wind.json' with { type: 'json' }
const p = data as unknown as Line
const chosen = p.lab!.options[0]
const order = p.order
const edit = (s: Sigil, fn: (s: Sigil) => void) => {
  const x = structuredClone(s)
  fn(x)
  return x
}
const build = (brief: string, n = 12) => synthesize(proposalInput(brief, n))
const keys = { '<': LEFT, '>': RIGHT, J, K }
const shapeOK = (s: Sigil) => {
  checkSigil(s)
  assert(coverage(s).every(x => x >= 1))
  assert.equal(s.rooms.length, 3)
  for (const r of s.rooms) {
    const path = findPath(s.logic, r, r.limit)
    assert.equal(path.path, r.witness)
    assert(!path.stopped)
    assert(!shortcut(s.logic, r, r.limit))
    assert(!findPath(s.logic, r, r.witness.length - 1).path)
  }
}
test('free text derives title, audience-facing mode, constraints, negative instructions, and branch count', () => {
  const s = '做一款《风铃溪》。全自动。不要护送，先做反击。只做两套玩法，跑四轮。'
  const q = requestFrom(s)
  assert.equal(q.title, '风铃溪')
  assert.equal(q.mode, 'auto')
  assert.equal(q.count, 2)
  assert.equal(q.rounds, 4)
  assert.equal(q.first, 'counter')
  assert(!q.branches?.includes('guide'))
  assert.equal(requestFrom('我想要导演模式').mode, 'director')
  assert.equal(requestFrom('游戏叫 天马行空，专业模式').mode, 'pro')
  assert.equal(selection('把方案 C 接入主线'), 2)
  assert.equal(selection('先选第二个'), 1)
  assert(explicitLimits('第一人称赛车游戏'))
  assert(!explicitLimits('不要第一人称赛车游戏，换成云海解谜。'))
  assert.throws(() => contextOf('把延迟改成八步'))
  assert.throws(() => contextOf('每 7 步触发'))
  assert.throws(() => checkIntent({ ...constraints(''), delay: 98 }))
})
test('specific key, timing, guard and target instructions remain binding after follow-ups', () => {
  const i = constraints('让影子慢我两步。按 K 和灯灵换位，J 点亮灯灵脚下。要不要救阿璃由我决定。')
  checkIntent(i)
  assert.equal(i.key, 'K')
  assert.equal(i.delay, 2)
  assert(i.bind?.some(t => t.op === 'light' && t.at === 'J' && t.to === 'ally'))
  assert(fits(chosen.logic, i))
  const j = constraints('改成慢三步，不能交换位置，改成每三步翻转相邻灯光', i)
  assert.equal(j.delay, 3)
  assert.equal(j.period, 3)
  assert(j.avoid.includes('exchange') && !j.key)
  assert.equal(j.bind?.find(t => t.at === 'third')?.to, 'wings')
  assert(!fits(chosen.logic, j))
  const urgent = constraints('只有靠近时才能按K换位')
  assert(!fits(chosen.logic, urgent))
  assert(
    fits(
      {
        ...chosen.logic,
        rules: chosen.logic.rules.map(c => (c[0] === 'K' ? ['K', 'close', 'exchange', 'ally'] : c)),
      },
      urgent,
    ),
  )
  assert(!contextOf('自由发挥', i).want.length)
  const off = constraints('不要镜像、禁止换位，收集光能')
  const restore = constraints('保留换位，K 换位', off)
  assert(
    restore.want.includes('exchange') &&
      !restore.avoid.includes('exchange') &&
      restore.avoid.includes('mirror'),
  )
  const malformed = { ...i, bind: [{ at: 'J', op: 'exchange', to: 'pair' }] } as Intent
  assert.throws(() => checkIntent(malformed))
})
test('the interpreter advances time on a valid turn, bounds walking and preserves the lag register', () => {
  const a = { hero: 2, ally: 6, dock: 1, need: 2, lit: 0, marks: 63 }
  const l = chosen.logic,
    m = compile(l),
    start = openState(m, a)
  const x = transition(m, a, start, '>')
  assert.equal(x.y, 6)
  assert.equal(x.x, 3)
  const y = transition(m, a, x, '>')
  assert.equal(y.y, 2)
  assert.equal(y.x, 4)
  assert.deepEqual(start, openState(m, a))
  const lside = { ...x, x: 0 }
  assert.equal(transition(m, a, lside, '<'), lside)
  assert.equal(transition(m, a, y, 'K').x, 2)
  assert.equal(transition(m, a, y, 'J').bits, 4)
  assert.throws(() => runSequence(l, a, '?'))
  for (const k of actions) assert(Number.isInteger(transition(m, a, y, k).bits))
})
test('the studio replay, keyboard game and shortest path solver agree on every example level', () => {
  checkLine(p, true)
  for (const s of p.lab!.options) {
    shapeOK(s)
    const ev = investigate(s)
    assert(ev.replayable && ev.tries === 18)
    assert.equal(ev.forks.length, 6)
    for (const x of ev.forks)
      for (const o of x.options) {
        if (o.route) {
          assert(solves(s.logic, s.rooms[x.room], o.route))
          assert.equal(o.extra, o.route.length - ev.shortest[x.room])
        }
      }
    for (const [i, r] of s.rooms.entries()) {
      let b = startBoard(s, i)
      assert(nextStep(b).includes('步'))
      for (const ch of r.witness) b = playStep(b, ch as (typeof actions)[number], 13 + b.attempts * 17)
      assert(b.won)
      assert.deepEqual(orbit(b), runSequence(s.logic, r, r.witness))
      const back = playStep(b, 'undo', 420)
      assert(!back.won && back.path.length === b.path.length - 1 && back.undo === 1)
      const reset = playStep(back, 'reset', 450)
      assert(!reset.path && reset.resets === 1 && reset.undo === 1)
      assert.deepEqual(orbit(reset), openState(compile(s.logic), r))
    }
    const d = withSigil(p.d, s)
    const g = create(d)
    tick(g, LEFT)
    tick(g, 0)
    tick(g, L)
    tick(g, 0)
    tick(g, JUMP)
    tick(g, 0)
    assert.equal(g.board?.resets, 1)
    for (const ch of s.rooms[0].witness) {
      tick(g, keys[ch as keyof typeof keys])
      tick(g, 0)
    }
    assert(g.board?.won)
    for (let i = 0; i < 42; i++) tick(g, 0)
    assert(!g.board && g.sigils.length === 1 && g.dust === 3)
    for (const style of actors.filter(x => ['trader', 'keeper'].includes(x))) {
      const { game, trace } = drive(d, 17, style, {}, true)
      assert.equal(game.sigils.length, 3)
      assert.equal(game.screen, 'won')
      assert.equal(hash(game), hash(replay(d, 17, trace)))
    }
  }
})
test('renaming, duplicating, padding proofs, invalid layouts and no-op rules never constitute new proposals', () => {
  const a = chosen
  const d = withSigil(base, a)
  const same = edit(a, x => {
    x.name = '不同的名字'
  })
  assert.equal(fingerprint(withSigil(base, same)), fingerprint(d))
  assert.equal(behaviouralID(a.logic), behaviouralID(same.logic))
  assert.equal(signature(a), signature(same))
  assert.equal(difference(base, d)[0].key, 'sigil')
  assert.equal(fingerprint(base), fingerprint(plain(d)))
  assert.equal(distance(a.logic, same.logic), 0)
  assert.equal(routeProof(d).trivial, 0)
  assert.throws(() => checkLab({ ...p.lab!, options: [a, same, a] }))
  for (const bad of [
    edit(a, x => {
      x.rooms[0].witness += 'K'
    }),
    edit(a, x => {
      x.rooms[1] = x.rooms[0]
    }),
    edit(a, x => {
      x.rooms[0].lit = 128
    }),
    edit(a, x => {
      x.rooms[0].limit = 2
    }),
    edit(a, x => {
      x.logic.rules.push(['K', 'any', 'exchange', 'ally'])
    }),
    edit(a, x => {
      x.logic.rules.push(['after', 'any', 'repeat', 'pair'])
    }),
    edit(a, x => {
      x.logic.goals = ['glow', 'exact']
    }),
    { ...a, untrusted: true },
  ])
    assert.throws(() => checkSigil(bad))
  assert.throws(() => checkDesign({ ...d, wind: (waves as unknown as Line).d.wind }))
  const other = withWind(d, (waves as unknown as Line).d.wind!)
  assert(other.wind && !other.sigil)
  assert.throws(() => revise(block(p, 'sigil'), other))
  const capped = findPath(a.logic, a.rooms[0], 12, 2)
  assert(capped.stopped && !capped.path)
})
test('seeded search returns distinct, causal, playable rules and honors hard constraints across different briefs', () => {
  const prompts = [
    '全新规则，自由发挥',
    '灯灵慢两步，按 K 换位，点亮金环',
    '影子慢三步，不要换位',
    '踩过点亮脚下',
    '每隔两步反转相邻灯光，K换位',
    '镜像跳跃，收光',
    '收集能量，牵引灯灵',
    '相遇',
    '精准点亮',
    '不许换位，做连锁反转',
  ]
  const all = new Set<string>()
  for (const [i, q] of prompts.entries()) {
    const lab = build(q, 7781 + 19 * i)
    checkLab(lab)
    assert(lab.options.length >= 1 && lab.options.length <= 3)
    assert.equal(lab.options.length, lab.stats.survived)
    assert(lab.stats.admitted >= lab.stats.survived)
    assert.deepEqual(lab, build(q, 7781 + 19 * i))
    for (const s of lab.options) {
      assert(fits(s.logic, lab.intent))
      shapeOK(s)
      all.add(shape(s.logic))
      for (const k of lab.intent.avoid) assert(!signatureFeatures(s.logic).includes(k))
    }
  }
  assert(all.size > 16)
  const a = build(p.q.brief)
  assert.deepEqual(p.lab, a)
  const more = synthesize(proposalInput('慢三步，去掉换位', 456, p))
  checkLab(more)
  assert.equal(more.generation, 2)
  const tested = stress(chosen.logic, true, 1)
  assert.equal(tested.total, 12)
  assert.deepEqual(tested, stress(chosen.logic, true, 1))
})
test('new programs can enter a real producer job and be retained in reversible saved projects', async () => {
  const q = requestFrom('做一款《时差》。按 K 换位，影子慢两步，点亮灯。导演模式。')
  const lab = await generateLab(proposalInput(q.brief, 771))
  const draft = commissioned(q, lab)
  const out = await produce(draft)
  assert(gate(out) && !pending(out) && !complete(out))
  assert(out.d.sigil && out.dialogue?.length === 2)
  checkLine(out)
  const back = importLine(portable(out))
  assert.equal(back.dialogue?.[0].text, q.brief)
  assert.equal(back.id === out.id, false)
  assert.deepEqual(back.lab, out.lab)
  const pair = labPair(back)!
  assert(pair.a.sigil)
  assert.equal(offersOf(back)[0].name, pair.a.sigil.name)
  const selection = labCompare(back, 2)!
  const url = new URLSearchParams()
  writePair(url, selection)
  assert.equal(restorePair(back, url)?.a, selection.a)
  assert(question(back, '哪版更好玩？')?.reply.includes('没有玩家证据'))
  const abort = new AbortController()
  abort.abort()
  await assert.rejects(generateLab(proposalInput(q.brief, 344), p, abort.signal), /停止/)
})
test('mutation keeps layouts, goals and action bindings, and does not trust ancestors', () => {
  const candidates = Array.from({ length: 14 }, (_, i) =>
    challengers(chosen, p.lab!.intent, 363 + i * 374),
  ).flat()
  assert(candidates.length > 0)
  for (const c of candidates) {
    assert.equal(originalLayouts(c), originalLayouts(chosen))
    assert.deepEqual(c.logic.goals, chosen.logic.goals)
    assert(fits(c.logic, p.lab!.intent))
    assert(c.rooms.some((a, i) => a.witness !== chosen.rooms[i].witness))
    shapeOK(c)
  }
  const bad: Logic = {
    ...chosen.logic,
    rules: [
      ['J', 'any', 'light', 'me'],
      ['K', 'any', 'light', 'ally'],
    ],
  }
  assert(!recertify(chosen, bad) || recertify(chosen, bad)?.rooms.length === 3)
  assert.throws(() => checkLogic({ ...bad, rules: [['J', 'any', 'call', 'ally']] }))
})
test('optional Astra adapter accepts only typed programs and never treats a proposed rule as a passed test', async () => {
  const q = p.q
  const l = chosen.logic
  const { source: _, ...gift } = localOrder(q)
  const program = { ...l, rules: l.rules.map(([when, guard, op, target]) => ({ when, guard, op, target })) }
  const legal = () =>
    new Response(
      JSON.stringify({
        status: 'completed',
        output: [
          {
            type: 'message',
            content: [{ type: 'output_text', text: JSON.stringify({ order: gift, programs: [program] }) }],
          },
        ],
        usage: { total_tokens: 991 },
      }),
    )
  let called = 0
  const fake: typeof fetch = async (_url, init) => {
    called++
    const body = JSON.parse(String(init?.body))
    assert(body.text.format.strict && !body.store)
    assert.equal(body.text.format.name, 'playfold_invent')
    assert(!body.input.includes('FOR_TESTS_ONLY'))
    return legal()
  }
  const out = await requestOrder(
    { kind: 'tide', q, invent: { intent: p.lab!.intent, current: l } },
    'FOR_TESTS_ONLY',
    2050,
    new AbortController().signal,
    fake,
  )
  assert.equal(called, 1)
  assert.deepEqual(out.programs, [l])
  assert.equal(out.order.source, 'astra')
  const candidates = synthesize(proposalInput(q.brief, 735, undefined, undefined, out.programs))
  for (const s of candidates.options) shapeOK(s)
  assert.throws(() => parsePrograms([{ ...program, code: 'hello' }]))
  assert.throws(() =>
    parsePrograms([{ ...program, rules: [{ when: 'J', guard: 'any', op: 'bad', target: 'me' }] }]),
  )
  assert.throws(() =>
    parsePrograms([{ ...program, rules: [...program.rules, { ...program.rules[0], extra: true }] }]),
  )
  assert.throws(() =>
    parseLaws([{ source: 'land', impulse: 'rise', trigger: 'beat', link: 'loft', extra: 1 }]),
  )
  assert(order.design.sigil)
  const clause: Clause = ['J', 'any', 'warp', 'mirror']
  assert.doesNotThrow(() => checkLogic({ ...l, rules: [clause, ...l.rules.slice(1)] }))
})
