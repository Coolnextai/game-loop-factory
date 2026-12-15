import { V, unit, clamp, smooth, tau, mix } from './math.js'
import { lane, HZ } from './flight.ts'
import { FIRE, SKY, SILK, CYAN, VIOLET } from './light.js'

// The locked plane is a world-space plane, never a screen-space obstacle.
// The pass reaches the skiff on the exact physics tick that resolves the event.
const blue = [0.13, 0.87, 1.28]
const warm = [1.57, 0.335, 0.114]
export function closeup(f) {
  const p = f.passes.at(-1)
  if (!p) return 0
  const distance = p.s - f.s
  return smooth(57, 5, distance) * smooth(-32, -1, distance)
}
export function flybyCamera(u, f, eye, look) {
  const p = f.passes.at(-1),
    k = closeup(f)
  if (!p || k <= 0) return
  const amount = k * (u.reduced ? 0.52 : 1)
  eye.z += amount * (5.52 + 1.97 * clamp(1 - u.aspect))
  eye.y -= amount * 0.92
  const side = clamp(u.aspect - 0.42, 0, 1)
  eye.x += amount * p.sign * (4.92 * side + 0.37)
  look.y += amount * clamp(0.59 * (lane(p, f.x) - f.y) - 0.92, -6.4, 3)
  look.x -= amount * p.sign * (3.65 * side + 0.19)
}
export function crossingPath(u, f) {
  const a = f.passes.at(-1)
  if (!a) return
  const d = a.s - f.s
  if (d < -33) return
  const t = (f.step - a.start) / HZ
  const spent = a.spent != null
  const alpha = clamp((f.step - (a.spent ?? Infinity)) / HZ, 0, 5)
  const intercept = spent ? smooth(0, 0.29, alpha) : 0
  const side = a.sign
  const plane = lane(a, f.x)
  // A successful feint steers the bright arc to a duplicate mass to one side
  // of the real skiff. Final convergence is guaranteed even for a late Q.
  const lock = spent ? Math.max(intercept, smooth(15, 1, d)) : 0
  const width = clamp(u.aspect / 0.83, 0.64, 1)
  const xOffset = -side * lock * 8.76 * width
  const yOffset = lock * (a.dir > 0 ? 3.72 : -3.72)
  const effect = u.reduced ? 0.34 : 1
  const amp = smooth(0, 0.25, t) * smooth(-28, -2, d)
  const at = dist => {
    const travel = clamp(dist / a.span)
    const x = f.x + xOffset + side * (dist * (0.33 + travel * 0.15) + 7.46 * Math.atan(dist * 0.286) * width)
    return V(x, lane(a, x) + yOffset + travel * travel * (a.index ? -5 : 7), -dist)
  }
  return { a, d, t, spent, alpha, plane, xOffset, yOffset, effect, amp, at }
}
export function drawCrossing(u, f) {
  const path = crossingPath(u, f)
  if (!path) return
  const { a, d, t, spent, alpha, plane, xOffset, yOffset, effect, amp, at } = path
  const l = u.lights
  const here = at(d)
  const prev = at(d + 1.42)
  const axis = prev.clone().sub(here).normalize()
  const size = mix(4.54, 5.9, smooth(31, 6, d))
  const halo = spent ? blue : warm
  // An unbroken chain of highlights shows the direction of travel at speed.
  if (d > -10) {
    u.probe.set(here, axis, size * smooth(0, 0.18, t))
    const end = here.clone().addScaledVector(axis, size * 0.585)
    let before = end.clone()
    for (let i = 1; i < 16; i++) {
      const v = i / 15,
        n = at(d + 3 + v * 34)
      l.line(before, n, 1.01 - v * 0.52, SKY, amp * (1 - v) * 0.81)
      l.line(before, n, 0.32 - v * 0.24, SILK, amp * (1 - v) * 1.58)
      before = n
    }
    const spark = here.clone().addScaledVector(axis, -size * 0.31)
    spark.y += size * 0.18
    l.light(spark, size * 0.43, SILK, 0.8)
    l.light(end, size * 0.82, CYAN, 0.65 * amp)
    l.light(end, size * 2.88, SKY, amp * 0.64, 3)
    const flash = u.u.flashes.value[4]
    flash.copy(here)
    u.u.flashEnergy.value[4] = amp * (163 + 76 * Math.cos(10 * t))
  }
  if (d > 0) {
    // Companion lines curve in at the committed height. The centre always
    // remains clear so the silver body can be seen through the trajectory.
    const strength = amp * smooth(0, 21, d) * (0.29 + 0.17 * Math.cos(13 * t))
    for (const s of [-1, 1]) {
      const normal = unit(0, 0, 1)
      const start = V(f.x + xOffset + s * 1.05, plane + yOffset + a.slope * (xOffset + s * 1.05), -d)
      const end = V(f.x + xOffset + s * 43, plane + yOffset + a.slope * (xOffset + s * 43), -d)
      l.line(start, end, 0.23 + 0.013 * d, halo, strength, 0.12, 0.14, 1)
      if (t < 0.68) l.halo(start, normal, 2 + t * 23, halo, strength * (1 - t / 0.68), 0.49)
    }
  }
  if (spent) {
    const center = V(f.x + xOffset, plane + yOffset + a.slope * xOffset, -0.22)
    const energy = amp * smooth(0, 0.13, alpha)
    const orbit = 1 + 1.44 * smooth(-0.1, 0.28, alpha)
    if (d > 0) {
      for (let j = 0; j < 4; j++) {
        const normal = unit(0.87 * Math.sin(j + alpha), 0.56 * Math.cos(j * 2 + alpha), 0.64)
        l.halo(
          center,
          normal,
          orbit * (1 + 0.17 * j),
          j % 2 ? CYAN : VIOLET,
          energy,
          0.084,
          j + alpha * tau,
          1,
        )
      }
      l.light(center, 5.76, CYAN, 1.42 * energy)
      l.light(center, 11, SKY, 1.82 * energy, 3)
      if (alpha < 0.56) {
        const at = V(f.x, f.y, 0)
        l.line(at, center, 0.16, CYAN, 3.82 * (0.56 - alpha), 0.24, 1, 1)
        l.light(at.lerp(center, smooth(0, 0.29, alpha)), 2.23, SILK, energy * 1.32)
      }
    }
  }
  if (a.finish != null) {
    const elapsed = (f.step - a.finish) / HZ
    const spread = 1 - Math.exp(-4.52 * elapsed)
    const k = Math.exp(-4.21 * elapsed) * effect
    const core = V(f.x + xOffset, plane + yOffset + a.slope * xOffset, -0.53)
    const ink = spent ? CYAN : a.clear ? SKY : FIRE
    l.light(core, 11, ink, 1.47 * k, 2, elapsed, 34, 0.023)
    l.light(core, 17, ink, 2.54 * k, 3)
    l.halo(core, axis, 1.2 + spread * 15, ink, 2.19 * k, 0.39)
    l.halo(core, axis, 1 + spread * 15, ink, 1.46 * k, 0.12)
    u.flash += effect * (a.clear ? 0.087 : 0.231) * Math.exp(-9 * elapsed)
    for (let j = 0; j < 31; j++) {
      const x = j * 2.4,
        y = Math.sin(x),
        z = Math.cos(x)
      const start = V(y, z, Math.cos(j * 7) * 0.8)
      const end = start
        .clone()
        .multiplyScalar(spread * 19)
        .add(core)
      l.line(start.multiplyScalar(spread * 11).add(core), end, 0.14, ink, k, 0.04, 0.35, 1)
    }
  }
}
