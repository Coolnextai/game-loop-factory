// Frozen 7.3 builds are evaluated with precisely the same engine and audit
// schedules as the new auto runs. No baseline answers enter commissioning.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { commissioned, requestFrom, generateLab, proposalInput } from '../../src/pipeline/producer.ts'
import { generateAir, airRevision } from '../../src/pipeline/flightLab.ts'
import { aimFor } from '../../src/pipeline/experience.ts'
import { checkLine } from '../../src/pipeline/check.ts'
import { complete, produce } from '../../src/pipeline/line.ts'
import { evaluate, seedsFor } from '../../src/pipeline/evidence.ts'
import { compareRuns } from '../../src/pipeline/paired.ts'
import { fingerprint, checkDesign } from '../../src/tide/design.ts'
import { mechanisms, checks, changes, coreProtocol } from '../../src/pipeline/bench/mechanisms.ts'
import { machine } from '../../src/pipeline/bench/gate.ts'
import { switchTest } from '../../src/pipeline/bench/choice.ts'

const frozen = readFileSync(new URL('control-73.json', import.meta.url))
const sha = createHash('sha256').update(frozen).digest('hex')
assert.equal(sha, '7c1b44db3daabf75a134e205e327d236cb59dcc193abba3e8523cf618ec7b678')
const cases = JSON.parse(frozen)
const used = new Set([0, 1, 2, 3, 4].flatMap(n => [...seedsFor(n, true), ...seedsFor(n, false)]))
function read(d, m, rounds) {
  const machineReport = machine(d)
  const rows = m.seeds.map(seed => mechanisms(d, seed).proven)
  const stable = rows[0].filter(id => rows.every(r => r.includes(id)))
  const x = switchTest(d, m.seeds[0], true)
  return {
    id: fingerprint(d),
    clears: m.clears,
    played: m.played,
    paths: m.paths,
    endings: m.endings.length,
    distinct: m.distinct,
    novice: m.novice,
    spam: m.spam,
    falls: m.falls,
    damage: m.damage,
    starts: m.starts,
    returned: m.returned,
    deliveries: m.delivered,
    fulfilled: m.fulfilled,
    contracts: m.signed,
    frames: m.sample.filter(x => x.actor !== 'spam').reduce((s, x) => s + x.time, 0),
    medianFrames: m.median,
    decisions: stable,
    ...(x ? { choice: { chart: x.chart, keys: x.keys, winners: x.rows.map(t => t.winner) } } : {}),
    cue: m.eye.referenceOnly ? null : m.eye.film.percent,
    cuesRouted: machineReport.routed === machineReport.events && !machineReport.audio.length,
    deterministic: machineReport.replay,
    replayTotal: machineReport.attempts,
    repeatable: !!machineReport.replica,
    accepted: rounds.filter(r => r.accepted === true).length,
    candidates: rounds.reduce((s, r) => s + r.candidates, 0),
    standardRuns: rounds.reduce((s, r) => s + r.tests, 0),
  }
}
const selection = process.argv.includes('--selection') ? await import('./selection.mjs') : null
const decisions = []
const rows = []
for (const [i, control] of cases.entries()) {
  const { brief, kind, seed, index } = control
  checkDesign(control.d)
  assert.equal(fingerprint(control.d), control.id)
  const q = requestFrom(brief, { rounds: 4 }, 'auto')
  const lab =
    kind === 'voyage'
      ? undefined
      : kind === 'wind'
        ? await generateAir({ brief, seed, generation: 1, aim: aimFor(brief), intent: airRevision(brief) })
        : await generateLab(proposalInput(brief, seed))
  const first = { ...commissioned(q, lab), studio: true }
  assert.equal(fingerprint(first.d), control.source)
  const p = await produce(first)
  checkLine(p, true)
  assert(complete(p) && !p.job && !p.issue)
  assert.equal(p.rounds.length, control.rounds.length)
  assert(
    p.rounds.every(
      r => r.bench?.core?.version === coreProtocol && (r.accepted === r.from || !r.bench.veto.length),
    ),
  )
  const a = evaluate(control.d, index, true, true),
    b = evaluate(p.d, index, true, true)
  assert.deepEqual(a.seeds, b.seeds)
  assert(!a.seeds.some(s => used.has(s)))
  for (const [key, val] of Object.entries(control.audit))
    assert.equal(a[key], val, 'baseline mismatch ' + i + ' ' + key)
  const pair = compareRuns(a, b)
  const before = read(control.d, a, control.rounds)
  const after = read(
    p.d,
    b,
    p.rounds.map(r => ({ accepted: r.accepted > r.from, candidates: r.candidates.length, tests: r.tests })),
  )
  const row = {
    id: i + 1,
    kind,
    brief,
    generationSeed: seed,
    source: control.source,
    audit: index,
    seeds: pair.seeds,
    initialBuild: [control.first, fingerprint(p.versions.at(-1).d)],
    before,
    after,
    decisions: changes(before.decisions, after.decisions),
    lost: pair.lost,
    gained: pair.gained,
    worse: pair.worse,
    better: pair.better,
    rounds: p.rounds
      .slice()
      .reverse()
      .map(r => ({
        focus: r.focus,
        gate: r.gate,
        chosen: r.candidates[r.best].name,
        accepted: r.accepted > r.from,
        reason: r.reason,
        gains: r.bench.core.gained,
        regressions: r.bench.core.lost,
        screened: r.candidates
          .slice(1)
          .filter(c => c.blocked.some(t => /未复现已验证|初筛已有通关|偏离本轮/.test(t))).length,
      })),
  }
  rows.push(row)
  if (selection) decisions.push(...(await selection.assess(p, row)))
  console.log(
    row.id,
    kind,
    after.clears + '/' + after.played,
    'lost',
    row.lost,
    'damage',
    before.damage,
    after.damage,
    'decisions',
    row.decisions,
  )
}
function summarize(items) {
  const sum = f => items.reduce((a, b) => a + Number(f(b)), 0)
  function stats(key) {
    const values = items.map(x => x[key])
    const total = k => sum(x => x[key][k])
    return {
      ...Object.fromEntries(
        Object.keys(values[0])
          .filter(
            k => ['number', 'boolean'].includes(typeof values[0][k]) && k !== 'medianFrames' && k !== 'cue',
          )
          .map(k => [k, total(k)]),
      ),
      perMinute: Number(((3600 * total('damage')) / total('frames')).toFixed(3)),
      calibration: values.some(x => x.cue == null) ? null : Number((total('cue') / items.length).toFixed(2)),
      stable: Object.fromEntries(
        Object.keys(checks).map(id => [id, values.filter(x => x.decisions.includes(id)).length]),
      ),
    }
  }
  const delta = k => ({
    more: sum(x => x.after[k] > x.before[k]),
    same: sum(x => x.after[k] === x.before[k]),
    less: sum(x => x.after[k] < x.before[k]),
  })
  return {
    projects: items.length,
    changed: sum(x => x.before.id !== x.after.id),
    before: stats('before'),
    after: stats('after'),
    gained: sum(x => x.gained),
    lost: sum(x => x.lost),
    projectsGainedChoices: sum(x => x.decisions.gained.length > 0),
    projectsLostChoices: sum(x => x.decisions.lost.length > 0),
    damage: delta('damage'),
    paths: delta('paths'),
    distinct: delta('distinct'),
    endings: delta('endings'),
    calibration: delta('cue'),
    medianFrames: delta('medianFrames'),
    additionalScreens: sum(x => x.rounds.reduce((s, r) => s + r.screened, 0)),
  }
}
const summary = {
  development: summarize(rows.slice(0, 18)),
  fresh: summarize(rows.slice(18)),
  all: summarize(rows),
}
const out =
  JSON.stringify(
    {
      protocol: coreProtocol,
      sourceControl: sha,
      players: 0,
      scope:
        '7.3 冻结终版与 7.4 重新制作。18 条已见，12 条事先封存。相同创意与初始设计、四轮上限、相同场景与操作策略。新旧两端均由当前引擎复算。场景间策略会自适应，非逐帧固定输入。每项目的决策只在六个场景全部复现后计入。标准脚本数不含新增机制测试。',
      summary,
      rows,
    },
    null,
    2,
  ) + '\n'
const file = 'docs/7.4-comparison.json'
if (process.argv.includes('--check'))
  assert.equal(readFileSync(file, 'utf8') === out, true, '与保存的报告不一致')
else writeFileSync(file, out)
console.log(JSON.stringify(summary))
// Only aggregate observations ship to the web client.
const snapshot = 'src/pipeline/bench/comparison.json'
const digest = JSON.stringify(summary, null, 2) + '\n'
if (process.argv.includes('--check'))
  assert.equal(readFileSync(snapshot, 'utf8') === digest, true, '创作台摘要与报告不一致')
else writeFileSync(snapshot, digest)
if (selection) selection.report(decisions, sha)
