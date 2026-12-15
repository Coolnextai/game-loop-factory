// Independent third cohort. Both arms use the same number of full candidate
// slots per round. Prefix rewards requested here are never part of the search.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { stages, evaluate } from './counterfactual.mjs'
import { planning } from '../../src/pipeline/bench/planning.ts'
import { sampleCourse, reserveCourse, course, observeRule } from '../../src/pipeline/bench/agency.ts'
import { stressCourse } from '../../src/pipeline/bench/stress.ts'
import { checkDesign } from '../../src/tide/design.ts'
import { voyageKey } from '../../src/tide/voyage.ts'

const source = readFileSync(new URL('control-73.json', import.meta.url))
const templates = JSON.parse(source).filter(t => t.kind === 'voyage')
const sha = x => createHash('sha256').update(x).digest()
const smoke = process.argv.includes('--smoke')
const batch = smoke ? 'transfer-smoke' : 'prospective-03'
const file = new URL('results/transfer-75.json', import.meta.url)
const total = smoke ? 2 : 54
const rows = []
for (let i = 0; i < total; i++) {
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
  const sample = sampleCourse(v),
    exclude = [...sample],
    panels = []
  for (let k = 0; k < 3; k++) {
    exclude.push(...reserveCourse(v, no + k, exclude))
    const panel = stressCourse(v, no + k, exclude)
    exclude.push(...panel)
    panels.push(panel)
  }
  const guided = await stages(d, no, 'guided', sample, panels)
  const random = await stages(d, no, 'random', sample, panels)
  const group = course(
    v,
    Array.from({ length: 12 }, (_, i) => 12300 + i),
    exclude,
  )
  assert.equal(new Set(exclude.concat(group).map(t => t.id)).size, exclude.length + group.length)
  const base = observeRule(group),
    before = planning(group)
  const run = current => evaluate(base, group, before, current)
  const row = {
    index: i,
    no,
    seed,
    template: t.index,
    base: voyageKey(v),
    boards: sha(JSON.stringify(group.map(x => x.id))).toString('hex'),
    runs: { guided: guided.attempts, random: random.attempts },
    original: run(d),
    random: run(random.raw),
    guided: run(guided.raw),
    strictRandom: run(random.safer),
    strict: run(guided.safer),
  }
  rows.push(row)
  console.log(
    i + 1,
    '/',
    total,
    ...['original', 'random', 'guided', 'strictRandom', 'strict'].map(k => row[k].forks),
  )
}
const names = ['original', 'random', 'guided', 'strictRandom', 'strict']
const sum = (m, k) => rows.reduce((n, r) => n + r[m][k], 0)
function summary(m) {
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
  ]
  return {
    changed: rows.filter(x => x[m].rule).length,
    failed: rows.filter(x => x[m].failures.length).length,
    improved: rows.filter(x => x[m].forks > x.original.forks).length,
    stage: [1, 2, 3].map(
      n =>
        rows.filter(x => {
          const w = x[m].rule
          return (w?.reef ? 3 : w?.otherwise ? 2 : w ? 1 : 0) === n
        }).length,
    ),
    ...Object.fromEntries(metrics.map(k => [k, sum(m, k)])),
    chance: Math.round(sum(m, 'chance') / total),
  }
}
const result = {
  batch,
  total,
  source: sha(source).toString('hex'),
  ...Object.fromEntries(names.map(m => [m, summary(m)])),
}
const data = JSON.stringify({ result, rows }, null, 2) + '\n'
console.log(JSON.stringify(result, null, 2))
if (!smoke) {
  if (process.argv.includes('--write')) writeFileSync(file, data)
  else assert.equal(sha(readFileSync(file)).toString('hex'), sha(data).toString('hex'))
}
