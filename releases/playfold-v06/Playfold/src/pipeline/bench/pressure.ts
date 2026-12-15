import type { Design } from '../../tide/design.ts'
import { fingerprint } from '../../tide/design.ts'
import { replay } from '../../tide/pilot.ts'
import { bow, fee, helmKey, reefAt, type Voyage } from '../../tide/voyage.ts'
import { triggered } from '../../tide/weave.ts'
import { decode, type Feedback, firstRun, verifyRecord } from '../evidence.ts'
import { type ChartSet, type Observation, course, observeRule, caseId } from './agency.ts'

// A small reproducible constraint, never a vote. Store a position on a
// development board only, not a player's note or the rest of the trace.
export type Pressure = { phase: number; prefix: string }
export const pressureKey = (p?: Pressure) => (p ? p.phase + '/' + p.prefix : '')
export const pressureText = (p: Pressure) =>
  '第 ' + (p.phase + 1) + ' 航段按 ' + Array.from(p.prefix, helmKey).join(' ') + ' 后'
export function isPressure(x: Pressure) {
  return (
    !!x &&
    Object.keys(x).length === 2 &&
    Number.isInteger(x.phase) &&
    x.phase >= 0 &&
    x.phase <= 2 &&
    typeof x.prefix === 'string' &&
    /^[<>JK]{1,3}$/.test(x.prefix)
  )
}
export function locatePressure(v: Voyage, group: ChartSet, x: Observation, request: Pressure) {
  if (!isPressure(request)) return
  const i = group.findIndex(q => q.lap === 0 && q.sea.phase === request.phase)
  if (i < 0) return
  const { sea, turns } = group[i]
  const t = turns.find(q => q.route.keys === request.prefix)
  if (!t?.early || !t.wins || t.route.used >= fee(sea.phase)) return
  const key = caseId(i, request.prefix)
  if (x.forks.has(key)) return
  const w = v.weave
  if (w && (w.otherwise ? !reefAt(sea, t.route, w) : triggered(w.when, t.route))) return
  return { key, gap: { r: t.route, sea, need: t.outcomes } }
}
export function feedbackGoal(d: Design, records: Feedback[]) {
  const v = d.voyage
  if (!v) return
  const id = fingerprint(d)
  const record = records.find(q => firstRun(q.entry) && fingerprint(q.d) === id)
  if (!record || record.axis !== 'depth' || !verifyRecord(record)) return
  const run = replay(d, record.seed, decode(record.keys), record.entry)
  if (run.lap) return
  const trails = run.passages.map(x => ({ phase: x.room, keys: x.keys }))
  if (run.voyage) trails.push({ phase: run.voyage.sea.phase, keys: bow(run.voyage).keys })
  const group = course(v, [0])
  const baseline = observeRule(group, v.weave)
  // Start closest to where the player stopped. Ignore assisted starts,
  // end-of-route moves and prefixes which already give a real choice.
  for (const t of trails.reverse())
    for (let n = t.keys.length; n > 0; n--) {
      const p = { phase: t.phase, prefix: t.keys.slice(0, n) }
      if (locatePressure(v, group, baseline, p)) return p
    }
}
