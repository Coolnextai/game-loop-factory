// Playfold / Fleet. Both the 3D players and Bench drive this discrete event simulator.
// Distances, optical sweep, and camera cuts are purely presentational. No gameplay depends on FPS.
export const NAMES = ['苍穹', '星河', '远望', '启明', '长夜'] as const
export const TAGS = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ']
export const TOTAL = 2000
export const LIMIT = 3
export const RESERVE = 2
export const labels = {
  split: '独立散阵',
  relay: '联动散阵',
  return: '临界回流',
  mirror: '镜像接力',
  braid: '双阵回流',
  pulse: '脉冲回响',
  tide: '潮汐蓄能',
}
export type Mechanic = keyof typeof labels
export type Spec = {
  version: 1
  mechanic: Mechanic
  seed: number
  hard: boolean
  goal: number
  tempo: number
  light: 'amber' | 'ice' | 'eclipse'
  activity: number
  gain: number
  story?: boolean
  deep?: boolean
  voice?: boolean
  counter?: boolean
  pursuit?: boolean
  logistics?: boolean
  duel?: boolean
  realTime?: boolean
  harbor?: boolean
  cockpit?: boolean
  concise?: boolean
  grid?: 'standard' | 'exchange' | 'buffer'
}
export const MECHANICS = Object.keys(labels) as Mechanic[]
export const DETAILS: Record<Mechanic, string> = {
  split: '每条指令保护一支编队。保留指令，留给后面更密集的突袭。',
  relay: '下令后 0.55 秒，下一编号的编队也会散开。第五队联动第一队。',
  return: '在命中前 0.52 到 1.25 秒下令，成功避开后返还一条指令。',
  mirror: '首尾两队、二四两队相互联动。第三队独立散阵，成功后返还指令。',
  braid: '相邻编队接力散开。领队临界避开后，接力队也避开才能返还指令。',
  pulse: '在临界时机散阵，每次积累两格回响。其余时机积累一格。',
  tide: '少用一条指令，多一次机会。每波结束还剩至少两条指令，加一格回响。',
}
export const DEFAULT: Spec = {
  version: 1,
  mechanic: 'return',
  seed: 2050117,
  hard: false,
  goal: 1200,
  tempo: 1,
  light: 'amber',
  activity: 1,
  gain: 0.7,
}
export const CLEAR = 0.52
export const LINK = 0.55
export const INTRO = 2.55
export const ROUNDS = 12
export const MAX_ECHO = 4
export function target(spec: Spec) {
  return spec.hard ? Math.min(2000, spec.goal + 240) : spec.goal
}
export function validateSpec(d: Spec) {
  if (
    !d ||
    (d.realTime !== undefined && typeof d.realTime !== 'boolean') ||
    (d.duel !== undefined && typeof d.duel !== 'boolean') ||
    (d.logistics !== undefined && typeof d.logistics !== 'boolean') ||
    (d.cockpit !== undefined && typeof d.cockpit !== 'boolean') ||
    (d.concise !== undefined && typeof d.concise !== 'boolean') ||
    (d.harbor !== undefined && typeof d.harbor !== 'boolean') ||
    (d.grid !== undefined && !['standard', 'exchange', 'buffer'].includes(d.grid)) ||
    (d.pursuit !== undefined && typeof d.pursuit !== 'boolean') ||
    (d.counter !== undefined && typeof d.counter !== 'boolean') ||
    (d.voice !== undefined && typeof d.voice !== 'boolean') ||
    (d.deep !== undefined && typeof d.deep !== 'boolean') ||
    (d.story !== undefined && typeof d.story !== 'boolean') ||
    d.version !== 1 ||
    !MECHANICS.includes(d.mechanic) ||
    !Number.isSafeInteger(d.seed) ||
    d.seed < 1 ||
    d.seed > 0xffffffff ||
    typeof d.hard !== 'boolean' ||
    !Number.isInteger(d.goal) ||
    d.goal < 800 ||
    d.goal > 2000 ||
    !['amber', 'ice', 'eclipse'].includes(d.light) ||
    !(typeof d.tempo === 'number' && d.tempo >= 0.72 && d.tempo <= 1.35) ||
    !(typeof d.gain === 'number' && d.gain >= 0 && d.gain <= 1) ||
    !(typeof d.activity === 'number' && d.activity >= 0.2 && d.activity <= 1.6)
  )
    throw Error('舰队参数超出范围')
}
export const bounded = (x: number, a = 0, b = 1) => Math.max(a, Math.min(x, b))
export const sum = (v: number[]) => v.reduce((a, b) => a + b, 0)
export function random(seed: number) {
  let v = seed >>> 0
  return () => {
    v = (Math.imul(v, 1664525) + 1013904223) >>> 0
    return v / 4294967296
  }
}
export type Strike = { group: number; at: number; danger: number }
export type Wave = {
  i: number
  start: number
  hits: Strike[]
  feints: number[]
  hints: number[]
  clear: number
  end: number
}
export type Schedule = { waves: Wave[]; duration: number; exit: number }
export type Command = { t: number; key: Key }
export type Team = 0 | 1 | 2 | 3 | 4
export type Routing = 'store' | 'replenish' | `bond${Team}${Team}`
export type Key = Team | 'sync' | 'echo' | Routing
export type Result = {
  i: number
  group: number
  at: number
  loss: number
  left: number
  method: 'pass' | 'impact' | 'echo' | 'late' | 'perfect' | 'assist' | 'away' | 'counter'
  refund: boolean
}
export type Order = { t: number; group: number; until: number; chain: number; aid: boolean }
export type Signal =
  | 'start'
  | 'sync'
  | 'echo'
  | 'cancel'
  | 'order'
  | 'reveal'
  | 'impact'
  | 'pass'
  | 'perfect'
  | 'end'
  | 'exit'
  | 'link'
  | 'counter'
  | 'phantom'
  | 'route'
export type Event = { t: number; type: Signal; group: number; n: number }
type OrderLine = { head: number; tail: number; from: number }
export type Protocol = 'keep' | 'link'
export type Plan = {
  signals: number
  protocol: Protocol | null
  early?: number
  sampled?: boolean
  rescue?: number
  track?: number
}
export type Frame = {
  plan?: Plan
  schedule: Schedule
  spec: Spec
  t: number
  round: number
  index: number
  units: number[]
  left: number
  stock: number
  assignment?: Routing
  stored: number
  power: number
  sync: number
  ordered: Order[]
  all: Order[]
  linked: OrderLine[]
  log: Command[]
  events: Event[]
  results: Result[]
  deflected: number[]
  calibrated: number[]
  diverted: number[]
  finished: boolean
  evacuating: boolean
  streak: number
  best: number
}
export function pair(mech: Mechanic, i: number) {
  return mech === 'relay' || mech === 'braid' ? (i + 1) % 5 : mech === 'mirror' && i !== 2 ? 4 - i : -1
}
export const alternate = (d: Spec): Mechanic =>
  d.mechanic === 'relay' || d.mechanic === 'braid' ? 'mirror' : 'relay'
export function mechanicOf(f: Frame): Mechanic {
  return f.plan?.protocol === 'link' && f.round >= 4 ? alternate(f.spec) : f.spec.mechanic
}
export function precision(d: Spec) {
  return d.hard ? 1.05 : 1.25
}
export function makeSchedule(spec: Spec): Schedule {
  validateSpec(spec)
  const r = random(spec.seed)
  const waves: Wave[] = []
  const busy = [1, 1, 2, 2, 2, 2, 3, 2, 3, 3, 3, 4]
  const feints = [0, 0, 0, 0, 1, 1, 1, 2, 1, 2, 2, 1]
  let start = INTRO,
    prev = -1
  const speed = spec.tempo * (spec.hard ? 1.2 : 1)
  const tally = [0, 0, 0, 0, 0]
  for (let i = 0; i < ROUNDS; i++) {
    const count = busy[i]
    const choices = [0, 1, 2, 3, 4]
      .map(x => ({ x, p: r() + 0.12 * tally[x] }))
      .sort((a, b) => a.p - b.p)
      .map(y => y.x)
    if (choices[0] === prev) [choices[1], choices[0]] = [choices[0], choices[1]]
    const alert =
      i === 0 ? 5.35 : i === 1 ? 3.8 : i === 4 || i === 7 ? 4.17 : i === 11 ? 4.28 : 3.25 + r() * 0.62
    const impact = start + alert / speed
    const hits = choices.slice(0, count).map((group, k) => {
      tally[group]++
      return {
        group,
        at: impact + (k * (spec.hard ? 0.695 : 0.83)) / Math.sqrt(spec.tempo),
        danger: Math.round((110 + 45 * r() + i * 2.2) * (spec.hard ? 1.12 : 1)),
      }
    })
    const end = hits[count - 1].at + 1.42
    const extra = spec.hard && i >= 3 ? 1 : 0
    const decoys = choices.slice(count, count + feints[i] + extra)
    const hints = choices.slice(0, count + decoys.length).sort((a, b) => a - b)
    const clear = decoys.length ? impact - (spec.hard ? 0.93 : 1.58) : start
    waves.push({ i, start, hits, feints: decoys, hints, clear, end })
    start = end + 0.36
    prev = hits[count - 1].group
  }
  const exit = waves[ROUNDS - 1].end
  return { waves, exit, duration: exit + 4.2 }
}
export function create(d: Spec = DEFAULT, schedule = makeSchedule(d), plan?: Plan): Frame {
  return {
    plan: plan && { ...plan },
    spec: { ...d },
    schedule,
    t: 0,
    round: -1,
    index: 0,
    units: [400, 400, 400, 400, 400],
    left: TOTAL,
    stock: LIMIT,
    stored: 0,
    power: (plan && plan.signals >= 3 ? 1 : 0) + (d.duel ? plan?.rescue || 0 : 0),
    sync: plan ? 1 + Number(plan.signals >= 2) + (d.duel ? plan.track || 0 : 0) : RESERVE,
    ordered: [],
    all: [],
    log: [],
    events: [],
    results: [],
    linked: [],
    deflected: [],
    calibrated: [],
    diverted: [],
    finished: false,
    evacuating: false,
    streak: 0,
    best: 0,
  }
}
export const departed = (f: Frame) =>
  f.spec.deep && f.round >= 8 && f.plan?.early != null ? f.plan.early : -1
export const available = (f: Frame) => (departed(f) >= 0 ? LIMIT - 1 : LIMIT)
export const current = (f: Frame) => f.schedule.waves[f.round]
export const upcoming = (f: Frame) => current(f)?.hits[f.index]
export const active = (f: Frame) => !!upcoming(f) && !f.finished && f.deflected[f.round] == null
export const obscured = (f: Frame) => active(f) && f.t < current(f).clear && f.calibrated[f.round] == null
export const victory = (f: Frame) => f.left >= target(f.spec)
export const slowed = (f: Frame) =>
  active(f) && f.calibrated[f.round] != null && f.t - f.calibrated[f.round] < 1.35
// A public interference pulse has no information about which group is real.
// The interval is defined in simulation time, shared by HUD, playtest and replay.
export function interference(d: Spec, w: Wave) {
  const span = w.clear - w.start
  const beat = 0.55 + 0.094 * Math.sin((d.seed % 1301) * 0.39 + w.i * 2.19)
  const radius = Math.min(span * 0.216, d.hard ? 0.228 : 0.307)
  const center = w.start + span * beat
  return { center, from: center - radius, to: center + radius, span }
}
export function counterWindow(f: Frame) {
  if (!f.spec.counter || !obscured(f) || !f.sync) return null
  const w = current(f),
    { from, to, span } = interference(f.spec, w)
  return {
    open: f.t >= from && f.t <= to,
    late: f.t > to,
    progress: bounded((f.t - w.start) / span),
    start: (from - w.start) / span,
    width: (to - from) / span,
  }
}
export const helpFor = (f: Frame, group: number) => f.ordered.find(x => x.group === group)
export const recent = (f: Frame) => f.results[f.results.length - 1]
export function remaining(f: Frame) {
  if (!active(f)) return []
  if (obscured(f)) return current(f).hints
  return current(f)
    .hits.slice(f.index)
    .map(x => x.group)
}
function emit(f: Frame, type: Signal, t: number, group = -1, n = 0) {
  f.events.push({ type, t, group, n })
}
function enter(f: Frame, w: Wave) {
  if (w.i % 4 === 0) delete f.assignment
  if (w.i === 4 && f.plan?.protocol === 'keep') f.sync++
  if (f.round >= 0 && mechanicOf(f) === 'tide' && f.stock >= 2) f.power = Math.min(MAX_ECHO, f.power + 1)
  f.index = 0
  f.round = w.i
  f.ordered = []
  f.linked = []
  const cap = available(f)
  f.stock = w.i % 4 === 0 ? cap : Math.min(f.stock + 1, cap)
  if (departed(f) >= 0)
    f.ordered.push({ t: w.start - 1, group: departed(f), until: w.end, chain: -1, aid: false })
  emit(f, 'start', w.start, w.hits[0].group, w.i)
}
function charge(f: Frame, n = 1) {
  f.power = Math.min(MAX_ECHO, f.power + n)
}
function hit(f: Frame, step: Strike, w: Wave) {
  const { at, group, danger } = step
  if (group === f.diverted[w.i] && f.deflected[w.i] == null) {
    // The feint counts as a clean escape, with the same single echo credit.
    f.streak++
    f.best = Math.max(f.streak, f.best)
    charge(f)
    f.results.push({ i: w.i, group, at, loss: 0, left: f.units[group], method: 'counter', refund: false })
    emit(f, 'phantom', at, group)
    f.index++
    return
  }
  if (group === departed(f)) {
    f.results.push({ i: w.i, group, at, loss: 0, left: f.units[group], method: 'away', refund: false })
    f.index++
    return
  }
  const mech = mechanicOf(f),
    o = helpFor(f, group)
  const redirect = f.deflected[w.i] != null
  const dt = o ? at - o.t : 0
  const clear = dt + 1e-7 >= CLEAR
  const protect = redirect || clear
  const exact = !redirect && clear && dt <= precision(f.spec) && !o?.aid
  const ratio = redirect ? 0 : bounded(1 - dt / CLEAR)
  const loss = Math.min(f.units[group], clear ? 0 : Math.ceil(danger * ratio))
  const was = f.units[group]
  f.units[group] -= loss
  f.left -= loss
  let refund = false
  const method = redirect
    ? 'echo'
    : !protect
      ? dt > 0
        ? 'late'
        : 'impact'
      : o?.aid
        ? 'assist'
        : exact
          ? 'perfect'
          : 'pass'
  const repay = () => {
    if (f.stock < available(f)) {
      refund = true
      f.stock++
    }
  }
  if (protect && was > 0) {
    f.streak++
    f.best = Math.max(f.best, f.streak)
    if (!redirect) {
      charge(f, mech === 'pulse' && exact ? 2 : 1)
      if ((mech === 'return' && exact) || (mech === 'mirror' && group === 2)) repay()
      if (mech === 'braid' && o) {
        const other = f.results.find(
          h =>
            h.i === w.i &&
            ((exact && h.group === o.chain && h.method === 'assist') ||
              (o.aid && h.group === o.chain && h.method === 'perfect')),
        )
        if (other) repay()
      }
    }
  } else if (loss > 0) f.streak = 0
  f.results.push({ i: w.i, group, at, loss, left: f.units[group], method, refund })
  if (!redirect) emit(f, loss ? 'impact' : exact ? 'perfect' : 'pass', at, group, loss)
  f.index++
}
// Resolve every boundary even when the frame crosses several strikes or a wave transition.
export function advance(f: Frame, to: number) {
  if (!Number.isFinite(to) || to <= f.t || f.finished) return f
  const before = f.t,
    t = Math.min(f.schedule.duration, to)
  while (true) {
    const w = current(f)
    if (w) {
      if (
        w.feints.length &&
        before < w.clear &&
        t >= w.clear &&
        f.calibrated[w.i] == null &&
        f.deflected[w.i] == null
      )
        emit(f, 'reveal', w.clear)
      while (f.index < w.hits.length && w.hits[f.index].at <= t) hit(f, w.hits[f.index], w)
    }
    const next = f.schedule.waves[f.round + 1]
    if (!next || next.start > t) break
    enter(f, next)
  }
  f.t = t
  if (t >= f.schedule.exit && !f.evacuating) {
    f.evacuating = true
    emit(f, 'exit', f.schedule.exit)
  }
  if (t >= f.schedule.duration) {
    f.finished = true
    emit(f, 'end', t)
  }
  return f
}
// One logistics decision per watch. The two linked teams share subsequent orders
// only. An order already sent is never retroactively re-routed.
export function partner(f: Frame, i: number) {
  const route = f.assignment
  if (route?.startsWith('bond')) {
    if (+route[4] === i) return +route[5]
    if (+route[5] === i) return +route[4]
  }
  return pair(mechanicOf(f), i)
}
export function storageSlots(f: Frame) {
  return Math.max(
    0,
    2 - f.stored - (f.spec.counter ? f.results.filter(x => x.method === 'counter').length : 0),
  )
}
export function routeError(f: Frame, key: Routing) {
  if (!f.spec.logistics) return '当前版本没有舰桥调度'
  if (!active(f)) return '等待当前波次的指挥窗口'
  if (f.assignment) return '本轮值班已完成调度'
  if (f.power < 2) return '需要两格回响'
  if (key === 'store') {
    if (!f.plan || !f.spec.deep || !f.spec.pursuit) return '仅在有撤离追击的战役中开放'
    if (!storageSlots(f)) return '幻影已装满'
  } else if (key === 'replenish') {
    if (f.stock >= available(f)) return '本波的指令已满'
  } else {
    if (!/^bond[0-4][0-4]$/.test(key)) return '编组无效'
    const x = +key[4],
      y = +key[5]
    if (x === y || !f.units[x] || !f.units[y] || departed(f) === x || departed(f) === y)
      return '请选择两支在场编队'
  }
  return ''
}
export function command(f: Frame, key: Key): string {
  const t = f.t
  if (!active(f)) return f.round < 0 ? '正在进入阵列' : '等待下一波信号'
  const w = current(f)
  if (typeof key === 'string' && key !== 'sync' && key !== 'echo') {
    const error = routeError(f, key)
    if (error) return error
    f.assignment = key
    f.power -= 2
    if (key === 'store') f.stored++
    else if (key === 'replenish') f.stock++
    emit(f, 'route', t, -1, f.stored)
  } else if (key === 'sync') {
    if (!obscured(f)) return '航迹清晰，无需校时'
    if (!f.sync) return '本场校时次数已用完'
    const mirage = counterWindow(f)?.open
      ? w.hits.find(h => f.units[h.group] > 0 && !helpFor(f, h.group))
      : undefined
    f.sync--
    f.calibrated[f.round] = t
    if (mirage) {
      f.diverted[f.round] = mirage.group
      // Virtual protection is deliberately absent from the ship motion log.
      f.ordered.push({ group: mirage.group, t, until: w.end, chain: -2, aid: true })
      emit(f, 'counter', t, mirage.group)
    } else emit(f, 'sync', t)
  } else if (key === 'echo') {
    if (f.power < MAX_ECHO) return '每避开一次，积累一格回响'
    f.power = 0
    f.deflected[f.round] = t
    emit(f, 'echo', t)
  } else {
    if (!Number.isInteger(key) || key < 0 || key >= 5) return '请选择编队'
    if (key === f.diverted[f.round]) return '这个目标已转移至幻影'
    if (key === departed(f)) return '该队已经先行撤离'
    const cover = helpFor(f, key)
    if (cover) {
      if (cover.aid) return '该编队已收到联动指令'
      const linked = f.ordered.filter(x => x === cover || (x.aid && x.chain === key))
      if (linked.some(x => w.hits.slice(0, f.index).some(h => h.group === x.group))) return '本次已执行'
      for (const x of linked) x.until = t
      f.stock = Math.min(available(f), f.stock + 1)
      f.ordered = f.ordered.filter(x => !linked.includes(x))
      emit(f, 'cancel', t, key)
    } else {
      if (!f.units[key]) return '该编队已失联'
      if (f.stock === 0) return '指令用尽，下一波补充一条'
      const chain = partner(f, key)
      const add = (group: number, time: number, aid: boolean) => {
        const o = { t: time, group, until: w.end - 0.67, chain: aid ? key : chain, aid }
        f.ordered.push(o)
        f.all.push(o)
      }
      add(key, t, false)
      f.stock--
      emit(f, 'order', t, key)
      if (chain >= 0 && !helpFor(f, chain) && f.units[chain])
        add(
          chain,
          t +
            (f.assignment?.startsWith('bond') && [+f.assignment[4], +f.assignment[5]].includes(key)
              ? 0.22
              : LINK),
          true,
        )
    }
  }
  f.log.push({ t, key })
  return ''
}
export function replay(d: Spec, log: Command[], until = Infinity, plan?: Plan): Frame {
  const f = create(d, undefined, plan)
  for (const { t, key } of log) {
    if (t > until) break
    if (t < f.t || !Number.isFinite(t)) throw Error('指令时间错误')
    advance(f, t)
    if (command(f, key)) throw Error('该指令序列不匹配当前规则')
  }
  return advance(f, Math.min(until, f.schedule.duration))
}
