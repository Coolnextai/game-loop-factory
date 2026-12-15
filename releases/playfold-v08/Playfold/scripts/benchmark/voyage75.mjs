import { readFileSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual as same } from 'node:util'
import assert from 'node:assert/strict'
import { helmKey } from '../../src/tide/voyage.ts'
import { start, produce, inStudio } from '../../src/pipeline/line.ts'
import { checkLine } from '../../src/pipeline/check.ts'
import { recheck } from '../../src/pipeline/evolve.ts'
const file = new URL('../../src/pipeline/voyage75.json', import.meta.url)
const parent = JSON.parse(readFileSync(new URL('voyage74.json', file)))
let now = Date.parse('2026-12-14T15:00:00Z')
const q = start(inStudio(parent), { kind: 'study', invent: true, pin: 'depth', limit: 1 })
const p = await produce(q, undefined, () => (now += 131))
delete p.completed
const r = p.rounds[0]
assert.equal(r.accepted, 5)
assert.equal(r.gate, 'ready')
const proof = r.discovery.audit
assert.equal(proof.veto.length, 0)
assert.equal(await recheck(r, undefined, p.media), r.tests)
const trial = r.discovery.plays[r.best - 1].example
const sequence = k => Array.from(k, helmKey).join(' ')
p.dialogue.push({
  from: 'producer',
  text:
    '我在相同的 ' +
    r.discovery.plan.original.boards +
    ' 张海图上试了 ' +
    r.discovery.plan.tried +
    ' 条规则。V05 采用「' +
    r.candidates[r.best].name +
    '」，第 ' +
    (trial.phase + 1) +
    ' 段按 ' +
    sequence(trial.dust) +
    ' 得星砂，按 ' +
    sequence(trial.shield) +
    ' 得护幕，首印可续 2 秒。在「玩法创造」里可以接手这一步。\n\n新图上的提前取舍从 ' +
    proof.before.forks +
    ' 处增至 ' +
    proof.after.forks +
    ' 处。还没有真人偏好数据。',
  at: now + 1,
  to: 'canvas',
})
const parsed = JSON.parse(JSON.stringify(p))
checkLine(parsed, true)
if (process.argv.includes('--write')) writeFileSync(file, JSON.stringify(parsed) + '\n')
else assert(same(parsed, JSON.parse(readFileSync(file))), '样例无法复算')
console.log(
  'V05',
  r.candidates[r.best].name,
  proof.before.forks,
  proof.after.forks,
  proof.playback.verified,
  r.tests,
)
