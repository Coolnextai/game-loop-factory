import { type Design, type Axis, axisList, checkDesign, fingerprint, doubleShore } from './design.ts'
import { type Game, maxTime, LEFT, RIGHT, F, J, K, L, JUMP } from './world.ts'
import { replay, hash, actors, input, control, drive, nextEntry } from './pilot.ts'
import { observeChange } from './exposure.ts'
import { blindBoard } from './duel.ts'
import { create, tick, lastRoom } from './world.ts'

export type TestPair = { a: Design; b: Design }
export type PickSide = 'a' | 'b' | 'tie'
export type Ratings = Partial<Record<Axis, PickSide>>
export const questions: Record<Axis, string> = {
  depth: '哪一版更值得练习不同的过关方法？',
  loop: '哪一版让你更想为下次行动攒资源？',
  content: '哪一版的角色和选择更让你在意？',
  art: '哪一版更容易看清目标和危险？',
  level: '哪一版的路线更值得探索？',
}
export const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_~'
// A voyage cast occupies a frame by itself. Legacy traces keep all 64 old masks.
export const validTrace = (d: Design, keys: string) =>
  (d?.voyage?.weave ? /^[A-Za-z0-9_~-]+$/ : /^[A-Za-z0-9_-]+$/).test(keys)
export const encode = (keys: number[]) => keys.map(n => alphabet[n]).join('')
export const decode = (s: string) => Array.from(s, k => alphabet.indexOf(k))
export const surveySeed = 59
export type Run = { rule: string; keys: string; end: string }
export type Again = { side: 'skip' } | { side: 'a' | 'b'; run: Run }
export type Experience = {
  done: number
  actions: number
  attempts: number
  undo: number
  resets: number
  frames: number
}
export type Extra = { side: 'skip' } | { side: 'a' | 'b'; summary: Summary }
export const impressions = { want: '还想继续', fine: '可以停下', stop: '想早点结束' } as const
export const motives = {
  craft: '掌握技巧',
  rescue: '失误能补救',
  freedom: '选择和探索',
  clear: '操作与反馈',
  pace: '节奏和难度',
  story: '角色和故事',
  same: '没感觉到区别',
} as const
export type Impression = keyof typeof impressions
export type Motive = keyof typeof motives
export type Sheet = {
  motive?: Motive
  impressions?: [Impression | null, Impression | null]
  enjoy?: PickSide
  again?: Again
  format: 'playfold-tide-pair-1'
  runs: [Run, Run]
  choice: PickSide
  ratings: Ratings
}
export type Summary = {
  impression?: Impression
  exposed?: boolean
  board?: Experience
  flight?: { done: number; assists: number; casts: number; combos: number; resets: number; frames: number }
  key: string
  frames: number
  rooms: number
  won: boolean
  decisions: number
  damage: number
}
export type Review = {
  motive?: Motive
  enjoy?: PickSide
  again?: Extra
  a: string
  b: string
  reversed: boolean
  choice: PickSide
  ratings: Ratings
  first: Summary
  second: Summary
}
export function checkPair(x: TestPair) {
  checkDesign(x.a)
  checkDesign(x.b)
  if (fingerprint(x.a) === fingerprint(x.b)) throw Error('要选两份不同的设计。')
}
export const isReturnTrial = ({ a, b }: TestPair) =>
  doubleShore(a) !== doubleShore(b) &&
  [a.crossing, b.crossing].includes('fork') &&
  fingerprint({ ...a, crossing: b.crossing }) === fingerprint(b)
const trialSeed = surveySeed + 601
export function targetedTrial(g: Game) {
  return g.seed === trialSeed && !!g.d.voyage && g.lap >= 0 && g.lap < 26
}
export function testStart(d: Design, again = false, extra = false, other?: Design) {
  if (extra) return { seed: surveySeed + 313, entry: {} }
  if (!again) {
    const board = blindBoard(d.voyage, other?.voyage)
    if (board && (board.lap || board.phase))
      return { seed: trialSeed, entry: { room: [0, 3, lastRoom][board.phase], lap: board.lap } }
    return { seed: surveySeed, entry: {} }
  }
  const { game } = drive(d, surveySeed, 'keeper')
  const entry = nextEntry(game, 'keeper')
  if (!entry || !game.port) throw Error('未能从星落港通关，无法建立再战存档。')
  return { seed: surveySeed + 97, entry }
}
export function eligibility(g: Game, keys: number[], extra = false) {
  const targeted = !extra && targetedTrial(g)
  if (
    g.lap &&
    !targeted &&
    (g.lap !== 1 || g.seed !== surveySeed + 97 || !g.saved || g.port || g.stage.i !== 5)
  )
    return '本组要体验两岸差异。救下阿璃，选择回音栈道，进入鲸眠之门后可交卷。若已错过，请重开。'
  if (
    g.t !== keys.length ||
    g.solo ||
    (!g.lap && !targeted && g.seed !== surveySeed + (extra ? 313 : 0)) ||
    g.t > maxTime ||
    g.t < 300
  )
    return '每版至少手动试玩 5 秒。'
  if (g.d.sigil && !g.sigils.length) {
    const used = (bit: number) => keys.some((k, i) => k & ~(keys[i - 1] || 0) & bit)
    if (!used(J) || !used(K) || (g.board?.attempts || 0) < 4)
      return '请至少行动四次，并试试 J 和 K 两项星术。解不开也可以交卷。'
  }
  if (g.d.wind && !g.flights.length && (g.flight?.wing.casts || 0) < 1)
    return '试一次空中发力。在地面起跳，蓄风后在空中再按空格。'
  if (g.d.voyage && !g.passages.length) {
    const moves = keys.filter((k, i) => k & ~(keys[i - 1] || 0) & (LEFT | RIGHT | J | K | F))
    if (moves.length < 3 || !keys.some(k => k & (K | F)))
      return '完成首段航线，或至少操舵三次并试一次 K 变轨。'
  }
  const moving = keys.some(k => k & (LEFT | RIGHT)) || !!g.sigils.length || !!g.passages.length
  const action = keys.filter((k, i) => k & ~(keys[i - 1] || 0) & (J | K | L | JUMP | F))
  if (
    !moving ||
    (!action.length && !g.passages.length) ||
    !g.logs.some(x => ['chain', 'pick', 'skill', 'clear', 'save', 'miss', 'guard'].includes(x.kind))
  )
    return '先移动并试一次该关的动作。'
  return ''
}
export function testRun(g: Game, keys: number[]): Run {
  const msg = eligibility(g, keys, g.seed === surveySeed + 313)
  if (msg) throw Error(msg)
  return { rule: fingerprint(g.d), keys: encode(keys), end: hash(g) }
}
export function availableRating(a: Summary, b: Summary, k: Axis) {
  const through = Math.min(a.rooms, b.rooms)
  if (k === 'loop') return through >= 3
  if (k === 'content') return through >= 2 && (a.decisions > 0 || b.decisions > 0)
  if (k === 'depth')
    return (
      through >= 1 ||
      !!(a.flight?.casts && b.flight?.casts) ||
      !!(a.board && b.board && a.board.attempts >= 4 && b.board.attempts >= 4)
    )
  return true
}
function shortHash(data: string) {
  let a = 23771,
    b = 47213
  for (let i = 0; i < data.length; i++) {
    const c = data.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193)
    b = Math.imul(b + c, 0x811c9dc5)
  }
  return (a >>> 0).toString(36) + '-' + (b >>> 0).toString(36)
}
const normalized = (s: string) => s.replace(/^0+|0+$/g, '')
export function summarize(g: Game, r: Run, trim = false): Summary {
  const board: Experience = {
    done: g.sigils.length,
    actions: g.board?.path.length || 0,
    attempts: g.board?.attempts || 0,
    undo: g.board?.undo || 0,
    resets: g.board?.resets || 0,
    frames: g.board ? g.t - g.board.born : 0,
  }
  for (const o of g.sigils) {
    board.actions += o.path.length
    board.attempts += o.attempts
    board.undo += o.undo
    board.resets += o.resets
    board.frames += o.elapsed
  }
  const flight = {
    done: g.flights.length,
    assists: 0,
    casts: g.flight?.wing.casts || 0,
    combos: g.flight?.wing.combos || 0,
    resets: g.flight?.resets || 0,
    frames: g.flight?.elapsed || 0,
  }
  for (const r of g.flights) {
    flight.casts += r.casts
    flight.combos += r.combos
    flight.frames += r.frames
    flight.resets += r.resets
    flight.assists += Number(r.assisted)
  }
  return {
    ...(g.d.wind ? { flight } : {}),
    ...(g.d.sigil ? { board } : {}),
    key: shortHash(
      r.rule +
        '#' +
        (trim || g.d.sigil || g.d.wind || g.d.voyage ? normalized(r.keys) : r.end + '#' + r.keys),
    ),
    frames: g.t,
    rooms: g.closed.length,
    won: g.screen === 'won',
    decisions: g.logs.filter(x => x.kind === 'choice').length,
    damage: g.damage,
  }
}
const valid = (k: unknown) => k === 'a' || k === 'b' || k === 'tie'
const flip = (k: PickSide): PickSide => (k === 'a' ? 'b' : k === 'b' ? 'a' : 'tie')
const exactly = (x: object, keys: string[]) =>
  !!x &&
  typeof x === 'object' &&
  !Array.isArray(x) &&
  Object.keys(x).length === keys.length &&
  keys.every(k => Object.hasOwn(x, k))
function validateRatings(x: Ratings, a: Summary, b: Summary) {
  if (
    !x ||
    typeof x !== 'object' ||
    Array.isArray(x) ||
    Object.keys(x).some(k => !axisList.some(s => k === s && valid(x[s]) && availableRating(a, b, s)))
  )
    throw Error('部分问题没有足够的试玩经历或选项无效。')
}
const validMotive = (x: unknown) => typeof x === 'string' && Object.hasOwn(motives, x)
const validImpression = (x: unknown) => typeof x === 'string' && Object.hasOwn(impressions, x)
function stats(d: Design, r: Run, again: boolean, extra = false, other?: Design, modern = false): Summary {
  if (
    !exactly(r, ['rule', 'keys', 'end']) ||
    r.rule !== fingerprint(d) ||
    typeof r.keys !== 'string' ||
    r.keys.length < 300 ||
    r.keys.length > maxTime ||
    !validTrace(d, r.keys)
  )
    throw Error('答卷与这两版不匹配。')
  const keys = decode(r.keys)
  const { seed, entry } = testStart(d, again, extra, other)
  const g = replay(d, seed, keys, entry)
  if (hash(g) !== r.end || eligibility(g, keys, extra)) throw Error('按键记录无法复现本次试玩。')
  // Reject an exact built-in script. This does not establish the identity of the player.
  for (const mode of actors) {
    const pilot = control(mode, seed)
    const run = create(d, seed, entry)
    // A matching prefix alone is not enough. Compare the entire recorded run.
    if (
      keys.every(mask => {
        if (mask !== input(run, pilot)) return false
        tick(run, mask)
        return true
      })
    )
      throw Error('与内置脚本完全相同的操作不计入盲测。')
  }
  const summary = summarize(g, r, modern)
  if (other)
    summary.exposed = observeChange(d, other, keys, seed, entry, again ? testStart(other, true).entry : entry)
  return summary
}
export function readSheet(pair: TestPair, raw: unknown): Review {
  checkPair(pair)
  const x = raw as Sheet
  if (
    !exactly(x, [
      'format',
      'runs',
      'choice',
      'ratings',
      ...(x?.motive !== undefined ? ['motive'] : []),
      ...(x?.impressions !== undefined ? ['impressions'] : []),
      ...(x?.enjoy !== undefined ? ['enjoy'] : []),
      ...(x?.again !== undefined ? ['again'] : []),
    ]) ||
    (x.enjoy !== undefined && !valid(x.enjoy)) ||
    (x.motive !== undefined && !validMotive(x.motive)) ||
    (x.impressions !== undefined &&
      (!Array.isArray(x.impressions) ||
        x.impressions.length !== 2 ||
        !x.impressions.every(k => k === null || validImpression(k)))) ||
    x.format !== 'playfold-tide-pair-1' ||
    !Array.isArray(x.runs) ||
    x.runs.length !== 2 ||
    !valid(x.choice)
  )
    throw Error('请导入归潮双版盲测的答卷文件。')
  const a = fingerprint(pair.a),
    b = fingerprint(pair.b)
  const reversed = x.runs[0]?.rule === b
  const again = isReturnTrial(pair)
  const modern =
    x.enjoy !== undefined || x.again !== undefined || x.impressions !== undefined || x.motive !== undefined
  const first = stats(pair.a, x.runs[reversed ? 1 : 0], again, false, pair.b, modern)
  const second = stats(pair.b, x.runs[reversed ? 0 : 1], again, false, pair.a, modern)
  validateRatings(x.ratings, first, second)
  const ratings: Ratings = {}
  for (const k of axisList) {
    const selection = x.ratings[k]
    if (selection) ratings[k] = reversed ? flip(selection) : selection
  }
  const review: Review = {
    a,
    b,
    first,
    second,
    ratings,
    reversed,
    choice: reversed ? flip(x.choice) : x.choice,
  }
  if (x.motive) review.motive = x.motive
  const left = x.impressions?.[reversed ? 1 : 0],
    right = x.impressions?.[reversed ? 0 : 1]
  if (left) first.impression = left
  if (right) second.impression = right
  if (x.enjoy) review.enjoy = reversed ? flip(x.enjoy) : x.enjoy
  if (x.again !== undefined) {
    if (x.again?.side === 'skip' && exactly(x.again, ['side'])) review.again = { side: 'skip' }
    else if ((x.again?.side === 'a' || x.again?.side === 'b') && exactly(x.again, ['side', 'run'])) {
      const side = reversed ? (x.again.side === 'a' ? 'b' : 'a') : x.again.side
      const raw = x.again.run?.keys
      if (typeof raw !== 'string' || raw.length > maxTime) throw Error('加玩记录无效。')
      if (x.runs.some(k => normalized(k.keys) === normalized(raw))) throw Error('加玩记录与前两次重复。')
      review.again = { side, summary: stats(pair[side], x.again.run, false, true, undefined, true) }
    } else throw Error('加玩记录无效。')
  }
  return review
}
export function checkReview(r: Review) {
  function validSummary(n: Summary) {
    return (
      exactly(n, [
        'key',
        'frames',
        'rooms',
        'won',
        'decisions',
        'damage',
        ...(n?.impression !== undefined ? ['impression'] : []),
        ...(n?.board ? ['board'] : []),
        ...(n?.flight ? ['flight'] : []),
        ...(n?.exposed !== undefined ? ['exposed'] : []),
      ]) &&
      (n.impression === undefined || validImpression(n.impression)) &&
      (n.exposed === undefined || typeof n.exposed === 'boolean') &&
      (!n.flight ||
        (exactly(n.flight, ['done', 'assists', 'casts', 'combos', 'resets', 'frames']) &&
          Object.values(n.flight).every(v => Number.isInteger(v) && v >= 0 && v <= n.frames) &&
          n.flight.done <= 3 &&
          n.flight.assists <= n.flight.done &&
          n.flight.combos <= n.flight.casts &&
          n.flight.frames >= n.flight.casts)) &&
      (!n.board ||
        (exactly(n.board, ['done', 'actions', 'attempts', 'undo', 'resets', 'frames']) &&
          Object.values(n.board).every(v => Number.isInteger(v) && v >= 0 && v <= n.frames) &&
          n.board.done <= 3 &&
          n.board.actions <= n.board.attempts &&
          n.board.frames >= n.board.attempts)) &&
      typeof n.key === 'string' &&
      /^[a-z0-9]{1,9}-[a-z0-9]{1,9}$/.test(n.key) &&
      [n.frames, n.rooms, n.decisions, n.damage].every(v => Number.isSafeInteger(v) && v >= 0) &&
      n.frames >= 300 &&
      n.frames <= maxTime &&
      n.rooms <= 7 &&
      n.decisions <= 7 &&
      n.damage <= maxTime &&
      typeof n.won === 'boolean'
    )
  }
  if (
    !exactly(r, [
      'a',
      'b',
      'reversed',
      'choice',
      'ratings',
      'first',
      'second',
      ...(r?.motive !== undefined ? ['motive'] : []),
      ...(r?.enjoy !== undefined ? ['enjoy'] : []),
      ...(r?.again !== undefined ? ['again'] : []),
    ]) ||
    (r.motive !== undefined && !validMotive(r.motive)) ||
    (r.enjoy !== undefined && !valid(r.enjoy)) ||
    (r.again !== undefined &&
      !(
        (r.again?.side === 'skip' && exactly(r.again, ['side'])) ||
        ((r.again?.side === 'a' || r.again?.side === 'b') &&
          exactly(r.again, ['side', 'summary']) &&
          validSummary(r.again.summary))
      )) ||
    !validSummary(r.first) ||
    !validSummary(r.second) ||
    !valid(r.choice) ||
    typeof r.reversed !== 'boolean' ||
    ![r.a, r.b].every(x => typeof x === 'string' && /^[a-z0-9]{1,8}$/.test(x)) ||
    r.a === r.b
  )
    throw Error('答卷摘要格式不正确。')
  validateRatings(r.ratings, r.first, r.second)
}
export const idOf = (r: Review) => [r.first.key, r.second.key].sort().join('+')
// A paper can't gain a second vote by changing only its other run, extra play, or presentation order.
// Keep pre-enjoyment archives compatible with the previous whole-pair check.
export function traceIDs(r: Review) {
  if (!r.enjoy && !r.again && !r.motive && !r.first.impression && !r.second.impression) return []
  const key = [r.a, r.b].sort().join('/') + ':'
  return [r.first, r.second, ...(r.again && r.again.side !== 'skip' ? [r.again.summary] : [])].map(
    t => key + t.key,
  )
}
export function summarizeRatings(data: Review[], axis?: Axis) {
  const choices = data.map(r => (axis ? r.ratings[axis] : r.choice))
  const n = (key: PickSide) => choices.filter(v => v === key).length
  return { left: n('a'), right: n('b'), tie: n('tie'), missing: choices.filter(x => !x).length }
}
// Votes can direct work or prevent a silent reversal. They never bypass gameplay checks.
export function surveyHint(list: Review[], d: Design) {
  const key = fingerprint(d)
  const relevant = list.filter(r => r.a === key || r.b === key)
  const score = (axis?: Axis, rows = relevant) =>
    rows.reduce((sum, r) => {
      const v = axis ? r.ratings[axis] : r.choice
      if (!v || v === 'tie') return sum
      return sum + (r[v] === key ? 1 : -1)
    }, 0)
  const weak = axisList.filter(k => score(k) < 0).sort((a, b) => score(a) - score(b))[0]
  const others = Array.from(new Set(relevant.map(r => (r.a === key ? r.b : r.a))))
  const rejected = others.filter(
    k =>
      score(
        undefined,
        relevant.filter(r => r.a === k || r.b === k),
      ) > 0,
  )
  return { weak, rejected, seen: relevant.length }
}
