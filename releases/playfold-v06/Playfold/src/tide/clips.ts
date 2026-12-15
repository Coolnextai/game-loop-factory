// Closed, versioned animation / particle data. No executable model output is accepted.
// Frames use the project's own six-frame stride and six-pose atlases.
export type MotionClip = {
  version: 1
  stride: number[] // length of each pose, in ticks at 60 Hz
  rise: number // upward to apex pose transition threshold
  land: number // crouch frames after contact
  dash: number // frames using the dash pose when casting
  turn: number // ticks for a sailing maneuver
  bank: number // degrees at the peak of a turn
  lift: number // visual arc at the midpoint of a turn, in world pixels
  float: number // idle amplitude
}
export type ParticleClip = {
  version: 1
  form: 'stars' | 'ribbon' | 'mist'
  color: string
  accent: string
  count: number
  span: number
  spread: number
  size: number
  period: number
}
function inRange(value: unknown, lo: number, hi: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= lo && value <= hi
}
const hue = (value: unknown) => typeof value === 'string' && /^#[a-f\d]{6}$/i.test(value)
export function readClip(kind: 'motion', bytes: Uint8Array): MotionClip
export function readClip(kind: 'fx', bytes: Uint8Array): ParticleClip
export function readClip(kind: 'motion' | 'fx', bytes: Uint8Array): MotionClip | ParticleClip
export function readClip(kind: 'motion' | 'fx', bytes: Uint8Array): MotionClip | ParticleClip {
  const fail = (): never => {
    throw Error(kind === 'motion' ? '动作需要有效的 v1 关键帧 JSON。' : '特效需要有效的 v1 粒子 JSON。')
  }
  if (bytes.length > 4096) return fail()
  let clip
  try {
    clip = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    return fail()
  }
  if (!clip || Array.isArray(clip) || clip.version !== 1 || Object.keys(clip).length !== 9) return fail()
  if (kind === 'motion') {
    if (
      !Array.isArray(clip.stride) ||
      clip.stride.length !== 6 ||
      !clip.stride.every((v: unknown) => inRange(v, 1, 12)) ||
      !inRange(clip.rise, -7, 7) ||
      !inRange(clip.land, 0, 16) ||
      !inRange(clip.dash, 0, 14) ||
      !inRange(clip.turn, 6, 30) ||
      !inRange(clip.bank, 0, 50) ||
      !inRange(clip.lift, 0, 36) ||
      !inRange(clip.float, 0, 8)
    )
      return fail()
  } else if (
    !['stars', 'ribbon', 'mist'].includes(clip.form) ||
    !hue(clip.color) ||
    !hue(clip.accent) ||
    !inRange(clip.count, 3, 48) ||
    !inRange(clip.span, 24, 230) ||
    !inRange(clip.spread, 3, 72) ||
    !inRange(clip.size, 1, 10) ||
    !inRange(clip.period, 12, 140)
  )
    return fail()
  return clip
}
export function stridePose(m: MotionClip, t: number) {
  let frame = t % m.stride.reduce((sum, n) => sum + n, 0)
  for (let i = 0; i < 6; i++) if ((frame -= m.stride[i]) < 0) return i
  return 0
}
export function sailPose(m: MotionClip | undefined, t: number, age: number, side: number) {
  const u = Math.min(1, Math.max(0, age / (m?.turn ?? 12)))
  const progress = u * u * (3 - 2 * u)
  const arc = Math.sin(Math.PI * u)
  const tilt = m ? (side * arc * m.bank * Math.PI) / 180 : side * (1 - progress) * 0.55
  return { progress, tilt, bob: Math.sin(t * 0.06) * (m?.float ?? 2) - arc * (m?.lift ?? 0) * Math.abs(side) }
}
