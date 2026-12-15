import {
  type Project,
  type AutoPolicy,
  type AutoResult,
  type ExperimentLog,
  type Revision,
  type Activity,
  uid,
  act,
  lookup,
  refName,
  idea,
  revision,
  defaultGoal,
} from './project.ts'
import { type Spec, type Locked, key, hash, verifyChange, diff, has } from './spec.ts'
import { type Goal, experiment, goals, evaluate, utility } from './evaluate.ts'
import { proposePatterns, type Lens } from './designer.ts'
import { experience, preference } from './feedback.ts'
import { inactiveReason } from './logic.ts'
import { replay, progress } from './play.ts'
import { witness } from './route.ts'
export type Config = Pick<AutoPolicy, 'goal' | 'rounds' | 'scope' | 'continuous'>
export type Delivery = {
  pid: string
  ticket: string
  result: AutoResult
  candidate?: Revision
  log?: ExperimentLog
  activity: Activity
  blocked?: string
}
export type LiveJob = {
  ticket: string
  status: 'queued' | 'running' | 'done' | 'failed'
  detail: string
  index: number
  total: number
  delivery?: Delivery
}
export function defaults(p: Project): Config {
  return {
    continuous: p.auto?.continuous ?? true,
    goal: p.auto?.goal || p.priority || defaultGoal[lookup(p, p.head)!.spec.kind],
    rounds: p.auto?.rounds || 3,
    scope: p.auto?.scope || 'full',
  }
}
export const signal = (p: Project) => {
  const a = p.auto,
    entry = lookup(p, p.head)
  if (!a?.enabled || !entry) return ''
  // New author runs, feedback for this head, and protected changes are the only repeat triggers.
  const runs = p.runs
    .filter(r => r.revision === p.head && !r.assisted)
    .map(r => r.id)
    .slice(0, 8)
  const votes = p.votes.filter(v => v.pair.includes(p.head)).map(v => v.id)
  return hash(
    JSON.stringify([
      a.epoch,
      a.cycles,
      p.head,
      key(entry.spec),
      p.locks,
      a.goal,
      a.rounds,
      a.scope,
      a.continuous,
      runs,
      votes,
    ]),
  )
}
export function ticket(p: Project) {
  const value = signal(p)
  return value && value !== p.auto?.cursor ? value : ''
}
export function configureAuto(p: Project, enabled: boolean, values = defaults(p)): Project {
  const auto: AutoPolicy = {
    ...p.auto,
    ...values,
    enabled,
    epoch: uid(),
    cycles: p.auto?.cycles || 0,
    cursor: undefined,
  }
  const msg = enabled ? '全自动 RSI 已开启' : '全自动 RSI 已暂停'
  return {
    ...p,
    auto,
    events: [
      act(
        msg,
        goals[auto.goal] + ' · 每批最多 ' + (auto.continuous ? 3 : 1) + ' 组，每组 ' + auto.rounds + ' 轮',
        p.head,
      ),
      ...p.events,
    ].slice(0, 5000),
  }
}
export function restoreAuto(p: Project): Project {
  const a = p.auto,
    h = a?.last
  if (!a || !h || h.mode !== 'adopted' || h.target !== p.head || !lookup(p, h.entry)) return p
  const blocked = key(lookup(p, h.target)!.spec)
  const note = '已恢复 ' + refName(lookup(p, h.entry)!) + '，全自动已暂停。'
  return {
    ...p,
    active: h.entry,
    head: h.entry,
    auto: {
      ...a,
      enabled: false,
      epoch: uid(),
      avoid: [...new Set([blocked, ...(a.avoid || [])])].slice(0, 100),
      last: { ...h, mode: 'restored', message: note, target: h.entry, at: Date.now() },
    },
    events: [act('手动撤回自动改动', note, h.entry), ...p.events].slice(0, 5000),
  }
}
export function autoLocks(p: Project) {
  const scope = p.auto?.scope
  const extra: Locked[] = scope === 'tuning' ? ['seed', 'effects', 'rules', 'length'] : []
  return [...new Set<Locked>([...p.locks, 'hero', 'theme', 'music', ...extra])]
}
function keepMeaning(base: Spec, b: Spec) {
  if (has(b, 'shared') && !has(b, 'gates')) return false
  if ((has(b, 'siphon') || has(b, 'charge')) && !has(b, 'impulse')) return false
  if (
    b.kind === 'space' &&
    ['archive', 'compass', 'rescue', 'flare', 'sync'].some(k => base.effects.some(f => f === k && !has(b, f)))
  )
    return false
  if (
    b.rules.some(
      r =>
        !!inactiveReason(b, r) &&
        !base.rules.some(t => JSON.stringify(t) === JSON.stringify(r) && inactiveReason(base, t)),
    )
  )
    return false
  return true
}
function traces(p: Project) {
  return p.runs
    .filter(run => run.revision === p.head && !run.assisted && run.trace.inputs.length >= 1)
    .slice(0, 6)
}
export function regression(p: Project, s: Spec) {
  const before = lookup(p, p.head)!.spec
  const group = traces(p)
  let gap = 0
  for (const r of group) {
    const a = replay(before, r.trace.inputs, r.trace.inputs.length, r.trace.seed)
    const b = replay(s, r.trace.inputs, r.trace.inputs.length, r.trace.seed)
    if (a.state.status === 'won' && b.state.status !== 'won') return '已有通关操作在候选中未能通关'
    gap += progress(a) - progress(b)
  }
  if (group.length && gap / group.length > 0.09) return '已有真人操作的平均进度下降超过 9 个百分点'
  return ''
}
const lensFor: Record<Goal, Lens> = {
  depth: '策略取舍',
  balance: '成长经济',
  master: '机制创新',
  ease: '关卡节奏',
}
function makeResult(p: Project, meta: Partial<AutoResult>): AutoResult {
  return {
    id: uid(),
    mode: 'kept',
    at: Date.now(),
    entry: p.head,
    target: p.head,
    message: '保留主版本',
    examined: 0,
    gain: 0,
    traces: traces(p).length,
    feedback: p.votes.filter(x => x.pair.includes(p.head)).length,
    ...meta,
  }
}
export function failedCycle(p: Project, reason: string): Delivery {
  const result = makeResult(p, { mode: 'error', message: reason.slice(0, 350) })
  return { pid: p.id, ticket: ticket(p), result, activity: act('自动优化暂停', result.message, p.head) }
}
export async function runAuto(p: Project, update: (s: string) => Promise<void>): Promise<Delivery> {
  const a = p.auto,
    signature = ticket(p)
  if (!a?.enabled || !signature) throw Error('本次任务已失效')
  const entry = lookup(p, p.head)!,
    s = entry.spec
  const { goal, rounds } = a
  const locks = autoLocks(p)
  if (a.cycles >= 99998 || p.versions.length >= 999 || p.experiments.length >= 300)
    return failedCycle(p, '已到达本地项目版本或批次数上限。')
  await update('核对主版本、锁定项和真人反馈')
  // Revert a promoted head if direct blind comparisons favor its parent by a large margin.
  if (entry.source === '自动进化' && entry.parent) {
    const baseline = lookup(p, entry.parent)!
    const votes = preference(p, baseline.id, p.head)
    const decisive = votes.av + votes.bv
    if (decisive >= 5 && votes.av / decisive >= 0.75) {
      try {
        verifyChange(s, baseline.spec, p.locks)
      } catch {
        return failedCycle(p, '盲测偏向原版，但回退会改动锁定项。已暂停，请手动检查。')
      }
      const message =
        decisive +
        ' 次明确选择中有 ' +
        votes.av +
        ' 次偏向上一版，已恢复 ' +
        refName(baseline) +
        ' 并排除此候选。'
      const result = makeResult(p, { mode: 'rollback', message, target: entry.parent })
      return {
        pid: p.id,
        ticket: signature,
        result,
        activity: act('盲测触发自动回退', message, entry.parent),
        blocked: key(s),
      }
    }
  }
  const insight = experience(p.votes, entry).peak
  const focus = insight?.index
  const offset = 10000 + (a.cycles % 99998) * 12000
  const keep = (v: Spec) => {
    try {
      verifyChange(s, v, locks)
      const made = p.production
      if (
        made?.required.some(f => has(s, f) && !has(v, f)) ||
        made?.excluded.some(f => !has(s, f) && has(v, f))
      )
        return false
      return keepMeaning(s, v) && !a.avoid?.includes(key(v))
    } catch {
      return false
    }
  }
  const log: ExperimentLog = {
    ...(await experiment(entry.id, s, locks, goal, rounds, update, [], focus, {
      offset,
      keep,
      continuous: a.continuous,
      expand(best, variants, round) {
        const lab = proposePatterns(best, locks, lensFor[goal], a.cycles + round)
        const merged = new Map<string, Spec>()
        const add = (v?: Spec) => {
          if (v && keep(v)) merged.set(key(v), v)
        }
        if (focus && goal === 'ease') variants.slice(0, 2).forEach(add)
        // Prefer a mix of designer changes and bounded single-variable trials.
        for (let i = 0; i < Math.max(variants.length, lab.length); i++) {
          if (i < (goal === 'depth' ? 4 : 3)) add(lab[i]?.spec)
          add(variants[i])
        }
        lab.forEach(x => add(x.spec))
        return [...merged.values()]
      },
    })),
    locks,
    feedback: insight ? { point: insight.index, n: insight.stuck + insight.puzzle } : undefined,
  }
  const total = log.rounds.reduce((sum, x) => sum + x.examined, 0)
  const h = log.holdout!,
    winner = log.winner
  const changes = diff(s, winner)
  let second: ExperimentLog['holdout']
  let reason = '',
    gain = h.gain
  if (!changes.length) reason = total ? '训练与复验未同时改善' : '当前锁定条件下没有合规候选'
  else if (s.kind === 'space' && goal === 'depth' && h.final.errors > h.base.errors + 0.1 + 1e-9)
    reason = '第一组中平均每局受损次数增加超过 0.10'
  else if (!h.safe || h.gain < 1) reason = '第一组留出场景未通过或没有净提升'
  else if (!keep(winner)) reason = '保护项或玩法依赖发生冲突'
  else if (!witness(winner).proof) reason = '当前实际地图没有可复现的通关记录'
  else if ((reason = regression(p, winner)) === '') {
    await update('在第二组全新场景复核达成率和选择分布')
    const reference = evaluate(s, 20, offset + 3001)
    const check = evaluate(winner, 20, offset + 3001)
    const score = utility(check, goal) - utility(reference, goal)
    gain = Math.min(h.gain, score)
    const guard = (base: typeof check, final: typeof check) => {
      if (final.progress < base.progress - 0.075 || final.rate < Math.min(base.rate, 0.34)) return false
      if (goal === 'ease' && (final.rate < base.rate || final.errors > base.errors + 0.05)) return false
      if (goal === 'depth' && s.kind === 'space' && final.errors > base.errors + 0.1 + 1e-9) return false
      if (goal === 'depth' && (final.rate < base.rate - 0.1 || (final.choices?.valid || 0) < 14)) return false
      return true
    }
    second = { base: reference, final: check, gain: score, safe: score > 0 && guard(reference, check) }
    if (score <= 0) reason = '第二组留出场景未确认净提升'
    else if (s.kind === 'space' && goal === 'depth' && check.errors > reference.errors + 0.1 + 1e-9)
      reason = '第二组中平均每局受损次数增加超过 0.10'
    else if (!guard(h.base, h.final) || !guard(reference, check)) reason = '达成率、进度或有效对照不足'
  }
  const adopted = !reason
  const candidate = adopted
    ? revision(
        idea(winner, goals[goal] + ' · 第 ' + (a.cycles + 1) + ' 批', changes.join('，')),
        p.versions.length + 1,
        '自动进化',
        p.head,
        '全自动 RSI',
      )
    : undefined
  const msg = adopted
    ? '两组独立复验至少提升 ' + gain + ' 分，已切换主版本。'
    : '保留主版本。' + reason + '。'
  const result = makeResult(p, {
    mode: adopted ? 'adopted' : 'kept',
    examined: total,
    gain,
    message: msg,
    target: candidate?.id || p.head,
  })
  log.auto = { outcome: result.mode, message: msg, traces: result.traces, score: gain, second }
  log.verdict = adopted ? 'accepted' : 'declined'
  log.revision = candidate?.id
  log.reason = msg
  return {
    pid: p.id,
    ticket: signature,
    result,
    candidate,
    log,
    activity: act(adopted ? '自动采纳新主版本' : '自动优化已复验', msg, result.target),
  }
}
// Exactly once, and only against the exact project state that triggered the search.
// An author may browse another version or keep an unfinished draft during a background run.
export function applyAuto(p: Project, job: Delivery, follow = true): Project {
  if (
    !p.auto?.enabled ||
    !job.ticket ||
    job.pid !== p.id ||
    job.ticket !== ticket(p) ||
    job.result.entry !== p.head
  )
    return p
  const r = job.result
  const auto = { ...p.auto, cycles: p.auto.cycles + 1, last: r, enabled: r.mode !== 'error' }
  if (job.blocked) auto.avoid = [...new Set([job.blocked, ...(auto.avoid || [])])].slice(0, 100)
  const entry = lookup(p, p.head)!
  let versions = p.versions
  if (job.candidate) {
    verifyChange(entry.spec, job.candidate.spec, autoLocks(p))
    if (job.candidate.parent !== p.head || job.candidate.id !== r.target || lookup(p, r.target))
      throw Error('候选版本来源不匹配')
    versions = [...versions, { ...job.candidate, num: versions.length + 1 }]
  } else if (r.target !== entry.id) {
    const back = lookup(p, r.target)
    if (!back || back.id !== entry.parent || r.mode !== 'rollback') throw Error('回退目标不匹配')
    verifyChange(entry.spec, back.spec, p.locks)
  }
  const next = {
    ...p,
    auto,
    versions,
    head: r.target,
    active: p.active === p.head && follow ? r.target : p.active,
    events: [job.activity, ...p.events].slice(0, 5000),
    experiments: job.log ? [job.log, ...p.experiments].slice(0, 300) : p.experiments,
  }
  auto.cursor = signal(next)
  return next
}
