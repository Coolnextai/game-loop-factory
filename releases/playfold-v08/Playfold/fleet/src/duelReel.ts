import { bounded, type Spec } from './rules.ts'
import {
  createDuel,
  stepDuel,
  refit,
  decodeEntry,
  neutral,
  type Blackbox,
  type Flare,
  type Skirmish,
} from './duel.ts'

// The replay director reads only recorded input. The feature camera cannot make
// the pilot invulnerable, create extra sparks or insert an event that didn't occur.
export type Moment = {
  leg: number
  at: number
  in: number
  out: number
  label: string
  x: number
  y: number
  toX: number
  toY: number
  rank: number
}
const interest: Partial<Record<Flare['kind'], [string, number]>> = {
  parry: ['回波反弹', 90],
  skim: ['极限侧闪', 91],
  break: ['破障', 43],
  ram: ['侧闪破障', 76],
  save: ['接驳', 24],
  hit: ['船体受损', 9],
  surf: ['借尾流', 162],
  link: ['联动破障', 45],
  upload: ['远传航迹', 36],
  cut: ['水滴掠过', 31],
}
function event(s: Skirmish, f: Flare): Moment | undefined {
  const m = interest[f.kind]
  if (!m) return
  const near = (key: Flare['kind'], ticks: number) =>
    s.drops.some(u => u.kind === key && s.tick - u.at < ticks)
  const body = f.kind === 'cut' || f.kind === 'skim'
  const p = body ? s.traces.find(t => s.tick - t.at >= 0 && s.tick - t.at < 36) : undefined
  const target = s.foes[s.focus]
  const end = p ? { x: p.x + 42 * p.vx, y: p.y + 42 * p.vy } : { ...(target || f) }
  const linked = f.kind === 'break' && f.source === 'deflection'
  const riding = f.kind === 'surf'
  if (riding) {
    end.x = f.value === 1 ? f.vx : s.x
    end.y = f.value === 1 ? f.vy : s.y
  }
  const crossing = f.kind === 'skim' && !!p
  const rank =
    m[1] +
    (linked ? 93 : 0) +
    (crossing ? 26 : 0) +
    (f.kind === 'parry' && target ? 22 : 0) +
    (near('dodge', 24) ? 8 : 0)
  const at = linked ? ([...s.drops].reverse().find(e => e.kind === 'parry')?.at ?? s.tick) : s.tick
  return {
    leg: s.stage,
    at,
    in: Math.max(0, at - 91),
    out: at + 83,
    label: riding
      ? ['尾流截获航迹', '尾流破障', '借尾流'][f.value]
      : linked
        ? '回波破障'
        : crossing
          ? '与水滴交错'
          : m[0],
    x: s.x,
    y: s.y,
    toX: linked ? f.x : end.x,
    toY: linked ? f.y : end.y,
    rank,
  }
}
export function highlight(spec: Spec, tape: Blackbox) {
  const s = createDuel(spec)
  let best: Moment | undefined
  for (let i = 0; i < tape.legs.length; i++) {
    const leg = tape.legs[i]
    let index = 0,
      input = neutral()
    while (s.state === 'playing') {
      const u = leg.actions[index]
      if (u && u[0] === s.tick) {
        input = decodeEntry(u)
        index++
      }
      stepDuel(s, input)
      for (const f of s.drops)
        if (f.at === s.tick) {
          const m = event(s, f)
          if (m && (!best || m.rank > best.rank)) best = m
        }
    }
    if (best?.leg === i) best.out = Math.min(s.tick, best.out)
    if (leg.refit == null || !refit(s, leg.refit)) break
  }
  return best
}
export function playFrom(spec: Spec, tape: Blackbox, clip: Moment) {
  const s = createDuel(spec)
  let input = neutral(),
    index = 0
  for (let i = 0; i <= clip.leg; i++) {
    const leg = tape.legs[i]
    input = neutral()
    index = 0
    while (s.state === 'playing' && (i < clip.leg || s.tick < clip.in)) {
      const u = leg.actions[index]
      if (u && u[0] === s.tick) {
        input = decodeEntry(u)
        index++
      }
      stepDuel(s, input)
    }
    if (i < clip.leg && leg.refit != null) refit(s, leg.refit)
  }
  return { s, index, input }
}
export const filmRate = (clip: Moment, tick: number) => {
  const k = bounded((Math.abs(clip.at + 4 - tick) - 9) / 30)
  return 0.185 + 0.74 * k * k * (3 - 2 * k)
}
