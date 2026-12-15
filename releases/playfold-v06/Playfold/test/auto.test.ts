import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { automatic } from '../server/automatic.ts'
import {
  newSpace,
  lookup,
  createProject,
  runRecord,
  uid,
  type Project,
  type Vote,
  adopt,
} from '../src/core/project.ts'
import { checkSpace, checkProject, portable, importProject } from '../src/core/validate.ts'
import {
  runAuto,
  applyAuto,
  configureAuto,
  ticket,
  restoreAuto,
  regression,
  autoLocks,
} from '../src/core/autopilot.ts'
import { makeSpec, controls, sameField, type Locked } from '../src/core/spec.ts'
import { replay } from '../src/core/play.ts'
import { robotTrace } from '../src/core/replay.ts'

const update = async () => {}
function vote(a: string, b: string, pick = a): Vote {
  return {
    id: uid(),
    pair: [a, b],
    pick,
    at: Date.now(),
    comment: '测试数据',
    stats: [
      { frame: 200, status: 'playing', progress: 0.4 },
      { frame: 265, status: 'playing', progress: 0.32 },
    ],
  }
}
test('author must opt in, a successful automatic batch promotes exactly once and can be undone', async () => {
  const p = createProject('jump')
  assert.equal(ticket(p), '')
  const q = configureAuto(p, true),
    job = await runAuto(q, update)
  assert(job.result.mode === 'adopted')
  const result = applyAuto(q, job)
  checkProject(result, {})
  assert.equal(result.head, result.active)
  assert.notEqual(result.head, p.head)
  assert.equal(lookup(result, result.head)!.source, '自动进化')
  assert.equal(applyAuto(result, job), result)
  assert.equal(ticket(result), '')
  const paused = restoreAuto(result)
  assert.equal(paused.head, p.head)
  assert.equal(paused.auto!.enabled, false)
  assert.equal(paused.versions.length, 4)
  assert.equal(ticket(paused), '')
  const retained = applyAuto(q, job, false)
  assert.equal(retained.active, p.head)
  assert.equal(retained.head, result.head)
})
test('changing locks, manual promotion or pause invalidates an in-flight batch', async () => {
  const p = configureAuto(createProject('grow'), true)
  const job = await runAuto(p, update)
  for (const altered of [
    configureAuto(p, false),
    adopt(p, p.versions[1].id),
    { ...p, locks: ['goal'] as Locked[] },
    configureAuto(p, true, { goal: 'depth', scope: 'tuning', rounds: 1 }),
  ]) {
    assert.equal(applyAuto(altered, job), altered)
  }
})
test('protected scope is respected, no alternative leads to a terminal idle batch', async () => {
  const p = configureAuto(createProject('space'), true, { goal: 'master', rounds: 3, scope: 'tuning' })
  const q = { ...p, locks: controls('space').map(r => r[0]) }
  const job = await runAuto(q, update)
  assert.equal(job.result.mode, 'kept')
  assert.equal(job.result.examined, 0)
  assert(!ticket(applyAuto(q, job)))
  const data = await runAuto(p, update)
  for (const trial of data.log!.rounds)
    for (const f of autoLocks(p)) assert(sameField(makeSpec('space'), trial.s, f))
})
test('negative feedback on the new head triggers automatic rollback after five decisive rounds', async () => {
  const p = configureAuto(createProject('rally'), true)
  const adopted = applyAuto(p, await runAuto(p, update))
  assert.notEqual(adopted.head, p.head)
  const out = Array.from({ length: 4 }, () => vote(p.head, adopted.head))
  const four = { ...adopted, votes: out }
  assert(ticket(four))
  const attempt = await runAuto(four, update)
  assert.notEqual(attempt.result.mode, 'rollback')
  const five = { ...adopted, votes: [...out, vote(p.head, adopted.head, adopted.head)] }
  const job = await runAuto(five, update)
  assert.equal(job.result.mode, 'rollback')
  const restored = applyAuto(five, job)
  assert.equal(restored.head, p.head)
  assert.equal(restored.versions.length, 4)
  assert(!ticket(restored))
  assert.equal(restored.auto?.avoid?.length, 1)
  checkProject(restored, {})
  const locked: Project = { ...five, locks: ['effects'] }
  assert.equal((await runAuto(locked, update)).result.mode, 'error')
})
test('real input replays veto a broken level, replay takeovers do not train policy', async () => {
  const p = configureAuto(createProject('space'), true),
    s = p.versions[0].spec
  const trace = robotTrace(s, 0, 1)
  const win = replay(s, trace.inputs)
  assert.equal(win.state.status, 'won')
  const run = runRecord(p.head, win, trace)
  const q = { ...p, runs: [run] }
  assert.notEqual(ticket(q), ticket(p))
  assert.match(regression(q, { ...s, length: 5 }), /未能通关/)
  assert.equal(regression(q, s), '')
  assert.equal(ticket({ ...p, runs: [{ ...run, assisted: true }] }), ticket(p))
  assert.equal(ticket({ ...p, runs: [{ ...run, revision: p.versions[1].id }] }), ticket(p))
})
test('user feedback restarts a new cycle using disjoint seeds, no imported project opts itself in', async () => {
  const space = newSpace()
  const p = configureAuto(createProject('grow'), true)
  const first = await runAuto(p, update),
    next = applyAuto(p, first)
  const work = { ...next, votes: [vote(next.head, next.versions[1].id, 'none')] }
  const second = await runAuto(work, update)
  assert(second.log!.base.offset - first.log!.base.offset >= 4000)
  const data = portable(work, {})
  assert.equal(data.project.auto, undefined)
  assert.equal(
    importProject({ ...data, project: { ...data.project, auto: work.auto } }, space).list[0].auto,
    undefined,
  )
  const invalid = { ...p, auto: { ...p.auto!, rounds: 5 } }
  assert.throws(() => checkProject(invalid, {}), /自动优化配置/)
})
test('SQLite delivery is durable when author closes the tab, and fresh author writes merge without duplicate revisions', async () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE space(id INTEGER PRIMARY KEY,seq INTEGER,value TEXT)')
  const p = configureAuto(createProject('jump'), true)
  const initial = { ...newSpace(), current: p.id, list: [p] }
  db.prepare('INSERT INTO space VALUES (1,42,?)').run(JSON.stringify(initial))
  const read = () => {
    const row = db.prepare('SELECT * FROM space').get()!
    return { seq: Number(row.seq), space: JSON.parse(String(row.value)) as typeof initial }
  }
  const manager = automatic(db, read, 54000000)
  manager.schedule(initial)
  for (let i = 0; i < 120 && !read().space.list[0].auto?.last; i++) await delay(55)
  const saved = read()
  checkSpace(saved.space)
  assert.equal(saved.seq, 42)
  const job = saved.space.list[0].auto!.last!
  assert.equal(job.mode, 'adopted')
  const match = manager.status([{ id: p.id, ticket: ticket(p) }])[0]
  assert.equal(match.job?.delivery?.result.id, job.id)
  const after = manager.merge({ ...initial, list: [{ ...p, name: '编辑期间的新名字' }] })
  assert.equal(after.list[0].name, '编辑期间的新名字')
  assert.equal(after.list[0].head, saved.space.list[0].head)
  assert.equal(after.list[0].versions.length, 4)
  assert.equal(manager.merge(after).list[0].versions.length, 4)
  manager.close()
  const second = automatic(db, read, 54000000)
  second.schedule(saved.space)
  assert(!ticket(saved.space.list[0]))
  second.close()
  db.close()
})
test('pausing a queued server batch cancels computation without writing a result', async () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE space(id INTEGER PRIMARY KEY,seq INTEGER,value TEXT)')
  const p = configureAuto(createProject('jump'), true)
  const initial = { ...newSpace(), current: p.id, list: [p] }
  const worker = automatic(db, () => ({ seq: 1, space: initial }), 54000000)
  worker.schedule(initial)
  worker.schedule({ ...initial, list: [configureAuto(p, false)] })
  await delay(90)
  assert.equal(worker.status([{ id: p.id, ticket: ticket(p) }]).length, 0)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM automatic_delivery').get()?.n, 0)
  worker.close()
  db.close()
})
