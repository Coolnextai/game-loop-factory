import { random, type Spec } from './rules.ts'
import {
  choices,
  utility,
  possible,
  type Move,
  advancePort,
  CIRCUITS,
  embark,
  finished,
  HZ,
  JUNCTIONS,
  recordPort,
  replayPort,
  steer,
  supply,
  verdict,
  type Circuit,
  type Contract,
  type Input,
  type Supply,
  type Trip,
} from './harbor.ts'

export const portPolicies = {
  plan: '提前看一站',
  short: '只看当前站',
  solo: '禁用双接',
  fixed: '始终走中门',
  people: '接人优先',
  data: '送信优先',
  late: '最后 0.2 秒换道',
}
export type PortPolicy = keyof typeof portPolicies
const percent = (x: number, n: number) => Math.round((x * 1000) / n) / 10
const cases: Contract[] = ['convoy', 'archive', 'joint']
const grids = Object.keys(CIRCUITS) as Circuit[]
function decide(t: Trip, policy: PortPolicy): Move {
  const allow = policy !== 'solo'
  const strict =
    policy === 'people' && t.crew < t.goal[0]
      ? 'crew'
      : policy === 'data' && t.archive < t.goal[1]
        ? 'archive'
        : undefined
  const options = choices(t, allow, strict)
  let best = -Infinity,
    move = options[0].move
  for (const x of options) {
    let score = utility(x.next)
    if (!finished(x.next) && policy !== 'short' && !strict) {
      const forecast = choices(x.next, allow)
      score = 0.22 * score + Math.max(...forecast.map(f => utility(f.next)))
    }
    if (score > best) {
      best = score
      move = x.move
    }
  }
  return move
}
export function pilotPort(d: Spec, cargo: Supply, policy: PortPolicy = 'plan') {
  const t = embark(d, cargo)
  while (!finished(t)) {
    const offset = policy === 'late' ? t.span - Math.round(0.2 * HZ) : Math.round(t.span * 0.38)
    advancePort(t, offset)
    if (policy !== 'fixed') {
      const m = decide(t, policy)
      steer(t, m.lane)
      if (m.pair) steer(t, 3)
    }
    advancePort(t, t.span - offset)
  }
  return t
}
const routeKey = (t: Trip) =>
  t.history
    .map(v =>
      v.miss ? '×' : (v.kind === 'crew' ? '人' : v.kind === 'charge' ? '电' : '信') + (v.dual ? '+' : ''),
    )
    .join(' ')
function control(t: Trip) {
  return { ...verdict(t), crew: t.crew, archive: t.archive, power: t.power, path: routeKey(t) }
}
function evaluate(d: Spec, grid: Circuit, seeds: number[], full: boolean) {
  const rows = seeds.flatMap(seed =>
    cases.map(contract => {
      const cfg = { ...d, grid, seed }
      const load = supply(undefined, contract)
      const run = (policy: PortPolicy) => pilotPort(cfg, load, policy)
      const navigator = run('plan'),
        result = control(navigator)
      const fixed = control(run('fixed')),
        solo = control(run('solo'))
      const reloaded = replayPort(cfg, recordPort(navigator))
      const replay =
        JSON.stringify(navigator.history) === JSON.stringify(reloaded.history) &&
        navigator.links === reloaded.links
      const kit: Supply = { ...load, power: 5, links: 2 }
      const extras = full
        ? {
            short: control(run('short')),
            people: control(run('people')),
            data: control(run('data')),
            late: control(run('late')),
            supplied: control(pilotPort(cfg, kit)),
            viable: result.clear || possible(embark(cfg, load)),
          }
        : undefined
      return { seed, contract, plan: result, fixed, solo, replay, extras }
    }),
  )
  const wins = rows.filter(v => v.plan.clear).length
  const blind = rows.filter(v => v.fixed.clear).length
  const live = rows.filter(v => v.plan.clear && !v.solo.clear).length
  const lost = rows.filter(v => !v.plan.clear && v.solo.clear).length
  const replays = rows.filter(v => v.replay).length
  const byContract = cases.map(contract => ({
    contract,
    wins: rows.filter(v => v.contract === contract && v.plan.clear).length,
  }))
  // Only training decides the challenger. Blind successes, near-trivial quota,
  // unequal contracts and harm caused by spending a coupler all carry penalties.
  const objective = percent(
    wins - 2 * blind - 0.5 * lost - Math.max(0, wins - rows.length * 0.92) * 2,
    rows.length,
  )
  return {
    grid,
    n: rows.length,
    wins,
    rate: percent(wins, rows.length),
    blind,
    live,
    lost,
    replays,
    byContract,
    objective,
    rows,
  }
}
// One random chart produces three correlated contracts. Resample whole charts
// in each paired draw, keeping policy and candidate comparisons on the same deal.
function paired(changes: number[], salt: number) {
  const size = changes.length / cases.length,
    rng = random(salt ^ 0xb0235a12)
  const delta = Array.from({ length: size }, (_, i) =>
    changes.slice(i * cases.length, (i + 1) * cases.length).reduce((a, b) => a + b, 0),
  )
  const draws = Array.from({ length: 2000 }, () => {
    let total = 0
    for (let i = 0; i < size; i++) total += delta[Math.floor(rng() * size)]
    return percent(total, changes.length)
  }).sort((a, b) => a - b)
  return {
    clusters: size,
    draws: draws.length,
    pp: percent(
      delta.reduce((a, b) => a + b, 0),
      changes.length,
    ),
    low: draws[49],
    high: draws[1949],
  }
}
function compare(d: Spec, n: number, salt: number) {
  if (!Number.isSafeInteger(salt) || salt < 0 || salt > 0xffffffff) throw Error('复验种子超界')
  if (!Number.isSafeInteger(n) || n < 2 || n > 512) throw Error('复验航线数量超界')
  const rng = random((d.seed ^ salt) >>> 0),
    seen = new Set<number>()
  const draw = (count: number) =>
    Array.from({ length: count }, () => {
      let seed = 0
      while (!seed || seen.has(seed) || seed === d.seed) seed = Math.floor(rng() * 4294967296)
      seen.add(seed)
      return seed
    })
  const train = draw(Math.ceil(n / 2)),
    test = draw(n),
    grid = d.grid ?? 'standard'
  const scored = grids.map(g => {
    const { rows, ...metrics } = evaluate(d, g, train, false)
    void rows
    return metrics
  })
  const nominated = scored.filter(x => x.grid !== grid).sort((a, b) => b.objective - a.objective)[0]
  const current = scored.find(x => x.grid === grid)!
  const base = evaluate(d, grid, test, true)
  const alt = evaluate(d, nominated.grid, test, true)
  const policies = (Object.keys(portPolicies) as PortPolicy[]).map(id => {
    const data = base.rows.map(r =>
      id === 'plan' || id === 'solo' || id === 'fixed' ? r[id] : r.extras![id],
    )
    const wins = data.filter(row => row.clear).length
    return {
      id,
      name: portPolicies[id],
      wins,
      rate: percent(wins, base.n),
      errors: data.reduce((s, v) => s + v.misses, 0),
      completed: percent(
        data.reduce((s, v) => s + v.progress, 0),
        base.n,
      ),
    }
  })
  const count = (f: (a: (typeof base.rows)[number], b: (typeof alt.rows)[number]) => boolean) =>
    base.rows.filter((r, i) => f(r, alt.rows[i])).length
  const gained = count((a, b) => !a.plan.clear && b.plan.clear),
    lost = count((a, b) => a.plan.clear && !b.plan.clear)
  const supported = count(a => !a.plan.clear && a.extras!.supplied.clear)
  const harmed = count(a => a.plan.clear && !a.extras!.supplied.clear)
  const impossible = count(a => !a.extras!.viable)
  const interval = {
    rule: paired(
      base.rows.map((r, i) => Number(alt.rows[i].plan.clear) - Number(r.plan.clear)),
      salt,
    ),
    preview: paired(
      base.rows.map(r => Number(r.plan.clear) - Number(r.extras!.short.clear)),
      salt,
    ),
    pair: paired(
      base.rows.map(r => Number(r.plan.clear) - Number(r.solo.clear)),
      salt,
    ),
  }
  const veto: string[] = []
  if (n < 24 || interval.rule.low <= 0) veto.push('按航线配对复验，改善证据仍不足')
  if (nominated.objective <= current.objective) veto.push('训练集上未超过当前方案')
  if (gained - lost < Math.ceil(base.n * 0.04)) veto.push('留出集净提升不足 4 个百分点')
  if (alt.byContract.some((c, i) => c.wins < base.byContract[i].wins)) veto.push('至少一个任务的达标数下降')
  if (alt.blind > base.blind || alt.blind > alt.n * 0.05) veto.push('无操作也能通过的航线增多')
  if (alt.replays < alt.n || alt.rows.some(v => !v.extras!.viable)) veto.push('复现或可达性未通过')
  if (alt.wins > alt.n * 0.97) veto.push('可能过于简单，先做真人对照')
  if (alt.live <= alt.lost) veto.push('双接未带来净收益')
  const example = (pred: (r: (typeof base.rows)[number], i: number) => boolean) => {
    const i = base.rows.findIndex(pred)
    if (i < 0) return null
    const a = base.rows[i]
    const tape = recordPort(pilotPort({ ...d, seed: a.seed }, supply(undefined, a.contract)))
    return {
      seed: a.seed,
      contract: a.contract,
      tape,
      current: a.plan,
      other: alt.rows[i].plan,
      solo: a.solo,
    }
  }
  const fallback = control(pilotPort(d, supply()))
  return {
    protocol: 'playfold-port-paired-v1',
    salt,
    interval,
    train,
    test,
    scored,
    base,
    alt,
    gained,
    lost,
    supported,
    harmed,
    impossible,
    policies,
    veto,
    adopt: !veto.length,
    defaultTrip: fallback,
    ready:
      base.replays === base.n && base.wins >= base.n * 0.63 && base.blind <= base.n * 0.05 && !impossible,
    examples: {
      gain: example((r, i) => !r.plan.clear && alt.rows[i].plan.clear),
      loss: example((r, i) => r.plan.clear && !alt.rows[i].plan.clear),
      link: example(r => r.plan.clear && !r.solo.clear),
      impossible: example(r => !r.extras!.viable),
    },
  }
}
export type PortReport = ReturnType<typeof compare>
const cache = new Map<string, PortReport>()
export function portBench(d: Spec, n = 24, salt = 0xd38fe172) {
  const k = JSON.stringify([d, n, salt])
  if (!cache.has(k)) {
    if (cache.size >= 4) cache.delete(cache.keys().next().value!)
    cache.set(k, compare(d, n, salt))
  }
  return cache.get(k)!
}
// Compact event journals can be exported without accepting alleged scores from a client.
export function verifyPassage(d: Spec, log: Input[], stock: Supply) {
  const t = embark(d, stock)
  return control(replayPort(d, { schema: 1, supply: stock, log, tick: t.span * JUNCTIONS }))
}
