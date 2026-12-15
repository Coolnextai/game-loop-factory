import { type Duel, witnesses } from '../../tide/duel.ts'
import {
  chart,
  type Sea,
  type Route,
  type Voyage,
  plainVoyage,
  payout,
  sail,
  steer,
  initialRoute,
  withWeave,
  fee,
} from '../../tide/voyage.ts'
import type { Weave } from '../../tide/weave.ts'
import { codeOf } from '../../tide/sigil.ts'

// All denominators come from the unmodified four controls. A fifth button cannot
// create extra test positions. No averaging over a candidate's own winning routes.
type Turn = { route: Route; early: boolean; off: boolean; wins: number; outcomes: number; fork?: Duel }
export type { Duel } from '../../tide/duel.ts'
export type TestChart = { id: string; lap: number; sea: Sea; turns: Turn[] }
export type ChartSet = TestChart[]
export type Counts = {
  boards: number
  early: number
  forks: number
  // Different original prefixes that can still reach both rewards.
  flexible: number
  slips: number
  safe: number
  decisions: number
  priced: number
  traps: number
  chance: number
  spread: number
  home: number
  opening: number
}
export type Observation = {
  counts: Counts
  // Keys match the original test positions, even after a mutation.
  forks: Set<string>
  safe: Set<string>
  traps: Set<string>
  witnesses: Map<string, Duel>
  signature: string
}
const rewardBit = (r: Route) => (payout(r) === 'dust' ? 1 : 2)
function positions(sea: Sea) {
  const turns: Turn[] = []
  const forks = witnesses(sea)
  function visit(p: Route, winners: Route[]) {
    const i = p.keys.length
    if (i >= sea.cells.length - 1) return
    for (const k of steer) {
      const next = sail(sea, p, k)
      if (typeof next === 'string') continue
      const routes = winners.filter(x => x.keys[i] === k)
      // An off-course action is legal and its parent had at least one way home.
      // Each distinct history appears once, independent of its number of solutions.
      turns.push({
        route: next,
        early: i < sea.cells.length - 2,
        off: winners.length > 0 && steer.some(h => h !== k && winners.some(x => x.keys[i] === h)),
        wins: routes.length,
        outcomes: routes.reduce((v, r) => v | rewardBit(r), 0),
        fork: forks.get(next.keys),
      })
      visit(next, routes)
    }
  }
  visit(initialRoute(), sea.solutions)
  return turns
}
export function course(v: Voyage, laps: number[], excluded: ChartSet = []): ChartSet {
  const base = plainVoyage(v)
  const seen = new Set(excluded.map(x => x.id))
  const result: ChartSet = []
  for (const lap of laps)
    for (let phase = 0; phase < 3; phase++) {
      const sea = chart(base, phase, lap)
      const id = sea.cells.join('/')
      if (seen.has(id)) continue
      seen.add(id)
      result.push({ id, lap, sea, turns: positions(sea) })
    }
  return result
}
export const caseId = (i: number, prefix: string) => i + ':' + prefix
export function observeRule(set: ChartSet, w?: Weave): Observation {
  const counts: Counts = {
    boards: set.length,
    early: 0,
    forks: 0,
    flexible: 0,
    slips: 0,
    safe: 0,
    decisions: 0,
    priced: 0,
    traps: 0,
    chance: 0,
    spread: 0,
    home: 0,
    opening: 0,
  }
  const forks = new Set<string>(),
    safe = new Set<string>(),
    traps = new Set<string>(),
    proofs = new Map<string, Duel>()
  let chance = 0
  const signature: string[] = []
  for (const [i, table] of set.entries()) {
    const original = table.sea
    const sea = w ? withWeave(original, w) : original
    const results = w ? witnesses(sea) : undefined
    const used = new Map<string, number>(),
      possible = new Map<string, number>()
    let single = 0,
      switched = 0,
      more = 0
    if (w)
      for (const path of sea.solutions) {
        const at = path.keys.indexOf('F')
        if (at < 0) continue
        single++
        const prefix = path.keys.slice(0, at),
          bit = rewardBit(path)
        used.set(prefix, (used.get(prefix) || 0) | bit)
        for (let j = 1; j <= at; j++) {
          const before = prefix.slice(0, j)
          possible.set(before, (possible.get(before) || 0) | bit)
        }
      }
    let signatureRow = ''
    for (const step of table.turns) {
      const r = step.route,
        key = caseId(i, r.keys)
      const reach = step.outcomes | (possible.get(r.keys) || 0)
      const branch = results?.get(r.keys) ?? step.fork
      if (step.early) {
        counts.early++
        if (branch) {
          counts.forks++
          forks.add(key)
          proofs.set(key, branch)
          if (!step.fork) more++
        }
        if (reach === 3) counts.flexible++
      }
      if (step.off) {
        counts.slips++
        if (reach) {
          counts.safe++
          safe.add(key)
        }
      }
      const active = w && r.used < fee(sea.phase) && typeof sail(sea, r, 'F') !== 'string'
      const after = used.get(r.keys) || 0
      if (active) {
        switched += step.wins
        if (step.outcomes) {
          counts.decisions++
          if (!after) {
            counts.traps++
            traps.add(key)
          } else if ((step.outcomes & ~after) !== 0) counts.priced++
        }
      }
      // Equivalence is behavioral on the tested histories, not syntactic.
      signatureRow += String.fromCharCode(65 + Number(!!branch) * 16 + Number(!!active) * 8 + after)
    }
    signature.push(signatureRow)
    if (table.lap === 0 && sea.phase === 0) counts.opening = single
    if (more) {
      counts.spread++
      if (table.lap === 0) counts.home += more
    }
    // Exact probability under a naive four-button policy. At a uniformly chosen
    // non-opening step, substitute F *only* if legal. A winning F suffix accounts
    // for four original choices. Do not reduce the probability by adding an input.
    const n = sea.cells.length
    chance += (original.solutions.length + (4 * single - switched) / (n - 1)) / 4 ** n
  }
  counts.chance = Math.round((chance * 10000) / Math.max(1, set.length))
  return { counts, forks, safe, traps, witnesses: proofs, signature: codeOf(signature.join('|')) }
}
export const sampleCourse = (v: Voyage, classic = false) =>
  course(
    v,
    Array.from({ length: classic ? 10 : 26 }, (_, i) => i),
  )
export function reserveCourse(v: Voyage, no: number, sample = sampleCourse(v)) {
  // Separate address space for every nomination. Omit any geometry collision,
  // including fallback levels, even when generated from different lap numbers.
  return course(
    v,
    Array.from({ length: 12 }, (_, i) => 100 + no * 16 + i),
    sample,
  )
}
export const diffCount = (a: Set<string>, b: Set<string>) => [...a].filter(x => !b.has(x)).length
export function firstFork(group: ChartSet, before: Observation, after: Observation, onlyNew = true) {
  // Prefer the first opening segment so a newly created move can also be
  // followed through to its effect in the timing challenge and in blind tests.
  for (const phase of [0, 1, 2])
    for (const [k, duel] of after.witnesses) {
      if (onlyNew && before.forks.has(k)) continue
      const [n, prefix] = k.split(':')
      const t = group[Number(n)]
      if (t.sea.phase !== phase) continue
      return { lap: t.lap, phase: t.sea.phase, prefix, ...duel }
    }
}
