import { type Sea, type Route, type Voyage, payout, chart, isolatedWeave, voyageKey } from './voyage.ts'

export type Duel = { dust: string; shield: string }
export function witnesses(sea: Sea) {
  const first = new Map<string, Route>()
  const found = new Map<string, Duel>()
  for (const path of sea.solutions) {
    // Change a single decision before the final step. Both sides must win with
    // identical later inputs, without another F or undo. No multiplicity bonus.
    for (let i = 1; i < path.keys.length - 1; i++) {
      const prefix = path.keys.slice(0, i),
        tail = path.keys.slice(i + 1)
      if (prefix.includes('F') || tail.includes('F') || found.has(prefix)) continue
      const key = prefix + '|' + tail
      const prior = first.get(key)
      if (!prior) first.set(key, path)
      else if (payout(prior) !== payout(path)) {
        found.set(
          prefix,
          payout(path) === 'dust'
            ? { dust: path.keys, shield: prior.keys }
            : { dust: prior.keys, shield: path.keys },
        )
      }
    }
  }
  return found
}

// Symmetric selection before randomising order. An arbitrary new branch may
// never be available in the tutorial. Do not prime a route or reveal its reward.
type Board = { lap: number; phase: number }
const matched = new Map<string, Board | undefined>()
export function blindBoard(a?: Voyage, b?: Voyage) {
  if (!a || !b || !isolatedWeave(a, b)) return
  const token = [voyageKey(a), voyageKey(b)].sort().join('|')
  if (matched.has(token)) return matched.get(token)
  if (matched.size >= 64) matched.delete(matched.keys().next().value!)
  for (let phase = 0; phase < 3; phase++)
    for (let lap = 0; lap < 26; lap++) {
      const x = witnesses(chart(a, phase, lap)),
        y = witnesses(chart(b, phase, lap))
      if (x.size !== y.size || Array.from(x.keys()).some(k => !y.has(k))) {
        const board = Object.freeze({ phase, lap })
        matched.set(token, board)
        return board
      }
    }
  matched.set(token, undefined)
}
