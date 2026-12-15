import { flybyCamera, drawCrossing, closeup } from './crossing.js'
import { Relays } from './relay.js'
import { Skiff } from './skiff.js'
import { Shards } from './shards.js'
import { V, unit, pi, tau, mix, clamp, smooth, noise, back } from './math.js'
import { rot } from './stage.js'
import { synchronized, gap, clearRadius, rockX, rockY, timeOf, HZ } from './flight.ts'
import { CYAN, SKY, SUN, EMBER, FIRE, SILK } from './light.js'

const AQUA = [0.08, 0.94, 0.94],
  ICE = [0.44, 0.85, 1.23]
export function predict(f, i) {
  const o = f.course.rocks[i]
  const soon = (o.s - f.s) / f.v
  const t = timeOf(f) + clamp(soon, 0, 3)
  const r = clearRadius(o)
  const dx = rockX(o, t) - f.x,
    dy = rockY(o, t) - f.y
  const miss = Math.hypot(dx, dy) - r
  return { miss, r, dx, dy, soon }
}
// A sequence of squadrons, scaffold carriers and sparse close ships. All lengths
// are expressed in hull units, on the same moving origin as the player's skiff.
function traffic() {
  const r = noise(92030),
    formation = [],
    wings = [],
    dust = [],
    cinders = []
  for (let band = 0; band < 18; band++) {
    const s = band % 2 ? 1 : -1
    const start = band * 115 + 70
    wings.push({
      s: start,
      model: (band + 2) % 3,
      x: s * (band % 4 === 2 ? 35 : 43),
      y: (r() - 0.5) * 28,
      len: band % 4 === 0 ? 91 : 63 + r() * 14,
      bank: (r() - 0.5) * 0.48,
      tilt: r() * 0.128 - 0.054,
      yaw: s * (r() - 0.5) * 0.245,
    })
    wings.push({
      s: start + 92,
      model: (band + 1) % 3,
      x: -s * 27,
      y: (band % 3 ? 1 : -1) * (27 + r() * 11),
      len: 68 + r() * 39,
      bank: r() * 0.33,
      tilt: -r() * 0.125,
      yaw: -s * 0.34,
    })
    if (band % 3 === 1)
      wings.push({
        s: start + 174,
        model: 1,
        x: -s * 42,
        y: 4 + r() * 11,
        len: 61,
        bank: 0.04,
        tilt: -0.07,
        yaw: -s * 0.08,
      })
    for (let i = 0; i < 9; i++) {
      const a = (i / 9 + r() * 0.046) * tau
      const reach = 93 + r() * 158
      const x = Math.cos(a) * reach,
        y = Math.sin(a) * reach * 0.78
      const q = rot(r() * 0.16 - 0.06, 0.13 + r() * 0.38, 0.043 * Math.sin(band))
      for (let j = 0; j < 11; j++) {
        const h = 11.1 + r() * 7.3
        formation.push({
          q,
          s: start + j * 16 + ((i % 3) - 1) * 44,
          x: x + (j - 5) * 6.58,
          y: y + ((j % 4) - 2) * 7.7 + j * 1.68,
          len: h,
          model: (band + i + j) % 3,
          seed: r() * tau,
        })
      }
    }
  }
  for (let i = 0; i < 1100; i++) {
    const a = i * 2.3987,
      reach = 35 + Math.pow(r(), 1.68) * 200
    const x = Math.cos(a) * reach,
      y = Math.sin(a) * reach * 0.822
    const s = r() * 2060 - 42
    const radius = 0.37 + Math.pow(r(), 3.3) * clamp(reach * 0.115, 3.7, 12)
    const roll = (r() - 0.5) * 0.52
    const seed = r() * 24
    const k = i % 4
    cinders.push({ x, y, s, radius, roll, seed, k })
  }
  for (let i = 0; i < 550; i++) {
    const a = r() * tau,
      d = 3.24 + Math.sqrt(r()) * 36
    dust.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, d: r() * 88, size: 0.008 + r() * 0.04 })
  }
  return { formation, wings, dust, cinders }
}

export class FlightScene {
  constructor(u) {
    this.u = u
    const a = traffic()
    Object.assign(this, a)
    this.skiff = new Skiff(u)
    this.rocks = new Shards(u)
    this.pos = V()
    this.tail = V()
  }
  hide() {
    this.skiff.hide()
    this.relays?.hide()
    this.rocks.hide()
  }
  // Distant ships and debris are visual scenery outside the reachable corridor.
  surround(s, t, flee, route, far = 1130) {
    const u = this.u,
      l = u.lights,
      h = this.pos
    const heat = flee ? 0.74 : 0.05
    let k = 0
    for (const [idx, v] of this.wings.entries()) {
      if (v.s < s - 114 || v.s > s + far) continue
      const stricken = flee && idx % 3 !== 1 && (route !== 'carry' || idx % 4 !== 0)
      const a = t * 1.7 + idx * 1.356
      const sway = Math.sin(0.31 * a)
      const upper = stricken && idx % 2
      h.set(
        v.x + sway * 1.67 + (stricken ? Math.sign(v.x) * 26 : 0),
        v.y + Math.sin(t * 0.21 + idx) * 2 + (upper ? 19 : 0),
        s - v.s,
      )
      const q = stricken
        ? rot(v.tilt + 0.27 * Math.cos(idx), v.yaw + 0.27 * sway, v.bank - 0.09 * t)
        : rot(v.tilt, v.yaw, v.bank)
      u.ships.place(v.model, h, q, v.len, stricken ? 0.032 : 0.97 + Math.sin(a) * 0.09, 0, v.s - s < 188)
      if (stricken) {
        const age = (idx * 2.31 + t * 0.83) % 7.4
        const at = this.tail.copy(h)
        at.z += v.len * 0.19
        at.x -= v.len * 0.059
        at.y += v.len * 0.036
        l.burst(at, age, Math.min(9.2, v.len * 0.091), 41, idx)
        l.light(at, v.len * 0.18, FIRE, 1.5 + Math.sin(t * 23 + idx) * 0.42, 1, 0.38, idx * 0.31)
        l.light(at, v.len * 0.48, FIRE, 0.44)
        if (k < 5 && h.z < 40) {
          u.u.flashes.value[k].copy(at)
          u.u.flashEnergy.value[k++] = 490 * (1 + 0.64 * Math.exp(-4 * age))
        }
      }
    }
    for (const v of this.formation) {
      const dist = v.s - s
      if (dist < 16 || dist > far || Math.hypot(v.x, v.y) < 0.15 * dist + 12 || v.seed < 1.43) continue
      const r = flee ? 0.077 * v.seed : 0
      h.set(v.x + Math.sign(v.x) * r * t, v.y + Math.sin(t * 0.18 + v.seed) * 0.81 - r * t, s - v.s)
      u.ships.place(v.model, h, v.q, v.len, 0.82 + 0.15 * Math.cos(t * 5 + v.seed))
      if (flee && v.seed < 1.51) l.burst(h, (v.seed * 40 + t) % 5.8, 14, 22, (v.seed * 512) | 0)
    }
    for (const [j, v] of this.cinders.entries()) {
      if (!flee && j % 4 !== 0) continue
      if (
        v.s < s - 26 ||
        v.s > s + (flee ? 599 : 450) ||
        (route === 'carry' && j % 5 !== 1) ||
        (route === 'return' && j % 4 === 3)
      )
        continue
      const d = flee ? 1 : 1.72
      h.set(v.x * d, v.y * d, s - v.s)
      this.rocks.put(
        flee ? v.k : v.k % 3,
        h,
        v.radius * (flee ? 1 : 0.64),
        t * v.roll,
        v.seed,
        heat * (j % 5 === 2 ? 1 : 0),
      )
    }
  }
  drift(fx, fy, s, boost, flee) {
    const { lights: l } = this.u
    for (let i = 0; i < this.dust.length; i++) {
      const d = this.dust[i]
      const z = ((s + d.d) % 88) - 81
      const p = this.pos.set(d.x + fx * 0.62, d.y + fy * 0.62, z)
      if (!l.visible(p)) continue
      const b = this.tail.copy(p)
      b.z -= 0.28 + boost * 3.76
      const amber = flee && i % 4 === 1
      const power = (0.47 + 0.85 * boost) * smooth(-81, -37, z)
      l.line(p, b, d.size, amber ? FIRE : ICE, power * (amber ? 2.2 : 0.76), 0.003, 0, 0.84)
    }
  }
  gate(g, s, t, next, leg, f) {
    const u = this.u,
      l = u.lights
    const p = this.pos.set(g.x, g.y, s - g.s)
    const r = g.r
    if (p.z > 9 || p.z < -537) return
    const power = (next ? 1 : 0.33) * smooth(8, -3, p.z)
    const wide = clamp(0.068 - 0.00253 * p.z, 0.074, 0.57)
    const close = f.course.deep && next && leg !== 'contact' && (g.s - f.s) / f.v < 1.8
    const color = close && !synchronized(f) ? FIRE : leg === 'carry' ? ICE : AQUA
    l.halo(p, back, r, color, 2.08 * power, wide * 1.69)
    l.halo(p, back, r * 0.963, color, 0.93 * power, wide * 0.46)
    const m = this.tail,
      a = V()
    for (let i = 0; i < 4; i++) {
      const k = i * pi * 0.5
      const angle = k + t * 0.51
      l.halo(p, back, r * 1.065, color, 2.22 * power, wide, k + 0.12, 0.102)
      l.halo(p, back, r * 1.27, ICE, 0.71 * power, wide * 0.55, angle, 0.044)
      const x = Math.cos(k),
        y = Math.sin(k)
      m.set(p.x + x * r, p.y + y * r, p.z)
      a.copy(m)
      a.z -= 0.88
      l.line(m, a, 0.138, SILK, power, 0.008)
      l.light(m, Math.max(0.74, -p.z * 0.016), SKY, 1.52 * power)
      if (next && p.z > -120) {
        for (let j = -3; j <= 3; j++) {
          const ak = k + j * 0.043
          m.set(p.x + Math.cos(ak) * r * 1.14, p.y + Math.sin(ak) * r * 1.14, p.z)
          a.copy(m)
          a.x += Math.cos(ak) * r * (j === 0 ? 0.153 : 0.062)
          a.y += Math.sin(ak) * r * (j === 0 ? 0.153 : 0.062)
          l.line(m, a, 0.044, ICE, power)
        }
      }
    }
    if (leg === 'return' && p.z <= 0) {
      const d = g.x < 0 ? -1 : 1
      const c = m.set(p.x + d * 10, p.y + 2, p.z - 5)
      u.ships.place(0, c, rot(0.27, -0.36 * d, t * 0.038), 12, 0.08)
      c.y += 1.4
      l.light(c, 3.18, SUN, power * (1.36 + Math.sin(5 * t)))
    }
  }
  // Lit navigation beacons answer the player. A slow rendezvous starts a pair,
  // a fast pass starts a single ship. Drift into the convoy after the flyby.
  escort(f, t) {
    const u = this.u,
      l = u.lights,
      p = V(),
      b = V()
    for (const event of f.events) {
      if (event.k !== 'gate') continue
      const g = f.course.gates[event.index]
      const sign = g.x < 0 ? -1 : 1
      const age = t - event.step / HZ
      const pair = !f.course.deep || event.bonus
      const portrait = clamp((1.5 - u.aspect) * 0.91)
      for (let j = 0; j < (pair ? 2 : 1); j++) {
        const k = age - 0.48 * j
        if (k < 0 || k > 11.5) continue
        const side = j ? -sign : sign
        const dock = smooth(0, 1.37, k)
        const leave = smooth(2.2, 7.85, k)
        const angle = event.index * 1.715 + 1.102 * j
        const w = mix(g.x + side * 10, f.x + side * (10.2 - 3.9 * portrait + j * 2.6), dock)
        const h = mix(g.y + 2, f.y + 0.42 + 1.21 * j + 0.42 * Math.sin(t * 2 + angle), dock)
        p.set(
          w + side * leave * (41 + 9 * Math.sin(angle)),
          h + leave * (19 + Math.cos(angle) * 29),
          -5 - (12 + j * 5) * dock - (k > 2.2 ? Math.pow(k - 2.2, 1.95) * 6.3 : 0),
        )
        const course = rot(
          0.27 * (1 - dock) + leave * 0.14,
          -0.36 * side * (1 - dock) - side * leave * 0.28,
          0.05 * Math.cos(t + angle) + side * 0.27 * (1 - leave) * leave,
        )
        const thrust = 0.14 + smooth(0, 0.48, k) * (1.22 + 1.2 * smooth(1.9, 2.9, k))
        const len = j ? 8.3 : 12
        u.ships.place(j, p, course, len, thrust, 0.23, true)
        b.set(0, len * 0.105, 0)
          .applyQuaternion(course)
          .add(p)
        l.light(b, 1.66, AQUA, 0.86 + 0.31 * Math.cos(t * 14))
        if (k < 0.86) {
          b.set(f.x, f.y, 0.15)
          l.line(b, p, 0.072, AQUA, 1.4 * (1 - k / 0.86), 0.056, 0, 0.21)
          b.lerp(p, smooth(0, 0.75, k))
          l.light(b, 0.96, SILK, 1.83 * (1 - k / 0.86))
        }
        b.set(0, 0, len * 0.49)
          .applyQuaternion(course)
          .add(p)
        l.light(b, 1.1 + len * 0.21, SKY, 1.2 * thrust)
        if (k > 1.8) {
          p.copy(b)
          p.z += Math.min(41, (k - 1.8) * 14)
          l.line(b, p, 0.37, AQUA, 0.77 * leave, 0.038, 0, 1)
        }
      }
    }
  }
  render(f, opening = 1) {
    const u = this.u,
      c = f.course,
      t = timeOf(f),
      s = f.s,
      flee = c.id !== 'contact'
    const now = t - (1 - opening) * 3,
      arrive = smooth(c.length - 128, c.length, s)
    const d = 1 - smooth(0, 1, opening)
    const a = u.aspect
    const mobile = clamp((1.31 - a) / 0.91)
    const shake = u.reduced ? 0 : Math.exp((-9 * (f.step - f.hit)) / HZ)
    const boost = f.boost,
      lean = f.vx / c.turn,
      tilt = f.vy / c.turn
    const phone = clamp(0.97 / a, 1, 1.81)
    const clip = clamp(0.55 + 0.42 * a, 0.77, 1)
    const z = 11.23 * phone
    const roll = u.reduced ? 0 : 0.042 * lean + shake * 0.085 * Math.cos(t * 35)
    const x = f.x,
      y = f.y
    const eye = V(
      x - 0.67 * lean + shake * 0.58 * Math.sin(now * 82),
      y + 3.32 * phone + 0.24 * boost - 0.38 * tilt + shake * 0.44 * Math.sin(now * 61),
      z + 0.29 * boost,
    )
    const look = V(x + 0.83 * lean, y + 1.32 * phone + 0.69 * tilt, -24)
    // A late lateral approach should keep the skiff and the object in frame,
    // especially in portrait. Move the camera, never the pilot or the scan.
    if (!flee && arrive > 0) {
      const pan = arrive * arrive
      const reach = Math.max(0, Math.hypot(x * 0.95, y * 0.41) - 2)
      eye.z += pan * reach * (0.24 + mobile * 1.52)
      const target = V(0.49 * x, 0.5 * y + 1.11, -5.5)
      look.lerp(target, pan)
    }
    if (d && !u.reduced) {
      const angle = d * 1.77
      eye.set(x + z * Math.sin(angle), y + 3.32 * phone - d * 2.16, z * Math.cos(angle))
      look.set(x, y + 1.32 * phone - d * 1.54, -24 * (1 - d) ** 5)
    }
    if (flee) flybyCamera(u, f, eye, look)
    const fov = 51 + (u.reduced ? 0 : 3.61 * closeup(f)) + mobile * 6 + (u.reduced ? 1.6 : 9.3) * boost
    const flyS = s + d * -40
    u.begin(23 + now, eye, look, fov, roll - d * 0.11)
    if (c.id === 'return')
      u.u.jCenter.value.copy(unit(-0.54 - 0.1 * arrive, -0.36 + 0.088 * Math.sin(t * 0.084), -1))
    else if (c.id === 'carry') u.u.jCenter.value.copy(unit(0.88, 0.28 + 0.05 * Math.sin(t * 0.096), -1))
    else u.u.jCenter.value.copy(unit(0.784, -0.026 + 0.033 * Math.sin(t * 0.046), -1))
    u.u.starScale.value = 0.76
    u.glare = 0.27 + 0.13 * boost
    u.flash = shake * 0.21
    this.rocks.hide()
    this.surround(flyS, now, flee, c.id)
    if (c.id === 'carry') {
      if (!this.relays) this.relays = new Relays(u)
      this.relays.render(f, flyS, now)
    } else this.relays?.hide()
    if (c.id === 'return') this.escort(f, t)
    this.drift(x, y, flyS + 52, boost, flee)
    const q = rot(
      0.259 * tilt + 0.014 * Math.sin(t * 1.87),
      -0.211 * lean,
      -0.58 * lean + 0.014 * Math.sin(t * 2.16),
    )
    const hero = V(x, y + 0.032 * Math.cos(t * 1.72), 0)
    this.skiff.show(hero, q, clip * 0.937, boost, lean, shake, f.damage / 3, 0)
    if (flee) drawCrossing(u, f)
    const l = u.lights
    for (let i = Math.max(0, f.rock - 2); i < c.rocks.length; i++) {
      const o = c.rocks[i],
        dist = o.s - flyS
      if (dist > 395) break
      if (dist < -4) continue
      const danger = dist < 101 && dist > 0 && predict(f, i).miss < 0.35
      const p = this.pos.set(rockX(o, t), rockY(o, t), -dist)
      this.rocks.put(
        o.kind,
        p,
        o.r,
        t * o.roll,
        i * 1.544,
        0.68 * flee * (i % 3 === 1 ? 1 : 0.24),
        danger ? 0.28 + 0.21 * Math.sin(5.9 * t) : 0,
      )
    }
    this.rocks.end()
    for (let i = Math.max(0, f.target - 1); i <= Math.min(f.target + 1, c.gates.length - 1); i++)
      this.gate(c.gates[i], flyS, t, i === f.target, c.id, f)
    const milestone = this.pos.set(0, 0, flyS - c.length - 12)
    if (!flee) {
      const size = 6.35
      u.probe.set(milestone, unit(0.77, 0.29, -0.52), size)
      if (c.deep && f.focus > 0 && f.focus < 1) {
        const spin = t * 1.23
        const p = this.tail.copy(milestone)
        const n = unit(0.12, 0.14, 1)
        p.y += 0.64 * Math.sin(spin)
        l.halo(p, n, 4.64, ICE, 0.51, 0.103, spin, f.focus)
        l.line(hero, milestone, 0.088, CYAN, 0.38, 0.14, 1)
      }
      const r = clamp((c.length - s) * 0.026, 1, 29)
      const p = this.tail.copy(milestone)
      p.x -= 1.62
      p.y += 0.72
      p.z += 2.1
      l.light(p, r * 1.4, SILK, 1.17 + Math.sin(now * 4) * 0.12)
      l.light(p, r * 4, ICE, 2.1, 3)
    } else {
      l.halo(milestone, back, 25, AQUA, 1.72, 0.8)
      l.halo(milestone, back, 25.8, ICE, 0.71, 0.6)
      for (let i = 0; i < 16; i++) {
        const k = t * 0.038 + (i * tau) / 16
        this.tail.set(27 * Math.cos(k), 27 * Math.sin(k), milestone.z)
        u.ships.place(i % 3, this.tail, rot(0.006, 0.115, k), 16, 1.49)
      }
      l.light(milestone, 92, AQUA, 0.12 + 0.12 * arrive)
    }
    for (let i = f.events.length - 1; i >= 0; i--) {
      const ev = f.events[i],
        age = (f.step - ev.step) / HZ
      if (age > 2) break
      if (ev.k === 'gate' || ev.k === 'scan') {
        u.flash += 0.044 * Math.exp(-6 * age)
        const r = 1 + 6 * age
        if (ev.k === 'scan') l.halo(milestone, back, 3 + age * 17, SKY, 1.51 * Math.exp(-2.1 * age), 0.43)
        l.halo(hero, back, r, AQUA, 0.92 * Math.exp(-3.4 * age), 0.13)
      } else if (ev.k === 'hit' || ev.k === 'crossed') {
        const p = this.pos.copy(hero)
        p.x += i % 2 ? 1.35 : -1.35
        p.z += 0.65
        l.burst(p, age, 0.87, 41, i)
      }
    }
    if (f.damage > 0) {
      const p = this.pos
        .set(f.damage === 1 ? 1.72 : -1.53, 0.29, 1.04)
        .applyQuaternion(q)
        .add(hero)
      l.light(p, 0.66, FIRE, 0.63 + 0.23 * Math.sin(t * 24))
      for (let i = 0; i < 14; i++) {
        const k = (i / 14 + t * 2) % 1
        const b = this.tail.copy(p)
        b.z += k * 3.7
        b.x += Math.sin(i * 355) * k
        b.y += 0.91 * k * Math.cos(i)
        l.light(b, 0.11 * (1 - k), SUN, 1.35 * (1 - k))
      }
    }
    u.end()
  }
}
