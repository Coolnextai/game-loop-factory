// Controlled input study. Synthetic traces check the learning path only.
// They never go into a user's project or a human preference report.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { recording } from '../../src/pipeline/evidence.ts'
import { study } from '../../src/pipeline/evolve.ts'
import { feedbackGoal } from '../../src/pipeline/bench/pressure.ts'
import { sampleCourse, reserveCourse, course, observeRule } from '../../src/pipeline/bench/agency.ts'
import { positions } from '../../src/pipeline/bench/positions.ts'
import { planning } from '../../src/pipeline/bench/planning.ts'
import { helmTake } from '../../src/pipeline/bench/inventionProof.ts'
import { fingerprint, checkDesign } from '../../src/tide/design.ts'
import { chart } from '../../src/tide/voyage.ts'
import { witnesses } from '../../src/tide/duel.ts'
import { evaluate } from './counterfactual.mjs'
const file = new URL('results/feedback-75.json', import.meta.url)
const raw = readFileSync(new URL('control-73.json', import.meta.url))
const templates = JSON.parse(raw).filter(t => t.kind === 'voyage')
const sha = value => createHash('sha256').update(value).digest()
const smoke = process.argv.includes('--smoke')
const total = smoke ? 3 : 108,
  batch = smoke ? 'feedback-smoke' : 'prospective-06'
const rows = []
for (let index = 0; index < total; index++) {
  const t = templates[index % templates.length]
  const hash = sha('playfold-7.5/' + batch + '/' + index)
  const seed = hash.readUInt32LE(),
    no = 1 + (index % 6)
  const v = {
    ...t.d.voyage,
    seed,
    motion: ['mirror', 'delay', 'relay'][index % 3],
    special: ['exchange', 'pivot', 'fold'][Math.floor(index / 3) % 3],
  }
  const d = { ...t.d, voyage: v }
  checkDesign(d)
  const opening = chart(v, 0, 0)
  const path = opening.solutions[hash.readUInt32LE(4) % opening.solutions.length].keys
  const take = helmTake(d, { lap: 0, phase: 0 }, path)
  assert.equal(take.game.passages[0].keys, path)
  const feedback = [recording(take.game, take.trace, {}, 'depth', '')]
  const target = feedbackGoal(d, feedback)
  const sample = sampleCourse(v)
  const exclude = sample.concat(reserveCourse(v, no, sample))
  const audit = course(
    v,
    Array.from({ length: 12 }, (_, i) => 14300 + i),
    exclude,
  )
  const base = observeRule(audit),
    before = planning(audit)
  const row = {
    index,
    no,
    seed,
    template: t.index,
    path,
    target: target ?? null,
    boards: sha(JSON.stringify(audit.map(x => x.id))).toString('hex'),
    original: {
      ...positions(audit, base),
      forks: base.counts.forks,
      safe: base.counts.safe,
      full: before.filter(x => x.full).length,
    },
  }
  for (const mode of ['generic', 'focused']) {
    const pressure = mode === 'focused' ? target : undefined
    const r = await study({
      d,
      no,
      focus: 'depth',
      pin: 'depth',
      invent: true,
      pressure,
      from: 1,
      bench: { core: true },
      locks: [],
      feedback,
      exclude: [fingerprint(d)],
      studio: { brief: '测试双航规则', original: d, next: 'depth' },
    })
    assert.equal(r.discovery.plan.tried, 36)
    assert.deepEqual(r.discovery.plan.target, pressure)
    const fresh = r.gate === 'ready' ? r.candidates[r.best].d : d
    if (r.gate === 'ready') assert(!r.discovery.audit.veto.length && !r.bench.veto.length && !r.broken)
    const test = target && witnesses(chart(fresh.voyage, 0, 0)).get(target.prefix)
    if (test) {
      for (const reward of ['dust', 'shield']) {
        const keys = test[reward]
        const g = helmTake(fresh, { lap: 0, phase: 0 }, keys).game
        assert.equal(g.passages[0].reward, reward)
        assert.equal(g.passages[0].keys, keys)
        assert.equal(g.passages[0].retries, 0)
      }
    }
    const reading = evaluate(base, audit, before, fresh)
    row[mode] = {
      gate: r.gate,
      reason: r.reason,
      test: test ?? null,
      solved: !!test,
      ...positions(audit, observeRule(audit, fresh.voyage.weave)),
      ...reading,
    }
  }
  if (!target) assert.deepEqual(row.generic, row.focused)
  rows.push(row)
  console.log(index + 1, '/', total, target?.prefix || '-', row.generic.solved, row.focused.solved)
}
const aggregate = mode => {
  const sum = k => rows.reduce((n, r) => n + r[mode][k], 0)
  return {
    solved: rows.filter(x => x[mode].solved).length,
    changed: rows.filter(x => x[mode].rule).length,
    failed: rows.filter(x => x[mode].failures?.length).length,
    ...Object.fromEntries(['states', 'forks', 'distinctForks', 'full', 'safe'].map(k => [k, sum(k)])),
  }
}
const result = {
  total,
  batch,
  source: sha(raw).toString('hex'),
  targets: rows.filter(x => x.target).length,
  boards: rows.reduce((n, x) => n + x.generic.boards, 0),
  original: aggregate('original'),
  generic: aggregate('generic'),
  focused: aggregate('focused'),
  added: rows.filter(x => !x.generic.solved && x.focused.solved).length,
  lost: rows.filter(x => x.generic.solved && !x.focused.solved).length,
}
const data = JSON.stringify({ result, rows }, null, 2) + '\n'
console.log(JSON.stringify(result, null, 2))
if (!smoke) {
  if (process.argv.includes('--write')) writeFileSync(file, data)
  else assert.equal(sha(readFileSync(file)).toString('hex'), sha(data).toString('hex'))
}
