import { active, current, obscured, remaining, helpFor, pair, random, bounded, CLEAR } from './rules.ts'
import { V } from './math.js'

// Orthographic whitebox, also used as a low-power fallback. No second ruleset.
const layouts = {
  split: [
    [0.2, 0.36],
    [0.5, 0.36],
    [0.8, 0.36],
    [0.35, 0.64],
    [0.65, 0.64],
  ],
  relay: [
    [0.18, 0.48],
    [0.36, 0.325],
    [0.655, 0.325],
    [0.826, 0.48],
    [0.5, 0.669],
  ],
  return: [
    [0.216, 0.327],
    [0.5, 0.405],
    [0.784, 0.327],
    [0.346, 0.634],
    [0.654, 0.634],
  ],
}
const phone = [
  [0.5, 0.248],
  [0.223, 0.431],
  [0.777, 0.431],
  [0.223, 0.655],
  [0.777, 0.655],
]
const mid = '#80dcff',
  warn = '#ffc077',
  mist = '#c497ff'
export class Chart {
  constructor(canvas) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.anchors = Array.from({ length: 5 }, () => V())
    this.pointer = V()
    const r = random(357909)
    this.stars = Array.from({ length: 1340 }, () => [r(), r(), r()])
    this.seed = Array.from({ length: 400 }, (_, i) => {
      const k = 2.4 * i
      return [Math.cos(k), Math.sin(k), Math.sqrt((i + 1) / 400), r()]
    })
  }
  resize(w, h) {
    this.width = w
    this.height = h
    this.aspect = w / h
    this.portrait = w / h < 0.925
    const d = Math.min(2, devicePixelRatio || 1)
    this.canvas.width = Math.round(w * d)
    this.canvas.height = Math.round(h * d)
    this.ctx.setTransform(d, 0, 0, d, 0, 0)
  }
  destroy() {}
  sky(t) {
    const { ctx: g, width: w, height: h } = this
    g.fillStyle = '#050c17'
    g.fillRect(0, 0, w, h)
    for (const [x, y, r] of this.stars) {
      g.fillStyle = 'rgba(187,215,248,' + (0.1 + Math.pow(r, 5) * 0.74) + ')'
      g.fillRect((x * w + t * 0.237) % w, y * h, 0.7 + r * 0.88, 0.7 + r * 0.88)
    }
  }
  title(t) {
    this.sky(t)
    const { ctx: g, width: w, height: h } = this
    const size = Math.min(0.44 * w, 0.62 * h)
    const x = this.portrait ? w * 0.58 : w * 0.79,
      y = h * (this.portrait ? 0.27 : 0.46)
    const planet = g.createRadialGradient(x - 0.8 * size, y - 0.6 * size, 0, x, y, size)
    planet.addColorStop(0, '#cf9961')
    planet.addColorStop(0.38, '#653e2d')
    planet.addColorStop(0.8, '#0d192a')
    planet.addColorStop(1, '#020711')
    g.fillStyle = planet
    g.strokeStyle = '#b6dbff'
    g.lineWidth = 2
    g.beginPath()
    g.arc(x, y, size, 0, Math.PI * 2)
    g.fill()
    g.stroke()
    g.save()
    g.translate(x, y + Math.sin(t * 0.67) * 6)
    g.rotate(0.96)
    const s = g.createLinearGradient(-0.33 * size, 0, 0.33 * size, 0)
    for (const [v, c] of [
      [0, '#c7e3ff'],
      [0.26, '#f7fbff'],
      [0.42, '#4e99d0'],
      [0.53, '#172538'],
      [0.83, '#86adc7'],
      [1, '#fff'],
    ])
      s.addColorStop(v, c)
    g.scale(size, size)
    g.fillStyle = s
    g.beginPath()
    g.moveTo(0, -0.64)
    g.bezierCurveTo(-0.02, -0.26, -0.63, 0.38, 0, 0.41)
    g.bezierCurveTo(0.63, 0.38, 0.02, -0.26, 0, -0.64)
    g.fill()
    g.restore()
    g.strokeStyle = mid
    g.lineWidth = 2
    for (let i = 0; i < 120; i++) {
      const [a, b] = this.stars[i]
      const x = w * a,
        y = h * (b * 0.27 + (this.portrait ? 0.32 : 0.64))
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + 5 + b * 7, y + 1.7)
      g.stroke()
    }
  }
  frame(f) {
    const { ctx: g, width: w, height: h } = this
    const t = f.t,
      mechanic = mechanicOf(f)
    this.sky(t)
    g.lineWidth = 0.7
    g.strokeStyle = '#90c2da23'
    const step = Math.max(h * 0.047, 23)
    g.beginPath()
    for (let i = 0; i < w; i += step) {
      g.moveTo(i, 0)
      g.lineTo(i, h)
    }
    for (let j = 0; j < h; j += step) {
      g.moveTo(0, j)
      g.lineTo(w, j)
    }
    g.stroke()
    const coords = this.portrait ? phone : layouts[mechanic] || layouts.split
    coords.forEach(([x, y], i) => this.anchors[i].set(w * x, h * y, 0))
    const stroke = (a, b, c, dash = []) => {
      g.strokeStyle = c
      g.setLineDash(dash)
      g.beginPath()
      g.moveTo(a.x, a.y)
      g.lineTo(b.x, b.y)
      g.stroke()
      g.setLineDash([])
    }
    const round = (p, r, c, fill = false) => {
      if (r <= 0) return
      g.beginPath()
      g.arc(p.x, p.y, r, 0, 2 * Math.PI)
      if (fill) {
        g.fillStyle = c
        g.fill()
      } else {
        g.strokeStyle = c
        g.stroke()
      }
    }
    const alerts = remaining(f),
      fog = obscured(f)
    const wave = current(f)
    const size = Math.min(h * 0.094, w * (this.portrait ? 0.147 : 0.084))
    const mirage = V(w * 0.5, h * 0.54, 0)
    const target = i => (f.diverted[f.round] === i ? mirage : this.anchors[i])
    const line = wave?.hits.map(x => target(x.group))
    if (f.spec.counter && (fog || (f.diverted[f.round] != null && active(f))))
      round(mirage, size * 0.83, fog ? mist : mid)
    const origin = V(w * (0.5 + (wave?.i % 2 === 0 ? 0.18 : -0.18)), h * 0.18, 0)
    let point = origin
    if (wave) {
      const k = wave.hits.findIndex(x => t < x.at)
      const hit = wave.hits[k]
      if (k >= 0) {
        const start = k ? line[k - 1] : origin
        const elapsed = hit.at - t
        point = start.clone().lerp(line[k], fog ? 0 : bounded(1 - elapsed / 0.69))
      }
    }
    if (active(f)) {
      let head = point
      for (const i of alerts) {
        const c = helpFor(f, i) ? mid : fog ? mist : warn
        stroke(head, target(i), c, [7, 6])
        if (!fog) head = target(i)
      }
      round(point, 6, '#f8fbff', true)
      round(point, 11, warn)
    }
    const spacing = Math.max(1.3, size * 0.03)
    for (const [i, p] of this.anchors.entries()) {
      const linked = pair(mechanic, i)
      if (linked >= 0) stroke(p, this.anchors[linked], mid + '71', [4, 10])
      const ready = helpFor(f, i)
      const k = ready && ready.chain !== -2 ? bounded((t - ready.t) / CLEAR) : 0
      const hot = alerts.includes(i)
      const c = k ? mid : hot ? (fog ? mist : warn) : '#a6b8c8'
      g.lineWidth = 1.46
      if (hot || k) round(p, size * 0.88, c)
      if (['return', 'pulse', 'braid'].includes(mechanic) && hot) {
        const until = fog ? 2 : wave.hits.find(x => x.group === i).at - t
        round(p, size * bounded(until * 0.78, 0.1, 1.38), c + '99')
      }
      if (i === departed(f)) continue
      for (let j = 400 - f.units[i]; j < 400; j++) {
        const [x, y, r, dist] = this.seed[j]
        const a = x * r * size + Math.sign(x) * k * size * 0.51,
          b = y * r * size * 0.69
        g.fillStyle = c
        g.globalAlpha = 0.37 + dist * 0.6
        g.fillRect(p.x + a, p.y + b, spacing, spacing * 1.35)
      }
      g.globalAlpha = 1
    }
    for (const hit of f.results) {
      const dt = f.t - hit.at
      if (dt > 1.13 || hit.method === 'echo') continue
      const p = this.anchors[hit.group]
      g.globalAlpha = bounded(1 - dt * 0.89)
      const tone = hit.loss > 0 ? '#ff6a36' : mid
      round(p, dt * size * 1.79, tone)
      round(p, dt * size, tone + '55', true)
      g.globalAlpha = 1
    }
  }
}
import { mechanicOf, departed } from './rules.ts'
