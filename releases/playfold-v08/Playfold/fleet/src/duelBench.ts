import { type Skirmish, readDuel, bonus } from './duel.ts'
import { type Doctrine, type Limits, trial } from './duelPilot.ts'
import { random, type Spec } from './rules.ts'

export const DUEL_SCREEN = 0x828ab5c7
export const DUEL_HOLDOUT = 0x5deac381
const round = (x: number) => Math.round(x * 100) / 100
const percent = (x: number, n: number) => round((100 * x) / n)
export const plans = [
  ['drift', '无操作', 'idle', {}],
  ['pulse', '禁用回波与联动', 'relay', { withoutGuard: true, withoutRelay: true }],
  ['guard', '保留蓄能自修', 'relay', { withoutRelay: true }],
  ['fleet', '回波与联动', 'relay', {}],
  ['noDash', '禁用侧闪', 'relay', { withoutDodge: true }],
  ['data', '优先抢航迹', 'archive', {}],
  ['slip', '借尾流截获航迹', 'slip', {}],
  ['cut', '借尾流集中破障', 'cut', {}],
] as const satisfies ReadonlyArray<readonly [string, string, Doctrine, Limits]>
type Plan = (typeof plans)[number][0]
export function runStats(s: Skirmish) {
  const win = s.state === 'won'
  return {
    win,
    ticks: s.elapsed,
    fullAt: win ? s.fullAt : 0,
    complete: win && s.done === 6 && s.boxes === 3,
    crew: s.done,
    records: s.boxes,
    hull: s.hull,
    damage: s.hurt,
    parries: s.parries,
    perfect: s.perfect,
    breaches: s.pierces,
    dodges: s.dodges,
    returns: s.firedBack,
    shots: s.fired,
    slips: s.slips,
    surfClears: s.cuts,
    surfLogs: s.skims,
    saves: s.repairs,
    links: s.calls,
    uploads: s.uploads,
    streak: s.streak,
    kit: s.upgrades.join(''),
    sector: s.stage + 1,
    tick: s.tick,
    ...bonus(s),
  }
}
type Summary = ReturnType<typeof runStats>
function compare(rows: Record<Plan, Summary>[], left: Plan, right: Plan) {
  let gain = 0,
    loss = 0,
    crew = 0,
    archive = 0,
    hp = 0,
    exact = 0,
    flips = 0,
    fullGain = 0,
    fullLoss = 0
  for (const row of rows) {
    const a = row[left],
      b = row[right]
    if (a.win !== b.win) b.win ? gain++ : loss++
    if (a.complete !== b.complete) b.complete ? fullGain++ : fullLoss++
    crew += b.crew - a.crew
    archive += b.records - a.records
    hp += b.hull - a.hull
    exact += Number(b.complete) - Number(a.complete)
    if (b.crew !== a.crew || b.records !== a.records || b.win !== a.win) flips++
  }
  const n = rows.length
  // Deterministic paired bootstrap, resampling whole routes, not individual frames.
  const rng = random(0x5ac5c11)
  const wins: number[] = [],
    full: number[] = []
  for (let j = 0; j < 600; j++) {
    let diff = 0,
      complete = 0
    for (let i = 0; i < n; i++) {
      const row = rows[Math.floor(rng() * n)]
      diff += Number(row[right].win) - Number(row[left].win)
      complete += Number(row[right].complete) - Number(row[left].complete)
    }
    wins.push(percent(diff, n))
    full.push(percent(complete, n))
  }
  const interval = (values: number[]) => {
    values.sort((a, b) => a - b)
    return [values[14], values[584]]
  }
  return {
    left,
    right,
    gain,
    loss,
    unchanged: n - gain - loss,
    flips,
    points: percent(gain - loss, n),
    interval: interval(wins),
    completeInterval: interval(full),
    fullGain,
    fullLoss,
    crew: round(crew / n),
    archive: round(archive / n),
    hull: round(hp / n),
    completePoints: percent(exact, n),
  }
}
export function duelBench(spec: Spec, n = 10, salt = DUEL_SCREEN) {
  if (!spec.duel || !Number.isSafeInteger(n) || n < 1 || n > 1024) throw Error('交锋复验参数不适用')
  const stream = random((spec.seed ^ salt) >>> 0)
  // Shared observation intervals (± a few ticks) and sector seeds. A changed
  // trajectory is allowed to change later player decisions. This is not a human test.
  const routes = Array.from({ length: n }, (_, i) => ({
    seed: Math.max(1, Math.floor(stream() * 0xffffffff)),
    lag: [12, 18, 24, 30, 36][i % 5],
  }))
  const rows: Record<Plan, Summary>[] = []
  let stable = 0
  const mismatches: { seed: number; id: Plan }[] = []
  for (const { seed, lag } of routes) {
    const pair = {} as Record<Plan, Summary>
    const d = { ...spec, seed }
    for (const [id, , style, limits] of plans) {
      const { s } = trial(d, style, lag, limits)
      const v = (pair[id] = runStats(s))
      const restored = readDuel(d, s.record)
      if (
        JSON.stringify(runStats(restored)) === JSON.stringify(v) &&
        JSON.stringify(s.record) === JSON.stringify(restored.record)
      )
        stable++
      else mismatches.push({ id, seed })
    }
    rows.push(pair)
  }
  const policies = plans.map(([id, title]) => {
    const count = (f: (x: Summary) => number) => rows.reduce((a, p) => a + f(p[id]), 0)
    const average = (f: (x: Summary) => number) => round(count(f) / n)
    const wins = count(x => +x.win),
      complete = count(x => +x.complete)
    return {
      id,
      title,
      wins,
      meanSeconds: complete ? round(count(x => x.fullAt) / complete / 60) : null,
      rate: percent(wins, n),
      complete,
      exact: percent(complete, n),
      crew: average(x => x.crew),
      records: average(x => x.records),
      hp: average(x => x.hull),
      parries: average(x => x.parries),
      links: average(x => x.links),
      uploads: average(x => x.uploads),
      repairs: average(x => x.saves),
      slips: average(x => x.slips),
      surfClears: average(x => x.surfClears),
      surfLogs: average(x => x.surfLogs),
      dodges: average(x => x.dodges),
      perfect: average(x => x.perfect),
      pierces: average(x => x.breaches),
    }
  })
  const guard = compare(rows, 'pulse', 'guard'),
    link = compare(rows, 'guard', 'fleet'),
    dash = compare(rows, 'noDash', 'fleet')
  const slip = compare(rows, 'fleet', 'slip'),
    cut = compare(rows, 'fleet', 'cut')
  const clear = policies[3],
    total = n * policies.length
  const stress = [12, 18, 24, 30, 36].map(t => {
    const v = rows.filter((_, i) => routes[i].lag === t)
    return {
      ticks: t,
      n: v.length,
      wins: v.filter(p => p.fleet.win).length,
      complete: v.filter(p => p.fleet.complete).length,
    }
  })
  const reasons: string[] = []
  if (stable !== total) reasons.push('输入复现不一致')
  if (policies[0].wins > 0) reasons.push('无操作可过关')
  if (clear.wins === 0) reasons.push('完整策略未通关')
  if (n >= 24 && guard.flips === 0) reasons.push('回波没有改变结果')
  if (n >= 24 && link.flips === 0) reasons.push('联动没有改变结果')
  if (n >= 24 && dash.flips === 0) reasons.push('侧闪没有改变结果')
  if (n >= 24 && !rows.some(row => row.cut.surfClears > 0 && row.slip.surfLogs > 0))
    reasons.push('借尾流分支无法在同一航线触发')
  return {
    name: 'fleet-duel-v2',
    slip,
    cut,
    n,
    salt,
    stable,
    total,
    mismatches,
    policies,
    guard,
    link,
    dash,
    stress,
    ready: !reasons.length,
    reasons,
    routes: routes.map((route, i) => ({ ...route, outcomes: rows[i] })),
  }
}
