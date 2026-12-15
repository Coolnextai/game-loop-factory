import { stand } from '../bell/paint.ts'
import type { Atlas } from './art.ts'
import type { Design } from './design.ts'
import { stridePose, type MotionClip, type ParticleClip } from './clips.ts'

type C = CanvasRenderingContext2D
// Local X points forward. Trails lie behind the moving subject, away from warning markers.
export function drawTrail(c: C, f: ParticleClip, t: number, power = 1) {
  c.save()
  c.globalCompositeOperation = 'lighter'
  c.lineCap = 'round'
  const alpha = c.globalAlpha
  const spread = f.spread * (0.6 + 0.4 * power)
  const length = f.span * (0.45 + 0.55 * power)
  const phase = t / f.period
  if (f.form === 'ribbon') {
    const glow = c.createLinearGradient(0, 0, -length, 0)
    glow.addColorStop(0, f.accent)
    glow.addColorStop(0.52, f.color)
    glow.addColorStop(1, f.color + '00')
    c.strokeStyle = glow
    for (const side of [-1, 0, 1]) {
      c.beginPath()
      for (let i = 0; i <= 22; i++) {
        const u = i / 22
        const y = spread * (side * 0.44 * Math.sin(Math.PI * u) + 0.48 * Math.sin(6 * u + phase * 6.283) * u)
        c.lineTo(-u * length, y)
      }
      c.lineWidth = side ? 1.9 : f.size * 1.3
      c.globalAlpha = alpha * (side ? 0.5 : 0.33)
      c.stroke()
    }
  }
  for (let i = 0; i < f.count; i++) {
    const u = (phase + i * 0.618033989) % 1
    const x = -u * length
    const h = Math.sin(i * 71.33)
    const y = spread * (Math.sin(i * 9.57 + 4.1 * u) + h * 0.58) * (0.1 + u * 0.9)
    const r = f.size * (0.4 + Math.abs(h) * 0.72) * (1 - 0.55 * u)
    c.fillStyle = i % 4 ? f.color : f.accent
    const light = Math.sin(Math.PI * u)
    c.globalAlpha = alpha * light * (f.form === 'mist' ? 0.12 : f.form === 'ribbon' ? 0.64 : 0.85)
    c.beginPath()
    if (f.form === 'stars' && i % 3 === 0) {
      c.moveTo(x, y - 1.9 * r)
      c.quadraticCurveTo(x + 0.1 * r, y - 0.18 * r, x + 1.55 * r, y)
      c.quadraticCurveTo(x + 0.16 * r, y + 0.1 * r, x, y + 1.9 * r)
      c.quadraticCurveTo(x - 0.1 * r, y + 0.14 * r, x - 1.55 * r, y)
      c.quadraticCurveTo(x - 0.18 * r, y - 0.14 * r, x, y - 1.9 * r)
    } else c.arc(x, y, r * (f.form === 'mist' ? 3.8 : 0.72), 0, Math.PI * 2)
    c.fill()
  }
  c.restore()
}
export type PoseState = {
  t: number
  face: number
  frame: number
  running: boolean
  vy?: number
  cast?: number
  landed?: number
}
export function drawActor(
  c: C,
  a: Atlas,
  hero: Design['hero'],
  box: boolean,
  s: PoseState,
  m?: MotionClip,
  fx?: ParticleClip,
) {
  let { frame, running } = s
  if (!box && m) {
    const landing = (s.landed ?? Infinity) < m.land
    if (landing) {
      frame = 1
      running = false
    } else if (running) frame = stridePose(m, s.t)
    else if (s.cast) frame = s.cast > 14 - m.dash ? 4 : 5
    else if (s.vy !== undefined) frame = s.vy < m.rise ? 2 : 3
  }
  if (!box && fx) {
    c.save()
    c.scale(s.face, 1)
    c.translate(-5, -55)
    drawTrail(c, fx, s.t, running || frame ? 1 : 0.3)
    c.restore()
  }
  stand(c, 0, 0, s.face, frame, running, hero, a, box)
}
// Visual-only contact history. Playback, simulation, input and hit boxes remain unchanged.
const contact = new WeakMap<object, { ground: boolean; at: number }>()
export function landingAge(key: object, t: number, ground: boolean) {
  const last = contact.get(key)
  const at = last && last.at <= t ? (ground && !last.ground ? t : last.at) : -100
  contact.set(key, { ground, at })
  return ground ? t - at : Infinity
}
export function wakeTrail(
  c: C,
  f: ParticleClip,
  x: number,
  y: number,
  angle: number,
  t: number,
  active: boolean,
) {
  c.save()
  c.translate(x, y)
  c.rotate(angle - Math.PI / 2)
  c.scale(0.72, 0.72)
  c.translate(-16, 0)
  drawTrail(c, f, t, active ? 1 : 0.45)
  c.restore()
}
