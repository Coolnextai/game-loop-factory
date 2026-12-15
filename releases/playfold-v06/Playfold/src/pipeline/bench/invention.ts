import {
  type Voyage,
  type Route,
  type Sea,
  type Helms,
  fee,
  voyageKey,
  sail,
  payout,
  reefAt,
} from '../../tide/voyage.ts'
import {
  type Weave,
  primary,
  genes,
  alphabetFor,
  weaveKey,
  triggered,
  invoke,
  shifts,
  triggers,
  firstTides,
  tides,
} from '../../tide/weave.ts'
import {
  type ChartSet,
  type Counts,
  type Observation,
  sampleCourse,
  observeRule,
  caseId,
  diffCount,
} from './agency.ts'

import { type Pressure, pressureKey, locatePressure } from './pressure.ts'
import { fillGaps } from './coverage.ts'
// Bounded, seeded genetic programming. The only fitness inputs are measurements
// on the training boards. Never retune a proposal after seeing the reserve set.
export const firstVersion = 'voyage-agency-1'
export const creationVersion = 'voyage-agency-2'
export const recoveryVersion = 'voyage-agency-3'
export const coverageVersion = 'voyage-agency-4'
export type Revision =
  | typeof coverageVersion
  | typeof firstVersion
  | typeof creationVersion
  | typeof recoveryVersion
export const revisionFor = (v: Voyage) => (v.weave?.otherwise ? recoveryVersion : creationVersion)
export const generationSize = 12,
  generations = 3
type Goal = 'fork' | 'repair' | 'cost' | 'risk'
export const goalText: Record<Goal, string> = {
  fork: '增加需要提前决定的取舍',
  repair: '给走偏的航线留一条出路',
  cost: '保留变轨和联动之间的代价',
  risk: '减少容易走死或蒙对的路线',
}
type Pick = { w: Weave; data: Observation; score: number; fail: string[]; parent?: Weave; generation: number }
export type Cycle = {
  cases?: number
  goal: Goal
  fresh: number
  champion: Weave
  counts: Counts
  failure?: string
  challenger?: { w: Weave; parent?: Weave; forks: number; reason?: string; kept: boolean }
}
export type Search = {
  target?: Pressure
  retry?: { from: number; goal: Goal; parent: Weave }
  version: Revision
  cycles: Cycle[]
  tried: number
  distinct: number
  original: Counts
  finalists: { w: Weave; counts: Counts; fail: string[] }[]
}
const rate = (n: number, d: number) => n / Math.max(1, d)
export const trapShare = (x: Counts) => rate(x.traps, x.decisions)
export function problems(base: Observation, trial: Observation, plain: Observation, hold = false) {
  const a = base.counts,
    b = trial.counts
  const failures: string[] = []
  if (!b.boards || b.boards !== a.boards || b.slips !== a.slips || b.early !== a.early)
    failures.push('对照局面不一致')
  if (b.forks <= a.forks || b.spread < 2 || (a.decisions > 0 && additions(base, trial) < 2))
    failures.push('提前取舍没有稳定增加')
  if (!hold && !b.opening) failures.push('首段没有能用联动到港的航线')
  if (!hold && (!b.home || b.home < a.home)) failures.push('首周目未保留新增取舍')
  if (b.flexible < a.flexible || b.safe < a.safe) failures.push('两种奖励的选择或走偏后的通路减少')
  if (
    a.decisions &&
    (diffCount(base.forks, trial.forks) > Math.floor(a.forks * 0.2) || trapShare(b) > trapShare(a) + 0.05)
  )
    failures.push('丢失过多旧取舍或死路占比明显上升')
  if (!b.priced) failures.push('没有验证花掉变轨的代价')
  if (trapShare(b) > 0.35) failures.push('超过 35% 的可发动局面会走死')
  if (b.chance > plain.counts.chance + 200) failures.push('盲按到港概率上升超过 2 个百分点')
  return failures
}
// Use a safety margin before adoption. The external pass/fail rules remain
// fixed. These thresholds are product guardrails, not statistical confidence.
export function stability(a: Observation, b: Observation, plain: Observation, hold = false) {
  const errors = problems(a, b, plain, hold)
  if (hold) return errors
  if (trapShare(b.counts) > 0.28 && trapShare(b.counts) <= 0.35) errors.push('发动后走死占比超过内部上限 28%')
  if (b.counts.chance > plain.counts.chance + 175 && b.counts.chance <= plain.counts.chance + 200)
    errors.push('盲按到港增幅超过内部上限 1.75 个百分点')
  return errors
}
// All masks are checked on a finite superset of pre-cast states. The two
// inherited branches are immutable. A later recovery may expand availability,
// but may not change an existing correct action, its cost, or the next tide.
export function covers(old: Weave, newRule: Weave) {
  const a = old.reef,
    b = newRule.reef
  if (
    !old.otherwise ||
    !newRule.otherwise ||
    !b ||
    weaveKey({ ...primary(old), otherwise: old.otherwise }) !==
      weaveKey({ ...primary(newRule), otherwise: newRule.otherwise })
  )
    return false
  if (!a) return true
  if (a.tide !== b.tide) return false
  for (let i = 1; i <= 4; i++)
    for (const end of ['J', 'K', '<', '>'])
      for (let x = 0; x < 3; x++)
        for (let y = 0; y < 3; y++)
          for (let amber = 0; amber <= i * 2; amber++)
            for (let jade = 0; jade <= i * 2 - amber; jade++) {
              const r: Route = { keys: 'J'.repeat(i - 1) + end, lanes: [x, y], wake: 0, amber, jade, used: 0 }
              const before = invoke(a, r, 2, 1)
              if (typeof before === 'string') continue
              const after = invoke(b, r, 2, 1)
              if (typeof after === 'string' || before[0] !== after[0] || before[1] !== after[1]) return false
            }
  return true
}
export function recoveryIssues(a: Observation, b: Observation, old: Weave, trial: Weave, hold = false) {
  const errors: string[] = []
  if (!covers(old, trial) || diffCount(a.forks, b.forks) || diffCount(a.safe, b.safe))
    errors.push('会改变已有联动的有效操作')
  const added = b.counts.decisions - a.counts.decisions
  const share = rate(diffCount(b.traps, a.traps), added)
  if (!added || share > (hold ? 0.35 : 0.28)) errors.push('新增避礁的走死风险未通过')
  return errors
}
function fitness(a: Observation, b: Observation, plain: Observation, stable: boolean) {
  const p = a.counts,
    q = b.counts
  // Reward counterfactuals on distinct histories. Prefer gains across maps and
  // penalize churning old evidence, dead ends, and mechanically easy controllers.
  const adjustment = stable
    ? 0.25 * rate(q.flexible - p.flexible, q.early) +
      2.75 * rate(q.safe - p.safe, q.slips) +
      0.12 * rate(q.priced, q.decisions) -
      0.52 * trapShare(q) -
      1.25 * Math.max(0, trapShare(q) - 0.19) -
      Math.max(0, q.chance - p.chance - 115) / 450
    : 0
  return (
    adjustment +
    6 * rate(q.forks - p.forks, q.early) +
    1.5 * rate(q.flexible - p.flexible, q.early) +
    2 * rate(q.safe - p.safe, q.slips) +
    0.22 * rate(q.spread, q.boards) +
    0.09 * rate(q.priced, q.decisions) -
    0.16 * trapShare(q) -
    0.95 * Math.max(0, trapShare(q) - 0.23) -
    3 * rate(diffCount(a.forks, b.forks), q.early) -
    Math.max(0, q.chance - plain.counts.chance) / 3000 -
    Math.max(0, q.chance - plain.counts.chance - 125) / 650
  )
}
function priority(plain: Observation, current: Observation): Goal {
  const q = current.counts,
    p = plain.counts
  if (q.chance > p.chance + 175 || trapShare(q) > 0.3) return 'risk'
  if (q.decisions && !q.priced) return 'cost'
  const fork = rate(q.forks - p.forks, p.early - p.forks)
  const rescue = rate(q.safe - p.safe, p.slips - p.safe)
  return fork > rescue ? 'repair' : 'fork'
}
function retryGoal(a: Observation, b: Observation, plain: Observation): Goal {
  if (trapShare(b.counts) > 0.28 || b.counts.chance > plain.counts.chance + 175) return 'risk'
  if (b.counts.flexible < a.counts.flexible || b.counts.safe < a.counts.safe || diffCount(a.safe, b.safe))
    return 'repair'
  if (!b.counts.priced) return 'cost'
  return 'fork'
}
function randomSource(v: Voyage, no: number, stable: boolean) {
  let state = (v.seed ^ Math.imul(no + 1, 2654435761)) >>> 0
  const take = <T>(list: readonly T[]): T => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return list[Math.floor((state / 4294967296) * list.length)]
  }
  return Object.assign(take, { tides: stable ? tides : firstTides })
}
const keys = <T extends object>(x: T) => Object.keys(x) as (keyof T)[]
type Draw = ReturnType<typeof randomSource>
const randomRule = (draw: Draw): Weave => ({
  when: draw(keys(triggers)),
  left: draw(keys(shifts)),
  right: draw(keys(shifts)),
  tide: draw(Object.keys(draw.tides) as Weave['tide'][]),
})
function mutate(w: Weave, draw: Draw): Weave {
  const k = draw(genes)
  const values = Object.keys(k === 'tide' ? draw.tides : alphabetFor[k]).filter(x => x !== w[k])
  return { ...w, [k]: draw(values) }
}
function cross(parent: Weave, other: Weave, draw: Draw): Weave {
  const k = draw(genes)
  return { ...parent, [k]: other[k] }
}
// Counterexamples supply concrete states to repair, not a list of named skills.
// Each puzzle provides a winning suffix whose opposite payout is missing.
// Try to satisfy that one constraint before running the whole benchmark.
function gaps(group: ChartSet, from: Observation, goal: Goal) {
  return group.flatMap((table, i) =>
    table.turns.flatMap(t => {
      const r = t.route,
        k = caseId(i, r.keys)
      if (!t.early || r.used >= fee(table.sea.phase)) return []
      if (goal === 'fork' && (!t.wins || from.forks.has(k))) return []
      if (goal === 'repair' && (!t.off || from.safe.has(k))) return []
      if (goal === 'risk' && from.traps.has(k)) return []
      if (goal === 'cost' && t.outcomes !== 3) return []
      return [{ r, sea: table.sea, need: t.outcomes }]
    }),
  )
}
function delivered(sea: Sea, initial: Route, w: Weave, tail: string) {
  const test = { ...sea, config: { ...sea.config, weave: w } }
  let r = initial
  for (const key of 'F' + tail) {
    const next = sail(test, r, key as Helms)
    if (typeof next === 'string') return
    r = next
  }
  return payout(r)
}
// The exact prefix supplied by a playtest is one equation, not another
// complete benchmark. Keep its continuation fixed and solve for an action
// that delivers the other reward. Any legal trigger may cover the equation.
function inverseMoves({ r, sea }: ReturnType<typeof gaps>[number], draw: Draw) {
  const tails = sea.solutions.filter(x => x.keys.startsWith(r.keys))
  const guards = keys(triggers).filter(k => triggered(k, r))
  const answers: Weave[] = []
  if (!guards.length) return answers
  for (const left of keys(shifts))
    for (const right of keys(shifts))
      for (const tide of keys(draw.tides)) {
        if (tide === 'calm' && left === 'stay' && right === 'stay') continue
        const w = { left, right, tide, when: guards[0] }
        if (
          tails.some(
            s =>
              delivered(sea, r, w, s.keys.slice(r.keys.length + 1)) ===
              (payout(s) === 'dust' ? 'shield' : 'dust'),
          )
        ) {
          for (const when of guards) answers.push({ ...w, when })
        }
      }
  const selected: Weave[] = []
  while (answers.length && selected.length < generations * 3) {
    const w = draw(answers)
    selected.push(w)
    answers.splice(answers.indexOf(w), 1)
  }
  return selected
}
function repair(pool: ReturnType<typeof gaps>, negative: { r: Route }[], draw: Draw, parent?: Weave): Weave {
  if (!pool.length) return parent ? mutate(parent, draw) : randomRule(draw)
  const { r, sea, need } = draw(pool)
  const row = sea.cells[r.keys.length]
  const options = keys(triggers).filter(k => triggered(k, r))
  if (!options.length) return randomRule(draw)
  const coverage = (k: Weave['when']) =>
    pool.filter(t => triggered(k, t.r)).length - negative.filter(t => triggered(k, t.r)).length * 2
  const when = draw(
    options
      .map(k => ({ k, n: coverage(k) }))
      .sort((a, b) => b.n - a.n)
      .slice(0, 2),
  ).k
  const w = parent ? { ...parent, when } : { ...randomRule(draw), when }
  const paths = sea.solutions.filter(s => s.keys.startsWith(r.keys))
  if (paths.length) {
    const target = draw(paths)
    const tail = target.keys.slice(r.keys.length + 1)
    const earn = payout(target) === 'shield' ? 'dust' : 'shield'
    // Counterexample-guided synthesis. Keep one trait of an elite parent when
    // feasible. This is a bounded trace constraint, not a complete fitness run.
    for (let n = 0; n < 36; n++) {
      const key = draw(['left', 'right', 'tide'] as const)
      const trial = { ...randomRule(draw), when, ...(parent && n < 24 ? { [key]: parent[key] } : {}) }
      if (delivered(sea, r, trial, tail) === earn) return trial
    }
  }
  // Try lateral moves towards the scarce light while keeping half of the
  // parent's movement clauses available for recombination.
  const side = draw(['left', 'right'] as const)
  const choices = keys(shifts)
    .flatMap(move => {
      const rule = { ...w, [side]: move }
      const result = invoke(rule, r, 2, 1)
      if (typeof result === 'string') return []
      const a = row[result[0]],
        b = row[3 + result[1]]
      if (a === '#' || b === '#') return []
      const target = need === 1 ? 'j' : need === 2 ? 'a' : undefined
      return [{ rule, n: [a, b].reduce((s, x) => s + (x === target ? 2 : x === '.' ? 0 : 1), 0) }]
    })
    .sort((a, b) => b.n - a.n)
  return choices.length ? draw(choices.slice(0, 2)).rule : w
}
function order(a: Pick, b: Pick) {
  return a.fail.length - b.fail.length || b.score - a.score
}
export type SearchMode = 'guided' | 'random' | 'unguided' | 'replace'
function additions(base: Observation, trial: Observation) {
  return new Set([...trial.forks].filter(k => !base.forks.has(k)).map(k => k.split(':')[0])).size
}
function* searchSteps(
  v: Voyage,
  no: number,
  mode: SearchMode = 'guided',
  maps?: ChartSet,
  version: Revision = revisionFor(v),
  retryOf?: number,
  target?: Pressure,
): Generator<Cycle, Search> {
  const stable = version !== firstVersion
  const targeted = version === coverageVersion && mode === 'guided' && !!v.weave
  const rescue = (version === recoveryVersion || version === coverageVersion) && !!v.weave?.otherwise
  const group = maps ?? sampleCourse(v, !stable)
  const draw = randomSource(v, no, stable)
  const plain = observeRule(group)
  const original = v.weave ? observeRule(group, v.weave) : plain
  // Reserve the earned rule's trigger and cost. The additional program sees
  // only histories in which that trigger does not apply. Never stack more keys.
  // One prior training failure is a parent, never an accepted policy. Rebuild
  // it without reading any held-out result or caller-provided score.
  if (retryOf !== undefined && (no < 2 || retryOf !== no - 1 || !stable || mode !== 'guided'))
    throw Error('初筛反馈必须来自上一轮。')
  const problem = target ? locatePressure(v, group, original, target) : undefined
  if (target && !problem) throw Error('玩法创造的指定局面无法从原版复现。')
  const focusRules = problem ? inverseMoves(problem.gap, randomSource(v, no * 29, true)) : []
  const prior = retryOf ? synthesize(v, retryOf, version, undefined, target).finalists[0]?.w : undefined
  const failed = prior ? observeRule(group, prior) : undefined
  const retry =
    prior && failed ? { from: retryOf!, parent: prior, goal: retryGoal(original, failed, plain) } : undefined
  const core = stable && mode !== 'replace' && v.weave ? primary(v.weave) : undefined
  const branch = (w: Weave) => (rescue ? w.reef! : core ? w.otherwise! : w)
  const assemble = (w: Weave): Weave =>
    rescue ? { ...v.weave!, reef: w } : core ? { ...core, otherwise: w } : w
  const pool: Pick[] = [],
    cycles: Cycle[] = []
  const seen = new Set<string>(v.weave ? [weaveKey(v.weave)] : []),
    behavior = new Set([plain.signature, original.signature])
  if (prior && failed) {
    seen.add(weaveKey(prior))
    behavior.add(failed.signature)
  }
  for (let g = 1; g <= generations; g++) {
    const top = pool.slice(0, 4)
    const previous = top[0]?.data ?? failed ?? original
    const goal = g === 1 && retry ? retry.goal : priority(plain, previous)
    const poolOfGaps = gaps(group, previous, goal).filter(t =>
      rescue ? reefAt(t.sea, t.r, v.weave!) : !core || !triggered(core.when, t.r),
    )
    const lost =
      retry && g === 1
        ? poolOfGaps.filter(x => {
            const key = caseId(
              group.findIndex(t => t.sea === x.sea),
              x.r.keys,
            )
            return goal === 'repair' ? original.safe.has(key) : goal === 'fork' && original.forks.has(key)
          })
        : []
    const examples = lost.length ? lost : poolOfGaps
    const negative = group.flatMap((t, i) =>
      t.turns.filter(s => previous.traps.has(caseId(i, s.route.keys))).map(s => ({ r: s.route })),
    )
    const before = pool.length
    const local = targeted
      ? fillGaps(group, v.weave, original, previous, randomSource(v, no * 53 + g, true))
      : undefined
    for (let trial = 0; trial < generationSize; trial++) {
      let w: Weave, parent: Weave | undefined
      for (let n = 0; ; n++) {
        if (n >= 100) throw Error('没有找到可测试的不同规则。')
        parent = undefined
        if (local?.options.length && trial >= 2 && trial < 7 && n < 4) w = local.options.shift()!
        else if ((mode !== 'guided' && mode !== 'replace') || trial >= generationSize - 3 || n > 4)
          w = randomRule(draw)
        else {
          parent = top.length
            ? branch(draw(top).w)
            : prior
              ? branch(prior)
              : rescue
                ? v.weave?.reef
                : core
                  ? v.weave?.otherwise
                  : v.weave
          if (!parent || trial < 6) {
            const first = examples.filter(x => x.sea === group[0]?.sea)
            w = repair(first.length && trial < 2 ? first : examples, negative, draw, parent)
          } else if (trial < 8 || !top.length) w = mutate(parent, draw)
          else w = cross(parent, branch(draw(top).w), draw)
        }
        if (focusRules.length && n === 0 && trial >= generationSize - 3) {
          const action = focusRules.pop()!
          if (!seen.has(weaveKey(assemble(action)))) w = action
        }
        if (core) {
          if (
            (!rescue && core.when === w.when) ||
            (w.left === 'stay' && w.right === 'stay' && w.tide === 'calm')
          )
            continue
          w = assemble(w)
          if (parent) parent = assemble(parent)
        }
        if (!(w.left === 'stay' && w.right === 'stay' && w.tide === 'calm') && !seen.has(weaveKey(w))) break
      }
      seen.add(weaveKey(w))
      const data = observeRule(group, w)
      if (behavior.has(data.signature)) continue
      behavior.add(data.signature)
      const fail = (stable ? stability : problems)(original, data, plain)
      if (rescue) fail.push(...recoveryIssues(original, data, v.weave!, w))
      let score = fitness(original, data, plain, stable)
      if (targeted) {
        const a = original.counts,
          b = data.counts
        // Extra choices are less useful if they all occur in already flexible
        // openings or can be won by blindly substituting the new button.
        score +=
          2 * rate(b.flexible - a.flexible, b.early) +
          3.5 * rate(b.safe - a.safe, b.slips) -
          Math.max(0, b.chance - plain.counts.chance - 130) / 500 -
          0.65 * Math.max(0, trapShare(b) - 0.235) -
          0.5 * Math.max(0, rate(b.traps - a.traps, b.decisions - a.decisions) - 0.2)
      }
      // A human-supplied example steers proposals and tie-breaking on
      // development maps. It cannot bypass a single independent veto.
      if (problem && data.forks.has(problem.key)) score += 1
      pool.push({ w, data, parent, generation: g, fail, score })
    }
    if (mode !== 'unguided') pool.sort(order)
    const best = pool[0]
    if (!best) continue
    const current = pool.find(x => x.generation === g)
    const challenger = current
      ? {
          w: current.w,
          ...(current.parent ? { parent: current.parent } : {}),
          forks: current.data.counts.forks,
          ...(current.fail.length ? { reason: current.fail[0] } : {}),
          kept: current === best,
        }
      : undefined
    cycles.push({
      ...(local ? { cases: local.cases } : {}),
      goal,
      fresh: pool.length - before,
      champion: best.w,
      ...(challenger ? { challenger } : {}),
      counts: best.data.counts,
      ...(best.fail[0] ? { failure: best.fail[0] } : {}),
    })
    yield structuredClone(cycles.at(-1)!)
  }
  // Retain the fittest proposal and two different consequences. A failed
  // hypothesis remains inspectable, but cannot jump the gate on novelty alone.
  const picks: Pick[] = []
  for (const p of pool)
    if (!picks.some(x => branch(x.w).tide === branch(p.w).tide) && picks.length < 3) picks.push(p)
  for (const p of pool) if (!picks.includes(p) && picks.length < 3) picks.push(p)
  return {
    ...(target ? { target: { ...target } } : {}),
    ...(retry ? { retry } : {}),
    version,
    cycles,
    tried: generationSize * generations,
    distinct: pool.length,
    original: original.counts,
    finalists: picks.map(p => ({ w: p.w, counts: p.data.counts, fail: p.fail })),
  }
}
function finish(work: Generator<Cycle, Search>) {
  for (;;) {
    const tick = work.next()
    if (tick.done) return tick.value
  }
}
export function search(...args: Parameters<typeof searchSteps>) {
  return finish(searchSteps(...args))
}
const memo = new Map<string, Search>()
// Discarding an interrupted iterator cannot commit a partial search or proposal.
export function* generationsOf(
  v: Voyage,
  no: number,
  version: Revision = revisionFor(v),
  retryOf?: number,
  target?: Pressure,
): Generator<Cycle, Search> {
  const token =
    version +
    '/' +
    voyageKey(v) +
    '@' +
    no +
    (retryOf === undefined ? '' : ':' + retryOf) +
    '/' +
    pressureKey(target)
  let result = memo.get(token)
  if (!result) {
    result = yield* searchSteps(v, no, 'guided', undefined, version, retryOf, target)
    if (memo.size >= 36) memo.delete(memo.keys().next().value!)
    memo.set(token, result)
  }
  return structuredClone(result)
}
export function synthesize(...args: Parameters<typeof generationsOf>): Search {
  return finish(generationsOf(...args))
}
