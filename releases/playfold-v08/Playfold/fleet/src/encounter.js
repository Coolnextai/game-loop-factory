import speech from '../assets/radio.json' with { type: 'json' }
import { V, unit, pi, tau, mix, clamp, smooth, noise, back } from './math.js'
import { rot, face } from './stage.js'
import { CYAN, SKY, SUN, EMBER, FIRE, SILK } from './light.js'

// Continuous in-engine shots. The film camera and the flight camera share the
// same objects, star field, close ship and dynamic reflection probe.
export const lengthOf = type => (type === 'contact' ? 15.9 : 10.8)
const contact = [
  [0, '接触艇', 'sight'],
  [3.92, '接触艇', 'reverse'],
  [6.18, '舰队频道', 'clock'],
  [8.92, '舰队频道', 'silent'],
  [11.05, '接触艇', 'rush'],
  [13.73, '联合舰队', 'relay'],
]
const home = [
  [0, '接触艇', 'call'],
  [3.62, '舰队频道', 'lights'],
  [7.26, '接触艇', 'home', 'alone'],
]
const carry = [
  [0, '接触艇', 'tell'],
  [3.45, '中继站', 'received', 'incomplete'],
  [7.23, '接触艇', 'hope', 'copy'],
]
export function subtitles(type, t, met, complete = false, extended = false, close = false) {
  const list = type === 'contact' ? contact : type === 'return' ? home : carry
  let i = list.length - 1
  while (i > 0 && list[i][0] > t) i--
  const [start, speaker, main, failure] = list[i]
  const key =
    complete && type === 'return' && i
      ? i === 1
        ? 'count'
        : 'constellation'
      : met || !failure
        ? main
        : failure
  const take = close && speech['h8' + key] ? 'h8' + key : extended && speech['h' + key] ? 'h' + key : key
  return [start, extended && key === 'silent' ? '指挥席' : speaker, speech[take][1], take]
}
const lines = noise(12820)
const pieces = Array.from({ length: 146 }, (_, j) => ({
  dir: unit(lines() - 0.5, lines() - 0.5, lines() - 0.5),
  speed: 4 + lines() * 22,
  size: 0.21 + Math.pow(lines(), 3) * 1.5,
  rot: lines() * 2 - 1,
  n: lines() * 10,
  l: 1 + lines() * 3,
}))
function ripple(u, c, axis, r, intensity, gold = true) {
  const l = u.lights,
    color = gold ? FIRE : CYAN
  l.halo(c, axis, r, color, intensity * 1.16, r * 0.032)
  l.halo(c, axis, r * 0.988, color, intensity * 0.64, r * 0.069)
  l.halo(c, axis, r * 1.019, gold ? SUN : SKY, intensity * 0.71, r * 0.009)
  for (let i = 0; i < 19; i++) {
    const d = pieces[i]
    l.halo(
      c,
      axis,
      r * (1.016 + 0.023 * d.rot),
      color,
      intensity * 0.77,
      r * (0.017 + 0.022 * d.rot),
      d.n,
      0.017 + d.size * 0.035,
    )
  }
}
function launch(u, p, b, size, t) {
  const l = u.lights,
    hot = u.reduced ? 0.56 : 1
  const d = p.clone().sub(b)
  const end = p.clone().addScaledVector(d, -Math.min(0.87, 18 / (d.length() + 0.01)))
  l.line(b, p, size * 0.49, CYAN, 1.12 * hot, size * 0.22, 1)
  l.line(end, p, size * 0.17, SILK, 3.8 * hot, size * 0.19, 1)
  l.light(p, size * 3.76, SKY, 3.64 * hot)
  l.light(p, size * 14, CYAN, 1.91 * hot, 3)
  u.probe.set(p, d.normalize().negate(), size)
}
function incident(scene, t) {
  const { u, skiff, rocks } = scene,
    l = u.lights
  const aspect = u.aspect,
    portrait = clamp((1.38 - aspect) / 1.02)
  const pan = u.reduced ? 0.16 : 1
  const width = 1 + portrait * 1.03
  const point = V(0, 0, -12),
    axis = unit(0.77, 0.29, -0.52)
  if (t < 6.25) {
    const r = t / 6.25
    const k = smooth(0, 1, r)
    const az = mix(0, 0.75, k) * pan
    const distance = mix(22.82, 8.88, smooth(0, 1, r)) * width
    const at = V(0.55 + Math.sin(az) * distance, 3.2 - k * 2.62, -12 + Math.cos(az) * distance)
    const look = V(0.29, 1.09 - k * 1.36, -12 + 0.9 * (1 - k))
    u.begin(52 + t, at, look, mix(51, 41.5, smooth(0.1, 0.81, r)), pan * k * 0.119)
    u.u.jCenter.value.copy(unit(0.78 - 0.021 * r, -0.019, -1))
    u.glare = 0.39
    scene.surround(1010 + t * 1.76, t + 24, false, 760)
    const turn = smooth(4.58, 6.25, t)
    axis.applyQuaternion(rot(0.153 * turn, turn * 1.89, -turn * 0.56))
    u.probe.set(point, axis, 6.35)
    const gleam = V(-1.08, 0.31, -10.39)
    l.light(gleam, 1, SILK, 0.71 + 0.25 * Math.sin(t))
    l.light(gleam, 4.1, SKY, 1.33, 3)
    skiff.show(V(-1.38 * t, 0.087 * Math.sin(t), -0.89 * t), rot(0.11 * r, 0.18 * r, -0.25 * r), 0.93, 0.01)
    if (t > 4.84) {
      const wake = point.clone().addScaledVector(axis, 3.48)
      const power = smooth(4.84, 6.29, t)
      l.light(wake, 4.17, SKY, power * 3.16)
      l.light(wake, 15, CYAN, power * 4.82, 3)
      l.halo(wake, axis, 0.18 + power * 1.77, CYAN, power, 0.133)
      u.flash = power ** 6 * 0.43
    }
  } else if (t < 8.72) {
    const r = (t - 6.25) / 2.47
    const eye = V(-6.3 - width * 9.3, 3.83 + 1.46 * r, 6 - r * 3.1)
    const a = smooth(0.49, 1, r)
    const center = V(-0.36 * r, 0.82, -12 - 24.7 * a)
    u.begin(52 + t, eye, center, 44 + portrait * 23 + 13 * a, pan * (0.072 - 0.19 * a))
    u.u.jCenter.value.copy(unit(1.32, 0.07, -1))
    u.glare = 0.41
    scene.surround(1059, t + 24, false, 690)
    skiff.show(V(-4.29, 0.28, -3.6), rot(0.11, 0.36, -0.28), 0.96, 0.02)
    const hop = Math.pow(smooth(0.26, 1, r), 2)
    const start = V(0, 0, -12)
    const p = V(0.3 - hop * 1.35, -0.15 - hop * 1.08, -12 - hop * 139)
    const power = smooth(0, 0.31, r)
    const spark = V(0.6, 0.2, -9.4)
    l.light(spark, 12, SKY, power * (1 - hop) * 2.82)
    l.light(spark, 44, CYAN, power * (1 - hop) * 1.72, 3)
    if (r < 0.33) u.probe.set(p, unit(0.08, 0.023, 1), 6.35)
    else launch(u, p, start, 6.35 - 2 * hop, t)
    ripple(u, start, back, 0.36 + 24 * hop, 1.36 * power * (1 - hop), false)
    u.flash = 0.48 * Math.exp(-55 * (r - 0.42) ** 2) * pan
  } else if (t < 12.14) {
    const r = (t - 8.72) / 3.42
    const age = t - 9.28
    const a = smooth(0.15, 1, r)
    const pos = V(0, 0, -38)
    const camera = V(-3.5 + 17 * pan * a, 4.6 + 8 * a, 5.1 + portrait * 42 + a * 47)
    const focus = V(0, -1.18, -38)
    u.begin(52 + t, camera, focus, 41.7 + 10 * a, pan * (-0.121 + 0.35 * a))
    u.u.jCenter.value.copy(unit(0.51, 0.31, -1))
    u.glare = 0.31
    scene.surround(996 + t * 3.1, t + 24, false, 945)
    const q = rot(0.16, 1.14, 0.12 + Math.max(0, age) * 0.061)
    if (age < 0.34) {
      u.ships.place(2, pos, q, 44.3, 0.54, 0, true)
    } else {
      for (const side of [-1, 1]) {
        const h = pos.clone().add(V(side * (10 + age * 5.08), side * age * 3.26, side * 3.22))
        u.ships.place(
          side > 0 ? 1 : 0,
          h,
          rot(0.17 + side * age * 0.31, 1.14 + age * 0.13, -0.08 + side * 0.65 * age),
          20.7,
          0.03,
        )
        l.burst(h, age * 0.83, 5.8, 72, side + 11)
      }
    }
    if (age > 0) {
      const strength = Math.exp(-1.29 * age)
      u.u.flashes.value[0].copy(pos)
      u.u.flashEnergy.value[0] = 2300 * strength
      u.flash = 0.51 * Math.exp(-6.8 * age)
      l.burst(pos, age * 0.85, 11, 176, 5)
      l.burst(V(-9, 1, -38), age - 0.19, 9.64, 111, 7)
      l.burst(V(11, -2, -34), age - 0.27, 8.2, 91, 9)
      ripple(u, pos, unit(0.128, 0.41, 0.91), Math.pow(age + 0.012, 0.75) * 62, 1.81 * strength)
      for (let i = 0; i < (u.level === 0 ? 48 : pieces.length); i++) {
        const v = pieces[i]
        const p = pos.clone().addScaledVector(v.dir, age * v.speed + 3)
        rocks.put(i % 4, p, v.size, age * v.rot * 4, v.n, 0.23 + strength)
        if (i % 3 === 1) l.light(p, v.size * 3, FIRE, strength * 2.17, 1, age * 0.27, v.n)
      }
    }
    const b = V(7, 2, -5)
    const pivot = V(-3, -0.6, -56)
    const k = clamp((age + 0.56) / 0.87)
    const track = V().lerpVectors(b, pivot, k)
    const bend = smooth(0.31, 1.69, age)
    if (bend > 0) {
      l.line(b, pivot, 0.67, CYAN, Math.exp(-age * 0.81), 0.26, 1)
      track.lerp(V(-123, 22, -31), bend)
      launch(u, track, pivot, 2.61, t)
    } else launch(u, track, b, 2.61, t)
  } else {
    const r = (t - 12.14) / 3.76
    const a = smooth(0, 1, r)
    const eye = V(-28 * pan * r, 5 + 26 * a, 17 + 116 * a)
    const look = V(-21 * pan * r, 5, -183)
    u.begin(52 + t, eye, look, mix(50, 61, a), pan * (0.29 - 0.27 * a))
    u.u.jCenter.value.copy(unit(0.61, 0.08, -1))
    u.glare = 0.47
    scene.surround(678 + t * 11.81, t + 18, false)
    const start = V(54, -17, -142),
      pivot = V(-7, 3, -44)
    const shot =
      r < 0.39
        ? V().lerpVectors(start, pivot, r / 0.39)
        : V().lerpVectors(pivot, V(-97, 9, -411), (r - 0.39) / 0.61)
    if (r >= 0.39) l.line(start, pivot, 1.3, CYAN, 1.4 * (1 - r), 0.54, 1)
    launch(u, shot, r < 0.39 ? start : pivot, 3.88, t)
    if (r > 0.39) ripple(u, pivot, unit(0.44, 0.66, 0.66), 3 + 129 * (r - 0.39), 1.36 * (1 - r), false)
  }
}
function escape(scene, t, leg, win, total, complete) {
  const { u, skiff, rocks } = scene,
    l = u.lights
  const d = u.aspect < 1 ? 1.61 : 1,
    pan = u.reduced ? 0.13 : 1
  const carry = leg === 'carry'
  if (t < 4.12) {
    const r = t / 4.12
    const a = smooth(0, 1, r)
    const eye = V(3.8 + Math.sin(r * 2.4) * 13 * pan, 2.5 + 3.68 * a, 12 * d - r * 24 * pan)
    const at = V(0, 0.22, -1.2)
    u.begin(96 + t, eye, at, 48 + 13 * r, pan * (0.03 - 0.36 * r))
    u.u.jCenter.value.copy(unit(0.77, 0.08, -1))
    scene.surround(916 + t * 58, t + 19, true, 520)
    scene.drift(0, 0, 130 + t * 58, 1, true)
    skiff.show(V(), rot(0.017, 0.08 * r, -0.19 * r), 0.91, 1, 0.31)
    const center = V(-42, 3, -85 + 42 * t)
    l.burst(center, Math.min(1.72, t + 0.04), 23, 92, 17)
  } else {
    const r = (t - 4.12) / 6.68
    const a = smooth(0, 1, r)
    const eye = V(-2 + (carry ? -1 : 1) * 14 * a, 5.36 + 16 * a, 12 * d + 38 * a)
    u.begin(96 + t, eye, V(1.2, 2, -74), 40 + 18 * a, pan * (-0.078 + 0.28 * r))
    u.u.jCenter.value.copy(unit(0.51, -0.05, -1))
    u.glare = 0.41
    const ship = V(1.66 + 5 * r, 1 + 18 * r, -0.21 - 153 * r * r)
    skiff.show(ship, rot(0.09, -0.12, 0.15), 1, 0.96)
    const near = Math.min(carry ? 3 : 11, Math.max(0, total))
    const n = Math.min(2000, Math.max(0, total - near))
    const speed = smooth(0.16, 0.8, r)
    for (let i = 0; i < n; i++) {
      const far = i >= u.vessels.length,
        v = u.vessels[i % u.vessels.length]
      const z = v.z * 1.91 - 7.4 * speed - 96 * r - (far ? 32 : 0)
      const h = V(v.x * 1.48 - 17 * r + (far ? 17 : 0), v.y * 1.36 + 12 * speed + (far ? 6 : 0), z)
      // On a flawless return each ship answers the roll call. A single wave
      // runs across the physical formation. A failed rescue lights only survivors.
      const delay = complete ? 0.33 + 0.4 * clamp((v.x + 59) / 132) : 0.36 + 0.14 * Math.sin(i * 4.83)
      const response = smooth(delay, delay + 0.088, r)
      const energy = carry ? 1.22 + 0.28 * speed : 0.23 + response * 1.43
      u.ships.place(v.class, h, v.q, v.l * 1.98, energy)
      if (complete && response > 0 && response < 1 && i % 3 === 0)
        l.light(h, 5.62, CYAN, 2.98 * Math.sin(response * pi))
    }
    for (let i = 0; i < near; i++) {
      const h = V((i % 2 ? 1 : -1) * (14 + i * 3.16), -3 + i * 1.89, -24 - i * 11 - 117 * speed)
      u.ships.place(i % 3, h, rot(0.113, 0.21, -0.07), 15 + i * 0.97, 1.29, 0, true)
    }
    const center = V(-4, 0, -215)
    if (carry) {
      for (let i = 0; i < 3; i++) {
        const d = r * 1.6 - 0.18 * i
        if (d > 0 && d < 1) ripple(u, ship, unit(-0.22, 0.28, 0.91), 1 + d * 132, 1.061 * (1 - d), false)
      }
    }
    const strength = clamp(1.28 - r * 1.55)
    l.burst(center, 0.01 + r * 3.16, 32, 151, 8)
    ripple(u, center, unit(0.22, 0.67, 0.88), 10 + 352 * Math.pow(r, 0.815), strength * 1.47)
    l.light(center, 234, SUN, strength * 0.93)
    for (let i = 0; i < 62; i++) {
      const v = pieces[i]
      const p = V()
        .copy(center)
        .addScaledVector(v.dir, (14 + v.speed) * 7 * r)
      rocks.put(i % 4, p, v.size * 3.75, t * v.rot, v.n, 0.31)
    }
    if (!win) u.low += 0.36
  }
}
export function cutScene(scene, type, time, win = true, total = 1650, complete = false) {
  const { u, rocks } = scene
  const t = clamp(time, 0, lengthOf(type))
  scene.hide()
  if (type === 'contact') incident(scene, t)
  else escape(scene, t, type, win, total, complete)
  rocks.end()
  u.end()
}
