import { readFileSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { requestFrom, commissioned } from '../src/pipeline/producer.ts'
import { airIntent, inventAir } from '../src/pipeline/flightLab.ts'
import { flightStudy, flightDiff } from '../src/tide/aerobatics.ts'
import { structure } from '../src/tide/wind.ts'
import { produce } from '../src/pipeline/line.ts'
import { checkLine } from '../src/pipeline/check.ts'
import { routeProof } from '../src/pipeline/evidence.ts'
const brief =
  '做一款《追风信使》，落地蓄能，空中再按空格发力。我希望三种不同的动作能穿过同一组风环，学会后在横版冒险里也能用。'
const q = requestFrom(brief)
const seed = Number(process.env.PF_SEED) || 1
const lab = inventAir({ intent: airIntent(brief), brief, seed, generation: 1 })
assert.equal(lab.options.length, 3)
let t = Date.UTC(2026, 11, 13, 13, 0, 0)
const setup = commissioned(q, lab, undefined, 'tide-wind-demo', t)
const p = await produce(
  setup,
  async () => {},
  () => (t += 171),
)
delete p.completed
checkLine(p, true)
for (const w of lab.options) {
  const a = { ...p.d, wind: w }
  const proof = routeProof(a)
  assert(proof.ok, proof.problems.join(' / '))
  const m = flightStudy(w)
  console.log(
    w.name,
    structure(w.law),
    w.routes.map(x => [x.plan.jump, x.plan.fire]),
    m.risk,
    m.link,
    '策略',
    m.hasty,
    m.adapt,
    m.noise,
    '/18',
    flightDiff(lab.options[0].law, w.law),
  )
}
console.log(
  '主线',
  p.d.wind.name,
  '版本',
  p.versions.length,
  '轮次',
  p.rounds.length,
  p.rounds.map(r => [r.gate, r.candidates[r.best].name]),
  p.issue || '',
)
assert(p.versions.length)
const target = 'src/pipeline/wind.json'
const data = JSON.stringify(p) + '\n'
if (process.argv.includes('--check'))
  assert.equal(data === readFileSync(target, 'utf-8'), true, '示例与当前引擎的结果不一致')
else writeFileSync(target, data)
