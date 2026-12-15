// The renderer, the headless pilots and the replay verifier advance the same clock.
// No sub-step or outcome is inferred from wall time, rendered pixels or a saved score.
import { DEFAULT, random, validateSpec, type Spec } from './rules.ts'
import type { Mission } from './saga.ts'

export const CIRCUITS = { standard: '独立供电', exchange: '交替回充', buffer: '蓄能舱' }
export type Circuit = keyof typeof CIRCUITS
export const contracts = { convoy: '接应队列', archive: '传递记录', joint: '双线接驳' }
export type Contract = keyof typeof contracts
export type Cargo = 'crew' | 'archive' | 'charge'
export type Offer = { kind: Cargo; value: number; cost: number }
export type Supply = {
  contract: Contract
  power: number
  links: number
  from: 'exercise' | 'convoy' | 'archive'
}
export const JUNCTIONS = 8
export const HZ = 60
export const laneWidth = 0.33
export const gates = ['天井', '明川', '云堤', '南桥', '森海', '旧站', '长汀', '环城']
export const cargoNames = { crew: '接人', archive: '送信', charge: '充能' }
export const contractsGoal: Record<Contract, [number, number]> = {
  convoy: [6, 4],
  archive: [4, 6],
  joint: [5, 5],
}
export const circuitNote = {
  standard: '独立供电。最多储存 5 格电量。',
  exchange: '连续两站轮换接人和送信，第二站返还 1 格电。充能会打断连锁。',
  buffer: '电池扩为 7 格。充能多得 1 格电，双接多耗 1 格电。',
}
export function supply(m?: Mission, contract: Contract = 'joint'): Supply {
  const o = m?.outbound
  if (!o || m?.memory.stage !== 'final' || o.result !== 'arrived') {
    return { contract, power: 3, links: 1, from: 'exercise' }
  }
  const from = o.course.id === 'return' ? 'convoy' : 'archive'
  // A saved ghost couples two gates. Losing it en route never strands the ship.
  return {
    contract: from,
    from,
    power: 2 + Number(o.signals >= 3) + Number(o.linked >= 3) + Number(!o.damage),
    links: 1 + Math.min(2, o.ghosts || 0),
  }
}
export type Input = { at: number; key: 0 | 1 | 2 | 3 }
export type Passage = {
  lane: number
  kind: Cargo
  at: number
  miss: boolean
  dual: boolean
  rebate: number
  crew: number
  archive: number
  power: number
}
export type Trip = {
  spec: Spec
  circuit: Circuit
  supply: Supply
  goal: [number, number]
  route: Offer[][]
  span: number
  tick: number
  x: number
  v: number
  lane: number
  dual: boolean
  power: number
  capacity: number
  links: number
  crew: number
  archive: number
  log: Input[]
  history: Passage[]
}
export function embark(spec: Spec, cargo = supply()): Trip {
  validateSpec(spec)
  if (
    !Object.hasOwn(contracts, cargo.contract) ||
    !Number.isInteger(cargo.power) ||
    cargo.power < 2 ||
    cargo.power > 5 ||
    !Number.isInteger(cargo.links) ||
    cargo.links < 1 ||
    cargo.links > 3 ||
    !(
      cargo.from === 'exercise' ||
      (cargo.contract === cargo.from && ['convoy', 'archive'].includes(cargo.from))
    )
  )
    throw Error('接驳清单无效')
  const route = charts(spec.seed).map(row => row.map(o => ({ ...o })))
  return createTrip(spec, cargo, route)
}
// A generated chart must be playable even with the worst legitimate starting stock.
// Check all contracts against the smallest battery. The checked path is not passed to the pilot.
const catalog = new Map<number, Offer[][]>()
function charts(seed: number): Offer[][] {
  const known = catalog.get(seed)
  if (known) return known
  const rng = random((seed ^ 0x6dc45ea7) >>> 0)
  for (let attempt = 0; attempt < 32; attempt++) {
    const route = drawChart(rng)
    if (
      !(['convoy', 'archive', 'joint'] as const).every(contract => {
        const cfg = { ...DEFAULT, seed, grid: 'standard' as const }
        return possible(createTrip(cfg, { ...supply(undefined, contract), power: 2 }, route))
      })
    )
      continue
    if (catalog.size > 2048) catalog.clear()
    catalog.set(seed, route)
    return route
  }
  // A bounded fallback avoids an unbounded rejection loop with unusual seeds.
  return drawChart(rng).map(row => row.map(o => (o.kind === 'charge' ? o : { ...o, cost: 1, value: 2 })))
}
function drawChart(rng: () => number) {
  const route: Offer[][] = []
  for (let n = 0; n < JUNCTIONS; n++) {
    const deal = (kind: Cargo): Offer => {
      const large = rng() < 0.53
      const expensive = n !== 0 && rng() < (large ? 0.57 : 0.23)
      return { kind, value: large ? 2 : 1, cost: expensive ? 2 : 1 }
    }
    const trio: Offer[] = [
      deal('crew'),
      deal('archive'),
      { kind: 'charge', value: rng() < 0.45 ? 3 : 2, cost: 0 },
    ]
    // Every row has the same opportunities for every policy and circuit, even in hard mode.
    for (let i = 2; i > 0; --i) {
      const swap = Math.floor(rng() * (i + 1))
      ;[trio[i], trio[swap]] = [trio[swap], trio[i]]
    }
    route.push(trio)
  }
  return route
}
function createTrip(spec: Spec, cargo: Supply, route: Offer[][]): Trip {
  const circuit = spec.grid ?? 'standard'
  return {
    spec: { ...spec },
    circuit,
    supply: { ...cargo },
    goal: [...contractsGoal[cargo.contract]],
    route,
    span: Math.round((HZ * (spec.hard ? 4.75 : 6.4)) / spec.tempo),
    tick: 0,
    x: 1,
    v: 0,
    lane: 1,
    dual: false,
    power: cargo.power,
    capacity: circuit === 'buffer' ? 7 : 5,
    links: cargo.links,
    crew: 0,
    archive: 0,
    history: [],
    log: [],
  }
}
export function quote(t: Trip, lane = t.lane, dual = t.dual) {
  const offer = t.route[t.history.length]?.[lane]
  if (!offer) throw Error('接驳已结束或航门无效')
  const recharge = offer.kind === 'charge'
  const prior = t.history.at(-1)
  const rebate = Number(
    (!recharge &&
      t.circuit === 'exchange' &&
      prior &&
      !prior.miss &&
      prior.kind !== 'charge' &&
      prior.kind !== offer.kind) ||
      false,
  )
  const linkCost = t.circuit === 'buffer' ? 2 : 1
  const pair = !recharge && dual && t.links > 0 && t.power >= offer.cost + linkCost
  const cost = offer.cost + (pair ? linkCost : 0)
  const valid = t.power >= cost
  const power = recharge
    ? Math.min(t.capacity - t.power, offer.value + Number(t.circuit === 'buffer'))
    : valid
      ? rebate - cost
      : 0
  const crew = valid && !recharge ? (offer.kind === 'crew' ? offer.value : Number(pair)) : 0
  const archive = valid && !recharge ? (offer.kind === 'archive' ? offer.value : Number(pair)) : 0
  return { ...offer, cost, power, crew, archive, valid, pair, rebate: valid ? rebate : 0, linkCost }
}
export const finished = (t: Trip) => t.history.length === JUNCTIONS
export function steer(t: Trip, key: Input['key']) {
  if (finished(t) || !Number.isInteger(key) || key < 0 || key > 3 || t.log.length >= 2048) return false
  if (key === 3) {
    if (!t.dual && !quote(t, t.lane, true).pair) return false
    t.dual = !t.dual
  } else {
    if (key === t.lane) return false
    t.lane = key
    t.dual = false
  }
  t.log.push({ at: t.tick, key })
  return true
}
export function advancePort(t: Trip, frames = 1) {
  if (!Number.isSafeInteger(frames) || frames < 0) throw Error('接驳时间无效')
  while (frames-- > 0 && !finished(t)) {
    t.v += ((t.lane - t.x) * 30 - 9.5 * t.v) / HZ
    t.x += t.v / HZ
    t.tick++
    if (t.tick % t.span) continue
    const q = quote(t)
    const miss = !q.valid || Math.abs(t.x - t.lane) > laneWidth
    if (!miss) {
      t.crew += q.crew
      t.archive += q.archive
      t.power += q.power
      t.links -= Number(q.pair)
    }
    t.history.push({
      at: t.tick,
      lane: t.lane,
      kind: q.kind,
      miss,
      dual: !miss && q.pair,
      rebate: miss ? 0 : q.rebate,
      power: t.power,
      crew: t.crew,
      archive: t.archive,
    })
    t.dual = false
  }
}
export function verdict(t: Trip) {
  const crew = t.crew >= t.goal[0],
    archive = t.archive >= t.goal[1]
  return {
    clear: finished(t) && crew && archive,
    ending: !finished(t)
      ? 'flying'
      : crew && archive
        ? 'both'
        : crew
          ? 'crew'
          : archive
            ? 'archive'
            : 'empty',
    progress: (Math.min(1, t.crew / t.goal[0]) + Math.min(1, t.archive / t.goal[1])) / 2,
    misses: t.history.filter(a => a.miss).length,
    handovers: t.history.filter(a => a.dual).length,
  } as const
}
export type PortLog = { schema: 1; supply: Supply; tick: number; log: Input[] }
export const recordPort = (t: Trip): PortLog => ({
  schema: 1,
  supply: { ...t.supply },
  tick: t.tick,
  log: t.log.map(x => ({ ...x })),
})
export function replayPort(d: Spec, r: PortLog) {
  if (r?.schema !== 1 || !r.supply || !Array.isArray(r.log) || r.log.length > 2048)
    throw Error('接驳回放无效')
  const t = embark(d, r.supply)
  if (!Number.isSafeInteger(r.tick) || r.tick < 0 || r.tick > t.span * JUNCTIONS) throw Error('接驳回放越界')
  for (const step of r.log) {
    if (!step || !Number.isSafeInteger(step.at) || step.at > r.tick) throw Error('接驳输入超时')
    advancePort(t, step.at - t.tick)
    if (!steer(t, step.key)) throw Error('接驳输入无效')
  }
  advancePort(t, r.tick - t.tick)
  return t
}

export type Move = { lane: 0 | 1 | 2; pair: boolean }
const lanes = [0, 1, 2] as const
// One-ply projection for ranking only. Hits, misses, spending and all observations
// used as evidence are computed by the live simulator below, including lateral inertia.
export function choices(t: Trip, allow: boolean, strict?: 'crew' | 'archive') {
  const result: { move: Move; next: Trip }[] = []
  for (const lane of lanes) {
    const offer = t.route[t.history.length][lane]
    if (strict && offer.kind !== strict && offer.kind !== 'charge') continue
    for (const pair of allow ? [false, true] : [false]) {
      const q = quote(t, lane, pair)
      if (!q.valid || (pair && !q.pair)) continue
      const pass = {
        at: 0,
        lane,
        kind: q.kind,
        dual: pair,
        miss: false,
        rebate: q.rebate,
        crew: t.crew + q.crew,
        archive: t.archive + q.archive,
        power: t.power + q.power,
      }
      result.push({
        move: { lane, pair },
        next: {
          ...t,
          crew: pass.crew,
          archive: pass.archive,
          power: pass.power,
          links: t.links - Number(pair),
          lane,
          history: [...t.history, pass],
        },
      })
    }
  }
  return result
}
export function utility(t: Trip) {
  const a = Math.max(0, t.goal[0] - t.crew),
    b = Math.max(0, t.goal[1] - t.archive)
  const count = JUNCTIONS - t.history.length
  // Reward progress toward both quotas. Surplus passengers cannot replace records.
  return (
    -(a + b) * 2.9 -
    Math.abs(a - b) * 0.54 +
    Math.min(4, t.power) * Math.min(1, count * 0.57) * 0.92 +
    Math.min(t.links, a, b, count) * 0.92 +
    Math.min(t.power, 6) * 0.016
  )
}
// The oracle is for detecting impossible routes and is never a contender.
// Only the oracle may inspect more than the current two posted junctions.
export function possible(t: Trip, visited = new Set<string>()): boolean {
  if (t.crew >= t.goal[0] && t.archive >= t.goal[1]) return true
  if (
    Math.max(0, t.goal[0] - t.crew) + Math.max(0, t.goal[1] - t.archive) >
    2 * (JUNCTIONS - t.history.length) + t.links
  )
    return false
  if (finished(t)) return false
  const key = [t.history.length, t.crew, t.archive, t.power, t.links, t.history.at(-1)?.kind].join('/')
  if (visited.has(key)) return false
  visited.add(key)
  const opts = choices(t, true).sort((a, b) => utility(b.next) - utility(a.next))
  return opts.some(x => possible(x.next, visited))
}
