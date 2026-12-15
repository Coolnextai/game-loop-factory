import { guideBench } from './bench/guidance.ts'
import { knownFailures, repeatLosses } from './bench/gate.ts'
import { type Sight, sightKey, validateSight } from './bench/sight.ts'
import { feedbackGoal, pressureKey } from './bench/pressure.ts'
import { creationIntent, inventionBlocked } from './bench/inventionProof.ts'
import { type Book, currentBook, edition, verifyUnits, representative } from './production.ts'
import { assessLanes, coreName, coreReason, experienceGoal, probeText, refinePrototype } from './prototype.ts'
import { mediaDelta, isAudio, customVisual } from '../tide/media.ts'
import {
  playbooks,
  type Design,
  type Axis,
  type ChangeKey,
  type Verb,
  titleOf,
  twist,
  fingerprint,
  checkDesign,
  difference,
  axes,
  verbs,
  axisList,
} from '../tide/design.ts'
import { type Replication, reserved, batchSizes, planOf, checkReplications } from './replication.ts'
import { type Review, type TestPair, readSheet, idOf, traceIDs, checkPair } from '../tide/survey.ts'
import { type Mode, uid, ver } from '../canvas/flow.ts'
import {
  arity,
  roomsFor,
  graph,
  connectionError,
  description,
  localOrder,
  checkOrder,
  type Node,
  type Order,
  type Request,
} from './plan.ts'
import {
  routeProof,
  optics,
  auditText,
  evaluate,
  type Proof,
  type Eye,
  type Metrics,
  type Feedback,
  verifyRecord,
  freshClear,
} from './evidence.ts'
import { locked, study, targets, compareInputs, confirmDecision, type Round } from './evolve.ts'

import type { Protocol } from './hypothesis.ts'
import type { AirLab } from './flightLab.ts'
import type { Lab } from './synthesize.ts'
import { type Constraints, contractOf, changesTo, complies, protect } from './contract.ts'
import { playerDirection, verified, designs, ordered } from './enjoy.ts'
export type ReviewFocus = { left: string; right: string; fixed?: boolean }
export type Message = {
  review?: ReviewFocus
  from: 'user' | 'producer'
  text: string
  to?: 'lab' | 'fun' | 'canvas' | 'parallel' | 'rsi' | 'versions'
  at: number
}
export type Job = {
  invent?: true
  sight?: Sight
  token: string
  kind: 'produce' | 'one' | 'study'
  limit: number
  buildOnly?: boolean
  node?: Node
  pin?: Axis
  trial?: Design
}
export type Delivery = { id: Node; text: string; at: number; proof?: Proof; eye?: Eye; stamp: string }
export type Version = {
  contract?: Constraints
  no: number
  name: string
  at: number
  d: Design
  source: '制作' | '手动改稿' | '自动进化' | '导演选择' | '专业选择' | '恢复'
  from: number
  round?: number
  results: Metrics
}
export type StageRecord = {
  draft?: Design
  rank: Verb[]
  ready: Node[]
  round: number
  reachable?: number
  percent?: number
}
export type Event = {
  time: number
  nodes: Node[]
  name: string
  detail: string
  version: number
  stage?: StageRecord
}
export type Point = { x: number; y: number }
export type Position = 'producer' | 'design' | 'content' | 'box' | 'build' | 'trial' | 'rsi'
export type Line = {
  creation?: true
  field?: import('./field.ts').FieldSession[]
  book?: Book
  mediaPlan?: import('../tide/media.ts').Medium[]
  studio?: true
  media?: import('../tide/media.ts').FileAsset[]
  contract?: Constraints
  id: string
  q: Request
  order: Order
  d: Design
  created: number
  deliveries: Partial<Record<Node, Delivery>>
  sign: Node[]
  locks: ChangeKey[]
  events: Event[]
  versions: Version[]
  rounds: Round[]
  observed: Feedback[]
  reviews?: Review[]
  dialogue?: Message[]
  drafts?: (Lab | AirLab)[]
  lab?: Lab
  air?: AirLab
  unverified?: string[]
  contrasts?: Design[]
  protocols?: Protocol[]
  replications?: Replication[]
  avoid: string[]
  layout?: Partial<Record<Position, Point>>
  wiring?: Partial<Record<Node, Point>>
  job?: Job
  paused?: Job
  completed?: string
  issue?: string
  stopped?: string
}
export type Shelf = { projects: Line[]; selected: string }
export type Checkpoint = Pick<Line, 'd' | 'deliveries' | 'sign' | 'versions' | 'events' | 'rounds'>
export type Pulse = {
  committed?: Checkpoint
  id: string
  token: string
  nodes: Node[]
  status: string
  tests: number
  n: number
  total: number
  done: Line['deliveries']
  design: Design
  version: number
  latest?: Round
  finish?: Line
}
export type Callback = (p: Pulse) => Promise<void>
export const lineId = () => 'tide-' + uid()
export const head = (p: Line) => p.versions[0]
export const num = (p: Line) => head(p)?.no || 0
export const dirty = (p: Line) => !head(p) || fingerprint(p.d) !== fingerprint(head(p).d)
export const current = (p: Line) => p.rounds[0]
export const pending = (p: Line) => {
  const r = current(p)
  return r &&
    r.best &&
    ['human', 'ready'].includes(r.gate) &&
    r.accepted === undefined &&
    r.from === num(p) &&
    !dirty(p) &&
    !p.job &&
    p.deliveries.rsi
    ? r
    : undefined
}
export function createLine(q: Request, o = localOrder(q), id = lineId(), created = Date.now()): Line {
  checkOrder(o, q)
  return {
    id,
    q,
    order: o,
    d: o.design,
    created,
    deliveries: {},
    sign: [],
    locks: [],
    events: [],
    versions: [],
    rounds: [],
    observed: [],
    avoid: [],
  }
}
export function writeEvent(p: Line, nodes: Node[], name: string, detail: string, time = Date.now()): Line {
  // Keep a small checkpoint for the read-only process replay. Reuse built designs by version.
  const stage: StageRecord = {
    draft: dirty(p) ? p.d : undefined,
    rank: p.order.rank,
    ready: Object.keys(p.deliveries) as Node[],
    round: current(p)?.no || 0,
    reachable: p.deliveries.box?.proof?.reachable,
    percent: customVisual(p.d.materials) ? undefined : p.deliveries.audit?.eye?.film.percent,
  }
  return { ...p, events: [{ time, nodes, name, detail, version: num(p), stage }, ...p.events].slice(0, 180) }
}
export function gate(p: Line) {
  if (p.q.mode === 'director') {
    if (p.deliveries.mix && !p.sign.includes('mix')) return 'mix'
    if (p.order.workflow === 'staged') {
      if (p.deliveries.trial && !p.sign.includes('trial')) return 'trial'
    } else if (p.deliveries.box && !p.sign.includes('box')) return 'box'
  }
  return undefined
}
export function ready(p: Line) {
  const hold = gate(p)
  if (hold) return []
  return graph(p.order).filter(x => !p.deliveries[x.id] && x.needs.every(n => !!p.deliveries[n]))
}
export const complete = (p: Line) => !!p.deliveries.trial && !dirty(p)
export function creatorIssue(p: Line) {
  if (p.order.workflow !== 'staged') return '请先切换到新版制作管线。'
  return inventionBlocked(p.d.voyage, p.locks.includes('voyage'), p.q.brief)
}
// Enable automatic rule synthesis for new studio projects without silently
// changing how archived comparison jobs replay their historical workflows.
export function inStudio(p: Line): Line {
  return {
    ...p,
    studio: true,
    ...(p.order.workflow === 'staged' && p.d.voyage ? { creation: true as const } : {}),
  }
}
export function start(p: Line, opts: Partial<Omit<Job, 'token'>> = {}): Line {
  if (p.job) throw new Error('正在制作中，可先暂停。')
  if (gate(p)) throw new Error('请先确认导演检查点。')
  if (pending(p)) throw new Error('请先选版，或直接修改当前设计。')
  if (opts.sight) validateSight(opts.sight, p.d)
  if (opts.trial) {
    checkDesign(opts.trial)
    if (opts.kind && opts.kind !== 'study') throw new Error('实验仅可在复验中运行。')
    if (
      [opts.trial.main, ...opts.trial.side].some(v => !p.order.rank.includes(v)) ||
      locked(p.d, opts.trial, p.locks)
    )
      throw Error('实验超出了立项或锁定范围。')
  }
  if (p.versions.length >= 120 || p.rounds.length >= 150) throw new Error('项目已到版本上限，请另存新项目。')
  const kind =
    opts.kind ||
    (opts.trial ? 'study' : p.q.mode === 'pro' && !complete(p) ? 'one' : complete(p) ? 'study' : 'produce')
  const node = kind === 'one' ? opts.node || ready(p)[0]?.id : undefined
  if (kind === 'one' && (!node || !ready(p).some(x => x.id === node))) throw new Error('请先完成上游交付。')
  if (kind === 'study' && !complete(p)) throw new Error('请先完成白模、实机与平行推演。')
  const limit = opts.trial || p.q.mode !== 'auto' ? 1 : Math.min(6, Math.max(1, opts.limit ?? p.q.rounds))
  if (!Number.isInteger(limit) || (opts.pin && !axisList.includes(opts.pin)))
    throw Error('实验目标或轮次无法识别。')
  if (opts.buildOnly && kind !== 'produce') throw Error('局部重建只用于制作任务。')
  if (opts.invent) {
    const issue = creatorIssue(p)
    if (issue || kind !== 'study' || opts.trial || opts.pin !== 'depth')
      throw Error(issue || '玩法创造需要独立的深度复验。')
  }
  const job: Job = {
    kind,
    ...(opts.invent ? { invent: true as const } : {}),
    ...(opts.buildOnly ? { buildOnly: true } : {}),
    token: uid(),
    ...(opts.sight ? { sight: opts.sight } : {}),
    node,
    limit,
    trial: opts.trial,
    pin: opts.pin,
  }
  return { ...p, paused: undefined, completed: undefined, job, stopped: undefined, issue: undefined }
}
export function approve(p: Line): Line {
  const id = gate(p)
  if (!id) throw new Error('当前没有待确认节点。')
  if (id === 'box' && !p.deliveries.box?.proof?.ok) throw new Error('白模未通过，先修改规则或关卡。')
  return start(writeEvent({ ...p, sign: [...p.sign, id] }, [id], '导演确认', p.deliveries[id]!.text))
}
export function pause(p: Line, progress?: Pulse): Line {
  if (!p.job) return p
  const job = p.job
  const delta = progress?.id === p.id && progress.token === job.token && progress.committed
  if (!delta) return { ...p, paused: job, job: undefined }
  const next: Line = {
    ...p,
    d: delta.d,
    deliveries: delta.deliveries,
    sign: delta.sign,
    versions: [...delta.versions, ...p.versions],
    rounds: [...delta.rounds, ...p.rounds],
    events: [...delta.events, ...p.events].slice(0, 180),
    job: undefined,
  }
  const remaining = job.limit - delta.rounds.length
  if (remaining <= 0 || gate(next))
    return { ...next, stopped: remaining <= 0 ? '本轮复验已完成。' : undefined }
  return {
    ...next,
    paused: {
      ...job,
      limit: remaining,
      sight: job.sight?.scene === sightKey(next.d) ? job.sight : undefined,
    },
  }
}
export const resume = (p: Line): Line =>
  p.paused
    ? start(p, { ...p.paused, sight: p.paused.sight?.scene === sightKey(p.d) ? p.paused.sight : undefined })
    : p
export function setMode(p: Line, mode: Mode): Line {
  if (p.job) throw new Error('请先暂停本轮任务。')
  if (p.q.mode === mode) return p
  const sign: Node[] =
    mode === 'director' && p.deliveries.build
      ? p.order.workflow === 'staged'
        ? p.deliveries.trial
          ? ['mix', 'trial']
          : ['mix']
        : ['mix', 'box']
      : p.sign
  return { ...p, q: { ...p.q, mode }, sign, paused: undefined }
}
export function affected(p: Line, from: Node[]): Node[] {
  const graphNodes = graph(p.order)
  const need = new Set(from)
  if (p.order.workflow === 'staged') {
    // Any new core must replay its own whitebox and behavioral validation.
    if (need.has('mix')) need.add('box')
    if (need.has('visual')) need.add('tech')
    if (need.has('map')) {
      need.add('code')
      need.add('hud')
    }
    if (need.has('cast')) need.add('animate')
  }
  // Propagate the invalidation once in dependency order.
  for (const n of graphNodes) if (n.needs.some(k => need.has(k))) need.add(n.id)
  return Array.from(need)
}
export function wire(p: Line, from: Node, to: Node, remove = false): Line {
  if (p.q.mode !== 'pro') throw Error('请先切换到专业模式编辑制作连线。')
  if (p.job) throw Error('请先暂停正在运行的任务。')
  const links = p.order.links || []
  const error = remove ? undefined : connectionError(p.order, from, to)
  if (error) throw Error(error)
  const next = remove ? links.filter(l => l.from !== from || l.to !== to) : [...links, { from, to }]
  if (remove && next.length === links.length) throw Error('基础验收连线不可删除。')
  const order = { ...p.order, links: next }
  const names = new Map(graph(order).map(t => [t.id, t.name]))
  const source = { ...supersede(p), order }
  // Treat a changed input as a new work order. Preserve the last built version during rewiring.
  const nodes = affected(source, [to])
  const deliveries = { ...p.deliveries }
  for (const n of nodes) delete deliveries[n]
  return writeEvent(
    {
      ...source,
      deliveries,
      sign: p.sign.filter(n => !nodes.includes(n)),
      paused: undefined,
      issue: undefined,
      stopped: undefined,
    },
    nodes,
    remove ? '移除制作连线' : '新增制作连线',
    names.get(from) + ' → ' + names.get(to) + '。下游 ' + nodes.length + ' 个节点等待制作。',
  )
}
export function revise(p: Line, d: Design): Line {
  if (p.job) throw new Error('制作期间不能改稿。')
  checkDesign(d)
  if ([d.main, ...d.side].some(v => !p.order.rank.includes(v))) throw new Error('请先生成相应的玩法原型。')
  const diff = difference(p.d, d)
  if (!diff.length) return p
  if (locked(p.d, d, p.locks)) throw new Error('改动中包含已锁定项。')
  const inputs = targets(p.d, d, p.order.rank)
  const files = mediaDelta(p.d.materials, d.materials)
  const refresh = new Set<Node>(files.map(k => (isAudio(k) ? ('sound' as const) : ('visual' as const))))
  if (p.order.workflow === 'staged') {
    if (files.includes('motion')) refresh.add('animate')
    if (files.includes('fx')) refresh.add('tech')
    if (diff.some(x => x.key === 'signal')) inputs.push('hud')
  }
  if (files.length) for (const link of p.order.links || []) if (refresh.has(link.from)) inputs.push(link.to)
  const nodes = affected(p, inputs)
  const deliveries = { ...p.deliveries }
  for (const k of refresh) if (deliveries[k]) deliveries[k] = deliver({ ...p, d }, k, Date.now())
  for (const id of nodes) delete deliveries[id]
  return writeEvent(
    {
      ...supersede(p),
      contract: changesTo(p, d),
      d,
      deliveries,
      paused: undefined,
      issue: undefined,
      stopped: undefined,
      sign: p.sign.filter(n => !nodes.includes(n)),
    },
    nodes,
    '修改设计',
    diff.map(x => x.label + '改为' + x.to).join('，'),
  )
}
// Closing an outstanding comparison keeps its evidence available without inviting a stale adoption.
function supersede(p: Line): Line {
  const r = pending(p)
  return r
    ? {
        ...p,
        rounds: [
          { ...r, accepted: r.from, reason: r.reason + ' 后续修改已取代该轮待选项。' },
          ...p.rounds.slice(1),
        ],
      }
    : p
}
export function addBranch(p: Line, v: Verb): Line {
  if (p.job || p.order.rank.includes(v) || !verbs.includes(v)) return p
  const q = {
    ...p.q,
    count: p.q.count + 1,
    branches: p.q.branches ? [...p.q.branches, v] : undefined,
    mix: 'producer' as const,
  }
  const o = localOrder({ ...q, first: v, branches: undefined })
  const order = {
    ...p.order,
    unmet: p.order.unmet.filter(x => !x.startsWith(titleOf({ ...p.d, main: v }, 'main') + '未排入')),
    rank: [...p.order.rank, v],
    hypotheses: { ...p.order.hypotheses, [v]: o.hypotheses[v] },
    scope: q.count + ' 套原型 · 新增分支暂作备选',
  }
  const next = { ...supersede(p), q, order }
  const nodes = affected(next, [v])
  const deliveries = { ...p.deliveries }
  for (const k of nodes) delete deliveries[k]
  const fresh = writeEvent(
    { ...next, deliveries, sign: [], paused: undefined, stopped: undefined },
    nodes,
    '追加原型',
    o.hypotheses[v]!,
  )
  return p.q.mode === 'pro' ? fresh : start(fresh)
}
export function block(p: Line, key: ChangeKey): Line {
  if (p.job) return p
  return { ...p, locks: p.locks.includes(key) ? p.locks.filter(k => k !== key) : [...p.locks, key] }
}
export function observe(p: Line, r: Feedback): Line {
  if (p.job) throw new Error('制作完成后可以提交试玩。')
  if (r.entry.solo || r.entry.room || !verifyRecord(r)) throw new Error('试玩按键不能复现，未写入。')
  const next = { ...p, observed: [r, ...p.observed].slice(0, 32) }
  const round = pending(p)
  if (round && r.won) {
    const check = compareInputs(p.d, round.candidates[round.best].d, next.observed)
    const broken = Math.max(round.broken, check.broken)
    next.rounds = [
      {
        ...round,
        broken,
        sessions: Math.max(round.sessions, check.sessions),
        ...(broken
          ? { gate: 'human' as const, reason: broken + ' 条原通关输入未能在候选通关，需由你重新试玩后决定。' }
          : {}),
      },
      ...p.rounds.slice(1),
    ]
  }
  return writeEvent(
    next,
    ['trial'],
    '收录手动试玩',
    r.axis === 'like' ? '保留当前设计' : '下轮优先检查' + axes[r.axis],
  )
}
export function beginReplication(p: Line, pair: TestPair, size: number, at = Date.now()): Line {
  if (p.job) throw Error('请先完成或暂停本轮制作。')
  checkPair(pair)
  if (planOf(p, pair)) throw Error('这两版已经约定了分批复验。')
  if (!batchSizes.includes(size)) throw Error('请选择每批回收数量。')
  if ((p.reviews?.length || 0) + reserved(p) + 2 * size > 360)
    throw Error('剩余记录位置不足，请减少每批数量或先结束其他待收卷的计划。')
  const known = new Set((p.contrasts || []).map(fingerprint))
  const contrasts = [...(p.contrasts || []), ...[pair.a, pair.b].filter(d => !known.has(fingerprint(d)))]
  if (contrasts.length > 720) throw Error('对照版本已达上限。')
  const plan: Replication = { left: fingerprint(pair.a), right: fingerprint(pair.b), at, size }
  const next = { ...p, contrasts, replications: [plan, ...(p.replications || [])] }
  checkReplications(next)
  return writeEvent(
    next,
    ['trial'],
    '约定分批复验',
    plan.left + ' 与 ' + plan.right + '，两批各 ' + size + ' 份。两批均收齐后一次揭晓。',
    at,
  )
}
export function cancelReplication(p: Line, pair: TestPair): Line {
  const plan = planOf(p, pair)
  if (p.job || !plan || plan.groups) throw Error('仅待收卷且制作已暂停的复验可以取消。')
  return writeEvent(
    { ...p, replications: p.replications!.filter(m => m !== plan) },
    ['trial'],
    '取消未收卷的复验',
    plan.left + ' 与 ' + plan.right + '，原定每批 ' + plan.size + ' 份。',
  )
}
export function acceptSurvey(p: Line, pair: TestPair, papers: unknown[]) {
  const m = planOf(p, pair)
  if (m && !m.groups) throw Error('已锁定分批复验。请在乐趣评审中同时交回两批答卷。')
  return ingest(p, pair, papers)
}
export function finishReplication(p: Line, pair: TestPair, first: unknown[], second: unknown[]) {
  const plan = planOf(p, pair)
  if (!plan || plan.groups) throw Error('当前版本没有待收卷的复验计划。')
  if (![first, second].every(group => group.length === plan.size))
    throw Error('两批需各选满 ' + plan.size + ' 份，不提前揭晓。')
  return ingest(p, pair, [...first, ...second], plan)
}
// Project imports carry only unverified summaries. When a study is restored, require
// the original choices as well as the same two input traces. Order object fields, not groups.
function matchesOriginal(saved: Review, read: Review) {
  const canonical = (_: string, x: unknown) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : x
  return JSON.stringify(saved, canonical) === JSON.stringify(read, canonical)
}
function ingest(p: Line, pair: TestPair, papers: unknown[], plan?: Replication) {
  if (p.job) throw Error('请先完成或暂停本轮制作。')
  if (!papers.length || papers.length > 100) throw Error('每批可导入 1 到 100 份答卷。')
  const before = p.reviews || []
  const pendingVerification = new Set(p.unverified || [])
  const existing = planOf(p, pair)?.groups?.flat() || []
  const restoring = existing.some(k => pendingVerification.has(k))
  const locked = new Set(existing)
  const receiptsByID = new Map(before.map(r => [idOf(r), r]))
  const protectedTraces = new Set(before.filter(r => locked.has(idOf(r))).flatMap(traceIDs))
  const seen = new Set(before.map(idOf).filter(id => !pendingVerification.has(id)))
  const traceSet = new Set(before.filter(r => seen.has(idOf(r))).flatMap(traceIDs))
  const fresh: Review[] = []
  for (const [index, item] of papers.entries()) {
    const location = plan
      ? (index < plan.size ? '首批' : '复测') + '第 ' + ((index % plan.size) + 1) + ' 份，'
      : ''
    let review: Review
    try {
      review = readSheet(pair, item)
    } catch (e) {
      if (!plan) throw e
      throw Error(location + (e instanceof Error ? e.message : '无法核验。'))
    }
    const id = idOf(review)
    const traces = traceIDs(review)
    if (plan && (!review.enjoy || !review.again)) throw Error(location + '请选择新版盲测回传的完整答卷。')
    if (
      plan &&
      (before.some(r => idOf(r) === id || traceIDs(r).some(t => traces.includes(t))) ||
        seen.has(id) ||
        traces.some(t => traceSet.has(t)))
    ) {
      throw Error(location + '操作与已有记录重复。两批均未入库，请核对文件。')
    }
    if (seen.has(id) || traces.some(t => traceSet.has(t))) continue
    if (locked.has(id)) {
      const previous = receiptsByID.get(id)!
      const same = ordered([review], previous.a, previous.b)[0]
      if (!same || !matchesOriginal(previous, same))
        throw Error('答卷与已保存的分批摘要不一致。请使用原文件复核。')
    } else if (restoring && !pendingVerification.has(id)) {
      throw Error('请先复核原来的两批文件，再收录新的答卷。')
    } else if (traces.some(t => protectedTraces.has(t))) {
      throw Error('这段操作已收录在分批复验中。')
    }
    for (const key of traces) traceSet.add(key)
    seen.add(id)
    fresh.push(review)
  }
  if (!fresh.length) throw Error('相同的操作记录已收录，不重复计票。')
  const old = before.filter(r => !pendingVerification.has(idOf(r)) || !seen.has(idOf(r)))
  if (old.length + fresh.length + reserved(p) - (plan ? plan.size * 2 : 0) > 360)
    throw Error('含预留的复验位置，每个项目最多保存 360 份盲测摘要。')
  const saved = p.contrasts || []
  const known = new Set([
    ...p.versions.map(v => fingerprint(v.d)),
    ...saved.map(fingerprint),
    ...p.rounds.flatMap(r => r.candidates.map(c => fingerprint(c.d))),
  ])
  const revised = [...saved, ...[pair.a, pair.b].filter(d => !known.has(fingerprint(d)))]
  const unverified = [...pendingVerification].filter(k => !seen.has(k))
  if (plan) {
    const groups: [string[], string[]] = [
      fresh.slice(0, plan.size).map(idOf),
      fresh.slice(plan.size).map(idOf),
    ]
    const replications = p.replications!.map(m => (m === plan ? { ...m, groups } : m))
    const next = { ...p, reviews: [...fresh, ...old], replications }
    checkReplications(next)
    return writeEvent(
      next,
      ['trial'],
      '分批复验收卷',
      plan.left + ' 与 ' + plan.right + '，两批各 ' + plan.size + ' 份，含未触发差异与持平记录。',
    )
  }
  return writeEvent(
    {
      ...p,
      reviews: [...fresh, ...old],
      ...(revised.length ? { contrasts: revised } : {}),
      ...(p.unverified ? { unverified } : {}),
    },
    ['trial'],
    '收录双版盲测',
    fresh.length + ' 份新答卷，跳过 ' + (papers.length - fresh.length) + ' 份重复。原始按键未写入项目。',
  )
}
function deliver(p: Line, k: Node, at: number, proof?: Proof): Delivery {
  const d = p.d
  const out: Delivery = { id: k, at, stamp: fingerprint(d), text: description(d, k, p.order) }
  const staged = p.order.workflow === 'staged'
  if (staged && k === 'producer') {
    const goal = experienceGoal(p)
    out.text = goal.target + '。乐趣假设 · ' + goal.hypothesis
  }
  if (k === 'probe') out.text = probeText(p)
  if (k === 'refine')
    out.text = d.voyage?.grace ? refinePrototype(p).text : '复测 ' + coreName(p) + '，保留当前规则。'
  if (staged && k === 'mix')
    out.text =
      coreName(p) +
      ' · ' +
      coreReason(p) +
      (p.q.mode === 'director' ? '导演确认后进入切片。' : '保留其余白模。')
  if (k === 'scope')
    out.text =
      '重点验收「' + representative(d, currentBook(p)).name + '」。同一版本检查可玩性、表现力和工程质量。'
  if (k === 'code') out.text = '输入响应与重试 · ' + roomsFor(d).length + ' 段状态切换'
  if (k === 'animate')
    out.text = d.materials?.motion
      ? '自定义动作 · 接入角色状态'
      : '角色动作 · ' + (d.wind ? '起跳与空中连招' : d.voyage ? '换道与靠岸' : playbooks[d.main].name)
  if (k === 'hud') out.text = '目标、交互与结果 · ' + (d.voyage ? '航线、星砂和护幕' : playbooks[d.main].win)
  if (k === 'tech') out.text = '材质、灯光与特效 · 复检预警对比度'
  if (arity(k)) {
    out.proof = routeProof(d, k)
    out.text = titleOf(d, twist[k]) + ' · ' + out.proof.clears + ' 条通路复现'
  } else if (k === 'box') {
    out.proof = proof || routeProof(d)
    out.text = out.proof.ok
      ? out.proof.reachable + ' 段可达 · 单键通关 ' + out.proof.trivial + ' 次'
      : out.proof.problems.join('、')
    if (staged && out.proof.ok) {
      const rows = assessLanes(p)
      out.text =
        '白模通路复现 · ' +
        rows
          .map(x => x.code + ' ' + x.name + ' ' + x.proven.filter(Boolean).length + '/' + x.proven.length)
          .join('，') +
        '。' +
        out.text
    }
  } else if (k === 'audit') {
    out.eye = optics(d, true)
    out.text = out.eye.referenceOnly
      ? '生成素材 · 在实机验收中复检预警 · 提前 ' + out.eye.lead + ' 帧'
      : out.eye.film.count +
        ' 张固定镜头 · 预警达标 ' +
        out.eye.film.percent +
        '% · 至少 ' +
        out.eye.lead +
        ' 帧'
  } else if (k === 'trial') out.text = auditText(head(p).results)
  else if (k === 'rsi') out.text = current(p)?.reason || '待复验'
  return out
}
function version(
  p: Line,
  source: Version['source'],
  name: string,
  results: Metrics,
  at: number,
  round?: number,
  from = num(p),
): Line {
  const contract = contractOf(p)
  const v: Version = {
    ...(contract ? { contract } : {}),
    no: num(p) + 1,
    name,
    d: p.d,
    source,
    at,
    from,
    round,
    results,
  }
  return { ...p, ...(contract ? { contract } : {}), versions: [v, ...p.versions] }
}
function restamp(p: Line, at: number, proof: Proof | undefined, nodes: Node[]) {
  const deliveries: Line['deliveries'] = { ...p.deliveries }
  const needs = affected(p, [...nodes, 'build'])
  for (const key of ['visual', 'sound'] as const)
    if (deliveries[key] && deliveries[key].text !== description(p.d, key, p.order))
      deliveries[key] = deliver(p, key, at)
  for (const n of graph(p.order))
    if (needs.includes(n.id) || !deliveries[n.id]) deliveries[n.id] = deliver(p, n.id, at, proof)
  return {
    ...p,
    deliveries,
    sign: (p.order.workflow === 'staged' ? ['mix', 'trial'] : ['mix', 'box']) as Node[],
    issue: undefined,
    paused: undefined,
  }
}
export function restore(p: Line, no: number, at = Date.now()): Line {
  const old = p.versions.find(v => v.no === no)
  if (!old || p.job || p.versions.length >= 120) throw new Error('无法恢复这个版本。')
  if (locked(p.d, old.d, p.locks)) throw new Error('请先解除与旧版冲突的锁定项。')
  const proof = routeProof(old.d)
  if (!proof.ok) throw new Error('旧版没有通过当前白模复验。')
  const next = version(
    { ...supersede(p), d: old.d, contract: old.contract },
    '恢复',
    '恢复 ' + ver(no),
    evaluate(old.d, 0, true),
    at,
    undefined,
    no,
  )
  return writeEvent(
    restamp({ ...next, stopped: '已追加恢复版，历史仍保留。' }, at, proof, targets(p.d, old.d, p.order.rank)),
    ['build'],
    '恢复 ' + ver(no),
    '作为 ' + ver(num(next)) + ' 保存',
    at,
  )
}
export function decide(p: Line, adopt: boolean, at = Date.now(), automatic = false): Line {
  const r = current(p)
  if (
    !r ||
    r.accepted !== undefined ||
    r.from !== num(p) ||
    dirty(p) ||
    (!automatic && (!pending(p) || p.job))
  )
    throw new Error('此轮已过期或已经选择。')
  const c = r.candidates[r.best]
  if (
    adopt &&
    (!r.best ||
      !r.check[1] ||
      !r.proof?.ok ||
      c.blocked.length ||
      !!r.bench?.veto.length ||
      !(
        r.gate === 'ready' ||
        (r.gate === 'human' &&
          !automatic &&
          r.vote === 'candidate' &&
          p.observed.some(x => freshClear(x, c.d)))
      ))
  )
    throw new Error('未通过复验或缺少人工复玩确认。')
  const support = playerDirection(verified(p), p.d)
  if (adopt && r.discovery && creatorIssue(p)) throw Error(creatorIssue(p))
  if (adopt && support.rejected.includes(fingerprint(c.d)))
    throw Error('盲测同时支持原版的乐趣与加玩，请保留原版并重新复验。')
  const contract = contractOf(p)
  if (adopt && r.origin !== '手动实验' && !complies(c.d, contract))
    throw Error('候选与已经采用的创作要求冲突。请在玩法实验室明确修改要求。')
  if (adopt && protect(p.d, c.d, contract?.aim).length) throw Error('候选未能保留原定体验目标。')
  if (
    adopt &&
    !automatic &&
    !confirmDecision(r, p.observed, support.preferred, contract?.aim, p.media, p.order.workflow === 'staged')
  )
    throw new Error('当前复算与记录不符，请保留原版并重新发起验证。')
  if (adopt && !automatic && repeatLosses(p.d, c.d, knownFailures(p.rounds.slice(1))).length)
    throw Error('原版可完成的历史案例在候选中未通过，请复测。')
  if (adopt && locked(p.d, c.d, p.locks)) throw new Error('包含被锁定的改动。')
  const chosen: Round = { ...r, accepted: adopt ? num(p) + 1 : num(p) }
  let next: Line = { ...p, rounds: [chosen, ...p.rounds.slice(1)] }
  if (adopt) {
    next = version(
      { ...next, d: c.d, contract: r.origin === '手动实验' ? changesTo(next, c.d) : contract },
      automatic ? '自动进化' : p.q.mode === 'director' ? '导演选择' : '专业选择',
      c.name,
      r.check[1]!,
      at,
      r.no,
    )
    next = restamp(next, at, r.proof, r.targets)
  } else if (r.best && !automatic) next = { ...next, avoid: [fingerprint(c.d), ...next.avoid].slice(0, 24) }
  if (!automatic) next = verifyRepeat(next, at)
  return writeEvent(
    next,
    adopt ? r.targets : ['rsi'],
    (adopt ? '采纳 ' : '保留 ') + ver(num(next)),
    adopt ? c.name + ' · ' + r.reason : r.gate === 'ready' ? '创作者选择当前版。' : r.reason,
    at,
  )
}
export function vote(p: Line, no: number, v: NonNullable<Round['vote']>) {
  if (p.job) return p
  return { ...p, rounds: p.rounds.map(x => (x.no === no ? { ...x, vote: v } : x)) }
}
function verifyRepeat(p: Line, at: number) {
  if (
    p.order.workflow !== 'staged' ||
    p.job ||
    p.issue ||
    pending(p) ||
    gate(p) ||
    !edition(p) ||
    !p.deliveries.rsi ||
    currentBook(p).registered
  )
    return p
  const result = verifyUnits(p)
  if (!result) return p
  const unit = result.units[0]
  return writeEvent(
    { ...p, book: { ...currentBook(p), edition: edition(p), registered: at } },
    ['rsi', 'scope'],
    '同品质复做 · ' + ver(num(p)),
    unit
      ? unit.difference +
          '。复做脚本通过 ' +
          unit.test.wins +
          '/' +
          unit.test.attempts +
          '，设备与制作成本另行验收。'
      : '未找到符合原节奏的复做方案，调整切片后重试。',
    at,
  )
}
// The optional reviewer is for controlled offline comparisons only. It is a
// callable dependency, never a serializable switch on a project or API payload.
export async function produce(
  p: Line,
  emit: Callback = async () => {},
  clock = Date.now,
  review: typeof study = study,
): Promise<Line> {
  if (!p.job) return p
  const { job } = p
  let next: Line = { ...p, issue: undefined, paused: undefined },
    n = 0,
    tests = 0
  function checkpoint(): Checkpoint {
    const headOfOld = next.events.findIndex(x => x === p.events[0])
    return {
      d: next.d,
      sign: next.sign,
      deliveries: next.deliveries,
      versions: next.versions.slice(0, next.versions.length - p.versions.length),
      rounds: next.rounds.slice(0, next.rounds.length - p.rounds.length),
      events: next.events.slice(0, headOfOld === -1 ? next.events.length : headOfOld),
    }
  }
  let stable = checkpoint()
  async function pulse(nodes: Node[], status: string, more = 0, design = next.d) {
    if (current(next)?.accepted !== undefined || current(p) === current(next)) stable = checkpoint()
    await emit({
      committed: stable,
      id: p.id,
      token: job.token,
      nodes,
      status,
      tests: tests + more,
      n,
      total: job.limit,
      done: { ...next.deliveries },
      design,
      version: num(next),
      latest: current(next),
    })
  }
  const end = (stopped?: string, issue?: string): Line =>
    verifyRepeat(
      {
        ...next,
        job: undefined,
        completed: job.token,
        issue,
        stopped,
      },
      clock(),
    )
  if (job.kind !== 'study') {
    while (!complete(next)) {
      if (gate(next)) return end()
      if (next.mediaPlan?.length && next.deliveries.scope) return end('等待切片素材')
      const waiting = ready(next)
      const batch = job.kind === 'one' ? waiting.filter(x => x.id === job.node) : waiting
      if (!batch.length) return end(undefined, '上游有待确认的任务。')
      const ids = batch.map(x => x.id)
      await pulse(
        ids,
        batch.length === 1 ? batch[0].owner + ' · ' + batch[0].name : '并行分派 ' + batch.length + ' 个节点',
      )
      const at = clock()
      const deliveries = { ...next.deliveries }
      for (const t of batch) {
        if (t.id === 'refine') {
          const result = refinePrototype(next)
          if (result.d !== next.d) {
            next = { ...next, d: result.d, contract: changesTo(next, result.d) }
            deliveries.box = deliver(next, 'box', at)
            deliveries.probe = deliver(next, 'probe', at)
            if (!deliveries.box.proof?.ok) return end(undefined, '新玩法未能复现原通路。')
          }
          deliveries.refine = { ...deliver(next, 'refine', at), text: result.text }
          continue
        }
        if (t.id === 'build' && dirty(next)) {
          if (
            next.order.workflow === 'staged' &&
            deliveries.box?.stamp !== fingerprint(next.d) &&
            (!head(next) || difference(head(next).d, next.d).some(x => x.key !== 'materials'))
          )
            deliveries.box = deliver(next, 'box', at)
          if (!deliveries.box?.proof?.ok) return end(undefined, '白模验收未通过，请修改后再合成。')
          const previous = head(next)
          const mediaOnly = previous && difference(previous.d, next.d).every(x => x.key === 'materials')
          const results = evaluate(
            next.d,
            mediaOnly ? Math.max(0, (previous.results.seeds[0] - 174) / 157) : num(next),
            true,
          )
          tests += results.total + results.starts
          next = version(
            next,
            num(next) ? '手动改稿' : '制作',
            num(next) ? '调整后合成' : '首个合成版',
            results,
            at,
          )
        }
        const out = deliver(next, t.id, at)
        deliveries[t.id] = out
        if (out.proof) tests += out.proof.runs
        if (out.proof && !out.proof.ok) {
          delete deliveries[t.id]
          return { ...end(undefined, t.name + ' · ' + out.proof.problems.join('。')), deliveries }
        }
      }
      next = writeEvent(
        { ...next, deliveries },
        ids,
        batch.map(x => x.name).join('、'),
        ids.map(k => deliveries[k]!.text).join(' · '),
        at,
      )
      if (next.mediaPlan?.length && deliveries.scope) return end('等待切片素材')
      if (job.kind === 'one') return end()
    }
  }
  if (!complete(next)) return end(undefined, '尚未完成合成与平行推演。')
  if (gate(next) || job.kind === 'one' || job.buildOnly) return end()
  for (n = 1; n <= job.limit; n++) {
    if (next.rounds.length >= 150 || next.versions.length >= 120) return end('项目已到版本上限。')
    const no = (current(next)?.no || 0) + 1
    const trial = job.trial
    const previous = head(next).results
    const earlier = next.rounds.filter(x => x.from === num(next))
    const stalled = earlier.some(r => r.gate === 'blocked' || r.gate === 'keep')
    const reserve =
      next.q.mix === 'producer' &&
      next.d.main === next.order.design.main &&
      next.order.design.side.join(',') === next.d.side.join(',')
        ? next.order.rank
        : undefined
    const poll = playerDirection(verified(next), next.d)
    const contract = contractOf(next)
    const preferred = poll.preferred.length ? designs(next) : undefined
    const leader = poll.preferred.find(
      key =>
        !next.avoid.includes(key) &&
        preferred?.has(key) &&
        complies(preferred.get(key)!, contract) &&
        (!trial || fingerprint(trial) === key),
    )
    const exclude = [
      ...next.versions.map(v => fingerprint(v.d)),
      ...next.avoid,
      ...poll.rejected,
      ...earlier.flatMap(x =>
        x.candidates
          .filter((c, i) => i && (c.blocked.length || (i === x.best && x.gate === 'blocked')))
          .map(c => fingerprint(c.d)),
      ),
    ]
    // A rejected art option must not starve a story, level or mechanics pass.
    const axesPlan = Array.from(new Set<Axis>([next.order.focus, 'content', 'depth', 'art', 'loop', 'level']))
    const touched = new Set(next.rounds.slice(0, axesPlan.length).map(x => x.focus))
    const record = currentBook(next)
    const sight = [job.sight, record.local?.sight].find(v => v?.scene === sightKey(next.d))
    const bench =
      next.order.workflow === 'staged'
        ? { core: true, media: next.media, sight, prior: knownFailures(next.rounds) }
        : undefined
    const advice = bench ? guideBench(next, sight, poll) : undefined
    // Reserve the initial brief and a story pass. A weak signal must not starve the other disciplines.
    const primary =
      advice &&
      (advice.source === 'receipt' ||
        advice.source === 'review' ||
        (!touched.has(advice.axis) && (touched.has('content') || sight)))
        ? advice.axis
        : undefined
    const nextFocus = primary || axesPlan.find(k => !touched.has(k)) || axesPlan[(no - 1) % axesPlan.length]
    const firstSearch = !next.rounds.some(x => x.discovery)
    const manualDepth =
      next.creation &&
      next.observed[0]?.axis === 'depth' &&
      !job.pin &&
      n === 1 &&
      fingerprint(next.observed[0].d) === fingerprint(next.d) &&
      !primary
    const autoSearch =
      next.creation &&
      next.q.mode === 'auto' &&
      !trial &&
      !leader &&
      !creatorIssue(next) &&
      (job.pin === 'depth' ||
        manualDepth ||
        (!job.pin &&
          (nextFocus === 'depth' ||
            (firstSearch && creationIntent(next.q.brief)) ||
            (firstSearch && n === job.limit && !primary && job.limit > 1 && nextFocus !== 'content'))))
    if (job.invent && creatorIssue(next)) return end(undefined, creatorIssue(next))
    const last = earlier[0]
    const pressure = job.invent || autoSearch ? feedbackGoal(next.d, next.observed) : undefined
    const retryOf =
      last?.gate === 'keep' &&
      pressureKey(last.discovery?.plan.target) === pressureKey(pressure) &&
      last.no === no - 1 &&
      last.discovery &&
      !last.discovery.plan.retry
        ? last.no
        : undefined
    const r = await review(
      {
        ...(job.invent || autoSearch ? { invent: true as const, retryOf, pressure } : {}),
        no,
        ...(next.studio
          ? {
              studio: {
                brief: next.q.brief,
                original: next.order.design,
                next: nextFocus,
                tried: Array.from(touched),
                removedEpisode: !next.d.episode && next.versions.some(v => v.d.episode),
                removedVoyage: !next.d.voyage && next.versions.some(v => v.d.voyage),
              },
            }
          : {}),
        d: next.d,
        bench,
        survey: poll.weak,
        declined: poll.rejected,
        preference: leader ? preferred?.get(leader) : undefined,
        air: contract?.sky,
        intent: contract?.board,
        aim: contract?.aim,
        rank: next.order.rank,
        from: num(next),
        focus: next.order.focus,
        pin: job.pin,
        trial,
        locks: next.locks,
        feedback: next.observed,
        exclude,
        previous,
        reserve,
        stalled,
      },
      async (msg, total, d) =>
        pulse(
          job.invent || autoSearch
            ? ['rsi', 'refine']
            : ['rsi', ...targets(next.d, d || next.d, next.order.rank)],
          msg,
          total,
          d,
        ),
    )
    if (
      advice &&
      primary === r.focus &&
      !job.pin &&
      !trial &&
      r.origin !== '双版盲测' &&
      r.origin !== '试玩反馈'
    )
      r.diagnosis = '质量 Bench · ' + advice.reason + '。' + r.diagnosis
    tests += r.tests
    const at = clock()
    next = { ...next, rounds: [r, ...next.rounds] }
    next = { ...next, deliveries: { ...next.deliveries, rsi: deliver(next, 'rsi', at) } }
    next = writeEvent(next, ['rsi'], '第 ' + no + ' 轮 · ' + axes[r.focus], r.reason, at)
    await pulse(r.discovery ? ['rsi', 'refine'] : ['rsi'], r.reason)
    if (r.gate === 'human') return end('有已通关的手动输入未能复现，等待人工确认。')
    if (r.gate === 'blocked' || r.gate === 'keep') {
      next = decide(next, false, at, true)
      if (job.invent && r.gate === 'keep' && n < job.limit && next.q.mode === 'auto') {
        if (retryOf) return end('连续两轮初筛没有进步，保留 ' + ver(num(next)) + '。')
        await pulse(['rsi'], '保留主线，下一轮优先修补初筛丢失的选择')
        continue
      }
      if (next.studio && next.q.mode === 'auto' && !trial && !job.pin && n < job.limit) {
        await pulse(['rsi'], '保留当前版，继续检查其他环节')
        continue
      }
      return end(r.reason)
    }
    if (next.q.mode !== 'auto' || trial) return end('候选已通过，等待你选版。')
    if (next.studio) {
      const impacted = affected(next, r.targets)
      const names = graph(next.order)
        .filter(t => impacted.includes(t.id) && !['build', 'audit', 'trial', 'rsi'].includes(t.id))
        .map(t => t.name)
      await pulse(
        ['rsi', ...r.targets],
        '重新交付 · ' + names.slice(0, 3).join('、'),
        0,
        r.candidates[r.best].d,
      )
    }
    next = decide(next, true, at, true)
    await pulse(['rsi', ...r.targets], '已合入 ' + ver(num(next)) + ' · ' + r.candidates[r.best].name)
  }
  return end('已完成 ' + job.limit + ' 轮独立复验。')
}
export function briefStatus(p: Line) {
  if (p.issue) return p.issue
  if (p.paused) return '已暂停'
  if (p.job) return '制作中'
  if (gate(p))
    return gate(p) === 'trial'
      ? '待确认切片'
      : gate(p) === 'mix'
        ? p.order.workflow === 'staged'
          ? '待确认核心玩法'
          : '待确认玩法组合'
        : '待确认白模'
  if (pending(p)) return '等待选版'
  if (!complete(p)) return '待制作'
  if (p.rounds.length) return '第 ' + p.rounds[0].no + ' 轮 · ' + ver(num(p))
  return '已合成 ' + ver(num(p))
}

export const combine = (current: Line, final: Line): Line => ({
  ...final,
  layout: current.layout,
  wiring: current.wiring,
  ...(current.dialogue ? { dialogue: current.dialogue } : {}),
  ...(current.lab ? { lab: current.lab } : {}),
  ...(current.air ? { air: current.air } : {}),
})
export const waiting = (p: Line): Pulse => ({
  id: p.id,
  token: p.job?.token || '',
  nodes: [],
  status: '已排入本机制作队列',
  tests: 0,
  n: 0,
  total: p.job?.limit || 0,
  done: p.deliveries,
  design: p.d,
  version: num(p),
})
