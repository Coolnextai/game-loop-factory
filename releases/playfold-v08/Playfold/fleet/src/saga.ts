// A save contains controls and choices only. Restoring it re-runs both rulesets.
// Derived scores and resource awards are never trusted from storage.
import {
  create,
  replay,
  target,
  TOTAL,
  type Command,
  type Frame,
  type Spec,
  type Protocol,
  type Plan,
} from './rules.ts'
import { bonus, readDuel, type Blackbox, type Skirmish } from './duel.ts'
import { course, recover, type Move, type Flight } from './flight.ts'

export type Checkpoint = 'contact' | 'handover' | 'fork' | 'window' | 'evac' | 'return' | 'carry' | 'final'
export type Memory = {
  schema: 1
  stage: Checkpoint
  contact: Move[]
  log: Command[]
  protocol: Protocol | null
  early?: number
  exit?: 'return' | 'carry'
  last?: Move[]
  crossing?: Blackbox
}
export type Mission = {
  spec: Spec
  memory: Memory
  inbound?: Flight
  battle?: Frame
  outbound?: Flight
  crossing?: Skirmish
}
export function createMission(spec: Spec): Mission {
  return { spec: { ...spec }, memory: { schema: 1, stage: 'contact', contact: [], log: [], protocol: null } }
}
export function planFrom(m: Mission): Plan {
  return {
    ...(m.spec.duel && m.crossing ? bonus(m.crossing) : {}),
    signals: m.inbound?.signals || 0,
    protocol: m.memory.protocol,
    early: m.memory.early,
    sampled: m.inbound?.focus === 1,
  }
}
export function beginBattle(m: Mission) {
  m.memory.protocol = null
  delete m.memory.early
  m.memory.log = []
  m.memory.stage = 'handover'
  delete m.memory.exit
  delete m.memory.last
  delete m.outbound
  const f = (m.battle = create(m.spec, undefined, planFrom(m)))
  return f
}
export function forkTime(f: Frame) {
  return f.schedule.waves[4].start - 0.185
}
export const windowTime = (f: Frame) => f.schedule.waves[8].start - 0.085
// Only successful, resolved counter hits travel across chapters. Re-evaluate
// on load from the replayed command log, never a saved inventory.
export function ghostsEarned(f?: Frame) {
  return f?.spec.pursuit && f.spec.deep
    ? Math.min(
        2,
        (f.spec.logistics ? f.stored : 0) +
          (f.spec.counter ? f.results.filter(x => x.method === 'counter').length : 0),
      )
    : 0
}
export function startExit(m: Mission, leg: 'return' | 'carry') {
  m.memory.stage = leg
  m.memory.exit = leg
  delete m.memory.last
  delete m.outbound
}
export function rescueLimit(f: Frame) {
  return Math.min(300, Math.ceil((TOTAL - f.left) * 0.42))
}
export function rescued(f: Frame, signals: number) {
  return Math.round((rescueLimit(f) * Math.min(5, signals)) / 5)
}
export const towUnits = (flight: Flight) =>
  flight.course.deep ? (flight.signals + flight.linked) / 2 : flight.signals
export function report(m: Mission) {
  const f = m.battle as Frame,
    o = m.outbound as Flight
  const save = o.course.id === 'return',
    arrived = o.result === 'arrived'
  const found = save && arrived ? rescued(f, towUnits(o)) : 0
  const total = Math.min(TOTAL, f.left + found)
  const met = total >= target(m.spec)
  const delivered = !save && arrived && o.signals >= 3
  const master = !o.course.deep || o.linked === o.course.gates.length
  const success = arrived && met && (save ? o.signals >= 3 : delivered)
  const complete =
    !!m.spec.pursuit &&
    save &&
    success &&
    master &&
    o.signals === 5 &&
    f.left === TOTAL &&
    o.damage === 0 &&
    o.passes.length === 2 &&
    o.passes.every(p => p.clear)
  const grade = complete
    ? 'constellation'
    : !arrived
      ? 'lost'
      : !met
        ? 'ashes'
        : save
          ? o.signals === 5 && master
            ? 'home'
            : success
              ? 'lights'
              : 'distant'
          : delivered
            ? o.signals === 4 && master
              ? 'truth'
              : 'data'
            : 'silence'
  return { grade, found, total, arrived, met, delivered, success }
}
function must(x: unknown): asserts x {
  if (!x) throw new Error('战役存档不适用')
}
export function restore(spec: Spec, data: Memory) {
  const m = createMission(spec)
  must(
    data?.schema === 1 && Array.isArray(data.contact) && Array.isArray(data.log) && data.log.length <= 5000,
  )
  must(data.protocol === null || data.protocol === 'link' || data.protocol === 'keep')
  const { stage, exit, early } = data
  must(early === undefined || (spec.deep && Number.isInteger(early) && early >= -1 && early <= 4))
  if (stage === 'contact' || stage === 'handover' || stage === 'fork') must(early === undefined)
  if (stage === 'contact') return m
  must(['handover', 'fork', 'window', 'evac', 'return', 'carry', 'final'].includes(stage))
  m.inbound = recover(course(spec, 'contact'), data.contact)
  must(m.inbound.result === 'arrived')
  m.memory = { schema: 1, stage, contact: m.inbound.log, protocol: data.protocol, early, log: [] }
  if (data.crossing != null) {
    must(spec.duel)
    const run = readDuel(spec, data.crossing)
    must(run.state === 'won' || (stage === 'handover' && run.state === 'refit'))
    m.crossing = run
    m.memory.crossing = run.record
  }
  if (stage === 'handover') {
    beginBattle(m)
    return m
  }
  const plan = planFrom(m)
  const fork = stage === 'fork'
  const stop = stage === 'window'
  if (stop) must(spec.deep && early === undefined)
  if (spec.deep && !stop && !fork) must(early !== undefined)
  const t = fork ? forkTime(create(spec)) : stop ? windowTime(create(spec)) : Infinity
  if (!fork) must(data.protocol)
  for (const a of data.log) must(a && Number.isFinite(a.t) && a.t >= 0 && a.t <= t)
  const f = (m.battle = replay(spec, data.log, t, plan))
  if (early != null && early >= 0) must(f.units[early] > 0)
  m.memory.log = f.log.map(a => ({ ...a }))
  if (fork) {
    m.memory.protocol = null
    f.plan!.protocol = null
    return m
  }
  if (stop || stage === 'evac') return m
  must(exit === 'return' || exit === 'carry')
  m.memory.exit = exit
  if (stage === 'final') {
    must(Array.isArray(data.last))
    m.outbound = recover(course(spec, exit, ghostsEarned(f)), data.last)
    must(m.outbound.result === 'arrived')
    m.memory.last = m.outbound.log
  } else must(stage === exit)
  return m
}
export function checkpointKey(d: Spec) {
  return [
    d.duel ? 'saga8' : 'saga',
    d.logistics
      ? '7.' + Number(!!d.deep) + Number(!!d.counter) + Number(!!d.pursuit)
      : d.pursuit && d.deep
        ? d.counter
          ? 6
          : 5
        : d.counter
          ? d.deep
            ? 4
            : 3
          : d.deep
            ? 2
            : 1,
    d.seed,
    +d.hard,
    d.goal,
    d.mechanic,
    d.tempo,
  ].join('-')
}
export const chapterNames: Record<Checkpoint, string> = {
  contact: '近距接触',
  handover: '舰队指挥',
  fork: '通讯分流',
  window: '预撤窗口',
  evac: '最后的选择',
  return: '折返救援',
  carry: '送出记录',
  final: '战役结局',
}
