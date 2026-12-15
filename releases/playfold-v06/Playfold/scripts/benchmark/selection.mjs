// Matched one-step decisions. The preceding 7.4 trajectory and exact ordered
// candidate pool stay fixed. Neither policy may regenerate or repair a design.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { assessPool } from '../../src/pipeline/evolve.ts'
import { contractOf } from '../../src/pipeline/contract.ts'
import { evaluate, seedsFor } from '../../src/pipeline/evidence.ts'
import { compareRuns } from '../../src/pipeline/paired.ts'
import { fingerprint } from '../../src/tide/design.ts'
import { auditChoices } from '../../src/pipeline/bench/mechanisms.ts'

const selections = r => (r.gate === 'ready' ? r.best : 0)
const states = r => r.candidates.map(c => [fingerprint(c.d), c.blocked, c.benefit])
function read(m) {
  const frames = m.sample.filter(x => x.actor !== 'spam').reduce((n, x) => n + x.time, 0)
  return {
    clears: m.clears,
    played: m.played,
    paths: m.paths,
    distinct: m.distinct,
    damage: m.damage,
    returned: m.returned,
    frames,
    cue: m.eye.film.percent,
  }
}
export async function assess(p, row) {
  const records = []
  for (const r of [...p.rounds].reverse()) {
    const choices = r.candidates.map(({ name, why, d }) => ({ name, why, d }))
    const pool = { choices, interest: r.focus, agenda: r.agenda, origin: r.origin, diagnosis: r.diagnosis }
    const judge = core =>
      assessPool(
        {
          no: r.no,
          d: choices[0].d,
          from: r.from,
          locks: p.locks,
          feedback: [],
          focus: r.focus,
          rank: p.order.rank,
          aim: contractOf(p)?.aim,
          studio: { original: p.order.design, brief: p.q.brief, next: r.focus },
          bench: { core, prior: r.bench.prior, media: p.media, sight: r.bench.sight },
        },
        pool,
      )
    const v = await judge(true)
    assert.deepEqual(states(v), states(r), 'Reconstructed review differs at ' + row.id + '/' + r.no)
    assert.deepEqual([v.best, v.gate, v.bench], [r.best, r.gate, r.bench])
    assert.equal(r.accepted > r.from, v.gate === 'ready')
    const u = await judge(false)
    assert.deepEqual(
      u.candidates.map(x => fingerprint(x.d)),
      v.candidates.map(x => fingerprint(x.d)),
    )
    const a = choices[selections(u)].d,
      b = choices[selections(v)].d
    const id = 74000 + 10 * row.id + r.no
    const seeds = seedsFor(id, true)
    const seen = [...row.seeds, ...r.check[0].seeds, ...r.candidates[0].sample.seeds]
    assert(!seeds.some(s => seen.includes(s)))
    const changed = selections(u) !== selections(v)
    const before = evaluate(a, id, true, true),
      after = changed ? evaluate(b, id, true, true) : before
    const pair = compareRuns(before, after)
    const diff = changed ? auditChoices(a, b, seeds) : { gained: [], lost: [] }
    records.push({
      project: row.id,
      kind: row.kind,
      round: r.no,
      focus: r.focus,
      pool: choices.map(x => fingerprint(x.d)),
      changed,
      seeds,
      previous: { index: selections(u), gate: u.gate, ...read(before) },
      current: { index: selections(v), gate: v.gate, ...read(after) },
      gained: pair.gained,
      lost: pair.lost,
      decisions: { gained: diff.gained, lost: diff.lost },
    })
  }
  return records
}
function group(items) {
  const sum = fn => items.reduce((n, x) => n + Number(fn(x)), 0)
  function totals(k) {
    const total = key => sum(x => x[k][key])
    return {
      clears: total('clears'),
      played: total('played'),
      damage: total('damage'),
      perMinute: Number(((3600 * total('damage')) / total('frames')).toFixed(3)),
      paths: total('paths'),
      distinct: total('distinct'),
      returned: total('returned'),
      calibration: Number((total('cue') / items.length).toFixed(2)),
    }
  }
  return {
    rounds: items.length,
    designs: sum(x => x.pool.length),
    different: sum(x => x.changed),
    projectsChanged: new Set(items.filter(x => x.changed).map(x => x.project)).size,
    previous: totals('previous'),
    current: totals('current'),
    gained: sum(x => x.gained),
    lost: sum(x => x.lost),
    moreDecisions: sum(x => !!x.decisions.gained.length),
    fewerDecisions: sum(x => !!x.decisions.lost.length),
    moreDamage: sum(x => x.current.damage > x.previous.damage),
    lessDamage: sum(x => x.current.damage < x.previous.damage),
    moreStrategies: sum(x => x.current.distinct > x.previous.distinct),
    lessStrategies: sum(x => x.current.distinct < x.previous.distinct),
  }
}
export function report(rows, sha) {
  assert.equal(rows.length, 120)
  assert.equal(new Set(rows.flatMap(x => x.seeds)).size, rows.length * 6)
  const summary = {
    fresh: group(rows.filter(x => x.project > 18)),
    development: group(rows.filter(x => x.project <= 18)),
    all: group(rows),
  }
  const out =
    JSON.stringify(
      {
        sourceControl: sha,
        players: 0,
        scope:
          '固定 7.4 每一轮的起点、目标、候选顺序与设计，只切换新增评审规则。先验证能复现原选择，再用另一组独立场景比较各自选中的版本。未采纳时保留当轮起点。同项目各轮相关，按轮求和，仅作单步决策诊断，不代表独立项目或最终成品。',
        summary,
        rows,
      },
      null,
      2,
    ) + '\n'
  const dest = 'docs/7.4-selection.json'
  if (process.argv.includes('--check'))
    assert.equal(readFileSync(dest, 'utf8') === out, true, '同候选复审结果发生变化')
  else writeFileSync(dest, out)
  const digest = JSON.stringify(summary, null, 2) + '\n'
  const snapshot = 'src/pipeline/bench/selection.json'
  if (process.argv.includes('--check'))
    assert.equal(readFileSync(snapshot, 'utf8') === digest, true, '同候选复审摘要与报告不一致')
  else writeFileSync(snapshot, digest)
  console.log('selection', JSON.stringify(summary))
}
