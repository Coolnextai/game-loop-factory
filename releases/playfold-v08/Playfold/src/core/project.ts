import { ringRadius, cellReadout, clearance } from './orbit.ts'
import {
  allowed,
  environment,
  actor,
  soundtrack,
  diff,
  has,
  intents,
  key,
  kinds,
  labels,
  lockNames,
  playLoop,
  effectInfo,
  sliders,
  makeSpec,
  projects,
  missionInfo,
  targets,
  themes,
  toggle,
  verify,
  verifyChange,
  goal,
  type Effect,
  type Kind,
  type Spec,
  type Locked,
} from './spec.ts'
import { type Experiment, type Report, type Goal, goals, ENGINE } from './evaluate.ts'
import { stateHash, start, type Game, progress, result } from './play.ts'
import type { Library } from '../runtime/art.ts'
import type { Trace } from '../runtime/runner.ts'

import { initialPlan, chapterVersion, type Plan } from './campaign.ts'
import { reframe, pitch } from './branches.ts'
import { ruleHint } from './logic.ts'
export const uid = () => crypto.randomUUID() as string
export const FORMAT = 1
export type Origin =
  | '原始版本'
  | '平行探索'
  | '制作人'
  | '设计稿'
  | 'Astra'
  | '进化实验'
  | '手动分支'
  | 'AI 游戏设计师'
  | '自动进化'
export type Idea = {
  title: string
  note: string
  hypothesis: string
  risk: string
  spec: Spec
  unmet: string[]
}
export type Mark = {
  frame: number
  seed: number
  location: string
  trace: number[]
  pos?: { x: number; y: number }
}
export type Revision = Idea & {
  id: string
  parent: string
  source: Origin
  created: number
  by: string
  num: number
  intent?: string
  mark?: Mark
}
export type Post = {
  id: string
  speaker: 'you' | 'producer'
  text: string
  at: number
  kind?: 'intro' | 'tip' | 'issue'
  link?: string
  origin?: Origin
  mark?: Mark
  tokens?: number
}
export type Run = {
  id: string
  revision: string
  at: number
  summary: string
  status: string
  frame: number
  progress: number
  assisted: boolean
  trace: Trace
  stateHash: string
}
export const tags = { spark: '有趣', stuck: '受挫', puzzle: '困惑' }
export type ExperienceMark = {
  revision: string
  beat: keyof typeof tags
  position: string
  frame: number
  trace: Trace
  point: number
}
export type Vote = {
  external?: boolean
  moments?: ExperienceMark[]
  id: string
  at: number
  pair: [string, string]
  pick: string
  comment: string
  stats: { frame: number; status: string; progress: number }[]
}
export type AutoMode = 'adopted' | 'kept' | 'rollback' | 'error' | 'restored'
export type AutoResult = {
  id: string
  mode: AutoMode
  at: number
  entry: string
  target: string
  message: string
  examined: number
  gain: number
  traces: number
  feedback: number
}
export type AutoPolicy = {
  continuous?: boolean
  enabled: boolean
  epoch: string
  goal: Goal
  scope: 'full' | 'tuning'
  rounds: number
  cycles: number
  cursor?: string
  last?: AutoResult
  avoid?: string[]
}
export type ExperimentLog = Experiment & {
  auto?: { outcome: AutoMode; message: string; traces: number; score: number; second?: Experiment['holdout'] }

  verdict?: 'accepted' | 'declined'
  revision?: string
  locks: Locked[]
  control?: Experiment
  feedback?: { point: number; n: number }
}
export type Memory = {
  id: string
  from: string
  kind: Kind
  goal: Goal
  effects: Effect[]
  fields?: Locked[]
  note: string
  at: number
  revision: string
}
export type Activity = { id: string; at: number; title: string; note: string; to: string }
export type Direction = { audience: string; intent: string; priority: Goal; controlled: boolean }
export const defaultGoal: Record<Kind, Goal> = {
  space: 'depth',
  jump: 'ease',
  rally: 'depth',
  grow: 'balance',
}
export const direction = (k: Kind): Direction => ({
  audience: targets[k],
  intent: intents[k],
  priority: defaultGoal[k],
  controlled: false,
})
export type BatchOption = {
  id: string
  hash: string
  goalScore: number
  rate: number
  errors: number
  tested: number
  reason: string
  proof?: { policy: number; frames: number }
  adjusted: string[]
}
export type Production = {
  goal: Goal
  created: number
  automated: boolean
  source: 'local' | 'astra'
  selected: string
  reason: string
  tested: number
  options: BatchOption[]
  constraints: Locked[]
  required: Effect[]
  excluded: Effect[]
  sample?: boolean
}
export type Project = {
  diagram?: {
    mode: 'director' | 'pro'
    positions: import('../canvas/flow.ts').Layout
    compact?: import('../canvas/flow.ts').Layout
  }
  production?: Production
  plan?: Plan
  auto?: AutoPolicy
  priority?: Goal
  controlled?: boolean
  id: string
  name: string
  brief: string
  audience: string
  intent: string
  active: string
  head: string
  locks: Locked[]
  created: number
  versions: Revision[]
  chat: Post[]
  runs: Run[]
  votes: Vote[]
  lab: Record<string, Report>
  experiments: ExperimentLog[]
  events: Activity[]
}
export type Space = {
  fleet?: import('../pipeline/fleet/record.ts').FleetShelf
  pipeline?: import('../pipeline/line.ts').Shelf
  desk?: import('../canvas/flow.ts').Shelf
  era?: number
  format: number
  current: string
  list: Project[]
  library: Library
  memory: Memory[]
}
export const act = (title: string, note: string, to: string): Activity => ({
  title,
  note,
  to,
  at: Date.now(),
  id: uid(),
})
export const say = (speaker: Post['speaker'], text: string, meta: Partial<Post> = {}): Post => ({
  id: uid(),
  at: Date.now(),
  text,
  speaker,
  ...meta,
})
export const names: Record<Kind, string[]> = {
  space: ['冰海晨曦', '赤蚀断层', '极夜星潮'],
  jump: ['晴空启程', '落日双跳', '星夜滑翔'],
  rally: ['海岸赛道', '共享能量', '夜雨漂移'],
  grow: ['晴日果园', '夕阳订单', '月下生长'],
}
export const briefs: Record<Kind, string> = {
  space:
    '做一款第三人称太空动作冒险。冰封的轨道站突然静默，最后一名勘探员必须在氧气耗尽前重启星门，寻找失踪的船员。',
  jump: '做一款治愈的像素跳跃游戏，让小猫邮差穿过浮岛，把信送到云端。',
  rally: '做个三圈的海岛竞速游戏，操作简单，熟手每圈都要权衡加速和走近路。',
  grow: '在云端种一座小果园，每天只有一次行动，天气和市价都会改变计划。',
}
export const directions: Record<Kind, string[]> = {
  space: [
    '沿着橙色航标接通中继站。从两条路选一条，直穿断桥，或绕行寻找日志。',
    '直达桥面开始坍缩。抢在耀斑前接通下一站，或绕行获取 4 秒额外窗口。',
    '起点用磁轨越过断桥，或绕行带回日志、跳过信号校准。',
  ],
  jump: [
    '跳过浮岛，沿着金币的轨迹把信送到终点。',
    '在空中再跳一次，尝试更高的金币路线。',
    '按住跳跃滑过移动的浮岛，观察落点时机。',
  ],
  rally: [
    '加速与近路可各使用一次，先熟悉弯道节奏。',
    '加速和近路共用一份能量，需要提前规划。',
    '湿滑路面会放大惯性，试试更早入弯。',
  ],
  grow: [
    '种植和采摘之间，要为出售留出一天。',
    '每三天追加订单，提前准备四颗果实。',
    '空地会自动长苗，给择时出售留点时间。',
  ],
}
export function rationale(s: Spec) {
  const k = s.kind
  if (s.mission)
    return [missionInfo(s)[3], '检查「' + missionInfo(s)[2] + '」在不同地图的达成率，确认失败后有恢复空间。']
  if (k === 'space')
    return has(s, 'siphon')
      ? [
          '把推进和生存放在同一笔氧气预算里，迫使玩家判断何时值得加速。',
          '若绕行始终更有利，直穿的风险就缺少回报。',
        ]
      : has(s, 'jets')
        ? ['二次点火给跨越断口留下修正机会，鼓励玩家尝试直达路线。', '连续点火可能削弱对起跳时机的要求。']
        : has(s, 'oxygen')
          ? [
              '直穿用时短，绕行能收回氧气。比较首站剩氧，检查不同地图能否让优选路线反转。',
              '如果补给始终比绕路耗时多，玩家就没有理由再冒险过桥。',
            ]
          : ['通过断桥省时间，绕行可以避开坠落风险。', '检查新手是否能看清每一处落点。']
  if (k === 'jump')
    return has(s, 'glide')
      ? ['延长下落时间，让玩家能在空中修正落点。', '滑翔可能让平台高低差失去挑战，检查是否仍需判断时机。']
      : has(s, 'double')
        ? [
            '保留第二跳，玩家可以选择先拿高处的金币或留一次补救。',
            '如果每次起跳都立刻连按两次，二段跳没有带来选择。',
          ]
        : ['把金币放在起跳路线附近，引导新手靠近边缘起跳。', '若首次失足集中在同一段，金币的提示可能太早。']
  if (k === 'rally')
    return has(s, 'shared')
      ? [
          '短近路前直接加速，长近路前留存能量，观察玩家会不会改变选择。',
          '若所有人始终按同一顺序使用能量，权衡可能没有成立。',
        ]
      : ['独立能量让初次驾驶的玩家有机会体验两种加速。', '每个路段都能同时获益，熟练玩家可能不再需要判断。']
  return has(s, 'order')
    ? ['第三天的订单鼓励玩家提前囤果，也要保留卖出的时间。', '订单收益过高会让日常市价失去作用。']
    : ['前期花钱改良土壤，能靠后续几次收获收回投入。', '若改良总能取胜或总是吃亏，检查成本与可用天数。']
}
export function idea(s: Spec, title: string, note: string): Idea {
  const [hypothesis, risk] = rationale(s)
  return { spec: s, title, note, hypothesis, risk, unmet: [] }
}
export function revision(d: Idea, num: number, source: Origin, parent = '', by = '', mark?: Mark): Revision {
  verify(d.spec)
  return { ...d, id: uid(), parent, num, source, created: Date.now(), by, mark }
}
export function variant(s: Spec, n: 1 | 2) {
  const k = s.kind
  const theme = (Object.keys(themes) as Spec['theme'][]).filter(x => x !== s.theme)[n - 1]
  let next: Spec = {
    ...s,
    theme,
    music: theme === 'sky' ? 'breeze' : theme === 'moon' ? 'bells' : 'waltz',
    art: '',
  }
  const f: Effect =
    k === 'space'
      ? n === 1
        ? 'siphon'
        : 'jets'
      : k === 'jump'
        ? n === 1
          ? 'double'
          : 'glide'
        : k === 'rally'
          ? n === 1
            ? 'shared'
            : 'rain'
          : n === 1
            ? 'order'
            : 'regrow'
  next = toggle(next, f)
  if (k === 'space') {
    next = toggle({ ...next, hero: n === 1 ? 'rabbit' : 'fox' }, n === 1 ? 'collapse' : 'charge', true)
    next = toggle(next, n === 1 ? 'flare' : 'sync', true)
    if (n === 2) next = toggle(next, 'rail', true)
  }
  if (n === 2 && k === 'jump' && has(next, 'glide')) next = toggle(next, 'drift', true)
  if (k === 'rally' && has(next, 'shared')) {
    next = toggle(next, 'gates', true)
    next = toggle(next, 'turbo', false)
  }
  return next
}
export function isolate(s: Spec, n: 1 | 2) {
  if (s.mission === 'flight') return toggle(s, n === 1 ? 'shield' : 'compass')
  if (s.mission === 'shortcut') return toggle(s, n === 1 ? 'turbo' : 'rain')
  if (s.mission === 'orders') return toggle(s, n === 1 ? 'climate' : 'regrow')
  if (s.mission === 'escape') return toggle(s, n === 1 ? 'compass' : 'jets')
  const f: Effect =
    s.kind === 'space'
      ? n === 1
        ? 'siphon'
        : 'jets'
      : s.kind === 'jump'
        ? n === 1
          ? 'double'
          : 'glide'
        : s.kind === 'rally'
          ? n === 1
            ? has(s, 'gates')
              ? 'shared'
              : 'turbo'
            : 'rain'
          : n === 1
            ? 'order'
            : 'regrow'
  return toggle(s, f)
}
export function createProject(
  k: Kind,
  name = projects[k],
  brief = briefs[k],
  base = idea(makeSpec(k), names[k][0], directions[k][0]),
  demo = true,
  source: Origin = '原始版本',
  guide: Direction = direction(k),
): Project {
  const id = uid(),
    s = base.spec,
    v = revision(base, 1, source, '', brief)
  const versions = [v]
  for (const n of [1, 2] as const) {
    const alt = guide.controlled ? isolate(s, n) : demo ? variant(s, n) : reframe(s, n)
    const title = guide.controlled ? diff(s, alt)[0] : demo ? names[k][n] : pitch(alt).title
    const note = demo ? directions[k][n] : guide.controlled ? diff(s, alt).join('，') : goal(alt)
    versions.push(revision(idea(alt, title, note), n + 1, '平行探索', v.id))
  }
  const intro = demo
    ? {
        space:
          '冰海轨道站已失联。先试一次直穿和绕行，再请 AI 游戏设计师改写风险与奖励。三个版本分别测试补氧、耀斑倒计时和信号校准。',
        jump: '给小猫系上了红围巾，也在岛屿之间铺了一条金币路线。我做了三个版本，可以直接试玩。',
        rally: '我把海岸赛道做成了三种体验。从独立加速到共享能量，试试你会在哪里做不同的选择。',
        grow: '果园已经开张了。三个版本共用同一片土地，分别试试市价、订单和自然生长。',
      }[k]
    : base.note +
      (guide.controlled
        ? ' 两个平行版本各只改一项机制。地图和视听保持相同，方便比较。'
        : ' 同一美术下，' + versions.map(v => pitch(v.spec).short).join('、') + '，可以并排试玩。')
  return {
    id,
    name,
    brief,
    ...guide,
    active: v.id,
    head: v.id,
    created: Date.now(),
    locks: [],
    versions,
    chat: [say('you', brief), say('producer', intro, { kind: 'intro', link: v.id, origin: source })],
    runs: [],
    votes: [],
    lab: {},
    experiments: [],
    events: [act('创建项目', labels[k] + ' · ' + name, v.id)],
  }
}
export function newSpace(): Space {
  const list = kinds.map(k => createProject(k))
  return {
    format: FORMAT,
    era: 2,
    current: list.find(p => p.versions[0].spec.kind === 'space')!.id,
    list,
    library: {},
    memory: [],
  }
}
export function lookup(p: Project, id: string) {
  return p.versions.find(x => x.id === id)
}
export const active = (p: Project) => lookup(p, p.active)!
export const refName = (r: Revision) => 'V' + String(r.num).padStart(2, '0')
export const shortName = (r: Revision) => refName(r) + ' · ' + r.title
export const parent = (p: Project, v: Revision) => lookup(p, v.parent)
export function addRevision(p: Project, base: string, d: Idea, source: Origin, by = '', mark?: Mark) {
  if (base !== p.active) throw new Error('预览版本已改变，请回到原分支后再试。')
  verifyChange(active(p).spec, d.spec, p.locks)
  const r = revision(d, p.versions.length + 1, source, base, by, mark)
  return {
    ...p,
    active: r.id,
    versions: [...p.versions, r],
    events: [act('新建分支', shortName(r) + ' · ' + source, r.id), ...p.events],
  }
}
export function adopt(p: Project, id: string) {
  const to = lookup(p, id)
  if (!to) throw new Error('找不到该版本')
  verify(to.spec)
  if (id === p.head) return { ...p, active: id }
  const prev = lookup(p, p.head)!
  return {
    ...p,
    head: id,
    active: id,
    events: [
      act(to.num < prev.num ? '恢复主版本' : '设为主版本', shortName(prev) + ' → ' + shortName(to), id),
      ...p.events,
    ],
  }
}
export function runRecord(id: string, g: Game, trace: Trace, assisted = false): Run {
  return {
    id: uid(),
    revision: id,
    at: Date.now(),
    summary: result(g),
    status: g.state.status,
    frame: g.state.t,
    progress: progress(g),
    trace,
    assisted,
    stateHash: stateHash(g.state),
  }
}
export function marker(g: Game, t: Trace, pos?: { x: number; y: number }): Mark {
  const z = g.state,
    k = g.spec.kind
  const location =
    k === 'space'
      ? (g.spec.mission === 'flight' ? '引力环 ' : g.spec.mission === 'escape' ? '安全门 ' : '中继 ') +
        z.stage +
        '/' +
        g.spec.length +
        ' · ' +
        Math.round(z.y) +
        ' 米 · ' +
        Math.ceil(z.orbit!.air / 60) +
        ' 秒氧气'
      : k === 'grow'
        ? '第 ' + z.day + ' 天 · ' + z.cash + ' 金币'
        : k === 'rally'
          ? '路段 ' + (z.stage + 1) + ' · 剩余 ' + z.energy + ' 格能量'
          : (z.ground < 0 ? '空中 · 上次到达' : '位于') +
            '第 ' +
            ((z.ground < 0 ? z.high : z.ground) + 1) +
            ' 座岛 · ' +
            z.score +
            ' 枚金币'
  return { frame: z.t, seed: g.seed, location, trace: t.inputs.slice(0, z.t), pos }
}
export function gdd(p: Project, r: Revision) {
  const s = r.spec,
    k = s.kind,
    prev = parent(p, r),
    rpt = p.lab[r.id]
  const text = [
    '# ' + p.name + ' / ' + shortName(r),
    '',
    '## 制作人简报',
    p.brief,
    '',
    '目标受众为' + p.audience,
    '',
    p.intent,
    '优先验证　' + goals[p.priority || defaultGoal[k]],
    p.controlled ? '起始对照仅改变一项机制。' : '',
    '## AI 游戏设计师 · 玩法设计',
    goal(s),
    '',
    (s.mission ? missionInfo(s)[0] + ' · ' + missionInfo(s)[3] + '\n\n' : '') + playLoop(s).join(' → '),
    '',
    r.hypothesis,
    '',
    r.risk,
    '',
    '## 生效规则',
    ...s.effects.map(f => '- **' + effectInfo(s, f)[0] + '**　' + effectInfo(s, f)[1]),
    ...s.rules.map(r => '- 联动 · ' + ruleHint(r)),
    ...sliders(s).map(([f, , , t, u]) => '- ' + t + ' ' + s[f] + u),
    '',
    '## 视听与关卡',
    s.art ? '自定义背景 ' + s.art : environment(s),
    k === 'rally' ? '拉力赛车' : actor(s),
    soundtrack(s),
    ...(k === 'space'
      ? start(s).region!.areas.map(
          a =>
            '- 第 ' +
            (a.i + 1) +
            (s.mission === 'flight' ? ' 航段　引力环半径 ' : ' 区　断口 ') +
            (s.mission === 'flight' ? ringRadius(s, a) : a.gap).toFixed(1) +
            ' 米　' +
            (a.side > a.main ? '右' : '左') +
            '侧绕行' +
            (has(s, 'oxygen') ? (s.mission === 'flight' ? cellReadout(a) : '补氧 ' + a.supply + ' 秒') : '') +
            (s.mission === 'escape' ? '，缓冲 ' + clearance(a).toFixed(1) + ' 米' : ''),
        )
      : []),
    '地图种子 ' + s.seed,
    ...(k === 'space' ? ['补给效率只影响随机抽取的补给量。固定区域直接按设置的秒数计算。'] : []),
    ...(k === 'jump'
      ? start(s).islands.map(
          (i, n) => '- 浮岛 ' + (n + 1) + '　横坐标 ' + i.x + '　高度坐标 ' + i.y + '　宽度 ' + i.w,
        )
      : []),
    '',
    ...(k === 'rally'
      ? start(s).road.map(
          (a, n) =>
            '- 第 ' +
            (n + 1) +
            ' 段　' +
            (a.curve > 0 ? '右' : '左') +
            '弯　' +
            (has(s, 'gates') ? (a.gate > 0 ? '右' : '左') + '侧近路可节省 ' + a.skip + ' 米' : '无近路'),
        )
      : []),
    ...(k === 'grow'
      ? start(s)
          .days.slice(0, s.length)
          .map((d, n) => '- 第 ' + (n + 1) + ' 天　' + (d.rain ? '雨' : '晴') + '　市价 ' + d.price + ' 金')
      : []),
    ...(k === 'space'
      ? [
          '## 远征章节',
          ...(p.plan || initialPlan(p)).stages.map(
            (ch, i) =>
              i +
              1 +
              '. ' +
              ch.title +
              '　' +
              refName(lookup(p, chapterVersion(p, ch))!) +
              (ch.follow ? '（跟随主版本）' : '') +
              ' · 地图 ' +
              ch.seed +
              '　' +
              ch.text,
          ),
          '归航结局　' + (p.plan || initialPlan(p)).ending,
          '全日志结局　' + (p.plan || initialPlan(p)).secret,
        ]
      : []),
    ...(p.production
      ? [
          '## AI 制作与平行测试',
          p.production.reason,
          ...p.production.options.map(
            o =>
              '- ' +
              refName(lookup(p, o.id)!) +
              ' ' +
              pitch(lookup(p, o.id)!.spec).title +
              '　' +
              o.tested +
              ' 局模拟，达成率 ' +
              Math.round(o.rate * 100) +
              '%，目标分 ' +
              o.goalScore +
              ' / 100。' +
              (o.reason || '符合简报') +
              (o.proof ? '，实图通关 ' + (o.proof.frames / 60).toFixed(1) + ' 秒。' : '。未取得通关操作。'),
          ),
          '模拟用于选版，真实偏好需要玩家试玩。',
          ...p.experiments
            .filter(e => e.auto)
            .map(e => '- ' + refName(lookup(p, e.startId)!) + ' · ' + goals[e.goal] + '　' + e.auto!.message),
        ]
      : []),
    '## 迭代依据',
    r.note,
    prev ? '从 ' + shortName(prev) + ' 演化。' + diff(prev.spec, s).join('、') : '初始版本',
    '受保护的字段　' + (p.locks.map(f => lockNames[f]).join('、') || '无'),
    ...[...new Set([...p.versions[0].unmet, ...r.unmet])].map(x => '- 待设计　' + x),
    rpt
      ? '脚本模拟 ' + rpt.n + ' 局，达成率 ' + Math.round(rpt.rate * 100) + '%。结果仅用于规则检查。'
      : '此版本尚未进行脚本测试。',
    '引擎 ' + ENGINE + ' / 规格 ' + key(s),
  ]
  return text.join('\n\n')
}
export function changedEffects(a: Spec, b: Spec) {
  return allowed[a.kind].filter(f => has(a, f) !== has(b, f))
}
