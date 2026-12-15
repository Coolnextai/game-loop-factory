import { start, tick, progress } from './play.ts'
import {
  type Spec,
  type Kind,
  type Locked,
  type Effect,
  has,
  clamp,
  key,
  toggle,
  verifyChange,
  allowed,
  diff,
  sameField,
  lockNames,
} from './spec.ts'
import { planner, policies } from './planner.ts'
import { probe } from './choice.ts'
export { planner, policies }
export type Sample = {
  seed: number
  policy: number
  win: boolean
  progress: number
  score: number
  frames: number
  errors: number
  point: number
  bypass: number
}
export function sample(s: Spec, seed: number, policy: number, record?: number[]): Sample {
  const g = start(s, seed),
    next = planner(g, policy)
  let first = -1
  const limit =
    s.kind === 'space'
      ? 18000
      : s.kind === 'grow'
        ? s.length * 25
        : s.kind === 'rally'
          ? s.length * 3500
          : Math.min(17000, s.length * 380)
  while (g.state.status === 'playing' && g.state.t < limit) {
    const a = next()
    if (record) record.push(a)
    tick(g, a)
    if (first === -1 && g.state.crashes) first = s.kind === 'jump' ? g.state.high + 1 : g.state.stage + 1
  }
  const z = g.state
  return {
    seed,
    policy,
    win: z.status === 'won',
    progress: progress(g),
    score: z.score,
    frames: z.t,
    errors: z.crashes,
    point: first,
    bypass: z.bypasses,
  }
}
export type Report = {
  id: string
  engine: string
  offset: number
  n: number
  samples: Sample[]
  rate: number
  avg: number
  progress: number
  errors: number
  split: number[]
  spread: number
  point: number
  block: number
  duration: number
  routes: number
  choices?: { first: number; second: number; tie: number; invalid: number; valid: number }
}
export const avg = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length)
export const ENGINE = 'pf-3.0'
export function summarize(s: Spec, samples: Sample[], offset: number): Report {
  const mean = (fn: (r: Sample) => number) => avg(samples.map(fn))
  const split = [0, 1, 2].map(i => avg(samples.filter(x => x.policy === i).map(x => +x.win)))
  const cluster: Record<number, number> = {}
  for (const r of samples) if (r.point !== -1) cluster[r.point] = (cluster[r.point] || 0) + 1
  const point = Number(Object.entries(cluster).sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1)
  const outcomes = [0, 1, 2].map(i =>
    avg(samples.filter(x => x.policy === i).map(x => (s.kind === 'rally' ? x.frames / 60 : x.score))),
  )
  return {
    id: key(s),
    engine: ENGINE,
    offset,
    n: samples.length,
    samples,
    rate: mean(x => +x.win),
    avg: mean(x => x.score),
    progress: mean(x => x.progress),
    errors: mean(x => x.errors),
    split,
    point,
    block: cluster[point] || 0,
    spread: Math.max(...outcomes) - Math.min(...outcomes),
    duration: mean(x => x.frames) / 60,
    routes: mean(x => x.bypass),
  }
}
export function evaluate(s: Spec, count = 20, offset = 1): Report {
  const samples: Sample[] = []
  for (let seed = offset; seed < offset + count; seed++)
    for (let policy = 0; policy < 3; policy++) samples.push(sample(s, seed, policy))
  const report = summarize(s, samples, offset)
  const { rows, ...choices } = probe(s, count, offset)
  return { ...report, choices }
}
export const pct = (x: number) => Math.round(x * 100) + '%'
export function diagnosis(k: Kind, r: Report, s?: Spec) {
  if (s?.mission === 'flight')
    return r.rate < 0.6
      ? '检查第 ' + (r.point || 1) + ' 段的环心高度和引力环半径。适度降低航速，增加修正的时间。'
      : '比较直飞与偏航两条路线的余氧，观察蓝环收益是否值得绕路。'
  if (s?.mission === 'escape')
    return r.rate < 0.6
      ? '检查冰裂速度和安全门前的断口跨度。调整装甲和二次点火，给失足留出恢复时间。'
      : '对比穿门时离冰裂的距离。补给储量高的侧翼可以抵消绕路的时间。'
  if (k === 'space')
    return (
      (r.point > 0 ? '第 ' + r.point + ' 区有 ' + r.block + ' 局出现首次损伤。' : '') +
      (r.rate < 0.45
        ? '优先检查断口宽度和侧翼补给，再调整星球重力。'
        : r.rate > 0.95
          ? '模拟玩家几乎总能抵达。可减少装甲，或让推进消耗氧气。'
          : '比较两条路线到达中继站时的剩余氧气，检查补给是否抵得上绕行时间。')
    )
  if (k === 'grow') {
    if (r.rate < 0.4) return '仅 ' + pct(r.rate) + ' 的经营局达标。试着延长经营周期，或增加可售果实。'
    if (r.rate > 0.95) return '三种策略几乎都能达标。提高目标或缩短周期，观察是否仍有多条盈利路线。'
    return '不同策略的平均收入相差 ' + r.spread.toFixed(1) + ' 金币。用同样的市价对照，检查改良投入是否值得。'
  }
  const hit =
    r.point > 0
      ? (k === 'jump' ? '第 ' + r.point + ' 座岛后' : '第 ' + r.point + ' 个路段') +
        '有 ' +
        r.block +
        ' 局首次失误。'
      : ''
  const issue =
    r.rate < 0.38
      ? k === 'jump'
        ? '平台间距或高度可能超出当前跳跃能力。'
        : '尝试降低速度或放宽过弯容错。'
      : r.rate > 0.95
        ? '模拟挑战较低，可以单独增加一项难度。'
        : k === 'jump'
          ? '留意提前起跳和失足后的重试距离。'
          : '留意不同策略的近路使用次数。'
  return hit + issue
}
export const goals = { balance: '平衡挑战', ease: '降低挫败', master: '提高挑战', depth: '丰富选择' }
export type Goal = keyof typeof goals
export function utility(r: Report, goal: Goal) {
  const target = { balance: 0.72, ease: 0.94, master: 0.53, depth: 0.72 }[goal]
  if (goal === 'depth') {
    const c = r.choices
    const total = c ? c.valid + c.invalid : 0
    const cross = c && total > 0 ? (Math.min(c.first, c.second) * 2) / total : 0
    return Math.round(100 * (0.58 * cross + 0.24 * r.progress + 0.18 * Math.min(1, r.rate / 0.72)))
  }
  const distance = goal === 'ease' ? Math.max(0, target - r.rate) : Math.abs(target - r.rate)
  return Math.round(100 * (1 - distance * 0.72 - (1 - r.progress) * 0.22 - (r.block / r.n) * 0.06))
}
export function proposals(s: Spec, locks: Locked[], goal: Goal, baseline: Report, issue?: number) {
  const ps: Spec[] = []
  function add(n: Spec) {
    try {
      verifyChange(s, n, locks)
      if (
        diff(s, n).length > 0 &&
        !ps.some(p => key(p) === key(n)) &&
        !(has(n, 'shared') && !has(n, 'gates'))
      )
        ps.push(n)
    } catch {}
  }
  const easier = baseline.rate < { balance: 0.72, ease: 0.94, master: 0.53, depth: 0.72 }[goal]
  if (issue && goal === 'ease') {
    if (s.kind === 'space') {
      const i = clamp(issue, 1, s.length)
      add({ ...s, layout: { ...s.layout, [i]: { ...s.layout?.[i], span: 17 } } })
      add(toggle(s, 'jets', true))
      add(toggle(s, 'shield', true))
    } else if (s.kind === 'jump') {
      const i = clamp(issue, 1, s.length - 1),
        p = s.offsets[i] || { x: 0, y: 0 }
      add({ ...s, offsets: { ...s.offsets, [i]: { ...p, x: Math.max(-45, p.x - 23) } } })
      add({ ...s, offsets: { ...s.offsets, [i]: { ...p, y: Math.min(55, p.y + 16) } } })
      add(toggle(s, 'save', true))
    } else if (s.kind === 'rally') {
      add(toggle(s, 'traffic', false))
      add(toggle(s, 'rain', false))
      add({ ...s, difficulty: s.difficulty - 1 })
    } else {
      add({ ...s, length: s.length + 2 })
      add(toggle(s, 'regrow', true))
      add({ ...s, goal: s.goal - 4 })
    }
  }
  if (goal === 'depth') {
    if (s.kind === 'space' && has(s, 'oxygen')) {
      const scale = s.yieldPct ?? 100
      const sign = (baseline.choices?.first ?? 0) < (baseline.choices?.second ?? 0) ? -1 : 1
      // Explore the risk mitigation with and without the reward change. A lower supply
      // can reroute the adaptive policy toward a gap it would not ordinarily attempt.
      for (const factor of [20, 10, 30, -10, 15]) {
        const next = { ...s, yieldPct: scale + factor * sign }
        add(next)
        if (!has(s, 'jets') && baseline.errors > 0.1) add(toggle(next, 'jets', true))
      }
    }
    const fields: Record<Kind, Effect[]> = {
      space: ['oxygen', 'siphon', 'impulse', 'jets', 'charge', 'surge', 'service'],
      jump: ['double', 'glide', 'dash', 'magnet', 'drift'],
      rally: ['shared', 'gates', 'turbo', 'rain'],
      grow: ['improve', 'prices', 'order', 'climate', 'regrow'],
    }
    for (const f of fields[s.kind]) add(toggle(s, f))
  }
  const changes: Partial<Spec>[] =
    s.kind === 'space'
      ? [
          { difficulty: s.difficulty + (easier ? -1 : 1) },
          { lives: s.lives + (easier ? 1 : -1) },
          { speed: s.speed - 10 },
          { speed: s.speed + 10 },
          { gravity: s.gravity + (easier ? -12 : 10) },
          { goal: s.goal + (easier ? 8 : -12) },
          { length: s.length + (easier ? -1 : 1) },
        ]
      : s.kind === 'jump'
        ? [
            { difficulty: s.difficulty - 1 },
            { difficulty: s.difficulty + 1 },
            { gravity: s.gravity - 10 },
            { gravity: s.gravity + 8 },
            { speed: s.speed + 10 },
            { speed: s.speed - 8 },
            { lives: s.lives + (easier ? 1 : -1) },
          ]
        : s.kind === 'rally'
          ? [
              { speed: s.speed - 12 },
              { speed: s.speed + 10 },
              { lives: s.lives + (easier ? 1 : -1) },
              { difficulty: s.difficulty + 1 },
              { difficulty: s.difficulty - 1 },
            ]
          : [
              { goal: s.goal + 5 },
              { goal: s.goal - 6 },
              { length: s.length - 1 },
              { length: s.length + 1 },
              { difficulty: s.difficulty - 1 },
              { difficulty: s.difficulty + 1 },
            ]
  for (const change of changes) add({ ...s, ...change })
  if (s.kind === 'jump' && baseline.point > 0 && baseline.point < s.length) {
    const i = baseline.point,
      p = s.offsets[i] || { x: 0, y: 0 }
    add({ ...s, offsets: { ...s.offsets, [i]: { x: Math.max(-45, p.x - 25), y: p.y } } })
  }
  for (const f of allowed[s.kind]) add(toggle(s, f))
  return ps
}
export type ExperimentRound = {
  group?: number
  s: Spec
  training: Report
  test: Report
  gain: number
  adopted: boolean
  examined: number
  changes: string[]
}
export type Experiment = {
  id: string
  startId: string
  goal: Goal
  base: Report
  rounds: ExperimentRound[]
  winner: Spec
  reason: string
  at: number
  history?: string
  holdout?: { base: Report; final: Report; safe: boolean; gain: number }
}
export type SearchOptions = {
  // A new partition per automatic cycle prevents a previous holdout from becoming the training set.
  offset?: number
  continuous?: boolean
  expand?: (best: Spec, defaults: Spec[], round: number) => Spec[]
  keep?: (a: Spec) => boolean
}
export async function experiment(
  id: string,
  s: Spec,
  locks: Locked[],
  goal: Goal,
  limit: number,
  update: (info: string) => Promise<void>,
  prior: (Effect | Locked)[] = [],
  issue?: number,
  opts: SearchOptions = {},
) {
  const offset = opts.offset || 0
  await update('建立对照，保留独立复验场景')
  const base = evaluate(s, 20, 1001 + offset)
  let best = s,
    test = base,
    train = evaluate(s, 10, 1 + offset),
    reason = '已达到轮次上限'
  const rounds: ExperimentRound[] = [],
    seen = new Set([key(s)])
  const groups = opts.continuous ? 3 : 1
  let unchanged = 0
  // Every additional group explores fresh worlds. Its comparisons use the surviving design
  // as a new baseline. No holdout result is observed until all groups stop.
  for (let group = 0; group < groups; group++) {
    const batch = offset + 4000 * group
    if (group) {
      await update('第 ' + (group + 1) + ' 组 · 用新地图重新测量当前候选')
      train = evaluate(best, 10, batch + 1)
      test = evaluate(best, 20, batch + 1001)
    }
    const before = best
    const priorRounds = rounds.length
    for (let i = 0; i < clamp(limit, 1, 4); i++) {
      const defaults = proposals(best, locks, goal, train, issue)
      const ps = (opts.expand?.(best, defaults, rounds.length) || defaults).filter(
        x => !seen.has(key(x)) && (!opts.keep || opts.keep(x)),
      )
      if (!ps.length) {
        reason = '可改项已锁定或没有新候选'
        break
      }
      let lead: Report | undefined,
        candidate: Spec = best
      // Previous adopted changes can determine search order, never the evaluation score.
      const order = (a: Spec) =>
        prior.findIndex(f =>
          Object.hasOwn(lockNames, f)
            ? !sameField(a, best, f as Locked)
            : has(a, f as Effect) !== has(best, f as Effect),
        )
      ps.sort((a, b) => (order(a) < 0 ? 99 : order(a)) - (order(b) < 0 ? 99 : order(b)))
      const budget = ps.slice(0, 9)
      for (const [j, v] of budget.entries()) {
        await update(
          (groups > 1 ? '第 ' + (group + 1) + ' 组 · ' : '') +
            '第 ' +
            (i + 1) +
            ' 轮 · 正在测试 ' +
            (j + 1) +
            ' / ' +
            budget.length +
            ' · ' +
            diff(best, v)[0],
        )
        seen.add(key(v))
        const r = evaluate(v, 10, 1 + batch)
        if (
          !lead ||
          utility(r, goal) > utility(lead, goal) ||
          (goal === 'depth' && utility(r, goal) === utility(lead, goal) && r.errors < lead.errors)
        ) {
          candidate = v
          lead = r
        }
      }
      if (!lead) break
      const validation = evaluate(candidate, 20, 1001 + batch)
      const gain = utility(validation, goal) - utility(test, goal)
      const adopted =
        gain > 0 &&
        utility(lead, goal) > utility(train, goal) &&
        validation.progress >= test.progress - 0.14 &&
        (goal !== 'depth' || s.kind !== 'space' || validation.errors <= test.errors + 0.1 + 1e-9) &&
        (goal !== 'ease' || (validation.rate >= test.rate && validation.errors <= test.errors + 0.05))
      rounds.push({
        ...(groups > 1 ? { group: group + 1 } : {}),
        s: candidate,
        training: lead,
        test: validation,
        gain,
        adopted,
        examined: budget.length,
        changes: diff(best, candidate),
      })
      if (!adopted) {
        reason = '候选未同时通过筛选与复验，保留之前的版本'
        break
      }
      train = lead
      test = validation
      best = candidate
    }
    unchanged = before === best ? unchanged + 1 : 0
    if (priorRounds === rounds.length || unchanged >= 2) break
  }
  await update('使用未参与筛选的场景检查最终结果')
  const clean = evaluate(s, 20, 2001 + offset)
  const final = key(s) === key(best) ? clean : evaluate(best, 20, 2001 + offset)
  const gain = utility(final, goal) - utility(clean, goal)
  const safe =
    final.progress >= clean.progress - 0.14 &&
    gain >= 0 &&
    (goal !== 'depth' || s.kind !== 'space' || final.errors <= clean.errors + 0.1 + 1e-9) &&
    final.rate >= Math.min(0.24, clean.rate) &&
    (goal !== 'ease' || (final.rate >= clean.rate && final.errors <= clean.errors + 0.05))
  if (!safe) reason = '最后一组独立场景出现退步，阻止自动提名'
  const result: Experiment = {
    id: crypto.randomUUID(),
    holdout: { base: clean, final, safe, gain },
    startId: id,
    goal,
    base,
    rounds,
    winner: best,
    reason,
    at: Date.now(),
  }
  return result
}
