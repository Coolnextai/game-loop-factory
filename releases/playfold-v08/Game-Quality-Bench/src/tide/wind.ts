// A small, serializable movement language. The simulator and the side-scroller share the forces.
export const sources = { land: '落地', run: '助跑', crest: '腾空', turn: '折返' } as const
export const impulses = {
  rise: '二段跳',
  rush: '空中冲刺',
  recoil: '后空翻',
  skip: '回到起跳点',
  curve: '滑翔',
} as const
export const triggers = { beat: '腾跃 0.2 秒后', crest: '到达最高点时', free: '松开方向时' } as const
export const links = {
  loft: '再升一段',
  sail: '缓降滑行',
  fold: '反向回旋',
  lunge: '向前突进',
  hold: '悬停蓄势',
} as const
export type Source = keyof typeof sources
export type Impulse = keyof typeof impulses
export type Trigger = keyof typeof triggers
export type Link = keyof typeof links
export type Law = { source: Source; impulse: Impulse; trigger: Trigger; link: Link }
export type Hoop = [number, number]
export type AirRoom = { gates: Hoop[]; radius: number }
export type FlightPlan = { jump: number; fire: number; coast: number; steer: -1 | 0 | 1 }
export type Wind = { v: 1; name: string; law: Law; routes: (AirRoom & { plan: FlightPlan })[] }
export type Body = { x: number; y: number; vx: number; vy: number; face: number; floor: boolean }
export type Wing = {
  origin: number
  previous: number
  stride: number
  charge: boolean
  age: number
  tail: number
  air: number
  leaps: number
  casts: number
  combos: number
  last: number
}
export type Flight = Body & {
  wing: Wing
  wind: Wind
  index: number
  frame: number
  prior: number
  pass: number
  best: number
  done: boolean
  resets: number
  elapsed: number
  at: number
  retry: number
  assisted: boolean
  guide: boolean
}
export type FlightRecord = {
  room: number
  casts: number
  combos: number
  resets: number
  frames: number
  assisted: boolean
}
const fields = (a: object, keys: string[]) =>
  !!a &&
  typeof a === 'object' &&
  !Array.isArray(a) &&
  Object.keys(a).length === keys.length &&
  keys.every(k => Object.hasOwn(a, k))
const int = (x: number, min: number, max: number) => Number.isInteger(x) && x >= min && x <= max
export function checkLaw(l: Law) {
  if (
    !fields(l, ['source', 'impulse', 'trigger', 'link']) ||
    !Object.hasOwn(sources, l.source) ||
    !Object.hasOwn(impulses, l.impulse) ||
    !Object.hasOwn(triggers, l.trigger) ||
    !Object.hasOwn(links, l.link)
  )
    throw Error('无法读取这条空中动作规则。')
}
export const structure = (l: Law) => [l.source, l.impulse, l.trigger, l.link].join('/')
export const trackShape = (w: Wind) => JSON.stringify(w.routes.map(r => [r.gates, r.radius]))
export const windID = (w: Wind) => 'wind/' + structure(w.law) + '/' + trackShape(w)
export const windName = (l: Law) =>
  ({ rise: '踏空', rush: '追风', recoil: '逆羽', skip: '回影', curve: '游隼' })[l.impulse] +
  { loft: '升星', sail: '滑翔', fold: '回旋', lunge: '破云', hold: '悬月' }[l.link]
export const chargeText: Record<Source, string> = {
  land: '先跳一次，落地储风',
  run: '在地面跑一段，蓄满风',
  crest: '起跳后升到半空储风',
  turn: '在地面转身一次储风',
}
export const impulseText: Record<Impulse, string> = {
  rise: '蹬空再跳一次',
  rush: '向面朝方向斜冲',
  recoil: '后翻跃向身后',
  skip: '回到起跳点上空再跳',
  curve: '顺风向前滑翔',
}
export const windText = (l: Law) => [
  chargeText[l.source],
  '空中按空格，' + impulseText[l.impulse],
  triggers[l.trigger] + '，' + links[l.link],
]
export const flying = (w: Wing) => w.age > 0
export const openWing = (x: number): Wing => ({
  origin: x,
  previous: 0,
  stride: 0,
  charge: false,
  age: 0,
  tail: 0,
  air: 0,
  leaps: 0,
  casts: 0,
  combos: 0,
  last: -1,
})
export const floorY = 558
export const launchX = 130
export const windBody = (x = launchX): Body => ({ x, y: floorY, vx: 0, vy: 0, face: 1, floor: true })
// Air taps are exclusive with normal jumps. The effect is spent once per flight.
export function advanceWing(
  g: Body,
  w: Wing,
  l: Law,
  dx: number,
  tap: boolean,
  first: boolean,
  omit: 'none' | 'link' | 'charge' | 'launch' = 'none',
) {
  const floor = g.floor || first
  if (first) {
    w.origin = g.x
    w.leaps++
  }
  if (floor) {
    const turned = dx && w.previous && dx !== w.previous
    if (!dx || turned) w.stride = 0
    if (dx) {
      w.previous = dx
      w.stride += Math.abs(g.vx)
    }
    if ((l.source === 'run' && w.stride >= 100) || (l.source === 'turn' && turned)) w.charge = true
    w.air = 0
  } else {
    w.air++
    if (l.source === 'crest' && w.air >= 13 && !w.age) w.charge = true
  }
  if (omit === 'charge') w.charge = false
  if (tap && !floor && !w.age && w.charge && omit !== 'launch') {
    w.age = 1
    w.charge = false
    w.casts++
    const dir = dx || g.face
    switch (l.impulse) {
      case 'rise':
        g.vy = -14.6
        break
      case 'rush':
        g.vx = dir * 14.6
        g.vy = -9.9
        break
      case 'recoil':
        g.vx = -dir * 12.6
        g.vy = -13.2
        break
      case 'skip':
        g.x = w.origin
        g.vx = dir * 5
        g.vy = -15.8
        break
      case 'curve':
        g.vx = dir * 8.8
        g.vy = -8.3
        break
    }
  } else if (w.age) w.age++
  if (
    w.age > 1 &&
    !w.tail &&
    omit !== 'link' &&
    (l.trigger === 'beat' ? w.age >= 13 : l.trigger === 'crest' ? g.vy >= -0.6 : !dx)
  ) {
    w.tail = 1
    w.combos++
    const sign = Math.sign(g.vx) || g.face
    switch (l.link) {
      case 'loft':
        g.vy = -11.6
        break
      case 'fold':
        g.vy = -7
        g.vx = -sign * 12.7
        break
      case 'lunge':
        g.vy = -6.4
        g.vx = sign * 14.6
        break
      case 'hold':
        g.vy = -1
        g.vx = 0
        break
      case 'sail':
        g.vy = -4.3
        g.vx = sign * Math.max(7.2, Math.abs(g.vx))
        break
    }
  } else if (w.tail) w.tail++
}
export function windForces(g: Body, w: Wing, l: Law, dx: number, speed: number) {
  const t = w.tail,
    age = w.age
  if (t > 0 && t <= 16 && l.link === 'hold') {
    g.vx = dx * 1.44
    g.vy = 0
    return
  }
  const gliding =
    (age > 0 && !t && l.impulse === 'curve' && age < 28) || (t > 0 && t < 28 && l.link === 'sail')
  const sliding = t
    ? t < 11 && (l.link === 'fold' || l.link === 'lunge')
    : age <= 10 && ['rush', 'recoil'].includes(l.impulse)
  if (sliding) g.vx = g.vx * 0.974 + dx * 0.14
  else if (gliding) g.vx = Math.min(9, Math.max(-9, g.vx * 0.982 + dx * 0.24))
  else if (Math.abs(g.vx) > speed + 0.3) g.vx *= 0.895
  else g.vx = dx ? Math.min(speed, Math.max(-speed, g.vx + dx * 0.85)) : g.vx * 0.9
  g.vy = Math.min(19, g.vy + (gliding ? 0.325 : 0.76))
}
export function touchGround(w: Wing, l: Law) {
  if (w.air >= 5 && l.source === 'land') w.charge = true
  w.age = 0
  w.tail = 0
  w.air = 0
}
export function startFlight(wind: Wind, index = 0): Flight {
  return {
    ...windBody(),
    wing: openWing(launchX),
    wind,
    index,
    frame: 0,
    prior: 0,
    pass: 0,
    best: 0,
    done: false,
    resets: 0,
    elapsed: 0,
    at: 0,
    retry: 0,
    assisted: false,
    guide: false,
  }
}
export const goalRing = (f: Flight) => f.wind.routes[f.index]
export const airborneCenter = (b: Body) => b.y - 66
export function freshFlight(f: Flight) {
  const w = openWing(launchX)
  w.casts = f.wing.casts
  w.leaps = f.wing.leaps
  w.combos = f.wing.combos
  Object.assign(f, windBody(), { wing: w, frame: 0, pass: 0, resets: f.resets + 1, retry: 0 })
}
export function flightTick(f: Flight, mask: number, omit: 'none' | 'charge' | 'link' | 'launch' = 'none') {
  const edge = mask & ~f.prior
  f.prior = mask
  if (f.done) return
  f.elapsed++
  if (edge & 8) f.guide = !f.guide
  if (edge & 32) {
    freshFlight(f)
    return
  }
  f.frame++
  const dx = Number(!!(mask & 2)) - Number(!!(mask & 1))
  if (dx) f.face = dx
  const tap = !!(edge & 4),
    jump = tap && f.floor
  const w = f.wing,
    l = f.wind.law
  if (jump) {
    f.vy = -16.1
    f.floor = false
  }
  const fired = w.casts
  advanceWing(f, w, l, dx, tap, jump, omit)
  if (w.casts !== fired) w.last = f.frame
  if (flying(w)) windForces(f, w, l, dx, 6.05)
  else {
    f.vx = dx ? Math.max(-6.05, Math.min(6.05, f.vx + dx * (f.floor ? 1.4 : 0.96))) : f.vx * 0.62
    if (Math.abs(f.vx) < 0.2) f.vx = 0
    f.vy = Math.min(19, f.vy + 0.76)
  }
  f.x = Math.max(40, Math.min(1240, f.x + f.vx))
  f.y += f.vy
  f.floor = f.y >= floorY
  if (f.floor) {
    f.y = floorY
    f.vy = 0
    if (w.age) {
      f.pass = 0
      f.retry = f.frame
    }
    touchGround(w, l)
  }
  const r = goalRing(f),
    g = r.gates[f.pass]
  // One continuous flight. A missed second ring cannot be banked across retries.
  if (g && w.age && Math.hypot(g[0] - f.x, g[1] - airborneCenter(f)) <= r.radius) {
    f.pass++
    f.at = f.frame
    f.best = Math.max(f.pass, f.best)
    f.done = f.pass === r.gates.length
  }
}
export const setupFrames = (l: Law) => (l.source === 'land' ? 49 : l.source === 'turn' ? 8 : 0)
// Plans encode only button timings. Playback goes through the ordinary input path.
export function planInput(l: Law, p: FlightPlan, frame: number, shift = 0, drift = 0) {
  const n = frame - setupFrames(l)
  if (n < 0) return l.source === 'turn' ? 1 : n === -49 ? 4 : 0
  let mask = n < p.coast + drift ? 2 : p.steer === 1 ? 2 : p.steer === -1 ? 1 : 0
  if (n === p.jump || n === p.fire + shift) mask |= 4
  return mask
}
export const replayFlight = (
  w: Wind,
  index: number,
  plan = w.routes[index].plan,
  shift = 0,
  drift = 0,
  omit: 'none' | 'link' | 'charge' | 'launch' = 'none',
) => {
  const f = startFlight(w, index)
  const cap = setupFrames(w.law) + plan.fire + 101
  for (let t = 0; t < cap && !f.done; t++) {
    flightTick(f, planInput(w.law, plan, t, shift, drift), omit)
    if (f.retry) break
  }
  return f
}
export const shiftChoices = [-9, -6, -3, 3, 6, 9]
export function checkWind(w: Wind) {
  if (
    !fields(w, ['name', 'v', 'law', 'routes']) ||
    w.v !== 1 ||
    typeof w.name !== 'string' ||
    w.name.length > 20 ||
    !w.name ||
    !Array.isArray(w.routes) ||
    w.routes.length !== 3
  )
    throw Error('需要三段风环的动作记录。')
  checkLaw(w.law)
  let needed = 0
  for (const [i, r] of w.routes.entries()) {
    if (
      !fields(r, ['gates', 'radius', 'plan']) ||
      !int(r.radius, 32, 86) ||
      !Array.isArray(r.gates) ||
      r.gates.length !== (i ? 2 : 1) ||
      r.gates.some(g => !Array.isArray(g) || g.length !== 2 || !int(g[0], 190, 1140) || !int(g[1], 125, 359))
    )
      throw Error('风环位置超出可验证范围。')
    const p = r.plan
    if (
      !fields(p, ['jump', 'fire', 'coast', 'steer']) ||
      !int(p.jump, 2, 135) ||
      !int(p.fire, p.jump + 2, p.jump + 39) ||
      !int(p.coast, p.jump, 205) ||
      !int(p.steer, -1, 1) ||
      !replayFlight(w, i).done
    )
      throw Error('没有通过真实按键复验的航迹。')
    if (!replayFlight(w, i, p, 0, 0, 'link').done) needed++
  }
  if (!needed) throw Error('移除连招后没有任何航迹变化。')
}
export function chargeHint(w: Wing, l: Law) {
  if (w.age) return w.tail ? links[l.link] : impulses[l.impulse]
  return w.charge ? '风已蓄满' : chargeText[l.source]
}
export function flightHint(f: Flight) {
  if (f.done) return '风环通过，回到冒险'
  const {
    wing: w,
    wind: { law: l },
  } = f
  if (f.retry && f.floor && f.frame - f.retry < 70) return '再试一次　L 返回起点'
  if (!w.charge && !w.age) return chargeText[l.source]
  if (!w.age) return f.floor ? '朝风环跑动，按空格起跳' : '再按空格　' + impulses[l.impulse]
  if (!w.tail && l.trigger === 'free') return '松开方向键　触发' + links[l.link]
  return '在落地前穿过金环'
}
export function windPlay(f: Flight, mask: number) {
  if (f.done) return
  if (f.assisted || (mask & ~f.prior & 16 && f.wing.casts >= 2 && f.retry > 0)) {
    if (!f.assisted) {
      freshFlight(f)
      f.assisted = true
      f.guide = true
      f.prior = 0
    }
    mask = planInput(f.wind.law, goalRing(f).plan, f.frame)
  }
  flightTick(f, mask)
}
export const windStatus = (f: Flight) => '风环 ' + f.pass + ' / ' + goalRing(f).gates.length
export const recordFlight = (f: Flight): FlightRecord => ({
  room: f.index,
  casts: f.wing.casts,
  combos: f.wing.combos,
  resets: f.resets,
  frames: f.elapsed,
  assisted: f.assisted,
})
