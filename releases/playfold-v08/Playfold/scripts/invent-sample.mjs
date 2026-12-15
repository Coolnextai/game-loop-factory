import { readFileSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { requestFrom, commissioned, proposalInput } from '../src/pipeline/producer.ts'
import { synthesize } from '../src/pipeline/synthesize.ts'
import { describe, goalText } from '../src/tide/sigil.ts'
import { produce } from '../src/pipeline/line.ts'
import { checkLine } from '../src/pipeline/check.ts'
import { routeProof } from '../src/pipeline/evidence.ts'
import { distance, investigate, stress } from '../src/pipeline/trial.ts'
const brief =
  '做一个叫《迟影渡口》的云海冒险。灯灵慢我两步，按 K 和它换位，点亮金环。想让玩家决定要不要救下阿璃。'
const q = requestFrom(brief)
const seed = Number(process.env.PF_SEED) || 12
const lab = synthesize(proposalInput(brief, seed))
assert.equal(lab.options.length, 3)
let t = Date.UTC(2026, 11, 13, 13, 0, 0)
const setup = commissioned(q, lab, undefined, 'tide-spire-demo', t)
const p = await produce(
  setup,
  async () => {},
  () => (t += 171),
)
delete p.completed
checkLine(p, true)
for (const s of lab.options) {
  const a = { ...p.d, sigil: s }
  const proof = routeProof(a)
  assert(proof.ok, proof.problems.join(' / '))
  const m = investigate(s)
  console.log(
    s.name,
    goalText(s.logic),
    describe(s.logic).join('，'),
    s.rooms.map(x => x.witness),
    m.ablated,
    '策略',
    m.goal,
    m.lantern,
    m.wander,
    '/18',
    distance(lab.options[0].logic, s.logic),
    stress(s.logic, true).solvable,
  )
}
console.log(
  '主线',
  p.d.sigil.name,
  '版本',
  p.versions.length,
  '轮次',
  p.rounds.length,
  p.rounds.map(r => [r.gate, r.candidates[r.best].name]),
  p.issue || '',
)
assert(p.versions.length)
const target = 'src/pipeline/spire.json'
const data = JSON.stringify(p) + '\n'
if (process.argv.includes('--check'))
  assert.equal(data === readFileSync(target, 'utf-8'), true, '示例与当前引擎的结果不一致')
else writeFileSync(target, data)
