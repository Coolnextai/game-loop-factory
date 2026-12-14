// The game only interprets these bounded instructions. Neither model text nor user code is executed.
export const clocks = ['J', 'K', 'walk', 'even', 'third', 'after'] as const
export const guards = ['any', 'lit', 'dark', 'close', 'apart', 'mark', 'rim', 'bond'] as const
export const effects = [
  'light',
  'flip',
  'absorb',
  'clear',
  'exchange',
  'call',
  'push',
  'warp',
  'draw',
  'repeat',
] as const
export const targets = ['me', 'ally', 'mirror', 'wings', 'opposite', 'past', 'beacon', 'pair'] as const
export const tasks = ['glow', 'exact', 'harvest', 'guide', 'join', 'cross'] as const
export type Clock = (typeof clocks)[number]
export type Guard = (typeof guards)[number]
export type Effect = (typeof effects)[number]
export type Target = (typeof targets)[number]
export type Quest = (typeof tasks)[number]
export type Clause = [Clock, Guard, Effect, Target]
export type Logic = { delay: number; goals: Quest[]; rules: Clause[] }
export type Layout = { hero: number; ally: number; lit: number; marks: number; dock: number; need: number }
export type Arena = Layout & { limit: number; witness: string }
export type Sigil = { version: 1; name: string; logic: Logic; rooms: Arena[] }
export type Orb = { x: number; y: number; bits: number; bank: number; past: number; phase: number }
export const actions = ['<', '>', 'J', 'K'] as const
export type Action = (typeof actions)[number]
export const symbols: Record<Action, string> = { '<': '←', '>': '→', J: 'J', K: 'K' }
const exact = (o: object, keys: string[]) =>
  !!o &&
  typeof o === 'object' &&
  !Array.isArray(o) &&
  Object.keys(o).length === keys.length &&
  keys.every(x => Object.hasOwn(o, x))
const int = (k: number, max = 6, min = 0) => Number.isInteger(k) && k >= min && k <= max
export const multi = (op: Effect) => ['light', 'flip', 'absorb', 'clear'].includes(op)
export function validRule(c: Clause) {
  if (!Array.isArray(c) || c.length !== 4) return false
  const [on, guard, op, to] = c
  if (!clocks.includes(on) || !guards.includes(guard) || !effects.includes(op) || !targets.includes(to))
    return false
  if (multi(op)) return true
  if (op === 'warp') return ['ally', 'mirror', 'opposite', 'past', 'beacon'].includes(to)
  if (op === 'call' || op === 'draw') return ['me', 'mirror', 'past', 'opposite', 'beacon'].includes(to)
  return to === 'ally'
}
export const memory = (l: Logic) => l.rules.some(c => c[3] === 'past' || c[2] === 'repeat')
export function checkLogic(l: Logic) {
  if (
    !exact(l, ['delay', 'goals', 'rules']) ||
    !int(l.delay, 3, 1) ||
    !Array.isArray(l.goals) ||
    !l.goals.length ||
    l.goals.length > 3 ||
    new Set(l.goals).size !== l.goals.length ||
    l.goals.some(x => !tasks.includes(x)) ||
    !Array.isArray(l.rules) ||
    l.rules.length < 2 ||
    l.rules.length > 6 ||
    !l.rules.every(validRule) ||
    new Set(l.rules.map(c => c.join('/'))).size !== l.rules.length ||
    !['J', 'K'].every(x => l.rules.some(c => c[0] === x)) ||
    (l.goals.includes('exact') && l.goals.includes('glow'))
  )
    throw Error('玩法指令无法执行。请检查触发时机、目标和两项操作。')
}
export function shape(l: Logic) {
  return JSON.stringify([memory(l) ? l.delay : 0, [...l.goals].sort(), l.rules.map(x => x.join(':'))])
}
export function codeOf(v: string) {
  let z = 2166136261
  for (const c of v) z = Math.imul(z ^ c.charCodeAt(0), 16777619)
  return (z >>> 0).toString(36)
}
export function signature(s: Sigil) {
  return JSON.stringify([
    shape(s.logic),
    s.rooms.map(a => [a.hero, a.ally, a.lit, a.marks, a.dock, a.need, a.limit]),
  ])
}
export const checkPoint = (x: number) => Math.max(0, Math.min(6, x))
export const initial = (a: Layout): Orb => ({
  x: a.hero,
  y: a.ally,
  bits: a.lit,
  bank: 0,
  past: a.ally * 73,
  phase: 0,
})
export const packed = (g: Orb) => ((((g.past * 6 + g.phase) * 7 + g.x) * 7 + g.y) * 128 + g.bits) * 5 + g.bank
export function bits(mask: number) {
  let n = 0
  for (; mask; mask &= mask - 1) n++
  return n
}
const nearMask = (n: number) => (n > 0 ? 1 << (n - 1) : 0) | (n < 6 ? 1 << (n + 1) : 0)
export function place(g: Orb, a: Layout, l: Logic, k: Target) {
  switch (k) {
    case 'me':
      return g.x
    case 'mirror':
      return 6 - g.x
    case 'opposite':
      return 6 - g.y
    case 'past':
      return (g.past >> ((l.delay - 1) * 3)) & 7
    case 'beacon':
      return a.dock
    default:
      return g.y
  }
}
export const zone = (g: Orb, a: Layout, l: Logic, k: Target) =>
  k === 'pair' ? (1 << g.x) | (1 << g.y) : k === 'wings' ? nearMask(g.x) : 1 << place(g, a, l, k)
function match(g: Orb, a: Layout, f: Guard) {
  switch (f) {
    case 'lit':
      return !!(g.bits & (1 << g.x))
    case 'dark':
      return !(g.bits & (1 << g.x))
    case 'mark':
      return !!(a.marks & (1 << g.x))
    case 'close':
      return Math.abs(g.x - g.y) <= 1
    case 'apart':
      return Math.abs(g.x - g.y) >= 2
    case 'rim':
      return g.x === 0 || g.x === 6
    case 'bond':
      return g.x === g.y
    default:
      return true
  }
}
export function objective(l: Logic, a: Layout, g: Orb) {
  for (const k of l.goals) {
    if (k === 'glow' && (g.bits & a.marks) !== a.marks) return false
    if (k === 'exact' && g.bits !== a.marks) return false
    if (k === 'harvest' && g.bank < a.need) return false
    if (k === 'guide' && g.y !== a.dock) return false
    if (k === 'cross' && g.x !== a.dock) return false
    if (k === 'join' && g.x !== g.y) return false
  }
  return true
}
export function remaining(l: Logic, a: Layout, g: Orb) {
  let gap = 0
  for (const k of l.goals) {
    if (k === 'glow') gap += bits(a.marks & ~g.bits)
    if (k === 'exact') gap += bits(a.marks ^ g.bits)
    if (k === 'harvest') gap += Math.max(0, a.need - g.bank)
    if (k === 'guide') gap += Math.abs(a.dock - g.y)
    if (k === 'join') gap += Math.abs(g.x - g.y)
    if (k === 'cross') gap += Math.abs(a.dock - g.x)
  }
  return gap
}
export type Machine = { l: Logic; history: number; period: number }
export function compile(l: Logic): Machine {
  const period = l.rules.some(x => x[0] === 'third')
    ? l.rules.some(x => x[0] === 'even')
      ? 6
      : 3
    : l.rules.some(x => x[0] === 'even')
      ? 2
      : 1
  return { l, period, history: memory(l) ? (1 << (l.delay * 3)) - 1 : 0 }
}
export function transition(m: Machine, a: Layout, g: Orb, key: Action, omit = -1): Orb {
  const h = { ...g },
    walk = key === '<' || key === '>'
  if (walk) {
    h.x += key === '<' ? -1 : 1
    if (h.x < 0 || h.x > 6) return g
  }
  h.past = ((g.past << 3) | g.x) & m.history
  const turn = g.phase + 1
  for (let i = 0; i < m.l.rules.length; i++) {
    if (omit === i) continue
    const [when, guard, op, to] = m.l.rules[i]
    if (
      !(
        when === key ||
        (when === 'walk' && walk) ||
        (when === 'even' && turn % 2 === 0) ||
        (when === 'third' && turn % 3 === 0) ||
        when === 'after'
      ) ||
      !match(h, a, guard)
    )
      continue
    switch (op) {
      case 'flip':
        h.bits ^= zone(h, a, m.l, to)
        break
      case 'light':
        h.bits |= zone(h, a, m.l, to)
        break
      case 'clear':
        h.bits &= ~zone(h, a, m.l, to)
        break
      case 'absorb': {
        const held = h.bits & zone(h, a, m.l, to)
        h.bank = Math.min(4, h.bank + bits(held))
        h.bits &= ~held
        break
      }
      case 'exchange': {
        const x = h.x
        h.x = h.y
        h.y = x
        break
      }
      case 'warp':
        h.x = place(h, a, m.l, to)
        break
      case 'call':
        h.y = place(h, a, m.l, to)
        break
      case 'push':
        h.y = checkPoint(h.y + (h.y === h.x ? (h.x < 3 ? 1 : -1) : Math.sign(h.y - h.x)))
        break
      case 'draw':
        h.y += Math.sign(place(h, a, m.l, to) - h.y)
        break
      case 'repeat':
        h.y = place(h, a, m.l, 'past')
        break
    }
  }
  h.phase = turn % m.period
  return h
}
export function openState(m: Machine, a: Layout) {
  const s = initial(a)
  s.past &= m.history
  return s
}
export function runSequence(l: Logic, a: Layout, path: string, omit = -1) {
  const m = compile(l)
  let g = openState(m, a)
  for (const key of path) {
    if (!actions.includes(key as Action)) throw Error('未知的星台动作。')
    g = transition(m, a, g, key as Action, omit)
    if (objective(l, a, g)) break
  }
  return g
}
export const solves = (l: Logic, a: Layout, path: string, omit = -1) =>
  objective(l, a, runSequence(l, a, path, omit))
export const shortcut = (l: Logic, a: Layout, limit: number) =>
  actions.some(k => solves(l, a, k.repeat(limit)))
export type Route = { path: string; visited: number; stopped: boolean }
// Deterministic bounded breadth first search. An exhausted budget never certifies impossibility.
export function findPath(
  l: Logic,
  a: Layout,
  limit: number,
  budget = 16000,
  from?: Orb,
  order: readonly Action[] = actions,
  skip?: Action,
): Route {
  const m = compile(l)
  const p = from || openState(m, a)
  if (objective(l, a, p)) return { path: '', visited: 1, stopped: false }
  const seen = new Set<number>([packed(p)])
  const q: Orb[] = [p],
    trace = ['']
  for (let head = 0; head < q.length; head++) {
    const state = q[head],
      text = trace[head]
    if (text.length >= limit) break
    for (const key of order) {
      if (key === skip) continue
      const next = transition(m, a, state, key)
      if (next === state) continue
      const id = packed(next)
      if (seen.has(id)) continue
      seen.add(id)
      if (objective(l, a, next)) return { path: text + key, visited: seen.size, stopped: false }
      if (seen.size >= budget) return { path: '', visited: budget, stopped: true }
      q.push(next)
      trace.push(text + key)
    }
  }
  return { path: '', visited: seen.size, stopped: false }
}

const confirmed = new Set<string>()
export function checkSigil(s: Sigil) {
  if (
    !exact(s, ['version', 'name', 'logic', 'rooms']) ||
    s.version !== 1 ||
    typeof s.name !== 'string' ||
    !s.name.trim() ||
    s.name.length > 20 ||
    !Array.isArray(s.rooms) ||
    s.rooms.length !== 3
  )
    throw Error('需要一份带三段验证记录的原创规则。')
  checkLogic(s.logic)
  for (const a of s.rooms) {
    if (
      !exact(a, ['hero', 'ally', 'lit', 'marks', 'dock', 'need', 'limit', 'witness']) ||
      ![a.hero, a.ally, a.dock].every(x => int(x)) ||
      !int(a.marks, 127, 1) ||
      !int(a.lit, 127) ||
      !int(a.need, 4, 1) ||
      !int(a.limit, 26, 3) ||
      typeof a.witness !== 'string' ||
      !/^([<>JK]){3,26}$/.test(a.witness) ||
      a.witness.length > a.limit ||
      objective(s.logic, a, initial(a)) ||
      !solves(s.logic, a, a.witness) ||
      shortcut(s.logic, a, a.limit)
    )
      throw Error('缺少真实解，或重复单键可以通过。')
  }
  const key = signature(s) + s.rooms.map(a => a.witness).join(':')
  if (confirmed.has(key)) return
  if (new Set(s.rooms.map(a => JSON.stringify([a.hero, a.ally, a.lit, a.marks, a.dock, a.need]))).size !== 3)
    throw Error('需要三个不同的挑战布局。')
  for (const a of s.rooms) {
    const path = findPath(s.logic, a, a.limit, 9000)
    if (!path.path || path.path !== a.witness || !/[JK]/.test(path.path))
      throw Error('验证解与关卡的最短按键路线不符。')
  }
  if (s.logic.rules.some((_, j) => s.rooms.every(a => solves(s.logic, a, a.witness, j))))
    throw Error('有指令移除后不影响任何通关路线。')
  if (confirmed.size >= 512) confirmed.clear()
  confirmed.add(key)
}
export const guardWords: Record<Guard, string> = {
  any: '',
  lit: '站在亮灯上时',
  dark: '站在暗灯上时',
  close: '相距一格内时',
  apart: '相距两格以上时',
  mark: '站在目标上时',
  rim: '站在两端时',
  bond: '与灯灵重合时',
}
export const targetWords: Record<Target, string> = {
  me: '脚下',
  ally: '灯灵脚下',
  mirror: '镜面位置',
  wings: '左右邻格',
  opposite: '灯灵的镜面',
  past: '旧位置',
  beacon: '终点',
  pair: '两人脚下',
}
export const whenWords: Record<Clock, string> = {
  J: 'J',
  K: 'K',
  walk: '左右移动后',
  even: '每 2 步',
  third: '每 3 步',
  after: '每步结束',
}
export function effectText(c: Clause, delay: number) {
  const [, guard, op, to] = c
  const dest = to === 'past' ? delay + ' 步前的位置' : targetWords[to]
  const v =
    op === 'light'
      ? '点亮' + dest
      : op === 'flip'
        ? '切换' + dest + '的明暗'
        : op === 'absorb'
          ? '收走' + dest + '的光'
          : op === 'clear'
            ? '熄灭' + dest
            : op === 'exchange'
              ? '和灯灵换位'
              : op === 'warp'
                ? '跃到' + dest
                : op === 'call'
                  ? '灯灵移到' + dest
                  : op === 'push'
                    ? '推远灯灵一格'
                    : op === 'draw'
                      ? '灯灵向' + dest + '靠近一格'
                      : '灯灵重走你 ' + delay + ' 步前的位置'
  return guardWords[guard] + v
}
export const actionText = (l: Logic, k: Clock) =>
  l.rules
    .filter(c => c[0] === k)
    .map(c => effectText(c, l.delay))
    .join('，再')
export const describe = (l: Logic) => l.rules.map(c => whenWords[c[0]] + '　' + effectText(c, l.delay))
export function goalText(l: Logic, a?: Layout) {
  return l.goals
    .map(k =>
      k === 'exact'
        ? '只亮金环'
        : k === 'glow'
          ? '点亮所有金环'
          : k === 'guide'
            ? '送灯灵到旗台'
            : k === 'join'
              ? '和灯灵汇合'
              : k === 'cross'
                ? '抵达旗台'
                : '收集' + (a ? ' ' + a.need + ' 份' : '足量') + '光',
    )
    .join('，')
}
export function progress(l: Logic, a: Layout, g: Orb) {
  return l.goals
    .map(k =>
      k === 'exact'
        ? '错位 ' + bits(a.marks ^ g.bits)
        : k === 'glow'
          ? '金环 ' + bits(g.bits & a.marks) + '/' + bits(a.marks)
          : k === 'guide'
            ? '灯灵距旗 ' + Math.abs(a.dock - g.y)
            : k === 'join'
              ? '相距 ' + Math.abs(g.x - g.y)
              : k === 'cross'
                ? '距旗 ' + Math.abs(a.dock - g.x)
                : '存光 ' + g.bank + '/' + a.need,
    )
    .join(' · ')
}
