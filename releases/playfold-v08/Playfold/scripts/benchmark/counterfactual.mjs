import assert from 'node:assert/strict'
import { assessPool } from '../../src/pipeline/evolve.ts'
import { assembleInvention, helmTake } from '../../src/pipeline/bench/inventionProof.ts'
import {
  search,
  problems,
  coverageVersion,
  creationVersion,
  recoveryVersion,
} from '../../src/pipeline/bench/invention.ts'
import { planning, planningContrast } from '../../src/pipeline/bench/planning.ts'
import { observeRule } from '../../src/pipeline/bench/agency.ts'
import { stressEvidence } from '../../src/pipeline/bench/stress.ts'
import { fingerprint } from '../../src/tide/design.ts'
import { withWeave, payout } from '../../src/tide/voyage.ts'

export async function stages(base, no, mode, sample, panels) {
  const attempts = []
  let d = base,
    safer = base,
    stop = false,
    miss = false
  let exclude = [fingerprint(base)]
  for (let k = 0; k < 3; k++) {
    const retry = miss && mode !== 'random' ? no + k - 1 : undefined
    const revision =
      mode === 'cover' && d.voyage.weave
        ? coverageVersion
        : d.voyage.weave?.otherwise
          ? recoveryVersion
          : creationVersion
    const plan = search(d.voyage, no + k, mode === 'random' ? 'random' : 'guided', sample, revision, retry)
    const params = {
      d,
      no: no + k,
      focus: 'depth',
      pin: 'depth',
      invent: true,
      from: 1 + attempts.filter(t => t.gate === 'ready').length,
      bench: { core: true },
      locks: [],
      feedback: [],
      exclude,
      studio: { brief: '测试双航规则', original: base, next: 'depth' },
    }
    const r = await assessPool(params, assembleInvention(d, plan))
    const x = {
      no: no + k,
      gate: r.gate,
      reason: r.reason,
      tries: plan.tried,
      from: fingerprint(d),
      planned: plan.finalists.length,
    }
    attempts.push(x)
    if (r.gate === 'ready') {
      const approved = r.candidates[r.best].d
      assert(!r.discovery.audit.veto.length && !r.bench.veto.length && !r.broken)
      x.rule = approved.voyage.weave
      if (panels && !stop) {
        x.panel = stressEvidence(d.voyage, approved.voyage, panels[k])
        if (x.panel.veto.length) stop = true
        else safer = approved
      }
      d = approved
      exclude.push(fingerprint(d))
      miss = false
    } else if (r.gate === 'keep' && !miss) {
      exclude.push(
        ...r.candidates
          .slice(1)
          .filter(c => c.blocked.length)
          .map(c => fingerprint(c.d)),
      )
      miss = true
    } else break
  }
  return { raw: d, safer, attempts }
}
export function evaluate(base, group, before, d) {
  const w = d.voyage.weave
  const after = planning(group, w)
  const report = planningContrast(before, after)
  const solves = group.map(x => (w ? withWeave(x.sea, w).solutions : x.sea.solutions))
  // Cross-check complete planning by an exhaustive solver. Then verify every
  // newly obtained target from the initial position, on the full game clock.
  const lookup = new Map(group.map((x, i) => [x.lap + '/' + x.sea.phase, i]))
  let executions = 0
  for (const [i, row] of after.entries()) {
    const solutions = solves[lookup.get(row.lap + '/' + row.phase)]
    const ok = solutions.some(s => s.keys.startsWith(row.prefix) && payout(s) === row.goal)
    assert.equal(row.full, ok)
    if (!ok || before[i].full) continue
    const play = helmTake(d, row, row.keys)
    const receipt = play.game.passages.find(x => x.room === row.phase)
    assert.equal(receipt?.reward, row.goal)
    assert.equal(receipt?.keys, row.keys)
    assert.equal(receipt?.retries, 0)
    executions++
  }
  assert.equal(report.lost, 0)
  assert.equal(report.gained, executions)
  const x = w ? observeRule(group, w) : base
  return {
    id: fingerprint(d),
    rule: w ?? null,
    failures: w ? problems(base, x, base, true) : [],
    ...x.counts,
    ...report,
    executions,
  }
}
