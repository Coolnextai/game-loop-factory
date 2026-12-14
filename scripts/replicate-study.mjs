// Monte Carlo checks of the decision rule only. No player evidence is generated or written.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { judge } from '../src/pipeline/enjoy.ts'
import { batchSizes } from '../src/pipeline/replication.ts'
const seed = 614213
let state = seed
function draw() {
  state ^= state << 13
  state ^= state >>> 17
  state ^= state << 5
  return (state >>> 0) / 4294967296
}
const runs = 5000
const file = 'src/pipeline/replication-study.json'
const largest = Math.max(...batchSizes) * 2
const samples = Array.from({ length: largest }, (_, i) => {
  const row = prefix => ({
    key: prefix + i,
    exposed: true,
    frames: 360,
    rooms: 1,
    won: false,
    decisions: 1,
    damage: 0,
  })
  const first = row('L'),
    second = row('R')
  return ['a', 'b'].flatMap(side =>
    [false, true].map(reversed => ({
      first,
      second,
      reversed,
      choice: side,
      enjoy: side,
      again: { side, summary: row('E') },
      ratings: {},
      a: 'left',
      b: 'right',
    })),
  )
})
const checks = []
// Binary preferences are independent across rows. Three signals for a given
// row coincide exactly so they should never be interpreted as three independent votes.
for (const p of [0.5, 0.75]) {
  const metrics = batchSizes.map(size => ({
    size,
    runs,
    probability: p,
    early: 0,
    fixed: 0,
    repeated: 0,
    opposite: 0,
  }))
  for (let trial = 0; trial < runs; trial++) {
    const rows = samples.map(options => options[(draw() < p ? 2 : 0) + (draw() < 0.5 ? 1 : 0)])
    let first
    for (let n = 16; n <= largest; n += 8) {
      const r = judge(rows.slice(0, n))
      if (!first && (r.call === 'a' || r.call === 'b')) first = r.call
      const cell = metrics.find(s => s.size * 2 === n)
      if (!cell) continue
      const hit = call => call === 'b' || (p === 0.5 && call === 'a')
      if (hit(first)) cell.early++
      if (hit(r.call)) cell.fixed++
      if (r.call === 'a' || r.call === 'b') {
        const batch = rows
          .slice(0, n)
          .map((row, i) => ({ ...row, batch: { size: n / 2, half: i < n / 2 ? 0 : 1 } }))
        const replicated = judge(batch)
        if (hit(replicated.call)) cell.repeated++
        if (p > 0.5 && replicated.call === 'a') cell.opposite++
      }
    }
  }
  if (p === 0.5) assert(metrics.every(c => c.repeated <= c.fixed && c.fixed <= c.early))
  checks.push(...metrics)
  console.log(
    p,
    metrics.map(k => [k.size, k.early, k.fixed, k.repeated, k.opposite]),
  )
}
const bytes = JSON.stringify({ seed, runs, checks }, null, 2) + '\n'
if (process.argv.includes('--check')) assert.equal(bytes, readFileSync(file, 'utf8'))
else writeFileSync(file, bytes)
console.log('Replayed fixed-batch decision checks. Synthetic preferences only.')
