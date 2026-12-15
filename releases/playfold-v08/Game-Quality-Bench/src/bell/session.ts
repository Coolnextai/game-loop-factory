import type { Spec } from './rules.ts'
import { type Game, type Take, tick, start, hashGame, summary } from './game.ts'

export type Feedback = 'again' | 'stuck' | 'flat'
export type Session = {
  session?: string
  spec: Spec
  seed: number
  hard: boolean
  assisted: boolean
  rated?: Feedback
  frames: number
  inputs: number[]
  result: Take
  hash: string
}
export const maxInputFrames = 60 * 60 * 24
export function pack(trace: number[]) {
  const result: number[] = []
  let last = -1
  for (const key of trace) {
    if (last === key) result[result.length - 1] += 1024
    else {
      result.push(key + 1024)
      last = key
    }
  }
  return result
}
export function unpack(values: number[]) {
  if (!Array.isArray(values) || values.length > maxInputFrames) throw new Error('输入记录过长')
  const out: number[] = []
  for (const v of values) {
    const n = Math.floor(v / 1024)
    if (!Number.isSafeInteger(v) || n < 1 || out.length + n > maxInputFrames) throw new Error('按键记录无效')
    for (let i = 0; i < n; i++) out.push(v % 1024)
  }
  return out
}
export function saveTake(g: Game, trace: number[], assisted: boolean, rated?: Feedback): Session {
  if (trace.length !== g.t || trace.length > maxInputFrames) throw new Error('这次记录超出可回放时长')
  return {
    spec: g.spec,
    seed: g.seed,
    hard: g.hard,
    assisted,
    rated,
    frames: g.t,
    inputs: pack(trace),
    result: summary(g),
    hash: hashGame(g),
  }
}
export function revisit(take: Session, spec = take.spec) {
  const g = start(spec, take.seed, take.hard)
  for (const key of unpack(take.inputs)) tick(g, key)
  return g
}
export function verifyTake(take: Session) {
  const g = revisit(take)
  return g.t === take.frames && hashGame(g) === take.hash
}
