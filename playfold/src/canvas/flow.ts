import {
  defaults,
  checkSpec,
  names,
  choices,
  changes,
  signature,
  type Spec,
  type Point,
} from '../bell/rules.ts'
import {
  aims,
  feedbackFor,
  proposals,
  readVersion,
  decide,
  proofOf,
  type Aim,
  type Entry,
  type Review,
  type Lever,
  type Reading,
  type Rollup,
} from '../bell/review.ts'
import { repairDraft, issue } from '../bell/verification.ts'
import type { Vote } from '../bell/pair.ts'
import type { Session } from '../bell/session.ts'

export type Mode = 'auto' | 'director' | 'pro'
export const modes = { auto: '全自动模式', director: '导演模式', pro: '专业模式' }
export const modeDetails = {
  auto: '交给系统从简报做到可玩版。自动比较、复验，只合入通过的方案。',
  director: '由你拍板玩法、美术、白模和最终选版。其余步骤自动衔接。',
  pro: '编辑参数和铃位，锁定规则。按节点构建，自己决定何时合成与提交。',
}
export const nodeOrder = ['idea', 'loop', 'art', 'map', 'actor', 'build', 'test'] as const
export type NodeId = (typeof nodeOrder)[number]
export const nodeTitle: Record<NodeId, string> = {
  idea: '创作简报',
  loop: '核心玩法',
  art: '美术风格',
  map: '关卡白模',
  actor: '角色设定',
  build: '实机合成',
  test: '平行试玩',
}
export const team: Record<NodeId, string> = {
  idea: 'AI 制作人',
  loop: '主游戏设计师',
  art: '美术指导',
  map: '关卡设计师',
  actor: '角色美术',
  build: '引擎与音频',
  test: '独立试玩评审',
}
export const duty: Record<NodeId, string> = {
  idea: '定目标玩家、体验目标和范围，决定什么值得做。',
  loop: '负责核心循环。把玩家的选择、即时反馈和下一次决策写成可执行的规则。',
  art: '确定场景色调、层次与轮廓，让风铃、琴弦和危险始终看得清。',
  map: '把核心动作排进关卡，验证落脚点、铃位和教学顺序。',
  actor: '让角色轮廓、跑跳与冲刺意图在动作中清晰可辨。',
  build: '按白模的同一套物理判定合成场景、动作与声音，检查完整路线。',
  test: '用独立脚本和已记录的操作找卡点与单招解，把证据交回主游戏设计师。',
}
export const inputs: Record<NodeId, NodeId[]> = {
  idea: [],
  loop: ['idea'],
  art: ['idea'],
  map: ['loop'],
  actor: ['art'],
  build: ['map', 'actor'],
  test: ['build'],
}
export const fields: Record<NodeId, (keyof Spec)[]> = {
  idea: [],
  loop: ['voice', 'stay', 'radius', 'dash', 'pulse', 'warning', 'counter', 'health'],
  art: ['landscape'],
  map: ['layout', 'notes'],
  actor: ['actor'],
  build: ['melody'],
  test: [],
}
export const gates: NodeId[] = ['loop', 'art', 'map']
export type Stamps = Partial<Record<NodeId, string>>
// Evolution is a view over real review records, not an extra build dependency.
export type CardId = NodeId | 'evolve'
export type Layout = Partial<Record<CardId, Point>>
export type ModeJob = {
  token: string
  kind: 'produce' | 'review' | 'single'
  node?: NodeId
  lever: Lever
  rounds: number
  start: number
  // A deliberate proposal from the canvas, kept separate from the saved game.
  trial?: Spec
}
// Each event owns the design as it stood at that handoff. Camera moves and gestures are never stored here.
export type Snapshot = {
  title: string
  brief: string
  audience: string
  mode: Mode
  goal: Aim
  draft: Spec
  locks: (keyof Spec)[]
  head: number
  done: NodeId[]
  approved: NodeId[]
  cycle?: number
  selected?: number
  by?: Review['selectedBy']
}
export type StampEvent = { at: number; node: NodeId; caption: string; detail: string; frame?: Snapshot }
export type Version = {
  num: number
  at: number
  title: string
  spec: Spec
  goal: Aim
  proof?: Rollup['proof']
  reason: string
  brief: string
  source: '样板' | '制作' | '导演' | '专业' | '自动优化' | '还原'
}
export type Book = {
  id: string
  title: string
  brief: string
  audience: string
  goal: Aim
  mode: Mode
  locks: (keyof Spec)[]
  origin: 'local' | 'astra' | 'sample'
  draft: Spec
  stamps: Stamps
  approvals: Stamps
  layout: Layout
  compactLayout?: Layout
  head: number
  versions: Version[]
  reviews: Review[]
  events: StampEvent[]
  sessions: Session[]
  votes?: Vote[]
  job?: ModeJob
  paused?: ModeJob
  completedToken?: string
  error?: string
  sourceNote?: string
  unmet?: string[]
  hold?: string
  rounds: number
}
export type Shelf = { selected: string; books: Book[] }
export type Page = 'canvas' | 'process' | 'parallel' | 'rsi' | 'history' | 'decision'
export type Live = {
  token: string
  id: string
  done: NodeId[]
  node: NodeId
  step: string
  tests: number
  round: number
  total: number
  batch?: {
    cycle: number
    stage: 'test' | 'decision' | 'accepted'
    rows: { label: string; score?: number; trained?: number }[]
    reason?: string
    choice?: number
    base: Spec
    target: number
  }
  finish?: Book
}
export const uid = () => crypto.randomUUID() as string
export const ver = (num: number) => 'V' + String(num).padStart(2, '0')
export const getMain = (b: Book) => b.versions.find(x => x.num === b.head)
export const isDraft = (b: Book) =>
  !getMain(b) ||
  signature(b.draft) !== signature(getMain(b)!.spec) ||
  b.goal !== getMain(b)!.goal ||
  b.brief !== getMain(b)!.brief
export const changeKeys = (a: Spec, b: Spec) => changes(a, b).map(x => x.key)
const data = (s: Spec, keys: (keyof Spec)[]) => keys.map(k => s[k])
// Fingerprints encode actual inputs. A new melody never invalidates a finished level.
export function stamp(b: Book, k: NodeId): string {
  const s = b.draft
  switch (k) {
    case 'idea':
      return JSON.stringify([b.brief, b.goal, b.audience])
    case 'loop':
      return JSON.stringify([b.goal, ...data(s, fields.loop)])
    case 'art':
      return s.landscape
    case 'map':
      return JSON.stringify([...data(s, fields.loop), s.notes, s.layout])
    case 'actor':
      return s.landscape + '/' + s.actor
    case 'build':
      return signature(s)
    case 'test':
      return b.goal + '/' + signature(s)
  }
}
export function resolved(b: Book, k: NodeId): boolean {
  return b.stamps[k] === stamp(b, k)
}
export const approved = (b: Book, k: NodeId) => b.approvals[k] === stamp(b, k)
export const needsVote = (b: Book, k: NodeId) =>
  b.mode === 'director' && gates.includes(k) && resolved(b, k) && !approved(b, k)
export const waitingFor = (b: Book, k: NodeId) => inputs[k].filter(i => !resolved(b, i) || needsVote(b, i))
export function statusOf(b: Book, id: NodeId, live?: Live) {
  if (live?.node === id) return '制作中'
  if (live?.done.includes(id)) return '已完成'
  if (needsVote(b, id)) return '待拍板'
  if (resolved(b, id)) return b.mode === 'director' && gates.includes(id) ? '已通过' : '已完成'
  if (b.stamps[id]) return '待更新'
  if (waitingFor(b, id).length) return '等待中'
  return '待制作'
}
export function nextNode(b: Book) {
  return nodeOrder.find(k => needsVote(b, k) || !resolved(b, k)) || 'test'
}
export function impacted(b: Book, patch: Partial<Spec>) {
  const alt = { ...b, draft: { ...b.draft, ...patch } }
  return nodeOrder.filter(k => stamp(alt, k) !== stamp(b, k))
}
export const validReview = (b: Book, review?: Review) =>
  !!review &&
  b.goal === review.goal &&
  review.candidates.some(
    (c, i) =>
      (i === 0 || (review.applied && i === (review.selected ?? review.pick))) &&
      signature(c.spec) === signature(b.draft),
  )
export function appliedLabel(b: Book) {
  return b.origin === 'astra' ? 'Astra 提案' : b.origin === 'sample' ? '内置样板' : '本地规则'
}
export function fromBrief(brief: string, base = defaults) {
  const s = { ...base }
  const goal: Aim = /轻松|新手|休闲|简单|宽容|入门|亲子|降低难度/.test(brief)
    ? 'ease'
    : /节拍|高难|挑战|硬核|节奏|音游|高压/.test(brief)
      ? 'timing'
      : 'depth'
  const tags: string[] = [],
    unmet: string[] = []
  const set = <K extends keyof Spec>(k: K, v: Spec[K], tag: string) => {
    s[k] = v
    tags.push(tag)
  }
  if (/男主|守潮|夜澜|青衣|长发|墨发|黑发/.test(brief)) set('actor', 'warden', '守潮人夜澜')
  else if (/白发|女主|传铃|澄音|红围巾/.test(brief)) set('actor', 'courier', '传铃使澄音')
  if (/星空|月夜|夜色|夜晚|星夜|月下|深蓝|鲸海/.test(brief)) set('landscape', 'lunar', '月下鲸海')
  else if (/枫|花庭|夕|日落|黄昏|暖色|暮/.test(brief)) set('landscape', 'dusk', '丹霞花庭')
  else if (/晴空|清晨|日出|蓝天|天空|云海/.test(brief)) set('landscape', 'dawn', '晴空群岛')
  if (/自由|任选|不限制/.test(brief)) set('voice', 'free', '自由选择落点')
  else if (/合拍|节拍|音游|节奏/.test(brief)) set('voice', 'tide', '潮拍共振')
  else if (/双色|双铃|回身|连奏/.test(brief)) set('voice', 'duet', '双色应答')
  if (/长桥|连桥|连续平台|无坑|无断桥/.test(brief)) set('layout', 'arch', '长桥')
  else if (/断桥|浮岛|跳台/.test(brief)) set('layout', 'isles', '断桥')
  if (/慢一点|降速|留影更久|更长|延长留影/.test(brief)) set('stay', 264, '留影延至 4.4 秒')
  if (/加快|更快|节奏快|高压/.test(brief)) set('pulse', 119, '潮声更密')
  if (/关闭借潮|不借潮|禁用借潮/.test(brief)) set('counter', 0, '关闭借潮')
  else if (/借潮|预警转金/.test(brief)) set('counter', 30, '半秒借潮')
  if (/慢一点|降速|宽松/.test(brief)) set('pulse', 192, '潮声间隔加长')
  if (/多一点血|更多心火|提高容错|简单一点/.test(brief)) set('health', 7, '七格心火')
  if (/铜铃|清钟|钟声/.test(brief)) set('melody', 'bells', '清钟伴奏')
  if (/弦乐|弦音/.test(brief)) set('melody', 'strings', '弦乐伴奏')
  if (/3D|开放世界|赛车|多人|联网|联机|射击|塔防|三消|经营|像素|太空|建造|自由建模|换装/.test(brief))
    unmet.push('当前连线项目使用二维横版动作规则，其他类型可在项目菜单进入原工作台。')
  if (!tags.length) unmet.push('未识别可改动项，保留现有规则。可选取玩法、场景和角色，或切换模型。')
  return { spec: s, goal, tags, unmet }
}
export const defaultBrief = '用分身拉出一根弦，穿过双铃，唤醒云海下沉睡的鲸。'
export const newBook = (title: string, brief: string, mode: Mode = 'director', goal?: Aim): Book => {
  const plan = fromBrief(brief)
  return {
    id: uid(),
    title: title.trim().slice(0, 38) || '未命名的旅途',
    brief: brief.trim().slice(0, 600) || defaultBrief,
    audience: '喜欢探索与操作挑战的二次元动作玩家',
    goal: goal || plan.goal,
    mode,
    locks: [],
    origin: 'local',
    draft: { ...plan.spec, notes: [] },
    stamps: {},
    approvals: {},
    layout: {},
    head: 0,
    versions: [],
    reviews: [],
    events: [],
    sessions: [],
    rounds: 3,
    sourceNote: plan.tags.join(' · '),
    unmet: plan.unmet,
  }
}
function log(b: Book, node: NodeId, caption: string, detail: string, at = Date.now()): Book {
  const { title, brief, audience, mode, goal, draft, head, locks } = b
  const last = b.reviews[0]
  const frame: Snapshot = {
    title,
    brief,
    audience,
    mode,
    goal,
    draft,
    head,
    locks,
    done: nodeOrder.filter(k => resolved(b, k)),
    approved: gates.filter(k => approved(b, k)),
    cycle: last?.cycle,
    selected: last?.selected,
    by: last?.selectedBy,
  }
  return { ...b, events: [{ at, node, caption, detail, frame }, ...b.events].slice(0, 96) }
}
export const checkpoints = (b: Book) =>
  b.events.filter((e): e is StampEvent & { frame: Snapshot } => !!e.frame).reverse()
export function bookAt(b: Book, frame: Snapshot): Book {
  const { cycle, selected, by, approved: passed, done, ...design } = frame
  const last = b.reviews.find(r => r.cycle === cycle)
  const seen: Book = {
    ...b,
    ...design,
    job: undefined,
    paused: undefined,
    error: undefined,
    versions: b.versions.filter(v => v.num <= frame.head),
    stamps: {},
    approvals: {},
    sessions: [],
    events: [],
    votes: [],
    reviews: last ? [{ ...last, applied: selected !== undefined, selected, selectedBy: by }] : [],
  }
  for (const k of done) seen.stamps[k] = stamp(seen, k)
  for (const k of passed) seen.approvals[k] = stamp(seen, k)
  return seen
}
export function branchAt(frame: Snapshot): Book {
  const title = frame.title.slice(0, 33) + ' · 分支'
  const { brief, audience, mode, goal, draft, locks } = frame
  const fresh = {
    ...newBook(title, brief, mode, goal),
    draft,
    audience,
    locks,
    sourceNote: '从制作回放复制设计。',
  }
  return log(fresh, 'idea', '从制作回放新建', '已带入当时的简报、规则与锁定项。重新合成后会独立复验。')
}
export function toggleLock(b: Book, key: keyof Spec): Book {
  if (b.job || b.mode !== 'pro') throw new Error('请在专业模式空闲时调整锁定项。')
  const locked = b.locks.includes(key)
  const node = nodeOrder.find(k => fields[k].includes(key)) || 'loop'
  return log(
    { ...b, paused: undefined, locks: locked ? b.locks.filter(k => k !== key) : [...b.locks, key] },
    node,
    (locked ? '解锁' : '锁定') + names[key],
    locked ? '后续制作可以调整此项。' : '手动编辑和自动修正将保留此项。',
  )
}
export const directorGate = (b: Book) => nodeOrder.find(k => needsVote(b, k))
export function setMode(b: Book, mode: Mode) {
  if (mode === b.mode) return b
  return log(
    { ...b, mode, job: undefined, paused: undefined, error: undefined },
    'idea',
    '切换到' + modes[mode],
    modeDetails[mode],
  )
}
export function editBook(
  b: Book,
  data: Partial<Pick<Book, 'brief' | 'title' | 'goal' | 'audience' | 'sourceNote' | 'unmet' | 'origin'>> & {
    draft?: Partial<Spec>
  },
  at: NodeId,
): Book {
  const next = {
    ...b,
    ...data,
    draft: { ...b.draft, ...data.draft },
    job: undefined,
    paused: undefined,
    error: undefined,
  }
  checkSpec(next.draft)
  const conflict = changes(b.draft, next.draft).find(c => b.locks.includes(c.key))
  if (conflict) throw new Error('「' + names[conflict.key] + '」已锁定，请在专业模式解锁后修改。')
  const changed = nodeOrder.filter(k => stamp(next, k) !== stamp(b, k))
  return log(
    next,
    at,
    '修改' + nodeTitle[at],
    changed.length ? '需要更新 ' + changed.map(k => nodeTitle[k]).join('、') : '当前产物不受影响。',
  )
}
export function sign(b: Book, id: NodeId) {
  if (!needsVote(b, id)) throw new Error('这一步没有等待确认的产物')
  return log(
    { ...b, approvals: { ...b.approvals, [id]: stamp(b, id) } },
    id,
    '导演通过' + nodeTitle[id],
    detail(b, id),
  )
}
export function detail(b: Book, k: NodeId) {
  const d = b.draft
  switch (k) {
    case 'idea':
      return aims[b.goal] + ' · ' + b.audience
    case 'loop':
      return choices.voice[d.voice] + ' · 留影 ' + (d.stay / 60).toFixed(1) + ' 秒'
    case 'art':
      return choices.landscape[d.landscape] + ' · 分层场景'
    case 'actor':
      return choices.actor[d.actor] + ' · 12 帧动作图集'
    case 'map':
      return choices.layout[d.layout] + ' · 6 段 · 21 组铃'
    case 'build':
      return '场景、动作、物理与' + choices.melody
    case 'test':
      return b.reviews[0]?.reason || '对照试玩，另换种子复验'
  }
}
function ready(b: Book, id: NodeId) {
  const next = { ...b, stamps: { ...b.stamps, [id]: stamp(b, id) } }
  return log(next, id, team[id] + '完成' + nodeTitle[id], detail(b, id))
}
function recordVersion(
  b: Book,
  title: string,
  proof: Rollup['proof'],
  source: Version['source'],
  reason = '',
) {
  if (!proof) return { ...b, error: '两条路线尚未全部通过。可以先试玩白模，修改规则后再合成。' }
  const prev = getMain(b)
  if (prev && source !== '还原' && !isDraft(b)) return b
  const num = (b.versions[0]?.num || 0) + 1
  const version: Version = {
    num,
    title,
    at: Date.now(),
    spec: b.draft,
    goal: b.goal,
    brief: b.brief,
    source,
    proof,
    reason,
  }
  return log(
    { ...b, versions: [version, ...b.versions].slice(0, 120), head: num, error: undefined },
    'build',
    ver(num) + ' · ' + title,
    reason || '上下行均已通过，保存可回溯的构建。',
  )
}
function stampAll(b: Book, tested: boolean) {
  const stamps: Stamps = {},
    approvals: Stamps = {}
  for (const id of nodeOrder) {
    if (id !== 'test' || tested) stamps[id] = stamp(b, id)
    if (b.mode === 'director' && gates.includes(id)) approvals[id] = stamp(b, id)
  }
  return { ...b, stamps, approvals }
}
export function restoreBook(b: Book, v: Version) {
  const next = editBook(b, { draft: v.spec, brief: v.brief, goal: v.goal }, 'build')
  return recordVersion(stampAll(next, false), '还原 ' + ver(v.num), proofOf(v.spec), '还原', '历史构建保留。')
}
export function adoptReading(
  b: Book,
  c: Reading,
  source: '导演' | '专业' | '自动优化' = '导演',
  cycle = b.reviews[0]?.cycle,
) {
  const proof = proofOf(c.spec)
  if (!proof) throw new Error('这个方案还没有可复现的通关路线')
  const change = changes(b.draft, c.spec)
  if (change.some(d => b.locks.includes(d.key))) throw new Error('这个方案会改动锁定项。')
  const next = { ...b, draft: c.spec, job: undefined, paused: undefined }
  const review = b.reviews.find(r => r.cycle === cycle)
  const matches =
    review?.goal === b.goal && review.candidates.some(r => signature(r.spec) === signature(c.spec))
  const reviews = matches
    ? b.reviews.map(r =>
        r === review
          ? {
              ...r,
              selected: r.candidates.findIndex(x => signature(x.spec) === signature(c.spec)),
              applied: true,
              selectedBy: source,
            }
          : r,
      )
    : b.reviews
  const tagged = stampAll({ ...next, reviews }, matches && review === b.reviews[0])
  return recordVersion(tagged, c.label, proof, source, '第 ' + cycle + ' 轮 · ' + c.note)
}
export function begin(
  b: Book,
  kind: ModeJob['kind'] = 'produce',
  lever: Lever = 'mechanic',
  node?: NodeId,
): Book {
  if (b.job) return b
  if (kind === 'single' && (!node || b.mode !== 'pro' || waitingFor(b, node).length))
    throw new Error('请先构建上游产物。')
  if (
    (kind === 'review' || (kind === 'single' && node === 'test')) &&
    (isDraft(b) || nodeOrder.filter(k => k !== 'test').some(k => !resolved(b, k) || needsVote(b, k)))
  )
    throw new Error('请先合成当前设计，再做独立复验。')
  if (kind === 'produce' && b.mode === 'pro') throw new Error('专业模式请按节点构建。')
  const job: ModeJob = {
    token: uid(),
    kind,
    node,
    lever,
    rounds: b.mode === 'auto' ? b.rounds : 1,
    start: Date.now(),
  }
  return { ...b, job, paused: undefined, error: undefined }
}
export function reviewReady(b: Book) {
  return !isDraft(b) && nodeOrder.every(id => id === 'test' || (resolved(b, id) && !needsVote(b, id)))
}
export function checkTrial(b: Book, spec: Spec) {
  checkSpec(spec)
  const keys = changeKeys(b.draft, spec)
  if (!keys.length || !reviewReady(b)) throw new Error('请先合成对照版本，再试一项不同的改动。')
  if (keys.some(k => b.locks.includes(k) || !fields.loop.includes(k)))
    throw new Error('试案超出了可修改的玩法。')
  if (b.mode === 'auto' || (b.mode === 'director' && keys.some(k => k !== 'voice')))
    throw new Error('请在专业模式调整数值，或由导演选择收弦规则。')
}
export function trialRun(b: Book, spec: Spec): Book {
  if (b.job) throw new Error('请等待本次制作完成。')
  checkTrial(b, spec)
  const keys = changeKeys(b.draft, spec)
  const lever: Lever = keys.includes('voice')
    ? 'mechanic'
    : keys.some(k => ['counter', 'pulse', 'warning'].includes(k))
      ? 'rhythm'
      : 'feel'
  const next = begin(b, 'review', lever)
  return { ...next, job: { ...next.job!, trial: spec } }
}
export function halt(b: Book) {
  if (!b.job) return b
  return log(
    { ...b, paused: b.job, job: undefined },
    'idea',
    '已暂停',
    '运行中的结果不会写入。继续后从上一次保存的产物开始。',
  )
}
export function resume(b: Book) {
  if (!b.paused) return b
  const j = b.paused
  return j.trial
    ? trialRun({ ...b, paused: undefined }, j.trial)
    : begin({ ...b, paused: undefined }, j.kind, j.lever, j.node)
}
export function addSession(b: Book, s: Session) {
  const sessions = [
    s,
    ...b.sessions.filter(x => (s.session ? x.session !== s.session : x.hash !== s.hash)),
  ].slice(0, 14)
  return { ...b, sessions }
}

// Each proposed edit is evaluated by independent scripted players using the actual tick function.
export async function execute(b: Book, show: (p: Live) => Promise<void> = async () => {}): Promise<Book> {
  if (!b.job) throw new Error('没有制作任务')
  const job = b.job
  let out: Book = { ...b, job: undefined, paused: undefined, error: undefined }
  const done: NodeId[] = []
  let round = 0,
    tests = 0
  const emit = (node: NodeId, step: string, batch?: Live['batch']) =>
    show({
      token: job.token,
      id: b.id,
      done: [...done],
      node,
      step,
      round,
      tests,
      total: job.rounds,
      ...(batch ? { batch } : {}),
    })
  const single = job.kind === 'single'
  if (job.kind !== 'review') {
    for (const id of nodeOrder) {
      if (id === 'test' || (single && job.node !== id)) continue
      if (waitingFor(out, id).length) continue
      if (!single && resolved(out, id) && !(id === 'build' && isDraft(out))) continue
      await emit(id, team[id] + ' · ' + nodeTitle[id])
      if (id === 'map' || id === 'build') {
        checkSpec(out.draft)
        let proof = proofOf(out.draft)
        if (!proof && out.mode === 'auto') {
          await emit('map', '关卡设计师 · 保留锁定项并复查两条路线')
          const repair = repairDraft(out.draft, out.locks)
          if (!repair.proof) {
            out = {
              ...out,
              error: repair.note,
              stamps: { ...out.stamps, map: undefined, build: undefined, test: undefined },
            }
            return log(out, 'map', '自动修正未通过', repair.note)
          }
          proof = repair.proof
          const next = { ...out, draft: repair.spec }
          if (!resolved(next, 'loop')) out = ready(next, 'loop')
          else out = next
          out = log(out, 'map', '自动修正白模', repair.note)
          if (id === 'build') out = ready(out, 'map')
        }
        if (id === 'build') {
          out = recordVersion(out, getMain(out) ? '重新合成' : '首个可玩版', proof, '制作', detail(out, id))
          if (!proof) {
            out.stamps = { ...out.stamps, build: undefined, test: undefined }
            out.error = issue(out.draft).note
            return log(out, id, '等待修改', out.error)
          }
        } else if (!proof) out = log(out, id, '白模需要复查', issue(out.draft).note)
      }
      out = ready(out, id)
      done.push(id)
    }
    if (
      (single && job.node !== 'test') ||
      directorGate(out) ||
      nodeOrder.some(id => id !== 'test' && !resolved(out, id))
    )
      return out
  }
  if (!resolved(out, 'build')) throw new Error('待合成')
  let idle = 0
  for (round = 1; round <= job.rounds; round++) {
    const cycle = (out.reviews[0]?.cycle || 0) + 1
    let lever: Lever = round > 1 ? 'adaptive' : job.lever
    const last = out.reviews[0]
    const prior = last?.candidates.find(c => signature(c.spec) === signature(out.draft))?.hold
    const seed = 71 + (((cycle - 1) * 433) % 23017)
    const take = feedbackFor(out.draft, out.sessions)
    let entries: Entry[] = proposals(out.draft, out.goal, lever, out.locks, cycle, prior, take?.rated, take)
    if (out.mode === 'auto' && lever !== 'adaptive' && entries.length === 1) {
      lever = 'adaptive'
      entries = proposals(out.draft, out.goal, lever, out.locks, cycle, prior, take?.rated, take)
    }
    if (job.trial) {
      checkTrial(out, job.trial)
      const changesToTry = changes(out.draft, job.trial)
      const detail = changesToTry.map(x => x.name + ' ' + x.from + ' → ' + x.to).join('、')
      const name =
        changesToTry.length === 1 && changesToTry[0].key === 'voice'
          ? choices.voice[job.trial.voice]
          : '画布试案'
      // Pre-register one altered rule against a single control. No third proposal can displace it.
      entries = [entries[0], { label: name, note: '来自玩法设计节点。' + detail + '。', spec: job.trial }]
    }
    const readings: Reading[] = []
    const batch = (
      stage: NonNullable<Live['batch']>['stage'],
      result?: Review,
    ): NonNullable<Live['batch']> => ({
      cycle,
      stage,
      base: stage === 'accepted' && result ? result.candidates[result.pick].spec : out.draft,
      rows: entries.map((e, i) => ({
        label: i === 0 ? '当前设计' : e.label,
        ...(readings[i]
          ? { score: readings[i].hold.score, trained: readings[i].train.trained + readings[i].hold.trained }
          : {}),
      })),
      target: entries.length * 90,
      ...(result ? { choice: result.pick, reason: result.reason } : {}),
    })
    for (const e of entries) {
      await emit('test', '第 ' + round + ' 轮 · ' + e.label + ' · 脚本试玩与独立复验', batch('test'))
      const reading = readVersion(e, out.goal, seed, out.draft, out.sessions)
      tests += reading.train.trained + reading.hold.trained
      readings.push(reading)
    }
    const review = decide(readings, out.goal, lever, cycle, seed, job.start, out.votes)
    await emit('test', '第 ' + round + ' 轮 · 检查单招策略和真人输入回归', batch('decision', review))
    out = { ...out, reviews: [review, ...out.reviews].slice(0, 24) }
    out = ready(out, 'test')
    if (out.mode === 'auto' && review.pick && entries.length > 1) {
      const nomination = readings[review.pick]
      await emit('loop', '主游戏设计师 · ' + nomination.label, batch('accepted', review))
      out = log(out, 'loop', '主游戏设计师采用' + nomination.label, review.reason + ' ' + nomination.note)
      out = adoptReading(out, nomination, '自动优化')
      idle = 0
    } else idle++
    if (entries.length === 1 || idle >= 2) break
  }
  return out
}
export function complete(current: Book, outcome: Book) {
  // Zoom and layout edits are orthogonal to the run. Preserve both and reject obsolete job tokens in the caller.
  return {
    ...outcome,
    layout: current.layout,
    compactLayout: current.compactLayout,
    sessions: current.sessions,
    votes: current.votes,
  }
}
export function portableBook(b: Book) {
  return {
    format: 'playfold-bell-4',
    project: {
      ...b,
      completedToken: undefined,
      sessions: [],
      votes: [],
      job: undefined,
      paused: undefined,
      error: undefined,
    },
  }
}
export function roleNote(b: Book) {
  const s = b.draft
  return [
    '# ' + b.title,
    '## 制作人简报',
    b.brief,
    '面向' + b.audience + '。优先' + aims[b.goal] + '。',
    '## 主游戏设计师',
    '冲刺留影 → 走位拉弦 → 同时点亮一组铃 → 拨弦或回身 → 积攒共鸣。两格可以静潮，四格自动回血。下一段最多带入两格共鸣。',
    s.counter
      ? '在潮声预警结束前 ' +
        (s.counter / 60).toFixed(2) +
        ' 秒内成功收弦，可以消去该波、增加一格共鸣和 300 分。'
      : '借潮已关闭。',
    choices.voice[s.voice] + '，留影 ' + (s.stay / 60).toFixed(1) + ' 秒，每次冲刺 ' + s.dash + ' 像素。',
    '## 美术与声音',
    choices.landscape[s.landscape] + '，' + choices.actor[s.actor] + '，' + choices.melody[s.melody] + '。',
    '## 关卡设计',
    choices.layout[s.layout] +
      '。六段中可在第三段选择花庭或夜航，随后选择风羽或守潮。终章有三段合奏。第二和第四组白铃选择下一乐章。J 让接下来两组铃固定，K 让首波预警延后 1 秒。最后两组还要合拍。',
    '## 独立试玩评审',
    validReview(b, b.reviews[0]) ? b.reviews[0].reason : '本设计尚未完成复验。',
    '脚本试玩可以揭示卡关和支配策略。乐趣需要真人反馈确认。',
  ].join('\n\n')
}
