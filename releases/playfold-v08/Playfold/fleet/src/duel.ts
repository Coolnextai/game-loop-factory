// 60 Hz fixed-step simulation shared by the live scene, checkpoint replay and Bench.
// Only control edges enter the journal. Coordinates live on the ecliptic, +Y is up.
import { bounded, random, type Spec } from './rules.ts'
export const HZ = 60
export const AREA = { x: 27, y: 17 }
export const CHAPTERS = ['断列', '直角转向', '最后的灯'] as const
export const REFITS = [
  ['扩展牵引', '牵引范围翻倍，修复 2 格船体'],
  ['共振回路', '回波更持久，反弹时波及另一处碎片带'],
  ['超载推进', '缩短侧闪冷却，侧闪可撞散碎片带'],
] as const
export type Refit = 0 | 1 | 2
export type XY = { x: number; y: number }
export type Control = {
  x: number
  y: number
  pulse: boolean
  dash?: boolean
  guard?: boolean
  relay?: boolean
  aim?: number
}
export type Entry = [number, number, number, number, number]
export type Blackbox = { v: 1; legs: { actions: Entry[]; refit?: Refit }[] }
export type Castaway = XY & {
  id: number
  seal: number
  max: number
  crew: boolean
  bit: number
  jam: number
  vx: number
  vy: number
  flash: number
}
export type Flare = XY & {
  vx: number
  vy: number
  at: number
  life: number
  kind:
    | 'fire'
    | 'burst'
    | 'flare'
    | 'ring'
    | 'hit'
    | 'kick'
    | 'save'
    | 'break'
    | 'box'
    | 'parry'
    | 'cut'
    | 'skim'
    | 'end'
    | 'ram'
    | 'dodge'
    | 'wake'
    | 'miss'
    | 'dry'
    | 'drop'
    | 'chain'
    | 'echo'
    | 'link'
    | 'repair'
    | 'upload'
    | 'surf'
  value: number
  source?: 'deflection' | 'surf'
}
export type Bolt = XY & {
  id: number
  kind: 'gold' | 'blue' | 'return'
  tx: number
  ty: number
  vx: number
  vy: number
  ttl: number
  power: number
  target: number
  born: number
  deflected?: boolean
}
export type Trace = XY & {
  vx: number
  vy: number
  at: number
  leg: number
  length: number
  hit: boolean
  distance: number
  announce: number
}
export type Ring = XY & { at: number; hit: boolean; life: number }
export type Skirmish = XY & {
  spec: Spec
  seed: number
  stage: number
  tick: number
  elapsed: number
  fullAt: number
  remaining: number
  duration: number
  state: 'playing' | 'refit' | 'won' | 'lost'
  vx: number
  vy: number
  heading: number
  turret: number
  hull: number
  heat: number
  invincible: number
  hit: number
  dash: number
  rush: number
  guard: number
  shield: number
  gun: number
  alert: number
  chain: number
  streak: number
  slips: number
  cuts: number
  skims: number
  wakeAt: number
  charge: number
  calls: number
  uploads: number
  repairs: number
  link: number
  near: number
  focus: number
  serial: number
  volley: number
  danger: number
  last: number
  lastShot: number
  foes: Castaway[]
  bolts: Bolt[]
  traces: Trace[]
  rings: Ring[]
  drops: Flare[]
  core: XY & { ready: boolean; got: boolean; until: number; progress: number }
  record: Blackbox
  upgrades: Refit[]
  dice: () => number
  lost: number
  done: number
  boxes: number
  parries: number
  returned: number
  perfect: number
  dodges: number
  hurt: number
  pierces: number
  fired: number
  shots: number
  defences: number
  crashes: number
  firedBack: number
}
export const neutral = (): Control => ({ x: 0, y: 0, pulse: false })
export const dist = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y)
const span = (k: number) => [19, 21, 24][k] * HZ
export const radius = (s: Skirmish) => (s.upgrades.includes(0) ? 10 : 5)
export const recharge = (s: Skirmish) => (s.upgrades.includes(2) ? 40 : 82)
export const trackWindow = (s: Skirmish) => (s.spec.hard ? 119 : 139)
export const trackNeeded = (s: Skirmish) => (s.spec.hard ? 43 : 39)
export const canUpload = (s: Skirmish) =>
  s.core.ready && s.core.until > s.tick && !s.core.got && dist(s, s.core) < 12
export const guardTime = (s: Skirmish) => (s.upgrades.includes(1) ? 35 : 21)
export const rescueBonus = (s: Skirmish) => Number(s.done >= 3) + Number(s.done === 6)
export const trackBonus = (s: Skirmish) => Number(s.boxes >= 1) + Number(s.boxes === 3)
export function bonus(s?: Skirmish) {
  const ok = s?.state === 'won'
  return { rescue: ok ? rescueBonus(s) : 0, track: ok ? trackBonus(s) : 0 }
}
export function createDuel(spec: Spec): Skirmish {
  const seed = spec.seed >>> 0
  const s: Skirmish = {
    spec,
    seed,
    stage: 0,
    tick: 0,
    elapsed: 0,
    fullAt: 0,
    duration: 0,
    remaining: 0,
    state: 'playing',
    x: -12,
    y: -6,
    vx: 0,
    vy: 0,
    heading: 0.56,
    turret: 0.56,
    hull: spec.hard ? 5 : 7,
    heat: 0,
    invincible: 0,
    hit: 0,
    dash: 0,
    rush: 0,
    guard: 0,
    shield: 0,
    gun: 0,
    alert: 0,
    chain: 0,
    streak: 0,
    slips: 0,
    cuts: 0,
    skims: 0,
    wakeAt: -1,
    charge: 0,
    calls: 0,
    uploads: 0,
    repairs: 0,
    link: 0,
    near: -1,
    focus: -1,
    serial: 0,
    volley: 0,
    danger: 0,
    last: -100,
    lastShot: -100,
    foes: [],
    bolts: [],
    traces: [],
    rings: [],
    drops: [],
    core: { x: 0, y: 0, ready: false, got: false, until: 0, progress: 0 },
    record: { v: 1, legs: [{ actions: [] }] },
    upgrades: [],
    dice: random(seed ^ 0x6e881bb2),
    lost: 0,
    done: 0,
    boxes: 0,
    parries: 0,
    returned: 0,
    perfect: 0,
    dodges: 0,
    hurt: 0,
    pierces: 0,
    fired: 0,
    shots: 0,
    defences: 0,
    crashes: 0,
    firedBack: 0,
  }
  prepare(s)
  return s
}
function prepare(s: Skirmish) {
  // Sector random streams are independent. Clearing a sector early never re-rolls later ones.
  const k = s.stage,
    r = (s.dice = random(s.seed ^ 0x6e881bb2 ^ Math.imul(k, 0xa9e3779b)))
  s.volley = 0
  s.wakeAt = -1
  s.tick = 0
  s.remaining = s.duration = Math.round(span(k) / (s.spec.hard ? 1.1 : 1) / bounded(s.spec.tempo, 0.84, 1.14))
  s.danger = s.spec.hard ? 68 : 96
  s.link =
    s.shield =
    s.rush =
    s.invincible =
    s.hit =
    s.dash =
    s.guard =
    s.gun =
    s.alert =
    s.chain =
    s.heat =
    s.vx =
    s.vy =
      0
  s.drops = []
  s.bolts = []
  s.traces = []
  s.rings = []
  s.last = -100
  s.lastShot = -100
  s.state = 'playing'
  const sign = k === 0 || r() > 0.5 ? 1 : -1
  const other = k === 0 ? -1 : r() > 0.5 ? 1 : -1
  s.foes = Array.from({ length: 2 }, (_, i) => {
    const seal = (i === 0 ? [4, 8, 11] : [6, 8, 11])[k] + Number(s.spec.hard)
    const dir = i === 0 ? sign : -sign
    const x = dir * (11 + 9 * r()),
      y = (i === 0 ? 1 : other) * (5 + 7 * r())
    return {
      x,
      y,
      id: i,
      seal,
      max: seal,
      crew: false,
      bit: 0,
      jam: i === 1 && k === 1 ? 3 : 0,
      vx: -dir * (0.005 + r() * 0.013) * (k + 1),
      vy: (r() - 0.5) * 0.072 * (k + 1),
      flash: 0,
    }
  })
  if (k === 0) {
    s.foes[1].x = -21
    s.foes[1].y = 10
  }
  if (k === 1) {
    s.foes[0].y = -10
    s.foes[1].y = 10
  }
  if (k === 2) {
    s.foes[0].y = 9
    s.foes[1].y = -10
  }
  s.core = {
    x: (r() - 0.5) * 18,
    y: (k === 0 ? -1 : r() > 0.5 ? 1 : -1) * (8 + r() * 5),
    ready: false,
    got: false,
    until: 0,
    progress: 0,
  }
  s.focus = 0
  s.near = -1
}
export function refit(s: Skirmish, id: Refit) {
  if (s.state !== 'refit' || s.stage >= 2 || ![0, 1, 2].includes(id) || s.upgrades.includes(id)) return false
  if (id === 0) s.hull = Math.min(s.spec.hard ? 5 : 7, s.hull + 2)
  s.record.legs[s.stage].refit = id
  s.record.legs.push({ actions: [] })
  s.upgrades.push(id)
  s.stage++
  prepare(s)
  return true
}
function mark(s: Skirmish, kind: Flare['kind'], p: XY, value = 0, vx = 0, vy = 0, life = 55) {
  s.drops.push({ kind, x: p.x, y: p.y, vx, vy, life, value, at: s.tick })
}
function fire(
  s: Skirmish,
  p: XY,
  target: XY,
  speed: number,
  kind: Bolt['kind'],
  power: number,
  id = -1,
  offset = 0,
  deflected = false,
) {
  const a = Math.atan2(target.y - p.y, target.x - p.x) + offset
  const vx = speed * Math.cos(a),
    vy = speed * Math.sin(a)
  s.bolts.push({
    id: ++s.serial,
    kind,
    x: p.x,
    y: p.y,
    vx,
    vy,
    tx: target.x,
    ty: target.y,
    born: s.tick,
    ttl: kind === 'gold' ? 205 : 100,
    target: id,
    power,
    deflected,
  })
  return a
}
function alive(s: Skirmish, p: XY, aim = -1) {
  let d = Infinity,
    chosen: Castaway | undefined
  for (const f of s.foes) {
    if (f.seal <= 0) continue
    if (f.id === aim) return f
    const gap = dist(p, f)
    if (gap < d) {
      d = gap
      chosen = f
    }
  }
  return chosen
}
function clear(
  s: Skirmish,
  f: Castaway,
  amount: number,
  kind: Bolt['kind'] | 'dash' | 'surf',
  deflected = false,
) {
  if (f.seal <= 0) return
  if (f.jam) {
    f.jam = kind === 'blue' ? f.jam - 1 : 0
    mark(s, 'chain', f, f.jam, 0, 0, 25)
    if (f.jam) return
  }
  const n = Math.min(amount, f.seal)
  f.seal -= n
  f.flash = 12
  s.shots += n
  if (kind === 'return') s.firedBack += n
  if (kind === 'dash') s.crashes++
  mark(s, kind === 'dash' ? 'ram' : 'burst', f, n, 0, 0, 25)
  if (!f.seal) {
    mark(s, 'break', f, f.id, 0, 0, 69)
    if (deflected || kind === 'surf') s.drops[s.drops.length - 1].source = deflected ? 'deflection' : 'surf'
    f.bit = 0
  }
}
function hurt(s: Skirmish, n: number, body = false) {
  if (s.invincible > 0 || s.rush > 0 || s.hull <= 0) return
  s.hull = Math.max(0, s.hull - n)
  s.hurt += n
  s.hit = 22
  s.invincible = body ? 90 : 63
  s.chain = 0
  s.heat = Math.min(100, s.heat + 15)
  if (body) s.pierces++
  mark(s, 'hit', s, n, s.vx, s.vy)
}
const gapBetween = (s: Skirmish) => Math.round((s.spec.hard ? 95 : 138) - s.stage * 18)
function shower(s: Skirmish) {
  const i = (s.volley++ + s.stage) % 2,
    f = s.foes[i].seal ? s.foes[i] : alive(s, s)
  const bearing = (s.tick * 0.021 + s.seed) % 6.283
  let origin: XY = f && dist(s, f) > 12 ? f : { x: 33 * Math.cos(bearing), y: 23 * Math.sin(bearing) }
  if (dist(s, origin) < 14) origin = { x: -origin.x, y: -origin.y }
  const ap = s.stage === 2 ? 8 : 4
  const to = { x: s.x + ap * s.vx, y: s.y + ap * s.vy }
  const speed = bounded(dist(origin, to) / (s.spec.hard ? 56 : 73), 0.36, 0.67) + s.stage * 0.039
  const spread = s.stage === 0 && s.tick < 300 ? [0] : [-0.18, 0, 0.18]
  if (s.stage === 2 && s.spec.hard) spread.push(0.34, -0.34)
  for (const a of spread) fire(s, origin, to, speed, 'gold', 1, -1, a)
  mark(s, 'flare', origin, 0, 0, 0, 37)
  s.danger = s.tick + gapBetween(s) + Math.floor(s.dice() * 18)
}
// A trace follows the visible course. Later passes turn through 90 degrees
// at the marked vertex. The second leg is announced with the first.
export const warning = (s: Skirmish) => Math.round((s.spec.hard ? 76 : 96) - s.stage * 10)
function pierce(s: Skirmish) {
  const r = s.dice,
    a = (r() - 0.5) * 2.68 + (r() > 0.5 ? Math.PI : 0)
  const vx = Math.cos(a),
    vy = Math.sin(a),
    k = s.stage
  const x = bounded(s.x + s.vx * 8, -24, 24),
    y = bounded(s.y + s.vy * 8, -15, 15)
  const first = s.tick + warning(s),
    l = k === 0 ? 82 : 47
  const t = {
    x: x - vx * 42,
    y: y - vy * 42,
    vx,
    vy,
    at: first,
    length: l,
    hit: false,
    leg: 0,
    announce: s.tick,
    distance: 999,
  }
  s.traces.push(t)
  if (k) {
    const turn = r() > 0.5 ? 1 : -1
    s.traces.push({
      ...t,
      leg: 1,
      x: t.x + vx * l,
      y: t.y + vy * l,
      vx: vy * turn,
      vy: -vx * turn,
      at: first + Math.ceil(l / 2.2),
      distance: 999,
    })
  }
  mark(s, 'drop', { x, y }, k, 0, 0, warning(s))
  s.last = s.tick
}
export function traceHead(t: Trace, tick: number) {
  const a = bounded((tick - t.at) * 2.2, 0, t.length)
  return { x: t.x + t.vx * a, y: t.y + t.vy * a }
}
export function project(t: Trace, p: XY) {
  const dx = p.x - t.x,
    dy = p.y - t.y,
    d = bounded(dx * t.vx + dy * t.vy, 0, t.length)
  return { offset: Math.hypot(dx - t.vx * d, dy - t.vy * d), at: t.at + d / 2.2 }
}
// An optional, high-risk route. Release steering and dash just before
// contact to align to the oncoming wake. Lateral steering always wins.
// The mirror never changes its speed, direction, damage or destination.
export function intercept(s: Skirmish) {
  if (s.dash || s.rush) return
  return s.traces.find(t => {
    if (t.hit || s.wakeAt === t.announce) return false
    const q = project(t, s),
      left = q.at - s.tick
    return left >= 0 && left <= 16 && q.offset < 4.35
  })
}
function surf(s: Skirmish, t: Trace, input: Control) {
  if (s.wakeAt === t.announce) return
  s.wakeAt = t.announce
  s.slips++
  perfect(s)
  // Choose at contact, using the existing pulse control. One benefit per pass,
  // regardless of whether the trace turns, clips the ship, or spawns a ring.
  const f = alive(s, s, s.focus)
  const cut = f && (input.pulse || s.core.got)
  if (cut) {
    s.cuts++
    clear(s, f, 6, 'surf')
    mark(s, 'surf', s, 1, f.x, f.y, 45)
  } else if (!s.core.got) {
    s.skims++
    s.boxes++
    s.core = { x: s.x, y: s.y, ready: true, got: true, progress: trackNeeded(s), until: s.tick }
    mark(s, 'surf', s, 0, t.vx, t.vy, 45)
  } else mark(s, 'surf', s, 2, t.vx, t.vy, 45)
}
function hazards(s: Skirmish, input: Control) {
  if (s.tick >= s.danger) shower(s)
  if (
    (s.last === -100 && s.tick === [238, 133, 108][s.stage]) ||
    (s.last >= 0 && s.tick - s.last >= [370, 321, 258][s.stage])
  )
    pierce(s)
  for (const t of s.traces) {
    const age = s.tick - t.at
    if (age < 0 || t.hit) continue
    const head = traceHead(t, s.tick),
      last = traceHead(t, s.tick - 1)
    const dx = head.x - last.x,
      dy = head.y - last.y
    const m = bounded(((s.x - last.x) * dx + (s.y - last.y) * dy) / (dx * dx + dy * dy || 1))
    const d = Math.hypot(last.x + dx * m - s.x, last.y + dy * m - s.y)
    t.distance = Math.min(d, t.distance)
    if (s.rush && d < 4.5 && s.vx * t.vx + s.vy * t.vy < -0.53) surf(s, t, input)
    if (d < 2.58) {
      t.hit = true
      if (s.rush > 0) perfect(s)
      else hurt(s, 2, true)
    }
    if (age === Math.ceil(t.length / 2.2)) {
      if (!t.hit && t.distance < 5.8) perfect(s)
      if (!t.leg) {
        const p = traceHead(t, t.at + 19)
        mark(s, 'cut', p, 0, t.vx, t.vy, 70)
        if (!s.core.got) {
          s.core = {
            x: bounded(p.x, -25, 25),
            y: bounded(p.y, -15, 15),
            ready: true,
            got: false,
            until: s.tick + trackWindow(s),
            progress: 0,
          }
          mark(s, 'wake', s.core, 0, 0, 0, 55)
        }
        if (s.stage === 2) s.rings.push({ ...p, at: s.tick + 14, hit: false, life: 105 })
      }
    }
  }
  s.traces = s.traces.filter(t => s.tick - t.at < Math.ceil(t.length / 2.2) + 54)
  for (const ring of s.rings) {
    const age = s.tick - ring.at
    if (age < 0 || ring.hit) continue
    if (Math.abs(dist(ring, s) - age * 0.32) < 1.45) {
      ring.hit = true
      if (s.rush) perfect(s)
      else if (s.shield) deflect(s, ring)
      else hurt(s, 1)
    }
  }
  s.rings = s.rings.filter(t => s.tick - t.at < t.life)
}
function perfect(s: Skirmish) {
  if (s.drops.some(p => p.kind === 'skim' && s.tick - p.at < 15)) return
  s.perfect++
  s.charge = Math.min(2, s.charge + 1)
  s.heat = 0
  s.alert = 0
  s.guard = 0
  s.dash = 0
  s.invincible = Math.max(23, s.invincible)
  mark(s, 'skim', s, 0, 0, 0, 53)
}
function deflect(s: Skirmish, p: XY) {
  const first = !s.drops.some(x => x.kind === 'parry' && s.tick - x.at < 15)
  if (first) {
    s.parries++
    s.charge = Math.min(2, s.charge + 1)
    s.chain++
    s.streak = Math.max(s.streak, s.chain)
    s.heat = 0
    s.alert = 0
    s.guard = Math.min(s.guard, 21)
    mark(s, 'parry', p, s.chain, 0, 0, 56)
  }
  s.returned++
  const f = alive(s, s, s.focus)
  if (f) {
    fire(s, p, f, 1.35, 'return', first ? 4 : 1, f.id, 0, true)
    if (first && s.upgrades.includes(1)) {
      const g = s.foes[1 - f.id]
      if (g.seal) fire(s, p, g, 1.23, 'return', 2, g.id, 0, true)
    }
  }
}
function moveBolts(s: Skirmish) {
  const keep: Bolt[] = []
  const now = s.bolts
  s.bolts = []
  for (const b of now) {
    b.x += b.vx
    b.y += b.vy
    if (--b.ttl < 0 || Math.abs(b.x) > 43 || Math.abs(b.y) > 34) continue
    if (b.kind === 'gold') {
      const d = dist(b, s)
      if (s.shield > 0 && d < 5.5) {
        deflect(s, b)
        continue
      }
      if (d < 2.35) {
        if (s.rush > 0) perfect(s)
        else hurt(s, 1)
        continue
      }
    } else {
      const f = s.foes[b.target]
      if (dist(b, f) < 2.7) {
        if (f.seal > 0) clear(s, f, b.power, b.kind, b.deflected)
        else mark(s, 'flare', b, 0, 0, 0, 18)
        continue
      }
    }
    keep.push(b)
  }
  s.bolts.push(...keep)
}
function steer(s: Skirmish, c: Control) {
  for (const key of ['link', 'dash', 'guard', 'gun', 'hit', 'invincible', 'rush', 'shield', 'alert'] as const)
    if (s[key] > 0) s[key]--
  let x = c.x,
    y = c.y,
    m = Math.hypot(x, y)
  if (m > 1) {
    x /= m
    y /= m
  }
  const speed = s.spec.hard ? 0.257 : 0.271
  if (c.dash && !s.dash) {
    if (!m) {
      const q = intercept(s)
      if (q) {
        x = -q.vx
        y = -q.vy
      } else {
        x = -Math.sin(s.heading)
        y = Math.cos(s.heading)
      }
    }
    s.dash = recharge(s)
    s.rush = 13
    s.dodges++
    const h = Math.hypot(x, y)
    s.vx = (x / h) * 0.79
    s.vy = (y / h) * 0.79
    mark(s, 'dodge', s, 0, s.vx, s.vy, 31)
  }
  if (c.relay && s.charge > 0 && !s.link && canUpload(s)) {
    s.charge--
    s.uploads++
    s.link = 51
    s.core.progress = trackNeeded(s)
    mark(s, 'upload', s.core, 0, s.x, s.y, 41)
  } else if (c.relay && s.charge > 0 && !s.link && alive(s, s)) {
    s.charge--
    s.calls++
    s.link = 51
    s.heat = 0
    s.alert = 0
    // Friendly beacons echo the player pulse from two flanks. This never touches the probe.
    for (const f of s.foes)
      if (f.seal > 0) {
        const sign = f.id === 0 ? 1 : -1
        const beacon = { x: sign * 31, y: -13 + sign * 4 }
        fire(s, beacon, f, 1.32, 'return', 3, f.id)
        mark(s, 'link', beacon, f.id, f.x, f.y, 48)
      }
    for (const b of s.bolts) if (b.kind === 'gold' && dist(b, s) < 12) b.ttl = 0
  }
  if (c.guard && !s.guard) {
    s.guard = 98
    s.shield = guardTime(s)
    s.defences++
    mark(s, 'ring', s, 0, 0, 0, s.shield)
  }
  if (!s.rush) {
    s.vx += (x * speed - s.vx) * 0.153
    s.vy += (y * speed - s.vy) * 0.153
  }
  const oldX = s.x,
    oldY = s.y
  s.x = bounded(s.x + s.vx, -AREA.x, AREA.x)
  s.y = bounded(s.y + s.vy, -AREA.y, AREA.y)
  s.vx = s.x - oldX
  s.vy = s.y - oldY
  if (Math.hypot(s.vx, s.vy) > 0.046) {
    const a = Math.atan2(s.vy, s.vx) - s.heading
    s.heading += bounded(Math.atan2(Math.sin(a), Math.cos(a)), -0.114, 0.114)
  }
  s.heat = Math.max(0, s.heat - (s.alert || !c.pulse ? 0.67 : 0.33))
  const f = alive(s, s, c.aim)
  s.focus = f?.id ?? -1
  if (f) {
    s.turret = Math.atan2(f.y - s.y, f.x - s.x)
    if (!c.pulse || s.gun > 0 || s.alert > 0) return
    s.fired++
    s.lastShot = s.tick
    s.gun = 17
    const p = { x: s.x + Math.cos(s.turret) * 2.6, y: s.y + Math.sin(s.turret) * 2.6 }
    fire(s, p, f, 1.29, 'blue', 1, f.id)
    mark(s, 'fire', p, 0, Math.cos(s.turret), Math.sin(s.turret), 12)
    s.heat += 23
    if (s.heat >= 100) {
      s.heat = 100
      s.alert = 80
      mark(s, 'dry', s)
    }
  }
}
function tow(s: Skirmish) {
  s.near = -1
  for (const f of s.foes) {
    if (f.crew) continue
    if (f.flash > 0) f.flash--
    if (f.seal > 0) {
      if (Math.abs(f.x + f.vx) > 23 || (Math.abs(f.x) < 6 && f.x * f.vx < 0)) f.vx *= -1
      if (Math.abs(f.y + f.vy) > 13) f.vy *= -1
      f.x += f.vx
      f.y += f.vy
      if (s.rush && s.upgrades.includes(2) && dist(f, s) < 4 && !f.bit) {
        clear(s, f, 2, 'dash')
        f.bit = f.seal ? 16 : 0
      } else if (f.bit > 0) f.bit--
      if (f.seal) continue
    }
    if (dist(f, s) < radius(s)) {
      s.near = f.id
      f.bit = Math.max(0, f.bit) + 1
      if (f.bit >= 20) {
        f.crew = true
        s.done++
        mark(s, 'save', f, s.done, 0, 0, 75)
      }
    } else f.bit = Math.max(0, f.bit - 1)
  }
  if (s.core.until <= s.tick) s.core.ready = false
  if (s.core.ready && !s.core.got) {
    if (dist(s, s.core) < 4.85) s.core.progress++
    else if (s.core.progress < trackNeeded(s)) s.core.progress = Math.max(0, s.core.progress - 2)
    if (s.core.progress >= trackNeeded(s)) {
      s.core.got = true
      s.boxes++
      mark(s, 'box', s.core, s.boxes, 0, 0, 60)
    }
  }
}
export function stepDuel(s: Skirmish, input: Control) {
  if (s.state !== 'playing') return
  const x = Math.round(bounded(input.x, -1, 1) * 16) || 0,
    y = Math.round(bounded(input.y, -1, 1) * 16) || 0,
    a = input.aim === 0 ? 0 : input.aim === 1 ? 1 : -1
  const mask =
    Number(!!input.pulse) + Number(!!input.dash) * 2 + Number(!!input.guard) * 4 + Number(!!input.relay) * 8
  const log = s.record.legs[s.stage].actions,
    last = log[log.length - 1]
  if (!last || last[1] !== x || last[2] !== y || last[3] !== mask || last[4] !== a)
    log.push([s.tick, x, y, mask, a])
  s.tick++
  s.elapsed++
  s.remaining--
  // In the last sector the two drifting wakes feed one another until a channel opens.
  if (s.stage === 2 && s.tick % 134 === 0 && s.foes.every(f => f.seal > 0)) {
    const f = s.foes[0].seal < s.foes[1].seal ? s.foes[0] : s.foes[1]
    if (f.seal < f.max) {
      f.seal++
      mark(s, 'echo', f)
    }
  }
  s.drops = s.drops.filter(f => s.tick - f.at < f.life)
  steer(s, {
    x: x / 16,
    y: y / 16,
    pulse: !!(mask & 1),
    dash: !!(mask & 2),
    guard: !!(mask & 4),
    relay: !!(mask & 8),
    aim: a,
  })
  hazards(s, input)
  moveBolts(s)
  if (s.hull > 0) tow(s)
  const all = s.foes.every(f => f.crew)
  if (!s.fullAt && s.done === 6 && s.boxes === 3) s.fullAt = s.elapsed
  // A successful withdrawal must outlast at least one pass (two in the last sector).
  if (
    all &&
    (s.core.got || s.tick > span(s.stage) * 0.7) &&
    s.tick > [390, 420, 555][s.stage] &&
    s.remaining > 48
  )
    s.remaining = 48
  if (s.hull <= 0 || s.remaining === 0) {
    if (s.stage < 2 && s.hull > 0 && s.charge > 0 && s.hull < (s.spec.hard ? 5 : 7)) {
      s.hull++
      s.charge--
      s.repairs++
      mark(s, 'repair', s)
    }
    s.lost += s.foes.filter(f => !f.crew).length
    s.state = s.hull <= 0 ? 'lost' : s.stage < 2 ? 'refit' : s.done >= 3 ? 'won' : 'lost'
    mark(s, s.state === 'lost' ? 'miss' : 'end', s, s.done)
  }
}
export const decodeEntry = (row: Entry): Control => ({
  x: row[1] / 16,
  y: row[2] / 16,
  pulse: !!(row[3] & 1),
  dash: !!(row[3] & 2),
  guard: !!(row[3] & 4),
  relay: !!(row[3] & 8),
  aim: row[4],
})
export function readDuel(spec: Spec, data: Blackbox) {
  const check = (ok: unknown) => {
    if (!ok) throw new Error('近舰交锋记录不适用')
  }
  check(
    spec.duel &&
      data &&
      data.v === 1 &&
      Array.isArray(data.legs) &&
      data.legs.length > 0 &&
      data.legs.length <= 3,
  )
  const s = createDuel(spec)
  for (let n = 0; n < data.legs.length; n++) {
    const leg = data.legs[n]
    check(leg && Array.isArray(leg.actions) && leg.actions.length <= s.duration)
    let k = 0,
      c = neutral()
    for (const u of leg.actions) {
      check(
        Array.isArray(u) &&
          u.length === 5 &&
          u.every(Number.isInteger) &&
          u[0] >= k &&
          u[0] < s.duration &&
          Math.abs(u[1]) <= 16 &&
          Math.abs(u[2]) <= 16 &&
          u[3] >= 0 &&
          u[3] < 16 &&
          u[4] >= -1 &&
          u[4] <= 1,
      )
      k = u[0] + 1
    }
    k = 0
    while (s.state === 'playing') {
      const u = leg.actions[k]
      if (u && u[0] === s.tick) {
        c = decodeEntry(u)
        k++
      }
      stepDuel(s, c)
    }
    check(k === leg.actions.length)
    if (n < data.legs.length - 1) check(leg.refit !== undefined && refit(s, leg.refit))
    else check(leg.refit === undefined)
  }
  return s
}
