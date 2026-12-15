import { clamp, has, rand, mixSeed, hash, type Spec, deadline, missionGoal } from './spec.ts'

import { type Orbit, type Region, flight, region, orbitStep, endY } from './orbit.ts'
import { emit, type Reward } from './logic.ts'
export const LEFT = 1,
  RIGHT = 2,
  ACTION = 4,
  EXTRA = 8,
  BRAKE = 16
export interface Island {
  x: number
  y: number
  w: number
  phase: number
  coins: { x: number; y: number; id: number }[]
}
export interface Sector {
  start: number
  curve: number
  gate: number
  car: number
  skip: number
}
export type Status = 'playing' | 'won' | 'lost'
export interface State {
  tokens?: number
  orbit?: Orbit
  counts: number[]
  fired: number[]
  bonus: Reward | ''
  bonusAt: number
  magnetUntil: number
  slide: number
  drifted: boolean
  drifts: number
  t: number
  x: number
  y: number
  vx: number
  vy: number
  face: number
  cam: number
  ground: number
  high: number
  last: number
  coyote: number
  jumps: number
  dash: number
  lastLand: number
  checkpoint: number
  hearts: number
  score: number
  picked: number[]
  chain: number
  respawn: number
  buffer: number
  energy: number
  shortcut: number
  fast: number
  stage: number
  perfect: boolean
  bypasses: number
  crashes: number
  day: number
  plants: number[]
  stock: number
  soil: number
  cash: number
  status: Status
  event: string
  eventAt: number
}
export interface Game {
  region?: Region
  spec: Spec
  seed: number
  state: State
  islands: Island[]
  road: Sector[]
  days: { price: number; rain: boolean }[]
}
export const SECTOR = 1100,
  PER_LAP = 3
export const finish = (s: Spec) => s.length * SECTOR * PER_LAP
export function start(s: Spec, seed = 0): Game {
  const random = rand(s.seed * 123457 + mixSeed(seed))
  const islands: Island[] = [],
    road: Sector[] = [],
    days: Game['days'] = []
  let edge = 0
  if (s.kind === 'jump')
    for (let i = 0; i < s.length; i++) {
      const w = i === 0 ? 558 : i === s.length - 1 ? 330 : i === 1 ? 200 : Math.round(152 + random() * 98)
      const off = s.offsets[i] ?? { x: 0, y: 0 }
      const x = i === 0 ? -210 : edge + (i === 1 ? 100 : 76 + Math.round(random() * 22)) + s.difficulty * 18
      const y = i === 0 ? 389 : i === 1 ? 317 : i === 2 ? 376 : Math.round(285 + random() * 116)
      const phase = random() * 6.28
      const coins: Island['coins'] = []
      if (i !== 0) {
        const prev = islands[i - 1]
        const first = prev.x + prev.w - 2,
          end = x + off.x + 20
        const n = s.mission === 'stamp' ? 1 : i === 1 ? 4 : random() > 0.48 ? 3 : 2
        for (let c = 0; c < n; c++) {
          const f = n === 1 ? 0.61 : c / (n - 1)
          coins.push({
            x: first + f * (end - first),
            y:
              prev.y * (1 - f) +
              (y + off.y) * f -
              (s.mission === 'stamp' ? 92 : 69) -
              Math.sin(f * Math.PI) * (s.mission === 'stamp' ? 107 : 53),
            id: i * 10 + c,
          })
        }
      }
      islands.push({ x: x + off.x, y: y + off.y, w, phase, coins })
      edge = x + w
    }
  if (s.kind === 'rally')
    for (let i = 0; i < s.length * PER_LAP; i++) {
      const gate = random() > 0.5 ? -0.56 : 0.56
      const curve = (random() > 0.5 ? -1 : 1) * (0.58 + random() * 0.49),
        car = (random() - 0.5) * 1.3,
        skip = random() > 0.5 ? 204 : 65
      // Consume the same number of random draws for every map, even when an individual value is fixed.
      const pin = s.layout?.[i + 1]
      road.push({
        start: i * SECTOR,
        curve: pin?.turn ? pin.turn * Math.abs(curve) : curve,
        gate: pin?.gate ? pin.gate * 0.56 : gate,
        car,
        skip: pin?.skip ?? skip,
      })
    }
  if (s.kind === 'grow')
    for (let i = 0; i < s.length + 2; i++) {
      const price = has(s, 'prices') ? 3 + Math.floor(random() * 5) : 5,
        rain = random() < 0.32
      const pin = s.layout?.[i + 1]
      days.push({
        price: has(s, 'prices') ? (pin?.price ?? price) : 5,
        rain: has(s, 'climate') && (pin?.rain ?? rain),
      })
    }
  return {
    spec: s,
    seed,
    islands,
    road,
    days,
    ...(s.kind === 'space' ? { region: region(s, seed) } : {}),
    state: {
      ...(s.kind === 'space' ? { orbit: flight(s) } : {}),
      counts: s.rules.map(() => 0),
      fired: s.rules.map(() => 0),
      bonus: '',
      bonusAt: -600,
      magnetUntil: 0,
      slide: 0,
      drifted: false,
      drifts: 0,
      t: 0,
      x: s.kind === 'jump' ? 209 : 0,
      y: s.kind === 'jump' ? 389 : 0,
      vx: 0,
      vy: 0,
      face: 1,
      cam: 0,
      ground: s.mission === 'flight' ? -1 : 0,
      high: 0,
      last: 0,
      coyote: 6,
      jumps: 0,
      dash: 0,
      lastLand: -99,
      checkpoint: 0,
      hearts: s.lives,
      score: 0,
      picked: [],
      chain: 0,
      respawn: 0,
      buffer: 0,
      energy: 1,
      shortcut: 1,
      fast: 0,
      stage: 0,
      perfect: true,
      bypasses: 0,
      crashes: 0,
      day: 1,
      plants: [2, 2, 0, 0, 0, 0],
      stock: 0,
      soil: 0,
      cash: 6,
      status: 'playing',
      event: '',
      eventAt: -300,
    },
  }
}
export const floorY = ({ spec, islands, state }: Game, i: number, t = state.t) => {
  const p = islands[i]
  return p.y + (has(spec, 'drift') && i > 0 && i % 3 !== 2 ? Math.sin(p.phase + t * 0.043) * 35 : 0)
}
function msg(z: State, t: string) {
  z.event = t
  z.eventAt = z.t
}
function jump(g: Game, mask: number, pressed: number) {
  const { state: z, spec: s, islands } = g
  if (z.respawn > 0) z.respawn--
  const d = Number(!!(mask & RIGHT)) - Number(!!(mask & LEFT))
  if (d) z.face = d
  if (pressed & ACTION) z.buffer = 7
  if (z.ground >= 0) {
    z.coyote = 6
    z.jumps = 0
    z.dash = 0
    z.y = floorY(g, z.ground)
  }
  if (z.buffer > 0) {
    if (z.coyote > 0 || (has(s, 'double') && z.jumps < 2)) {
      const first = z.coyote > 0
      z.jumps = first ? 1 : 2
      z.vy = first ? -13.3 : -12.8
      z.ground = -1
      z.coyote = 0
      z.buffer = 0
      if (first && has(s, 'chain')) {
        z.chain = z.t - z.lastLand <= 23 ? z.chain + 1 : 1
        if (z.chain >= 3) {
          z.score++
          msg(z, '连跳 +1')
        }
      }
    }
    z.buffer--
  }
  if (z.coyote > 0) z.coyote--
  if (pressed & EXTRA && has(s, 'dash') && z.dash === 0) {
    z.dash = 11
    z.ground = -1
    z.vy = 0
    msg(z, '冲刺')
  }
  const top = s.speed * 0.056
  if (z.dash > 1) {
    z.vx = z.face * 12
    z.vy = 0
    z.dash--
  } else {
    z.vx += (d * top - z.vx) * (z.ground < 0 ? 0.17 : 0.3)
    if (!d && Math.abs(z.vx) < 0.06) z.vx = 0
    if (z.ground < 0) z.vy = Math.min(has(s, 'glide') && mask & ACTION ? 2.55 : 18, z.vy + 0.006 * s.gravity)
  }
  z.x = clamp(z.x + z.vx, 24, islands.at(-1)!.x + islands.at(-1)!.w - 17)
  const lastY = z.y
  if (z.ground >= 0) {
    const p = islands[z.ground]
    if (z.x < p.x - 8 || z.x > p.x + p.w + 8) {
      z.ground = -1
      z.vy = 0
    }
  } else {
    z.y += z.vy
    for (let i = 0; i < islands.length; i++) {
      const p = islands[i]
      if (z.x < p.x - 8 || z.x > p.x + p.w + 8) continue
      const y = floorY(g, i)
      if (z.vy >= 0 && lastY <= floorY(g, i, z.t - 1) + 2 && z.y >= y) {
        z.y = y
        z.vy = 0
        z.ground = i
        z.lastLand = z.t
        const reached = i > z.high
        z.high = Math.max(z.high, i)
        if (reached) emit(g, 'arrive')
        if (has(s, 'save') && i % 3 === 2 && i > z.checkpoint && i !== islands.length - 1) {
          z.checkpoint = i
          msg(z, '落点已记录')
          emit(g, 'checkpoint')
        }
        break
      }
    }
  }
  for (const p of islands) {
    if (Math.abs(p.x - z.x) > 400) continue
    for (const c of p.coins)
      if (
        !z.picked.includes(c.id) &&
        Math.hypot(c.x - z.x, c.y - (z.y - 26)) <
          (has(s, 'magnet') || z.magnetUntil > z.t ? (s.mission === 'stamp' ? 58 : 118) : 40)
      ) {
        z.picked.push(c.id)
        z.score++
        emit(g, 'pickup')
      }
  }
  if (z.y > 594) {
    z.hearts--
    z.crashes++
    if (z.hearts <= 0) {
      z.status = 'lost'
      msg(z, '信件掉落')
      return
    }
    const p = islands[z.checkpoint]
    z.x = z.checkpoint ? p.x + 54 : 209
    z.y = floorY(g, z.checkpoint)
    z.ground = z.checkpoint
    z.chain = 0
    z.respawn = 42
    z.vy = 0
    z.vx = 0
    z.buffer = 0
    z.face = 1
    msg(z, '重新出发')
  }
  const end = islands.at(-1)!
  if (z.ground === islands.length - 1 && z.x > end.x + end.w * 0.54) {
    if (z.score >= s.goal) z.status = 'won'
    else msg(z, '还差 ' + (s.goal - z.score) + ' 枚金币')
  }
  z.cam = clamp(z.x - 230, 0, Math.max(0, end.x + end.w - 866))
}
export function curvature(g: Game, pos: number) {
  const i = Math.floor(pos / SECTOR),
    r = g.road[i]
  if (!r) return 0
  return r.curve * Math.sin(((pos % SECTOR) / SECTOR) * Math.PI * 2) * (0.46 + g.spec.difficulty * 0.19)
}
export const carPos = (r: Sector, t: number) => r.car + Math.sin(t * 0.018 + r.start) * 0.17
function rally(g: Game, mask: number, pressed: number) {
  const { state: z, spec: s, road } = g
  const old = z.y
  const r = road[z.stage],
    inSector = z.y - r.start
  const turn = curvature(g, z.y)
  if (z.respawn > 0) z.respawn--
  const d = Number(!!(mask & RIGHT)) - Number(!!(mask & LEFT))
  if (pressed & ACTION && z.energy > 0 && z.fast === 0) {
    z.energy--
    z.fast = 88
    msg(z, '加速')
  }
  if (z.fast > 0) z.fast--
  const top = s.speed * 0.024 * (z.fast > 0 ? 1.64 : 1)
  const speed = mask & BRAKE ? top * 0.54 : Math.abs(z.x) > 1 ? top * 0.59 : top
  z.vy += clamp(speed - z.vy, -0.067, z.fast > 0 ? 0.103 : 0.032)
  z.vx += (d * 0.028 - turn * 0.017 * (z.vy / 2.4) - z.vx) * (has(s, 'rain') ? 0.059 : 0.16)
  z.x = clamp(z.x + z.vx, -1.34, 1.34)
  z.y += z.vy
  if (Math.abs(z.x) > 0.93) z.perfect = false
  // Drifting is earned once per sector by steering into the bend under braking.
  const drifting = !!(mask & BRAKE) && d * turn > 0.23 && Math.abs(z.x) < 0.94 && z.vy > 0.72
  z.slide = drifting ? Math.min(28, z.slide + 1) : Math.max(0, z.slide - 2)
  if (z.slide >= 12 && !z.drifted) {
    z.drifted = true
    z.drifts++
    z.energy = Math.min(3, z.energy + 1)
    msg(z, '漂移蓄能 +1')
    emit(g, 'drift')
  }
  const hit =
    has(s, 'traffic') && inSector < 458 && z.y - r.start >= 458 && Math.abs(z.x - carPos(r, z.t)) < 0.3
  if ((Math.abs(z.x) > 1.22 || hit) && !z.respawn) {
    z.hearts--
    z.crashes++
    z.vy *= 0.44
    z.respawn = 65
    z.perfect = false
    z.fast = 0
    z.x *= 0.62
    z.vx = 0
    msg(z, hit ? '擦碰慢车' : '偏离路面')
    if (z.hearts <= 0) {
      z.status = 'lost'
      return
    }
  }
  if (has(s, 'gates') && old < r.start + 790 && z.y >= r.start + 790 && Math.abs(z.x - r.gate) < 0.34) {
    const currency = has(s, 'shared') ? 'energy' : 'shortcut'
    if (z[currency] > 0) {
      z[currency]--
      z.y += r.skip
      z.bypasses++
      msg(z, '驶入近路')
      emit(g, 'shortcut')
    } else msg(z, '缺少能量')
  }
  z.score = Math.floor(z.y)
  if (z.y >= finish(s)) {
    z.status = missionCount(g) >= missionGoal(s) ? 'won' : 'lost'
    if (z.status === 'lost') msg(z, s.mission === 'drift' ? '漂移次数不足' : '近路光门不足')
    z.y = finish(s)
    return
  }
  if (Math.floor(z.y / SECTOR) !== z.stage) {
    z.stage++
    z.slide = 0
    z.drifted = false
    z.energy = z.perfect && has(s, 'turbo') ? 2 : 1
    z.shortcut = 1
    if (z.perfect && z.energy > 1) msg(z, '完美过弯 +1')
    emit(g, 'pass')
    if (z.perfect) emit(g, 'perfect')
    z.perfect = true
  }
}
export const maturity = (s: Spec) => 2 + Math.floor(s.difficulty / 2)
export function options(g: Game) {
  const { state: z, spec: s } = g
  const empty = z.plants.filter(a => !a).length,
    ripe = z.plants.filter(a => a >= maturity(s)).length
  const upgrade = has(s, 'improve') && z.soil < 2 && z.cash >= 6
  const extra = has(s, 'order') && z.day % 3 === 0 && z.stock >= 4 ? 10 : 0
  const price = g.days[z.day - 1].price
  return [
    {
      label: '播种',
      desc: empty ? '种下 ' + Math.min(empty, 2) + ' 株' : '地块已满',
      disabled: !empty,
      value: LEFT,
    },
    { label: '收获', desc: ripe ? '采摘 ' + ripe + ' 株' : '未成熟', disabled: !ripe, value: RIGHT },
    { label: '出售', desc: '+' + (z.stock * price + extra) + ' 金币', disabled: !z.stock, value: ACTION },
    {
      label: upgrade ? '改良' : '休息',
      desc: upgrade ? '花费 6 金币' : '等待一天',
      disabled: upgrade && z.cash < 6,
      value: EXTRA,
    },
  ]
}
function grow(g: Game, pressed: number) {
  const { state: z, spec: s } = g
  const what = options(g).find(a => !a.disabled && a.value & pressed)
  if (!what) return
  const today = g.days[z.day - 1]
  if (what.value === LEFT) {
    for (let i = 0; i < 2; i++) {
      const idx = z.plants.indexOf(0)
      if (idx >= 0) z.plants[idx] = 1
    }
    msg(z, '播种')
    emit(g, 'sow')
  }
  if (what.value === RIGHT) {
    const before = z.stock
    z.plants = z.plants.map(n => {
      if (n < maturity(s)) return n
      z.stock += 1 + z.soil + Number(today.rain)
      return 0
    })
    msg(z, '收获 ' + (z.stock - before) + ' 颗')
    emit(g, 'harvest')
  }
  if (what.value === ACTION) {
    const extra = has(s, 'order') && z.day % 3 === 0 && z.stock >= 4 ? 10 : 0
    const sale = z.stock * today.price + extra
    z.cash += sale
    if (s.mission === 'orders' && extra > 0) z.bypasses++
    z.stock = 0
    msg(z, '+' + sale + ' 金币')
    emit(g, 'sell')
  }
  if (what.value === EXTRA) {
    if (has(s, 'improve') && z.soil < 2 && z.cash >= 6) {
      z.cash -= 6
      z.soil++
      msg(z, '土壤升级')
      emit(g, 'upgrade')
    } else msg(z, '休息')
  }
  if (has(s, 'regrow') && z.day % 2 === 0 && z.plants.includes(0)) z.plants[z.plants.indexOf(0)] = 1
  z.plants = z.plants.map(n => (n ? Math.min(n + 1, maturity(s)) : 0))
  z.score = z.cash
  if (z.day >= s.length) {
    z.status = z.cash >= s.goal && missionCount(g) >= missionGoal(s) ? 'won' : 'lost'
    if (s.mission && z.status === 'lost')
      msg(z, z.cash < s.goal ? '结余不足' : s.mission === 'orders' ? '订单尚未完成' : '土壤尚未复育')
  } else z.day++
}
export function tick(g: Game, mask: number) {
  const z = g.state
  if (z.status !== 'playing') return
  const pressed = mask & ~z.last
  z.t++
  if (g.spec.kind === 'space') orbitStep(g, mask, pressed)
  if (g.spec.kind === 'jump') jump(g, mask, pressed)
  if (g.spec.kind === 'rally') rally(g, mask, pressed)
  if (g.spec.kind === 'grow') grow(g, pressed)
  z.last = mask
  if (g.spec.mission === 'express' && z.t >= deadline(g.spec) && z.status === 'playing') {
    z.status = 'lost'
    msg(z, '邮路已关闭')
  }
  if (z.t >= 60 * 300 && z.status === 'playing') {
    z.status = 'lost'
    msg(z, '本局到时')
  }
}
export function missionCount(g: Game) {
  const { spec: s, state: z } = g
  return s.mission === 'drift' ? z.drifts : s.mission === 'garden' ? z.soil : z.bypasses
}
export function missionStatus(g: Game) {
  const { spec: s, state: z } = g
  if (s.mission === 'express') return '限时 ' + timeStr(Math.max(0, deadline(s) - z.t), true)
  if (s.mission === 'stamp') return '收集 ' + z.score + ' / ' + s.goal
  const name =
    s.mission === 'garden'
      ? '改良'
      : s.mission === 'orders'
        ? '订单'
        : s.mission === 'drift'
          ? '漂移'
          : '光门'
  return missionGoal(s) ? name + ' ' + missionCount(g) + ' / ' + missionGoal(s) : ''
}
export function progress(g: Game) {
  const { spec: s, state: z } = g
  if (z.status === 'won') return 1
  if (s.kind === 'space') return Math.min(0.99, (z.high / endY(s)) * 0.7 + (z.stage / s.length) * 0.3)
  if (s.mission === 'stamp') return (0.6 * z.high) / (s.length - 1) + 0.4 * Math.min(1, z.score / s.goal)
  if (missionGoal(s) > 0)
    return Math.min(
      0.99,
      0.55 * Math.min(1, s.kind === 'rally' ? z.y / finish(s) : z.cash / s.goal) +
        0.45 * Math.min(1, missionCount(g) / missionGoal(s)),
    )
  if (s.kind === 'jump') return z.high / (s.length - 1)
  if (s.kind === 'rally') return Math.min(1, z.y / finish(s))
  return Math.min(1, z.cash / s.goal)
}
export const timeStr = (frames: number, ms = false) => {
  const t = Math.floor(frames / 60),
    f = (x: number) => String(x).padStart(2, '0')
  return f(Math.floor(t / 60)) + ':' + f(t % 60) + (ms ? '.' + f(Math.floor(((frames % 60) * 100) / 60)) : '')
}
// Engines can differ by a few ulps in atan2/hypot. Only the walk cycle and
// visual facing use these accumulators. Keep every simulation field exact.
export function stateHash(s: State) {
  const o = s.orbit
  const value = o
    ? { ...s, orbit: { ...o, steps: Number(o.steps.toFixed(8)), yaw: Number(o.yaw.toFixed(8)) } }
    : s
  return hash(JSON.stringify(value))
}

export function replay(s: Spec, inputs: number[], to = inputs.length, seed = 0) {
  const g = start(s, seed)
  for (let i = 0; i < Math.min(to, inputs.length); i++) tick(g, inputs[i])
  return g
}
export const result = (g: Game) => {
  const s = g.state
  if (g.spec.kind === 'space')
    return (
      (s.status === 'won'
        ? has(g.spec, 'archive') && s.score === g.spec.length
          ? '全员坐标已找回'
          : g.spec.mission === 'escape'
            ? '撤离成功'
            : g.spec.mission === 'flight'
              ? '穿越星门'
              : '星门重启'
        : s.status === 'lost'
          ? s.event
          : (g.spec.mission === 'flight' ? '引力环 ' : g.spec.mission === 'escape' ? '安全门 ' : '中继 ') +
            s.stage +
            ' / ' +
            g.spec.length) +
      (has(g.spec, 'archive') ? ' · 日志 ' + s.score + ' / ' + g.spec.length : '') +
      ' · 氧气 ' +
      Math.ceil(s.orbit!.air / 60) +
      ' 秒'
    )
  if (g.spec.mission)
    return [
      s.status === 'lost' ? s.event : '',
      missionStatus(g),
      g.spec.kind === 'grow'
        ? s.cash + ' / ' + g.spec.goal + ' 金币'
        : g.spec.kind === 'rally'
          ? Math.floor((s.y / finish(g.spec)) * 100) + '% 赛程'
          : s.high + 1 + ' / ' + g.islands.length + ' 座岛',
    ]
      .filter(Boolean)
      .join(' · ')
  if (g.spec.kind === 'grow') return s.cash + ' / ' + g.spec.goal + ' 金币'
  if (g.spec.kind === 'rally')
    return Math.floor(progress(g) * 100) + '% · ' + s.drifts + ' 次漂移 · ' + s.bypasses + ' 次近路'
  return s.score + ' 枚金币 · ' + (s.high + 1) + ' / ' + g.islands.length + ' 座岛'
}
