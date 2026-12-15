// Predeclared comparison after two accepted mechanisms. Unchanged drafts are
// retained in all denominators. No test labels enter either search arm.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { assembleInvention } from '../../src/pipeline/bench/inventionProof.ts'
import { assessPool, study } from '../../src/pipeline/evolve.ts'
import { fingerprint } from '../../src/tide/design.ts'
import { withWeave } from '../../src/tide/voyage.ts'
import {
  sampleCourse,
  reserveCourse,
  course,
  observeRule,
  diffCount,
} from '../../src/pipeline/bench/agency.ts'
import { problems, creationVersion, search, recoveryIssues } from '../../src/pipeline/bench/invention.ts'
const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url)))
const initial = read('results/discovery-75b.json')
const prev = read('results/growth-75.json')
const templates = read('control-73.json')
const rescue = process.argv.includes('--rescue')
const arms = rescue ? ['rewrite', 'rescue'] : ['independent', 'feedback']
const run = (s, arm) =>
  arm === 'rescue'
    ? study(s)
    : assessPool(
        s,
        assembleInvention(s.d, search(s.d.voyage, s.no, 'guided', undefined, creationVersion, s.retryOf)),
      )
const rows = []
const smoke = process.argv.includes('--smoke')
const cohort = prev.rows.filter(x => x.extend.accepted)
assert.equal(cohort.length, 33)
const laps = base => Array.from({ length: 12 }, (_, i) => base + i)
const describe = r => ({
  no: r.no,
  gate: r.gate,
  reason: r.reason,
  ...(r.discovery.plan.retry ? { retry: r.discovery.plan.retry.goal } : {}),
  tried: r.discovery.plan.tried,
})
async function compare(old, v, no, base, previous) {
  const s = {
    no,
    focus: 'depth',
    pin: 'depth',
    invent: true,
    from: 1,
    bench: { core: true },
    locks: [],
    feedback: [],
    studio: { brief: '测试双航规则', original: base, next: 'depth' },
  }
  const exclude = [old.original.id, old.guided.id, fingerprint(base)]
  const decisions = {}
  for (const arm of arms) {
    const first = await run({ ...s, d: base, exclude }, arm)
    const passed = first.gate === 'ready'
    const held = first.gate === 'keep'
    const d = passed ? first.candidates[first.best].d : base
    const retryOf = held && arm !== 'independent' ? first.no : undefined
    const plan =
      passed || held
        ? {
            ...s,
            d,
            no: no + 1,
            ...(retryOf ? { retryOf } : {}),
            from: passed ? 2 : 1,
            exclude: exclude.concat(
              passed
                ? [fingerprint(d)]
                : first.candidates
                    .slice(1)
                    .filter(c => c.blocked.length)
                    .map(c => fingerprint(c.d)),
            ),
          }
        : undefined
    const second = plan ? await run(plan, arm) : null
    const current = second?.gate === 'ready' ? second.candidates[second.best].d : d
    decisions[arm] = { current, attempts: [describe(first), ...(second ? [describe(second)] : [])] }
  }
  // Use identical, disjoint boards in both arms. Dev, both holds from earlier
  // stages, both new holdouts and the prior audits are all excluded.
  const excludeMaps = sampleCourse(v)
  for (let i = no - 2; i <= no + 1; i++) excludeMaps.push(...reserveCourse(v, i, excludeMaps))
  for (const k of [8300, 9300]) excludeMaps.push(...course(v, laps(k), excludeMaps))
  if (rescue) excludeMaps.push(...course(v, laps(10300), excludeMaps))
  const group = course(v, laps(rescue ? 11300 : 10300), excludeMaps)
  const plain = observeRule(group)
  const before = observeRule(group, v.weave)
  const archives = group.map(x => withWeave(x.sea, v.weave).solutions)
  const row = {
    index: old.index,
    from: previous.id,
    no,
    boards: createHash('sha256')
      .update(JSON.stringify(group.map(x => x.id)))
      .digest('hex'),
    before: before.counts,
    routes: archives.reduce((n, x) => n + x.length, 0),
  }
  for (const arm of arms) {
    const { current, attempts } = decisions[arm]
    const w = current.voyage.weave
    const accepted = fingerprint(current) !== row.from
    const after = accepted ? observeRule(group, w) : before
    let changed = 0
    if (accepted)
      for (const [i, table] of group.entries()) {
        const check = new Map(withWeave(table.sea, w).solutions.map(x => [x.keys, x]))
        for (const old of archives[i]) {
          const a = check.get(old.keys)
          if (
            !a ||
            a.used !== old.used ||
            a.amber !== old.amber ||
            a.jade !== old.jade ||
            a.lanes.join() !== old.lanes.join()
          )
            changed++
        }
      }
    if (arm === 'rescue') assert.equal(changed, 0)
    const failures = accepted ? problems(before, after, plain, true) : []
    if (arm === 'rescue' && accepted) failures.push(...recoveryIssues(before, after, v.weave, w, true))
    row[arm] = {
      id: fingerprint(current),
      rule: w,
      accepted,
      attempts,
      changed,
      gains: diffCount(after.forks, before.forks),
      lost: diffCount(before.forks, after.forks),
      failures,
      ...after.counts,
    }
  }
  return row
}
for (const prior of cohort.slice(0, smoke ? 2 : cohort.length)) {
  const old = initial.rows.find(x => x.index === prior.index)
  const t = templates.find(t => t.index === old.template)
  const [motion, special] = old.base.split('/')
  const v = { ...t.d.voyage, motion, special, seed: old.seed, weave: prior.extend.rule }
  const base = { ...t.d, voyage: v }
  assert.equal(fingerprint(base), prior.extend.id)
  const row = await compare(old, v, prior.no + 1, base, prior.extend)
  rows.push(row)
  console.log(rows.length, old.index, row.before.forks, ...arms.map(k => row[k].forks))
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
  prior: prev.result.prior,
  total: rows.length,
  routes: rows.reduce((n, r) => n + r.routes, 0),
  retries: rows.filter(x => x[arms[1]].attempts.some(a => a.retry)).length,
  ...Object.fromEntries(['before', ...arms].map(m => [m, total(m)])),
}
console.log(result)
if (!smoke) {
  const path = rescue ? 'results/recovery-75.json' : 'results/retry-75.json'
  if (process.argv.includes('--write'))
    writeFileSync(new URL(path, import.meta.url), JSON.stringify({ result, rows }, null, 2) + '\n')
  else assert.deepEqual({ result, rows }, read(path))
}
