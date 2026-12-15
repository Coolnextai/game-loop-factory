import { incident } from './incident.ts'
import { type Point, type Spec, areaCount, hand, type Route } from './rules.ts'
import {
  type Game,
  DASH,
  CAST,
  LEFT,
  RIGHT,
  JUMP,
  DOWN,
  ONE,
  TWO,
  RETRY,
  tick,
  start,
  practice,
  summary,
  tuned,
  needed,
  onBeat,
  till,
  openGate,
  hashGame,
  glow,
  found,
  STILL,
} from './game.ts'
export type Style =
  | 'guide'
  | 'pilgrim'
  | 'novice'
  | 'steady'
  | 'swift'
  | 'tap'
  | 'one'
  | 'noCast'
  | 'noBack'
  | 'wander'
export const playerNames: Record<Style, string> = {
  guide: '路线演示',
  pilgrim: '全收集路线',
  novice: '初次上手',
  steady: '稳健观察',
  swift: '快速连奏',
  tap: '交替连按',
  one: '单键连按',
  noCast: '教学后只回身',
  noBack: '只拨弦',
  wander: '只移动',
}
const signKey = (dx: number) => (dx > 0 ? RIGHT : LEFT)
const noise = (x: number) => {
  x = Math.imul(x ^ 0x52dce729, 0x21f0aaad)
  x = Math.imul(x ^ (x >>> 16), 0x735a2d97)
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296
}
function towards(g: Game, q: Point, allowDrop = true) {
  let target = q
  // Find intermediate landings if the target needs multiple jumps.
  if (g.floor && g.y - q.y > 195) {
    const steps = g.zone.platforms.filter(p => p.y >= g.y - 195 && p.y < g.y && p.y >= q.y)
    const ramp = steps.sort((a, b) => a.y - b.y)[0]
    if (ramp) target = { x: Math.max(ramp.left + 68, Math.min(ramp.right - 68, q.x)), y: ramp.y }
  }
  const dx = target.x - g.x,
    h = g.y - target.y
  const decay = g.floor ? 1.64 : 0.68
  const stop = g.dx * (Math.abs(g.dx) / decay - 0.5) * 0.5
  let input = Math.abs(dx - stop) > 8 ? signKey(dx - stop) : 0
  const floor = g.zone.platforms.find(p => p.y === g.ledge && g.x > p.left - 12 && g.x < p.right + 12)
  const distance = floor ? (dx > 0 ? floor.right - g.x : g.x - floor.left) : 0
  const ditch =
    Math.abs(dx) > distance + 16 &&
    !g.zone.platforms.some(p => p.y === g.ledge && Math.abs(dx) < distance + 22)
  if (
    g.floor &&
    h < -45 &&
    allowDrop &&
    Math.abs(dx) <= 94 &&
    g.zone.platforms.some(p => p.y > g.y && p.left < g.x && p.right > g.x)
  )
    input |= DOWN
  else if (
    (!g.floor && g.dy < 0) ||
    ((g.floor || g.coyote) &&
      ((h > 13 && Math.abs(dx) < (h >= 125 ? 175 : 203)) ||
        (ditch && distance < 42 && h >= -16) ||
        (ditch &&
          distance < 14 &&
          h < -16 &&
          !g.zone.platforms.some(p => p.y === target.y && p.left < g.x && p.right > g.x))))
  )
    input |= JUMP
  return input
}
export function pilot(style: Style = 'guide', variant = 0) {
  let line = 0,
    key = '',
    startAt = 0,
    align = 0,
    attempt = 0,
    oldShadows = 0
  return (g: Game) => {
    const collector = style === 'pilgrim',
      guided = style === 'guide' || collector,
      rookie = style === 'novice',
      swift = style === 'swift'
    const entropy = g.seed * 883 + variant * 511 + g.stage * 281 + g.step * 1831
    if (g.phase === 'won') return 0
    if (g.phase === 'fallen') return guided && g.t - g.spawnT > 50 && g.retries < 2 ? RETRY : 0
    if (g.phase !== 'play')
      return g.t - g.spawnT < (guided ? 80 : 15)
        ? 0
        : (g.seed + (g.phase === 'gift' ? Math.floor(g.seed / 2) : 0) + variant) % 2
          ? ONE
          : TWO
    if (g.frozen) return 0
    const id = [g.stage, g.step, g.spawnT].join('-')
    if (id !== key) {
      key = id
      align = 0
      attempt = 0
      line = 0
      startAt = g.t
    }
    if (style === 'one' || style === 'tap' || style === 'wander') {
      const dx = g.t % 320 < 160 ? RIGHT : LEFT
      return (
        dx |
        (style !== 'one' && g.t % 65 < 26 ? JUMP : 0) |
        (style !== 'wander' && g.t % 22 === 0 ? DASH : 0) |
        (style === 'tap' && g.t % 22 === 15 ? CAST : 0)
      )
    }
    const pause = guided ? (g.step ? 27 : 47) : rookie ? 26 + Math.floor(noise(entropy) * 47) : swift ? 3 : 16
    if (g.t - startAt < pause && (g.step === 0 || g.floor) && !g.echo) return 0
    if (collector && !found(g) && !g.echo && g.step === [2, 0, 1, 1, 0, 1][g.stage] && g.t - startAt < 450) {
      const bird = g.zone.bird
      if (g.harmony >= 2 && !g.still && g.waves.length && !(g.input & STILL)) return STILL
      return towards(g, { x: bird.x, y: bird.y + hand })
    }
    if (openGate(g)) return towards(g, g.zone.door)
    const f = g.zone.phrases[g.step],
      dir = Math.sign(f.end.x - f.start.x)
    const delay = rookie ? 10 + Math.floor(noise(entropy + attempt) * 16) : swift ? 0 : guided ? 7 : 4
    const snap = guided && g.stage === 4 && g.step === 1 ? Math.min(0, 654 + g.spec.dash - f.start.x) : 0
    const bias =
      snap +
      (f.shift?.dx || 0) +
      (noise(entropy + attempt * 302) - 0.5) * (rookie ? 146 : swift ? 66 : guided ? 0 : 49)
    if (!g.echo) {
      align = 0
      const segment = g.zone.platforms.find(
        p => p.y === f.start.y && f.start.x >= p.left && f.start.x <= p.right,
      )
      const a = {
        x: segment ? Math.min(segment.right - 22, Math.max(segment.left + 22, f.start.x + bias)) : f.start.x,
        y: f.start.y,
      }
      if (g.floor && Math.abs(g.x - a.x) < (rookie ? 26 : 17) && Math.abs(g.y - a.y) < 8) {
        if (g.cool > 0) return 0
        if (g.input & DASH) return 0
        return signKey(dir) | DASH
      }
      return towards(g, a)
    }
    if (oldShadows !== g.shadows) {
      oldShadows = g.shadows
      line = 0
      align = 0
      attempt++
    }
    if (g.dash > 0) return signKey(dir)
    const want = needed(g)
    const after = g.zone.phrases[g.step + 1]?.start || g.zone.door
    // All variants require K at the very first tutorial bell. Start the J-only intervention afterwards.
    const returnOnly = style === 'noCast' && g.completed > 0
    const back =
      returnOnly ||
      (style !== 'noBack' &&
        (want === 'back' ||
          (want === 'either' &&
            (g.spec.voice === 'free' && swift
              ? g.last === 'forward'
              : Math.abs(after.x - g.echo.x) + 24 < Math.abs(after.x - g.x)))))
    const movement = towards(g, f.end, true)
    if (style === 'steady' && g.harmony >= 2 && !g.still && !(g.input & STILL)) {
      const danger = g.waves.some(w => !w.passed && w.start > g.local && w.start - g.local <= 14)
      if ((danger && (!tuned(g) || !onBeat(g))) || (g.zone.boss && tuned(g) && !onBeat(g)))
        return movement | STILL
    }
    if (tuned(g)) {
      align++
      if (
        swift &&
        g.spec.counter > 0 &&
        g.floor &&
        till(g) > 30 &&
        g.waves.some(
          w =>
            !w.passed && w.start - g.local > g.spec.counter + 1 && w.start - g.local <= g.spec.counter + 12,
        )
      )
        return 0
      if (onBeat(g) && align > delay && !(g.input & (DASH | CAST))) {
        if (rookie && noise(entropy + g.shadows * 63) < 0.3 && line++ === 0) return back ? CAST : DASH
        return back ? DASH : CAST
      }
      if (g.floor && align > 1 && Math.abs(g.x - f.end.x) < 64) return 0
    } else align = 0
    if (till(g) < 9 || (g.t - g.echo.born > 154 && !tuned(g) && !glow(g))) {
      if (!returnOnly && !(g.input & CAST)) return CAST
      if (returnOnly && !(g.input & DASH)) return DASH
    }
    return movement
  }
}
export const maxTicks = 60 * 140
export function attempt(
  s: Spec,
  seed: number,
  style: Style,
  options: { variant?: number; practice?: number; record?: boolean; cap?: number; hard?: boolean } = {},
) {
  const g = options.practice
    ? practice(s, options.practice, seed % 2 ? 'garden' : 'canal', seed, options.hard)
    : start(s, seed, options.hard)
  const next = pilot(style, options.variant),
    trace: number[] = []
  let prevStep = -1,
    last = 0
  const stages = Array(areaCount).fill(-1) as number[]
  const max = options.cap || maxTicks
  let longest = 0
  for (let t = 0; t < max; t++) {
    const id = g.stage * 20 + g.step
    if (id !== prevStep) {
      last = t
      prevStep = id
    }
    if (stages[g.stage] === -1) stages[g.stage] = t
    longest = Math.max(longest, t - last)
    if (longest > (style === 'guide' || style === 'pilgrim' ? 1150 : 790)) break
    const input = next(g)
    if (options.record) trace.push(input)
    tick(g, input)
    if (g.phase === 'won' || (g.phase === 'fallen' && style !== 'guide' && style !== 'pilgrim')) break
  }
  return {
    result: summary(g),
    error: incident(g),
    longest,
    stages,
    trace,
    hash: options.record ? hashGame(g) : '',
    step: g.step,
    phase: g.phase,
  }
}
export function replay(s: Spec, seed: number, trace: number[], n = trace.length, hard = false) {
  const g = start(s, seed, hard)
  for (let i = 0; i < n && i < trace.length; i++) tick(g, trace[i])
  return g
}
const demoSeeds = [7, 12, 21, 28, 33, 44, 58, 67, 77, 81, 100, 123, 200, 411, 442, 607]
export function witness(s: Spec, route?: Route, allBirds = false) {
  for (const seed of demoSeeds) {
    if (route && (seed % 2 ? 'garden' : 'canal') !== route) continue
    const r = attempt(s, seed, allBirds ? 'pilgrim' : 'guide', { record: true })
    if (r.result.won && !r.result.retries && (!allBirds || r.result.birds === 6)) return { ...r, seed }
  }
  return null
}
// Find the genuine beginning of a phrase. The returned prefix is just a list of legal player inputs.
export function cue(s: Spec, route: Route, stage: number, line: number) {
  const demo = witness(s, route)
  if (!demo) return
  const g = start(s, demo.seed)
  for (let i = 0; i < demo.trace.length; i++) {
    if (g.stage === stage && g.phase === 'play' && g.step === line && !g.frozen)
      return { seed: g.seed, trace: demo.trace.slice(0, i) }
    tick(g, demo.trace[i])
  }
}
