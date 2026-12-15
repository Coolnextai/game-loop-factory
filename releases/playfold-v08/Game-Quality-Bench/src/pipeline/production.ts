import { validateSight, validateReading, type LocalReading } from './bench/sight.ts'
import { type Review, validateReview, failedGates, rubric } from './bench/review.ts'
import { audioFiles } from './bench/audio.ts'
import type { Line } from './line.ts'
import { compareDesigns } from './paired.ts'
import { fingerprint, chapterNames, type Design } from '../tide/design.ts'
import { checkUnit, unitsFor, type Unit } from './units.ts'
import { codeOf } from '../tide/sigil.ts'
import { verified, playerDirection } from './enjoy.ts'
import { coreName, experienceGoal } from './prototype.ts'
import { roomsFor } from './plan.ts'

export type Spec = {
  cue?: number
  focusRoom?: number
  device?: string
  fps?: number
  load?: number
  memory?: number
  budget?: number
  rate?: number
  sample?: number
  independent?: number
  again?: number
}
export type Receipt = {
  people?: number
  understood?: number
  retry?: number
  read?: 'pass' | 'fail'
  stable?: 'pass' | 'fail'
  // 7.2 combined sign-off. New receipts separate art direction and audio.
  quality?: 'pass' | 'fail'
  style?: 'pass' | 'fail'
  sound?: 'pass' | 'fail'
  frame?: number
  load?: number
  memory?: number
  frames?: number
  pixels?: number
  shots?: number
  hours?: number
  rework?: number
  fees?: number
}
export type Book = {
  review?: Review
  local?: LocalReading
  spec?: Spec
  edition?: string
  original?: Receipt
  repeat?: Receipt
  setup?: number
  issued?: number
  registered?: number
  note?: string
}
export type UnitKind = 'original' | 'repeat'
export const checks = { play: '可玩性', visual: '表现力', engine: '工程质量' } as const
export type Dimension = keyof typeof checks
export const representative = (d: Design, book: Book) =>
  roomsFor(d).find(x => x.i === (book.spec?.focusRoom ?? 3)) || roomsFor(d)[0]
// Only explicit targets in the creator's brief are accepted here. A target
// never creates a play count, timing sample, production cost or review.
export function briefSpec(brief: string): Spec | undefined {
  const spec: Spec = {}
  const clauses = brief
    .normalize('NFKC')
    .split(/[。，,;!！\n]/)
    .map(x => x.trim())
    .filter(x => x && !/不设|不限制|不需要|取消|去掉|暂不|实测|实际|测得|记录|[？?]/.test(x))
  const set = (key: Exclude<keyof Spec, 'device'>, n?: number) => {
    if (n === undefined) return
    try {
      checkBook({ spec: { [key]: n } })
      spec[key] = n
    } catch {
      /* leave unrecognised targets empty */
    }
  }
  for (const s of clauses) {
    const target = s
      .match(/(?:目标平台|目标设备|目标机型)(?:设为|改为|为|是|用|[:\s])*\s*([^:，。]{1,60})$/)?.[1]
      ?.trim()
    if (target && !/待定|待确认|未定|什么|多少/.test(target)) spec.device = target
    const read = (re: RegExp) => {
      const m = s.match(re)
      return m ? Number(m[1]) : undefined
    }
    set(
      'cue',
      read(
        /(?:预警轮廓|预警可见度|预警达标率|预警对比度)(?:达标率|至少|最低|不低于|设为|为|[:≥\s])*(\d+(?:\.\d+)?)\s*%/,
      ),
    )
    set(
      'budget',
      read(
        /(?:单件|单关|每关|每个关卡|每个单元|复做)(?:的)?(?:成本)?(?:预算|上限|成本上限)(?:控制在|改为|为|是|设为|不超过|[¥:≤\s])*(\d+(?:\.\d+)?)(?![\d.万千美欧])/,
      ),
    )
    set(
      'rate',
      read(/(?:综合工时单价|工时单价|每小时成本)(?:改为|为|是|设为|[¥:\s])*(\d+(?:\.\d+)?)(?![\d.万千美欧])/),
    )
    set(
      'fps',
      read(
        /(?:最低帧率|目标帧率|最低|至少|稳定|帧率目标)(?:改为|为|是|设为|不低于|[:≥\s])*(\d+)\s*(?:帧|fps|$)/i,
      ),
    )
    set(
      'memory',
      read(/(?:内存预算|内存上限|内存峰值|内存)(?:改为|为|是|设为|不超过|低于|控制在|[:≤\s])*(\d+)\s*MB/i),
    )
    set(
      'load',
      read(/(?:加载上限|加载时间|加载)(?:改为|为|是|设为|不超过|低于|控制在|[:≤\s])*(\d+(?:\.\d+)?)\s*秒/),
    )
    for (const i of [0, 3, 5]) if (s.includes('重点验收') && s.includes(chapterNames[i])) set('focusRoom', i)
  }
  return Object.keys(spec).length ? spec : undefined
}
export function applyPlan(p: Line, manual?: Book) {
  const goal = briefSpec(p.q.brief)
  if (!goal && !manual) return p
  return { ...p, book: { spec: { ...goal, ...manual?.spec }, note: manual?.note } }
}
export function edition(p: Line) {
  const v = p.versions[0]
  if (!v || !p.deliveries.trial || fingerprint(v.d) !== fingerprint(p.d)) return ''
  return (
    'v' +
    v.no +
    '-' +
    fingerprint(p.d) +
    '-' +
    codeOf([p.order.goal, p.order.audience, p.order.focus].join('/'))
  )
}
export function currentBook(p: Line): Book {
  return p.book?.edition && p.book.edition === edition(p)
    ? p.book
    : { spec: p.book?.spec, note: p.book?.note }
}
// Editable project targets, never substituted for a measurement.
export const standard = (book: Book) => ({
  fps: 30,
  load: 3,
  memory: 256,
  sample: 5,
  independent: 80,
  again: 60,
  ...book.spec,
})
export function checkBook(b?: Book) {
  if (b === undefined) return
  const bad = () => {
    throw Error('切片验收记录格式有误。')
  }
  function keys(obj: object, names: string[]) {
    if (
      !obj ||
      typeof obj !== 'object' ||
      Array.isArray(obj) ||
      Object.keys(obj).some(k => !names.includes(k))
    )
      bad()
  }
  function num(x: unknown, min = 0, max = 10000000, int = false) {
    if (x === undefined) return
    if (typeof x !== 'number' || !Number.isFinite(x) || x < min || x > max || (int && !Number.isInteger(x)))
      bad()
  }
  function text(x: unknown, cap: number) {
    if (x !== undefined && (typeof x !== 'string' || x.length > cap)) bad()
  }
  if (b.local !== undefined) validateReading(b.local)
  if (b.review !== undefined) validateReview(b.review, b.edition)
  keys(b, [
    'review',
    'local',
    'spec',
    'edition',
    'original',
    'repeat',
    'setup',
    'issued',
    'registered',
    'note',
  ])
  text(b.edition, 110)
  text(b.note, 320)
  num(b.setup)
  num(b.issued, 1, 1e14, true)
  num(b.registered, 1, 1e14, true)
  if (b.spec !== undefined) {
    const s = b.spec
    keys(s, [
      'cue',
      'fps',
      'load',
      'memory',
      'budget',
      'sample',
      'rate',
      'device',
      'independent',
      'again',
      'focusRoom',
    ])
    if (s.focusRoom !== undefined && ![0, 3, 5].includes(s.focusRoom)) bad()
    text(s.device, 80)
    num(s.cue, 1, 100)
    num(s.fps, 1, 240)
    num(s.load, 0.01, 120)
    num(s.memory, 1, 1e6)
    num(s.budget, 0.01)
    num(s.rate)
    num(s.sample, 1, 10000, true)
    num(s.independent, 1, 100)
    num(s.again, 1, 100)
  }
  for (const r of [b.original, b.repeat])
    if (r !== undefined) {
      keys(r, [
        'people',
        'understood',
        'retry',
        'read',
        'stable',
        'quality',
        'style',
        'sound',
        'frame',
        'load',
        'memory',
        'frames',
        'pixels',
        'shots',
        'hours',
        'rework',
        'fees',
      ])
      num(r.people, 1, 10000, true)
      num(r.understood, 0, r.people ?? 10000, true)
      num(r.retry, 0, r.people ?? 10000, true)
      num(r.frame, 0.001, 120000)
      num(r.load, 0.001, 3600)
      num(r.memory, 0.001, 1e6)
      num(r.frames, 1, 60000, true)
      num(r.pixels, 0, 100)
      num(r.shots, 1, 1000, true)
      num(r.hours)
      num(r.rework)
      num(r.fees)
      for (const k of [r.read, r.stable, r.quality, r.style, r.sound])
        if (k !== undefined && k !== 'pass' && k !== 'fail') bad()
    }
}
export function unitCost(s: Spec, r?: Receipt) {
  if (!r || s.rate === undefined || r.hours === undefined || r.fees === undefined || r.rework === undefined)
    return
  return Math.round(((r.hours + r.rework) * s.rate + r.fees) * 100) / 100
}
export function inspectReceipt(book: Book, key: UnitKind) {
  const spec = standard(book)
  const r = book[key] || {}
  const enough = !!r.people && r.people >= spec.sample
  const willing = enough && r.retry !== undefined ? r.retry * 100 >= r.people! * spec.again : undefined
  const independent =
    enough && r.understood !== undefined ? r.understood * 100 >= r.people! * spec.independent : undefined
  const play = willing === false || independent === false ? false : willing && independent ? true : undefined
  const style = r.style ?? r.quality,
    sound = r.sound ?? r.quality
  const cue =
    spec.cue === undefined ? true : r.pixels !== undefined && r.shots ? r.pixels >= spec.cue : undefined
  const art =
    style === 'fail' || r.read === 'fail' || cue === false ? false : style && r.read && cue ? true : undefined
  const audio = sound ? sound === 'pass' : undefined
  const visual = art === false || audio === false ? false : art && audio ? true : undefined
  const engine =
    r.stable === 'fail' ||
    (r.frame !== undefined && r.frame > 1000 / spec.fps + 0.1) ||
    (r.load !== undefined && r.load > spec.load) ||
    (r.memory !== undefined && r.memory > spec.memory)
      ? false
      : !!spec.device?.trim() && r.stable && r.frame && r.load && r.memory
        ? true
        : undefined
  const amount = unitCost(spec, r)
  const cost = amount === undefined || spec.budget === undefined ? undefined : amount <= spec.budget
  return { play, visual, engine, cost, amount, enough, art, audio, cue, willing, independent }
}
function awaitingChoice(p: Line) {
  const r = p.rounds[0]
  return !!(
    r?.best &&
    r.accepted === undefined &&
    r.from === p.versions[0]?.no &&
    ['human', 'ready'].includes(r.gate)
  )
}
function awaitingDirector(p: Line) {
  return (
    p.q.mode === 'director' &&
    (!p.sign.includes('mix') || !p.sign.includes(p.order.workflow === 'staged' ? 'trial' : 'box'))
  )
}
export function verifyUnits(p: Line) {
  if (
    !edition(p) ||
    p.job ||
    p.issue ||
    p.paused ||
    awaitingChoice(p) ||
    awaitingDirector(p) ||
    p.deliveries.rsi?.stamp !== fingerprint(p.d)
  )
    return
  return unitsFor(p.d)
}
export function productionReport(p: Line) {
  const book = currentBook(p)
  const matched = verifyUnits(p)
  const { base, units, checked } = matched || {
    units: [],
    base: edition(p) ? checkUnit(p.d) : undefined,
    checked: 0,
  }
  const unit = units[0]
  const original = inspectReceipt(book, 'original'),
    repeat = inspectReceipt(book, 'repeat')
  const now = fingerprint(p.d)
  const ballots = verified(p)
  const human = ballots.filter(r => r.a === now || r.b === now).length
  const notes = p.observed.filter(r => fingerprint(r.d) === now).length
  const result = (
    k: 'play' | 'visual' | 'engine' | 'cost' | 'art' | 'audio' | 'cue' | 'willing' | 'independent',
  ) => (original[k] === false || repeat[k] === false ? false : original[k] && repeat[k] ? true : undefined)
  const audioTest = audioFiles(p.d, p.media)
  const missingCues = [base, unit?.test].some(x => x && (!x.audio.events || x.audio.routed < x.audio.events))
  const audio = missingCues || audioTest.problems.length ? false : result('audio')
  const opposing = playerDirection(ballots, p.d).preferred
  const prefersEarlier = p.versions.slice(1).some(v => opposing.includes(fingerprint(v.d)))
  const audit = matched && p.versions.length > 1 ? compareDesigns(p.versions.at(-1)!.d, p.d) : undefined
  const broken = !!((base && !base.ok) || (audit && (!audit.after.clears || audit.lost)))
  const failures = failedGates(book.review)
  const play = broken || prefersEarlier || failures.includes('g2') ? false : result('play'),
    visual = audio === false ? false : result('visual'),
    engine = failures.some(k => k === 'g1' || k === 'g3') ? false : result('engine'),
    cost = result('cost')
  const misses: string[] = []
  for (const [id, name] of rubric.gates)
    if (failures.includes(id.toLowerCase())) misses.push('人工评审 ' + id + ' 未通过，请复测「' + name + '」')
  if (!p.deliveries.mix) misses.push('先确认核心玩法')
  if (!base) misses.push('尚未完成当前版本的实机复测')
  else if (matched && !unit) misses.push('复做未能保持相同难度与通路，回到关卡设计')
  if (p.job || p.paused || p.issue) misses.push('本轮制作尚未结束')
  if (awaitingDirector(p)) misses.push('等待导演确认')
  if (awaitingChoice(p)) misses.push('有候选版本待选')
  if (!p.deliveries.rsi || p.deliveries.rsi.stamp !== now) misses.push('先在本版完成内容与体验复验')
  if (prefersEarlier) misses.push('真人同组盲测支持旧版，先复查乐趣与加玩差异')
  if (broken)
    misses.push(
      audit?.lost
        ? '固定回归有 ' + audit.lost + ' 局从通关变为失败，回到关卡复查'
        : '回放或主线通路未通过，先修复实机',
    )
  if (result('play') === false) misses.push('回到原型，调整选择和重试节奏')
  if (audio === false) misses.push(audioTest.problems[0] || '检查关键音效、配音与配乐')
  if (result('cue') !== true)
    misses.push(result('cue') === false ? '实机预警轮廓低于项目标准，优化提示' : '在首作与复做中采样实机预警')
  if (result('art') === false && result('cue') !== false) misses.push('回到美术、动画与界面，检查信息遮挡')
  if (engine === false) misses.push('回到程序和技术美术，优化后重新合成')
  if (cost === false) misses.push('超出单件预算，收缩切片范围或调整规格')
  if (play === undefined) misses.push('补充首作与复做的独立试玩记录')
  if (visual === undefined) misses.push('核对视听品质和提示清晰度')
  if (engine === undefined) misses.push('补充目标设备实测')
  if (cost === undefined || book.setup === undefined) misses.push('补充预算、工时和模型费用')
  const ready = !misses.length
  return {
    book,
    base,
    unit,
    checked,
    matched: !!matched,
    original,
    repeat,
    human,
    notes,
    audioTest,
    audit,
    broken,
    failures,
    prefersEarlier,
    willing: result('willing'),
    independent: result('independent'),
    art: result('art'),
    audio,
    play,
    visual,
    engine,
    cost,
    misses,
    ready,
    issued: ready && !!book.issued,
  }
}
export function saveBook(p: Line, input: Book) {
  if (p.job) throw Error('请在本轮制作完成后保存验收记录。')
  if (input.edition && input.edition !== edition(p)) throw Error('切片版本已变化，请重新打开验收记录。')
  if (!edition(p) && (input.original || input.repeat || input.setup !== undefined))
    throw Error('请先完成切片，再写入实测。')
  const previous = currentBook(p)
  const book: Book = { ...input, edition: edition(p), issued: undefined, registered: previous.registered }
  // Editing costs and device readings must not clear a separately saved review.
  if (previous.review && !book.review) book.review = previous.review
  checkBook(book)
  if (book.local) {
    if (!edition(p) || book.local.id !== fingerprint(p.d)) throw Error('本机样本与当前版本不匹配。')
    if (book.local.sight) validateSight(book.local.sight, p.d)
  }
  if ((book.repeat || book.setup !== undefined) && !verifyUnits(p)?.units.length) {
    if (JSON.stringify(book.repeat) !== JSON.stringify(previous.repeat) || book.setup !== previous.setup)
      throw Error('请在本版完成内容与体验进化，再核对复做。')
  }
  const changedDevice = previous.spec?.device?.trim() !== book.spec?.device?.trim()
  if (changedDevice && book.local?.warm)
    book.local = book.local.sight ? { id: book.local.id, sight: book.local.sight } : undefined
  const changedStandard = previous.note?.trim() !== book.note?.trim()
  const changedRoom = representative(p.d, previous).i !== representative(p.d, book).i
  for (const key of ['original', 'repeat'] as const) {
    const old = previous[key],
      receipt = book[key]
    if (!old || !receipt) continue
    // A different device or a different art direction needs its own measurements.
    const copy = { ...receipt }
    if (changedDevice)
      for (const k of ['stable', 'frame', 'frames', 'load', 'memory'] as const) delete copy[k]
    if (changedStandard || changedRoom)
      for (const k of ['read', 'quality', 'style', 'sound'] as const) delete copy[k]
    if (changedRoom) for (const k of ['people', 'understood', 'retry'] as const) delete copy[k]
    book[key] = copy
  }
  return { ...p, book }
}
export function issueProduction(p: Line, now = Date.now()): Line {
  const report = productionReport(p)
  if (!report.ready) throw Error(report.misses[0])
  if (report.issued) return p
  return { ...p, book: { ...report.book, edition: edition(p), issued: now } }
}
export function productionText(p: Line) {
  const report = productionReport(p)
  const summary = report.issued
    ? '已进入本地生产。'
    : report.ready
      ? '两份切片已按项目标准验收，可以进入生产。'
      : '暂缓正式生产。'
  const unit = report.unit
  return (
    summary +
    (unit ? '已复做一份新布局，脚本通过 ' + unit.test.wins + '/' + unit.test.attempts + '。' : '') +
    (report.misses.length ? '下一步，' + report.misses.slice(0, 2).join('，') + '。' : '') +
    (report.repeat.amount === undefined ? '' : '复做单件 ¥' + report.repeat.amount + '。')
  )
}
export function unitCode(d: Design, u: Unit) {
  return fingerprint(d) + '/' + u.index + '/' + fingerprint(u.d)
}
export function manifest(p: Line) {
  const r = productionReport(p)
  return {
    format: 'playfold-slice-1',
    title: p.q.title,
    edition: edition(p),
    goal: experienceGoal(p),
    core: coreName(p),
    representative: representative(p.d, r.book),
    steps: roomsFor(p.d).filter(x => [0, 3, 5].includes(x.i)),
    decision: r.issued ? '本地生产' : r.ready ? '可进入生产' : '待验证',
    missing: r.misses,
    standards: standard(r.book),
    evidence: r.book,
    blindRecords: r.human,
    manualSessions: r.notes,
    method:
      '同组 3 个场景种子和 6 种脚本。变体通过整段回放和单键检查，脚本通关数不下降，平均用时变化不超过 25%。有探索测试时，允许最多减少 2 次成功。设备与工时按项目记录核算。玩家乐趣需真人验证。',
    paired: r.base
      ? {
          method:
            '独立复验，每份使用同组 6 个种子和 7 种策略，比较变化较大的样本。单键测试另计。受击与难度需结合设计意图解读。',
          firstVersion: p.versions.at(-1)?.no,
          currentVersion: p.versions[0]?.no,
          original: p.versions.length > 1 ? compareDesigns(p.versions.at(-1)!.d, p.d) : undefined,
          repeat: r.unit ? compareDesigns(p.d, r.unit.d) : undefined,
        }
      : undefined,
    original: r.base,
    replica: r.unit ? { ...r.unit, key: unitCode(p.d, r.unit) } : undefined,
    checked: r.checked,
    costs: { initial: r.original.amount, repeat: r.repeat.amount, setup: r.book.setup },
    recent: r.issued ? unitsFor(p.d, 3).units.slice(1) : undefined,
  }
}
