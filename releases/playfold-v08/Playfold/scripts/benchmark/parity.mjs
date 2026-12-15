// The supplied file alone is allowlisted for this isolated compatibility test.
// Only synthetic inputs, held in a new browser context. No existing browser data is read.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { spec, grade, score } from './grade.mjs'
if (!process.argv[2]) throw Error('请提供参考评测台 v1.0 的 HTML 文件路径。')
const source = readFileSync(process.argv[2])
assert.equal(createHash('sha256').update(source).digest('hex'), spec.source.sha256)
const browser = await chromium.launch()
const page = await browser.newPage({ serviceWorkers: 'block' })
const errors = []
page.on('pageerror', e => errors.push(e.message))
let random = 44133
const draw = n => {
  random = (Math.imul(random, 1664525) + 1013904223) >>> 0
  return Math.floor((random / 4294967296) * n)
}
function sample(i) {
  if (!i) return {}
  const r = { evidence: 'SYNTHETIC-' + i, g1: 1, g2: 1, g3: 1, cost: draw(50) + 0.25, minutes: 20 }
  for (let j = 1; j <= 3; j++) {
    for (const x of spec.dims.slice(0, 9)) r['r' + j + '_' + x.id] = i % 6 === 0 ? 3 : draw(5)
    r['p' + j] = i % 6 === 0 ? 3 : draw(5)
  }
  if (i % 13 === 0) r.g1 = 0
  if (i % 11 === 0) delete r.g2
  if (i % 19 === 0) delete r.p3
  if (i % 29 === 0) delete r.evidence
  if (i % 7 === 0) delete r.r3_D02
  if (i % 17 === 0) delete r.r1_D07
  return r
}
const fixtures = Array.from({ length: 1024 }, (_, i) => sample(i))
const batches = [2, 5].map(id => ({
  version: '1.0',
  data: Object.fromEntries(
    spec.slots.map((s, i) => {
      let r = sample(i + 1)
      if (id === 2 && s.tag === 'F') r = { evidence: 'test', g3: 0, cost: 2 }
      else if (id === 2 && i % 3 === 1) r = { evidence: 'test', g2: 0, cost: 3 }
      else if (id === 2) r = { ...sample(6), p1: draw(5), p2: draw(5), r1_D06: draw(5) }
      return [[s.tag, s.task, s.run].join('-'), r]
    }),
  ),
}))
const url = 'http://playfold-bench.invalid/'
try {
  await page.route('**/*', r => {
    if (r.request().url() === url)
      return r.fulfill({
        body: source,
        contentType: 'text/html; charset=utf-8',
        headers: {
          'Content-Security-Policy':
            "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; frame-src 'none'",
        },
      })
    errors.push('unexpected request')
    return r.abort()
  })
  await page.goto(url + '#judge/input')
  const test = await page.evaluate(
    ({ fixtures, batches }) => {
      const rows = fixtures.map(v => {
        const r = state(v)
        return [r.text, r.q, r.y, r.ok, r.s]
      })
      const summary = []
      for (const input of batches) {
        catalog = validate(input)
        for (scope of ['pilot', 'full'])
          for (const t of slots) {
            const a = aggregate(t)
            summary.push([a.complete, a.done.length, a.live.length, a.rate, a.q, a.y, a.unit])
          }
      }
      return { rows, summary }
    },
    { fixtures, batches },
  )
  const counts = {}
  fixtures.forEach((r, i) => {
    const x = grade(r)
    counts[x.status] = (counts[x.status] || 0) + 1
    assert.deepEqual([x.status, x.Q, x.Y, x.priority === true, Object.values(x.scores)], test.rows[i])
  })
  let seen = 0
  for (const batch of batches)
    for (const full of [false, true]) {
      for (const a of Object.values(score(batch, { full }).groups)) {
        const x = [a.complete, a.classified, a.classified - a.failed, a.passRate, a.Q, a.Y, a.costPerPass],
          y = test.summary[seen++]
        x.forEach((value, k) =>
          assert(
            value === y[k] ||
              (typeof value === 'number' && typeof y[k] === 'number' && Math.abs(value - y[k]) < 1e-9),
          ),
        )
      }
    }
  assert.deepEqual(errors, [])
  assert.equal(seen, 24)
  assert.equal(Object.keys(counts).length, 9)
  const result = {
    scope: '仅验证计分实现兼容性，均为合成输入，不含真实模型作品或玩家。',
    source: spec.source,
    engine: browser.version(),
    individual: fixtures.length,
    statuses: counts,
    groupSummaries: seen,
    mismatches: 0,
  }
  writeFileSync(new URL('results/parity.json', import.meta.url), JSON.stringify(result, null, 2) + '\n')
  console.log(result)
} finally {
  await browser.close()
}
