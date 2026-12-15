import type { Line } from './line.ts'
import { type Design, checkDesign, fingerprint } from '../tide/design.ts'
import { type Game, create, tick, J, K, JUMP, L } from '../tide/world.ts'
import { hash } from '../tide/pilot.ts'
import { encode, decode, validTrace } from '../tide/survey.ts'
import { type Lane, challengeRooms, levelEntry, trialSeed } from './levels.ts'
import { bow, payout } from '../tide/voyage.ts'
export const observationLimit = 90 * 60
export type Attempt = { keys: string; end: string }
export type FieldSession = { d: Design; segment: number; at: number; first: Attempt; again?: Attempt }
export function reached(g: Game) {
  return !!(g.board?.won || g.flight?.done || g.voyage?.won || g.finish || g.screen === 'won')
}
export function trialEnded(g: Game) {
  return reached(g) || g.screen === 'lost' || g.t >= observationLimit
}
export function capture(g: Game, keys: number[]): Attempt {
  return { keys: encode(keys), end: hash(g) }
}
function verify(d: Design, segment: number, a: Attempt) {
  if (
    !a ||
    typeof a.keys !== 'string' ||
    !a.keys.length ||
    a.keys.length > observationLimit ||
    !validTrace(d, a.keys) ||
    typeof a.end !== 'string' ||
    a.end.length > 128
  )
    throw Error('缺少独立试玩的有效按键。')
  const special = d.sigil || d.voyage || d.wind
  const g = create(d, trialSeed, special ? { room: challengeRooms[segment] } : { solo: true, room: 1 })
  let first = 0,
    actions = 0,
    undo = 0,
    reset = 0,
    changes = 0,
    last = 0,
    pause = 0,
    previous = 0
  for (const n of decode(a.keys)) {
    if (trialEnded(g) || (g.flight && n & (J | K))) throw Error('试玩包含额外输入或引航。')
    const edge = n & ~g.prior
    if (edge) {
      if (!first) first = g.t + 1
      if (previous && previous !== edge) changes++
      previous = edge
      pause = Math.max(pause, g.t - last)
      last = g.t + 1
      actions++
      if (g.board || g.voyage) {
        if (edge & L) undo++
        if (edge & JUMP) reset++
      } else if (g.flight && edge & L) reset++
    }
    tick(g, n)
  }
  if (!actions || hash(g) !== a.end || g.t !== a.keys.length) throw Error('独立试玩无法复现。')
  return {
    passed: reached(g),
    actions,
    first,
    undo,
    reset,
    changes,
    pause: Math.max(pause, g.t - last),
    frames: g.t,
    prize: g.voyage?.won ? payout(bow(g.voyage)) : undefined,
  }
}
export function fieldResult(session: FieldSession) {
  const { d, segment, first, again } = session
  checkDesign(d)
  if (
    !Number.isSafeInteger(session.at) ||
    session.at < 0 ||
    !Number.isInteger(segment) ||
    segment < 0 ||
    segment > 2
  )
    throw Error('独立试玩场景不合法。')
  return { first: verify(d, segment, first), again: again ? verify(d, segment, again) : undefined }
}
export const fieldGame = (lane: Lane, segment: number) => create(lane.d, trialSeed, levelEntry(lane, segment))
export function sameSession(a: FieldSession, b: FieldSession) {
  return a.segment === b.segment && fingerprint(a.d) === fingerprint(b.d) && a.first.keys === b.first.keys
}
export function saveSession(p: Line, s: FieldSession): Line {
  if (p.job) throw Error('制作结束后再保存试玩。')
  fieldResult(s)
  if (p.field?.some(x => sameSession(x, s))) throw Error('该次操作已保存。')
  return { ...p, field: [s, ...(p.field || [])].slice(0, 48) }
}
const cache = new WeakMap<FieldSession, ReturnType<typeof fieldResult>>()
export function fieldCount(p: Line, lane: Lane, segment: number) {
  const found = (p.field || []).filter(x => x.segment === segment && fingerprint(x.d) === fingerprint(lane.d))
  const scores = found.map(x => {
    if (!cache.has(x)) cache.set(x, fieldResult(x))
    return cache.get(x)!
  })
  const groups = scores.filter(x => x.first.passed)
  return {
    total: scores.length,
    passed: groups.length,
    repeat: scores.filter(x => x.again).length,
    corrected: scores.filter(x => x.first.undo || x.first.reset).length,
    longest: scores.length ? Math.max(...scores.map(x => x.first.pause)) : 0,
    medianFirst: scores.map(x => x.first.first).sort((a, b) => a - b)[Math.floor(scores.length / 2)] ?? 0,
    switched: scores.filter(x => x.first.prize && x.again?.prize && x.again.prize !== x.first.prize).length,
  }
}
