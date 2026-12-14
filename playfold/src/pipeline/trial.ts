import {
  type Logic,
  type Layout,
  type Sigil,
  type Action,
  actions,
  shape,
  codeOf,
  solves,
  compile,
  openState,
  objective,
  packed,
  transition,
} from '../tide/sigil.ts'
import { findPath, reactive } from '../tide/seek.ts'

// A behavioural fingerprint is measured on the same, unseen boards for all inventions.
// Exclude the internal phase and movement register. Different bookkeeping isn't novelty.
const probes: Layout[] = [
  { hero: 2, ally: 5, lit: 42, marks: 28, dock: 1, need: 2 },
  { hero: 6, ally: 0, lit: 81, marks: 73, dock: 3, need: 3 },
  { hero: 1, ally: 1, lit: 4, marks: 37, dock: 6, need: 2 },
]
const traces = ['J>K<<J', 'KJ>JK<', '<J<JKK', '>>KKJ<', 'JJJKKK', '<<<>>>']
const saved = new Map<string, number[]>()
export function phenotype(l: Logic) {
  const key = shape(l)
  const cache = saved.get(key)
  if (cache) return cache
  const m = compile(l)
  const observations: number[] = []
  for (const a of probes) {
    for (const s of traces) {
      let g = openState(m, a)
      for (const k of s) {
        g = transition(m, a, g, k as Action)
        observations.push(((g.x * 7 + g.y) * 128 + g.bits) * 5 + g.bank)
      }
    }
  }
  if (saved.size >= 384) saved.clear()
  saved.set(key, observations)
  return observations
}
export function distance(a: Logic, b: Logic) {
  const x = phenotype(a),
    y = phenotype(b)
  return Math.round((x.filter((p, i) => p !== y[i]).length * 100) / x.length)
}
export const behaviouralID = (l: Logic) => codeOf(phenotype(l).join(','))
export type ArchitectureTest = {
  ablated: number[]
  shortest: number[]
  branches: number
  traps: number
  unknown: number
  forks: { room: number; prefix: string; options: { key: Action; extra: number; route: string }[] }[]
  goal: number
  lantern: number
  wander: number
  tries: number
  replayable: boolean
}
export function ablate(l: Logic, a: Layout, path: string) {
  return l.rules.map((_, j) => (solves(l, a, path, j) ? 0 : 1))
}
export const coverage = (s: Sigil) =>
  s.logic.rules.map((_, i) => s.rooms.filter(a => !solves(s.logic, a, a.witness, i)).length)
export function scripts(s: Sigil, n = 6) {
  const scores = { goal: 0, lantern: 0, wander: 0, tries: n * s.rooms.length }
  for (const mode of ['goal', 'lantern', 'wander'] as const) {
    for (let j = 0; j < s.rooms.length; j++) {
      const a = s.rooms[j]
      for (let i = 0; i < n; i++) {
        const trail = reactive(s.logic, a, a.limit, mode, 7919 * (1 + i) + j * 47)
        if (solves(s.logic, a, trail)) scores[mode]++
      }
    }
  }
  return scores
}
const memo = new WeakMap<Sigil, ArchitectureTest>()
export function investigate(s: Sigil): ArchitectureTest {
  const hit = memo.get(s)
  if (hit) return hit
  const l = s.logic,
    m = compile(l)
  const forks: ArchitectureTest['forks'] = []
  const shortest: number[] = []
  let branches = 0,
    traps = 0,
    unknown = 0
  for (let j = 0; j < s.rooms.length; j++) {
    const a = s.rooms[j]
    const verified = findPath(l, a, a.limit, 3600)
    shortest.push(verified.path.length)
    // Test two actual decisions on a winning trajectory, including the cost of recovery.
    const path = verified.path || a.witness
    for (const t of [0, Math.floor(path.length / 2)]) {
      let g = openState(m, a)
      const prefix = path.slice(0, t)
      for (const k of prefix) g = transition(m, a, g, k as Action)
      const options: ArchitectureTest['forks'][0]['options'] = []
      const seen = new Set<number>([packed(g)])
      for (const key of actions) {
        const h = transition(m, a, g, key)
        if (seen.has(packed(h))) continue
        seen.add(packed(h))
        const atEnd = objective(l, a, h)
        const route = atEnd ? { path: '', stopped: false } : findPath(l, a, a.limit - t - 1, 1600, h)
        const good = atEnd || !!route.path
        if (route.stopped) unknown++
        if (!good && !route.stopped) traps++
        options.push({
          key,
          extra: good ? t + 1 + route.path.length - path.length : route.stopped ? -2 : -1,
          route: good ? prefix + key + route.path : '',
        })
      }
      if (options.filter(x => x.route).length >= 2) branches++
      forks.push({ room: j, prefix, options })
    }
  }
  const out = {
    ablated: coverage(s),
    shortest,
    branches,
    traps,
    unknown,
    forks,
    ...scripts(s),
    replayable: s.rooms.every(a => solves(l, a, a.witness)),
  }
  memo.set(s, out)
  return out
}

// Test generalization on independent initial states, never used for synthesis.
// A missing route is reported separately from a search cut short by the node cap.
export type Stress = {
  total: number
  solvable: number
  low: number
  deep: number
  limited: number
  blind: number
  goal: number
  pair: number
  unsafe: number
}
const stressCache = new Map<string, Stress>()
export function stress(l: Logic, holdout = false, round = 0): Stress {
  const key = shape(l) + '-' + holdout + '-' + round
  const past = stressCache.get(key)
  if (past) return past
  let n = (holdout ? 8171391 : 10403851) + round * 55609
  const roll = (k: number) => ((n = (Math.imul(n, 1664525) + 1013904223) | 0) >>> 0) % k
  const out: Stress = {
    total: 12,
    solvable: 0,
    low: 0,
    deep: 0,
    limited: 0,
    blind: 0,
    goal: 0,
    pair: 0,
    unsafe: 0,
  }
  for (let j = 0; j < out.total; j++) {
    const hero = roll(7),
      ally = (hero + 1 + roll(6)) % 7,
      dock = (ally + 1 + roll(6)) % 7
    const marks = (1 << j % 7) | (1 << (j + 2) % 7) | (j % 2 === 1 ? 1 << (j + 4) % 7 : 0)
    const a: Layout = { hero, ally, dock, marks, need: 2, lit: roll(127) & ~marks }
    const route = findPath(l, a, 11, 1480)
    if (route.stopped) {
      out.limited++
      continue
    }
    if (!route.path) continue
    out.solvable++
    const budget = Math.min(14, route.path.length + 3)
    if (
      route.path.length < 3 ||
      new Set(route.path).size < 2 ||
      actions.some(k => solves(l, a, k.repeat(budget)))
    ) {
      out.low++
      continue
    }
    if (route.path.length >= 4 && route.path.includes('J') && route.path.includes('K')) out.deep++
    const seed = 313337 + round * 9929 + (holdout ? 999 : 0) + j * 351
    const greedy = solves(l, a, reactive(l, a, budget, 'goal', seed))
    const partner = solves(l, a, reactive(l, a, budget, 'lantern', seed))
    out.goal += Number(greedy)
    out.pair += Number(partner)
    out.unsafe += Number(!greedy && !partner)
    out.blind += Number(solves(l, a, reactive(l, a, budget, 'wander', seed)))
  }
  if (stressCache.size >= 256) stressCache.clear()
  stressCache.set(key, out)
  return out
}
