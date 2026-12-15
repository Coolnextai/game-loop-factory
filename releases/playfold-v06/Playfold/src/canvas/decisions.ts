import { DASH, CAST, start, tick } from '../bell/game.ts'
import type { Spec } from '../bell/rules.ts'
import { attempt } from '../bell/pilot.ts'
import { type Session, unpack } from '../bell/session.ts'
import { tape } from './reel.ts'
import { drift, finish, decisionPoints } from '../bell/fork.ts'
export { drift, decisionPoints } from '../bell/fork.ts'
export function explore(spec: Spec, seed: number, session?: Session) {
  const hard = session?.hard || false
  const inputs = session ? unpack(session.inputs) : attempt(spec, seed, 'guide', { record: true }).trace
  const list = decisionPoints(spec, seed, inputs, hard)
  const best = list.reduce((n, r, i) => (r.important > list[n].important ? i : n), 0)
  return { spec, inputs, seed, list, best, hard }
}
export function split(row: ReturnType<typeof explore>, index: number) {
  const chosen = row.list[index]
  if (!chosen) return null
  const { spec, seed, inputs, hard } = row
  const initial = inputs.slice(0, chosen.at)
  const g = start(spec, seed, hard)
  for (const key of initial) tick(g, key)
  const lanes = [DASH, CAST].map(key => {
    const motion = inputs[chosen.at] & ~(DASH | CAST)
    const bits = [...initial, key | motion, ...Array(drift).fill(0)]
    const reel = tape(spec, seed, bits, hard)
    const outcome = finish(g, key, motion)
    return { ...outcome, reel, letter: key === DASH ? 'J' : 'K', word: key === DASH ? '回身' : '拨弦' }
  })
  return { lanes, chosen, begin: Math.max(0, chosen.at - 74), end: chosen.at + drift + 1, before: g }
}
