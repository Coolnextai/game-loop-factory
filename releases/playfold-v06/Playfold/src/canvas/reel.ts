import { type Spec, sameRules } from '../bell/rules.ts'
import {
  type Game,
  start,
  tick,
  LEFT,
  RIGHT,
  JUMP,
  CAST,
  DASH,
  DOWN,
  STILL,
  ONE,
  TWO,
  RETRY,
  clock,
  needed,
  openGate,
  onBeat,
} from '../bell/game.ts'
import { type Session, unpack, verifyTake, revisit } from '../bell/session.ts'
import { incident, errors, placeName } from '../bell/incident.ts'
import { attempt, playerNames, type Style } from '../bell/pilot.ts'
import { testSeed, controlStart, type Review } from '../bell/review.ts'

export const keyLabels = (input: number) =>
  [
    [LEFT, '←'],
    [RIGHT, '→'],
    [JUMP, '空格'],
    [CAST, 'K'],
    [DASH, 'J'],
    [STILL, 'L'],
    [DOWN, '↓'],
    [ONE, '1'],
    [TWO, '2'],
    [RETRY, 'R'],
  ]
    .filter(item => input & Number(item[0]))
    .map(item => String(item[1]))
    .join(' + ') || '—'
export function tape(s: Spec, seed: number, inputs: number[], hard = false) {
  const frames: Game[] = []
  const save = start(s, seed, hard)
  const skip = 150
  const chapters: number[] = []
  for (let i = 0; i <= inputs.length; i++) {
    if (i % skip === 0) frames.push(structuredClone(save))
    if (chapters[save.stage] === undefined) chapters[save.stage] = i
    if (i < inputs.length) tick(save, inputs[i])
  }
  let cache = structuredClone(frames[0]),
    pos = 0
  function read(to: number) {
    const n = Math.min(inputs.length, Math.max(0, Math.round(to)))
    if (n < pos || n - pos > skip) {
      pos = Math.floor(n / skip) * skip
      cache = structuredClone(frames[pos / skip])
    }
    while (pos < n) tick(cache, inputs[pos++])
    return { ...cache }
  }
  return { inputs, seed, hard, chapters, read, save }
}
export function mismatch(a: Game, b: Game) {
  if (a.stage !== b.stage || a.phase !== b.phase) return '所处段落'
  if (a.step !== b.step) return '鸣铃进度'
  if (a.fire !== b.fire || a.hits !== b.hits) return '心火与受击'
  if (a.falls !== b.falls) return '跌落'
  if (a.waves.length !== b.waves.length) return '潮声预警'
  if (!!a.echo !== !!b.echo) return '分身状态'
  if (Math.abs(a.x - b.x) > 1 || Math.abs(a.y - b.y) > 1) return '落点位置'
  if (a.wrong !== b.wrong) return '收弦反馈'
  if (a.harmony !== b.harmony) return '共鸣积累'
  return ''
}
export function explain(g: Game) {
  if (g.phase === 'won') return '抵达终点'
  if (g.phase === 'route') return '选择路线'
  if (g.phase === 'gift') return '选择能力'
  if (g.phase === 'fallen') return '心火耗尽'
  const last = g.marks.at(-1)
  if (last && g.t - last.t < 44) {
    if (last.kind === 'wait') return '未合拍 · 分身仍在'
    if (last.kind === 'warn') return '收弦方式不匹配'
    if (last.kind === 'good') return '成功鸣铃 · ' + (g.last === 'back' ? '回到起点' : '留在前方')
    if (last.kind === 'fall') return '跌落 · 重找落点'
    if (last.kind === 'hurt') return '触碰潮声'
  }
  if (openGate(g)) return '风门已开'
  if (g.echo && !onBeat(g)) return '等待合拍'
  return needed(g) === 'back'
    ? '蓝铃 · 必须回身'
    : needed(g) === 'forward'
      ? '金铃 · 必须拨弦'
      : '白铃 · 落点可选'
}
type Recording = {
  source: number
  key: number
  hard: boolean
  inputs: number[]
  note?: string
  focus?: number
}
export function compatible(review: Review, s: Session) {
  return (
    s.frames >= 1 && !s.assisted && review.candidates.some(c => sameRules(c.spec, s.spec)) && verifyTake(s)
  )
}
function recording(review: Review, value: string, sessions: Session[]): Recording {
  const lanes = review.candidates
  const [driver, id] = value.split('-')
  const at = driver === 'local' ? sessions.findIndex(s => s.hash === id && !s.assisted) : Number(id),
    session = sessions[at]
  if (driver === 'local' && session && compatible(review, session)) {
    const source = lanes.findIndex(c => sameRules(c.spec, session.spec))
    const slip = incident(revisit(session))
    return {
      source,
      key: session.seed,
      hard: session.hard,
      inputs: unpack(session.inputs),
      focus: slip?.from,
      note:
        '本机手动输入 ' +
        (at + 1) +
        (session.hard ? ' · 逆潮' : '') +
        (slip ? ' · ' + placeName(session.spec, slip) + ' · ' + errors[slip.kind][0] : ''),
    }
  }
  // Replay the actual won holdout in a control group instead of a fresh look-alike demonstration.
  const restriction = driver === 'backless' ? 'noBack' : driver === 'castless' ? 'noCast' : undefined
  if (restriction && lanes[at]) {
    const c = lanes[at]
    for (let i = 0; i < c.hold.controlCount && i < 3; i++) {
      const seed = testSeed(review.seed, i + controlStart, true)
      const run = attempt(c.spec, seed, restriction, { record: true })
      if (run.result.won && c.hold[restriction] > 0) {
        return {
          source: at,
          key: seed,
          hard: false,
          inputs: run.trace,
          note: '复验 ' + 'ABC'[at] + ' 案 · ' + playerNames[restriction] + '也能通关 · 种子 ' + seed,
        }
      }
    }
    return recording(review, 'hold-' + at, sessions)
  }
  if ((driver === 'hold' || driver === 'train') && lanes[at]) {
    const { spec } = lanes[at]
    const sample = lanes[at][driver].example
    if (sample) {
      // Recover the exact controller trace; reject incompatible historical captures.
      const run = attempt(spec, sample.seed, sample.style, { record: true })
      if (
        !run.result.won &&
        run.result.frames === sample.frames &&
        run.result.stage === sample.stage &&
        run.step === sample.line &&
        run.result.route === sample.route
      ) {
        return {
          source: at,
          key: sample.seed,
          hard: false,
          inputs: run.trace,
          focus: sample.error?.from ?? Math.max(0, sample.frames - 180),
          note:
            (driver === 'hold' ? '独立复验' : '初筛') +
            ' · ' +
            playerNames[sample.style] +
            '脚本 · 种子 ' +
            sample.seed +
            (sample.error
              ? ' · ' + placeName(spec, sample.error) + ' · ' + errors[sample.error.kind][0]
              : ''),
        }
      }
    }
  }
  const master = lanes.findIndex(x => x.spec.voice === 'free')
  const source = (driver === 'noBack' || driver === 'noCast') && master >= 0 ? master : 0
  const ref = lanes[source]
  const kind: Style = driver === 'novice' || driver === 'noBack' || driver === 'noCast' ? driver : 'guide'
  const key =
    driver === 'canal'
      ? (ref.hold.proof?.canal.seed ?? 12)
      : kind === 'guide'
        ? (ref.hold.proof?.seed ?? 7)
        : review.seed
  const note =
    driver === 'local' || driver === 'hold' || driver === 'train'
      ? '无法匹配原记录，已切回路线输入'
      : undefined
  return { source, key, inputs: attempt(ref.spec, key, kind, { record: true }).trace, hard: false, note }
}
export function projectReel(review: Review, common: boolean, driver = 'guide', sessions: Session[] = []) {
  const lanes = review.candidates
  const {
    source,
    key,
    hard,
    inputs: shared,
    note,
    focus,
  } = recording(review, common ? driver : 'guide', sessions)
  const list = lanes.map((c, i) => {
    const seed = common ? key : (c.hold.proof?.seed ?? key)
    const inputs = common ? shared : attempt(c.spec, seed, 'guide', { record: true }).trace
    return { ...tape(c.spec, seed, inputs, common && hard), candidate: c, letter: 'ABC'[i] }
  })
  const total = Math.max(...list.map(v => v.inputs.length))
  const marks: { at: number; label: string }[] = []
  if (common) {
    const games = lanes.map(c => start(c.spec, key, hard))
    let was = ''
    for (let i = 0; i < total; i++) {
      for (const g of games) tick(g, shared[i] || 0)
      const reason = games.map(g => mismatch(games[0], g)).find(r => r)
      if (reason && reason !== was && (!marks.length || i - marks.at(-1)!.at > 45)) {
        marks.push({ at: i + 1, label: reason })
      }
      was = reason || ''
    }
  }
  const first = marks[0]
  return {
    source,
    list,
    total,
    marks,
    first,
    note,
    focus,
    caption: first ? clock(first.at) + ' · ' + first.label : '本串按键未出现可观测分歧',
  }
}
