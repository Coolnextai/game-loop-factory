import * as T from 'three'
import { V, noise, tau, unit, clamp, smooth, mix, pi, back } from './math.js'
import { Phantom } from './phantom.js'
import { rot } from './stage.js'
import { CYAN, SKY, SUN, EMBER, FIRE, SILK, VIOLET } from './light.js'
import {
  departed,
  active,
  upcoming,
  obscured,
  current,
  helpFor,
  slowed,
  bounded,
  pair,
  remaining,
  CLEAR,
  victory,
} from './rules.ts'

const DEBRIS_COUNT = 870
const ice = [0.07, 0.42, 1]
const dull = [0.063, 0.16, 0.28]
const pulse = [0.65, 0.85, 1.1]
const honey = [1.3, 0.39, 0.062]
const axis = unit(-0.07, 0.61, -0.79)
const safe = unit(0.14, 0.22, 0.967)
const before = V(0, 0, 0)
const rad = pi / 180
function arrange(group) {
  const r = noise(group * 8311 + 971839)
  const list = []
  const add = (x, y, z, length, type, hero = false) => {
    const offset = group - 0.5
    const dist = Math.hypot(x, y * 1.5, z * 0.27) + 0.95 * r()
    const yaw = 0.194 + 0.088 * r() + 0.038 * offset
    list.push({
      x,
      y,
      z,
      length,
      type,
      hero,
      dist,
      q: rot(0.037, yaw - 0.093, (r() - 0.5) * 0.23),
      seed: r() * tau,
      dir: x === 0 ? (group % 2 === 0 ? -1 : 1) : Math.sign(x),
      speed: 0.78 + r() * 0.37,
    })
  }
  add(0, -0.44, 9.55, 8.77, group % 3, true)
  add(-5.8, 1.32, 4.7, 6.6, (group + 1) % 3, true)
  add(5.86, 1.66, 3.77, 6.68, (group + 2) % 3, true)
  add(-0.3, 2.36, -3.2, 6.5, 0, true)
  for (let a = 0; a < 4; a++) {
    const side = a % 2 === 0 ? -1 : 1
    const alt = a < 2 ? -1 : 1
    for (let row = 0; row < 9; row++) {
      for (let column = 0; column < 11; column++) {
        const x = side * (0.84 + 1.44 * column + 0.145 * row)
        const z = -14 + 3.27 * row + Math.abs(x) * 0.44 + alt * 0.36
        const y = alt * (3.32 + 0.117 * column + 1.18 * (((row + column) % 3) - 1)) + 0.071 * z
        const big = column % 4 === 1 && row % 3 === 1
        add(
          x + (r() - 0.5) * 0.54,
          y + (r() - 0.5) * 0.43,
          z + 0.66 * (r() - 0.5),
          big ? 3.46 + r() * 0.27 : 0.98 + r() * 0.79,
          (column + a) % 3,
        )
      }
    }
  }
  // The first losses are near the point of closest approach. The same ships disappear
  // in the battle, in the film replay, and in the Playfold whitebox.
  list.sort((a, b) => a.dist - b.dist)
  return list
}
function fragments(scene) {
  const g = new T.OctahedronGeometry(1, 0)
  const material = new T.MeshBasicMaterial({ color: 0xffffff })
  const m = new T.InstancedMesh(g, material, DEBRIS_COUNT)
  m.frustumCulled = false
  m.count = 0
  m.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(m)
  return m
}
export class Field {
  constructor(universe) {
    this.u = universe
    this.wings = Array.from({ length: 5 }, (_, i) => arrange(i))
    this.centers = Array.from({ length: 5 }, () => V())
    this.spreads = new Float32Array(5)
    this.rates = new Float32Array(5)
    this.lost = new Int32Array(5)
    this.dead = new Float32Array(2000)
    this.shard = fragments(universe.scene)
    this.phantom = new Phantom(universe)
    this.fragments = []
    const r = noise(902311)
    for (let i = 0; i < 192; i++)
      this.fragments.push({
        v: unit(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(r() * 1.2 + 0.28),
        hot: r(),
        size: r() * 0.25 + 0.024,
        spin: r() * 12 - 6,
      })
    this.drop = V()
    this.approach = V()
    this.mat = new T.Matrix4()
    this.scale = V()
    this.col = new T.Color()
    this.q = new T.Quaternion()
    this.craft = V()
    this.scratch = V()
    this.way = V()
    this.tip = V()
    this.forward = V()
    this.tail = V()
    this.future = V()
    this.qDir = new T.Quaternion()
    this.orient = new T.Euler(0, 0, 0, 'YXZ')
    this.overlay = 1
    this.size = 1
    this.film = false
  }
  hide() {
    this.shard.visible = false
    this.phantom.hide()
  }
  layout(f, film) {
    const u = this.u,
      t = f.t
    this.f = f
    this.film = film
    const aspect = u.aspect
    const thin = aspect < 0.925 && !film
    this.portrait = thin
    this.phantom.anchor.set(0, thin ? -3.12 : -1.18, 2.6)
    const zoom = film ? 1 : clamp(aspect / 1.59, 0.26, 1)
    this.size = thin ? clamp(aspect * 1.11, 0.37, 1) : mix(0.47, 1, zoom)
    const xs = film ? 1 : clamp(aspect / 1.72, 0.48, 1.45)
    const h = thin ? Math.min(1.7, 1 + (0.57 - aspect) * 0.9) : 1
    if (thin) {
      const x = 22.55 * aspect
      this.centers[0].set(0, 19.4, -17.5)
      this.centers[1].set(-x * 1.21, 3.17, -2.6)
      this.centers[2].set(x * 1.21, 3.17, -2.6)
      this.centers[3].set(-x, -11.4, 16.3)
      this.centers[4].set(x, -11.4, 16.3)
    } else {
      this.centers[0].set(-51.2 * xs, 13.45, -17.8)
      this.centers[1].set(0, 13.45, -17.8)
      this.centers[2].set(51.2 * xs, 13.45, -17.8)
      this.centers[3].set(-23.6 * xs, -10.35, 16.5)
      this.centers[4].set(23.6 * xs, -10.35, 16.5)
    }
    this.aspectScale = film ? 1 : Math.min(1.32, aspect / 1.67)
    this.active = current(f) || f.schedule.waves[0]
    this.evacuate = Math.max(0, t - f.schedule.exit)
    this.thrust = this.evacuate * this.evacuate * (victory(f) ? 15 : 9)
    this.lost.fill(0)
    this.spreads.fill(0)
    this.rates.fill(0)
    this.dead.fill(-1)
    for (const x of f.results) {
      const n = this.lost[x.group]
      const k = x.group * 400
      for (let i = 0; i < x.loss; i++) this.dead[k + n + i] = x.at + i * 0.00178
      this.lost[x.group] += x.loss
    }
    for (const o of f.all) {
      if (t > o.until + 1 || t < o.t) continue
      const step = at => smooth(0, CLEAR, at - o.t) * smooth(0.87, 0, at - o.until)
      const x = step(t)
      if (x >= this.spreads[o.group]) {
        this.spreads[o.group] = x
        this.rates[o.group] = (x - step(t - 0.02)) * 50
      }
    }
    this.guide = clamp(h, 0.45, 1.3)
    return this
  }
  // Position is a continuous piecewise trajectory through the actual targeted formations.
  // Until the public signal clears the silhouette never points toward a secretly correct target.
  source(w, out) {
    const g = w.i % 2 === 0 ? 1 : -1
    const x = this.portrait ? 0.6 : 1
    return out.set(
      (18 + 7 * Math.sin(w.i * 1.67)) * g * this.aspectScale * x,
      this.portrait ? 40 : 30,
      -48 + 10 * Math.sin(w.i * 0.57),
    )
  }
  point(w, t, out, record = this.f) {
    const hits = w.hits,
      first = hits[0].at
    const place = group => (group === record.diverted[w.i] ? this.phantom.anchor : this.centers[group])
    const echo = record.deflected[w.i]
    if (echo != null && t >= echo) {
      const f = t - echo
      this.point(w, echo - 0.00001, out, record)
      const side = w.i % 2 ? -1 : 1
      out.x += Math.sin(f * 3) * side * 32 * this.aspectScale
      out.y += f * (20 + 21 * f)
      out.z -= f * 58
      return out
    }
    const origin = this.source(w, this.way)
    if (t < first) {
      const visible = Math.min(w.clear, record.calibrated[w.i] ?? Infinity)
      const duration = first - Math.max(w.start, visible)
      const a = Math.max(0, first - t)
      const p = clamp(1 - a / Math.max(0.1, duration))
      const k = 0.31 * smooth(0, 1, p) + 0.69 * smooth(0.64, 1, p)
      return out
        .copy(origin)
        .lerp(place(hits[0].group), k)
        .addScaledVector(back, -0.83 * a * a)
    }
    for (let i = 1; i < hits.length; i++) {
      const to = hits[i],
        from = hits[i - 1]
      if (t < to.at) {
        const a = (t - from.at) / (to.at - from.at)
        const u = 0.42 * a + 0.58 * smooth(0.085, 0.915, a)
        return out.copy(place(from.group)).lerp(place(to.group), u)
      }
    }
    const last = hits[hits.length - 1]
    const prev = hits.length > 1 ? place(hits[hits.length - 2].group) : origin
    const now = place(last.group)
    const k = Math.max(0, t - last.at)
    return out.copy(now).addScaledVector(this.scratch.copy(now).sub(prev).normalize(), k * (0.35 + k) * 77)
  }
  scene(t, eye, look, fov, bank, overlay) {
    const u = this.u,
      f = this.f
    this.overlay = overlay
    u.begin(t, eye, look, fov, bank)
    u.u.jCenter.value.copy(unit(0.435, 0.055, -1))
    u.u.starScale.value = f.spec.light === 'eclipse' ? 1.52 : 1
    this.shard.count = 0
    this.shard.visible = true
    u.low = slowed(f) ? 0.72 : f.spec.light === 'ice' ? 0.53 : 0
    u.glare *= this.film ? 1 : 0.67
    for (let g = 0; g < 5; g++) {
      u.u.flashes.value[g].copy(this.centers[g])
    }
    for (const hit of f.results) {
      const age = t - hit.at
      if (age < 3.35 && hit.loss) {
        u.u.flashEnergy.value[hit.group] +=
          f.spec.activity * 14.7 * Math.exp(-age * 2.19) * clamp(hit.loss / 90)
        u.flash += f.spec.activity * 0.092 * Math.exp(-age * 7) * clamp(hit.loss / 90)
      }
    }
  }
  render() {
    const { f, u } = this
    const t = f.t
    for (let g = 0; g < 5; g++) this.fleet(g, t)
    this.route(t)
    this.collisions(t)
    this.finale(t)
    const m = this.shard
    m.visible = m.count > 0
    if (m.visible) {
      m.instanceMatrix.needsUpdate = true
      m.instanceColor.needsUpdate = true
    }
    u.end()
  }
  fleet(g, t) {
    const u = this.u,
      lights = u.lights,
      ships = this.wings[g],
      f = this.f
    const rate = this.rates[g]
    const spread = this.spreads[g],
      s = this.size
    const away = g === departed(f) ? t - f.schedule.waves[8].start : 0
    const escape = Math.max(away, this.evacuate)
    const center = this.centers[g]
    if (away > 3.1) return
    const boost = 1.12 + Math.abs(rate) * 1.03 + Math.min(escape * 4, 6.2)
    for (let i = 0; i < 400; i++) {
      const dead = this.dead[400 * g + i]
      const item = ships[i],
        p = this.craft
      const { x, y, z, hero, length, dir } = item,
        distance = spread * item.speed
      const alt = y >= 0 ? 1 : -1
      p.set(
        x + dir * distance * (this.portrait ? 5.85 : 7.75),
        y + distance * alt * 3.2 + Math.sin(t * 0.62 + item.seed) * 0.16,
        z - distance * 4.1,
      )
      p.multiplyScalar(s).add(center)
      if (dead >= 0 && dead <= t) {
        const age = t - dead
        if (age < 2.82 && (hero || i % 6 === 0))
          lights.burst(p, age + 0.001, length * s * 0.403 * Math.sqrt(f.spec.activity), hero ? 48 : 4, i)
        continue
      }
      if (away > 0) {
        const v = away * away * 54 * item.speed
        p.z -= v
        p.y += v * 0.126
        p.x -= v * 0.37
      }
      p.z -= this.thrust * item.speed
      p.y += this.thrust * (0.12 + 0.1 * alt)
      p.x -= this.thrust * 0.142
      const q = this.q.copy(item.q)
      if (Math.abs(rate) > 0.06) {
        this.qDir.setFromEuler(this.orient.set(rate * alt * 0.07, rate * dir * -0.131, rate * dir * -0.102))
        q.premultiply(this.qDir)
      }
      const l = length * s
      u.ships.place(item.type, p, q, l, boost * (hero ? 1 : 1.22), spread, hero && this.film)
      if (hero || (Math.abs(rate) > 0.08 && i % 4 === 0) || (escape > 0 && i % 3 === 0)) {
        const a = this.future.copy(back).applyQuaternion(q)
        const e = this.tip.copy(p).addScaledVector(a, l * 0.441)
        const b = this.tail
          .copy(e)
          .addScaledVector(a, l * (0.27 + 0.076 * boost) + Math.min(escape * escape * 17, 50))
        b.x -= dir * rate * 0.24
        lights.line(e, b, l * 0.12, ice, boost * 0.56, 0.003, 0, 1)
        if (hero) lights.light(e, l * 0.54, CYAN, boost * 0.45, 3)
      }
    }
  }

  path(a, b, time, shade, bright, scale = 1) {
    const p = this.tip,
      q = this.tail
    const n = Math.max(4, Math.ceil(a.distanceTo(b) / 2.1))
    const drift = (time * 1.9) % 1
    for (let i = -1; i < n; i++) {
      const u = (i + drift) / n
      if (u < 0.02 || u > 0.96) continue
      p.copy(a).lerp(b, u)
      q.copy(a).lerp(b, Math.min((i + 0.59 + drift) / n, 0.967))
      this.u.lights.line(p, q, 0.245 * scale, shade, bright)
    }
  }
  route(t) {
    const { u, f } = this
    const w = this.active,
      l = u.lights
    const next = upcoming(f)
    const fog = obscured(f)
    const t0 = w.start
    this.point(w, t, this.drop)
    this.phantom.update(f, w, this.size, this.portrait)
    const view = this.overlay && !this.film
    const echo = f.deflected[w.i]
    if (fog) {
      const time = t - w.start
      const opacity = 0.08 + 0.34 * smooth(0, 0.61, time)
      for (const g of remaining(f)) {
        const center = this.centers[g]
        const pos = this.tip.copy(this.drop).lerp(center, 0.165 + 0.1 * Math.sin(time * 1.6 + g))
        pos.y += Math.sin(t * 4.1 + g) * 0.9
        l.light(pos, 8 * this.size, VIOLET, opacity * 1.32)
        l.light(pos, 19 * this.size, VIOLET, opacity, 3)
        l.line(pos, this.drop, 0.14 * this.size, VIOLET, 0.39, 0.02, 0, 1)
      }
    }
    const syncTime = f.calibrated[w.i]
    if (syncTime != null && t - syncTime < 1.52) {
      const age = t - syncTime
      const color = (1 - age / 1.52) * 0.8
      l.halo(this.drop, safe, age * 56, CYAN, color, 0.62)
      l.light(this.drop, 1 + age * 46, SKY, color, 2, age, 3, 0.012)
    }
    if (view && active(f) && t >= t0) {
      const groups = remaining(f)
      const pulse = 0.85 + 0.15 * Math.sin(t * 7)
      let a = this.drop
      for (let k = 0; k < groups.length; k++) {
        const g = groups[k],
          c = g === f.diverted[w.i] ? this.phantom.anchor : this.centers[g],
          hold = helpFor(f, g)
        if (!f.units[g] && !fog) continue
        const sign = hold ? CYAN : fog ? VIOLET : SUN
        const size = this.size * (this.portrait ? 0.85 : 1)
        this.path(
          a,
          c,
          t,
          sign,
          this.overlay * (fog ? 0.76 : k ? 0.78 : 1.54) * pulse,
          this.portrait ? 0.7 : 1,
        )
        const until = w.hits[f.index + k]?.at - t
        const r = hold ? 9 : fog ? 10 : 7.7 + 2.7 * smooth(0, 2, until)
        l.halo(c, safe, r * size, sign, 0.95 * this.overlay, 0.135 * size, t * 1.3, 0.32)
        l.halo(c, safe, r * size, sign, 0.95 * this.overlay, 0.135 * size, t * 1.3 + pi, 0.32)
        if (!fog) a = c
      }
    }
    const age = t - w.hits[w.hits.length - 1].at
    if (age > 1.34 || t < 0.08 || (echo != null && t - echo > 1.67)) return
    const width = this.film ? 0.68 : 0.91
    this.point(w, t - 0.014, this.tail)
    this.point(w, t + 0.014, this.future)
    this.forward.copy(this.tail).sub(this.future).normalize()
    if (this.forward.lengthSq() < 0.1) this.forward.copy(axis)
    const d = u.cam.position.distanceTo(this.drop)
    const k = clamp((d - 3) / 11)
    const size = this.size * (1.63 + 2.4 * smooth(9, 70, d))
    u.probe.set(this.drop, this.forward, size)
    const recede = smooth(1.34, 0.71, age)
    const speed = clamp(this.future.distanceTo(this.tail) * 0.45)
    const color = echo == null ? SILK : CYAN
    const strength = (this.film ? 1 : 1.2) * k * recede
    const sign = echo == null ? SUN : SKY
    l.light(this.drop, (4 + 10 * k) * this.size, color, 1.02 * strength)
    l.light(this.drop, (18 + 17 * k) * this.size, sign, (0.63 + 0.75 * speed) * strength, 3)
    l.light(this.drop, (4 + 1.51 * speed) * this.size, sign, 2.28 * strength)
    if (this.film && d < 12) {
      this.tip.copy(this.drop).addScaledVector(this.forward, -0.357 * size)
      this.tip.y += 0.22 * size
      l.light(this.tip, 0.296 * size, SILK, 1.45)
    }
    const fade = clamp((t + 0.15 - t0) * 1.24)
    const samples = 48
    let a = this.tail.copy(this.drop),
      b = this.tip
    for (let j = 1; j <= samples; j++) {
      const lt = j / samples,
        power = 0.1 + (1 - lt) ** 2
      this.point(w, t - lt * 0.98, b)
      const level = fade * power * (0.23 + 0.94 * speed)
      if (b.distanceToSquared(a) > 0.00001) {
        const thick = (0.47 + 0.36 * speed) * (1 - 0.87 * lt) * width
        l.line(a, b, thick, color, level * 2.65)
        l.line(a, b, thick * 2.45, sign, level * 0.71)
      }
      const tmp = b
      b = a
      a = tmp
    }
    if (echo != null) {
      const dt = t - echo
      this.point(w, echo, this.tip)
      const z = this.tip
      const radius = 4 + dt * 70,
        force = Math.exp(-dt * 2)
      l.light(z, radius, SKY, 2.8 * force, 2, dt, 74, 0.015)
      l.light(z, radius * 0.86, CYAN, 1.3 * force, 2, dt, 38, 0.005)
      l.light(z, 55, CYAN, 1.26 * force)
      l.halo(z, axis, radius, SKY, 2.5 * force, 0.83)
      u.flash += force * 0.13
    }
  }
  collisions(t) {
    const { f, u } = this,
      l = u.lights
    for (const o of f.all) {
      const dt = t - o.t
      if (dt < 0 || dt > 1.4 || t > o.until) continue
      const p = this.centers[o.group]
      const k = Math.exp(-2.16 * dt)
      l.halo(p, safe, (2 + dt * 22) * this.size, CYAN, 1.46 * k, 0.327)
      l.light(p, 15 * this.size, CYAN, k * 0.46)
    }
    for (const h of f.results) {
      const age = t - h.at
      if (age > 4.85 || age < 0 || h.method === 'echo' || h.method === 'counter') continue
      const p = this.centers[h.group]
      const power = clamp(h.loss / 99)
      if (h.loss > 0) {
        const size = this.size * (2.84 + 1.79 * power) * Math.sqrt(f.spec.activity)
        l.burst(p, age + 0.002, size, Math.min(187, Math.floor(137 * f.spec.activity)), 4 + 31 * h.group)
        if (age < 1.7) {
          const k = 1 - smooth(0, 1.7, age)
          l.halo(p, axis, Math.pow(age, 0.8) * 22 + 0.32, FIRE, 1.55 * k, 0.53)
          l.light(p, 44, SUN, 1.87 * k, 3)
          l.light(p, 16, SUN, 0.6 * k)
        }
        if (this.u.level || age < 2.4) this.breakup(h.group, p, age, size)
      } else if (age < 1.48 && h.left > 0) {
        const glow = Math.exp(-2 * age)
        l.light(p, 16 * this.size, SKY, glow * 1.55)
        l.light(p, 43 * this.size, CYAN, glow * 1.25, 3)
        l.light(p, (6 + age * 22) * this.size, CYAN, 0.79 * glow, 2, age, 4, 0.005)
        for (let j = 0; j < 3; j++) {
          l.halo(
            p,
            unit(0.12 + j * 0.09, 0.61, 0.83),
            this.size * (age * (12 + 3 * j) + 1.5),
            SKY,
            1.21 * glow,
            0.26,
            j * 2.08 + age * 1.95,
            0.69,
          )
        }
      }
    }
  }
  breakup(group, p, age, size) {
    const mesh = this.shard
    const q = this.q
    const tint = this.col
    const count = this.u.level === 0 ? 66 : 142
    for (let i = 0; i < count && mesh.count < DEBRIS_COUNT; i++) {
      const bit = this.fragments[(i + group * 17) % this.fragments.length]
      const d = Math.pow(age + 0.02, 0.73) * size * 3.08
      const a = this.tip.copy(p).addScaledVector(bit.v, d)
      const w = 0.36 * bit.size * size * (1 - smooth(3.21, 4.85, age))
      q.setFromEuler(this.orient.set(bit.v.x * age * 7, bit.spin * age, bit.v.y * age * 9))
      this.mat.compose(a, q, this.scale.set(w, w * 0.38, w * 1.9))
      const heat = Math.exp(-age * (1.2 + bit.hot)) * bit.hot
      tint.setRGB(0.015 + 2.13 * heat, 0.036 + 0.447 * heat, 0.06 + 0.019 * heat)
      mesh.setColorAt(mesh.count, tint)
      mesh.setMatrixAt(mesh.count++, this.mat)
    }
  }
  finale(t) {
    const age = this.evacuate
    if (age <= 0) return
    const { u, f } = this,
      l = u.lights
    const warp = smooth(0, 1.76, age)
    const tone = victory(f) ? CYAN : SUN
    const strength = clamp(1 - (age - 1.34) * 0.43)
    const p = V(0, 0, -32 - 4 * age)
    const radius = 3 + Math.pow(age, 0.91) * 32
    l.light(p, radius, tone, 1.81 * strength, 2, age, 14, 0.048)
    l.light(p, radius * 0.985, tone, 0.73 * strength, 2, age, 17, 0.035)
    l.light(p, radius * 1.85, tone, 0.61 * strength)
    l.light(p, radius * 1.63, tone, 1.1 * strength, 3)
    l.halo(p, axis, radius, FIRE, 1.21 * strength, 0.93)
    for (let i = 0; i < 190; i++) {
      const a = (tau * i) / 190,
        h = this.fragments[i]
      const amp = 0.21 + 0.79 * h.hot
      const b = this.tip.set(Math.cos(a), Math.sin(a), 0.1 * h.v.z)
      const c = this.tail.copy(p).addScaledVector(b, radius * (0.9 + 0.21 * amp))
      b.multiplyScalar(radius * (0.77 + 0.14 * amp)).add(p)
      l.line(c, b, 0.171, tone, strength * amp, 0.027, 0, 1)
    }
    const hitBoost = Math.exp(-Math.abs(age - 1.18) * 4)
    u.flash += hitBoost * 0.175
    u.glare *= 1 + warp
  }
}
