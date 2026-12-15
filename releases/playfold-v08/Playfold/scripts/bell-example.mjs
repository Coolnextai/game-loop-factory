import { newBook, execute, begin, directorGate, sign } from '../src/canvas/flow.ts'
import { writeFileSync } from 'node:fs'
import { defaultBrief } from '../src/canvas/flow.ts'
let b = newBook('渡铃', defaultBrief, 'director')
b.id = 'bell-archipelago'
b.origin = 'sample'
for (let i = 0; i < 5; i++) {
  b = await execute(begin(b))
  const k = directorGate(b)
  if (!k) break
  b = sign(b, k)
}
if (!b.reviews[0] || !b.head) throw new Error('缺少样板')
b.versions[0].source = '样板'
b.events = b.events.map(e => ({ ...e, caption: e.caption.replace('导演通过', '样板预选') }))
const day = Date.UTC(2026, 11, 13)
for (const v of b.versions) v.at = day
for (const r of b.reviews) r.start = day
for (const e of b.events) e.at = day
writeFileSync('src/canvas/example.json', JSON.stringify(b, null, 2) + '\n')
console.log(b.head, b.reviews[0].tests, b.versions[0].proof)
