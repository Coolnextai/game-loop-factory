import {
  area,
  areaCount,
  bossIndex,
  chord,
  pointDistance,
  hand,
  H,
  W,
  required,
  type Point,
  type Area,
  type Gift,
  type Route,
  type Spec,
  type LineEnd,
} from './rules.ts'

// Bits are recorded *before* edge detection. The controller, ghost, bots and exported game use this same API.
export const LEFT = 1,
  RIGHT = 2,
  JUMP = 4,
  DASH = 8,
  CAST = 16,
  DOWN = 32,
  ONE = 64,
  TWO = 128,
  RETRY = 256,
  STILL = 512
export type Phase = 'play' | 'route' | 'gift' | 'fallen' | 'won'
export type Resolution = Exclude<LineEnd, 'either'>
export type Effect =
  | 'shadow'
  | 'miss'
  | 'warn'
  | 'wait'
  | 'expire'
  | 'good'
  | 'harmony'
  | 'return'
  | 'play'
  | 'jump'
  | 'land'
  | 'dodge'
  | 'hurt'
  | 'fall'
  | 'danger'
  | 'bird'
  | 'portal'
  | 'arrival'
  | 'borrow'
  | 'break'
  | 'escape'
  | 'still'
export type FX = Point & { kind: Effect; t: number; a?: Point; label?: string }
export type Hazard = {
  kind: Area['patterns'][number]
  x: number
  dir: number
  start: number
  life: number
  passed: boolean
}
export type Mark = { t: number; stage: number; n: number; kind: Effect }
export type Shot = { x: number; y: number; dir: number; born: number }
export type Game = {
  spec: Spec
  seed: number
  hard: boolean
  t: number
  input: number
  phase: Phase
  spawnT: number
  stage: number
  zone: Area
  local: number
  step: number
  since: number
  route: Route
  gift: Gift | null
  x: number
  y: number
  dx: number
  dy: number
  face: number
  floor: boolean
  ledge: number
  coyote: number
  jumpBuffer: number
  jumpCut: boolean
  dropping: number
  second: boolean
  landing: number
  dash: number
  airDash: boolean
  echo: Shot | null
  echoBuffer: number
  finish: Resolution | null
  cool: number
  iFrames: number
  cast: number
  fire: number
  harmony: number
  carry: number
  borrowed: number
  still: number
  stills: number
  chain: number
  maxChain: number
  last: Resolution | null
  hits: number
  falls: number
  misses: number
  retries: number
  shadows: number
  back: number
  forward: number
  perfects: number
  duos: number
  beats: number
  wrong: number
  finds: number
  levelFinds: number
  completed: number
  cleared: number
  score: number
  entryScore: number
  entryHits: number
  checkpoint: number
  frozen: number
  waves: Hazard[]
  next: number
  reply: 'anchor' | 'breath' | null
  waveNo: number
  spots: Point[]
  events: FX[]
  marks: Mark[]
}
export const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))
export const ease = (from: number, to: number, max: number) => from + clamp(to - from, -max, max)
export const dashFrames = 12
export const hp = (g: Game) => (g.hard ? Math.max(2, g.spec.health - 2) : g.spec.health)
export const till = (g: Game) => (g.echo ? Math.max(0, g.echo.born + g.spec.stay - g.t) : 0)
export const windowRadius = (g: Game) => g.spec.radius + (g.hard ? -6 : 0) + (g.harmony === 3 ? 9 : 0)
export const openGate = (g: Game) => g.step >= g.zone.phrases.length
export const needed = (g: Game): LineEnd =>
  openGate(g) ? 'either' : required(g.spec, g.stage, g.zone.phrases[g.step])
export const phraseChoice = (g: Game) => g.zone.boss && (g.step === 1 || g.step === 3)
export const meter = (g: Game) => (!g.zone.boss ? 0 : Math.min(2, Math.floor(g.step / 2)))
export const found = (g: Game) => !!(g.finds & (1 << g.stage))
export const birdCount = (n: number) => n.toString(2).split('1').length - 1
export const fullMelody = (g: Game) => birdCount(g.finds) >= 4
export const targetEnd = (r: LineEnd) => (r === 'either' ? '任一' : r === 'back' ? '回身' : '拨弦')
export const interval = (g: Game) =>
  (g.spec.voice === 'tide' && g.stage > 0) || (g.zone.boss && meter(g) === 2 && !openGate(g)) ? 84 : 0
export const notePhase = (g: Game) => (interval(g) ? (g.local + (g.seed % 84)) % 84 : 0)
export const onBeat = (g: Game) =>
  !!g.still || !interval(g) || Math.abs(notePhase(g) - 42) <= (g.hard ? 12 : 17)
// Only the next unspent warning can be converted. Early resolution always remains valid.
export const golden = (g: Game, w: Hazard) =>
  !g.still && !w.passed && w.start > g.local && w.start - g.local <= g.spec.counter
export const rising = (g: Game) => g.waves.find(w => golden(g, w))
export const perfect = (g: Game) => !!interval(g) && Math.abs(notePhase(g) - 42) <= 5
export const handAt = (p: Point) => ({ x: p.x, y: p.y - hand })
export function glow(g: Game) {
  if (!g.echo || !g.spots.length) return 0
  const a = handAt(g.echo),
    b = handAt(g)
  let mask = 0
  for (let i = 0; i < g.spots.length; i++)
    if (pointDistance(g.spots[i], a, b) <= windowRadius(g)) mask |= 1 << i
  return mask
}
export const tuned = (g: Game) => !!g.spots.length && glow(g) === (1 << g.spots.length) - 1
export const gateDistance = (g: Game) => Math.hypot(g.x - g.zone.door.x, g.y - g.zone.door.y)
function fx(g: Game, kind: Effect, p: Point = g, label?: string, a?: Point) {
  g.events.push({ kind, t: g.t, x: p.x, y: p.y, label, a })
  if (!['land', 'jump', 'danger'].includes(kind)) {
    if (g.marks.length >= 512) g.marks.shift()
    g.marks.push({ kind, t: g.t, stage: g.stage, n: g.step })
  }
}
function updateBells(g: Game) {
  const f = g.zone.phrases[g.step]
  if (!f) {
    g.spots = []
    return
  }
  if (g.reply === 'anchor') {
    if (!g.spots.length) g.spots = chord({ ...f, drift: 0 }, g.local, g.seed)
  } else if (f.drift || !g.spots.length) g.spots = chord(f, g.local, g.seed)
}
function resetBody(g: Game, p: Point, invuln: number) {
  Object.assign(g, {
    x: p.x,
    y: p.y,
    dx: 0,
    dy: 0,
    face: 1,
    floor: true,
    coyote: 8,
    ledge: p.y,
    jumpBuffer: 0,
    jumpCut: false,
    dropping: 0,
    second: g.gift === 'wind',
    dash: 0,
    airDash: true,
    echo: null,
    echoBuffer: 0,
    finish: null,
    cool: 0,
    iFrames: invuln,
    cast: 0,
    frozen: 0,
    landing: 0,
  })
}
function enter(g: Game, no: number, retry = false) {
  const zone = area(g.spec, no, g.route)
  if (!retry) {
    g.carry = Math.min(2, g.harmony || 0)
    g.entryScore = g.score
    g.levelFinds = g.finds
    g.checkpoint = g.completed
  } else {
    g.score = g.entryScore
    g.finds = g.levelFinds
    g.completed = g.checkpoint
  }
  Object.assign(g, {
    stage: no,
    zone,
    local: 0,
    step: 0,
    since: 0,
    phase: 'play',
    spawnT: g.t,
    entryHits: g.hits,
    fire: retry || no === 0 ? hp(g) : Math.min(hp(g), g.fire + 1),
    harmony: g.carry,
    still: 0,
    chain: 0,
    last: null,
    reply: null,
    waveNo: 0,
    next: (g.hard ? 63 : 105) + ((g.seed * 31 + 19 * no) % 59),
    waves: [],
    events: [],
    spots: [],
  })
  resetBody(g, zone.home, 0)
  updateBells(g)
  fx(g, 'arrival', zone.home)
}
export function start(spec: Spec, seed = 7, hard = false): Game {
  const g = {
    spec: { ...spec },
    seed: Math.abs(Math.trunc(seed)) % 100000,
    hard,
    t: 0,
    input: 0,
    route: 'garden',
    gift: null,
    hits: 0,
    falls: 0,
    stills: 0,
    borrowed: 0,
    misses: 0,
    retries: 0,
    shadows: 0,
    back: 0,
    forward: 0,
    maxChain: 0,
    perfects: 0,
    duos: 0,
    beats: 0,
    wrong: 0,
    score: 0,
    cleared: 0,
    finds: 0,
    completed: 0,
    marks: [],
  } as unknown as Game
  enter(g, 0)
  return g
}
export function practice(spec: Spec, index: number, route: Route = 'garden', seed = 7, hard = false) {
  const g = start(spec, seed, hard)
  g.route = route
  if (index > 2) g.gift = 'wind'
  if (index > 0) enter(g, clamp(Math.floor(index), 0, bossIndex))
  return g
}
function recover(g: Game) {
  const platforms = g.zone.platforms.filter(p => p.y === g.ledge)
  const tile = platforms.find(p => g.x >= p.left && g.x <= p.right)
  if (tile) return { x: clamp(g.x, tile.left + 25, tile.right - 25), y: tile.y }
  const near = [...g.zone.platforms].sort(
    (a, b) =>
      Math.abs(clamp(g.x, a.left, a.right) - g.x) - Math.abs(clamp(g.x, b.left, b.right) - g.x) || b.y - a.y,
  )[0]
  return near ? { x: clamp(g.x, near.left + 55, near.right - 55), y: near.y } : g.zone.home
}
function hurt(g: Game, fall = false) {
  if (!fall && g.iFrames > 0) return
  const at = fall ? recover(g) : { x: g.x, y: g.y }
  if (fall) {
    g.falls++
    resetBody(g, at, 85)
  } else {
    g.iFrames = 85
    g.frozen = 5
  }
  if (g.gift === 'ward' && g.harmony >= 2) {
    g.harmony = 0
    fx(g, 'dodge', at, '护音')
    return
  }
  g.fire--
  g.hits++
  g.harmony = 0
  g.chain = 0
  g.last = null
  fx(g, fall ? 'fall' : 'hurt', at, fall ? '失足　−1' : '失律　−1')
  if (g.fire <= 0) {
    g.phase = 'fallen'
    g.spawnT = g.t
  }
}
function charge(g: Game, n: number) {
  g.harmony += n
  if (g.harmony >= 4) {
    g.harmony = 0
    g.score += 250
    const heal = g.fire < hp(g)
    if (heal) g.fire++
    g.waves = []
    g.iFrames = Math.max(g.iFrames, 52)
    fx(g, 'harmony', g, heal ? '满奏　心火 +1' : '满奏　平潮')
  }
}
function cast(g: Game, r: Resolution) {
  const echo = g.echo!
  const a = handAt(echo),
    b = handAt(g),
    match = tuned(g),
    want = needed(g)
  if (match && want !== 'either' && r !== want) {
    fx(g, 'warn', g, want === 'back' ? '蓝铃 · 再按回身' : '金铃 · 选择拨弦')
    g.wrong++
    return
  }
  if (match && !onBeat(g)) {
    fx(g, 'wait', g, '等光环合拍')
    g.wrong++
    return
  }
  const held = till(g)
  g.echo = null
  g.echoBuffer = 0
  g.cool = r === 'back' ? 27 : 16
  g.cast = 17
  if (r === 'back') {
    g.x = echo.x
    g.y = echo.y
    g.dx = 0
    g.dy = 0
    g.face = echo.dir
    g.floor = false
    g.iFrames = Math.max(g.iFrames, g.gift === 'ward' ? 60 : 34)
  }
  if (!match) {
    if (g.spots.length) {
      g.misses++
      g.chain = 0
      g.last = null
      fx(g, 'miss', b, g.spots.length > 1 ? '一根弦穿过全部铃' : '让弦穿过铃心', a)
    } else fx(g, r === 'back' ? 'return' : 'play', b, undefined, a)
    return
  }
  const warning = rising(g)
  if (warning) {
    g.waves.splice(g.waves.indexOf(warning), 1)
    g.borrowed++
    g.score += 300
    const point = {
      x: clamp(warning.x, 92, W - 92),
      y: warning.kind === 'shower' ? 228 : Math.max(210, waveY(g) - 96),
    }
    fx(g, 'borrow', point, '借潮　+300', b)
  }
  const mix = !!g.last && g.last !== r
  const just = perfect(g) || held <= 24
  g.chain++
  g.maxChain = Math.max(g.maxChain, g.chain)
  g.last = r
  g.score += g.spots.length * 130 + Math.min(6, g.chain) * 45 + (mix ? 125 : 0) + (just ? 180 : 0)
  g.completed++
  if (r === 'back') g.back++
  else g.forward++
  if (mix) g.duos++
  if (just) g.beats++
  if (r === 'forward' && !g.floor) {
    g.dy = Math.min(g.dy, -5)
    g.airDash = true
  }
  g.cool = r === 'back' ? 18 : 6
  fx(g, r === 'back' ? 'return' : 'play', b, undefined, a)
  const center = g.spots.reduce(
    (p, v) => ({ x: p.x + v.x / g.spots.length, y: p.y + v.y / g.spots.length }),
    { x: 0, y: 0 },
  )
  fx(
    g,
    'good',
    center,
    (just
      ? '绝拍'
      : mix
        ? '交替合奏'
        : g.spots.length === 3
          ? '三重奏'
          : g.spots.length === 2
            ? '双铃'
            : '鸣铃') + (g.chain > 1 ? ' ×' + g.chain : ''),
  )
  // A white release at the end of either movement rewrites the conditions for the next two phrases.
  if (phraseChoice(g)) g.reply = r === 'back' ? 'anchor' : 'breath'
  g.step++
  g.since = g.local
  g.frozen = 5
  g.spots = []
  updateBells(g)
  charge(g, 1 + (mix || just ? 1 : 0) + (warning ? 1 : 0))
  if (openGate(g)) {
    g.waves = []
    g.cleared = Math.max(g.cleared, g.stage + 1)
    fx(g, 'portal', g.zone.door, '风门已开')
  } else if (g.zone.boss && g.step % 2 === 0) {
    g.waves = []
    g.next = g.local + (g.reply === 'anchor' ? 44 : 104)
    g.iFrames = Math.max(54, g.iFrames)
    fx(g, 'break', { x: 640, y: 206 }, g.reply === 'anchor' ? '鲸鸣 · 定住两组铃' : '鲸鸣 · 潮声延后 1 秒')
  }
}
export function waveX(g: Game, w: Hazard) {
  return w.kind === 'wash' ? w.x + w.dir * 10.5 * Math.max(0, g.local - w.start) : w.x
}
export const waveRadius = (g: Game, w: Hazard) => Math.max(0, (g.local - w.start) * 8.2)
export const waveY = (g: Game) => (g.zone.boss ? 556 : g.stage === 1 ? 436 : 533)
export function risky(g: Game, w: Hazard) {
  const t = g.local - w.start
  if (t < 0) return false
  if (w.kind === 'shower') return t < 12 && Math.abs(g.x - w.x) < 64
  if (w.kind === 'ring') return Math.abs(Math.abs(g.x - w.x) - waveRadius(g, w)) <= 23 && g.y >= waveY(g) - 50
  return Math.abs(g.x - waveX(g, w)) <= 31 && g.y >= waveY(g) - 58
}
function hazards(g: Game) {
  if (!g.zone.pressure || openGate(g)) return
  const { patterns } = g.zone
  if (g.local >= g.next) {
    const offset = g.zone.boss ? 0 : g.seed % patterns.length
    const k = patterns[(g.waveNo + offset) % patterns.length]
    const dir = (g.waveNo + g.seed) % 2 ? 1 : -1
    const x = k === 'wash' ? (dir === 1 ? -15 : W + 15) : k === 'ring' ? 640 : clamp(g.x + g.dx * 6, 70, 1210)
    const start = g.local + g.spec.warning
    g.waves.push({ kind: k, x, dir, start, life: k === 'wash' ? 127 : k === 'ring' ? 83 : 15, passed: false })
    g.waveNo++
    g.next += Math.round(g.spec.pulse / (g.zone.pressure + meter(g) * 0.18 + (g.hard ? 0.33 : 0)))
    fx(g, 'danger', { x, y: 0 })
  }
  for (let i = g.waves.length - 1; i >= 0; i--) {
    const w = g.waves[i]
    if (g.local - w.start > w.life) {
      g.waves.splice(i, 1)
      continue
    }
    if (!w.passed && risky(g, w)) {
      w.passed = true
      if (g.dash || (g.iFrames > 0 && g.cast > 0)) {
        g.perfects++
        g.score += 155
        fx(g, 'dodge', g, '穿潮')
        charge(g, 1)
      } else hurt(g)
      if (!g.waves.length || g.phase !== 'play') break
    }
  }
}

function move(g: Game, input: number, press: number) {
  const steer = Number(!!(input & RIGHT)) - Number(!!(input & LEFT))
  if (g.cool > 0) g.cool--
  if (g.cast > 0) g.cast--
  if (g.iFrames > 0) g.iFrames--
  if (g.landing > 0) g.landing--
  if (g.dropping > 0) g.dropping--
  if (g.floor) {
    g.coyote = 8
    g.airDash = true
    g.second = g.gift === 'wind'
  } else if (g.coyote > 0) g.coyote--
  if (press & JUMP) g.jumpBuffer = 8
  else if (g.jumpBuffer) g.jumpBuffer--
  if (g.echo && till(g) === 0) {
    fx(g, 'expire', g.echo, '影已散')
    g.echo = null
    g.echoBuffer = 0
    g.chain = 0
    g.finish = null
    g.cool = 11
    g.misses++
  }
  if (steer && !g.dash) g.face = steer
  if (g.echo) {
    if (press & DASH) g.finish = 'back'
    if (press & CAST) g.finish = 'forward'
  } else {
    if (press & DASH) g.echoBuffer = 8
    else if (g.echoBuffer > 0) g.echoBuffer--
    if (press & CAST && g.spots.length) fx(g, 'warn', g, '先留影，再拨弦')
  }
  if (!g.dash) {
    if (g.jumpBuffer && (g.coyote > 0 || g.second)) {
      if (g.coyote <= 0) g.second = false
      g.jumpBuffer = 0
      g.dy = -16.6
      g.coyote = 0
      g.floor = false
      g.jumpCut = false
      fx(g, 'jump')
    } else if (press & DOWN && g.floor && g.zone.platforms.some(p => p.y > g.y)) {
      g.dropping = 10
      g.y += 3
      g.dy = 2
      g.coyote = 0
      g.floor = false
    }
    if (!g.echo && g.echoBuffer && !g.cool && g.airDash) {
      g.echo = { x: g.x, y: g.y, dir: g.face, born: g.t }
      g.shadows++
      g.dash = dashFrames
      g.cast = 0
      g.echoBuffer = 0
      g.airDash = false
      g.iFrames = Math.max(g.iFrames, dashFrames + 3)
      g.dy = 0
      g.dx = 0
      fx(g, 'shadow', g)
    }
  }
  if (g.dash) {
    g.x = clamp(g.x + g.face * (g.spec.dash / dashFrames), 30, W - 30)
    g.dash--
    g.dx = g.face * 3
    g.floor = false
    if (!g.dash) g.coyote = Math.abs(g.y - g.ledge) < 1 ? 7 : 0
  } else {
    g.dx = ease(g.dx, steer * 6.45, steer ? (g.floor ? 1.35 : 0.92) : g.floor ? 1.64 : 0.68)
    g.x = clamp(g.x + g.dx, 30, W - 30)
    const before = g.y
    if (!(input & JUMP) && g.dy < -6 && !g.jumpCut) {
      g.dy *= 0.54
      g.jumpCut = true
    }
    g.dy = Math.min(18, g.dy + 0.675)
    g.y += g.dy
    if (g.dy >= 0 && !g.dropping) {
      let best = 999
      for (const p of g.zone.platforms)
        if (g.x >= p.left - 11 && g.x <= p.right + 11 && before <= p.y + 0.01 && g.y >= p.y && p.y < best)
          best = p.y
      if (best < 999) {
        if (!g.floor && g.dy > 6) {
          g.landing = 5
          fx(g, 'land')
        }
        g.dy = 0
        g.y = best
        g.floor = true
        g.ledge = best
        g.airDash = true
      } else g.floor = false
    } else g.floor = false
  }
  if (g.finish && g.echo && !g.dash) {
    const r = g.finish
    g.finish = null
    cast(g, r)
  }
  if (g.y > H + 75) hurt(g, true)
}
function collect(g: Game) {
  if (!found(g) && Math.hypot(g.zone.bird.x - g.x, g.zone.bird.y - g.y + hand) < 63) {
    g.finds |= 1 << g.stage
    g.score += 600
    fx(g, 'bird', g.zone.bird, '拾音　+600')
    charge(g, 1)
  }
  if (openGate(g) && gateDistance(g) < 66) {
    g.score += g.fire * 100 + (g.entryHits === g.hits ? 400 : 0)
    g.spawnT = g.t
    fx(g, 'escape')
    if (g.stage === 1) g.phase = 'route'
    else if (g.stage === 2) g.phase = 'gift'
    else if (g.stage + 1 === areaCount) g.phase = 'won'
    else enter(g, g.stage + 1)
  }
}
export function tick(g: Game, input: number) {
  if (g.phase === 'won') return
  const press = input & ~g.input
  g.input = input
  g.t++
  if (g.phase !== 'play') {
    if (g.phase === 'fallen') {
      if (press & RETRY) {
        g.retries++
        enter(g, g.stage, true)
      }
      return
    }
    if (!(press & (ONE | TWO))) return
    if (g.phase === 'route') g.route = press & ONE ? 'garden' : 'canal'
    else g.gift = press & ONE ? 'wind' : 'ward'
    enter(g, g.stage + 1)
    return
  }
  if (press & RETRY) {
    g.retries++
    enter(g, g.stage, true)
    return
  }
  if (g.frozen) {
    if (press & JUMP) g.jumpBuffer = 8
    if (press & DASH) g.echoBuffer = 8
    g.frozen--
    return
  }
  if (press & STILL && g.harmony >= 2 && !g.still) {
    g.still = 90
    g.stills++
    g.harmony -= 2
    fx(g, 'still', g, '静潮　1.5 秒')
  }
  if (g.still > 0) {
    if (g.echo) g.echo.born++
    g.still--
  } else g.local++
  while (g.events.length && g.t - g.events[0].t > 84) g.events.shift()
  updateBells(g)
  move(g, input, press)
  if (g.fire > 0 && !g.still) hazards(g)
  if (g.fire > 0) collect(g)
}
export function hashGame(g: Game) {
  let n = 2166136261
  for (const c of JSON.stringify([
    g.t,
    g.seed,
    g.hard,
    g.phase,
    g.stage,
    g.local,
    g.step,
    g.x,
    g.y,
    g.dx,
    g.dy,
    g.fire,
    g.harmony,
    g.carry,
    g.still,
    g.stills,
    g.borrowed,
    g.score,
    g.echo,
    g.waves,
    g.finds,
    g.gift,
    g.route,
    g.marks,
    g.reply,
    g.next,
  ])) {
    n = Math.imul(n ^ c.charCodeAt(0), 16777619)
  }
  return (n >>> 0).toString(16).padStart(8, '0')
}
export function summary(g: Game) {
  return {
    won: g.phase === 'won',
    route: g.route,
    gift: g.gift,
    stage: g.stage,
    cleared: g.cleared,
    completed: g.completed,
    frames: g.t,
    score: g.score,
    hits: g.hits,
    falls: g.falls,
    misses: g.misses,
    wrong: g.wrong,
    shadows: g.shadows,
    back: g.back,
    forward: g.forward,
    duos: g.duos,
    perfects: g.perfects,
    beats: g.beats,
    chain: g.maxChain,
    birds: birdCount(g.finds),
    retries: g.retries,
    stills: g.stills,
    borrowed: g.borrowed,
  }
}
export type Take = ReturnType<typeof summary>
export const seconds = (frames: number) => (frames / 60).toFixed(1) + ' 秒'
export function clock(t: number) {
  const n = Math.floor(t / 60)
  return (
    Math.floor(n / 60)
      .toString()
      .padStart(2, '0') +
    ':' +
    (n % 60).toString().padStart(2, '0')
  )
}
export function guidance(g: Game): string {
  if (openGate(g)) return '风门已开，走进右边的光门。纸鸟可以留给下一次。'
  if (!g.echo) {
    if (g.stage === 0 && !g.step)
      return g.x > g.spots[0].x ? '按住左方向再按 J，反向穿过第一枚铃' : '按 J 向前冲刺，在原地留下分身'
    if (g.stage === 1 && !g.step && needed(g) === 'back') return '蓝铃用回身。按 J 留影，再按 J 回到原地'
    if (g.stage === 0) return '在两枚铃的同一侧按 J，继续移动拉长弦'
    const f = g.zone.phrases[g.step]
    if (Math.abs(f.start.y - f.end.y) > 50) return '从一端留影，再跳上或离开高台，斜着穿过风铃'
    if (f.count === 3) return '拉长弦，让三枚铃同时亮起'
    return '按 J 留影，让弦穿过这组风铃'
  }
  if (!tuned(g)) {
    const first = g.spots[0],
      last = g.spots[g.spots.length - 1]
    if (
      (first.x - g.echo.x) * (last.x - g.echo.x) < 0 &&
      Math.min(Math.abs(first.x - g.echo.x), Math.abs(last.x - g.echo.x)) > windowRadius(g)
    )
      return '分身在双铃之间。按 J 收回，从铃的外侧重新留影'
    if (Math.abs(g.echo.x - g.x) < 165 && g.dash) return '继续移动，拉长琴弦'
    if (g.spots.every(p => p.y < g.y - hand - windowRadius(g))) return '按空格跳起，调整琴弦高度'
    if (g.spots.every(p => p.x > g.x) && g.echo.x < g.x) return '继续向右移动，穿过整组铃'
    if (g.spots.every(p => p.x < g.x) && g.echo.x > g.x) return '继续向左移动，穿过整组铃'
    return '移动或跳跃，让所有铃同时发亮。J 可回到起点'
  }
  if (!onBeat(g)) return '弦已对齐，等光环缩进白色刻度再收弦'
  if (phraseChoice(g)) return 'J 固定下两组铃，K 让第一波潮声晚 1 秒'
  if (rising(g))
    return (
      '金色预警！现在按 ' +
      (needed(g) === 'back' ? 'J 回身' : needed(g) === 'forward' ? 'K 拨弦' : 'J 或 K') +
      ' 可以借潮，消去这波危险'
    )
  return needed(g) === 'back'
    ? '蓝铃亮起，按 J 回身'
    : needed(g) === 'forward'
      ? '金铃亮起，按 K 拨弦留在前方'
      : '白铃亮起，K 留在前方，J 回到分身处'
}
