import {
  interference,
  type Plan,
  advance,
  create,
  command,
  upcoming,
  obscured,
  helpFor,
  remaining,
  random,
  MAX_ECHO,
  partner,
  type Routing,
  departed,
  precision,
  active,
  makeSchedule,
  type Frame,
  type Spec,
  type Key,
  type Command,
  type Schedule,
} from './rules.ts'

export const pilots = ['idle', 'panic', 'early', 'reserve', 'focus'] as const
export type Pilot = (typeof pilots)[number] | 'cinema'
export const pilotNames = {
  idle: '不下令',
  panic: '盲目散阵',
  early: '见警就散',
  reserve: '留给连击',
  focus: '临界指挥',
  cinema: '观战',
}
export function pilot(
  spec: Spec,
  style: Pilot,
  schedule: Schedule = makeSchedule(spec),
  plan?: Plan,
  listen?: number,
  interval?: number,
  strategy?: 'bond' | 'store' | 'replenish',
): Frame {
  const f = create(spec, schedule, plan)
  const toss = random(spec.seed ^ 0x16b897)
  const act = (key: Key) => command(f, key)
  if (style === 'idle') return advance(f, schedule.duration)
  for (const w of schedule.waves) {
    const { start, i } = w
    advance(f, start + 0.1)
    if (style === 'panic') {
      // Negative control. Ignores both target identity and timing.
      for (let n = 0; n < 3; n++) {
        advance(f, start + 0.25 + n * 0.21)
        act(Math.floor(toss() * 5) as Key)
      }
      continue
    }
    if (strategy && spec.logistics && !f.assignment && f.power >= 2) {
      if (strategy === 'bond') {
        // Only the current public hints and live roster are visible here.
        const candidates = [...new Set([...remaining(f), 0, 1, 2, 3, 4])].filter(
          i => i !== departed(f) && f.units[i],
        )
        if (candidates.length >= 2) act(('bond' + candidates[0] + candidates[1]) as Routing)
      } else act(strategy)
    }
    let fire = start + 0.18 + toss() * 0.23
    // Scripted actors receive the same public warning set as a human.
    // Position and time of the first strike are public. Decoys conceal target order until 'clear'.
    const first = upcoming(f)!.at
    const precise = style === 'focus'
    const fallback = style === 'early'
    const cinema = style === 'cinema'
    const conserve = style === 'reserve'
    // Optional response offset (seconds) to a public cue. Keep the route and
    // the subsequent decision cadence identical in a paired control run.
    const listenAt = listen ?? (cinema && spec.counter && i === 4 ? 0.075 : undefined)
    if (listenAt != null && w.feints.length && f.sync && style !== 'early') {
      const beat = interference(spec, w)
      const attempt = beat.center + listenAt
      if (attempt > f.t && attempt < w.clear) {
        advance(f, attempt)
        act('sync')
        fire = attempt + (interval ?? 0.31)
      }
    }
    const delay = interval ?? (fallback ? 0.54 : conserve ? 0.36 : 0.23)
    while (active(f) && fire < w.end) {
      advance(f, fire)
      if (!active(f)) break
      const fog = obscured(f),
        markers = remaining(f)
      const count = w.hits.length - f.index
      const urgent = upcoming(f)!.at - fire
      const strong = style === 'focus' && (count >= 3 || (count >= 2 && f.stock < 2))
      if (
        f.power >= MAX_ECHO &&
        (cinema
          ? i >= 9 && count >= 3
          : conserve
            ? count >= 3 || (count >= 2 && f.stock < 2) || i === 3
            : fallback
              ? i > 1
              : strong)
      ) {
        if (!cinema || first - fire < 1.27) {
          act('echo')
          break
        }
      } else if (fog && !fallback) {
        if (f.sync && (count > 2 || i === 4 || (cinema && i === 7)) && first - fire > 1.3) {
          act('sync')
        }
      } else if (f.stock && (!precise || urgent <= precision(spec) - 0.06)) {
        const free = markers.filter(x => f.units[x] > 0 && !helpFor(f, x))
        // The director intentionally shows both a clean dodge and an impact.
        const skip = cinema && [1, 3, 5, 6, 8].includes(i)
        const allowed = free.filter(x => !skip || x !== markers[0] || f.index > 0)
        const possible = allowed.map(x => ({ x, pair: partner(f, x) }))
        const two = possible.find(x => free.indexOf(x.pair) > free.indexOf(x.x))
        const chosen = two && !fallback ? two : possible[0]
        if (chosen && (!cinema || urgent < 1.63)) {
          const key = chosen.x as Key
          act(key)
        }
      }
      fire += delay + toss() * 0.075
    }
  }
  return advance(f, schedule.duration)
}
// Replays are always based on the exact input log, never the actor's current policy.
export class Transport {
  spec: Spec
  log: Command[]
  f: Frame
  cursor: number
  plan?: Plan
  constructor(spec: Spec, log: Command[], plan?: Plan) {
    this.spec = spec
    this.log = log
    this.plan = plan && { ...plan }
    this.f = create(spec, undefined, this.plan)
    this.cursor = 0
  }
  seek(t: number) {
    if (t < this.f.t) {
      this.f = create(this.spec, this.f.schedule, this.plan)
      this.cursor = 0
    }
    while (this.cursor < this.log.length && this.log[this.cursor].t <= t) {
      const op = this.log[this.cursor++]
      advance(this.f, op.t)
      if (command(this.f, op.key)) throw Error('回放指令失配')
    }
    return advance(this.f, t)
  }
}
