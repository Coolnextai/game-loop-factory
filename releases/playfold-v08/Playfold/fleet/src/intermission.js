import { V, unit, clamp, pi, tau, smooth, noise, back } from './math.js'
import { SKY, CYAN, SUN, FIRE, EMBER, VIOLET, SILK } from './light.js'
import { rot } from './stage.js'
import { report, rescueLimit } from './saga.ts'

// Retain the battlefield behind decisions, without advancing gameplay. The left
// edge remains dark under the live command text. Portrait screens use the sky.
export function intermission(scene, step, m, t) {
  const { u, skiff, rocks } = scene,
    l = u.lights,
    cam = u.cam
  const a = u.aspect,
    portrait = a < 1.02
  const dx = portrait ? 0 : clamp(1.33 / a, 0.43, 0.9)
  const locked = u.reduced ? 0 : t
  const pan = Math.sin(0.21 * locked),
    pulse = Math.cos(0.29 * locked)
  const w = portrait ? clamp(a * 1.42, 0.46, 1) : clamp(0.4 + 0.43 * a, 0.87, 1.38)
  const centerX = portrait ? 0 : a * (a < 1.28 ? 0.209 : 0.171)
  const centerY = portrait ? 0.233 : 0.036
  const central = (z, x = 0, y = 0) => V(z * (centerX + w * x), z * (centerY + w * y), -z)
  scene.hide()
  const eye = V(0.11 * pan, 0.065 * pulse, 0)
  u.begin(38 + t, eye, V(0, 0, -55), 45, 0)
  u.glare = 0.22
  u.u.jCenter.value.copy(unit(portrait ? 0.33 : 0.24 * a + 0.26, 0.04 + 0.051 * pan, -1))
  const parts = step === 'final' ? report(m).total : step === 'handover' ? 2000 : (m.battle?.left ?? 2000)
  const faded = step === 'evac' || step === 'retry'
  const materials = step === 'fork'
  const type = step === 'handover'
  const rand = noise(3512)
  const q = rot(0.163, 0.48, -0.063)
  const p = V()
  for (let i = 0; i < Math.min(parts, u.vessels.length); i++) {
    const v = u.vessels[i]
    if (v.x < -0.057 * -v.z && !portrait) continue
    p.set(v.x - 0.87 * pan, v.y + 0.3 * pulse + 0.082 * Math.sin(locked * 0.33 + v.s), v.z + 1.27 * pulse)
    if (type && Math.abs(p.x / -p.z - centerX) < 0.29 * w && Math.abs(p.y / -p.z - centerY) < 0.17 * w)
      continue
    u.ships.place(v.class, p, v.q, v.l, 1.16 + 0.11 * Math.sin(v.s + t * 4))
  }
  if (type) {
    const d = central(7.9, 0.03 + 0.011 * pan, 0.011 + 0.019 * pulse)
    const axis = unit(0.74, 0.32 + 0.045 * pan, -0.63 + 0.077 * pulse)
    const s = 2.54 * w
    u.probe.set(d, axis, s)
    const glint = d
      .clone()
      .addScaledVector(axis, -0.36 * s)
      .addScaledVector(unit(-0.36, 0.59, 0.63), 0.246 * s)
    l.light(glint, 0.134 * s, SILK, 1.56)
    l.light(glint, 0.74 * s, SKY, 1.14, 3)
    u.ships.place(2, central(23, 0.09, -0.242), q, 16 * w, 1.04, 0, true)
    u.ships.place(1, central(27, 0.238, 0.212), rot(0.04, 0.46, -0.07), 13 * w, 0.84, 0, true)
  } else if (materials) {
    const look = central(11, 0.19, 0.179 + 0.011 * pan)
    const axis = unit(0.75, 0.2, -0.53)
    u.probe.set(look, axis, 1.96 * w)
    l.light(look, 1.9 * w, SKY, 1.32)
    l.light(look, 4 * w, SKY, 1.4, 3)
    const jitter = 0.25 + 0.24 * Math.cos(locked * 2.63)
    const shoulder = V()
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 0.143
      const p = central(27 + i * 4, x - 0.028, i === 1 ? -0.14 : -0.042)
      const q = rot(0.08 + i * 0.027, 0.59, -0.138 + i * 0.056)
      u.ships.place(i, p, q, (9.32 + i) * w, 1.18, 0, true)
      const normal = unit(0.12, 0.33, 1)
      l.halo(p, normal, 2.07 * w, VIOLET, 0.81 + jitter, 0.178)
      const prev = look.clone()
      for (let j = 1; j <= 30; j++) {
        const r = j / 30
        shoulder.lerpVectors(look, p, r)
        shoulder.y += Math.sin(pi * r) * w * (i - 1) * 1.47
        shoulder.x -= Math.sin(pi * r) * w * 2.16
        if (j % 4 < 3) l.line(prev, shoulder, 0.081 * w, VIOLET, 1.2)
        prev.copy(shoulder)
      }
    }
  } else {
    const end = step === 'final'
    u.glare = 0.51
    for (let i = 0; i < 10; i++) {
      const side = i % 2 === 1 ? 1 : -1
      const h = central(46 + i * 7, side * (0.174 + 0.104 * rand()), ((i % 4) - 1.5) * 0.14 + 0.026 * pan)
      const q = rot(0.21 * rand(), 0.81 * rand(), -0.04 + 0.17 * rand())
      const heat = !end && i % 3 === 1
      u.ships.place(i % 3, h, q, (15 + rand() * 17) * w, heat ? 0.04 : 0.91, 0, true)
      if (heat) {
        l.light(h, 11 * w, SUN, 1.62 + 0.37 * Math.sin(t * 4 + i), 1, 0.21, i)
        l.light(h, 23 * w, FIRE, 1.23)
        l.burst(h, ((t * 0.34 + i * 0.41) % 4) + 0.03, 6 * w, 26, i * 11)
        u.u.flashes.value[i % 5].copy(h)
        u.u.flashEnergy.value[i % 5] = 145
      }
    }
    if (faded) {
      for (let i = 0; i < 220; i++) {
        const z = rand() * 90 + 13
        const rx = rand() - 0.5,
          ry = (rand() - 0.5) * 0.9
        if (Math.abs(rx) < 0.205 && Math.abs(ry) < 0.126) continue
        const p = central(z, rx, ry + pan * 0.012)
        rocks.put(i % 4, p, 0.1 + rand() ** 3 * 1.23, rand() * 4 + t * 0.056, i, rand() > 0.84 ? 0.4 : 0)
      }
    }
    const s = central(11.63, -0.01 + 0.009 * pan, -0.016 + 0.019 * pulse)
    const pose = rot(0.128 + 0.032 * pan, end ? 0.32 : 0.86 + 0.048 * pan, 0.16 - 0.034 * pulse)
    skiff.show(s, pose, 0.78 * w, end ? 0.47 : 0.06, 0.18, 0, step === 'retry' ? 0.65 : 0)
  }
  rocks.end()
  u.end()
}
