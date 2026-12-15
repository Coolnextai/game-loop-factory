import type { Line } from './line.ts'
import { type Review, type TestPair, idOf, traceIDs } from '../tide/survey.ts'
import { fingerprint } from '../tide/design.ts'

// Commit to a count of returned, distinct records. Eligibility, ties and skips never replace a slot.
export const batchSizes = [16, 24, 32, 48]
export const mentionsReplication = (s: string) =>
  /分批(?:复验|复测|验证|盲测|评审|测试)|(?:两|二|2)批.{0,9}(?:盲测|复测|复验|答卷|试玩者|受试|玩家|结论|结果|一致|偏好|复现)|每批(?:回收|收)?\s*(?:\d+|十|二|三|四)/.test(
    s,
  )
export function replicationSize(s: string) {
  if (
    !mentionsReplication(s) ||
    /怎么|如何|要不要|为什么|什么|不要|别|能否|先不|需要|多少|取消|吗|[?？]/.test(s)
  )
    return
  const m = s.match(
    /(?:每(?:一)?批|各)\s*(?:要|收|回收|锁定|定为|约定|安排)?\s*([0-9]+|十六|二十四|三十二|四十八)\s*(?:份|人|张|个|位)?/,
  )
  if (!m) return
  const n = Number(m[1]) || batchSizes[['十六', '二十四', '三十二', '四十八'].indexOf(m[1])]
  if (!batchSizes.includes(n)) throw Error('每批可以约定 16、24、32 或 48 份。请选择一个数量。')
  return n
}
export type Replication = {
  left: string
  right: string
  at: number
  size: number
  groups?: [string[], string[]]
}
// Only supplied by verified(), never by a player's answer.
export type Ballot = Review & { batch?: { half: 0 | 1; size: number } }
const key = (a: string, b: string) => [a, b].sort().join('/')
export const samePair = (m: Replication, left: string, right: string) =>
  key(m.left, m.right) === key(left, right)
export const planOf = (p: Line, pair: TestPair) =>
  p.replications?.find(m => samePair(m, fingerprint(pair.a), fingerprint(pair.b)))
export const reserved = (p: Line) =>
  (p.replications || []).reduce((s, x) => s + (x.groups ? 0 : x.size * 2), 0)
export function receipts(p: Line): Ballot[] {
  const excluded = new Set(p.unverified || [])
  const held = new Set<string>()
  const flags = new Map<string, Ballot['batch']>()
  for (const m of p.replications || []) {
    if (!m.groups) {
      held.add(key(m.left, m.right))
      continue
    }
    const all = m.groups.flat()
    // A portable snapshot is an index of receipts, not proof. A partly replayed
    // study must never count, including in pairwise preference training.
    if (all.some(id => excluded.has(id))) {
      held.add(key(m.left, m.right))
      for (const id of all) excluded.add(id)
      continue
    }
    m.groups.forEach((group, i) => {
      for (const id of group) flags.set(id, { half: i === 0 ? 0 : 1, size: m.size })
    })
  }
  return (p.reviews || []).flatMap(r => {
    const id = idOf(r)
    if (excluded.has(id) || held.has(key(r.a, r.b))) return []
    const batch = flags.get(id)
    return [batch ? { ...r, batch } : r]
  })
}
export function checkReplications(p: Line) {
  if (p.replications === undefined) return
  const bad = () => {
    throw Error('分批复验计划与答卷不一致。')
  }
  if (!Array.isArray(p.replications) || p.replications.length > 11) return bad()
  const receipts = new Map((p.reviews || []).map(r => [idOf(r), r]))
  const known = new Set((p.contrasts || []).map(fingerprint))
  const pairs = new Set<string>()
  const assigned = new Set<string>()
  for (const m of p.replications) {
    if (
      !m ||
      typeof m !== 'object' ||
      Array.isArray(m) ||
      Object.keys(m).some(k => !['left', 'right', 'at', 'size', 'groups'].includes(k)) ||
      !known.has(m.left) ||
      !known.has(m.right) ||
      m.left === m.right ||
      !Number.isSafeInteger(m.at) ||
      m.at < 0 ||
      !batchSizes.includes(m.size)
    )
      return bad()
    const id = key(m.left, m.right)
    if (pairs.has(id)) return bad()
    pairs.add(id)
    if (m.groups === undefined) continue
    if (!Array.isArray(m.groups) || m.groups.length !== 2) return bad()
    const traces = new Set<string>()
    for (const batch of m.groups) {
      if (!Array.isArray(batch) || batch.length !== m.size) return bad()
      for (const ref of batch) {
        const r = receipts.get(ref)
        if (!r || assigned.has(ref) || !samePair(m, r.a, r.b) || !r.enjoy || !r.again) return bad()
        const input = traceIDs(r)
        if (!input.length || input.some(k => traces.has(k))) return bad()
        for (const k of input) traces.add(k)
        assigned.add(ref)
      }
    }
  }
  if (receipts.size + reserved(p) > 360) return bad()
}
