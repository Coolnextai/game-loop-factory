// Follow-up on the frozen cohort, after one successful invention.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { study, assessPool } from '../../src/pipeline/evolve.ts'
import { checkDesign, fingerprint } from '../../src/tide/design.ts'
import { withWeave, voyageKey } from '../../src/tide/voyage.ts'
import {
  course,
  observeRule,
  sampleCourse,
  reserveCourse,
  diffCount,
} from '../../src/pipeline/bench/agency.ts'
import { problems, search } from '../../src/pipeline/bench/invention.ts'
import { assembleInvention } from '../../src/pipeline/bench/inventionProof.ts'

const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url)))
const prev = read('results/discovery-75b.json')
const templates = read('control-73.json')
const methods = ['replace', 'extend']
const file = new URL('results/growth-75.json', import.meta.url)
const smoke = process.argv.includes('--smoke')
const source = prev.rows.filter(t => t.guided.accepted)
assert.equal(source.length, 49)
const rows = []
for (const prior of source.slice(0, smoke ? 2 : source.length)) {
  const t = templates.find(x => x.index === prior.template)
  const [motion, special] = prior.base.split('/')
  const raw = { ...t.d.voyage, motion, special, seed: prior.seed }
  assert.equal(voyageKey(raw), prior.base)
  const v = { ...raw, weave: prior.guided.rule }
  const d = { ...t.d, voyage: v }
  checkDesign(d)
  assert.equal(fingerprint(d), prior.guided.id)
  const no = prior.no + 1
  const s = {
    d,
    no,
    focus: 'depth',
    pin: 'depth',
    invent: true,
    from: 1,
    bench: { core: true },
    locks: [],
    feedback: [],
    studio: { brief: '测试双航规则', original: d, next: 'depth' },
  }
  const rounds = {
    extend: await study(s),
    replace: await assessPool(s, assembleInvention(d, search(v, no, 'replace'))),
  }
  const exclude = sampleCourse(v)
  for (const i of [prior.no, no]) exclude.push(...reserveCourse(v, i, exclude))
  const laps = base => Array.from({ length: 12 }, (_, i) => base + i)
  exclude.push(...course(v, laps(8300), exclude))
  const group = course(v, laps(9300), exclude)
  const boards = createHash('sha256')
    .update(JSON.stringify(group.map(x => x.id)))
    .digest('hex')
  const plain = observeRule(group),
    before = observeRule(group, v.weave)
  const archives = group.map(t => withWeave(t.sea, v.weave).solutions)
  const row = {
    index: prior.index,
    from: fingerprint(d),
    no,
    boards,
    before: before.counts,
    routes: archives.reduce((n, x) => n + x.length, 0),
  }
  for (const m of methods) {
    const r = rounds[m]
    assert.equal(r.discovery.plan.tried, prev.result.budget)
    const accepted = r.gate === 'ready'
    const current = accepted ? r.candidates[r.best].d : d
    const w = current.voyage.weave
    if (accepted) {
      assert.ok(!r.bench.veto.length && !r.discovery.audit.veto.length && !r.broken)
      if (m === 'extend') assert.ok(w.otherwise)
    }
    const after = accepted ? observeRule(group, w) : before
    let changed = 0
    if (accepted)
      for (const [i, table] of group.entries()) {
        const check = new Map(withWeave(table.sea, w).solutions.map(x => [x.keys, x]))
        for (const old of archives[i]) {
          const path = check.get(old.keys)
          if (
            !path ||
            path.used !== old.used ||
            path.amber !== old.amber ||
            path.jade !== old.jade ||
            path.lanes.join() !== old.lanes.join()
          )
            changed++
        }
      }
    if (m === 'extend') assert.equal(changed, 0)
    row[m] = {
      id: fingerprint(current),
      gate: r.gate,
      reason: r.reason,
      accepted,
      rule: w,
      changed,
      gains: diffCount(after.forks, before.forks),
      lost: diffCount(before.forks, after.forks),
      failures: accepted ? problems(before, after, plain, true) : [],
      ...after.counts,
    }
  }
  rows.push(row)
  console.log(rows.length, prior.index, ...['before', ...methods].map(m => row[m].forks))
}
function total(m) {
  const group = rows.map(x => x[m])
  const sum = k => group.reduce((n, x) => n + (x[k] || 0), 0)
  return {
    accepted: group.filter(x => x.accepted).length,
    auditPassed: group.filter(x => x.accepted && !x.failures.length).length,
    improved: rows.filter(r => r[m].forks > r.before.forks).length,
    ...Object.fromEntries(
      [
        'boards',
        'early',
        'forks',
        'gains',
        'lost',
        'changed',
        'safe',
        'slips',
        'flexible',
        'traps',
        'decisions',
        'priced',
      ].map(k => [k, sum(k)]),
    ),
    chance: Math.round(sum('chance') / group.length),
  }
}
const result = {
  prior: prev.result.batch,
  total: rows.length,
  routes: rows.reduce((n, r) => n + r.routes, 0),
  budget: prev.result.budget,
  ...Object.fromEntries(['before', ...methods].map(m => [m, total(m)])),
}
console.log(result)
if (!smoke) {
  if (process.argv.includes('--write')) writeFileSync(file, JSON.stringify({ result, rows }, null, 2) + '\n')
  else assert.deepEqual({ result, rows }, read('results/growth-75.json'))
}
