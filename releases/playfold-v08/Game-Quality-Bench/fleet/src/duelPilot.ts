import {
  canUpload,
  createDuel,
  stepDuel,
  refit,
  neutral,
  dist,
  project,
  type XY,
  type Control,
  type Skirmish,
  type Refit,
} from './duel.ts'
import { random, type Spec } from './rules.ts'
export type Doctrine = 'idle' | 'push' | 'tow' | 'archive' | 'timed' | 'relay' | 'drift' | 'slip' | 'cut'
export const doctrines: Doctrine[] = [
  'idle',
  'push',
  'tow',
  'archive',
  'timed',
  'relay',
  'drift',
  'slip',
  'cut',
]
// Pilots see only the debris, active beacons and telegraphs visible on screen.
// Inputs are held for a configurable reaction interval. No schedule or RNG lookahead.
export function duelPilot(seed: number, style: Doctrine, lag = 9) {
  const r = random(seed ^ 0x301cdf5b)
  let wait = 0,
    c = neutral(),
    stage = -1,
    goal = -1
  return (s: Skirmish): Control => {
    if (style === 'idle') return neutral()
    if (stage !== s.stage) {
      wait = 0
      goal = -1
      stage = s.stage
    }
    if (--wait > 0) return { ...c, guard: false, dash: false, relay: false }
    wait = Math.max(1, lag + Math.floor(r() * 6) - 2)
    const ride = style === 'slip' || style === 'cut'
    const guard = style !== 'push' && style !== 'drift'
    const seek = style !== 'tow' && style !== 'push'
    const careful = ride || style === 'relay' || style === 'timed' || style === 'archive' || style === 'tow'
    const choices = s.foes.filter(f => !f.crew).sort((a, b) => dist(s, a) - dist(s, b))
    const current = choices.find(f => f.id === goal) || choices[0]
    goal = current?.id ?? -1
    let p: XY = current || { x: 0, y: 0 }
    const record = s.core.ready && !s.core.got
    if (
      seek &&
      record &&
      (!current ||
        style === 'archive' ||
        ((ride || style === 'relay') && dist(s, s.core) < dist(s, current) + 4))
    )
      p = s.core
    let x = p.x - s.x,
      y = p.y - s.y,
      d = Math.hypot(x, y) || 1
    const push = current && current.seal > 0 && dist(s, current) < 8 && !s.upgrades.includes(2)
    const scale = d < 3 ? 0.09 : push ? 0.55 : 1
    x = (x / d) * scale
    y = (y / d) * scale
    let dash = false,
      parry = false
    let pulse = !!current && (!careful || s.heat < 76)
    if (guard) {
      for (const b of s.bolts) {
        if (b.kind !== 'gold') continue
        const vx = b.vx - s.vx,
          vy = b.vy - s.vy,
          dx = s.x - b.x,
          dy = s.y - b.y
        const t = (dx * vx + dy * vy) / (vx * vx + vy * vy || 1)
        if (t >= 0 && t < 18 && Math.hypot(dx - vx * t, dy - vy * t) < 5.4) parry = true
      }
      if (s.rings.some(t => !t.hit && dist(s, t) - (s.tick - t.at) * 0.32 < 4.8)) parry = true
    }
    if (!current && p !== s.core) {
      x = -s.y / 16
      y = s.x / 22
    }
    if (careful) {
      for (const t of s.traces) {
        if (t.hit) continue
        const near = project(t, s),
          left = near.at - s.tick
        if (left < -2 || left > 24 || near.offset > 4.8) continue
        const dir = (s.x - t.x) * t.vy - (s.y - t.y) * t.vx < 0 ? -1 : 1
        x = dir * t.vy
        y = -dir * t.vx
        if (Math.abs(s.x + x * 6) > 27 || Math.abs(s.y + y * 6) > 17) {
          x *= -1
          y *= -1
        }
        dash = left < 17
        break
      }
      if (s.upgrades.includes(2) && !dash && d >= 7 && d <= 14 && p === current && current?.seal) dash = true
    }
    if (ride && !s.dash && !s.rush) {
      for (const t of s.traces) {
        const q = project(t, s),
          left = q.at - s.tick
        if (t.hit || t.announce === s.wakeAt || q.offset > 7 || left < 0 || left > 48) continue
        if (left <= 17 && q.offset < 4.5) {
          x = -t.vx
          y = -t.vy
          dash = true
          pulse = style === 'cut' && !!current?.seal
        } else {
          const signed = (s.x - t.x) * t.vy - (s.y - t.y) * t.vx
          const dir = Math.sign(signed) * Math.min(0.7, Math.abs(signed) * 0.147)
          x = -dir * t.vy
          y = dir * t.vx
          dash = false
        }
        break
      }
    }
    const relay =
      (ride || style === 'relay' || style === 'archive') &&
      s.charge > 0 &&
      (canUpload(s) ||
        (s.foes.some(f => f.seal >= 3) &&
          (s.hull >= 3 || s.charge === 2 || s.stage === 2) &&
          (!s.traces.length || s.charge === 2)))
    c = { x, y, pulse, guard: parry, dash, aim: goal, relay }
    return c
  }
}
export function autoRefit(s: Skirmish, style: Doctrine): Refit {
  const pref: Refit[] =
    style === 'archive' || style === 'timed'
      ? [1, 2, 0]
      : style === 'push' || style === 'drift'
        ? [2, 0, 1]
        : [0, 1, 2]
  return pref.find(a => !s.upgrades.includes(a))!
}
export type Limits = {
  withoutGuard?: boolean
  withoutRelay?: boolean
  withoutDodge?: boolean
  withoutPulse?: boolean
}
export function trial(spec: Spec, style: Doctrine, lag = 9, limits: Limits = {}) {
  const s = createDuel(spec),
    bot = duelPilot(spec.seed, style, lag)
  let elapsed = 0
  while (s.state === 'playing') {
    const input = bot(s)
    stepDuel(s, {
      ...input,
      guard: input.guard && !limits.withoutGuard,
      dash: input.dash && !limits.withoutDodge,
      relay: input.relay && !limits.withoutRelay,
      pulse: input.pulse && !limits.withoutPulse,
    })
    elapsed++
    if ((s as Skirmish).state === 'refit') refit(s, autoRefit(s, style))
  }
  return { s, elapsed }
}
