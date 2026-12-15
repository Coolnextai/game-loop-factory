// Frozen prospective test of the production policy. This file never runs in the studio.
// All proposals, holds and audit seeds are deterministic. The audit must run last.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { study, assessPool } from '../../src/pipeline/evolve.ts'
import { evaluate } from '../../src/pipeline/evidence.ts'
import { checkDesign, fingerprint } from '../../src/tide/design.ts'
import { withWeave, payout, voyageKey } from '../../src/tide/voyage.ts'
import { weaveKey } from '../../src/tide/weave.ts'
import { course, sampleCourse, reserveCourse, observeRule } from '../../src/pipeline/bench/agency.ts'
import {
  search,
  problems,
  firstVersion,
  creationVersion,
  generations,
  generationSize,
} from '../../src/pipeline/bench/invention.ts'
import { assembleInvention } from '../../src/pipeline/bench/inventionProof.ts'

const source = readFileSync(new URL('control-73.json', import.meta.url))
const templates = JSON.parse(source).filter(t => t.kind === 'voyage')
const sha = x => createHash('sha256').update(x).digest()
const quick = process.argv.includes('--smoke')
const legacy = process.argv.includes('--first')
const revision = legacy ? firstVersion : creationVersion
const batch = quick ? 'smoke' : legacy ? 'prospective-01' : 'prospective-02'
const total = quick ? 2 : 54
const methods = ['guided', 'random', 'one', ...(legacy ? [] : ['previous'])]
const file = new URL(legacy ? 'results/discovery-75.json' : 'results/discovery-75b.json', import.meta.url)
const summaryFile = new URL(
  legacy ? '../../src/pipeline/bench/discovery75.json' : '../../src/pipeline/bench/discovery75b.json',
  import.meta.url,
)
const rows = []
function build(i) {
  const template = templates[i % templates.length]
  const seed = sha('playfold-7.5/' + batch + '/' + i).readUInt32LE()
  const voyage = {
    ...template.d.voyage,
    seed,
    motion: ['mirror', 'delay', 'relay'][i % 3],
    special: ['exchange', 'pivot', 'fold'][Math.floor(i / 3) % 3],
  }
  const d = { ...template.d, voyage }
  checkDesign(d)
  return { d, template: template.index }
}
// Stricter secondary endpoint, excluded from ranking. Two or more identical
// subsequent actions, with distinct rewards. Independent implementation.
function foresight(group, w) {
  let doors = 0
  for (const x of group) {
    const sea = w ? withWeave(x.sea, w) : x.sea
    const seen = new Set()
    const paths = new Map(sea.solutions.map(p => [p.keys, payout(p)]))
    for (const [route, outcome] of paths)
      for (let i = 1; i <= route.length - 3; i++) {
        const start = route.slice(0, i),
          end = route.slice(i + 1)
        if (start.includes('F') || end.includes('F') || seen.has(start)) continue
        for (const key of '<>JKF') {
          const alt = paths.get(start + key + end)
          if (alt && alt !== outcome) seen.add(start)
        }
      }
    doors += seen.size
  }
  return doors
}
function outside(base, group, original, round, d, method) {
  const accepted = round?.gate === 'ready'
  const current = accepted ? round.candidates[round.best].d : base
  const w = current.voyage.weave
  const x = w ? observeRule(group, w) : original
  const game = accepted ? evaluate(current, d.n, true) : d.metrics
  const failures = w ? problems(original, x, original, true) : []
  const without = w && !(w.left === 'stay' && w.right === 'stay') ? { ...w, tide: 'calm' } : undefined
  const initial = round?.discovery.plan.cycles[0].champion
  const first = method === 'guided' ? observeRule(group, initial).counts.forks : undefined
  return {
    accepted,
    gate: round?.gate || 'base',
    candidate: round?.best ? weaveKey(round.candidates[round.best].d.voyage.weave) : null,
    ...(round && !accepted ? { reason: round.reason } : {}),
    ...(w ? { rule: w } : {}),
    ...(first !== undefined
      ? { first, raw: observeRule(group, round.discovery.plan.finalists[0].w).counts.forks }
      : {}),
    id: fingerprint(current),
    ...x.counts,
    deep: foresight(group, w),
    withoutTide: without ? observeRule(group, without).counts.forks : original.counts.forks,
    failures,
    clears: game.clears,
    played: game.played,
    damage: game.damage,
    paths: game.paths,
    distinct: game.distinct,
    spam: game.spam,
  }
}
for (let i = 0; i < total; i++) {
  const { d, template } = build(i)
  const v = d.voyage
  const no = 1 + (i % 6)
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
  const rounds = {}
  if (!legacy) rounds.guided = await study(s)
  const previous = search(v, no, 'guided', undefined, firstVersion)
  rounds[legacy ? 'guided' : 'previous'] = await assessPool(s, assembleInvention(d, previous))
  const random = search(v, no, 'random', undefined, revision)
  const one = search(v, no, 'unguided', undefined, revision)
  one.finalists = one.finalists.slice(0, 1)
  for (const [method, plan] of Object.entries({ random, one }))
    rounds[method] = await assessPool(s, assembleInvention(d, plan))
  for (const r of Object.values(rounds)) {
    assert.ok(!r.best || r.discovery.audit)
    assert.equal(r.discovery.plan.tried, generations * generationSize)
    if (r.gate === 'ready') assert.ok(!r.bench.veto.length && !r.discovery.audit.veto.length && !r.broken)
  }
  // Do not expose any of the following to the generator, ranker, or vetoes.
  const train = sampleCourse(v, legacy)
  const hold = reserveCourse(v, no, train)
  const test = course(
    v,
    Array.from({ length: 12 }, (_, n) => 8300 + n),
    train.concat(hold),
  )
  assert.equal(
    new Set([...train, ...hold, ...test].map(t => t.id)).size,
    train.length + hold.length + test.length,
  )
  const original = observeRule(test)
  const n = 7500 + i
  const metrics = evaluate(d, n, true)
  const row = {
    index: i,
    template,
    seed: v.seed,
    base: voyageKey(v),
    no,
    boards: sha(JSON.stringify(test.map(t => t.id))).toString('hex'),
    original: outside(d, test, original, null, { metrics, n }),
  }
  for (const m of methods) row[m] = outside(d, test, original, rounds[m], { metrics, n }, m)
  rows.push(row)
  console.log(i + 1 + '/' + total, row.base, methods.map(m => row[m].gate + ' ' + row[m].forks).join(' / '))
}
const sum = (m, k) => rows.reduce((n, x) => n + (x[m][k] || 0), 0)
const all = ['original', ...methods]
function summary(m) {
  const metrics = [
    'boards',
    'forks',
    'early',
    'deep',
    'flexible',
    'safe',
    'slips',
    'traps',
    'decisions',
    'priced',
    'clears',
    'played',
    'damage',
    'distinct',
    'paths',
    'spam',
    'withoutTide',
  ]
  return {
    accepted: rows.filter(x => x[m].accepted).length,
    auditPassed: rows.filter(x => x[m].accepted && !x[m].failures.length).length,
    improved: rows.filter(x => x[m].forks > x.original.forks).length,
    ...Object.fromEntries(metrics.map(k => [k, sum(m, k)])),
    chance: Math.round(sum(m, 'chance') / rows.length),
  }
}
// Resample whole paired projects, not individual positions within each map.
function paired(a, b, key = 'forks') {
  let s = 0x750103
  const pick = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return Math.floor((s / 4294967296) * rows.length)
  }
  const delta = rows.map(x => x[a][key] - x[b][key])
  const estimate = Array.from(
    { length: 5000 },
    () => delta.reduce(n => n + delta[pick()], 0) / rows.length,
  ).sort((x, y) => x - y)
  const round = n => Math.round(n * 100) / 100
  return {
    win: delta.filter(x => x > 0).length,
    loss: delta.filter(x => x < 0).length,
    tie: delta.filter(x => x === 0).length,
    mean: round(delta.reduce((n, x) => n + x, 0) / delta.length),
    interval: [round(estimate[125]), round(estimate[4874])],
  }
}
const result = {
  protocol: revision,
  batch,
  templates: sha(source).toString('hex'),
  total,
  budget: generationSize * generations,
  greedy: sum('guided', 'first'),
  evolved: sum('guided', 'raw'),
  ...Object.fromEntries(all.map(m => [m, summary(m)])),
  ...(!legacy
    ? {
        againstPrevious: paired('guided', 'previous'),
        diversity: Object.fromEntries(
          methods.map(m => [
            m,
            Object.fromEntries(
              Object.entries(
                Object.groupBy(
                  rows.filter(x => x[m].accepted),
                  x => x[m].rule.tide,
                ),
              ).map(([k, v]) => [k, v.length]),
            ),
          ]),
        ),
      }
    : {}),
  depth: paired('guided', 'original'),
  draw: paired('guided', 'one'),
  againstRanked: paired('guided', 'random'),
  delayed: paired('guided', 'random', 'deep'),
}
const encode = x => JSON.stringify(x, null, 2) + '\n'
console.log(encode(result))
if (!quick) {
  for (const [url, content] of [
    [file, encode({ result, rows })],
    [summaryFile, encode(result)],
  ]) {
    if (process.argv.includes('--write')) writeFileSync(url, content)
    else assert.equal(sha(readFileSync(url)).toString('hex'), sha(content).toString('hex'), url.pathname)
  }
}
