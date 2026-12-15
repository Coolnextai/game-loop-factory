import test from 'node:test'
import assert from 'node:assert/strict'
import preset from '../src/pipeline/voyage75.json' with { type: 'json' }
import legacy from '../src/pipeline/voyage74.json' with { type: 'json' }
import { qualityBench } from '../src/pipeline/bench/report.ts'
import { idOf } from '../src/tide/survey.ts'
import { feedbackGoal } from '../src/pipeline/bench/pressure.ts'
import { recording } from '../src/pipeline/evidence.ts'
import { positions } from '../src/pipeline/bench/positions.ts'
import { discoveryAnswer, discoveryNote } from '../src/pipeline/bench/discoveryNote.ts'
import { askedTest, testsOf } from '../src/pipeline/experiments.ts'
import { planning, planningContrast, aimFor } from '../src/pipeline/bench/planning.ts'
import { stressCourse, stressEvidence } from '../src/pipeline/bench/stress.ts'
import { type Design, fingerprint, checkDesign } from '../src/tide/design.ts'
import {
  payout,
  sail,
  chart,
  helm,
  launch,
  initialRoute,
  steer,
  withWeave,
  bow,
  type Helms,
  type Route,
  type Sea,
} from '../src/tide/voyage.ts'
import { checkWeave, type Weave, tides, following, weaveKey } from '../src/tide/weave.ts'
import { F, J, RIGHT } from '../src/tide/world.ts'
import { decode, encode, validTrace, readSheet, testRun, testStart } from '../src/tide/survey.ts'
import { replay } from '../src/tide/pilot.ts'
import { observeChange } from '../src/tide/exposure.ts'
import { blindBoard } from '../src/tide/duel.ts'
import {
  type Line,
  observe,
  produce,
  setMode,
  start,
  decide,
  block,
  pause,
  inStudio,
  complete,
} from '../src/pipeline/line.ts'
import { commissioned, requestFrom } from '../src/pipeline/producer.ts'
import { reportProduction } from '../src/pipeline/conversation.ts'
import { checkLine, portable, importLine } from '../src/pipeline/check.ts'
import { confirmDecision, recheck } from '../src/pipeline/evolve.ts'
import { switchTest } from '../src/pipeline/bench/choice.ts'
import { createMechanic, creationIntent } from '../src/pipeline/bench/actions.ts'
import {
  sampleCourse,
  reserveCourse,
  course,
  observeRule,
  caseId,
  diffCount,
} from '../src/pipeline/bench/agency.ts'
import {
  search,
  synthesize,
  problems,
  stability,
  covers,
  generationsOf,
} from '../src/pipeline/bench/invention.ts'
import { helmTrace, helmTake, auditRule, inventionBlocked } from '../src/pipeline/bench/inventionProof.ts'

const p = preset as unknown as Line
const old = legacy as unknown as Line
const v = old.d.voyage!
const w = p.d.voyage!.weave!
const r = p.rounds[0],
  receipt = r.discovery!
const first = receipt.plays[r.best - 1].example!
function move(sea: Sea, x: Route, k: Helms) {
  const result = sail(sea, x, k)
  if (typeof result === 'string') throw Error(result)
  return result
}
test('only a closed, bounded movement program may enter a design or trace', () => {
  checkWeave(w)
  const extra: Weave = { when: 'blue', left: 'stay', right: 'reflect', tide: 'cross' }
  checkWeave({ ...w, otherwise: extra })
  for (const rule of [
    undefined,
    null,
    [],
    {},
    { ...w, when: 'toString' },
    { ...w, right: 12 },
    { ...w, score: 10 },
    { ...w, left: 'stay', right: 'stay', tide: 'calm' },
    { ...w, otherwise: w },
    { ...w, otherwise: null },
    { ...w, otherwise: { ...extra, otherwise: extra } },
    { ...w, otherwise: { ...extra, tide: '__proto__' } },
  ]) {
    assert.throws(() => checkDesign({ ...old.d, voyage: { ...v, weave: rule as Weave } }))
  }
  const keys = [0, 1, 2, 4, 8, 16, 32, 48, 63, F]
  assert.deepEqual(decode(encode(keys)), keys)
  assert(!validTrace(old.d, encode(keys)))
  assert(validTrace(p.d, encode(keys)))
  assert(!validTrace(p.d, '~!'))
  assert.notEqual(fingerprint(old.d), fingerprint(p.d))
  assert.notEqual(weaveKey(w), weaveKey({ ...w, otherwise: extra }))
})

test('cost, undo, reset and receipt agree with a real game; no free charge on a rejected move', () => {
  const x = launch(p.d.voyage!, 0, 0)
  helm(x, 'F', 1)
  assert.match(x.blocked, /航行/)
  assert.deepEqual(bow(x), initialRoute())
  helm(x, '>', 2)
  helm(x, 'F', 3)
  assert.equal(bow(x).used, 1)
  assert.equal(following(w, bow(x)), 'prism')
  assert.equal(typeof sail(x.sea, bow(x), 'K'), 'string')
  assert.equal(typeof sail(x.sea, bow(x), 'F'), 'string')
  helm(x, 'undo', 4)
  assert.equal(bow(x).used, 0)
  assert.equal(following(w, bow(x)), 'calm')
  helm(x, 'reset', 5)
  assert.deepEqual(bow(x), initialRoute())
  assert.equal(typeof sail(chart(v, 0), initialRoute(), 'F'), 'string')
  assert.equal(helmTake(old.d, first, first.shield).game.passages[0].reward, 'shield')
  assert.equal(helmTake(p.d, first, first.dust).game.passages[0].reward, 'dust')
  assert.equal(helmTake(old.d, first, first.dust).game.passages.length, 0)
  assert.equal(first.prefix, '>')
  assert.equal(first.shield, '>JJ')
  assert.equal(first.dust, '>FJ')
})

test('the seven next-turn operators execute in steering, including conditional recall', () => {
  const base: Route = { ...initialRoute(), keys: 'J', lanes: [0, 1] }
  const pair: Record<Weave['tide'], [number, number]> = {
    calm: [1, 2],
    prism: [1, 2],
    tow: [0, 1],
    veil: [1, 2],
    orbit: [0, 0],
    recall: [0, 1],
    cross: [2, 1],
  }
  for (const tide of Object.keys(tides) as Weave['tide'][]) {
    const branch: Weave = { when: 'coast', left: 'east', right: 'east', tide }
    const sea: Sea = {
      phase: 2,
      cells: ['......', '......', tide === 'veil' ? '.#...#' : '.a...a', '......'],
      goal: 0,
      solutions: [],
      config: { ...v, motion: 'mirror', weave: { ...w, otherwise: branch } },
    }
    const next = move(sea, base, 'F')
    assert.equal(next.alternate, true)
    assert.equal(following(sea.config.weave, next), tide)
    const key = tide === 'orbit' || tide === 'tow' ? '<' : 'J'
    const done = move(sea, next, key)
    assert.deepEqual(done.lanes, pair[tide])
    if (tide === 'veil') assert.equal(done.amber + done.jade, 0)
    if (tide === 'prism') assert.equal(done.jade, 2)
    if (tide === 'calm') assert.equal(done.amber, 2)
    assert.equal(following(sea.config.weave, done), 'calm')
    assert.equal(typeof sail(sea, done, 'F'), 'string')
  }
})

test('blind chance agrees with an independent enumeration of every four-button sequence and intervention time', () => {
  const group = course(v, [3])
  for (const candidate of [undefined, w]) {
    let average = 0
    for (const { sea: original } of group) {
      const sea = candidate ? withWeave(original, candidate) : original
      const n = sea.cells.length
      let passed = 0
      for (let tryAt = 1; tryAt < n; tryAt++)
        for (let code = 0; code < 4 ** n; code++) {
          let route = initialRoute()
          for (let i = 0; i < n; i++) {
            let k: Helms = steer[(code >> (i * 2)) & 3]
            if (i === tryAt && typeof sail(sea, route, 'F') !== 'string') k = 'F'
            const next = sail(sea, route, k)
            if (typeof next === 'string') break
            route = next
          }
          passed += Number(route.keys.length === n)
        }
      average += passed / ((n - 1) * 4 ** n)
    }
    assert.equal(Math.round((average / group.length) * 10000), observeRule(group, candidate).counts.chance)
  }
})

test('frozen geography, denominators, branch witnesses, withheld maps and independent proof', () => {
  const group = sampleCourse(v)
  const hold = reserveCourse(v, r.no, group)
  const external = course(v, [8300, 8301, 8302], group.concat(hold))
  assert.equal(group.length, 78)
  assert.equal(hold.length, 36)
  const all = [...group, ...hold, ...external]
  assert.equal(new Set(all.map(x => x.id)).size, all.length)
  for (const [i, { sea, turns }] of group.entries()) {
    const candidate = withWeave(sea, w)
    assert.equal(candidate.cells, sea.cells)
    assert.deepEqual(
      candidate.solutions.filter(t => !t.keys.includes('F')),
      sea.solutions,
    )
    assert.equal(new Set(turns.map(t => caseId(i, t.route.keys))).size, turns.length)
  }
  const before = observeRule(group)
  const after = observeRule(group, w)
  assert.equal(before.counts.early, after.counts.early)
  assert.equal(diffCount(before.forks, after.forks), 0)
  assert.equal(diffCount(after.forks, before.forks), receipt.plays[0].verified)
  for (const [id, x] of after.witnesses) {
    const start = id.split(':')[1]
    assert(x.dust.startsWith(start) && x.shield.startsWith(start))
    assert.notEqual(x.dust[start.length], x.shield[start.length])
    assert.equal(x.dust.slice(start.length + 1), x.shield.slice(start.length + 1))
    assert(start.length + 1 < x.shield.length)
  }
  const audit = auditRule(old.d, p.d, r.no)
  assert.deepEqual(audit, receipt.audit)
  assert.equal(audit.playback.executions, audit.gained * 2)
  assert.equal(audit.playback.verified, audit.gained)
  assert.deepEqual(audit.playback.future, { pairs: 6, flipped: 6, replays: 84 })
  assert.throws(() => auditRule(old.d, { ...p.d, voyage: { ...p.d.voyage!, seed: 1 } }, r.no))
})

test('a real reward preference reverses in the next room; ordinary controls are unaffected', () => {
  const x = switchTest(p.d, 17, false, first)!
  assert(x.changed)
  assert.deepEqual(
    x.rows.map(row => [row.hold, row.winner]),
    [
      [0, 'dust'],
      [300, 'shield'],
      [420, 'neither'],
    ],
  )
  assert.equal(x.rows[0].dust.dust - x.rows[0].shield.dust, 2)
  assert.equal(x.rows[1].shield.extended, true)
  assert.deepEqual(switchTest(p.d), switchTest(old.d))
  const d = { ...p.d, voyage: { ...p.d.voyage! } }
  delete d.voyage.grace
  assert.equal(switchTest(d, 17, false, first)!.changed, false)
})

test('three rounds of synthesis are reproducible and cached data is immutable from the caller', () => {
  const x = synthesize(v, r.no)
  assert.deepEqual(x, receipt.plan)
  assert.equal(x.tried, 36)
  assert.equal(x.cycles.length, 3)
  assert(x.distinct <= 36 && x.distinct >= 3)
  assert.equal(new Set(x.finalists.map(x => weaveKey(x.w))).size, 3)
  assert.deepEqual(x, search(v, r.no))
  assert.notDeepEqual(x, search(v, r.no, 'random'))
  assert.notDeepEqual(search(v, r.no + 1).finalists, x.finalists)
  x.cycles.length = 0
  x.finalists[0].w.when = 'apart'
  assert.deepEqual(synthesize(v, r.no), receipt.plan)
})
test('a failed development screen can hand one specific rule and objective to the next generation', () => {
  const seed = { seed: 865631830, motion: 'relay', special: 'pivot' } as const
  const six = synthesize(seed, 6)
  assert.match(six.finalists[0].fail.join(','), /盲按/)
  const seven = synthesize(seed, 7, undefined, 6)
  assert.deepEqual(seven.retry, { from: 6, parent: six.finalists[0].w, goal: 'risk' })
  assert.equal(seven.cycles[0].goal, 'risk')
  assert(!synthesize(seed, 7).retry)
  assert.throws(() => synthesize(seed, 8, undefined, 6), /上一轮/)
})

test('a numerical gain cannot compensate for traps, lost flexibility, or an easier random policy', () => {
  const set = sampleCourse(v)
  const a = observeRule(set)
  const b = observeRule(set, w)
  assert.deepEqual(stability(a, b, a), [])
  for (const [patch, msg] of [
    [{ traps: b.counts.decisions }, /35%/],
    [{ chance: a.counts.chance + 201 }, /2 个百分点/],
    [{ priced: 0 }, /代价/],
    [{ safe: a.counts.safe - 1 }, /走偏/],
    [{ flexible: a.counts.flexible - 1 }, /选择/],
    [{ early: b.counts.early + 1 }, /不一致/],
  ] as const) {
    const trial = { ...b, counts: { ...b.counts, ...patch } }
    assert.match(problems(a, trial, a, true).join(','), msg)
  }
  const margin = { ...b, counts: { ...b.counts, chance: a.counts.chance + 190 } }
  assert.equal(stability(a, margin, a, true).length, 0)
  assert.match(stability(a, margin, a).join(','), /1.75/)
})

test('recheck, manual adoption and project import reconstruct the rule, branch traces and numerical decision', async () => {
  checkLine(p, true)
  assert.equal(await recheck(r), r.tests)
  assert(confirmDecision(r, [], [], undefined, p.media, true))
  assert.deepEqual(importLine(JSON.parse(JSON.stringify(portable(p)))).d, p.d)
  for (const tamper of [
    (x: typeof r) => x.discovery!.audit!.after.forks++,
    (x: typeof r) => x.discovery!.audit!.stress!.after.traps++,
    (x: typeof r) => x.discovery!.audit!.planning.after.requiresPlanning++,
    (x: typeof r) => {
      x.discovery!.plan.retry = { from: x.no - 1, parent: w, goal: 'fork' }
    },
    (x: typeof r) => x.discovery!.plays[0].future!.flipped++,
    (x: typeof r) => x.discovery!.plan.tried++,
    (x: typeof r) => (x.discovery!.plan.cycles[0].goal = 'cost'),
    (x: typeof r) => x.discovery!.plays[0].evidence.splice(1),
    (x: typeof r) => (x.candidates[1].name = '伪造'),
    (x: typeof r) => {
      delete x.discovery
    },
  ]) {
    const edited = structuredClone(p)
    const q = edited.rounds[0]
    tamper(q)
    assert.throws(() => checkLine(edited, true), /玩法创造/)
    assert.equal(confirmDecision(q, [], [], undefined, p.media, true), false)
    await assert.rejects(() => recheck(q))
  }
  checkLine(p, true)
})
test('the producer can initiate the program on a single round but question, lock, content and pause remain respected', async () => {
  for (const text of [
    '按 Bench 创造新玩法',
    '根据评测结果自主创造新的玩法机制',
    '帮我设计一个新机制',
    '玩法创造一轮',
  ])
    assert(creationIntent(text), text)
  for (const text of [
    '不要创造新玩法',
    '能否让 AI 创造新机制？',
    '只看 Bench 的玩法创造',
    '保留操作',
    '优化音效',
    '不能改玩法',
  ])
    assert(!creationIntent(text), text)
  assert(inventionBlocked(v, false, '别再加入新的玩法'))
  assert.throws(() => createMechanic(block(p, 'voyage')), /锁定/)
  assert.throws(() => createMechanic(pause(createMechanic(p))), /暂停/)
  assert.throws(() => start(p, { invent: true, pin: 'level' }))
  const q = requestFrom('做一个双船冒险，右船重复左船上一步。按 Bench 创造新玩法。')
  const x = inStudio(commissioned({ ...q, mode: 'auto', rounds: 1 }))
  assert(x.creation && x.job)
  const y = await produce(x)
  checkLine(y, true)
  assert(complete(y))
  assert(y.rounds[0].discovery)
  assert.equal(y.rounds[0].focus, 'depth')
  assert.match(reportProduction(y)!, /玩法创造/)
  const content = await produce(start(y, { pin: 'content', limit: 1 }))
  assert.equal(content.rounds[0].discovery, undefined)
  assert.deepEqual(content.d.voyage?.weave, y.d.voyage?.weave)
})

test('an earned rule can be extended once without breaking any old winning route and pro mode waits for a decision', async () => {
  const review = await produce(createMechanic(setMode(p, 'pro')))
  const round = review.rounds[0]
  assert.equal(round.gate, 'ready')
  assert.equal(round.accepted, undefined)
  assert.deepEqual(review.d, p.d)
  checkLine(review, true)
  assert.deepEqual(decide(review, false).d, p.d)
  const next = decide(review, true)
  checkLine(next, true)
  const grown = next.d.voyage!.weave!
  assert(grown.otherwise)
  for (const { sea } of sampleCourse(v)) {
    const table = new Map(withWeave(sea, grown).solutions.map(k => [k.keys, k]))
    for (const old of withWeave(sea, w).solutions) assert.deepEqual(table.get(old.keys), old)
  }
  const auto = await produce(createMechanic(p))
  assert.deepEqual(auto.d, next.d)
  const later = await produce(createMechanic(auto))
  const rejected = later.rounds[0]
  assert.equal(rejected.gate, 'blocked')
  assert.equal(rejected.from, rejected.accepted)
  assert(rejected.discovery?.audit?.veto.length)
  assert.deepEqual(later.d, auto.d)
  checkLine(later, true)
})

test('paired review uses a matched scenario and counts actual exposure, not a label or the unchanged primary branch', async () => {
  assert(!observeChange(old.d, p.d, [], 17))
  assert(!observeChange(p.d, old.d, [F, 0, RIGHT, 0, J], 17))
  assert(!observeChange(p.d, old.d, helmTrace(first.shield), 17))
  assert(observeChange(old.d, p.d, helmTrace(first.shield), 17))
  assert(observeChange(p.d, old.d, helmTrace(first.dust), 17))
  const next = await produce(createMechanic(p))
  const pair = { a: p.d, b: next.d }
  const scenario = next.rounds[0].discovery!.plays[0].example!
  assert.deepEqual(blindBoard(pair.a.voyage, pair.b.voyage), { lap: scenario.lap, phase: scenario.phase })
  const start = testStart(pair.a, false, false, pair.b)
  assert.deepEqual(start, testStart(pair.b, false, false, pair.a))
  assert.equal(start.entry.lap, scenario.lap)
  assert.notDeepEqual(start, testStart(pair.a))
  assert(!observeChange(pair.a, pair.b, helmTrace(first.dust), 17))
  const run = (d: Design, keys: string) => {
    const trace = helmTrace(keys, 26, 305)
    const game = replay(d, start.seed, trace, start.entry)
    return testRun(game, trace)
  }
  const item = {
    format: 'playfold-tide-pair-1',
    runs: [run(pair.a, scenario.shield), run(pair.b, scenario.dust)],
    choice: 'tie',
    ratings: {},
  }
  const x = readSheet(pair, item)
  assert(x.first.exposed && x.second.exposed)
  // A receipt for V05 / V06 is evidence for that pair only.
  const paper = qualityBench({ ...next, reviews: [x, x] })
  const report = paper.history.map(row => ('ruleTest' in row ? row.ruleTest : undefined))
  assert.equal(report[0]?.control, fingerprint(pair.a))
  assert.equal(report[0]?.candidate, fingerprint(pair.b))
  assert.equal(report[0]?.returned, 1)
  assert.equal(report[1]?.returned, 0)
  assert.equal(paper.blind.returned, 0)
  const [hidden] = qualityBench({ ...next, reviews: [x], unverified: [idOf(x)] }).history
  assert('ruleTest' in hidden && hidden.ruleTest.returned === 0)
  assert.throws(() => readSheet(pair, { ...item, runs: [item.runs[0], { ...item.runs[1], end: 'notreal' }] }))
})

test('a new rescue is allowed only on a failed cast; it cannot reroute a viable one', () => {
  const old: Weave = { ...w, otherwise: { when: 'short', left: 'east', right: 'reflect', tide: 'prism' } }
  const next: Weave = { ...old, reef: { when: 'blue', left: 'match', right: 'stay', tide: 'prism' } }
  assert(covers(old, next))
  assert(!covers(next, { ...next, reef: { ...next.reef!, tide: 'orbit' } }))
  assert.throws(() => checkWeave({ ...w, reef: next.reef }))
  assert.throws(() => checkWeave({ ...next, reef: next }))
  let recovered = 0
  const group = sampleCourse({ ...v, weave: old })
  for (const { sea, turns } of group) {
    const before = withWeave(sea, old)
    const after = withWeave(sea, next)
    const wins = new Map(after.solutions.map(r => [r.keys, r]))
    for (const route of before.solutions) assert.deepEqual(wins.get(route.keys), route)
    for (const t of turns) {
      const a = sail(before, t.route, 'F'),
        b = sail(after, t.route, 'F')
      if (typeof a !== 'string') assert.deepEqual(a, b)
      else if (typeof b !== 'string') {
        assert.match(a, /触礁/)
        assert(b.deflected)
        assert.equal(following(next, b), 'prism')
        assert.equal(b.used, t.route.used + 1)
        recovered++
      }
    }
  }
  assert(recovered > 0)
})

test('generation reports are live; cancellation cannot seed the cache; a failed holdout stops a batch', async () => {
  const draft = generationsOf(v, 131)
  const first = draft.next()
  if (first.done) assert.fail('no generation was streamed')
  first.value.champion.left = 'stay'
  draft.return({ ...receipt.plan })
  const fresh = generationsOf(v, 131)
  assert.equal(fresh.next().done, false)
  assert.deepEqual(synthesize(v, 131), search(v, 131))
  const job = createMechanic(p, 6)
  assert.equal(job.job?.limit, 6)
  const next = await produce(job)
  assert.equal(next.rounds[0].no, 7)
  assert.equal(next.rounds[0].gate, 'blocked')
  assert.equal(next.rounds[0].accepted, 6)
  assert.deepEqual(next.rounds[1].accepted, 6)
  checkLine(next, true)
  assert.equal(createMechanic(setMode(p, 'pro'), 6).job?.limit, 1)
})

test('a controller with full lookahead matches the solver, uses no stored solution and reaches each new target', () => {
  const charts = reserveCourse(v, r.no)
  const plain = planning(charts),
    woven = planning(charts, w)
  const diff = planningContrast(plain, woven)
  assert.deepEqual(receipt.audit!.planning.after, diff)
  assert.equal(diff.tasks, 666)
  assert.equal(diff.gained, 66)
  assert.equal(diff.requiresPlanning, 26)
  assert.equal(diff.lostOne, 7)
  assert.equal(diff.lost, 0)
  assert.throws(() => planningContrast(plain, woven.slice(1)))
  assert.throws(() => planningContrast(plain, woven.slice().reverse()))
  const tables = charts.map(x => withWeave(x.sea, w))
  for (const [i, t] of woven.entries()) {
    const j = charts.findIndex(x => x.lap === t.lap && x.sea.phase === t.phase)
    const table = tables[j]
    const start = charts[j].turns.find(x => x.route.keys === t.prefix)!.route
    assert.equal(
      t.full,
      table.solutions.some(s => s.keys.startsWith(t.prefix) && payout(s) === t.goal),
    )
    assert.equal(t.keys, aimFor({ ...table, solutions: [] }, start, t.goal, table.cells.length) || '')
    if (!t.full || plain[i].full) continue
    const attempt = helmTake(p.d, { ...t, dust: '', shield: '' }, t.keys).game.passages.find(
      x => x.room === t.phase,
    )
    assert.equal(attempt?.reward, t.goal)
    assert.equal(attempt?.keys, t.keys)
    assert.equal(attempt?.retries, 0)
  }
})

test('the larger audit has no development or verification maps and cannot promote the runner-up', () => {
  const dev = sampleCourse(v)
  const hold = reserveCourse(v, r.no, dev)
  const extra = stressCourse(v, r.no, dev.concat(hold))
  const charts = dev.concat(hold, extra)
  assert.equal(new Set(charts.map(x => x.id)).size, charts.length)
  const check = stressEvidence(v, p.d.voyage!, extra)
  assert.deepEqual(check.veto, [])
  assert.deepEqual([check.before.boards, check.before.forks, check.after.forks], [108, 96, 144])
  assert(stressEvidence(v, p.d.voyage!, extra.slice(0, 12)).veto.length)
  assert(stressEvidence(v, v, extra).veto.length)
  assert.deepEqual(synthesize(v, r.no), receipt.plan)
})

test('the producer uses the adopted rule comparison, respects an explicit pair and reports the losing cases', () => {
  const original = fingerprint(old.d),
    current = fingerprint(p.d)
  assert.deepEqual(askedTest(p, '现在的玩法更好玩吗？', 0).focus, { left: original, right: current })
  const active = { left: current, right: original }
  assert.deepEqual(askedTest(p, '哪一版好玩？', 0, active).focus, active)
  assert.equal(askedTest(p, '比较 A 和 B', 0).focus?.left, testsOf(p)[0].key)
  const answer = discoveryAnswer(p, '这轮玩法深度真的有提升吗？')!
  for (const word of ['29 → 49', '新增 66', '26 个', '有 7 个退步', '0 份有效', '还不能判断', '「玩法创造」'])
    assert(answer.includes(word), word)
  assert.equal(discoveryAnswer(p, '帮我创造新玩法'), undefined)
  assert.equal(discoveryAnswer(p, '帮我对比 A 和 B 玩法深度'), undefined)
  assert(!discoveryAnswer(old, '这轮新玩法效果怎么样？'))
  assert.match(discoveryNote(p, { ...r, accepted: r.from }), /未采纳/)
})

test('count near-identical positions once, even when a new choice is reachable by two histories', () => {
  const sample = reserveCourse(v, r.no)
  const x = observeRule(sample, w)
  const before = positions(sample, observeRule(sample)),
    after = positions(sample, x)
  assert.deepEqual(before, { states: 328, distinctForks: 29, deep: 6 })
  assert.deepEqual(after, { states: 328, distinctForks: 48, deep: 9 })
  assert.deepEqual(receipt.audit!.positions, { before, after })
  assert(x.counts.forks > after.distinctForks)
  const duplicate = sample.map(x => ({ ...x, turns: x.turns.concat(x.turns) }))
  assert.deepEqual(positions(duplicate, x), after)
})

test('the producer learns a local constraint from a verified depth playtest, without learning the note or a vote', async () => {
  const make = (keys: string) => {
    const trace = helmTrace(keys)
    const g = replay(old.d, 17, trace, {})
    return recording(g, trace, {}, 'depth', '这里选什么都只能拿护幕')
  }
  const row = make('>JJ')
  assert.deepEqual(feedbackGoal(old.d, [row]), { phase: 0, prefix: '>' })
  assert(!feedbackGoal(old.d, [{ ...row, axis: 'art' }, row]))
  assert(!feedbackGoal(old.d, [{ ...row, end: 'mismatch' }]))
  assert(!feedbackGoal(old.d, [{ ...row, entry: { lap: 1 } }]))
  assert(!feedbackGoal(p.d, [row]))
  const results = []
  for (const button of ['>', '<']) {
    const result = await produce(createMechanic(observe(old, make(button))))
    checkLine(result, true)
    const round = result.rounds[0]
    const proposal = round.discovery!
    assert.deepEqual(proposal.plan.target, { phase: 0, prefix: button })
    assert(round.best > 0)
    assert(proposal.plays[round.best - 1].addressed)
    assert.equal(proposal.plays[round.best - 1].example?.prefix, button)
    assert(!JSON.stringify(proposal).includes(row.note))
    assert.equal(result.reviews?.length ?? 0, 0)
    assert.equal(await recheck(round), round.tests)
    assert.equal(round.gate, proposal.audit!.veto.length ? 'blocked' : 'ready')
    const edited = structuredClone(result)
    edited.rounds[0].discovery!.plan.target!.prefix = 'J'
    assert.throws(() => checkLine(edited, true), /玩法创造/)
    results.push(proposal.plan.finalists[0].w)
  }
  assert.notDeepEqual(results[0], results[1])
  assert.deepEqual(synthesize(v, r.no), receipt.plan)
})
