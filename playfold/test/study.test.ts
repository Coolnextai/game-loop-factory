import test from 'node:test'
import assert from 'node:assert/strict'
import { acceptReceipt, receipt, type Subjects } from '../src/core/study.ts'
import { createProject, uid, type Vote } from '../src/core/project.ts'
import { RIGHT } from '../src/core/play.ts'

const project = createProject('jump')
const subjects: Subjects = [project.versions[0], project.versions[1]]
const b = subjects[1].id,
  a = subjects[0].id
const vote: Vote = {
  id: uid(),
  at: Date.now(),
  pair: [b, a],
  pick: b,
  comment: '更喜欢二段跳',
  stats: [
    { frame: 246, status: 'playing', progress: 0.1 },
    { frame: 202, status: 'playing', progress: 0 },
  ],
  moments: [
    {
      revision: b,
      point: 88,
      beat: 'spark',
      frame: 30,
      position: '错的地点',
      trace: { seed: 0, inputs: Array(30).fill(RIGHT) },
    },
  ],
}
test('portable votes keep presentation order, rebuild marker locations and avoid sending designer data', () => {
  const payload = receipt(subjects, vote)
  const record = acceptReceipt(payload, subjects, new Set())
  assert(record.external)
  assert.deepEqual(record.pair, [b, a])
  assert.equal(record.pick, b)
  assert.equal(record.moments?.[0].point, 1)
  assert.notEqual(record.moments?.[0].position, '错的地点')
  assert(!JSON.stringify(payload).includes(project.brief))
  assert(!JSON.stringify(payload).includes(project.name))
  assert.equal(acceptReceipt(payload, [subjects[1], subjects[0]], new Set()).pick, b)
  assert.throws(() => acceptReceipt(payload, subjects, new Set([vote.id])), /已.*导入/)
})
test('foreign builds, mismatched versions and malformed replays never add votes', () => {
  const payload = receipt(subjects, vote)
  assert.throws(() => acceptReceipt({ ...payload, engine: 'future' }, subjects, new Set()))
  assert.throws(() => acceptReceipt(payload, [subjects[0], project.versions[2]], new Set()))
  assert.throws(() => acceptReceipt({ ...payload, fingerprints: ['0', '1'] }, subjects, new Set()))
  for (const m of [
    { frame: 29 },
    { beat: 'bad' },
    { trace: { seed: 3, inputs: [1] } },
    { trace: { seed: 0, inputs: Array(30).fill(33) } },
  ]) {
    const bad = { ...vote, moments: [{ ...vote.moments![0], ...m }] }
    assert.throws(() => acceptReceipt({ ...payload, vote: bad }, subjects, new Set()))
  }
  assert.throws(() => acceptReceipt({ ...payload, vote: { ...vote, stats: [] } }, subjects, new Set()))
  const quit = acceptReceipt(
    receipt(subjects, { ...vote, pick: 'exit', moments: [], stats: [] }),
    subjects,
    new Set(),
  )
  assert.equal(quit.comment, '')
  assert.equal(quit.pick, 'exit')
})
