// Transfer task. This controller is deliberately absent from rule synthesis,
// initial selection and vetoes. It re-plans after every move, with no solver
// access, no undo and no future inputs beyond its horizon.
import { type Sea, type Route, type Helms, payout, controlsFor, sail, withWeave } from '../../tide/voyage.ts'
import { type Weave } from '../../tide/weave.ts'
import type { ChartSet } from './agency.ts'
type Goal = 'dust' | 'shield'
export type PlanCase = {
  lap: number
  phase: number
  prefix: string
  goal: Goal
  one: boolean
  two: boolean
  full: boolean
  keys: string
}
function estimate(sea: Sea, r: Route, target: Goal) {
  if (r.keys.length === sea.cells.length) return payout(r) === target ? 10000 : 9000
  const margin = (r.amber - r.jade) * (target === 'dust' ? 1 : -1)
  const lights = Math.min(sea.goal, r.amber + r.jade)
  return lights * 100 + margin * 4 - r.used
}
function pick(sea: Sea, r: Route, target: Goal, steps: number) {
  let score = -Infinity,
    move: Helms | undefined
  for (const button of controlsFor(sea.config)) {
    const next = sail(sea, r, button)
    if (typeof next === 'string') continue
    const value =
      steps === 1 || next.keys.length === sea.cells.length
        ? estimate(sea, next, target)
        : pick(sea, next, target, steps - 1).score
    if (value > score) {
      score = value
      move = button
    }
  }
  return { move, score }
}
export function aimFor(sea: Sea, initial: Route, target: Goal, steps: number) {
  let route = initial
  while (route.keys.length < sea.cells.length) {
    const key = pick(sea, route, target, steps).move
    if (!key) return
    const next = sail(sea, route, key)
    if (typeof next === 'string') return
    route = next
  }
  return payout(route) === target ? route.keys : undefined
}
export function planning(set: ChartSet, w?: Weave) {
  const rows: PlanCase[] = []
  for (const { sea: plain, lap, turns } of set) {
    const sea = w ? withWeave(plain, w) : plain
    for (const { route, early } of turns) {
      if (!early) continue
      for (const goal of ['dust', 'shield'] as const) {
        const keys = aimFor(sea, route, goal, sea.cells.length)
        rows.push({
          lap,
          phase: sea.phase,
          prefix: route.keys,
          goal,
          keys: keys || '',
          one: !!aimFor(sea, route, goal, 1),
          two: !!aimFor(sea, route, goal, 2),
          full: !!keys,
        })
      }
    }
  }
  return rows
}
export function planningContrast(base: PlanCase[], after: PlanCase[]) {
  if (
    base.length !== after.length ||
    base.some((x, i) => {
      const b = after[i]
      return x.goal !== b.goal || x.phase !== b.phase || x.lap !== b.lap || x.prefix !== b.prefix
    })
  )
    throw Error('两次规划任务的起点不同。')
  const count = (key: 'one' | 'two' | 'full') => after.filter(x => x[key]).length
  const needsPlan = after.filter(x => x.full && !x.one).length
  const newGoals = after.filter((x, i) => x.full && !base[i].full)
  return {
    tasks: after.length,
    one: count('one'),
    two: count('two'),
    full: count('full'),
    needsPlan,
    gained: newGoals.length,
    requiresPlanning: newGoals.filter(x => !x.one).length,
    lost: base.filter((x, i) => x.full && !after[i].full).length,
    lostOne: base.filter((x, i) => x.one && !after[i].one).length,
    gainedOne: after.filter((x, i) => x.one && !base[i].one).length,
  }
}
