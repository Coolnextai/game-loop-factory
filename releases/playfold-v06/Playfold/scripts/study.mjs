import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import assert from 'node:assert/strict'
import { anonymousGame } from '../src/core/study.ts'
import { evaluate } from '../src/core/evaluate.ts'
import { witness } from '../src/core/route.ts'
import { createProject, direction, idea } from '../src/core/project.ts'
import { portable, checkProject } from '../src/core/validate.ts'
import { makeSpec, diff, toggle } from '../src/core/spec.ts'

const dir = 'build/study'
mkdirSync(dir, { recursive: true })
const spec = toggle(makeSpec('rally'), 'turbo', false)
const guide = {
  ...direction('rally'),
  controlled: true,
  audience: '喜爱短局竞速、也愿意探索赛道路线的玩家',
  intent: '保持操作和路线一致，观察玩家是否会根据近路长短改变加速时机。',
}
const p = createProject(
  'rally',
  '风屿拉力赛 · 能量实验',
  '做三圈短赛，保留完全相同的赛道和音乐。只验证加速与近路共用能量，能否让玩家更愿意再来一局。',
  idea(spec, '独立能量', '起始规则。加速与近路各有一次基本机会。'),
  false,
  '原始版本',
  guide,
)
p.versions = p.versions.slice(0, 2)
const [a, b] = p.versions
b.title = '共享能量'
p.chat[1].text = '保留同一条赛道、同一套画面和音乐，只改变加速与近路是否共用能量。两版都可直接试玩。'
assert.deepEqual(diff(a.spec, b.spec), ['加入共享能量'])
for (const r of p.versions) {
  assert(witness(r.spec).proof)
  p.lab[r.id] = evaluate(r.spec)
}
checkProject(p, {})
const sky = readFileSync('public/assets/sky.webp').toString('base64')
const html = anonymousGame(
  readFileSync('build/studio/trial.js', 'utf8'),
  { sky: 'data:image/webp;base64,' + sky },
  [a, b],
)
const files = {
  '01-仅发给玩家/Playfold-盲测.html': strToU8(html),
  '02-创作者保留/能量实验.playfold.json': strToU8(JSON.stringify(portable(p, {}))),
  '请先阅读.md': new Uint8Array(readFileSync('docs/盲测说明.md')),
}
for (const [name, bytes] of Object.entries(files)) {
  const path = join(dir, name)
  if (name.includes('/')) mkdirSync(join(dir, name.split('/')[0]), { recursive: true })
  writeFileSync(path, bytes)
}
writeFileSync('build/Playfold-study.zip', zipSync(files, { level: 6 }))
console.log(
  'Ready for independent playtests.',
  p.versions.map(r => p.lab[r.id].choices),
)
