import { ver } from '../canvas/flow.ts'
import { type Axis, axisList } from '../tide/design.ts'
import { actors } from '../tide/pilot.ts'
import { isFork } from './forks.ts'
import type { Custom } from './context.tsx'
import { offersOf } from './concepts.ts'
import type { Line } from './line.ts'

// Only address reproducible project references. Never put recorded user inputs or prompt text in the URL.
const integer = (q: URLSearchParams, key: string, min: number, max: number) => {
  const raw = q.get(key)
  if (!raw || !/^\d{1,8}$/.test(raw)) return
  const n = Number(raw)
  return n >= min && n <= max ? n : undefined
}
export function reviewIndex(q: URLSearchParams, count: number) {
  const n = integer(q, 'stage', 1, count)
  return n === undefined ? undefined : n - 1
}
export function restorePair(p: Line, q: URLSearchParams): Custom | undefined {
  const key = q.get('fork')
  const fork = isFork(key) ? key : undefined
  const repeat = q.get('lap') === '2' || fork === 'post'
  const [head, prior] = p.versions.filter(x => x.d.cycle === 'return')
  const implicit = fork && !q.has('v1') && !q.has('v2') && p.versions[0] ? ver(p.versions[0].no) : null
  const a = q.get('v1') || implicit,
    b = q.get('v2') || implicit
  if (!a && !b && repeat && head && prior) return { a: ver(prior.no), b: ver(head.no), repeat: true }
  if (!a || !b) return
  const keys = new Set([
    ...p.versions.map(x => ver(x.no)),
    ...p.order.rank.map(k => 'verb-' + k),
    ...offersOf(p).map(o => o.id),
    ...p.rounds.flatMap(r => r.candidates.map((_, i) => 'r' + r.no + '-' + i)),
  ])
  if (!keys.has(a) || !keys.has(b)) return
  const r = p.rounds.find(
    x => a === 'r' + x.no + '-0' && x.candidates.some((_, i) => i > 0 && b === 'r' + x.no + '-' + i),
  )
  const axis = q.get('axis') as Axis
  return {
    a,
    b,
    repeat,
    same: !fork && q.get('same') === '1',
    ...(fork && !b.startsWith('verb-') ? { fork, hesitate: fork === 'route' && q.get('wait') === '1' } : {}),
    white: q.get('white') === '1',
    strategy: actors.find(x => x === q.get('styleA')),
    second: actors.find(x => x === q.get('styleB')),
    frame: integer(q, 'at', 0, 999999),
    seed: integer(q, 'seed', 1, 99999999),
    ...(r
      ? {
          round: r.no,
          candidate: r.candidates.findIndex((_, i) => b === 'r' + r.no + '-' + i),
          axis: axisList.includes(axis) ? axis : undefined,
        }
      : {}),
  }
}
export const pairKeys = [
  'v1',
  'v2',
  'lap',
  'styleA',
  'styleB',
  'at',
  'seed',
  'white',
  'same',
  'fork',
  'wait',
] as const
export function writePair(q: URLSearchParams, c: Custom) {
  for (const key of pairKeys) q.delete(key)
  for (const key of ['round', 'axis', 'candidate']) q.delete(key)
  if (c.a.startsWith('human-') || c.b.startsWith('human-')) return
  q.set('v1', c.a)
  q.set('v2', c.b)
  if (c.repeat) q.set('lap', '2')
  if (c.fork) {
    q.set('fork', c.fork)
    if (c.fork === 'route' && c.hesitate) q.set('wait', '1')
  } else if (c.same) q.set('same', '1')
  if (c.white) q.set('white', '1')
  if (c.seed) q.set('seed', String(c.seed))
  if (c.frame !== undefined) q.set('at', String(c.frame))
  if (c.strategy) q.set('styleA', c.strategy)
  if (c.second) q.set('styleB', c.second)
  if (c.axis && c.round && c.a === 'r' + c.round + '-0' && c.b === 'r' + c.round + '-' + c.candidate)
    q.set('axis', c.axis)
}
// File-oriented browsers may forbid updating the history of a file URL.
export function remember(change: (q: URLSearchParams) => void) {
  try {
    const u = new URL(location.href)
    change(u.searchParams)
    if (u.href !== location.href) history.replaceState(null, '', u)
  } catch {}
}
