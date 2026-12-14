import {
  type Action,
  type Arena,
  type Orb,
  type Sigil,
  type Clock,
  type Logic,
  type Clause,
  type Layout,
  symbols,
  compile,
  openState,
  transition,
  objective,
  effectText,
  goalText,
} from '../tide/sigil.ts'
import {
  type Wind,
  type Flight,
  type Law,
  flightTick,
  startFlight,
  planInput,
  airborneCenter,
  setupFrames,
  impulses,
  sources,
  triggers,
  links,
} from '../tide/wind.ts'
export type DraftRule = Wind | Sigil
export const isStar = (item: DraftRule): item is Sigil => 'logic' in item
const variety = (xs: string[]) => new Set(xs).size
const stepWords: Record<Clock, string> = {
  J: 'J',
  K: 'K',
  walk: '移动后',
  even: '每 2 步',
  third: '每 3 步',
  after: '每步',
}
const mini = (c: Clause, l: Logic) =>
  effectText(c, l.delay)
    .replace('切换', '翻转')
    .replace('的明暗', '')
    .replace('站在', '')
    .replace('镜面位置', '镜面格')
    .replace('灯灵重走你 ', '跟随 ')
    .replace(' 步前的位置', ' 步前的格')
const instruction = (l: Logic, k: Clock) => {
  const rules = l.rules.filter(c => c[0] === k)
  return rules.length ? stepWords[k] + ' ' + rules.map(c => mini(c, l)).join('，再') : ''
}
// The interpreter executes matching clauses in program order. The same action and
// the same passive can have different effects when their order is reversed.
const verbs: Record<Clause[2], string> = {
  light: '点灯',
  flip: '翻转',
  clear: '熄灯',
  absorb: '收光',
  exchange: '换位',
  call: '召回',
  push: '推开',
  warp: '跳跃',
  draw: '拉近',
  repeat: '跟随',
}
const orderedInstruction = (l: Logic, k: Clock) => {
  const rules = l.rules.filter(c => c[0] === k || c[0] === 'after')
  return rules.some(c => c[0] === k) ? stepWords[k] + ' ' + rules.map(c => verbs[c[2]]).join(' → ') : ''
}
const airCue = (l: Law): string[] => [
  impulses[l.impulse],
  links[l.link],
  sources[l.source] + '蓄风',
  triggers[l.trigger],
]
// Surface a rule with maximal variation in this batch. Use the same field wherever possible.
export function hints(list: DraftRule[]) {
  if (list.length === 0) return []
  if (list.length === 1)
    return list.map(o => (isStar(o) ? goalText(o.logic) : airCue(o.law).slice(0, 2).join(' → ')))
  if (list.every(isStar)) {
    const all: Clock[] = ['J', 'K', 'walk', 'even', 'third', 'after']
    const rows = all
      .map(k => {
        const labels = list.map(s => instruction(s.logic, k))
        return {
          k,
          labels,
          value:
            variety(labels) * 50 -
            labels.filter(s => !s).length * 8 -
            Math.max(...labels.map(x => x.length)) / 20,
        }
      })
      .sort((a, b) => b.value - a.value)
    const captions = list.map((s, i) => {
      const first = rows.find(row => row.labels[i] && variety(row.labels) > 1)
      if (!first) return goalText(s.logic)
      const need = first.labels.filter(x => x === first.labels[i]).length > 1
      const extra =
        need &&
        rows.find(
          r =>
            r !== first &&
            r.labels[i] &&
            r.labels.some((x, j) => first.labels[i] === first.labels[j] && x !== r.labels[i]),
        )
      return first.labels[i] + (extra ? ' · ' + extra.labels[i] : '')
    })
    if (variety(captions) === list.length) return captions
    return captions.map((base, i) => {
      const same = list.filter((_, j) => captions[j] === base)
      if (same.length === 1) return base
      for (const key of ['J', 'K', 'walk'] as const) {
        const options = same.map(s => orderedInstruction(s.logic, key))
        if (options.every(Boolean) && variety(options) === same.length)
          return orderedInstruction(list[i].logic, key)
      }
      const goals = same.map(s => goalText(s.logic))
      return variety(goals) === same.length ? goalText(list[i].logic) : base
    })
  }
  const fields = list.map(d => (isStar(d) ? [] : airCue(d.law)))
  const orders = [
    [0, 1],
    [2, 0],
    [3, 1],
    [0, 3],
    [2, 1],
    [2, 3],
    [2, 0, 3, 1],
  ]
  const values = orders.map(order =>
    fields.map(f => order.map(i => f[i]).join(order.join() === '0,1' ? ' → ' : ' · ')),
  )
  return values.find(v => variety(v) === list.length) || values[0]
}
export const shortSequence = (path: Action[]) => path.map(a => symbols[a]).join(' ')
export const positions = (mask: number) =>
  Array.from({ length: 7 }, (_, i) => i + 1).filter(v => mask & (1 << (v - 1)))
export const starObservation = (s: Orb) => [s.x, s.y, s.bits, s.bank].join('/')
export function changeText(before: Orb, after: Orb) {
  return (
    [
      before.x !== after.x ? '你到第 ' + (after.x + 1) + ' 格' : '',
      before.y !== after.y ? '灯灵到第 ' + (after.y + 1) + ' 格' : '',
      after.bits & ~before.bits ? '点亮第 ' + positions(after.bits & ~before.bits).join('、') + ' 格' : '',
      before.bits & ~after.bits ? '熄灭第 ' + positions(before.bits & ~after.bits).join('、') + ' 格' : '',
      before.bank !== after.bank ? '收光 +' + (after.bank - before.bank) : '',
    ]
      .filter(Boolean)
      .join('，') || '位置和灯光不变'
  )
}
export type StarExperiment = {
  kind: 'stars'
  room: Arena
  owner: number
  index: number
  keys: Action[]
  distinct: number
  first: number
}
export function runStars(list: Sigil[], room: Layout, keys: Action[]) {
  const engines = list.map(s => compile(s.logic))
  let states = engines.map(m => openState(m, room))
  const snapshots = [states]
  for (const key of keys) {
    states = states.map((g, i) => transition(engines[i], room, g, key))
    snapshots.push(states)
  }
  return snapshots
}
// A breadth-first probe starts at an actual level, stops at the first completed goal, and never
// claims a different memory register or a different goal alone is a visible effect of an action.
export function starExperiment(list: Sigil[]): StarExperiment | undefined {
  if (list.length < 2) return
  const engines = list.map(s => compile(s.logic))
  type Step = { room: Arena; index: number; owner: number; keys: Action[]; states: Orb[]; first: number }
  const source: Step[] = list.flatMap((s, owner) =>
    s.rooms.map((room, index) => ({
      room,
      index,
      owner,
      keys: [],
      states: engines.map(m => openState(m, room)),
      first: 0,
    })),
  )
  const prefer: Action[] = ['J', 'K', '<', '>']
  const queue = source.filter(x => !x.states.some((g, i) => objective(list[i].logic, x.room, g)))
  let best: StarExperiment | undefined
  for (let h = 0; h < queue.length; h++) {
    const { room, owner, index, keys, states, first } = queue[h]
    for (const key of prefer) {
      const next = states.map((g, i) => transition(engines[i], room, g, key))
      if (next.every((g, i) => g === states[i])) continue
      const count = variety(next.map(starObservation))
      const input = [...keys, key]
      const firstAt = first || (count > 1 ? input.length : 0)
      if (count > (best?.distinct || 1)) {
        best = { kind: 'stars', room, owner, index, keys: input, distinct: count, first: firstAt }
        if (count === list.length) return best
      }
      if (input.length < Math.min(room.limit, 5) && !next.some((g, i) => objective(list[i].logic, room, g))) {
        queue.push({ room, owner, index, keys: input, states: next, first: firstAt })
      }
    }
  }
  return best
}
export function finalRule(s: Sigil, key: Action, before: Orb) {
  if ((key === '<' && before.x === 0) || (key === '>' && before.x === 6)) return '已经在边界，这次移动不计步'
  const clock = key === '<' || key === '>' ? 'walk' : key
  const turn = before.phase + 1
  const relevant = s.logic.rules.filter(
    ([k]) =>
      k === clock || k === 'after' || (k === 'even' && turn % 2 === 0) || (k === 'third' && turn % 3 === 0),
  )
  const program = relevant.map(c => effectText(c, s.logic.delay))
  if (clock === 'walk') program.unshift('移动一格')
  return symbols[key] + ' ' + (program.join(' → ') || '此次没有生效规则')
}
const watch = (f: Flight) => ({
  x: Math.round(f.x),
  y: Math.round(airborneCenter(f)),
  pass: f.pass,
  cast: !!f.wing.casts,
  charge: f.wing.charge,
  combo: !!f.wing.combos,
})
export type AirState = ReturnType<typeof watch>
export type AirExperiment = {
  kind: 'air'
  owner: number
  index: number
  frames: AirState[][]
  keys: number[]
  distinct: number
  first: number
  best: number
  spread: number
  fire: number
}
export const airObservation = (f: AirState) => [f.x, f.y, f.pass].join('/')
export function runAir(list: Wind[], owner: number, index: number, change = 0): AirExperiment {
  const ref = list[owner]
  const plan = ref.routes[index].plan
  const flights = list.map(w => startFlight({ ...w, routes: ref.routes }, index))
  const frames = [flights.map(watch)]
  const keys: number[] = []
  let distinct = 1,
    first = 0,
    best = 0,
    spread = 0
  const fire = setupFrames(ref.law) + plan.fire + change + 1
  for (let t = 0; t < setupFrames(ref.law) + plan.fire + 101; t++) {
    const mask = planInput(ref.law, plan, t, change)
    keys.push(mask)
    // One mask for every design, including the charge setup, not independently solved routes.
    for (const f of flights) flightTick(f, mask)
    const row = flights.map(watch)
    frames.push(row)
    const count = variety(row.map(airObservation))
    const gap = Math.max(...row.flatMap(a => row.map(b => Math.hypot(a.x - b.x, a.y - b.y))))
    if (!first && count > 1) first = t + 1
    if (count > distinct || (count === distinct && gap > spread)) {
      distinct = count
      spread = gap
      best = t + 1
    }
    if (flights.some(f => f.done || f.retry)) break
  }
  return { kind: 'air', owner, index, keys, frames, first, best, spread, distinct, fire }
}
export function airExperiment(list: Wind[]): AirExperiment | undefined {
  if (list.length < 2) return
  const choices = list.flatMap((w, i) => w.routes.map((_, k) => runAir(list, i, k)))
  return choices
    .filter(c => c.distinct > 1)
    .sort((a, b) => b.distinct - a.distinct || b.spread - a.spread || a.first - b.first)[0]
}
export function contrast(list: DraftRule[]) {
  return list.every(isStar)
    ? starExperiment(list)
    : list.every((o): o is Wind => !isStar(o))
      ? airExperiment(list)
      : undefined
}
