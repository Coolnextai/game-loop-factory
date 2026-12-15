import {
  type Logic,
  type Layout,
  type Orb,
  type Action,
  actions,
  compile,
  openState,
  objective,
  packed,
  transition,
  remaining,
} from './sigil.ts'
export { findPath, type Route } from './sigil.ts'
export const orderings: Action[][] = [
  ['<', '>', 'J', 'K'],
  ['K', 'J', '>', '<'],
  ['J', '<', '>', 'K'],
  ['>', 'K', '<', 'J'],
]
export function reactive(
  l: Logic,
  a: Layout,
  limit: number,
  mode: 'goal' | 'lantern' | 'wander',
  seed = 3,
  tuning?: { seen: number; pair: number; noise: number },
): string {
  const m = compile(l)
  const seen = new Map<number, number>()
  let g = openState(m, a),
    s = ''
  let n = seed
  const rand = () => ((n = (Math.imul(n, 1664525) + 1013904223) | 0) >>> 0) / 4294967296
  for (let i = 0; i < limit; i++) {
    const buf: { state: Orb; key: Action; loss: number }[] = []
    for (const k of actions) {
      const x = transition(m, a, g, k)
      if (x === g || packed(g) === packed(x)) continue
      const score =
        mode === 'wander'
          ? 0
          : remaining(l, a, x) +
            (seen.get(packed(x)) || 0) * (tuning?.seen ?? 2) +
            Math.abs(x.x - x.y) * (tuning?.pair ?? (mode === 'lantern' ? 0.65 : 0))
      buf.push({ state: x, key: k, loss: score + rand() * (tuning?.noise ?? 0.94) })
    }
    if (!buf.length) break
    const win = buf.sort((c, b) => c.loss - b.loss)[0]
    g = win.state
    s += win.key
    if (objective(l, a, g)) break
    seen.set(packed(g), (seen.get(packed(g)) || 0) + 1)
  }
  return s
}
