import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as wait } from 'node:timers/promises'
import { newSpace, type Space } from '../src/core/project.ts'
import { checkSpace } from '../src/core/validate.ts'
import { canvasJobs } from '../server/canvas.ts'
import { translateCanvas, generateCanvas } from '../server/bellModel.ts'
import { defaults as rules, changes, signature, type Spec } from '../src/bell/rules.ts'
import { saveTake } from '../src/bell/session.ts'
import { witness, replay } from '../src/bell/pilot.ts'
import {
  suite,
  summarize,
  proposals,
  gate,
  decide,
  personalResults,
  type Reading,
} from '../src/bell/review.ts'
import { verifyRoutes } from '../src/bell/verification.ts'
import * as F from '../src/canvas/flow.ts'
import { checkBook, checkShelf, importBook } from '../src/canvas/check.ts'
import sample from '../src/canvas/example.json' with { type: 'json' }

const original = sample as unknown as F.Book
const fixture = () => structuredClone(original)
const make = (mode: F.Mode = 'director') => F.newBook('云海', F.defaultBrief, mode)
const run = (b: F.Book) => F.execute(F.begin(b))
const single = (b: F.Book, k: F.NodeId) => F.execute(F.begin(b, 'single', 'mechanic', k))
const broken: Spec = { ...rules, notes: [{ stage: 2, line: 0, dx: 0, dy: 78, route: 'canal' }] }
const mockTrace = () => {
  const t = witness(rules)!
  return saveTake(replay(rules, t.seed, t.trace), t.trace, false, 'again')
}
test('the example is reproducible, contains no sessions, and follows both real inputs into composition', () => {
  const b = fixture()
  checkBook(b)
  assert.equal(b.sessions.length, 0)
  assert(F.nodeOrder.every(k => F.resolved(b, k)))
  assert.deepEqual(F.inputs.build, ['map', 'actor'])
  assert.deepEqual(F.inputs.map, ['loop'])
  assert.deepEqual(F.inputs.actor, ['art'])
  assert.equal(F.team.idea, 'AI 制作人')
  assert.equal(F.team.loop, '主游戏设计师')
  assert.equal(F.team.test, '独立试玩评审')
  assert(verifyRoutes(b.draft, F.getMain(b)?.proof))
  assert(F.roleNote(b).includes('两格可以静潮'))
})
test('local intent translates multiple dimensions and reports unsupported scope', () => {
  const p = F.fromBrief('黑发守潮男主在月下跑过长桥。节拍挑战，加快速度，关闭借潮。想联机。')
  assert.deepEqual(p.spec, {
    ...rules,
    landscape: 'lunar',
    actor: 'warden',
    layout: 'arch',
    voice: 'tide',
    pulse: 119,
    counter: 0,
  })
  assert.equal(p.goal, 'timing')
  assert(p.unmet.length > 0)
  const easy = F.fromBrief('照顾新手，白发、日落、断桥，留影更久，更多心火，慢一点，铜铃，自由选择')
  assert.equal(easy.goal, 'ease')
  assert.equal(easy.spec.stay, 264)
  assert.equal(easy.spec.health, 7)
  assert.equal(easy.spec.melody, 'bells')
  assert.equal(easy.spec.voice, 'free')
  assert.equal(easy.spec.landscape, 'dusk')
})
test('a change invalidates just its downstream products and never mutates the saved game', () => {
  const b = fixture()
  assert.deepEqual(F.impacted(b, { melody: 'bells' }), ['build', 'test'])
  assert.deepEqual(F.impacted(b, { landscape: 'lunar' }), ['art', 'actor', 'build', 'test'])
  assert.deepEqual(F.impacted(b, { health: 6 }), ['loop', 'map', 'build', 'test'])
  assert.deepEqual(F.impacted(b, { notes: broken.notes }), ['map', 'build', 'test'])
  const next = F.editBook(b, { draft: { dash: 200 } }, 'loop')
  assert.deepEqual(F.waitingFor(next, 'build'), ['map'])
  assert(!F.validReview(next, next.reviews[0]))
  assert.equal(F.statusOf(next, 'loop'), '待更新')
  assert(F.isDraft(next))
  assert.equal(F.getMain(next)?.spec.dash, rules.dash)
  const back = F.editBook(next, { draft: { dash: rules.dash } }, 'loop')
  assert(!F.isDraft(back))
  assert(F.nodeOrder.every(k => F.resolved(back, k)))
})
test('director has three real gates, can rework a proposal, and never auto-adopts the winner', async () => {
  let b = await run(make())
  assert.equal(F.directorGate(b), 'loop')
  assert(F.needsVote(b, 'art'))
  assert(!F.resolved(b, 'actor'))
  assert(!F.resolved(b, 'map'))
  assert.throws(() => F.sign(b, 'build'))
  assert.throws(() => F.begin(b, 'review'))
  b = F.editBook(b, { draft: { voice: 'free' } }, 'loop')
  assert.throws(() => F.sign(b, 'loop'))
  b = await run(b)
  for (const id of F.gates) {
    assert.equal(F.directorGate(b), id)
    assert.equal(b.head, 0)
    b = await run(F.sign(b, id))
  }
  checkBook(b)
  assert.equal(b.head, 1)
  const r = b.reviews[0]
  assert.equal(r.tests, 270)
  assert(r.pick > 0 && !r.applied)
  assert.equal(b.draft.voice, 'free')
  const chosen = F.adoptReading(b, r.candidates[r.pick], '导演')
  assert.equal(chosen.head, 2)
  assert.equal(chosen.reviews[0].selectedBy, '导演')
  assert(chosen.reviews[0].applied)
  assert.equal(chosen.draft.voice, 'duet')
  const back = F.restoreBook(chosen, b.versions[0])
  assert.equal(back.head, 3)
  assert.equal(back.draft.voice, 'free')
  assert(!F.resolved(back, 'test'))
  assert.deepEqual(back.versions.slice(1), chosen.versions)
  checkBook(back)
})
test('restoring an edited head still produces an immutable new revision', () => {
  const b = fixture()
  const x = F.editBook(b, { draft: { radius: 54 } }, 'loop')
  const restored = F.restoreBook(x, b.versions[0])
  assert.equal(restored.head, 2)
  assert.equal(restored.versions[0].source, '还原')
  assert.equal(restored.draft.radius, rules.radius)
})
test('professional mode requires ordered builds and permits independent art and mechanics changes', async () => {
  let b = make('pro')
  assert.throws(() => F.begin(b, 'produce'))
  assert.throws(() => F.begin(b, 'single', 'mechanic', 'test'))
  assert.throws(() => F.begin(b, 'single', 'mechanic', 'map'))
  for (const k of ['idea', 'art', 'actor', 'loop', 'map'] as const) {
    b = await single(b, k)
    assert(F.resolved(b, k))
    assert.equal(b.head, 0)
  }
  b = await single(b, 'build')
  assert.equal(b.head, 1)
  assert(!b.reviews.length)
  assert(!F.resolved(b, 'test'))
  b = F.editBook(b, { draft: { melody: 'bells' } }, 'build')
  assert.equal(F.nextNode(b), 'build')
  b = await single(b, 'build')
  assert.equal(b.head, 2)
  assert.equal(b.draft.melody, 'bells')
  checkBook(b)
})
test('a failed route keeps the last verified playable revision and identifies the lower fork', async () => {
  let b = F.setMode(fixture(), 'pro')
  b = F.editBook(b, { draft: broken }, 'map')
  b = await single(b, 'map')
  assert(b.events.some(e => e.caption === '白模需要复查'))
  b = await single(b, 'build')
  assert.equal(b.head, 1)
  assert(!F.resolved(b, 'build'))
  assert.match(b.error!, /下行/)
  assert(verifyRoutes(b.versions[0].spec, b.versions[0].proof))
  checkBook(b)
})
test('locks carry into every mode, reject manual adoption, and force unattended production to try another lever', async () => {
  let b = F.toggleLock(F.setMode(fixture(), 'pro'), 'voice')
  assert.throws(() => F.editBook(b, { draft: { voice: 'free' } }, 'loop'), /锁定/)
  assert.throws(() => F.adoptReading(b, b.reviews[0].candidates[1]), /锁定/)
  b = F.setMode(b, 'auto')
  assert.throws(() => F.toggleLock(b, 'voice'))
  const next = await run({ ...b, rounds: 1 })
  assert.equal(next.reviews[0].lever, 'adaptive')
  assert.equal(next.reviews[0].candidates.length, 3)
  assert(next.reviews[0].candidates.every(c => c.spec.voice === 'duet'))
  checkBook(next)
})
test('automatic repair can localize a single unreachable cue and refuses to alter a fully locked draft', async () => {
  const b = { ...make('auto'), draft: broken, rounds: 1 }
  const locked = await run({ ...b, locks: Object.keys(rules) as (keyof Spec)[] })
  assert(locked.error?.includes('下行'))
  assert(!locked.head && !locked.reviews.length)
  assert.equal(signature(locked.draft), signature(broken))
  const fixed = await run(b)
  const log = fixed.events.find(e => e.caption === '自动修正白模')
  assert(log && log.detail.includes('下行'))
  assert.equal(log.frame?.draft.notes[0].dy, 39)
  assert.equal(fixed.reviews[0].tests, 270)
  assert(fixed.versions.every(v => verifyRoutes(v.spec, v.proof)))
  checkBook(fixed)
})
test('automated loop refuses a locked search space and stops after two consecutive flat reviews', async () => {
  const b = { ...make('auto'), rounds: 5 }
  const stuck = await run({ ...b, locks: Object.keys(rules) as (keyof Spec)[] })
  assert.equal(stuck.reviews.length, 1)
  assert.equal(stuck.reviews[0].candidates.length, 1)
  assert.equal(stuck.reviews[0].tests, 90)
  assert.match(stuck.reviews[0].reason, /锁定/)
  const staticBaseline = await run({
    ...b,
    locks: (Object.keys(rules) as (keyof Spec)[]).filter(k => k !== 'voice'),
  })
  assert.equal(staticBaseline.reviews.length, 2)
  assert(staticBaseline.reviews.every(r => !r.applied))
  assert.equal(staticBaseline.head, 1)
  checkBook(staticBaseline)
})
test('pausing and resuming replaces tokens, preserves versions and progress never counts pending work', async () => {
  const b = F.begin(make())
  assert.equal(F.begin(b), b)
  const paused = F.halt(b)
  assert(!paused.job && paused.paused)
  const next = F.resume(paused)
  assert.notEqual(next.job!.token, b.job!.token)
  const frames: F.Live[] = []
  const done = await F.execute(next, async frame => {
    frames.push(frame)
  })
  assert(frames.length >= 3)
  assert.equal(frames[0].node, 'idea')
  assert(!frames[0].done.length)
  assert(frames.every(p => !p.tests && p.token === next.job!.token))
  assert.equal(F.directorGate(done), 'loop')
  const cancelled = F.setMode(next, 'pro')
  assert(!cancelled.job && !cancelled.paused)
  assert.throws(() => F.begin(cancelled, 'review'))
})
test('snapshots reconstruct historical approvals and preserve their own values when branching', () => {
  let b = fixture()
  const first = F.checkpoints(b)[0]
  const a = F.bookAt(b, first.frame)
  assert(F.resolved(a, 'idea') && !a.head && !a.reviews.length)
  assert(!F.resolved(a, 'build'))
  b = F.editBook(b, { draft: { actor: 'warden' } }, 'actor')
  const frames = F.checkpoints(b)
  const rendered = F.bookAt(b, frames.at(-2)!.frame)
  assert.equal(rendered.draft.actor, 'courier')
  assert(F.resolved(rendered, 'build') && F.validReview(rendered, rendered.reviews[0]))
  const copy = F.branchAt(frames.at(-1)!.frame)
  assert.notEqual(copy.id, b.id)
  assert.equal(copy.draft.actor, 'warden')
  assert(!copy.head && !copy.reviews.length && !copy.sessions.length)
  assert(!F.resolved(copy, 'build'))
  checkBook(copy)
})
test('the stored review can be independently reconstructed with disjoint training and holdout seeds', () => {
  const b = fixture(),
    r = b.reviews[0]
  const signatures = new Set<string>()
  for (const c of r.candidates) {
    const train = suite(c.spec, r.seed, false),
      hold = suite(c.spec, r.seed, true)
    const training = new Set(train.map(x => x.seed))
    assert.equal(train.length, 36)
    assert.equal(hold.length, 54)
    assert(hold.every(t => !training.has(t.seed)))
    signatures.add(JSON.stringify([...train, ...hold].map(t => [t.style, t.seed, t.hard])))
    assert.deepEqual(summarize(train, r.goal, c.train.proof), c.train)
    assert.deepEqual(summarize(hold, r.goal, c.hold.proof), c.hold)
  }
  assert.equal(signatures.size, 1)
  assert.equal(r.pick, 0)
  assert.equal(r.tests, 270)
  const [a, , c] = r.candidates
  assert.equal(a.hold.completed, 32)
  assert.equal(a.hold.noBack, 0)
  assert.equal(c.hold.noBack, c.hold.controlCount)
  assert(c.gates.includes('换招缺少必要性'))
})
test('blind promotion nominates once and cannot swap in another candidate after looking at holdout results', () => {
  const a = fixture().reviews[0].candidates[0]
  const up = (n: number, blocked = false): Reading => ({
    ...a,
    train: { ...a.train, score: a.train.score + n },
    hold: { ...a.hold, score: a.hold.score + n, single: blocked ? 1 : 0 },
  })
  const loser = up(4, true),
    runnerUp = up(3)
  assert(!gate(runnerUp, a, 'depth').length)
  const rejected = decide([a, loser, runnerUp], 'depth', 'adaptive', 1, 1, 1)
  assert.equal(rejected.pick, 0)
  assert.equal(rejected.candidates[1].gates[0], '重复按键可通关')
  assert.equal(decide([a, up(4), runnerUp], 'depth', 'adaptive', 1, 1, 1).pick, 1)
  const u = up(2)
  assert(gate({ ...u, regressed: 1, regressionCount: 1 }, a, 'ease').some(s => s.includes('真人')))
  assert(gate({ ...u, hold: { ...u.hold, proof: undefined } }, a, 'timing').some(s => s.includes('两条')))
})
test('paired player replays are checked, bounded and disallow regressions, assisted traces are excluded', () => {
  const recorded = mockTrace()
  const altered: Spec = { ...rules, voice: 'tide' }
  assert.equal(personalResults(altered, rules, [recorded]).regressed, 1)
  assert.equal(personalResults(rules, rules, [recorded]).regressed, 0)
  const invalid = [
    { ...recorded, assisted: true },
    { ...recorded, hash: '00000000' },
    { ...recorded, spec: altered },
    { ...recorded, frames: 110 },
  ]
  assert.equal(personalResults(altered, rules, invalid).regressionCount, 0)
  assert.equal(personalResults(altered, rules, Array(12).fill(recorded)).regressionCount, 6)
  assert.equal(
    personalResults(altered, rules, [{ ...recorded, spec: { ...rules, landscape: 'lunar' } }])
      .regressionCount,
    1,
  )
  const a = F.addSession(fixture(), { ...recorded, session: 'abc' })
  const updated = F.addSession(a, { ...recorded, session: 'abc', rated: 'stuck' })
  assert.equal(updated.sessions.length, 1)
  assert.equal(updated.sessions[0].rated, 'stuck')
  const more = F.addSession(updated, { ...recorded, session: 'def' })
  assert.equal(more.sessions.length, 2)
  checkBook(more)
})
test('feedback steers the proposed edit and duplicate variants or locked parameters are never proposed', () => {
  const stuck = proposals(rules, 'depth', 'adaptive', [], 1, undefined, 'stuck')
  const flat = proposals(rules, 'depth', 'adaptive', [], 1, undefined, 'flat')
  assert.equal(stuck[1].spec.layout, 'arch')
  assert(flat[1].spec.pulse < rules.pulse)
  for (const lever of ['adaptive', 'mechanic', 'rhythm', 'feel', 'route'] as const) {
    for (let i = 1; i <= 6; i++) {
      const locked: (keyof Spec)[] = ['voice', 'dash', 'radius']
      const rows = proposals(rules, 'timing', lever, locked, i)
      assert.equal(new Set(rows.map(r => signature(r.spec))).size, rows.length)
      for (const r of rows) assert(changes(r.spec, rules).every(x => !locked.includes(x.key)))
    }
  }
})
test('portable files omit sessions and machine jobs; corrupted route proofs, captures and forged tasks fail', () => {
  const pending = F.begin(F.addSession(fixture(), mockTrace()))
  checkBook(pending)
  const data = F.portableBook(pending)
  const restored = importBook(structuredClone(data))
  assert(!restored.sessions.length && !restored.job && restored.id !== pending.id)
  assert.equal(restored.events.length, pending.events.length)
  const d = structuredClone(data)
  d.project.versions[0].proof!.canal.hash = '00000000'
  assert.throws(() => importBook(d), /通关记录/)
  const invalid = structuredClone(pending)
  invalid.events[0].frame!.draft.health = 0
  assert.throws(() => checkBook(invalid))
  const badToken = structuredClone(pending)
  badToken.job!.token = '?'
  assert.throws(() => checkBook(badToken))
  assert.throws(() => checkShelf({ books: [restored, restored], selected: restored.id }))
  assert.throws(() => checkBook({ ...pending, layout: { art: { x: Infinity, y: 0 } } }))
  assert.throws(() => checkBook({ ...pending, job: { ...pending.job!, rounds: 6 } }))
})
test('a structured model proposal preserves the level, respects locks and never trusts generated ranges', async () => {
  const base = { ...rules, notes: [{ stage: 1, line: 0, dx: 1, dy: 0 }] }
  const req = {
    kind: 'bell' as const,
    base,
    goal: 'depth' as const,
    brief: '将场景改为月下',
    locks: ['notes', 'actor'] as (keyof Spec)[],
  }
  const output = {
    producer: '为动作玩家保留落点决策。',
    designer: '在白铃尝试回身或拨弦。',
    audience: '喜欢精细操作的玩家',
    spec: { ...rules, notes: undefined, landscape: 'lunar' },
    unmet: [],
  }
  const mock: typeof fetch = async (_, init) => {
    const body = JSON.parse(String(init?.body))
    assert.equal(body.store, false)
    assert.equal(body.text.format.name, 'playfold_bell')
    assert.equal(body.text.format.strict, true)
    assert.equal(body.max_output_tokens, 1700)
    assert(!body.input.includes('TEST-ONLY'))
    return new Response(
      JSON.stringify({
        status: 'completed',
        output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(output) }] }],
        usage: { total_tokens: 234 },
      }),
    )
  }
  const result = await generateCanvas(req, 'TEST-ONLY', 1700, new AbortController().signal, mock)
  assert.equal(result.tokens, 234)
  assert.equal(result.draft.landscape, 'lunar')
  assert.deepEqual(result.draft.notes, base.notes)
  assert.throws(() => translateCanvas(req, { ...output, spec: { ...rules, actor: 'warden' } }), /锁定/)
  assert.throws(() => translateCanvas(req, { ...output, spec: { ...rules, stay: 999 } }))
  await assert.rejects(() => generateCanvas(req, '', 1400, new AbortController().signal, mock), /连接模型/)
})
function serverFixture(book: F.Book) {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE space(id INTEGER PRIMARY KEY,seq INTEGER,value TEXT NOT NULL)')
  const initial: Space = { ...newSpace(), desk: { selected: book.id, books: [book] } }
  const save = (s: Space) => {
    checkSpace(s)
    db.prepare('INSERT OR REPLACE INTO space VALUES(1,47,?)').run(JSON.stringify(s))
  }
  save(initial)
  const load = () => {
    const r = db.prepare('SELECT * FROM space WHERE id=1').get()!
    return { seq: Number(r.seq), space: JSON.parse(String(r.value)) as Space }
  }
  const jobs = canvasJobs(db, load, 24 * 1024 * 1024)
  const close = () => {
    jobs.close()
    db.close()
  }
  return { save, load, initial, jobs, close }
}
test('the server can finish with no tab open and merge a late canvas movement without losing a revision', async () => {
  const b = F.begin(make()),
    { initial, jobs, close, load } = serverFixture(b)
  try {
    const req = [{ id: b.id, token: b.job!.token }]
    jobs.schedule(initial)
    assert.equal(jobs.status(req).length, 1)
    for (let i = 0; i < 100 && load().space.desk!.books[0].job; i++) await wait(25)
    const result = load().space.desk!.books[0]
    assert(!result.job)
    assert.equal(result.completedToken, b.job!.token)
    assert.equal(jobs.status(req)[0].finish!.completedToken, b.job!.token)
    assert.deepEqual(jobs.status([{ id: b.id, token: 'obsolete' }]), [])
    const late = structuredClone(initial)
    late.desk!.books[0].layout.loop = { x: 234, y: 56 }
    const merged = jobs.merge(late)
    assert.deepEqual(merged.desk!.books[0].layout, late.desk!.books[0].layout)
    assert.equal(F.directorGate(merged.desk!.books[0]), 'loop')
    assert(!merged.desk!.books[0].job)
    assert.deepEqual(merged.list, initial.list)
    checkSpace(merged)
  } finally {
    close()
  }
})
test('a changed decision cancels the old writer and a pending job survives reopening the server', async () => {
  const b = F.begin(make()),
    { initial, jobs, save, close, load } = serverFixture(b)
  try {
    jobs.schedule(initial)
    const newer = structuredClone(initial)
    newer.desk!.books[0] = F.setMode(b, 'pro')
    save(newer)
    jobs.schedule(newer)
    await wait(180)
    const current = load().space.desk!.books[0]
    assert.equal(current.mode, 'pro')
    assert(!current.job && !current.completedToken)
    assert(!current.stamps.idea)
    const request = F.begin(current, 'single', 'mechanic', 'idea')
    newer.desk!.books[0] = request
    save(newer)
    jobs.schedule(load().space)
    for (let i = 0; i < 40 && load().space.desk!.books[0].job; i++) await wait(25)
    assert.equal(load().space.desk!.books[0].completedToken, request.job!.token)
  } finally {
    close()
  }
})
