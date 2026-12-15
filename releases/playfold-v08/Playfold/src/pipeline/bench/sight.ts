import { fingerprint, type Design } from '../../tide/design.ts'
import type { PixelCheck } from '../measure.ts'
import { maxTime } from '../../tide/world.ts'

// A renderer receipt concerns one specific set of assets, rules and traces.
// All three signals are painted over the same input frames. Only signal may vary.
export const signals = ['plain', 'ink', 'stage'] as const
export const cameras = [
  { seed: 17, actor: 'keeper' },
  { seed: 71, actor: 'trader' },
] as const
export const sightKey = (d: Design) => fingerprint({ ...d, signal: 'plain' })
export type CrossSection = [
  time: number,
  room: number,
  sections: number,
  plain: number,
  ink: number,
  stage: number,
]
export type Sight = { scene: string; train: CrossSection[]; test: CrossSection[] }
export type Warm = { frame: number; frames: number }
export type LocalReading = { id: string; sight?: Sight; warm?: Warm }
export function alignShots(samples: PixelCheck[]) {
  const frames: CrossSection[] = []
  const rows = signals.map(key => samples.find(x => x.key === key)?.shots || [])
  for (const x of rows[0]) {
    const [ink, stage] = rows
      .slice(1)
      .map(list => list.find(y => y.time === x.time && y.i === x.i && y.n === x.n))
    if (ink && stage && x.n > 0) frames.push([x.time, x.i, x.n, x.hit, ink.hit, stage.hit])
  }
  return frames.sort((a, b) => a[0] - b[0])
}
const key = (v: unknown) => typeof v === 'string' && /^[a-z0-9]{1,7}$/.test(v)
export function validateSight(r: Sight, d?: Design) {
  const valid = (frames: CrossSection[]) =>
    Array.isArray(frames) &&
    frames.length >= 2 &&
    frames.length <= 96 &&
    frames.every(
      (a, i) =>
        Array.isArray(a) &&
        a.length === 6 &&
        a.every(n => Number.isSafeInteger(n) && n >= 0) &&
        a[0] > (i ? frames[i - 1][0] : 0) &&
        a[0] <= maxTime &&
        a[1] < 6 &&
        a[2] > 0 &&
        a[2] <= 48 &&
        a.slice(3).every(n => n <= a[2]),
    )
  if (
    !r ||
    !key(r.scene) ||
    Object.keys(r).length !== 3 ||
    (d && r.scene !== sightKey(d)) ||
    !valid(r.train) ||
    !valid(r.test)
  )
    throw Error('实机样本不完整，或已更换规则与素材。请重新运行 Bench。')
}
export function validateReading(t: LocalReading) {
  if (
    !t ||
    !key(t.id) ||
    Object.keys(t).some(k => !['id', 'sight', 'warm'].includes(k)) ||
    (!t.sight && !t.warm)
  )
    throw Error('本机采样格式无效。')
  if (t.sight !== undefined) validateSight(t.sight)
  if (
    t.warm !== undefined &&
    (!t.warm ||
      Object.keys(t.warm).length !== 2 ||
      t.warm.frames !== 120 ||
      !Number.isFinite(t.warm.frame) ||
      t.warm.frame <= 0 ||
      t.warm.frame > 120000)
  )
    throw Error('本机帧间隔格式无效。')
}
export function sightRead(rows: CrossSection[], signal: Design['signal']) {
  const i = signals.indexOf(signal) + 3
  const hits = rows.reduce((n, a) => n + a[i], 0),
    total = rows.reduce((n, a) => n + a[2], 0)
  const worst = rows.reduce((a, b) => (a[i] * b[2] <= b[i] * a[2] ? a : b))
  return {
    count: rows.length,
    hits,
    total,
    percent: Math.round((hits * 100) / total),
    worst: { time: worst[0], room: worst[1], hits: worst[i], total: worst[2] },
  }
}
export function contrast(sight: Sight | undefined, d: Design, hold = false) {
  if (!sight || sight.scene !== sightKey(d)) return
  return sightRead(hold ? sight.test : sight.train, d.signal)
}
export function cueDelta(sight: Sight | undefined, d: Design, next: Design, hold = false) {
  const a = contrast(sight, d, hold),
    b = contrast(sight, next, hold)
  if (!a || !b || d.signal === next.signal) return
  return {
    before: a.percent,
    after: b.percent,
    improved: b.percent > a.percent + 3,
    regressed: b.percent < a.percent - 5,
  }
}
// Choose on train only. The second trace remains unavailable to the ranker.
export function suggestedSignal(d: Design, sight?: Sight) {
  if (!sight || sight.scene !== sightKey(d)) return
  const scores = signals.map(signal => ({ signal, ...sightRead(sight.train, signal) }))
  const best = scores.sort((a, b) => b.percent - a.percent)[0]
  const base = scores.find(x => x.signal === d.signal)!
  return best.percent > base.percent + 3 ? best : undefined
}

// A project minimum applies to both trials. Keep the weaker one for the
// receipt and retain the individual counts for inspection and replay.
export function cueReceipt(sight: Sight | undefined, d: Design) {
  const a = contrast(sight, d),
    b = contrast(sight, d, true)
  if (!a || !b) return
  return { pixels: Math.min(a.percent, b.percent), shots: a.count + b.count }
}
