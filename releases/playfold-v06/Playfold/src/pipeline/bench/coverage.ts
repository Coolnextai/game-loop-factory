// Local inverse design for a second or third branch. A small set of
// counterexamples votes on an action, then the synthesizer learns a guard.
// This module never sees the reserved charts, the transfer planner or a score.
import { type Route, type Sea, type Helms, payout, steer, sail, fee, reefAt } from '../../tide/voyage.ts'
import { type Weave, triggered, triggers, shifts, tides } from '../../tide/weave.ts'
import { caseId, type Observation, type ChartSet } from './agency.ts'

type Example = {
  sea: Sea
  start: Route
  guards: Weave['when'][]
  tails: Route[]
  missing: boolean
  repair: boolean
}
const keys = <T extends object>(x: T) => Object.keys(x) as (keyof T)[]
function reaches(sea: Sea, p: Route): boolean {
  if (p.keys.length === sea.cells.length) return true
  for (const k of steer) {
    const next = sail(sea, p, k)
    if (typeof next !== 'string' && reaches(sea, next)) return true
  }
  return false
}
// For one partial state, does just this F reverse the outcome with precisely
// the same remaining input? A failed suffix need not be a dead end.
function value(row: Example, w: Weave) {
  const { start, tails } = row
  const sea = { ...row.sea, config: { ...row.sea.config, weave: w } }
  const cast = sail(sea, start, 'F')
  if (typeof cast === 'string') return 0
  let home = false
  for (const t of tails) {
    let path: Route | string = cast
    for (const key of t.keys.slice(cast.keys.length)) {
      path = sail(sea, path, key as Helms)
      if (typeof path === 'string') break
    }
    if (typeof path !== 'string') {
      home = true
      if (payout(path) !== payout(t)) return row.missing ? 1.65 : 1.05
    }
  }
  if (!home) home = reaches(sea, cast)
  if (!tails.length) return home ? (row.repair ? 1.9 : 1) : 0
  return home ? 0.1 : -1.45
}
type Draw = <T>(items: readonly T[]) => T
function take<T>(items: T[], limit: number, draw: Draw) {
  const copy = items.slice(),
    output: T[] = []
  while (copy.length && output.length < limit) {
    const item = draw(copy)
    output.push(item)
    copy.splice(copy.indexOf(item), 1)
  }
  return output
}
// Every state comes from one of the old legal four-button histories. The
// predicate is fitted *after* locating a useful move. All nine predicates
// share a single simulator call for a given card, action pair and tide.
export function fillGaps(
  group: ChartSet,
  prior: Weave | undefined,
  original: Observation,
  last: Observation,
  draw: Draw,
) {
  const missed: Example[] = [],
    secondary: Example[] = [],
    stuck: Example[] = []
  for (const [i, { sea, turns }] of group.entries()) {
    for (const t of turns) {
      const r = t.route
      if (!t.early || r.used >= fee(sea.phase)) continue
      if (prior && (prior.otherwise ? !reefAt(sea, r, prior) : triggered(prior.when, r))) continue
      const guards = keys(triggers).filter(k => triggered(k, r))
      const code = caseId(i, r.keys)
      if (!guards.length || original.forks.has(code)) continue
      const example = {
        sea,
        start: r,
        guards,
        tails: sea.solutions.filter(x => x.keys.startsWith(r.keys)),
        missing: t.outcomes !== 3,
        repair: t.off && !original.safe.has(code),
      }
      if (!t.wins) stuck.push(example)
      else if (!last.forks.has(code)) missed.push(example)
      else secondary.push(example)
    }
  }
  const home = missed.filter(x => x.sea === group[0].sea)
  const sample = take(home, 6, draw)
  sample.push(
    ...take(
      missed.filter(x => x.sea !== group[0].sea),
      36 - sample.length,
      draw,
    ),
  )
  sample.push(...take(secondary, 36 - sample.length, draw), ...take(stuck, 12, draw))
  const proposals: { w: Weave; utility: number }[] = []
  for (const tide of keys(tides))
    for (const left of keys(shifts))
      for (const right of keys(shifts)) {
        if (tide === 'calm' && left === 'stay' && right === 'stay') continue
        const sums = new Map<Weave['when'], number>()
        for (const row of sample) {
          const score = value(row, { left, right, tide, when: row.guards[0] })
          if (!score) continue
          for (const k of row.guards) sums.set(k, (sums.get(k) || 0) + score)
        }
        for (const [when, utility] of sums)
          if (utility > 0) proposals.push({ w: { when, left, right, tide }, utility })
      }
  proposals.sort((a, b) => b.utility - a.utility)
  const options: Weave[] = []
  // Preserve alternate effects even when one movement scores best on
  // several virtually identical predicates.
  for (const { w } of proposals)
    if (options.length < 4 && !options.some(x => x.tide === w.tide)) options.push(w)
  for (const { w } of proposals) {
    if (options.length >= 36) break
    if (!options.some(x => x.left === w.left && x.right === w.right && x.tide === w.tide)) options.push(w)
  }
  return { options, cases: sample.length }
}
