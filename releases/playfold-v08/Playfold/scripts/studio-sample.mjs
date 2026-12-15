import { readFileSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { commissioned, requestFrom } from '../src/pipeline/producer.ts'
import { materialChange, reportFiles } from '../src/pipeline/materials.ts'
import { makeAsset, encodeBytes, defaults } from '../src/tide/media.ts'
import { localMesh } from '../src/tide/mesh.ts'
import { produce, complete, start } from '../src/pipeline/line.ts'
import { offersOf } from '../src/pipeline/concepts.ts'
import { checkLine } from '../src/pipeline/check.ts'
import { take, hash, replay } from '../src/tide/pilot.ts'
import { fingerprint, difference } from '../src/tide/design.ts'
import { voyageStudy } from '../src/tide/voyage.ts'
import { designControl, singleFactor } from '../src/pipeline/hypothesis.ts'
const brief =
  '做一个《星海来信》双船冒险，右船重复上一步。航线决定带走星砂还是护幕。希望有 NPC 剧情和继承再战，生成 2D 星轨背景和 3D 水晶道具。优化四轮。'
const first = Date.UTC(2026, 11, 14, 9, 0, 0)
let t = first + 100
const q = requestFrom(brief)
const files = [
  makeAsset('scene', defaults[1].label, readFileSync('docs/images/70-orbit.jpg').toString('base64')),
  makeAsset('prop', defaults[3].label, encodeBytes(localMesh('prism', 8))),
]
const base = commissioned(q, undefined, undefined, 'tide-shared-voyage', first)
const initial = await produce(
  { ...base, studio: true, mediaPlan: files.map(f => f.kind) },
  async () => {},
  () => (t += 273),
)
assert(initial.deliveries.scope && initial.deliveries.mix && !initial.deliveries.visual)
const p = start(materialChange({ ...initial, mediaPlan: undefined, studio: true }, files, undefined, true))
p.dialogue[1].text += '\n已生成' + reportFiles(files) + '。'
const done = await produce(
  p,
  async () => {},
  () => (t += 273),
)
delete done.completed
for (const e of done.events) if (e.name === '接入生成素材') e.time = initial.events[0].time + 1
assert(complete(done))
assert(done.d.voyage && done.d.episode)
assert.equal(done.rounds.length, 4)
assert.equal(done.observed.length, 0)
// 7.3's archived example records a real holdout rejection. Recheck that
// evidence independently without requiring the new selector to repeat the loss.
const archived = JSON.parse(readFileSync('src/pipeline/voyage.json', 'utf8'))
checkLine(archived, true)
const rejected = archived.rounds.find(r => r.bench?.lost.length)
assert(rejected)
assert.equal(rejected.gate, 'blocked')
assert.equal(rejected.accepted, rejected.from)
assert.match(rejected.reason, /通关变为失败/)
assert(archived.rounds[0].bench.prior.length)
assert(archived.rounds.some(r => r.candidates.some(c => c.blocked.includes('再次丢失历史通关案例'))))
assert.equal(archived.versions.length, 4)
assert(done.rounds.every(r => r.bench?.core && !r.bench.lost.length && !r.bench.core.lost.length))
assert.equal(done.versions.at(-1).no, 1)
assert.equal(done.rounds[0].accepted, done.versions[0].no)
// Keep the previous final build available to the existing blinded player.
assert.deepEqual(done.q, archived.q)
assert.deepEqual(done.media, archived.media)
assert.deepEqual(done.versions.at(-1).d, archived.versions.at(-1).d)
assert.deepEqual(
  difference(archived.d, done.d)
    .map(t => t.key)
    .sort(),
  ['crossing', 'form', 'terrain'],
)
done.contrasts = [archived.d]
const comparison =
  JSON.stringify({ left: fingerprint(archived.d), right: fingerprint(done.d) }, null, 2) + '\n'
const pairFile = 'src/pipeline/bench/pair.json'
checkLine(done, true)
for (const o of offersOf(done)) {
  const r = take(o.d)
  assert.equal(r.game.screen, 'won')
  assert.equal(hash(replay(o.d, r.seed, r.trace)), hash(r.game))
  const b = designControl(done, o.d)
  assert(singleFactor({ a: o.d, b }))
  console.log(o.name, voyageStudy(o.d.voyage))
}
console.log(
  done.q.title,
  done.versions.length,
  done.rounds.map(r => [r.focus, r.gate, r.candidates[r.best].name]),
)
const output = JSON.stringify(done) + '\n',
  file = 'src/pipeline/voyage74.json'
if (process.argv.includes('--check'))
  assert.equal(readFileSync(file, 'utf8') === output, true, '双航样例需要与引擎同步更新。')
else writeFileSync(file, output)
if (process.argv.includes('--check')) assert.equal(readFileSync(pairFile, 'utf8'), comparison)
else writeFileSync(pairFile, comparison)
