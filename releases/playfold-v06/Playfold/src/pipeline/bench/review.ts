// The browser and the offline model study share the reference v1.0 rubric.
// Keep prompts, model identities, hidden answers and task-specific revisions out of the studio.
import criteria from './criteria.json' with { type: 'json' }
export const rubric = criteria
export const reviewVersion = 'playfold-review-1'
export const gates = criteria.gates.map(([id]) => id.toLowerCase())
export const expert = criteria.dims.slice(0, 9).map(x => x.id)
export type Ratings = {
  [name: string]: number | string | undefined
  evidence?: string
  cost?: number
  minutes?: number
}
export type Review = { version: typeof reviewVersion; edition: string; slot?: string; ratings: Ratings }
const fields = new Set([
  ...gates,
  'evidence',
  'cost',
  'minutes',
  ...[1, 2, 3].flatMap(n => ['p' + n, ...expert.map(id => 'r' + n + '_' + id)]),
])
const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
const slotID = (key: unknown) => typeof key === 'string' && /^[A-F]-P(0[1-9]|1[01])-[123]$/.test(key)
const median = (x: number[]) => [...x].sort((a, b) => a - b)[1]
export function clean(input: unknown): Ratings {
  if (!obj(input)) throw Error('需要一组评审记录。')
  const out: Ratings = {}
  for (const [name, value] of Object.entries(input)) {
    if (!fields.has(name)) throw Error('评审中有无法识别的字段。')
    if (value == null || value === '') continue
    if (name === 'evidence') {
      if (typeof value !== 'string' || value.length > 400) throw Error('证据索引限 400 字。')
      out.evidence = value
    } else {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw Error('分数或成本无效。')
      if (
        name !== 'cost' &&
        name !== 'minutes' &&
        (!Number.isInteger(value) || value > (gates.includes(name) ? 1 : 4))
      )
        throw Error('门槛只能填 0 或 1，评分需为 0 至 4 的整数。')
      out[name] = value
    }
  }
  return out
}

export type Score = {
  status: string
  Q: number | null
  Y: number | null
  priority: boolean | null
  review: string[]
  scores: Record<string, number | null>
  cost: number | null
  minutes: number | null
}
// Missing or unverified ratings are never inferred. An explicitly failed, evidenced
// gate contradicts otherwise passing production receipts until it is rechecked.
export function failedGates(review?: Review) {
  const r = review?.ratings
  return r?.evidence?.trim() ? gates.filter(k => r[k] === 0) : []
}
export function grade(row: unknown): Score {
  const r = clean(row)
  const scores: Score['scores'] = {}
  const review: string[] = []
  for (const id of expert) {
    const [a, b, c] = [1, 2, 3].map(n => r['r' + n + '_' + id] as number | undefined)
    if (a == null || b == null) scores[id] = null
    else if (Math.abs(a - b) < 2) scores[id] = (a + b) / 2
    else if (c != null) scores[id] = median([a, b, c])
    else {
      review.push(id)
      scores[id] = null
    }
  }
  const players = [r.p1, r.p2, r.p3]
  scores.D10 = players.every(x => typeof x === 'number') ? median(players) : null
  const base: Score = {
    status: '待评',
    Q: null,
    Y: null,
    priority: null,
    review,
    scores,
    cost: r.cost ?? null,
    minutes: r.minutes ?? null,
  }
  if (!Object.keys(r).length) return base
  if (!r.evidence?.trim()) return { ...base, status: '缺证据' }
  if (gates.some(k => r[k] === 0)) return { ...base, status: '门槛失败', Y: 0 }
  if (gates.some(k => r[k] == null)) return { ...base, status: '待测门槛' }
  if (expert.some(id => r['r1_' + id] == null || r['r2_' + id] == null))
    return { ...base, status: '缺评委分' }
  if (review.length) return { ...base, status: '待复核' }
  if (scores.D10 == null) return { ...base, status: '缺玩家分' }
  const Q = criteria.dims.reduce((s, d) => s + scores[d.id]! * d.w, 0) / 4
  const priority =
    Q >= 75 && Math.min(scores.D01!, scores.D02!, scores.D10) >= 3 && Math.min(scores.D04!, scores.D09!) >= 2
  return { ...base, status: priority ? '优先复测' : '继续打磨', Q, Y: Q, priority }
}
export function validateReview(raw: unknown, edition: string | undefined): asserts raw is Review {
  if (
    !obj(raw) ||
    !edition ||
    raw.edition !== edition ||
    raw.version !== reviewVersion ||
    Object.keys(raw).some(k => !['edition', 'ratings', 'slot', 'version'].includes(k)) ||
    (raw.slot !== undefined && !slotID(raw.slot))
  )
    throw Error('评审单无效或与本版不匹配。')
  const safe = clean(raw.ratings)
  if (!obj(raw.ratings) || Object.keys(raw.ratings).length !== Object.keys(safe).length)
    throw Error('请移除空白评分。')
}
export function reviewRows(raw: unknown, edition: string): Review[] {
  if (obj(raw) && raw.version === '1.0' && obj(raw.data)) {
    const rows = Object.entries(raw.data)
      .map(([slot, v]): Review => {
        if (!slotID(slot)) throw Error('备份中有未知作品编号。')
        return { version: reviewVersion, edition, slot, ratings: clean(v) }
      })
      .filter(r => Object.keys(r.ratings).length)
    if (!rows.length) throw Error('备份中还没有评分记录。')
    return rows
  }
  validateReview(raw, edition)
  return [raw]
}
