import { fingerprint, type Design, type Axis } from '../../tide/design.ts'
import { type FileAsset, customVisual } from '../../tide/media.ts'
import { drive, actors, type Approach } from '../../tide/pilot.ts'
import { type Metrics } from '../evidence.ts'
import { unitsFor } from '../units.ts'
import { audioFiles } from './audio.ts'
import { contrast, cueDelta, sightKey, suggestedSignal, validateSight, type Sight } from './sight.ts'
import { addedFriction, recurringFriction, tradeoffs } from './policy.ts'

import { type Receipt, caseNames, compareCases, protects, validReceipt } from './mechanisms.ts'

export const protocol = 'playfold-gqb-1' as const
export type Incident = { seed: number; actor: Approach }
export type Inputs = { core?: boolean; media?: FileAsset[]; sight?: Sight; prior?: Incident[] }
export function knownFailures(rows: { bench?: GateRecord }[]) {
  const seen = new Set<string>()
  return rows
    .flatMap(r => r.bench?.lost || [])
    .filter(x => {
      const id = x.actor + '/' + x.seed
      if (seen.has(id)) return false
      seen.add(id)
      return true
    })
    .slice(0, 42)
}
const clears = (d: Design, x: Incident) => drive(d, x.seed, x.actor).game.screen === 'won'
export function repeatLosses(a: Design, b: Design, rows: Incident[]) {
  return rows.filter(x => clears(a, x) && !clears(b, x))
}
export function lostCases(a: Design, b: Design, m: Metrics): Incident[] {
  if (m.clears === m.played) return []
  const fixtures = m.seeds.flatMap(seed =>
    actors.filter(actor => actor !== 'spam').map(actor => ({ seed, actor })),
  )
  return repeatLosses(a, b, fixtures)
}
export type Machine = {
  id: string
  replay: number
  attempts: number
  wins: number
  valid: boolean
  replica?: string
  repeated?: number
  events: number
  routed: number
  audio: string[]
}
export function machine(d: Design, media?: FileAsset[]): Machine {
  const { base, units } = unitsFor(d),
    replica = units[0]
  return {
    id: fingerprint(d),
    replay: base.consistent,
    attempts: base.attempts,
    wins: base.wins,
    valid: base.ok,
    ...(replica ? { replica: fingerprint(replica.d), repeated: replica.test.wins } : {}),
    ...base.audio,
    audio: audioFiles(d, media).problems,
  }
}

export type GateRecord = {
  protocol: typeof protocol
  core?: Receipt
  prior: Incident[]
  lost: Incident[]
  baseline: Machine
  candidate?: Machine
  veto: string[]
  watch: string[]
  sight?: Sight
  // No request, invented monetary estimate or unpaired player data is counted as evidence.
  preference: 'base' | 'candidate' | 'unresolved'
}
export function gateRisks(a: Machine, b: Machine) {
  const issues: string[] = []
  if (!b.valid || !b.attempts || b.replay !== b.attempts) issues.push('同一输入回放不一致或主线不可达')
  if (a.replica && !b.replica) issues.push('原版可复做，候选未能在同一难度下复做')
  if (b.routed < b.events || (!b.events && a.events)) issues.push('关键事件缺少声音反馈')
  for (const item of b.audio) if (!a.audio.includes(item)) issues.push(item)
  return issues
}

type Evidence = { d: Design; sample: Metrics; hold: Metrics }
export function gateRecord(
  input: Inputs,
  base: Evidence,
  next?: Evidence,
  preference: GateRecord['preference'] = 'unresolved',
): GateRecord {
  const baseline = machine(base.d, input.media)
  const sight = input.sight && sightKey(base.d) === input.sight.scene ? input.sight : undefined
  const record: GateRecord = {
    protocol,
    prior: input.prior ?? [],
    lost: [],
    baseline,
    veto: [],
    watch: [],
    preference,
    ...(sight ? { sight } : {}),
  }
  if (input.core) {
    const core = compareCases(base.d, next?.d, base.sample.seeds[0], base.hold.seeds[0])
    record.core = core
    record.veto.push(...protects(core.lost))
    if (core.unconfirmed.length) record.veto.push('新增取舍未在留出组复现 · ' + caseNames(core.unconfirmed))
  }
  if (!next) return record
  const candidate = machine(next.d, input.media)
  record.candidate = candidate
  const { veto, watch } = record
  veto.push(...gateRisks(baseline, candidate))
  if (preference === 'base') veto.push('同组盲测支持原版')
  const friction = recurringFriction(base.sample, next.sample, base.hold, next.hold)
  if (friction) veto.push(friction)
  if (
    record.core &&
    !record.core.gained.length &&
    base.d.difficulty !== 'sharp' &&
    addedFriction(base.sample, next.sample) &&
    addedFriction(base.hold, next.hold)
  )
    veto.push('两组都更慢且受击更多，未验证新增取舍、打法或通关收益')
  const changed = base.d.signal !== next.d.signal
  if (changed) {
    const train = cueDelta(sight, base.d, next.d),
      test = cueDelta(sight, base.d, next.d, true)
    if (train && test) {
      if (!train.improved || !test.improved) veto.push('预警改善未在两条同帧回放中复现')
    } else if (customVisual(base.d.materials) || customVisual(next.d.materials)) {
      veto.push('自定义素材缺少两组实机预警对照')
    }
  }
  const a = base.hold,
    b = next.hold
  if (record.core && lostCases(base.d, next.d, next.sample).length) veto.push('初筛已有通关案例失效')
  record.lost = lostCases(base.d, next.d, b)
  if (record.lost.length) veto.push('留出组有 ' + record.lost.length + ' 局从通关变为失败')
  if (repeatLosses(base.d, next.d, record.prior).length) veto.push('再次丢失历史通关案例')
  if (
    a.distinct >= 2 &&
    b.distinct < 2 &&
    base.sample.distinct >= 2 &&
    next.sample.distinct < 2 &&
    b.clears <= a.clears
  )
    veto.push('两组都只剩一种或更少的成功打法')
  if (candidate.wins < baseline.wins) watch.push('固定回放通关少 ' + (baseline.wins - candidate.wins) + ' 局')
  watch.push(...tradeoffs(a, b))
  if (!candidate.replica) watch.push('尚未验证复做可行性')
  return record
}

export function validateGate(r: GateRecord, base: Design, next?: Design) {
  const bad = () => {
    throw Error('Bench 对照记录无效。')
  }
  const safe = (n: number, max: number) => Number.isSafeInteger(n) && n >= 0 && n <= max
  const strings = (a: string[]) =>
    Array.isArray(a) && a.length <= 40 && a.every(s => typeof s === 'string' && s.length <= 260)
  const verify = (m: Machine, d: Design) => {
    if (
      !m ||
      m.id !== fingerprint(d) ||
      m.attempts !== 18 ||
      !safe(m.wins, m.attempts) ||
      !safe(m.replay, m.attempts) ||
      typeof m.valid !== 'boolean' ||
      !safe(m.events, 1e6) ||
      !safe(m.routed, m.events) ||
      !strings(m.audio) ||
      (m.replica === undefined
        ? m.repeated !== undefined
        : typeof m.replica !== 'string' ||
          !/^[a-z0-9]{1,7}$/.test(m.replica) ||
          !safe(m.repeated!, m.attempts)) ||
      Object.keys(m).some(
        k =>
          ![
            'id',
            'replay',
            'attempts',
            'wins',
            'valid',
            'replica',
            'repeated',
            'events',
            'routed',
            'audio',
          ].includes(k),
      )
    )
      bad()
  }
  if (
    !r ||
    r.protocol !== protocol ||
    !['base', 'candidate', 'unresolved'].includes(r.preference) ||
    !strings(r.veto) ||
    !strings(r.watch) ||
    Object.keys(r).some(
      k =>
        ![
          'protocol',
          'core',
          'prior',
          'lost',
          'baseline',
          'candidate',
          'preference',
          'veto',
          'watch',
          'sight',
        ].includes(k),
    )
  )
    bad()
  for (const samples of [r.prior, r.lost]) {
    if (
      !Array.isArray(samples) ||
      samples.length > 42 ||
      samples.some(
        x =>
          !x ||
          Object.keys(x).length !== 2 ||
          !safe(x.seed, 1e6) ||
          x.actor === 'spam' ||
          !actors.includes(x.actor),
      )
    )
      bad()
  }
  if (
    r.core !== undefined &&
    (!validReceipt(r.core, !!next) || ((r.core.lost.length || r.core.unconfirmed.length) && !r.veto.length))
  )
    bad()
  verify(r.baseline, base)
  if (next) verify(r.candidate!, next)
  else if (r.candidate !== undefined) bad()
  if (r.sight !== undefined) validateSight(r.sight, base)
}

export function recommend(
  d: Design,
  m: Metrics,
  sight?: Sight,
  threshold = 75,
): { axis: Axis; reason: string } {
  const live = contrast(sight, d)
  const value = live?.percent ?? (m.eye.referenceOnly ? undefined : m.eye.film.percent)
  if (m.spam || m.novice < m.seeds.length - 1 || m.careful < m.seeds.length)
    return { axis: 'level', reason: m.spam ? '单键可以通关，优先恢复有效选择' : '先修复慢反应或稳定通路' }
  if (value !== undefined && value < threshold && (live ? !!suggestedSignal(d, sight) : d.signal !== 'stage'))
    return { axis: 'art', reason: (live ? '实机' : '校准') + '预警轮廓达标率仅 ' + value + '%' }
  if (!m.frontier || m.distinct < 2) return { axis: 'depth', reason: '验证多种策略能否产生不同收益' }
  if (!m.starts || m.returned < m.starts * 0.8) return { axis: 'loop', reason: '复查继承、再战和奖励取舍' }
  if (m.endings.length < 2 || (!d.episode?.sequel && d.episode))
    return { axis: 'content', reason: '验证不同选择能否改变后续事件' }
  if (!m.proof.level.length || m.falls) return { axis: 'level', reason: '对照路线、坠落与重试成本' }
  return { axis: 'depth', reason: '保留现有通路，探索新的操作取舍' }
}

// A local improvement must not eliminate any previously verified path or
// turn a completed exercise into a dead end. No artwork or budget criteria here.
type Branch = { proven: boolean[]; segments: number[] }
export function prototypeRegressions(a: Branch, b: Branch) {
  const risk: string[] = []
  if (!b.proven.length || b.proven.length !== a.proven.length || b.proven.some(x => !x))
    risk.push('新白模存在无法复现的目标')
  if (b.segments.length !== a.segments.length || a.segments.some((v, i) => v > 0 && !b.segments[i]))
    risk.push('原先能独立通过的片段不再可达')
  return risk
}
