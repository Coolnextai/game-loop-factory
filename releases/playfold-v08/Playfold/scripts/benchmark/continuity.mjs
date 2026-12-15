// Prospectively defined checks for sustained creation on completely new seeds.
// Each arm has the same limit on fully assessed candidates. Additional local
// synthesis is reported separately. Use workers only for independent projects.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { stages, evaluate } from './counterfactual.mjs'
import { planning } from '../../src/pipeline/bench/planning.ts'
import { sampleCourse, reserveCourse, course, observeRule, caseId } from '../../src/pipeline/bench/agency.ts'
import { positions } from '../../src/pipeline/bench/positions.ts'
import { switchTest } from '../../src/pipeline/bench/choice.ts'
import { checkDesign } from '../../src/tide/design.ts'
import { voyageKey, withWeave } from '../../src/tide/voyage.ts'
const source = readFileSync(new URL('control-73.json', import.meta.url))
const templates = JSON.parse(source).filter(t => t.kind === 'voyage')
const sha = x => createHash('sha256').update(x).digest()
const smoke = isMainThread ? process.argv.includes('--smoke') : workerData.smoke
const batch = smoke ? 'continuity-smoke' : 'prospective-05'
const file = new URL('results/continuity-75.json', import.meta.url)
const total = smoke ? 3 : 108
const names = ['original', 'random', 'guided', 'cover']

function independent(base, group, before, d) {
  const row = evaluate(base, group, before, d)
  const x = row.rule ? observeRule(group, row.rule) : base
  let tests = 0,
    changed = 0,
    replays = 0,
    oldWins = 0
  for (const [i, { sea, lap, turns }] of group.entries()) {
    const next = row.rule ? withWeave(sea, row.rule) : sea
    assert.deepEqual(
      next.solutions.filter(s => !s.keys.includes('F')),
      sea.solutions,
    )
    oldWins += sea.solutions.length
    if (sea.phase !== 0) continue
    for (const t of turns) {
      const keys = x.witnesses.get(caseId(i, t.route.keys))
      if (!keys) continue
      const effect = switchTest(d, 17, true, { lap, ...keys })
      if (!effect) continue
      tests++
      changed += Number(effect.changed)
      replays += effect.rows.length * 2
    }
  }
  return { ...row, ...positions(group, x), oldWins, tests, changedLead: changed, replays }
}
async function experiment(i) {
  const t = templates[i % templates.length]
  const seed = sha('playfold-7.5/' + batch + '/' + i).readUInt32LE()
  const v = {
    ...t.d.voyage,
    seed,
    motion: ['mirror', 'delay', 'relay'][i % 3],
    special: ['exchange', 'pivot', 'fold'][Math.floor(i / 3) % 3],
  }
  const d = { ...t.d, voyage: v },
    no = 1 + (i % 6)
  checkDesign(d)
  const dev = sampleCourse(v),
    exclude = [...dev]
  for (let k = 0; k < 3; k++) exclude.push(...reserveCourse(v, no + k, exclude))
  const arms = {}
  for (const name of names.slice(1)) arms[name] = await stages(d, no, name, dev)
  assert.deepEqual(arms.cover.attempts[0], arms.guided.attempts[0])
  const group = course(
    v,
    Array.from({ length: 12 }, (_, i) => 13300 + i),
    exclude,
  )
  assert.equal(new Set(exclude.concat(group).map(t => t.id)).size, exclude.length + group.length)
  const base = observeRule(group),
    before = planning(group)
  const row = {
    index: i,
    no,
    seed,
    template: t.index,
    base: voyageKey(v),
    boards: sha(JSON.stringify(group.map(x => x.id))).toString('hex'),
    runs: Object.fromEntries(names.slice(1).map(m => [m, arms[m].attempts])),
  }
  for (const name of names) row[name] = independent(base, group, before, arms[name]?.raw || d)
  return row
}
function report(rows) {
  assert.equal(rows.length, total)
  assert.equal(new Set(rows.map(x => x.seed)).size, total)
  const metrics = [
    'boards',
    'forks',
    'early',
    'flexible',
    'safe',
    'slips',
    'traps',
    'decisions',
    'priced',
    'tasks',
    'one',
    'two',
    'full',
    'needsPlan',
    'gained',
    'requiresPlanning',
    'lost',
    'lostOne',
    'gainedOne',
    'executions',
    'states',
    'distinctForks',
    'deep',
    'oldWins',
    'tests',
    'changedLead',
    'replays',
  ]
  const sum = (m, k) => rows.reduce((n, r) => n + r[m][k], 0)
  function summary(m) {
    return {
      changed: rows.filter(r => r[m].rule).length,
      failed: rows.filter(x => x[m].failures.length).length,
      improved: rows.filter(x => x[m].forks > x.original.forks).length,
      rounds: rows.reduce((n, r) => n + (r.runs[m]?.length || 0), 0),
      ...Object.fromEntries(metrics.map(k => [k, sum(m, k)])),
      chance: Math.round(sum(m, 'chance') / total),
    }
  }
  function contrast(name, ref, key) {
    const values = rows.map(r => r[name][key] - r[ref][key])
    let state = 733075
    const draw = () => {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0
      return Math.floor((state * total) / 4294967296)
    }
    const sample = Array.from({ length: 5000 }, () => values.reduce(n => n + values[draw()], 0) / total).sort(
      (a, b) => a - b,
    )
    const round = x => Math.round(x * 100) / 100
    return {
      diff: sum(name, key) - sum(ref, key),
      wins: values.filter(x => x > 0).length,
      losses: values.filter(x => x < 0).length,
      mean: round(values.reduce((x, y) => x + y, 0) / total),
      interval: [round(sample[125]), round(sample[4874])],
    }
  }
  const paired = ['forks', 'distinctForks', 'deep', 'full', 'safe', 'requiresPlanning', 'lostOne']
  const pair = (name, ref) => Object.fromEntries(paired.map(k => [k, contrast(name, ref, k)]))
  return {
    batch,
    total,
    source: sha(source).toString('hex'),
    ...Object.fromEntries(names.map(k => [k, summary(k)])),
    comparisons: {
      guidedBase: pair('guided', 'original'),
      coverBase: pair('cover', 'original'),
      guidedRandom: pair('guided', 'random'),
      coverRandom: pair('cover', 'random'),
      coverGuided: pair('cover', 'guided'),
    },
  }
}
if (!isMainThread) {
  for (let i = workerData.first; i < total; i += workerData.slots) parentPort.postMessage(await experiment(i))
} else {
  const slots = smoke ? 2 : 3
  const rows = []
  await Promise.all(
    Array.from(
      { length: slots },
      (_, first) =>
        new Promise((ok, reject) => {
          const worker = new Worker(new URL(import.meta.url), { workerData: { first, slots, smoke } })
          worker.on('message', row => {
            rows.push(row)
            console.log(rows.length, '/', total, '#', row.index, ...names.map(n => row[n].distinctForks))
          })
          worker.on('error', reject)
          worker.on('exit', code => (code ? reject(Error('worker ' + code)) : ok()))
        }),
    ),
  )
  rows.sort((a, b) => a.index - b.index)
  const result = report(rows)
  const data = JSON.stringify({ result, rows }, null, 2) + '\n'
  console.log(JSON.stringify(result, null, 2))
  if (!smoke) {
    if (process.argv.includes('--write')) writeFileSync(file, data)
    else assert.equal(sha(readFileSync(file)).toString('hex'), sha(data).toString('hex'))
  }
}
