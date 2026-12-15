import { caseId, type ChartSet, type Observation } from './agency.ts'

// A conservative second denominator. Merge histories at the same step on
// one board with the same lanes, momentum, lights and spend. A last-action
// trigger can distinguish two merged states. Credit that group at most once.
export function positions(group: ChartSet, x: Observation) {
  const total = new Set<string>(),
    forked = new Set<string>(),
    deep = new Set<string>()
  for (const [i, row] of group.entries())
    for (const t of row.turns) {
      if (!t.early) continue
      const { keys, lanes, wake, amber, jade, used } = t.route
      const token = [i, keys.length, ...lanes, wake, amber, jade, used].join('/')
      total.add(token)
      if (!x.forks.has(caseId(i, keys))) continue
      forked.add(token)
      if (row.sea.cells.length - keys.length >= 3) deep.add(token)
    }
  return { states: total.size, distinctForks: forked.size, deep: deep.size }
}
