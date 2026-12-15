import {
  type AirRoom,
  type Law,
  type Wind,
  type Source,
  type Impulse,
  type Link,
  type Trigger,
  sources,
  impulses,
  triggers,
  links,
  structure,
  windText,
  checkWind,
  checkLaw,
  windID,
  trackShape,
} from '../tide/wind.ts'
import { solveCourse, exampleTracks, flightStudy, flightDiff } from '../tide/aerobatics.ts'
import { composeCourse } from '../tide/choreography.ts'
import { picker } from './intent.ts'
import { type Aim, aimFor, verifyAim, preference, explainAim } from './experience.ts'
export const branchNames = { source: sources, impulse: impulses, trigger: triggers, link: links } as const
export const slots = Object.keys(branchNames) as (keyof Law)[]
type Bindings = Partial<Law>
export type AirIntent = { set: Bindings; avoid: string[]; pace: 'standard' | 'easy' | 'hard' }
export type AirLab = {
  // Earlier projects and explicit control groups keep their shared course.
  courses?: 'individual'
  derived?: boolean
  aim?: Aim
  seed: number
  generation: number
  intent: AirIntent
  brief: string
  options: Wind[]
  parent?: Wind
  examined: number
  passed: number
  twins: number
  source: 'local' | 'joint' | 'astra' | 'manual'
}
export type AirAsk = {
  derive?: boolean
  wide?: boolean
  aim?: Aim
  seed: number
  generation: number
  intent: AirIntent
  brief: string
  parent?: Wind
  exclude?: Wind[]
  external?: Law[]
  same?: boolean
}
export const flightPrompt = '做一款《追风信使》，落地蓄能，空中再跳。让玩家用不同的连招穿过风环。'
export const actionRequest = (s: string) =>
  /实时动作|空中|腾空|落地|风环|风径|滑翔|二段跳|2段跳|二连跳|三段跳|跳两次|再跳|双跳|连跳|助跑|后空翻|滞空|悬停|空翻|跑酷|空战|动作冒险|动作游戏|动作类|跳跃游戏|动作平台|按动作排关|根据动作|横版动作|平台跳跃|不(?:想|要|用|做).{0,4}解谜|double\s*jump|dash|parkour|glide/i.test(
    s,
  )
export function family(s: string, prior = false) {
  if (
    /(不要|去掉|不用|不做|不想要|别做|不想做|不想玩).{0,4}(?:动作|风环|跑酷)/.test(s) &&
    /解谜|星台|点灯/.test(s)
  )
    return 'board'
  if (
    /慢.{0,2}步|灯灵.{0,3}跟随|换位|星台|镜像|脚下|点亮金环|解谜|踩灯/.test(
      s.replace(
        /(?:不想要|不要|不用|不做|去掉|不玩|不需要|别做|不想做|不想玩)(?:再|做|有)?(?:星台解谜|解谜星台|星台|解谜)/g,
        '',
      ),
    ) &&
    !/风环|二段跳|实时动作|滑翔/.test(s)
  )
    return 'board'
  if (actionRequest(s)) return 'wind'
  return prior ? 'wind' : 'board'
}
const clauses: [keyof Law, Law[keyof Law], RegExp][] = [
  ['source', 'land', /落地|着陆|触地|踩地|降落|land/i],
  ['source', 'run', /助跑|跑动|奔跑|跑步蓄|地面跑|跑一段|冲刺蓄|sprint/i],
  ['source', 'crest', /腾空蓄|起跳.{0,3}(蓄|储|充)|上升.{0,3}(蓄|充)|跳到半空|空中蓄/],
  ['source', 'turn', /折返蓄|转身|反向跑|转向蓄|折回蓄/],
  ['impulse', 'rise', /二段跳|二连跳|2段跳|再跳|双跳|跳两次|多跳一次|蹬空|double\s*jump/i],
  ['impulse', 'rush', /冲刺(?!蓄)|冲出去|空中突进|斜冲|dash/i],
  ['impulse', 'recoil', /后翻|向后跳|后空翻|后跃|反跳/],
  ['impulse', 'skip', /回到起跳点|退回|回溯|回到原点|瞬移|闪回|传送/],
  ['impulse', 'curve', /滑翔|展翅|滑行|glide/i],
  ['trigger', 'free', /松开|放开|松手|不按方向|松键/],
  ['trigger', 'crest', /最高点|顶点|顶峰|到顶|升到最高|波峰/],
  ['trigger', 'beat', /延时|延迟|0\.2\s*秒|稍后|定时|自动触发/],
  ['link', 'fold', /回旋|反向飞|折回|折返(?!蓄)|反弹|折向/],
  ['link', 'loft', /再升|升一段|再拔高|再向上|再升高|上升一|向上飞|三段跳|再抬升/],
  ['link', 'sail', /缓降|飘落|减速下降|慢慢落/],
  ['link', 'lunge', /向前突进|前冲|再冲|再突进|向前冲|冲一段/],
  ['link', 'hold', /悬停|滞空|暂停|停在空中|定在空中/],
]
export function airIntent(s: string, previous?: AirIntent) {
  const inherit = /清空|自由发挥|从头|重新想|放开所有|完全不同/.test(s) ? undefined : previous
  const set = { ...inherit?.set }
  const avoid = new Set(inherit?.avoid || [])
  let pace = inherit?.pace || 'standard'
  for (const part of s
    .replaceAll('要不要', '是否')
    .replaceAll('能不能', '能否')
    .split(
      /[，,。；;、！!\n]|(?=改成|改为|换成|取消|不要|改用|去掉|但是|保留|不许|不喜欢|禁止|只要|不想|不能)/,
    )) {
    if (!part) continue
    const off =
      /不要|去掉|取消|别用|别让|别再|别做|不用|没有|不许|不喜欢|禁止|不想|不能|移除|拿掉|删掉|不再|排除/.test(
        part,
      )
    if (/自由连招|放开连招|连招随机/.test(part)) {
      delete set.link
      delete set.trigger
    }
    const tags = clauses.filter(x => x[2].test(part))
    if (
      (set.impulse || tags.some(x => x[0] === 'impulse' && x[1] !== 'curve')) &&
      /然后滑翔|接滑翔|后滑翔|接着滑翔|时滑翔|再滑翔/.test(part)
    ) {
      const ix = tags.findIndex(x => x[1] === 'curve')
      if (ix !== -1) tags.splice(ix, 1)
      tags.push(['link', 'sail', /滑翔/])
    }
    for (const [field, v] of tags) {
      const k = field + '.' + v
      if (off) {
        if (set[field] === v) delete set[field]
        avoid.add(k)
      } else {
        avoid.delete(k)
        Object.assign(set, { [field]: v })
      }
    }
    if (/简单|容易|新手|宽松|太难|轻松|简单点|降低|容错高/.test(part)) pace = off ? 'hard' : 'easy'
    if (/困难|更难|硬核|挑战性|紧张|难一|太简单|高难度|容错低/.test(part)) pace = off ? 'easy' : 'hard'
    if (/标准|正常难度/.test(part)) pace = 'standard'
  }
  return { set, avoid: [...avoid], pace }
}
export const fixedEdit = (text: string) =>
  /只(?:想|要|需|需要)?(?:改|换|调|把|变|动)|其(?:他|余|它)(?:都|的|部分)?(?:不变|不动|保留|照旧)|别的(?:都)?不(?:变|动)/.test(
    text,
  )
export function airRevision(s: string, previous?: AirIntent, parent?: Wind) {
  if (!parent || !fixedEdit(s)) return airIntent(s, previous)
  const intent = airIntent(s, {
    set: { ...parent.law },
    avoid: previous?.avoid || [],
    pace: previous?.pace || 'standard',
  })
  if (obeyAir(parent.law, intent)) {
    const field: keyof Law | undefined = /蓄(?:能|风)|储风/.test(s)
      ? 'source'
      : /触发|连招时机/.test(s)
        ? 'trigger'
        : /连招效果|后续效果/.test(s)
          ? 'link'
          : /发力方式|空中动作/.test(s)
            ? 'impulse'
            : undefined
    if (field && !airIntent(s).set[field]) {
      delete intent.set[field]
      intent.avoid.push(field + '.' + parent.law[field])
    } else throw Error('没有识别到与原动作不同的条件。可以说「只把触发时机改成松开方向，其他不变」。')
  }
  return intent
}
export const airLabel = (a: AirIntent) => {
  const yes = slots.filter(k => a.set[k]).map(k => (branchNames[k] as Record<string, string>)[a.set[k]!])
  const no = a.avoid.map(v => {
    const [k, key] = v.split('.')
    return '不要' + (branchNames[k as keyof Law] as Record<string, string>)[key]
  })
  return (
    [
      ...yes,
      ...no,
      ...(a.pace === 'standard' ? [] : [a.pace === 'easy' ? '放宽穿环范围' : '收窄穿环范围']),
    ].join('、') || '自由探索空中动作'
  )
}
export const obeyAir = (l: Law, a: AirIntent) =>
  slots.every(k => (!a.set[k] || l[k] === a.set[k]) && !a.avoid.includes(k + '.' + l[k]))
const options = <K extends keyof Law>(k: K) => Object.keys(branchNames[k]) as Law[K][]
export function validateAir(a: AirIntent) {
  if (
    !a ||
    typeof a !== 'object' ||
    Object.keys(a).sort().join(',') !== 'avoid,pace,set' ||
    !['easy', 'standard', 'hard'].includes(a.pace) ||
    !Array.isArray(a.avoid) ||
    a.avoid.length > 20 ||
    !a.set ||
    typeof a.set !== 'object' ||
    Array.isArray(a.set) ||
    Object.keys(a.set).some(k => !slots.includes(k as keyof Law))
  )
    throw Error('无法读取动作约束。')
  const allowed = slots.flatMap(k => options(k).map(s => k + '.' + s))
  if (
    a.avoid.some(x => !allowed.includes(x)) ||
    slots.some(
      k =>
        Object.hasOwn(a.set, k) && (!options(k).includes(a.set[k]!) || a.avoid.includes(k + '.' + a.set[k])),
    )
  )
    throw Error('动作要求冲突。')
}
export function checkAirLab(b: AirLab) {
  if (
    !b ||
    !Number.isInteger(b.seed) ||
    b.seed < 0 ||
    b.seed > 4294967295 ||
    !Number.isInteger(b.generation) ||
    b.generation < 1 ||
    b.generation > 99999 ||
    typeof b.brief !== 'string' ||
    b.brief.length > 1200 ||
    !['manual', 'local', 'joint', 'astra'].includes(b.source) ||
    !Array.isArray(b.options) ||
    !b.options.length ||
    b.options.length > 3
  )
    throw Error('无法读取动作实验。')
  if (b.derived !== undefined && typeof b.derived !== 'boolean') throw Error('关卡编排记录无效。')
  validateAir(b.intent)
  verifyAim(b.aim)
  if (
    ![b.examined, b.passed, b.twins].every(n => Number.isInteger(n) && n >= 0 && n <= 1000) ||
    b.options.length > b.passed ||
    b.passed > b.examined
  )
    throw Error('动作试验数量异常。')
  if (b.parent) checkWind(b.parent)
  if (b.courses !== undefined && b.courses !== 'individual') throw Error('白模编排方式无效。')
  if (b.courses === 'individual' && new Set(b.options.map(trackShape)).size !== b.options.length)
    throw Error('独立白模不能重复使用同一套风环。')
  for (const o of b.options) {
    checkWind(o)
    if (!obeyAir(o.law, b.intent) || (!b.courses && trackShape(o) !== trackShape(b.options[0])))
      throw Error('动作不符合约束，或固定风环被改动。')
  }
  if (new Set(b.options.map(o => structure(o.law))).size !== b.options.length) throw Error('动作实验重复。')
}
function enumeration() {
  const list: Law[] = []
  for (const source of options('source') as Source[])
    for (const impulse of options('impulse') as Impulse[])
      for (const trigger of options('trigger') as Trigger[])
        for (const link of options('link') as Link[]) list.push({ source, impulse, trigger, link })
  return list
}
const population = enumeration()
export const newTracks = (seed: number, intent: AirIntent, gap = 0) => {
  const { random } = picker(seed)
  return exampleTracks.map((r, i): AirRoom => {
    const x = Math.round(random() * 100) - 42
    const dy = Math.round(random() * 23) - 11
    return {
      radius: r.radius + (intent.pace === 'hard' ? -10 : intent.pace === 'easy' ? 9 : 0),
      gates: r.gates.map(([x0, y0], j) => [
        x + x0 + (j ? gap : 0),
        y0 + dy + Math.round(random() * 10) - 5 + (i === 2 ? 4 : 0),
      ]),
    }
  })
}
export function airScore(w: Wind, a: AirIntent) {
  const m = flightStudy(w)
  const target = a.pace === 'easy' ? 17 : a.pace === 'hard' ? 10 : 14
  return (
    12 +
    m.link * 3 +
    Math.min(5, m.adapt * 0.5) -
    Math.abs(m.risk - target) * 1.3 -
    m.noise * 0.55 +
    (m.hasty !== m.adapt ? 2 : 0) -
    m.rooms.filter(x => x.hits < 2).length * 2
  )
}
export const fixedCourse = (s: string) =>
  !/不要(?:再)?(?:固定|共用|共享|用同一)|不(?:用|再)(?:固定|共用|同一)|各自|分别设计|独立白模|不同的白模/.test(
    s,
  ) &&
  /同一(?:组|张|个|套|条)?(?:风环|底图|关卡|地图|航线|白[模膜])|共用(?:一组|一套|一张)?(?:风环|底图|地图|关卡|白[模膜])|固定(?:风环|关卡|地图|白[模膜])|原地图|保留(?:风环|地图|关卡|白[模膜])/.test(
    s,
  )
export function* airSearch(a: AirAsk): Generator<number, AirLab, void> {
  const { seed, brief, generation, intent, parent, exclude = [], external = [] } = a
  validateAir(intent)
  const aim = a.aim ?? aimFor(brief)
  if (aim.length) verifyAim(aim)
  const { random } = picker(seed)
  const origin = parent?.law
  const known = new Set(exclude.map(x => structure(x.law)))
  const ext = new Set(external.map(structure))
  const candidates = population
    .filter(l => obeyAir(l, intent))
    .map(l => ({
      l,
      value:
        random() +
        (origin ? slots.filter(k => origin[k] === l[k]).length * 0.12 : 0) +
        (ext.has(structure(l)) ? 4 : 0) -
        (known.has(structure(l)) ? 5 : 0),
    }))
    .sort((a, b) => b.value - a.value)
  let examined = 0,
    twins = 0
  const pool: { w: Wind; merit: number }[] = []
  const fixed = a.same || fixedCourse(brief)
  const derive =
    !fixed &&
    (a.derive || /反推|专属关卡|跟随动作|根据动作|按动作|量身|重新排|重排|动作编排|定制风环/.test(brief))
  let derived = false
  const tracks = derive
    ? []
    : fixed && parent
      ? [parent.routes]
      : [
          newTracks(seed, intent),
          newTracks(seed + 831, intent, -54),
          exampleTracks.map(r => ({
            ...r,
            radius: r.radius + (intent.pace === 'hard' ? -8 : intent.pace === 'easy' ? 8 : 0),
          })),
        ]
  for (const rooms of tracks) {
    for (const { l } of candidates.slice(0, 30)) {
      checkLaw(l)
      if (known.has(structure(l)) && pool.length && candidates.length > 3) continue
      const w = solveCourse(l, rooms, true, aim.includes('rescue'))
      yield ++examined
      if (!w || exclude.some(o => windID(o) === windID(w))) continue
      const merit = airScore(w, intent) + preference(w, aim) + (ext.has(structure(l)) ? 5 : 0)
      pool.push({ w, merit })
      if (
        aim.length || a.wide
          ? pool.length >= 13 || (pool.length >= 8 && examined >= 23)
          : pool.length >= 8 || (pool.length >= 5 && examined >= 13)
      )
        break
    }
    if (pool.length) break
  }
  // A difficult law can require a course that the reference layouts cannot express.
  // Screen the laws together before fitting a playable course to each finalist.
  if (!(fixed && parent) && (derive || pool.length < Math.min(3, candidates.length))) {
    const order = candidates.map(x => x.l)
    if (derive && parent && obeyAir(parent.law, intent)) order.unshift(parent.law)
    const limit = derive ? 2 : 3
    for (const [j, l] of order.slice(0, limit).entries()) {
      const anchor = composeCourse(l, seed + 367 * j, intent.pace)
      yield ++examined
      if (!anchor || exclude.some(o => windID(o) === windID(anchor))) continue
      const group = [
        {
          w: anchor,
          merit: airScore(anchor, intent) + preference(anchor, aim) + (derive && parent ? 150 : 5),
        },
      ]
      for (const { l: other } of candidates.slice(0, 16)) {
        if (structure(other) === structure(l) || flightDiff(l, other) < 2) continue
        const w = solveCourse(other, anchor.routes, true, aim.includes('rescue'))
        yield ++examined
        if (w && !exclude.some(o => windID(o) === windID(w)))
          group.push({ w, merit: airScore(w, intent) + preference(w, aim) })
        if (group.length >= 6) break
      }
      if (group.length > pool.length) {
        pool.splice(0, pool.length, ...group)
        derived = true
      }
      if (group.length >= 3 || (derive && parent && obeyAir(parent.law, intent))) break
    }
  }
  const passed = pool.length
  const options: Wind[] = []
  const fitted = new Set<string>()
  while (pool.length && options.length < 3) {
    const value = ({ w, merit }: { w: Wind; merit: number }) =>
      merit +
      Math.min(32, ...options.map(s => flightDiff(s.law, w.law))) * 0.52 +
      (options.every(s => s.law.impulse !== w.law.impulse) ? 5 : 0) +
      (options.every(s => s.law.link !== w.law.link) ? 4 : 0)
    pool.sort((a, b) => value(b) - value(a))
    let item = pool.shift()!.w
    if (options.some(o => flightDiff(o.law, item.law) < 2)) {
      twins++
      continue
    }
    if (!fixed) {
      // The exact final layouts and their proved inputs become part of the rule.
      // A selected proposal will therefore keep the same geometry after commission.
      const source = item
      let best: Wind | undefined,
        score = -Infinity
      for (let attempt = 0; attempt < 3; attempt++) {
        const key = (seed + 1009 * options.length + 3251 * attempt) >>> 0
        const route = composeCourse(source.law, key, intent.pace)
        yield ++examined
        if (!route || fitted.has(trackShape(route)) || exclude.some(x => windID(x) === windID(route)))
          continue
        const quality = airScore(route, intent) + preference(route, aim)
        if (quality > score) {
          score = quality
          best = route
        }
        if (!aim.length) break
      }
      // Keep a solved screening layout when this law cannot be fitted. No fake
      // offsets: if a sibling already has it, consider the next candidate.
      item = best || source
      if (fitted.has(trackShape(item))) continue
      fitted.add(trackShape(item))
      if (best) derived = true
    }
    if (options.some(o => o.name === item.name))
      item.name += ' · ' + sources[item.law.source] + (options.length === 2 ? 'Ⅱ' : '')
    options.push(item)
  }
  if (!options.length && a.same)
    throw Error(
      '原风环上没找到符合这项修改、能过三关的新连招。我保留了旧方案。可以去掉「只改」或「固定风环」，让我重新排关。',
    )
  if (!options.length)
    throw Error(
      '没找到符合「' +
        airLabel(intent) +
        '」且连招真正影响通路的三段航线。可以说「放开连招」或「自由发挥，设计风环」。',
    )
  const from = options.filter(w => ext.has(structure(w.law))).length
  return {
    ...(!fixed ? { courses: 'individual' as const } : {}),
    ...(derived ? { derived: true } : {}),
    ...(aim.length ? { aim } : {}),
    brief,
    seed,
    intent,
    generation,
    options,
    ...(parent ? { parent } : {}),
    examined,
    twins,
    passed,
    source: from ? (from === options.length ? 'astra' : 'joint') : 'local',
  }
}
export function inventAir(a: AirAsk): AirLab {
  const g = airSearch(a)
  let q = g.next()
  while (!q.done) q = g.next()
  return q.value
}
export async function generateAir(a: AirAsk, signal?: AbortSignal, progress?: (n: number) => void) {
  const g = airSearch(a)
  let start = performance.now(),
    q = g.next()
  while (!q.done) {
    if (signal?.aborted) throw Error('已停止动作推演。')
    if (performance.now() - start > 14) {
      progress?.(q.value)
      await new Promise(resolve => setTimeout(resolve, 0))
      start = performance.now()
    }
    q = g.next()
  }
  return q.value
}
export function airReport(b: AirLab, created = false, index = 0) {
  const label = 'ABC'[index]
  return (
    '我按「' +
    airLabel(b.intent) +
    '」测试了 ' +
    b.examined +
    ' 个动作与关卡组合，留下 ' +
    b.options.length +
    ' 套。' +
    (b.courses
      ? '各套动作有各自的关卡白模，平行推演时再共用一张图。'
      : b.derived
        ? '我先试飞，再沿真实轨迹编排风环。'
        : '') +
    (created ? '已把 ' + label + ' 接入主线。' : '主线保持原样。') +
    '\n' +
    label +
    ' 的操作是' +
    windText(b.options[index].law).join('，') +
    '。可以按 J 看起跳时机。' +
    explainAim(b.options[index], b.aim, label)
  )
}
export function airChallengers(w: Wind, intent: AirIntent | undefined, seed: number) {
  const a = intent && obeyAir(w.law, intent) ? intent : airIntent('')
  const rows = population.filter(l => obeyAir(l, a) && slots.filter(k => l[k] !== w.law[k]).length === 1)
  const { random } = picker(seed)
  const list = rows.map(l => ({ l, r: random() })).sort((x, y) => x.r - y.r)
  const out: Wind[] = []
  for (const { l } of list) {
    const m = solveCourse(l, w.routes)
    if (!m || flightDiff(l, w.law) < 2) continue
    out.push(m)
    if (out.length >= 5) break
  }
  return out.sort((x, y) => airScore(y, a) - airScore(x, a)).slice(0, 2)
}
