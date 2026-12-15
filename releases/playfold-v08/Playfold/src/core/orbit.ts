import type { Game } from './play.ts'
import { type Spec, clamp, has, rand, mixSeed } from './spec.ts'
import { emit } from './logic.ts'

export const FORWARD = 32,
  BACK = 64,
  SCAN = 128,
  SERVICE = 256
export const STRETCH = 34
export const endY = (s: Spec) => s.length * STRETCH + 15
export type Deck = {
  kind: 'hub' | 'bridge' | 'detour' | 'end'
  id: number
  x: number
  y: number
  w: number
  d: number
  area: number
}
export type Field = {
  i: number
  x: number
  end: number
  start: number
  main: number
  side: number
  gap: number
  supply: number
  phase: number
  pulse: number
  distance: number
}
export type Region = { areas: Field[]; decks: Deck[]; endX: number }
export type Orbit = {
  railAt: number
  railX: number
  railY: number
  railAtStage: number
  railTapped: boolean
  railHits: number
  railWin: number
  solarAt: number
  flareHits: number
  sectorFlares: number
  flashAt: number
  syncHits: number
  syncMiss: number
  missAt: number
  h: number
  dh: number
  air: number
  yaw: number
  steps: number
  cool: number
  guard: boolean
  scan: number
  changeAt: number
  damagedAt: number
  collectedAt: number
  collapseAt: number
  unstable: number
  dashX: number
  dashY: number
  liftAt: number
  wave: number
  repairedAt: number
  evaded: number
  dodgeAt: number
  fallCount: number
}
export const flarePeriod = (s: Spec) => 60 * (20 - s.difficulty * 2)
export const flight = (s: Spec): Orbit => ({
  railAt: -600,
  railX: 0,
  railY: 0,
  railAtStage: -1,
  railTapped: false,
  railHits: 0,
  railWin: -600,
  solarAt: flarePeriod(s),
  flareHits: 0,
  sectorFlares: 0,
  flashAt: -300,
  syncHits: 0,
  syncMiss: 0,
  missAt: -300,
  h: s.mission === 'flight' ? launchHeight : 0,
  dh: 0,
  air: s.goal * 60,
  yaw: Math.PI,
  steps: 0,
  cool: 0,
  guard: false,
  scan: -600,
  changeAt: -600,
  damagedAt: -600,
  collectedAt: -600,
  collapseAt: -600,
  unstable: -1,
  dashX: 0,
  dashY: 1,
  liftAt: -200,
  wave: -1,
  repairedAt: -400,
  evaded: 0,
  dodgeAt: -400,
  fallCount: 0,
})
export const zones = ['霜海着陆场', '沉默观测站', '裂隙水道', '巡天阵列', '遗落船坞', '回声内环', '星门']
export const fragments = [
  '失联 01   /   我们听见冰层下有人在敲门。',
  '失联 02   /   那是另一个频率上的求救信号。',
  '失联 03   /   我们穿过了环。等你带回坐标。',
  '失联 04   /   给地球的信藏在返回舱里。',
  '失联 05   /   谢谢你让这里重新亮起来。',
]
const themes = {
  sky: { zones, fragments },
  sunset: {
    zones: ['焦土气闸', '日蚀棱镜', '熔融裂隙', '熄灯平台', '引航楼', '脉冲谷'],
    fragments: [
      '偏航 01   /   太阳风遮住了地球，信标还亮着。',
      '偏航 02   /   我们藏进了环的阴影里。',
      '偏航 03   /   别关掉接收器。听，三声。',
      '偏航 04   /   轨道漂移，备用电源正在启动。',
      '偏航 05   /   追踪黑匣子发出的蓝色闪光。',
    ],
  },
  moon: {
    zones: ['蓝移带', '极光天桥', '低温频段', '静海轨道', '观测环', '信号源'],
    fragments: [
      '归航 01   /   那颗蓝色的星球还在。',
      '归航 02   /   我们已经守了十六年。',
      '归航 03   /   如果听得见，请打开归途。',
      '归航 04   /   记录里还有你离开时的笑声。',
      '归航 05   /   有人正推开舱门。',
    ],
  },
}
export const skyLog = (s: Spec) => themes[s.theme]
// A triangle wave makes the dial readable, and the decision is reproducible in replays.
export function tune(g: Game, t = g.state.t) {
  const { state: z, spec: s } = g
  const o = z.orbit!,
    f = g.region!.areas[z.stage]
  const period = 194 - s.difficulty * 10
  const mark = 1 - Math.abs((((t + (f?.phase || 0)) % period) / period) * 2 - 1)
  const center = 0.26 + ((f?.phase || 0) % 5) * 0.12
  const radius = has(s, 'compass') && t - o.scan < 195 ? 0.28 : 0.168 - s.difficulty * 0.012
  const coded = has(s, 'archive') && z.picked.includes(z.stage)
  const needs = !!f && has(s, 'sync') && !coded
  return { mark, center, radius, coded, needs, ok: !needs || Math.abs(mark - center) <= radius }
}
export function region(s: Spec, seed = 0): Region {
  const rng = rand(s.seed * 128189 + mixSeed(seed))
  const decks: Deck[] = [],
    areas: Field[] = []
  const add = (k: Deck['kind'], a: number, x: number, from: number, to: number, w: number) =>
    decks.push({ id: decks.length, kind: k, x, y: (from + to) / 2, w, d: to - from, area: a })
  const flying = s.mission === 'flight',
    escape = s.mission === 'escape'
  let x = 0
  for (let i = 0; i < s.length; i++) {
    const start = i * STRETCH,
      pin = s.layout?.[i + 1]
    const bend = (rng() > 0.5 ? 1 : -1) * (1.1 + rng() * 2.8)
    const end = flying ? (i % 2 === 0 ? 1 : -1) * (2 + Math.abs(bend) * 0.85) : clamp(x + bend, -3.8, 3.8)
    const main = (x + end) * 0.5
    const dir = rng() > 0.5 ? 1 : -1
    const side = main + (pin?.side ?? dir) * (flying ? 4.6 : escape ? 5.45 : 5.9)
    const gap = (pin?.span ?? 14 + Math.round(rng() * 7) + s.difficulty * 3) / 10
    const supply = clamp(Math.round(((2 + Math.floor(rng() * 7)) * (s.yieldPct ?? 100)) / 100), 2, 16)
    areas.push({
      i,
      x,
      end,
      main,
      start,
      side,
      gap,
      supply: pin?.supply ?? supply,
      phase: Math.floor(rng() * 180),
      pulse: 16 + rng() * 2.2,
      distance: STRETCH,
    })
    if (flying) {
      x = end
      continue
    }
    add('hub', i, x, start - (i ? 6.6 : 10), start + 7.3, i ? 12.2 : 13.2)
    add('bridge', i, main, start + 7.3 + gap, start + STRETCH - 6.6 - gap * 0.82, escape ? 3.25 : 5.5)
    add('detour', i, side, start + 4.6, start + STRETCH - 4.4, escape ? 3.8 : 4.5)
    x = end
  }
  if (flying) return { areas, decks, endX: x }
  add('hub', s.length, x, s.length * STRETCH - 6.6, s.length * STRETCH + 6.9, 12.2)
  add('end', s.length, x, s.length * STRETCH + 6.9, endY(s) + 6.2, 7.8)
  return { areas, decks, endX: x }
}
export function relay(g: Game) {
  const z = g.state,
    field = g.region!.areas[z.stage]
  const x = field?.end ?? g.region!.endX,
    y = field ? field.start + STRETCH : endY(g.spec)
  return { x, y, exit: !field, distance: Math.hypot(z.x - x, z.y - y) }
}
export function wave(g: Game, f: Field) {
  const period = 200 - g.spec.difficulty * 16
  const phase = (g.state.t + f.phase) % period
  return {
    y: f.start + f.pulse + Math.sin((g.state.t + f.phase) * 0.016) * 1.2,
    active: phase < period * 0.69,
    warning: phase > period * 0.83,
  }
}
export function deckUnder(g: Game) {
  const z = g.state,
    o = z.orbit!
  for (const d of g.region!.decks) {
    if (Math.abs(z.y - d.y) > d.d / 2 + 0.12 || Math.abs(z.x - d.x) > d.w / 2 + 0.13) continue
    if (d.kind === 'bridge' && o.unstable === d.area && o.collapseAt > 0 && z.t >= o.collapseAt) continue
    return d
  }
}
// A single, optional aerial passage per sector. Its geometry is also used by the renderer.
// Both endpoints lie over full hub decks. The arc passes through the coil at exactly half time.
export const railFrames = 144,
  railFare = 5,
  railReward = 6
export const coil = (f: Field) => ({
  x: f.main - Math.sign(f.side - f.main) * 3.24,
  y: f.start + 17,
  h: 5.16,
})
export const riding = (g: Game) => g.state.t - g.state.orbit!.railAt < railFrames
export function railPad(g: Game) {
  const { state: z, spec: s } = g,
    o = z.orbit!,
    f = g.region!.areas[z.stage]
  return (
    has(s, 'rail') &&
    !!f &&
    z.ground >= 0 &&
    o.railAtStage !== z.stage &&
    Math.abs(z.x - f.x) <= 3.1 &&
    z.y >= f.start - 0.25 &&
    z.y <= f.start + 7.3
  )
}
export function railWindow(s: Spec) {
  const radius = 22 - 2 * s.difficulty
  return { from: railFrames / 2 - radius, to: railFrames / 2 + radius }
}
export function railPath(f: Field, x: number, y: number, t: number) {
  const q = 4 * t * (1 - t),
    m = coil(f)
  const cross = (a: number, b: number, c: number) => a + (b - a) * t + (c - (a + b) * 0.5) * q
  return { x: cross(x, f.end, m.x), y: cross(y, f.start + 29.65, m.y), h: m.h * q }
}
function ride(g: Game, pressed: number, notify: (s: string) => void) {
  const { state: z, spec: s } = g,
    o = z.orbit!,
    f = g.region!.areas[z.stage]
  if (!f || !has(s, 'rail')) return false
  if (z.t - o.railAt > railFrames && pressed & 16 && railPad(g)) {
    if (o.air <= railFare * 60) {
      notify('磁轨需要 5 秒以上氧气')
      return false
    }
    o.railAt = z.t
    o.railAtStage = z.stage
    o.railX = z.x
    o.railY = z.y
    o.railTapped = false
    o.air -= railFare * 60
    z.dash = z.buffer = z.coyote = z.jumps = 0
    z.ground = -1
    o.liftAt = z.t
    notify('进入磁轨  ·  −5 秒氧气')
  }
  const age = z.t - o.railAt
  if (age > railFrames) return false
  const at = railPath(f, o.railX, o.railY, age / railFrames)
  z.vx = (at.x - z.x) * 60
  z.vy = (at.y - z.y) * 60
  o.dh = (at.h - o.h) * 60
  z.x = at.x
  z.y = at.y
  o.h = at.h
  z.high = Math.max(z.high, z.y)
  if (age) {
    const a = Math.atan2(z.vx, -z.vy)
    o.yaw += Math.atan2(Math.sin(a - o.yaw), Math.cos(a - o.yaw)) * 0.2
  }
  const w = railWindow(s)
  if (age >= 10 && !o.railTapped && pressed & 4 && age <= w.to + 12) {
    o.railTapped = true
    if (age >= w.from && age <= w.to) {
      o.air = Math.min(150 * 60, o.air + railReward * 60)
      o.railHits++
      o.railWin = z.t
      notify('磁环共振  ·  +6 秒氧气')
      emit(g, 'ride')
    } else notify('错过充能时机  ·  安全滑行至下站')
  }
  if (age === w.to + 13 && !o.railTapped) notify('错过充能时机  ·  安全滑行至下站')
  if (age === railFrames) {
    z.lastLand = z.t
    z.ground = deckUnder(g)!.id
    z.vx = 0
    z.vy = Math.min(5, z.vy)
    o.dh = o.h = 0
    o.wave = Math.max(f.i, o.wave)
  }
  return true
}
export const hasCache = (s: Spec) => has(s, 'oxygen') || has(s, 'archive')
export function orbitStep(g: Game, mask: number, pressed: number) {
  const { state: z, spec: s } = g,
    o = z.orbit!,
    r = g.region!
  const notify = (label: string) => {
    z.event = label
    z.eventAt = z.t
  }
  const lose = (reason: string) => {
    z.status = 'lost'
    notify(reason)
  }
  const invulnerable = z.t - o.damagedAt < 65
  if (--o.air <= 0) {
    lose('氧气耗尽')
    return
  }
  if (s.mission === 'escape' && z.y <= iceFront(g)) {
    lose('冰裂追上了你')
    return
  }
  if (o.cool > 0) o.cool--
  if (z.respawn > 0) z.respawn--
  if (pressed & SCAN && has(s, 'compass') && z.t - o.scan > 100) {
    o.scan = z.t
    notify(
      s.mission === 'flight' ? '航迹已标出' : hasCache(s) ? '回声扫描已定位侧翼补给' : '定位到下一座中继站',
    )
  }
  if (s.mission === 'flight') {
    glide(g, mask, pressed, notify, lose)
    return
  }
  if (has(s, 'flare') && z.stage < s.length && z.t >= o.solarAt) {
    o.solarAt = z.t + flarePeriod(s)
    o.sectorFlares++
    o.flashAt = z.t
    if (o.guard) {
      o.guard = false
      notify('护盾吸收耀斑')
    } else if (!invulnerable) {
      z.hearts--
      z.crashes++
      o.flareHits++
      o.damagedAt = z.t
      z.chain = 0
      z.perfect = false
      if (!z.hearts) {
        lose('耀斑使装甲失效')
        return
      }
      notify('耀斑掠过  ·  装甲 −1')
    }
  }
  if (has(s, 'rail') && ride(g, pressed, notify)) return
  if (z.buffer) z.buffer--
  if (pressed & 4) z.buffer = 8
  if (z.ground >= 0) z.coyote = 6
  else if (z.coyote) z.coyote--
  const dx = +!!(mask & 2) - +!!(mask & 1),
    dy = +!!(mask & FORWARD) - +!!(mask & BACK)
  const norm = Math.hypot(dx, dy) || 1
  const offPath = g.region!.decks[z.ground]?.kind === 'detour'
  const pace = ((6.55 * s.speed) / 100) * (offPath ? 0.76 : 1)
  if (!z.dash) {
    const inertia = z.ground < 0 ? 0.105 : 0.235
    z.vx += ((dx / norm) * pace - z.vx) * inertia
    z.vy += ((dy / norm) * pace - z.vy) * inertia
  }
  if (pressed & 8 && !o.cool && has(s, 'impulse') && o.h >= -0.4) {
    z.dash = 15
    o.cool = has(s, 'charge') && z.chain > 0 ? 47 : 91
    o.dashX = dx / norm
    o.dashY = !dx && !dy ? 1 : dy / norm
    o.dodgeAt = z.t
    if (has(s, 'siphon')) o.air = Math.max(1, o.air - 120)
    if (z.ground < 0 && o.dh < 0) o.dh = 0
    emit(g, 'thrust')
  }
  if (z.buffer && (z.coyote > 0 || (has(s, 'jets') && z.jumps === 1 && o.h > -0.28))) {
    o.dh = z.jumps === 1 ? 5.55 : 6.9
    z.jumps++
    z.coyote = 0
    z.ground = -1
    z.buffer = 0
    o.liftAt = z.t
    emit(g, 'leap')
  }
  if (z.dash) {
    z.dash--
    const speed = has(s, 'charge') && z.chain > 0 ? 22 : 17.2
    z.vx = o.dashX * speed
    z.vy = o.dashY * speed
  }
  if (Math.abs(z.vx) + Math.abs(z.vy) > 0.4) {
    const angle = Math.atan2(z.vx, -z.vy)
    o.yaw += Math.atan2(Math.sin(angle - o.yaw), Math.cos(angle - o.yaw)) * 0.225
  }
  const target = relay(g)
  z.x = clamp(z.x + z.vx / 60, -15, 15)
  z.y = clamp(z.y + z.vy / 60, -5, target.y + 1.8)
  z.high = Math.max(z.high, z.y)
  o.steps += Math.hypot(z.vx, z.vy) / 60
  const previous = o.h
  o.dh -= (14.3 * (s.gravity / 100)) / 60
  if (z.dash && o.dh < 0 && o.h >= 0) o.dh = 0
  o.h += o.dh / 60
  const tile = deckUnder(g)
  if (tile && previous >= -0.045 && o.h <= 0 && o.dh <= 0) {
    if (z.ground < 0) z.lastLand = z.t
    o.h = o.dh = 0
    z.ground = tile.id
    z.jumps = 0
    if (tile.kind === 'bridge' && has(s, 'collapse') && o.unstable !== tile.area) {
      o.unstable = tile.area
      o.collapseAt = z.t + 218 - s.difficulty * 16
      notify('断桥失稳，加速离开')
    }
  } else z.ground = -1
  if (o.h < -3.1) {
    z.hearts--
    z.crashes++
    o.fallCount++
    o.damagedAt = z.t
    z.chain = 0
    z.perfect = false
    if (!z.hearts) {
      lose('装甲失效')
      return
    }
    const pos = has(s, 'rescue') ? z.stage : 0
    z.y = pos * STRETCH
    z.x = r.areas[pos]?.x ?? r.endX
    z.vx = z.vy = z.dash = z.jumps = 0
    o.h = o.dh = o.cool = 0
    o.unstable = -1
    z.ground = deckUnder(g)?.id ?? 0
    z.respawn = 38
    notify('失足  ·  已返回' + (pos ? '中继站' : '着陆场'))
    return
  }
  for (const f of r.areas) {
    if (Math.abs(z.y - f.start - 17) > 6) continue
    if (
      hasCache(s) &&
      !z.picked.includes(f.i) &&
      Math.hypot(z.x - f.side, z.y - f.start - 17) < 1.85 &&
      o.h < 2.5 &&
      o.h >= 0
    ) {
      z.picked.push(f.i)
      o.collectedAt = z.t
      z.bypasses++
      if (has(s, 'archive')) z.score++
      if (has(s, 'oxygen')) o.air = Math.min(150 * 60, o.air + f.supply * 60)
      if (s.mission === 'escape') notify('缓冲器已激活  ·  冰裂退后 ' + clearance(f).toFixed(1) + ' 米')
      if (has(s, 'flare') && f.i === z.stage) o.solarAt += 240
      if (s.mission !== 'escape')
        notify(has(s, 'archive') ? skyLog(s).fragments[f.i] : '已补充 ' + f.supply + ' 秒氧气')
      emit(g, 'cache')
    }
    if (!has(s, 'surge')) continue
    const w = wave(g, f)
    if (z.y >= w.y - 0.14 && Math.abs(z.x - f.main) <= 2.9 && o.wave < f.i && w.active && o.h >= 0) {
      o.wave = f.i
      if (o.h > 0.79 || z.dash > 0) {
        o.evaded++
        notify('完美闪避')
        emit(g, 'evade')
      } else if (z.t - o.damagedAt >= 65) {
        if (o.guard) {
          o.guard = false
          notify('护盾吸收震荡')
        } else {
          z.hearts--
          z.crashes++
          o.damagedAt = z.t
          z.chain = 0
          z.perfect = false
          notify('震荡波击中  ·  装甲 −1')
          if (!z.hearts) {
            lose('装甲失效')
            return
          }
        }
      }
    }
    if (z.y > w.y + 0.6) o.wave = Math.max(o.wave, f.i)
  }
  const near = relay(g)
  if (
    near.distance <= 3.1 &&
    o.h <= 1.65 &&
    o.h >= 0 &&
    (s.mission === 'escape' || mask & 16 || (mask & SERVICE && has(s, 'service')))
  ) {
    if (near.exit) {
      z.status = 'won'
      notify(
        s.mission === 'escape'
          ? '撤离成功'
          : has(s, 'archive') && z.score === s.length
            ? '星门重启 · 全部信号已寻回'
            : '星门重启 · 返回轨道',
      )
      return
    }
    const dial = tune(g)
    if (dial.needs) {
      if (!(pressed & 16) && !(has(s, 'service') && pressed & SERVICE)) return
      if (!dial.ok) {
        o.air = Math.max(1, o.air - 120)
        o.missAt = z.t
        o.syncMiss++
        notify('频率偏移  ·  −2 秒氧气')
        return
      }
      o.syncHits++
    }
    const escaped = has(s, 'flare') && !o.sectorFlares
    const restore = Boolean(mask & SERVICE) && has(s, 'service') && z.hearts < s.lives && o.air > 8 * 60
    if (restore) {
      o.air -= 8 * 60
      z.hearts++
    }
    if (z.perfect) z.chain++
    else z.chain = 0
    z.stage++
    z.checkpoint = z.stage
    z.perfect = true
    o.repairedAt = z.t
    if (has(s, 'shield')) o.guard = true
    o.solarAt = z.t + flarePeriod(s)
    o.sectorFlares = 0
    notify(
      restore
        ? '修复装甲并接通中继站  ·  −8 秒氧气'
        : (s.mission === 'escape'
            ? '冲过安全门  '
            : dial.needs
              ? '信号校准成功  '
              : has(s, 'sync') && dial.coded
                ? '日志解码成功  '
                : '中继站已接通  ') +
            z.stage +
            ' / ' +
            s.length,
    )
    emit(g, 'relay')
    if (dial.needs) emit(g, 'tune')
    if (escaped) emit(g, 'escape')
  }
}

// Ice propagates in metre coordinates. The charge of each recovered unit
// determines the distance saved. Some low-yield detours cost more than they earn.
export const clearance = (f: Field) => f.supply * 2.1
export const iceFront = (g: Game) =>
  -17 -
  g.state.picked.reduce((d, i) => d + clearance(g.region!.areas[i]), 0) +
  (g.state.t / 60) * (3.28 + 0.255 * g.spec.difficulty)
export const dockingFee = 4
export const cellNet = (f: Field) => f.supply - dockingFee
export const cellReadout = (f: Field) =>
  '氧气 ' + (cellNet(f) >= 0 ? '+' : '−') + Math.abs(cellNet(f)) + ' 秒'
export const launchHeight = 4.7
export const flightHeight = (f?: Field) =>
  !f ? launchHeight : (f.i % 2 === 0 ? 6.45 : 1.45) + (f.phase % 23) / 10
export const ringRadius = (s: Spec, f: Field) => clamp(4.27 - s.difficulty * 0.19 - f.gap * 0.27, 1.95, 3.7)
export function flightRing(g: Game, i = g.state.stage) {
  const f = g.region!.areas[i]
  return {
    x: f?.end ?? g.region!.endX,
    y: f ? f.start + STRETCH : endY(g.spec),
    h: flightHeight(f),
    radius: f ? ringRadius(g.spec, f) : 4.45,
  }
}
export function airCell(f: Field) {
  return { x: f.side, y: f.start + 17, h: 4.7 + Math.sin(f.phase) * 1.36, radius: 1.72 }
}
export function flightDistance(g: Game, point: ReturnType<typeof flightRing>) {
  return Math.hypot(g.state.x - point.x, g.state.orbit!.h - point.h)
}
function glide(
  g: Game,
  mask: number,
  pressed: number,
  notify: (text: string) => void,
  lose: (text: string) => void,
) {
  const { state: z, spec: s } = g,
    o = z.orbit!,
    f = g.region!.areas[z.stage]
  const dx = +!!(mask & 2) - +!!(mask & 1),
    dh = +!!(mask & (FORWARD | 4)) - +!!(mask & BACK)
  const slow = !!(mask & 16)
  const pace = s.speed / 100
  if (pressed & 8 && !o.cool && has(s, 'impulse')) {
    z.dash = 15
    o.cool = has(s, 'charge') && z.chain ? 46 : 92
    o.dodgeAt = z.t
    if (has(s, 'siphon')) o.air = Math.max(1, o.air - 120)
    emit(g, 'thrust')
  }
  if (z.dash) z.dash--
  const boost = z.dash ? (has(s, 'charge') && z.chain ? 2.36 : 2.0) : 1
  // Height is measured at the suit's centre minus its standing pivot.
  z.vx += (dx * 8.3 * pace - z.vx) * 0.145
  o.dh += (dh * 7.6 * pace * (100 / s.gravity) - o.dh) * 0.145
  z.vy += ((slow ? 5.1 : 11.35) * boost * pace - z.vy) * 0.12
  o.yaw = Math.PI - z.vx * 0.044
  z.x = clamp(z.x + z.vx / 60, -13, 13)
  o.h = clamp(o.h + o.dh / 60, -0.35, 11.1)
  const prev = z.y
  z.y += z.vy / 60
  z.high = Math.max(z.high, z.y)
  o.steps += z.vy / 60
  if (f && hasCache(s) && !z.picked.includes(f.i)) {
    const c = airCell(f)
    if (Math.hypot(c.y - z.y, flightDistance(g, c)) <= c.radius) {
      z.picked.push(f.i)
      z.bypasses++
      if (has(s, 'archive')) z.score++
      if (has(s, 'oxygen')) o.air = clamp(o.air + cellNet(f) * 60, 0, 9000)
      o.collectedAt = z.t
      notify((has(s, 'archive') ? '航行日志已收回  ' : '') + (has(s, 'oxygen') ? cellReadout(f) : ''))
      emit(g, 'cache')
      if (o.air <= 0) {
        lose('回收补给时耗尽氧气')
        return
      }
    }
  }
  const target = flightRing(g)
  if (prev < target.y && z.y >= target.y) {
    if (flightDistance(g, target) > target.radius) {
      if (o.guard) {
        o.guard = false
        notify('护盾纠正偏航')
      } else {
        z.crashes++
        z.hearts--
        z.chain = 0
        o.damagedAt = z.t
        if (z.hearts <= 0) {
          lose('偏离引力环，装甲失效')
          return
        }
        o.fallCount++
        z.vx = z.vy = o.dh = z.dash = o.cool = 0
        z.y = z.stage * STRETCH
        z.x = f?.x ?? g.region!.endX
        o.h = flightHeight(g.region!.areas[z.stage - 1])
        z.respawn = 38
        notify('偏离轨道  ·  装甲 −1，重飞本段')
        return
      }
    } else z.chain++
    if (!f) {
      z.status = 'won'
      notify('已穿过星门')
      return
    }
    z.checkpoint = ++z.stage
    if (has(s, 'shield')) o.guard = true
    o.repairedAt = z.t
    notify('穿越引力环  ·  ' + z.stage + ' / ' + s.length)
    emit(g, 'relay')
  }
}
