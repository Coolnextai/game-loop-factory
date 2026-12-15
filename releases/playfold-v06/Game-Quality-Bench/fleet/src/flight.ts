// Local coordinates in the contact boat's corridor, forward positive. The simulation
// is headless. Three.js and the fallback plot receive the same positions on every tick.
import { bounded, random, type Spec } from './rules.ts'
export const HZ = 90
export const STEP = 1 / HZ
export const WIDTH = 19
export const HEIGHT = 11
export const INTEGRITY = 3
export type Leg = 'contact' | 'return' | 'carry'
export type Point = { x: number; y: number; s: number }
export type Ring = Point & { r: number; name: string }
export type Rock = Point & { r: number; dir: number; phase: number; roll: number; kind: number }
export type FlightSpec = Pick<Spec, 'seed' | 'hard' | 'deep' | 'pursuit'>
export type Crossing = { s: number; span: number; slope: number; sign: number }
export type Pass = Crossing & {
  index: number
  start: number
  origin: number
  dir: number
  spent?: number
  finish?: number
  clear?: boolean
}
export type Course = {
  deep: boolean
  id: Leg
  name: string
  hard: boolean
  seed: number
  length: number
  cruise: number
  turn: number
  limit: number
  gates: Ring[]
  rocks: Rock[]
  crossings: Crossing[]
  ghosts: number
}
export type Stick = { x: number; y: number; boost: boolean; ghost?: boolean }
export type Move = { step: number; dx: number; dy: number; up: 0 | 1; q?: 1 }
export type Call = {
  k:
    | 'hit'
    | 'miss'
    | 'gate'
    | 'near'
    | 'boost'
    | 'finish'
    | 'empty'
    | 'failed'
    | 'scan'
    | 'lockon'
    | 'ghost'
    | 'escaped'
    | 'crossed'
  step: number
  index: number
  exact?: boolean
  bonus?: boolean
}
export type Flight = {
  course: Course
  x: number
  y: number
  s: number
  vx: number
  vy: number
  v: number
  cell: number
  boost: number
  charging: boolean
  damage: number
  guard: number
  hit: number
  hits: number[]
  target: number
  signals: number
  perfect: number
  focus: number
  linked: number
  gained: number
  near: number
  step: number
  left: number
  result: 'flying' | 'arrived' | 'lost' | 'time'
  log: Move[]
  events: Call[]
  rock: number
  passes: Pass[]
  ghosts: number
  lastboost: number
  speed: number
  dist: number
}
export const neutral: Stick = { x: 0, y: 0, boost: false }
export const title = { contact: '近距接触', return: '折返救援', carry: '送出记录' }
const raw: Record<Leg, number[][]> = {
  contact: [
    [0, 0, 179, 4.22],
    [-10, 5.4, 492, 4.04],
    [10, -4.5, 817, 3.77],
  ],
  return: [
    [-7, -2.3, 141, 4.32],
    [9, 5.3, 349, 4.08],
    [-9, 6.2, 578, 4.14],
    [0, -6.1, 795, 4.16],
    [11, 3.7, 1004, 4.42],
  ],
  carry: [
    [3, 5.7, 182, 4.09],
    [-12, -3.6, 524, 3.8],
    [10, 4.4, 874, 3.77],
    [-7, 1.5, 1186, 3.98],
  ],
}
export function course(d: FlightSpec, id: Leg, credits = 0): Course {
  const key = d.seed ^ (id === 'contact' ? 154597 : id === 'return' ? 161323 : 66721)
  const r = random(key)
  const reflect = key % 2 ? 1 : -1
  const gates = raw[id].map(([x, y, s, rad], k) => ({
    name: (id === 'contact' ? '航标' : id === 'return' ? '接应点' : '接力点') + ' 0' + (k + 1),
    x: x === 0 && y === 0 ? 0 : reflect * x + (r() - 0.5) * 1.52,
    y: x === 0 && y === 0 ? 0 : y + (r() - 0.5) * 1.64,
    s,
    r: rad * (d.hard ? 0.83 : 1),
  }))
  const contact = id === 'contact',
    rescue = id === 'return'
  const length = contact ? 1010 : rescue ? 1150 : 1340
  const cruise = contact ? 26.5 : rescue ? 27.25 : 31.26
  const turn = d.hard ? 15.41 : 15.8
  const limit = contact ? 0 : (rescue ? 37.8 : 36.5) - (d.hard ? 3.9 : 0)
  const rocks: Rock[] = []
  // Always leave the line between two rings open, including over the object's drift cycle.
  // Hard mode narrows that margin rather than introducing unavoidable hits.
  function tryRock(s: number, off: number) {
    const next = gates.find(x => x.s > s)
    const past = [...gates].reverse().find(x => x.s < s) || { s: 0, x: 0, y: 0, r: 2.4 }
    const a = next || { s: length, x: 0, y: 0, r: 2.4 }
    const p = bounded((s - past.s) / (a.s - past.s))
    const centerX = past.x + (a.x - past.x) * p,
      centerY = past.y + (a.y - past.y) * p
    for (let i = 0; i < 14; i++) {
      const rad = 1.19 + r() * (contact ? 1.8 : 3.14)
      const x = off && i === 0 ? 0 : (r() - 0.5) * 2 * (WIDTH + 1)
      const y = off && i === 0 ? 0 : (r() - 0.5) * 2 * (HEIGHT + 1)
      const clearance = rad + (d.hard ? 4.32 : 5.51)
      const crowded = rocks.some(a => Math.abs(a.s - s) < 14 && Math.hypot(a.x - x, a.y - y) < a.r + rad + 3)
      if (Math.hypot(centerX - x, centerY - y) < clearance || crowded) continue
      rocks.push({
        x,
        y,
        s,
        r: rad,
        dir: r() - 0.5,
        phase: r() * 6.283,
        roll: r() - 0.5,
        kind: Math.floor(3 * r()),
      })
      break
    }
  }
  const delta = contact ? 76 : rescue ? 42 : 49
  for (let i = 0, s = contact ? 248 : 98; s < length - 64; i++, s += delta) {
    if (gates.some(g => Math.abs(g.s - s) < 29)) continue
    const n = contact ? 1 : d.hard ? 3 : 2
    for (let k = 0; k < n; k++) tryRock(s + k * 3.61, k === 0 && i % 3 === 1 ? 1 : 0)
  }
  rocks.sort((a, b) => a.s - b.s)
  // Both crossings are between two gates. Open a lane for a vertical dodge
  // after the lock, so random debris can't make the required manoeuvre fatal.
  const crossings: Crossing[] =
    d.pursuit && d.deep && !contact
      ? (rescue ? [462, 908] : [365, 1031]).map((s, i) => ({
          s,
          span: rescue ? 89 : 107,
          slope: i ? 0.21 * reflect : 0,
          sign: (i ? -1 : 1) * reflect,
        }))
      : []
  const debris = crossings.length
    ? rocks.filter(o => !crossings.some(x => o.s > x.s - x.span - 4 && o.s < x.s + 72))
    : rocks
  return {
    deep: !!d.deep,
    id,
    seed: d.seed,
    hard: d.hard,
    name: title[id],
    length,
    limit,
    cruise,
    turn,
    gates,
    rocks: debris,
    crossings,
    ghosts: crossings.length ? bounded(Math.floor(credits), 0, crossings.length) : 0,
  }
}
export const timeOf = (f: Flight) => f.step / HZ
export const seconds = (f: Flight) => f.course.limit + f.gained - timeOf(f)
export const need = (f: Flight) =>
  Math.max(0, (f.course.length - f.s) / Math.max(0.001, seconds(f)) - f.course.cruise)
export const gap = (f: Flight) => f.course.gates[f.target]
export const synchronized = (f: Flight) => (f.course.id === 'return' ? f.boost < 0.33 : f.boost > 0.53)
export const scanning = (f: Flight) =>
  f.course.deep && f.course.id === 'contact' && !gap(f) && f.focus < 1 && f.signals >= 2
export const sampleRadius = (f: Flight) => (f.course.hard ? 3.75 : 4.79)
export const aligned = (f: Flight) => Math.hypot(f.x, f.y) <= sampleRadius(f)
export const LOCK_SECONDS = 1.2
export function syncAward(f: Flight) {
  if (f.course.id !== 'carry' || !f.course.deep) return 0
  return synchronized(f) ? 1.7 : 0.42
}
export const speedOf = (f: Flight) => f.course.cruise * (1 + f.boost * 0.96)
export const clearRadius = (rock: Rock) => rock.r * 0.88 + 0.74
export const rockX = (rock: Rock, t: number) => rock.x + Math.sin(rock.phase + t * 0.46) * 1.32 * rock.dir
export const rockY = (rock: Rock, t: number) => rock.y + 0.61 * Math.sin(rock.phase - t * 0.47)
export function fly(c: Course): Flight {
  return {
    course: c,
    x: 0,
    y: 0,
    s: 0,
    vx: 0,
    vy: 0,
    v: c.cruise,
    cell: 100,
    boost: 0,
    charging: false,
    damage: 0,
    guard: 0,
    hit: -1000,
    hits: [],
    target: 0,
    signals: 0,
    perfect: 0,
    focus: 0,
    linked: 0,
    gained: 0,
    near: 0,
    step: 0,
    left: 0,
    result: 'flying',
    log: [],
    events: [],
    rock: 0,
    passes: [],
    ghosts: c.ghosts,
    lastboost: -1000,
    speed: c.cruise,
    dist: 0,
  }
}
function quant(v: number) {
  return Math.round(bounded(v || 0, -1, 1) * 127)
}
function call(f: Flight, k: Call['k'], index = -1, exact = false, bonus = false) {
  f.events.push({ k, step: f.step, index, exact, bonus })
}
function wish(f: Flight, input: Stick) {
  const dx = quant(input.x),
    dy = quant(input.y),
    up = input.boost ? 1 : 0
  const prev = f.log[f.log.length - 1]
  const q = input.ghost ? 1 : undefined
  if (!prev || prev.dx !== dx || prev.dy !== dy || prev.up !== up || prev.q !== q)
    f.log.push({ step: f.step, dx, dy, up, ...(q ? { q: 1 as const } : {}) })
  return f.log[f.log.length - 1]
}
// At the warning, the drop commits to a plane through the player's current
// position. It cannot track a later move. The second plane is banked.
// A single pulse may be spent per pass. A held key cannot spend both.
export function closing(f: Flight) {
  const p = f.passes.at(-1)
  return p && p.finish == null ? p : undefined
}
export const lane = (p: Pick<Pass, 'origin' | 'slope'>, x: number) => p.origin + p.slope * x
export const radius = (c: Course) => (c.hard ? 3.62 : 2.95)
export function crossingState(f: Flight) {
  const p = closing(f)
  if (!p) return null
  const center = lane(p, f.x)
  const miss = f.y - center
  const band = radius(f.course)
  const sign =
    center + band >= HEIGHT - 0.18
      ? -1
      : center - band <= -HEIGHT + 0.18
        ? 1
        : Math.abs(miss) > band * 0.65
          ? Math.sign(miss)
          : p.dir
  return {
    p,
    center,
    miss,
    sign,
    clear: p.spent != null || Math.abs(miss) >= radius(f.course),
    toGo: p.s - f.s,
    until: (p.s - f.s) / f.v,
  }
}
function intercept(f: Flight, move: Move) {
  const c = f.course,
    i = f.passes.length,
    next = c.crossings[i]
  if (next && f.s >= next.s - next.span) {
    const origin = f.y - next.slope * f.x
    const gate = gap(f)
    const dir = gate && gate.y - lane({ origin, slope: next.slope }, gate.x) > 0 ? 1 : -1
    const aim = f.y > HEIGHT - 5 ? -1 : f.y < -HEIGHT + 5 ? 1 : dir
    f.passes.push({ ...next, start: f.step, index: i, origin, dir: aim })
    call(f, 'lockon', i)
  }
  const p = closing(f)
  if (!p) return
  if (
    move.q &&
    move.step === f.step - 1 &&
    !f.log.at(-2)?.q &&
    move.step >= p.start &&
    p.spent == null &&
    f.ghosts > 0
  ) {
    f.ghosts--
    p.spent = f.step
    call(f, 'ghost', p.index)
  }
  if (f.s < p.s) return
  const delta = Math.abs(f.y - lane(p, f.x))
  const escaped = p.spent != null || delta >= radius(c)
  p.finish = f.step
  p.clear = escaped
  if (escaped) {
    const graze = p.spent == null && delta < radius(c) + 2.4
    if (graze) f.cell = Math.min(100, f.cell + 24)
    call(f, 'escaped', p.index, graze, p.spent != null)
  } else {
    // The boat catches the wake. The core never awards negative HP.
    if (f.guard <= 0) {
      f.damage++
      f.hit = f.step
      f.guard = 1.85
      f.cell = Math.max(0, f.cell - 21)
    }
    call(f, 'crossed', p.index)
  }
}
function update(f: Flight, move: Move) {
  const dt = STEP,
    c = f.course
  f.step++
  const now = timeOf(f)
  f.guard = Math.max(0, f.guard - dt)
  // The lateral jets have finite acceleration, with stronger damping on release.
  const factor = c.turn / Math.max(127, Math.hypot(move.dx, move.dy))
  const ax = (move.dx * factor - f.vx) * (move.dx ? 6.22 : 8.7)
  const ay = (move.dy * factor - f.vy) * (move.dy ? 6.22 : 8.7)
  f.vx += dt * ax
  f.vy += dt * ay
  f.x = bounded(f.x + f.vx * dt, -WIDTH, WIDTH)
  f.y = bounded(f.y + f.vy * dt, -HEIGHT, HEIGHT)
  if (Math.abs(f.x) === WIDTH) f.vx *= 0.63
  if (Math.abs(f.y) === HEIGHT) f.vy *= 0.63
  if (f.cell > 31) f.charging = false
  const firing = move.up && !f.charging && f.cell > 0
  if (firing && f.boost < 0.07 && now - f.lastboost > 0.37) {
    f.lastboost = now
    call(f, 'boost')
  }
  f.boost += (+firing - f.boost) * (firing ? 5.2 : 3.7) * dt
  f.cell = bounded(f.cell + dt * (firing ? -22.8 : 12.4), 0, 100)
  if (f.cell === 0 && !f.charging) {
    f.charging = true
    call(f, 'empty')
  }
  f.v = speedOf(f) * (f.guard > 1.06 ? 0.59 : 1)
  f.s = Math.min(c.length, f.s + dt * f.v)
  if (c.crossings.length) intercept(f, move)
  const marker = gap(f)
  if (marker && f.s >= marker.s) {
    const distance = Math.hypot(marker.x - f.x, marker.y - f.y)
    if (distance <= marker.r) {
      const exact = distance <= marker.r * 0.45
      f.signals++
      if (exact) f.perfect++
      f.cell = Math.min(100, f.cell + (exact ? 34 : 19))
      const bonus = c.deep && c.id !== 'contact' && synchronized(f)
      if (bonus) f.linked++
      if (c.id === 'carry') f.gained += c.deep ? syncAward(f) : exact ? 1.32 : 0.83
      call(f, 'gate', f.target, exact, bonus)
    } else call(f, 'miss', f.target)
    f.target++
  }
  if (scanning(f) && aligned(f)) {
    f.focus = Math.min(1, f.focus + dt / LOCK_SECONDS + 1e-10)
    if (f.focus >= 1) call(f, 'scan')
  }
  while (f.rock < c.rocks.length && c.rocks[f.rock].s <= f.s) {
    const rock = c.rocks[f.rock]
    const dist = Math.hypot(rockX(rock, now) - f.x, rockY(rock, now) - f.y)
    const radius = clearRadius(rock)
    if (dist < radius && f.guard <= 0) {
      f.damage++
      f.hit = f.step
      f.hits.push(f.rock)
      f.guard = 1.85
      f.cell = Math.max(0, f.cell - 14)
      call(f, 'hit', f.rock)
    } else if (dist < radius + 1.45 && f.guard <= 0) {
      f.near++
      f.cell = Math.min(100, f.cell + 9)
      call(f, 'near', f.rock)
    }
    f.rock++
  }
  if (f.damage >= INTEGRITY) {
    f.result = 'lost'
    call(f, 'failed')
  } else if (c.limit && seconds(f) <= 0 && f.s < c.length) {
    f.result = 'time'
    call(f, 'failed')
  } else if (f.s >= c.length) {
    f.result = 'arrived'
    call(f, 'finish')
  }
}
export function travel(f: Flight, dt: number, input: Stick = neutral) {
  if (!(dt > 0) || !Number.isFinite(dt) || f.result !== 'flying') return f
  f.left += dt * HZ
  while (f.left >= 1 - 1e-8 && f.result === 'flying') {
    const m = wish(f, input)
    update(f, m)
    f.left -= 1
  }
  return f
}
export function recover(c: Course, log: Move[], until = HZ * 80) {
  if (!Array.isArray(log) || log.length > HZ * 80) throw Error('读取飞行记录失败')
  const f = fly(c)
  const count = Math.min(HZ * 80, Math.max(0, Math.floor(until)))
  let i = 0
  let move: Move = { step: 0, dx: 0, dy: 0, up: 0 }
  while (f.step < count && f.result === 'flying') {
    const k = log[i]
    if (k && k.step <= f.step) {
      if (
        k.step !== f.step ||
        !Number.isInteger(k.dx) ||
        !Number.isInteger(k.dy) ||
        Math.abs(k.dx) > 127 ||
        Math.abs(k.dy) > 127 ||
        ![0, 1].includes(k.up) ||
        (k.q != null && k.q !== 1)
      )
        throw Error('飞行操作不适用')
      move = k
      f.log.push(move)
      i++
    }
    update(f, move)
  }
  return f
}
export type FlightPolicy = 'path' | 'direct' | 'cruise' | 'adaptive' | 'straight' | 'decoy'
export function pilotStick(f: Flight, style: FlightPolicy = 'path'): Stick {
  const c = f.course
  const prev = c.gates[f.target - 1] || { x: 0, y: 0, s: 0 }
  const next = gap(f) || { x: 0, y: 0, s: c.length }
  const adaptive = (style === 'adaptive' || style === 'straight' || style === 'decoy') && c.deep
  const alpha = style === 'direct' ? 1 : bounded((f.s - prev.s + f.v * 0.32) / Math.max(1, next.s - prev.s))
  const dx = prev.x + (next.x - prev.x) * alpha
  let dy = prev.y + (next.y - prev.y) * alpha
  const pass = adaptive ? closing(f) : undefined
  const lure = pass && style === 'decoy' && f.ghosts > 0 && pass.spent == null
  if (pass && pass.spent == null && !lure && style !== 'straight') {
    const corridor = radius(c) + 1.38
    const boundary = lane(pass, dx) + pass.dir * corridor
    dy = pass.dir > 0 ? Math.max(dy, boundary) : Math.min(dy, boundary)
    dy = bounded(dy, -HEIGHT + 0.13, HEIGHT - 0.13)
  }
  let boost = style !== 'cruise' && ((f.cell >= 28 && f.boost > 0.46) || f.cell > 76 || need(f) > 4)
  if (adaptive && gap(f)) {
    if (c.id === 'return') {
      // Coast into the docking cone with enough margin for the jets to wind down.
      boost = next.s - f.s > 24 && (f.cell > 22 || need(f) > 5)
    } else if (c.id === 'carry') {
      const eta = (next.s - f.s) / c.cruise
      boost = eta < 1.74 || (f.cell > 67 && eta > 4.3)
    }
  }
  if (adaptive && scanning(f)) boost = false
  return {
    x: bounded((dx - f.x) * 0.385 - f.vx * 0.023, -1, 1),
    y: bounded((dy - f.y) * 0.385 - f.vy * 0.023, -1, 1),
    boost,
    ghost: !!lure && f.s >= pass.s - 0.52 * pass.span,
  }
}
export function simulate(d: FlightSpec, id: Leg, style: FlightPolicy | 'idle' = 'path', credits = 0) {
  const c = course(d, id, credits)
  const f = fly(c)
  while (f.result === 'flying') travel(f, 0.1, style === 'idle' ? neutral : pilotStick(f, style))
  return f
}
