// Re-run the very same successful edits with and without the hidden loss of
// the shield's grace window. The fixed game trajectories are a separate control.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { study, recheck } from '../../src/pipeline/evolve.ts'
import { checkLine } from '../../src/pipeline/check.ts'
import { switchTest, toggleGrace } from '../../src/pipeline/bench/choice.ts'
import { auditGroup } from '../../src/pipeline/paired.ts'
import { seedsFor } from '../../src/pipeline/evidence.ts'
import { fingerprint } from '../../src/tide/design.ts'
import { actors, drive, replay } from '../../src/tide/pilot.ts'
const p = JSON.parse(readFileSync('src/pipeline/voyage74.json', 'utf8'))
checkLine(p, true)
const a = p.d,
  b = toggleGrace(a)
assert(a.voyage.grace && !b.voyage.grace)
const seeds = seedsFor(auditGroup, true)
const fixed = seeds.flatMap(seed =>
  actors
    .filter(k => k !== 'spam')
    .map(actor => {
      const run = drive(a, seed, actor, {}, true)
      const parallel = drive(b, seed, actor, {}, true)
      const delayed = replay(b, seed, run.trace)
      const read = g => [g.screen, g.result, g.dust, g.damage, g.falls]
      assert.equal(run.game.screen, 'won')
      assert.deepEqual(parallel.trace, run.trace)
      assert.deepEqual(read(run.game), read(delayed))
      return { seed, actor, frames: run.trace.length, result: read(run.game) }
    }),
)
const rows = []
for (const r of [...p.rounds].reverse().filter(r => r.accepted > r.from)) {
  const base = r.candidates[0].d,
    good = r.candidates[r.best].d
  assert(base.voyage.grace && good.voyage.grace)
  for (const loss of [false, true]) {
    const trial = loss ? toggleGrace(good) : good
    const test = async core => {
      const round = await study({
        d: base,
        trial,
        focus: r.focus,
        no: r.no,
        from: r.from,
        locks: [],
        feedback: [],
        bench: { core, media: p.media },
      })
      await recheck(round, undefined, p.media)
      const candidate = round.candidates[1]
      return {
        gate: round.gate,
        allow: round.gate === 'ready',
        reason: round.reason,
        tests: round.tests,
        blocked: candidate.blocked,
        veto: round.bench.veto,
        first: [candidate.sample.clears, candidate.sample.played],
      }
    }
    const old = await test(false),
      current = await test(true)
    assert(old.allow)
    assert.equal(current.allow, !loss)
    if (loss) assert(current.blocked.some(text => text.includes('星砂与护幕')))
    rows.push({
      round: r.no,
      proposal: r.candidates[r.best].name,
      base: fingerprint(base),
      id: fingerprint(trial),
      loss,
      old,
      current,
    })
  }
}
const compare = [17, 41, 73].flatMap(seed => [a, b].map(d => switchTest(d, seed, true)))
const stats = {
  good: rows.filter(r => !r.loss).length,
  mutants: rows.filter(r => r.loss).length,
  oldMissed: rows.filter(r => r.loss && r.old.allow).length,
  missed: rows.filter(r => r.loss && r.current.allow).length,
  falseAlarm: rows.filter(r => !r.loss && !r.current.allow).length,
  fixed: fixed.length,
  maps: new Set(compare.map(x => x.chart)).size,
  focusedTraces: compare.reduce((s, x) => s + x.rows.length * 2, 0),
}
assert.equal(stats.good, 3)
assert.equal(stats.fixed, 42)
assert.equal(stats.maps, 1)
const output =
  JSON.stringify(
    {
      scope:
        '星海来信 7.4 的三个获选候选，同一故障，非三个独立游戏。对照组关闭新增机制检验，仅比较审核策略。另在终版复走固定输入。',
      stats,
      rows,
      fixed,
      compare,
    },
    null,
    2,
  ) + '\n'
const file = 'docs/7.4-ablation.json'
if (process.argv.includes('--check'))
  assert.equal(readFileSync(file, 'utf8') === output, true, '故障注入复算不一致')
else writeFileSync(file, output)
console.log(stats)
