import { type Design, type Axis, fingerprint, axisList } from '../tide/design.ts'
import { type Review, type PickSide, type TestPair, type Motive, motives, idOf } from '../tide/survey.ts'
import { offersOf } from './concepts.ts'
import { voyageStudy } from '../tide/voyage.ts'
import { flightStudy } from '../tide/aerobatics.ts'
import type { Line } from './line.ts'
import { scripts, coverage } from './trial.ts'
import { type Ballot, receipts } from './replication.ts'
export type Call = 'waiting' | 'thin' | 'mixed' | 'a' | 'b'
const flip = (k: PickSide) => (k === 'tie' ? 'tie' : k === 'a' ? 'b' : 'a')
function otherWay(r: Ballot): Ballot {
  const x = r.again
  return {
    a: r.b,
    b: r.a,
    ...(r.batch ? { batch: r.batch } : {}),
    first: r.second,
    second: r.first,
    reversed: !r.reversed,
    choice: flip(r.choice),
    ...(r.motive ? { motive: r.motive } : {}),
    ...(r.enjoy ? { enjoy: flip(r.enjoy) } : {}),
    ...(x ? { again: x.side === 'skip' ? x : { side: x.side === 'a' ? 'b' : 'a', summary: x.summary } } : {}),
    ratings: Object.fromEntries(Object.entries(r.ratings).map(([k, v]) => [k, flip(v)])),
  }
}
export function ordered(rows: Review[], a: string, b: string) {
  return rows.flatMap(r => (r.a === a && r.b === b ? [r] : r.a === b && r.b === a ? [otherWay(r)] : []))
}
export function verified(p: Line) {
  return receipts(p)
}
export const pairReviews = (p: Line, pair: TestPair) =>
  ordered(verified(p), fingerprint(pair.a), fingerprint(pair.b))
export const bounds = (wins: number, total: number) => {
  if (!total) return [0, 1] as const
  const z = 1.95996398454005
  const p = wins / total
  const w = 1 + (z * z) / total
  const center = (p + (z * z) / (2 * total)) / w
  const half = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * total)) / total)) / w
  return [Math.max(0, center - half), Math.min(1, center + half)] as const
}
type Answer = PickSide | 'skip' | undefined
function count(data: Review[], pick: (r: Review) => Answer) {
  const votes = data.map(pick)
  const a = votes.filter(t => t === 'a').length,
    b = votes.filter(t => t === 'b').length
  const tie = votes.filter(t => t === 'tie').length,
    skip = votes.filter(t => t === 'skip').length
  const missing = data.length - a - b - tie - skip
  const interval = bounds(b, a + b)
  const leader: PickSide = b === a ? 'tie' : a > b ? 'a' : 'b'
  const clear = interval[0] > 0.5 || interval[1] < 0.5
  return { a, b, tie, skip, missing, valid: a + b, interval, leader, clear }
}
const effort = (data: Review[], side: 'first' | 'second') => {
  const xs = data.map(row => row[side])
  const air = xs.flatMap(x => (x.flight ? [x.flight] : []))
  const stars = xs.flatMap(x => (x.board ? [x.board] : []))
  const pace = xs.map(x => x.frames).sort((a, b) => a - b)
  return {
    felt: xs.filter(x => x.impression).length,
    want: xs.filter(x => x.impression === 'want').length,
    stop: xs.filter(x => x.impression === 'stop').length,
    wins: xs.filter(x => x.won).length,
    seconds: Math.round((pace[Math.floor(pace.length / 2)] || 0) / 60),
    rooms: xs.filter(x => x.rooms > 0).length,
    flying: air.length,
    sailed: air.filter(x => x.done).length,
    assist: air.filter(x => x.assists).length,
    stuck: air.filter(x => (!x.done && x.casts >= 3) || x.assists > 0).length,
    exposure: stars.length,
    passed: stars.filter(x => x.done > 0).length,
    retry: stars.filter(x => x.undo + x.resets > 0).length,
    struggle: stars.filter(x => !x.done && x.attempts >= 8).length,
  }
}
export const minDirect = 16,
  minAgain = 8,
  minOrder = 5
// This is a conservative studio decision rule, not a universal definition of fun.
// The three outcomes come from the same people and must not be treated as independent tests.
export const observedChange = (r: Review) =>
  r.enjoy || r.again
    ? r.first.exposed === true && r.second.exposed === true
    : r.first.exposed !== false && r.second.exposed !== false
export const encountered = (r: Review) => r.motive !== 'same' && observedChange(r)
// Use the same gates for each precommitted cohort and the pooled result.
// Earlier informal feedback can veto, but cannot be used to fill a cohort or rescue it.
export function judge(list: Ballot[]) {
  const overall = judgeGroup(list)
  const marked = list.filter(r => r.batch)
  const size = marked[0]?.batch?.size
  if (!size) return { ...overall, replication: undefined }
  const first = judgeGroup(marked.filter(r => r.batch!.half === 0))
  const second = judgeGroup(marked.filter(r => r.batch!.half === 1))
  const pooled = marked.length === list.length ? overall : judgeGroup(marked)
  const split =
    first.returned === size &&
    second.returned === size &&
    pooled.returned === size * 2 &&
    marked.every(r => r.batch!.size === size)
  const winner =
    split &&
    (first.call === 'a' || first.call === 'b') &&
    first.call === second.call &&
    first.call === pooled.call
      ? first.call
      : null
  const replication = { size, first, second, pooled, winner }
  if (winner && overall.call === winner) return { ...overall, replication }
  const insufficient = [first, second, pooled].some(r => r.call === 'thin' || r.call === 'waiting') || !split
  const reason = insufficient
    ? '有一批证据不足，暂不选版。'
    : winner
      ? '分批结果与全部回传的结论未能同时通过。'
      : '两批或其合并结果没有同时支持同一版。'
  const call: Call = insufficient ? 'thin' : 'mixed'
  return { ...overall, replication, call, reasons: [reason, ...overall.reasons] }
}
function judgeGroup(list: Review[]) {
  const returned = [...new Map(list.map(r => [idOf(r), r])).values()]
  const rows = returned.filter(encountered)
  // Discovery is itself a result. People who did not find the change cannot
  // establish its effect, but dropping them must not reverse the conclusion.
  const all = {
    preference: count(returned, r => r.enjoy),
    intent: count(returned, r => r.choice),
    again: count(returned, r => r.again?.side),
    first: returned.filter(r => r.first.exposed === true).length,
    second: returned.filter(r => r.second.exposed === true).length,
  }
  const unseen = returned.filter(r => !observedChange(r)).length
  const unnoticed = returned.length - rows.length - unseen
  const drivers = (Object.keys(motives) as Motive[])
    .filter(k => k !== 'same')
    .map(k => ({
      motive: k,
      label: motives[k],
      ...count(
        rows.filter(r => r.motive === k),
        r => r.enjoy,
      ),
    }))
    .filter(x => x.valid + x.tie + x.missing > 0)
    .sort((a, b) => b.valid - a.valid)
  const direct = count(rows, r => r.enjoy),
    intent = count(rows, r => r.choice),
    again = count(rows, r => r.again?.side)
  const orders = [false, true].map(x =>
    count(
      rows.filter(r => r.reversed === x),
      r => r.enjoy,
    ),
  )
  const reasons: string[] = []
  const details = axisList.map(axis => ({ axis, ...count(rows, r => r.ratings[axis]) }))
  const a = effort(rows, 'first'),
    b = effort(rows, 'second')
  const n = rows.length,
    w = direct.leader
  let call: Call = 'waiting'
  if (!n && (unseen || unnoticed)) {
    call = 'thin'
    reasons.push(
      unnoticed
        ? '试玩者没有感觉到差异，请让改动在操作中更容易察觉。'
        : '操作回放尚未在两边都触发可观察的差异。请让玩家试到变化出现。',
    )
  } else if (!n) reasons.push('还没有可复核的双版答卷，脚本只能检验规则与通路。')
  else {
    const low =
      direct.valid < minDirect ||
      intent.valid < minAgain ||
      again.valid < minAgain ||
      orders.some(x => x.valid < minOrder)
    if (direct.valid < minDirect)
      reasons.push('明确乐趣偏好 ' + direct.valid + ' / ' + minDirect + ' 份。平票与跳过单列。')
    if (orders.some(x => x.valid < minOrder))
      reasons.push('两种出场顺序各需至少 ' + minOrder + ' 份明确偏好。')
    if (intent.valid < minAgain) reasons.push('明确再玩意愿 ' + intent.valid + ' / ' + minAgain + ' 份。')
    if (again.valid < minAgain)
      reasons.push('有效自愿加玩 ' + again.valid + ' / ' + minAgain + ' 次。仅点击按钮不算。')
    if (n + unnoticed >= minDirect && unnoticed * 3 >= n + unnoticed)
      reasons.push('在回放出现差异的答卷中，至少三分之一的试玩者没有感觉到区别。')
    if (direct.valid * 2 <= returned.length)
      reasons.push('去重回传的答卷中，给出有效明确乐趣偏好的未超过一半。')
    if (again.valid * 3 < returned.length) reasons.push('有效加玩没有覆盖三分之一的回传答卷。')
    if (!low) {
      if (
        returned.length !== rows.length &&
        w !== 'tie' &&
        [all.preference, all.intent, all.again].some(x => x.leader !== 'tie' && x.leader !== w)
      )
        reasons.push('纳入没遇到或没感到差异的答卷后，乐趣、再玩意愿或实际加玩的方向反转。')
      if (!direct.clear || !again.clear) reasons.push('乐趣偏好或加玩份额的 95% 区间仍包含一半。')
      if (w !== again.leader || w !== intent.leader) reasons.push('乐趣、再玩意愿与实际加玩方向不一致。')
      if (orders.some(g => g.leader !== w)) reasons.push('交换先后顺序，偏好方向发生变化。')
      if (w !== 'tie') {
        const consistent = rows.filter(r => r.enjoy === w && r.again?.side === w).length
        if (consistent * 2 <= again.valid) reasons.push('未有过半加玩记录来自同时偏爱该版的答卷。')
        const best = w === 'b' ? b : a,
          other = w === 'b' ? a : b
        if (best.felt >= 8 && best.stop * 3 >= best.felt)
          reasons.push('偏好领先的一版仍有至少三分之一的单版反馈想提前结束。')
        if (best.struggle > other.struggle + Math.max(2, n * 0.15))
          reasons.push('偏好领先的一版有更多玩家长时间卡在星台。')
        if (best.stuck > other.stuck + Math.max(2, n * 0.15))
          reasons.push('偏好领先的一版有更多玩家反复试飞或求助引航。')
        if (best.rooms + Math.max(2, n * 0.25) < other.rooms)
          reasons.push('偏好领先的一版通过首段的人明显更少。')
      }
    }
    call = low ? 'thin' : reasons.length || w === 'tie' ? 'mixed' : w
  }
  return {
    n,
    unseen,
    unnoticed,
    drivers,
    returned: returned.length,
    all,
    direct,
    intent,
    again,
    orders,
    details,
    call,
    reasons,
    a,
    b,
  }
}
export function synopsis(r: ReturnType<typeof judge>, a = '左版', b = '右版') {
  if (r.call === 'waiting') return '还没有玩家证据'
  if (r.call === 'thin') return '样本不足，继续盲测'
  if (r.call === 'mixed') return '证据未达判断条件'
  return '本轮答卷更支持' + (r.call === 'a' ? a : b)
}

export function playerDirection(list: Review[], d: Design) {
  const key = fingerprint(d)
  const others = new Set(list.filter(r => r.a === key || r.b === key).map(r => (r.a === key ? r.b : r.a)))
  const rejected: string[] = [],
    preferred: string[] = []
  const deficits: Partial<Record<Axis, number>> = {}
  let seen = 0
  for (const k of others) {
    const report = judge(ordered(list, key, k))
    seen += report.n
    if (report.call === 'a') rejected.push(k)
    if (report.call === 'b') preferred.push(k)
    for (const axis of report.details) {
      // Lower standard to propose a test, never to promote a build.
      if (axis.valid >= 4 && axis.b - axis.a >= 2)
        deficits[axis.axis] = (deficits[axis.axis] || 0) + axis.b - axis.a
    }
  }
  const weak = axisList.filter(k => deficits[k]).sort((a, b) => deficits[b]! - deficits[a]!)[0]
  return { rejected, preferred, weak, seen }
}
export function designs(p: Line) {
  const unique = new Map<string, Design>()
  const add = (d: Design) => unique.set(fingerprint(d), d)
  add(p.d)
  for (const d of p.contrasts || []) add(d)
  for (const x of p.versions) add(x.d)
  for (const s of offersOf(p)) add(s.d)
  for (const r of p.rounds) for (const x of r.candidates) add(x.d)
  return unique
}
export const dimensions = [
  '星术组合',
  '可学性',
  '随机解',
  '机制层数',
  '重复挑战',
  '叙事选择',
  '地形变化',
  '信号预演',
  '操作节奏',
  '跨关联动',
  '发力容错',
  '连招作用',
  '追环策略',
  '双船开局',
  '偏航补救',
  '变轨路线占比',
]
function features(d: Design) {
  const s = d.sigil
  const tests = s ? scripts(s, 4) : null
  const air = d.wind ? flightStudy(d.wind) : null
  const voyage = d.voyage ? voyageStudy(d.voyage) : undefined
  return [
    s ? Math.min(1, coverage(s).filter(k => k).length / 4) : 0,
    tests ? (tests.goal + tests.lantern) / (2 * tests.tries) : 0,
    tests ? tests.wander / tests.tries : 0,
    s ? s.logic.goals.length / 3 : 0,
    d.cycle === 'return' ? 1 : d.cycle === 'forge' ? 0.5 : 0,
    d.story === 'promise' ? 1 : d.story === 'aid' ? 0.5 : 0,
    d.terrain === 'bank' ? 0 : d.terrain === 'isles' ? 1 : 0.5,
    d.signal === 'stage' ? 1 : d.signal === 'plain' ? 0 : 0.5,
    d.difficulty === 'sharp' ? 1 : d.difficulty === 'gentle' ? 0 : 0.5,
    (d.side.length / 3 + Number(d.form === 'bond') + Number(d.crossing !== 'relay')) / 3,
    air ? air.risk / 18 : 0,
    air ? air.link / 3 : 0,
    air ? air.adapt / 18 : 0,
    voyage ? voyage.openings / 12 : 0,
    voyage ? voyage.rate / 100 : 0,
    voyage ? voyage.special / voyage.routes : 0,
  ]
}
export type Example = { x: number[]; y: number; id: string }
const dot = (a: number[], b: number[]) => a.reduce((s, k, i) => s + k * b[i], 0)
const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i])
const prob = (weights: number[], x: number[]) => 1 / (1 + Math.exp(-dot(weights, x)))
function fit(list: Example[]) {
  const w = dimensions.map(() => 0)
  for (let j = 0; j < 110; j++) {
    const change = w.map(v => -0.045 * v)
    for (const item of list) {
      const err = (item.y - prob(w, item.x)) / list.length
      for (let i = 0; i < w.length; i++) change[i] += err * item.x[i]
    }
    for (let i = 0; i < w.length; i++) w[i] += 0.66 * change[i]
  }
  return w
}
export const leastPairs = 6,
  leastLabels = 24
// One feature vector per design pair. Never leak player outcomes, version IDs or votes into x.
// All votes on a pair are held out together; reverse ordering cannot leak into training.
export function learn(list: Review[], known: Map<string, Design>) {
  const pairMap = new Map<string, Review[]>()
  for (const r of new Map(list.map(r => [idOf(r), r])).values()) {
    if (!encountered(r) || !r.enjoy || r.enjoy === 'tie' || !known.has(r.a) || !known.has(r.b)) continue
    const id = [r.a, r.b].sort().join('/')
    const data = pairMap.get(id) || []
    data.push(r)
    pairMap.set(id, data)
  }
  const xs: Example[] = []
  let labels = 0
  const sig = new Map<string, number[]>()
  const f = (k: string) => {
    const row = sig.get(k) || features(known.get(k)!)
    sig.set(k, row)
    return row
  }
  for (const [id, group] of pairMap) {
    const [a, b] = id.split('/')
    const data = ordered(group, a, b)
    if (data.length < 3 || data.every(r => r.reversed === data[0].reversed)) continue
    const x = sub(f(b), f(a))
    if (x.every(t => Math.abs(t) < 0.001)) continue
    const y = data.filter(r => r.enjoy === 'b').length / data.length
    xs.push({ x, y, id })
    labels += data.length
  }
  const ready = labels >= leastLabels && xs.length >= leastPairs
  const folds = ready
    ? xs.map((item, n) => {
        const train = fit(xs.filter((_, i) => i % Math.min(xs.length, 8) !== n % Math.min(xs.length, 8)))
        const p = prob(train, item.x)
        return item.y * (1 - p) ** 2 + (1 - item.y) * p ** 2
      })
    : []
  const error = folds.length ? folds.reduce((s, x) => s + x, 0) / folds.length : null
  const active = error !== null && error < 0.24
  const weights = active ? fit(xs) : []
  const ranked = active
    ? weights.map((v, i) => ({ name: dimensions[i], v })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v))
    : []
  return {
    ready,
    active,
    labels,
    pairs: xs.length,
    error,
    ranked,
    estimate: (a: Design, b: Design) => (active ? prob(weights, sub(features(b), features(a))) : null),
  }
}

// No raw play logs or notes are exported with a decision.
export function blindReading(human: ReturnType<typeof judge>) {
  return {
    returned: human.returned,
    ...(human.returned ? { all: human.all } : {}),
    exposed: human.n,
    unseen: human.unseen,
    unnoticed: human.unnoticed,
    orders: human.orders,
    intent: human.intent,
    preference: human.direct,
    again: human.again,
    call: human.call,
    reasons: human.reasons,
  }
}
