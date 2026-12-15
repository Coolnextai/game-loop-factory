// Read-only compatibility with the reference's v1.0 ratings backup.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
export const spec = JSON.parse(readFileSync(new URL('judge/contract.json', import.meta.url)))
const ids = spec.dims.map(x => x.id)
import { grade, clean, rubric } from '../../src/pipeline/bench/review.ts'
export { grade }
for (const k of Object.keys(rubric)) assert.deepEqual(rubric[k], spec[k])
const key = x => [x.tag, x.task, x.run].join('-')
const slots = new Set(spec.slots.map(key))
assert.equal(slots.size, 198)
assert.equal(
  spec.dims.reduce((s, d) => s + d.w, 0),
  100,
)
const sum = xs => {
  const n = xs.reduce((s, v) => s + v, 0)
  assert(Number.isFinite(n), '数值过大')
  return n
}
const avg = xs => (xs.length ? sum(xs) / xs.length : null)
const obj = o => o !== null && typeof o === 'object' && !Array.isArray(o)
function group(data, tag, taskIds) {
  const tasks = taskIds.map(id => {
    const rows = [1, 2, 3].map(run => grade(data[[tag, id, run].join('-')] ?? {}))
    return { task: id, rows, Y: rows.every(r => r.Y != null) ? avg(rows.map(r => r.Y)) : null }
  })
  const rows = tasks.flatMap(t => t.rows),
    done = rows.filter(r => r.Y != null),
    playable = done.filter(r => r.Q != null)
  const complete = done.length === rows.length
  return {
    tag,
    planned: rows.length,
    classified: done.length,
    complete,
    failed: done.length - playable.length,
    pending: rows.length - done.length,
    passRate: complete ? playable.length / rows.length : null,
    Q: complete ? avg(playable.map(r => r.Q)) : null,
    Y: complete ? avg(tasks.map(t => t.Y)) : null,
    costPerPass:
      complete && playable.length > 0 && rows.every(r => r.cost != null)
        ? sum(rows.map(r => r.cost)) / playable.length
        : null,
    tasks,
  }
}
function paired(A, B) {
  assert(A.tag !== B.tag, '请选择两个不同配置')
  const out = {
    difference: A.tag + ' − ' + B.tag,
    deltaY: null,
    commonPass: null,
    commonQDelta: null,
    dimDelta: null,
    interval95: null,
  }
  if (!A.complete || !B.complete) return { ...out, note: '待核或未评作品尚未处理' }
  const shared = [],
    delta = A.tasks.map((t, i) => {
      const peer = B.tasks[i]
      assert.equal(t.task, peer.task)
      t.rows.forEach((a, k) => {
        const b = peer.rows[k]
        if (a.Q != null && b.Q != null) shared.push([a, b])
      })
      return t.Y - peer.Y
    })
  out.deltaY = avg(delta)
  out.commonPass = shared.length
  out.commonQDelta = avg(shared.map(([a, b]) => a.Q - b.Q))
  if (shared.length)
    out.dimDelta = Object.fromEntries(
      ids.map(id => [id, avg(shared.map(([a, b]) => a.scores[id] - b.scores[id]))]),
    )
  if (delta.length !== 11) return { ...out, note: '三题试跑仅供诊断' }
  // Sample whole tasks, retaining their three attempts. Only for a preselected comparison.
  let state = 73041
  function next() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  const dist = Array.from({ length: 10000 }, () =>
    avg(Array.from({ length: 11 }, () => delta[Math.floor(next() * 11)])),
  ).sort((a, b) => a - b)
  const quantile = p => {
    const x = (dist.length - 1) * p,
      i = Math.floor(x)
    return dist[i] + (x - i) * (dist[i + 1] - dist[i])
  }
  const bounds = [quantile(0.025), quantile(0.975)]
  return {
    ...out,
    interval95: bounds,
    method: { unit: 'task', n: 11, repeats: 3, resamples: 10000, seed: 73041 },
    note: bounds[0] <= 0 && bounds[1] >= 0 ? '区间包含 0，方向未定' : '只描述这套题的差异，不外推到其他游戏',
  }
}
export function score(backup, { full = false, pair } = {}) {
  assert(obj(backup) && backup.version === '1.0' && obj(backup.data), '需要参考评测台的 v1.0 JSON 备份')
  const data = {}
  for (const [id, r] of Object.entries(backup.data)) {
    assert(slots.has(id), '未知作品 ' + id)
    data[id] = clean(r)
  }
  const ids = full ? spec.tasks.map(x => x.id) : spec.pilot
  const groups = Object.fromEntries([...'ABCDEF'].map(tag => [tag, group(data, tag, ids)]))
  if (pair)
    assert(
      Array.isArray(pair) && pair.length === 2 && pair.every(t => typeof t === 'string' && /^[A-F]$/.test(t)),
    )
  return {
    scope: full ? '完整题集' : '试跑',
    source: spec.source.sha256,
    limits: '只核对录入格式、计分和缺失情况。证据字段为索引，无法证明试玩真实、独立或盲评有效。',
    groups,
    comparison: pair ? paired(groups[pair[0]], groups[pair[1]]) : null,
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [file, ...args] = process.argv.slice(2)
  if (!file || file === '--help') console.log('node grade.mjs 参考台备份.json [--full] [--pair A B]')
  else {
    const full = args[0] === '--full'
    if (full) args.shift()
    assert(!args.length || (args.length === 3 && args[0] === '--pair'), '可选 --full 和 --pair A B')
    const pair = args.length ? args.slice(1) : undefined
    console.log(JSON.stringify(score(JSON.parse(readFileSync(file, 'utf8')), { full, pair }), null, 2))
  }
}
