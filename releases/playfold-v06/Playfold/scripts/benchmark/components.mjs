// Exploratory attribution on the 12 previously reported new briefs. The test does
// not feed its findings back into prompting, candidate selection or thresholds.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { commissioned, requestFrom, generateLab, proposalInput } from '../../src/pipeline/producer.ts'
import { generateAir, airRevision } from '../../src/pipeline/flightLab.ts'
import { aimFor } from '../../src/pipeline/experience.ts'
import { checkLine } from '../../src/pipeline/check.ts'
import { complete, produce } from '../../src/pipeline/line.ts'
import { assessPool, proposals } from '../../src/pipeline/evolve.ts'
import { evaluate } from '../../src/pipeline/evidence.ts'
import { fingerprint } from '../../src/tide/design.ts'
import { mechanisms } from '../../src/pipeline/bench/mechanisms.ts'
const input = readFileSync(new URL('control-73.json', import.meta.url))
const report = JSON.parse(readFileSync('docs/7.4-comparison.json', 'utf8'))
assert.equal(createHash('sha256').update(input).digest('hex'), report.sourceControl)
const arms = ['archive', 'prototype', 'proposal', 'review', 'full']
const policy = (proposal, review) => (s, progress) => {
  assert(s.bench?.core)
  const plan = proposals({ ...s, bench: { ...s.bench, core: proposal } })
  return assessPool({ ...s, bench: { ...s.bench, core: review } }, plan, progress)
}
const rows = []
for (const [i, c] of JSON.parse(input).entries()) {
  if (i < 18) continue
  const { brief, kind, seed, index } = c
  const ref = report.rows[i]
  assert.equal(ref.id, i + 1)
  const q = requestFrom(brief, { rounds: 4 }, 'auto')
  const lab =
    kind === 'voyage'
      ? undefined
      : kind === 'wind'
        ? await generateAir({ brief, seed, generation: 1, aim: aimFor(brief), intent: airRevision(brief) })
        : await generateLab(proposalInput(brief, seed))
  const first = { ...commissioned(q, lab), studio: true }
  assert.equal(fingerprint(first.d), ref.source)
  function read(d, initial) {
    const m = evaluate(d, index, true, true)
    assert.deepEqual(m.seeds, ref.seeds)
    const cases = m.seeds.map(k => mechanisms(d, k).proven)
    return {
      initial,
      id: fingerprint(d),
      clears: m.clears,
      played: m.played,
      damage: m.damage,
      paths: m.paths,
      distinct: m.distinct,
      cue: m.eye.film.percent,
      decisions: cases[0].filter(k => cases.every(x => x.includes(k))),
    }
  }
  const out = { id: i + 1, kind, archive: read(c.d, c.first) }
  for (const k of arms.slice(1)) {
    const reviewer = k === 'full' ? undefined : policy(k === 'proposal', k === 'review')
    const p = await produce(structuredClone(first), undefined, undefined, reviewer)
    checkLine(p, true)
    assert(complete(p) && !p.issue && !p.job && p.rounds.length === 4)
    const initial = fingerprint(p.versions.at(-1).d)
    assert.equal(initial, ref.initialBuild[1])
    out[k] = read(p.d, initial)
  }
  for (const [key, v] of [
    ['archive', ref.before],
    ['full', ref.after],
  ]) {
    for (const [name, value] of Object.entries(out[key]))
      if (name !== 'initial') assert.deepEqual(value, v[name])
  }
  // With the same first build and earlier policy, the archived output must be reproducible.
  if (c.first === out.prototype.initial) assert.equal(out.prototype.id, c.id)
  rows.push(out)
  console.log(i + 1, kind, ...arms.map(k => out[k].id))
}
const summary = {}
for (const k of arms) {
  const sum = f => rows.reduce((n, r) => n + Number(f(r[k], r)), 0)
  summary[k] = {
    changedFromArchive: sum((x, r) => x.id !== r.archive.id),
    changedFromFull: sum((x, r) => x.id !== r.full.id),
    clears: sum(x => x.clears),
    played: sum(x => x.played),
    damage: sum(x => x.damage),
    paths: sum(x => x.paths),
    distinct: sum(x => x.distinct),
    calibration: Number((sum(x => x.cue) / rows.length).toFixed(2)),
    added: sum((x, r) => x.decisions.some(k => !r.archive.decisions.includes(k))),
    lost: sum((x, r) => r.archive.decisions.some(k => !x.decisions.includes(k))),
  }
}
console.table(summary)
const dest = 'docs/7.4-components.json'
const output =
  JSON.stringify(
    {
      scope:
        '探索性拆分。重复使用同一批 12 个新项目，不属于新的验证集。除归档终版外均使用新版原型，再将候选生成和评审规则分别切换。四轮均沿用各自真实的前一轮结果。added 和 lost 为相对归档新增或丢失已确认取舍的项目数。没有真人数据。',
      arms: {
        archive: '7.3 冻结终版',
        prototype: '只换原型',
        proposal: '新版原型与候选，原评审',
        review: '新版原型与评审，原候选',
        full: '完整新版',
      },
      summary,
      rows,
    },
    null,
    2,
  ) + '\n'
if (process.argv.includes('--check'))
  assert.equal(readFileSync(dest, 'utf8') === output, true, '组件拆分结果不一致')
else writeFileSync(dest, output)
