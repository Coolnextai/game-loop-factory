import {
  type Spec,
  type Locked,
  type Effect,
  allowed,
  diff,
  goal,
  verifyChange,
  key,
  has,
  makeSpec,
  mixSeed,
  sameField,
  lockNames,
  effects,
  labels,
  clamp,
} from './spec.ts'
import {
  type Project,
  type Revision,
  type Production,
  type BatchOption,
  type Direction,
  type Idea,
  createProject,
  refName,
  lookup,
  act,
  revision,
  idea,
  active,
  say,
  defaultGoal,
  direction,
} from './project.ts'
import { goals, evaluate, utility, type Goal } from './evaluate.ts'
import { pitch, reframe, requestedMission } from './branches.ts'
import { witness } from './route.ts'
import { configureAuto } from './autopilot.ts'
import { proposePatterns, type Lens } from './designer.ts'
import type { Model } from './producer.ts'
import { inactiveReason } from './logic.ts'

export type Blueprint = {
  name: string
  brief: string
  guide: Direction
  idea: Idea
  source: Model
  automatic: boolean
}
const lenses: Record<Goal, Lens> = {
  ease: '关卡节奏',
  master: '机制创新',
  balance: '成长经济',
  depth: '策略取舍',
}
export const aimFor = (q: string) =>
  /硬核|高难|挑战极限|提高挑战|更难|严苛/.test(q)
    ? 'master'
    : /轻松|降低挫败|新手|简单|休闲|容易|治愈/.test(q)
      ? 'ease'
      : /策略|多条|决策|取舍|权衡|选择|深度/.test(q)
        ? 'depth'
        : undefined
export function briefFrom(s: Spec, brief: string): Direction {
  const plan = direction(s.kind)
  if (/新手|第一次|休闲/.test(brief)) plan.audience = '第一次接触' + labels[s.kind] + '，希望快速上手的玩家'
  if (/硬核|高难|高手/.test(brief)) plan.audience = '熟悉' + labels[s.kind] + '，愿意反复挑战的玩家'
  plan.priority = aimFor(brief) || defaultGoal[s.kind]
  if (s.mission) plan.intent = pitch(s).short + '。' + pitch(s).stakes
  return plan
}
function contract(s: Spec, brief: string) {
  const base = makeSpec(s.kind),
    constraints: Locked[] = []
  const hints: Partial<Record<Locked, RegExp>> = {
    goal: /[零一二三四五六七八九十百两\d]+\s*(秒|枚|金|颗金币)|目标收入/,
    length: /[零一二三四五六七八九十两\d]+\s*(?:[座个道]?(?:岛|平台|浮岛|中继|引力环|安全门)|天|圈)/,
    lives: /[零一二三四五六七八九十两\d]+\s*(格|颗心|条命)/,
    gravity: /重力/,
    speed: /速度.{0,4}\d/,
    difficulty: /难度.{0,4}\d/,
    yieldPct: /补给效率/,
  }
  for (const f of Object.keys(hints) as Locked[]) {
    if (!sameField(s, base, f) || hints[f]!.test(brief)) constraints.push(f)
  }
  if (s.rules.length) constraints.push('rules')
  if (s.layout || Object.keys(s.offsets).length) constraints.push('seed')
  const required: Effect[] = [],
    excluded: Effect[] = []
  for (const f of allowed[s.kind]) {
    if (has(s, f) !== has(base, f) || brief.includes(effects[f][0])) (has(s, f) ? required : excluded).push(f)
  }
  return { constraints, required, excluded }
}
function conflict(base: Spec, alt: Spec, q: string, c: ReturnType<typeof contract>) {
  const target = requestedMission(base, q)
  if (target ? target !== (alt.mission || 'base') : base.mission && base.mission !== alt.mission)
    return '与指定玩法不同'
  if (
    base.kind === 'space' &&
    !base.mission &&
    alt.mission &&
    /接通|修复中继|校准|磁轨|维修|修理|中继站/.test(q)
  )
    return '需保留中继修复目标'
  if (base.kind === 'rally' && /漂移/.test(q) && alt.mission === 'shortcut') return '以光门替代漂移目标'
  if (base.kind === 'grow' && /订单/.test(q) && !has(alt, 'order')) return '没有保留订单'
  for (const f of c.required) if (!has(alt, f)) return '缺少' + effects[f][0]
  for (const f of c.excluded) if (has(alt, f)) return '加入了已排除的' + effects[f][0]
  for (const f of c.constraints) if (!sameField(base, alt, f)) return '改变了简报中的' + lockNames[f]
  return ''
}
export function findPlayable(s: Spec, locks: Locked[] = [], seed = 0) {
  const unmodified = witness(s).proof
  if (unmodified) return { spec: s, proof: unmodified, changes: [] as string[] }
  const tryIt = (spec: Spec) => {
    try {
      verifyChange(s, spec, locks)
      if (spec.rules.some(r => inactiveReason(spec, r) && !inactiveReason(s, r))) return
      const proof = witness(spec).proof
      if (proof) return { spec, proof, changes: diff(s, spec) }
    } catch {
      /* This attempt violated a user-specified constraint. */
    }
  }
  if (!locks.includes('seed'))
    for (let i = 0; i < 5; i++) {
      const hit = tryIt({ ...s, seed: 1 + (mixSeed(s.seed + i + seed + 73) % 999998) })
      if (hit) return hit
    }
  const base = makeSpec(s.kind)
  for (const fields of [
    { difficulty: Math.max(1, s.difficulty - 1) },
    { lives: 5 },
    ...(s.kind === 'grow' ? [{ length: clamp(s.length + 4, 7, 24) }] : []),
    { difficulty: base.difficulty, speed: base.speed, gravity: base.gravity, lives: 5 },
    {
      difficulty: base.difficulty,
      speed: base.speed,
      gravity: base.gravity,
      lives: 5,
      length: base.length,
      goal: s.mission === 'stamp' ? 8 : base.goal,
    },
  ]) {
    const proposal: Spec = { ...s, ...fields }
    for (const f of locks) Object.assign(proposal, { [f]: s[f] })
    const hit = tryIt(proposal)
    if (hit) return hit
  }
  return { spec: s, proof: undefined, changes: [] as string[] }
}
// Use only the same controller inputs as the player. Screening maps never occur in
// a subsequent training, validation or either of the two independent test batches.
export async function produce(
  input: Blueprint,
  update: (text: string) => Promise<void> = async () => {},
): Promise<Project> {
  const { name, brief, guide, source, automatic } = input,
    base = input.idea.spec
  const priority = guide.priority
  const c = contract(base, brief)
  const initial = { ...input.idea, title: pitch(base).title, note: goal(base) }
  let p = createProject(
    base.kind,
    name,
    brief,
    initial,
    false,
    source === 'astra' ? 'Astra' : '原始版本',
    guide,
  )
  const results: BatchOption[] = []
  const logs: Project['lab'] = {}
  const versions: Revision[] = []
  for (const [i, v] of p.versions.entries()) {
    await update('游戏设计师正在检查 ' + refName(v) + ' · ' + pitch(v.spec).title)
    const changes: string[] = []
    let candidate = v.spec
    if (automatic && !guide.controlled && i > 0) {
      const proposal = proposePatterns(
        candidate,
        ['hero', 'theme', 'music'],
        lenses[priority],
        i,
        brief + ' ' + guide.intent,
      ).find(
        x =>
          x.title !== '单变量对照' &&
          !conflict(v.spec, x.spec, '', contract(v.spec, '')) &&
          witness(x.spec).proof,
      )
      if (proposal) {
        changes.push('设计提案 · ' + proposal.title, ...diff(candidate, proposal.spec))
        candidate = proposal.spec
      }
    }
    const fixed =
      automatic && !guide.controlled
        ? findPlayable(candidate, i === 0 ? c.constraints : [], i)
        : { spec: candidate, proof: witness(candidate).proof, changes: [] as string[] }
    changes.push(...fixed.changes)
    const s = fixed.spec,
      proof = fixed.proof
    const version = {
      ...v,
      spec: s,
      note: guide.controlled ? v.note : goal(s),
      by: i ? 'AI 游戏设计师 · ' + goals[priority] : v.by,
    }
    versions.push(version)
    await update('平行试玩 ' + (i + 1) + ' / 3 · ' + refName(v) + ' · 20 张地图 × 3 种策略')
    const report = evaluate(s, 20, 4001)
    logs[v.id] = report
    const reason = !proof ? '未取得实图通关记录' : conflict(base, s, brief, c)
    results.push({
      id: v.id,
      hash: key(s),
      goalScore: utility(report, priority),
      rate: report.rate,
      errors: report.errors,
      tested: report.n,
      reason,
      proof: proof ? { policy: proof.policy, frames: proof.frames } : undefined,
      adjusted: changes,
    })
  }
  const eligible = results.filter(x => !x.reason)
  const best = eligible.sort((a, b) => b.goalScore - a.goalScore || a.errors - b.errors)[0]
  const first = results[0],
    chosen = automatic && best ? best : first
  const version = versions.find(x => x.id === chosen.id)!
  const reason = !automatic
    ? '由你选择版本，主版本暂留在 ' + refName(version) + '。'
    : !best
      ? '没有符合简报且已验证通关的方案。保留初稿，等待调整。'
      : '在 ' +
        eligible.length +
        ' 个符合简报且有通关记录的方案中，' +
        refName(version) +
        ' 的「' +
        goals[priority] +
        '」目标分最高（' +
        chosen.goalScore +
        ' / 100），同分优先较少失误。'
  const production: Production = {
    ...c,
    created: Date.now(),
    source,
    automated: automatic,
    selected: chosen.id,
    goal: priority,
    options: results,
    tested: results.reduce((sum, x) => sum + x.tested, 0),
    reason,
  }
  p = {
    ...p,
    versions,
    production,
    lab: logs,
    active: chosen.id,
    head: chosen.id,
    locks: automatic ? c.constraints : [],
    events: [
      act('平行试玩完成', reason, chosen.id),
      act('AI 游戏设计师生成三版', versions.map(x => x.title).join(' · '), versions[0].id),
      ...p.events,
    ],
    chat: [
      ...p.chat,
      say('producer', reason + (input.idea.unmet.length ? ' 仍有待设计项。' : ''), {
        link: chosen.id,
        origin: 'AI 游戏设计师',
      }),
    ],
  }
  await update(automatic && best ? '已选定 ' + refName(version) + ' · 交给全自动 RSI' : '已保存平行测试依据')
  return automatic && best
    ? configureAuto(p, true, { goal: priority, rounds: 3, scope: 'full', continuous: true })
    : p
}

export const axes = {
  mission: ['核心玩法', '换掉任务、操作和过关条件，保留项目的美术方向。'],
  choice: ['策略取舍', '保留任务，让资源、动作和奖励之间产生不同取舍。'],
  tempo: ['关卡节奏', '保留玩法，改变行程长短、压力与关卡布局。'],
  isolate: ['单变量', '每版只改变一项机制或参数，便于用同一操作复验。'],
} as const
export type Axis = keyof typeof axes
function rateOption(s: Spec, locks: Locked[], index: number, n: number, attempt: number): Spec {
  const delta = n === 1 ? -1 : 1
  const shifted = (x: number, d: number, min: number, max: number) => clamp(x + delta * d, min, max)
  const range = { jump: [6, 24], space: [2, 5], grow: [7, 24], rally: [2, 8] }[s.kind]
  const out = { ...s }
  if (!locks.includes('seed')) {
    out.seed = 1 + (mixSeed(s.seed + index * 6269 + n * 757 + attempt * 7919) % 999998)
    delete out.layout
    out.offsets = {}
  }
  if (!locks.includes('difficulty')) out.difficulty = shifted(s.difficulty, attempt > 1 ? 2 : 1, 1, 5)
  if (!locks.includes('length')) {
    out.length = shifted(
      s.length,
      s.kind === 'jump' || s.kind === 'grow' ? 3 : 1,
      s.mission === 'stamp' ? Math.max(range[0], s.goal + 1) : range[0],
      range[1],
    )
  }
  if (s.kind !== 'grow' && !locks.includes('speed'))
    out.speed = shifted(s.speed, attempt % 2 ? 6 : 14, 75, 135)
  if (s.kind === 'grow') {
    if (!locks.includes('goal')) out.goal = shifted(s.goal, attempt % 2 ? 8 : 15, 10, 120)
    if (!locks.includes('seed'))
      out.layout =
        n === 1
          ? { 1: { rain: true }, 2: { rain: true }, 4: { price: 7 } }
          : { 3: { rain: true }, 6: { price: 7 }, 7: { price: 4 } }
  }
  if (s.kind === 'space' && !locks.includes('seed'))
    out.layout =
      n === 1
        ? { 1: { span: 15, side: -1, supply: 7 }, 2: { span: 22, supply: 6 } }
        : { 1: { span: 32, side: 1, supply: 4 }, 2: { span: 41, supply: 8 } }
  if (!locks.includes('lives') && s.kind !== 'grow') out.lives = clamp(s.lives - delta, 1, 5)
  return out
}
function singleOptions(s: Spec) {
  const variants: Spec[] = []
  for (const e of allowed[s.kind]) {
    const a = has(s, e) ? s.effects.filter(x => x !== e) : [...s.effects, e]
    if (e === 'compass' || (a.includes('shared') && !a.includes('gates'))) continue
    variants.push({ ...s, effects: a })
  }
  for (const change of [
    { difficulty: s.difficulty === 5 ? 4 : s.difficulty + 1 },
    ...(s.kind === 'grow'
      ? [{ goal: clamp(s.goal + 5, 10, 120) }]
      : [{ speed: s.speed > 120 ? s.speed - 12 : s.speed + 12 }, { lives: s.lives === 5 ? 4 : s.lives + 1 }]),
    { length: s.length === 2 ? s.length + 1 : s.length - 1 },
    ...(s.kind === 'space' ? [{ yieldPct: s.yieldPct === 80 ? 115 : 80 }] : []),
  ])
    variants.push({ ...s, ...change })
  return variants
}
export function diverge(p: Project, axis: Axis = p.controlled ? 'isolate' : 'mission') {
  if (p.versions.length > 998) throw Error('版本数量已到上限，请新建项目。')
  if (p.controlled && axis !== 'isolate') throw Error('本项目已选单变量对照。')
  const v = active(p),
    source = v.spec,
    revisions: Revision[] = []
  const existing = new Set(p.versions.map(x => key(x.spec)))
  const locked: Locked[] = Array.from(new Set([...p.locks, 'theme', 'hero', 'music'] as Locked[]))
  const add = (idea0: Idea) => {
    const s = idea0.spec
    try {
      verifyChange(source, s, locked)
      if (existing.has(key(s)) || !diff(source, s).length) return false
      if (s.rules.some(r => inactiveReason(s, r) && !inactiveReason(source, r))) return false
      if (!witness(s).proof) return false
      const r = revision(idea0, p.versions.length + revisions.length + 1, '平行探索', v.id, axes[axis][0])
      revisions.push(r)
      existing.add(key(s))
      return true
    } catch {
      return false
    }
  }
  const index = p.versions.length
  if (axis === 'mission') {
    for (const n of [1, 2] as const) {
      for (let attempt = 0; attempt < 4; attempt++) {
        const d = reframe(source, n, locked, index + attempt)
        const checked = findPlayable(d, locked, n)
        if (checked.proof && add(idea(checked.spec, pitch(d).title, goal(checked.spec)))) break
      }
    }
  } else if (axis === 'choice') {
    const pool = proposePatterns(source, locked, '策略取舍', index)
    const eligible = pool.filter(
      x =>
        x.title !== '单变量对照' &&
        (x.spec.rules.length !== source.rules.length ||
          !sameField(source, x.spec, 'effects') ||
          !sameField(source, x.spec, 'yieldPct')),
    )
    // Prefer two different design hypotheses with a real, demonstrable completion.
    for (const d of eligible) {
      add({ spec: d.spec, title: d.title, note: d.note, hypothesis: d.hypothesis, risk: d.risk, unmet: [] })
      if (revisions.length === 2) break
    }
  } else if (axis === 'tempo') {
    for (const n of [1, 2] as const) {
      for (let i = 0; i < 8; i++) {
        const d = rateOption(source, locked, index, n, i)
        const name = n === 1 ? '短程热身' : '长线挑战'
        if (diff(source, d).length === 1 && !sameField(source, d, 'seed')) continue
        if (
          add(
            idea(
              d,
              name,
              diff(source, d)
                .filter(t => !t.includes('种子') && !t.startsWith('调整第'))
                .join(' · '),
            ),
          )
        )
          break
      }
    }
  } else {
    for (const d of singleOptions(source)) {
      const changes = diff(source, d)
      if (changes.length !== 1) continue
      add(idea(d, changes[0], changes[0]))
      if (revisions.length === 2) break
    }
  }
  if (revisions.length < 2) throw Error('没有找到两个不重复且可通关的方案。可以换一个方向，或调整限制。')
  return {
    ...p,
    versions: [...p.versions, ...revisions],
    events: [
      act('平行探索 · ' + axes[axis][0], revisions.map(x => x.title).join('、'), v.id),
      ...p.events,
    ].slice(0, 5000),
  }
}

export function featuredVersions(p: Project): Revision[] {
  const a = active(p),
    head = lookup(p, p.head)!
  const children = (id: string) => p.versions.filter(x => x.parent === id && x.source === '平行探索')
  const direct = children(a.id)
  if (direct.length >= 2 && direct.at(-1)!.num > 3) return [a, ...direct.slice(-2)]
  // A child stays with the pair opened from the same parent, including non-head projects.
  if (a.source === '平行探索' && a.num > 3 && a.parent) {
    const batch = children(a.parent),
      j = batch.findIndex(x => x === a)
    const start = Math.floor(j / 2) * 2,
      source = lookup(p, a.parent)
    if (source && batch.length > start + 1) return [source, ...batch.slice(start, start + 2)]
  }
  const starters = p.versions.slice(0, 3)
  if (starters.includes(a) || a.source === '自动进化') {
    // Follow the ancestry of an adopted branch, even with three variants of one mission.
    const selected = a.source === '自动进化' ? a : head.source === '自动进化' ? head : undefined
    if (selected) {
      let parent: Revision | undefined = selected
      const visited = new Set<string>()
      while (parent && parent.source === '自动进化' && parent.parent && !visited.has(parent.id)) {
        visited.add(parent.id)
        parent = lookup(p, parent.parent)
      }
      if (parent && starters.includes(parent) && parent !== a) starters[starters.indexOf(parent)] = selected
      else if (
        parent &&
        parent !== a &&
        parent.source === '平行探索' &&
        !starters.includes(parent) &&
        a === selected
      ) {
        return featuredVersions({ ...p, active: parent.id }).map(x => (x === parent ? selected : x))
      }
    }
    if (starters.includes(a)) return starters
  }
  const priority = [a, head, ...starters, ...p.versions.slice(-4).reverse()]
  const seen = new Set<string>()
  const diverse = priority.filter(x => {
    const id = x.spec.mission || pitch(x.spec).verb
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
  return Array.from(new Set([...diverse, ...priority])).slice(0, 3)
}
