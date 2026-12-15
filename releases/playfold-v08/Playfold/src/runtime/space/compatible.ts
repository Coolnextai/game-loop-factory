// Fallback for browsers with WebGL disabled. Use the same camera, projected geometry,
// event timing and inputs. The small flipbook is rendered from the WebGL character rig.
import { has, clamp } from '../../core/spec.ts'
import { airCell, flightRing, endY, hasCache, wave, deckUnder, coil, railPath } from '../../core/orbit.ts'
import type { Game } from '../../core/play.ts'
import { spaceBack, type Art } from '../art.ts'
import { cameraFor, project, type Point } from './world.ts'

// A single prefiltered texture row covers every column on a platform. Reuse it
// as the camera moves instead of sampling the full deck texture per tile.
const bands = new WeakMap<HTMLImageElement, HTMLCanvasElement>()
function deckBand(deck: HTMLImageElement) {
  let image = bands.get(deck)
  if (!image) {
    image = document.createElement('canvas')
    image.width = 4 * 384
    image.height = 384
    const pen = image.getContext('2d', { alpha: false })!
    pen.imageSmoothingQuality = 'high'
    for (let i = 0; i < 4; i++) pen.drawImage(deck, i * 384, 0, 384, 384)
    bands.set(deck, image)
  }
  return image
}

export function compatible(c: CanvasRenderingContext2D, g: Game, images: Art, t: number) {
  const { state: z, spec: s, region: r } = g,
    o = z.orbit!
  // Bilinear filtering keeps perspective strips smooth without resampling a
  // full-resolution source for every individual tile on unaccelerated Canvas.
  c.imageSmoothingQuality = 'low'
  const camera = cameraFor(g, t),
    p = project(camera)
  const horizon = (Math.tan(camera.rotation.x) * 270) / Math.tan((camera.fov * Math.PI) / 360) + 270
  const bg = images[spaceBack(s)]
  const y0 = horizon - 221
  if (y0 > 0) c.drawImage(bg, -40, 0, 1040, 465 + y0)
  else c.drawImage(bg, -40, y0, 1040, 465)
  c.save()
  c.translate(0, 2 * (y0 + 465))
  c.scale(1, -1)
  c.drawImage(bg, -40, y0, 1040, 465)
  c.restore()
  const regionTint = { sky: '#7496ad', sunset: '#b36a4b', moon: '#405995' }[s.theme]
  const haze = c.createLinearGradient(0, horizon, 0, 540)
  haze.addColorStop(0, regionTint + '00')
  haze.addColorStop(1, regionTint + 'e0')
  c.fillStyle = haze
  c.fillRect(0, horizon, 960, 540 - horizon)
  const polygon = (pts: Point[], color: string) => {
    c.beginPath()
    c.moveTo(pts[0].x, pts[0].y)
    for (const b of pts.slice(1)) c.lineTo(b.x, b.y)
    c.closePath()
    c.fillStyle = color
    c.fill()
  }
  const line = (a: Point, b: Point, color: string, width = 2) => {
    c.strokeStyle = color
    c.lineWidth = width
    c.beginPath()
    c.moveTo(a.x, a.y)
    c.lineTo(b.x, b.y)
    c.stroke()
  }
  const flare = (x: number, y: number, r: number, color: string) => {
    const fill = c.createRadialGradient(x, y, 0.01, x, y, r)
    fill.addColorStop(0, color)
    fill.addColorStop(1, color + '00')
    c.fillStyle = fill
    c.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  // Supply tender traverses the same air corridor as the fully lit mesh.
  const target = 45 - Math.cos(t * 0.0026) * 1.59
  if (target - z.y > 4 && s.theme !== 'sunset') {
    const tx = 34 - (((t + 333) % 1920) / 1920) * 126
    const a = p(tx, 10.26, target),
      span = Math.abs(p(tx + 1, 10.26, target).x - a.x)
    if (a.y > -80 && a.x > -10 * span && a.x < 960 + 10 * span) {
      c.save()
      c.translate(a.x, a.y)
      c.rotate(0.063 - 0.021 * Math.sin(t * 0.008))
      c.scale(span * 0.79, span * 0.79)
      const panel = (x: number, y: number, w: number, h: number, color: string) => {
        c.fillStyle = color
        c.fillRect(x, y, w, h)
      }
      panel(-7.6, -0.56, 16.1, 1.27, '#142633')
      panel(-6.96, -1.14, 5.2, 1.68, '#778793')
      panel(-6.95, -1.14, 4.83, 0.21, '#ece9cd')
      panel(-6.94, -0.85, 2.09, 0.46, '#192738')
      for (let j = 0; j < 5; j++) {
        panel(-1.53 + j * 1.85, -0.93, 1.63, 1.83, j === 0 ? '#b0743d' : '#445161')
        panel(-1.53 + j * 1.85, -0.93, 1.63, 0.46, '#a69e94')
        panel(-1.39 + j * 1.85, -0.08, 0.46, 0.19, '#ffd38f')
      }
      panel(5.94, -2.65, 0.64, 1.87, '#506471')
      panel(-4.34, -2.41, 0.096, 1.6, '#45565e')
      for (let i = 0; i < 4; i++) panel(1.46 + i * 0.77, 0.49, 0.72, 1.39, '#172f41')
      panel(7.48, -0.42, 1.1, 0.98, '#92fff8')
      flare(8.58, 0, 1.56, '#48ceff')
      c.restore()
    }
  }
  const cables: Partial<Record<number, Point>> = {}
  for (const f of [...r!.areas].reverse()) {
    const y = f.start + 10
    if (y < z.y - 0.33) continue
    for (const sign of [-1, 1]) {
      const a = p(f.main + sign * 13, 4.2, y),
        b = p(f.main + sign * 13, -10, y)
      const height = b.y - a.y,
        w = height * 0.134
      if (w < 1) continue
      c.save()
      c.globalAlpha = clamp(1 - (y - z.y) / 110, 0.16, 0.94)
      const far = cables[sign]
      if (far) {
        c.beginPath()
        c.moveTo(a.x, a.y)
        c.quadraticCurveTo((a.x + far.x) / 2, Math.max(a.y, far.y) + height * 0.22, far.x, far.y)
        c.strokeStyle = '#102838b3'
        c.lineWidth = Math.max(0.8, w * 0.032)
        c.stroke()
      }
      cables[sign] = a
      c.drawImage(images.hull, a.x - w / 2, a.y, w, height)
      c.fillStyle = '#142a3f84'
      c.fillRect(a.x - w * 0.5, a.y, w * 0.6, height)
      const fade = c.createLinearGradient(0, a.y + height * 0.56, 0, a.y + height)
      fade.addColorStop(0, regionTint + '00')
      fade.addColorStop(1, regionTint + 'cd')
      c.fillStyle = fade
      c.fillRect(a.x - w * 0.5, a.y + height * 0.55, w, height * 0.45)
      c.fillStyle = '#132a39'
      c.fillRect(a.x - w * 0.53, a.y + height * 0.21, w * 1.06, height * 0.032)
      c.fillStyle = s.theme === 'sunset' ? '#ff8c43' : '#b6e4f5'
      c.fillRect(a.x - w * 0.47, a.y + height * 0.228, w * 0.47, 1.6)
      c.fillStyle = '#172738'
      c.fillRect(a.x - w / 2, a.y, w, 0.043 * height)
      c.fillRect(a.x - 0.036 * w, a.y - 0.32 * height, 0.072 * w, height * 0.32)
      line(
        { x: a.x - w / 2, y: a.y + height * 0.067, z: 0 },
        { x: a.x + w / 2, y: a.y + height * 0.067, z: 0 },
        '#ffd697',
        1.73,
      )
      flare(a.x, a.y - 0.32 * height, 5, '#ff6821')
      c.restore()
    }
  }
  const mist = c.createLinearGradient(0, horizon + 12, 0, 540)
  mist.addColorStop(0, regionTint + '00')
  mist.addColorStop(0.4, regionTint + '69')
  mist.addColorStop(1, regionTint + 'a6')
  c.fillStyle = mist
  c.fillRect(0, horizon + 12, 960, 540 - horizon)
  const decks = [...r!.decks].sort((a, b) => b.y - a.y)
  for (const d of decks) {
    const a = Math.max(z.y - 1.98, d.y - d.d * 0.5),
      b = d.y + d.d * 0.5
    if (b < a || a - z.y > 112) continue
    if (d.kind === 'bridge' && o.unstable === d.area && z.t >= o.collapseAt) continue
    const l = d.x - d.w / 2,
      h = d.x + d.w / 2
    const near = p(l, 0, a),
      right = p(h, 0, a),
      far = p(l, 0, b),
      farR = p(h, 0, b)
    const tint = d.kind === 'detour' ? '#7de4f2' : '#f19b42'
    polygon([near, right, p(h, -0.86, a), p(l, -0.86, a)], '#182735')
    for (const u of [l, h]) {
      polygon([p(u, 0, a), p(u, 0, b), p(u, -0.95, b), p(u, -0.95, a)], '#314457')
      line(p(u, -0.17, a), p(u, -0.17, b), tint, 1)
    }
    polygon([near, right, farR, far], '#4d5d69')
    c.save()
    c.clip()
    const steps = Math.max(2, Math.min(50, Math.round((near.y - far.y) * 0.3)))
    const im = deckBand(images.deck),
      tiles = Math.ceil(d.w / 4)
    for (let i = 0; i < steps; i++) {
      const t = i / steps,
        m = (i + 1) / steps
      const u = b + (a - b) * t,
        v = b + (a - b) * m
      const ul = p(l, 0, u),
        ur = p(h, 0, u),
        vl = p(l, 0, v),
        vr = p(h, 0, v)
      if (ul.y > 542 || vl.y < 0) continue
      const w = Math.max(Math.abs(ur.x - ul.x), Math.abs(vr.x - vl.x))
      const dx = Math.min(ul.x, vl.x)
      if (dx > 961 || dx + w < 0) continue
      const sy = ((i * im.height * 3) / steps) % im.height
      const sh = Math.min(im.height - sy, Math.max(1, (im.height * 3) / steps))
      c.drawImage(im, 0, sy, im.height * tiles, sh, dx, ul.y - 0.6, w + 0.5, Math.max(1, vl.y - ul.y + 1.22))
    }
    if (near.y - far.y > 18) {
      const shine = c.createLinearGradient(near.x, near.y - 7, right.x, right.y)
      shine.addColorStop(0, s.theme === 'moon' ? '#83caff36' : '#ffe0a148')
      shine.addColorStop(0.55, '#182a3800')
      shine.addColorStop(1, '#0714268c')
      c.fillStyle = shine
      c.fillRect(0, 0, 960, 540)
    }
    c.globalAlpha = clamp((d.y - z.y) * 0.011, 0.085, 0.94)
    c.fillStyle = regionTint
    c.fillRect(0, 0, 960, 540)
    c.restore()
    for (const u of [l + 0.11, h - 0.11]) {
      line(p(u, 0, a), p(u, 0, b), tint, 3)
      for (let x = a; x < b - 1; x += 2.17) line(p(u, 0, x), p(u, 0, x + 1), '#fffee3', 2.1)
    }
    if (d.kind === 'detour' && a < z.y + 32) {
      const from = Math.max(a, d.y - d.d * 0.5 + 3.4),
        to = b - 3.4
      if (from < to)
        for (const u of [l + 0.13, h - 0.13]) {
          line(p(u, 0.4, from), p(u, 0.4, to), '#243748', 3.6)
          line(p(u, 0.78, from), p(u, 0.78, to), '#b9ced3', 2.1)
          for (let x = to; x > from; x -= 2.41) {
            const w = Math.max(1, p(u, 0, x).y - p(u, 0.129, x).y)
            line(p(u, 0.02, x), p(u, 0.87, x), '#1e3648', w)
            line(p(u, 0.69, x), p(u, 0.82, x), '#a3faff', w)
          }
        }
    }
    if (d.kind === 'bridge' || d.kind === 'hub') {
      for (let i = 0; i < 13; i++) {
        const x = d.x + (i - 6) * 0.36
        line(p(x, 0, b - 0.238), p(x + 0.071, 0, b - 0.058), '#ffb44c', 3)
      }
    }
  }
  const hoop = (x: number, y: number, k: number, active: boolean) => {
    if (y - z.y < 0.55 || y > z.y + 78) return
    const a = p(x, 1.81 * k, y),
      r = p(x + 1.88 * k, 1.81 * k, y).x - a.x
    c.save()
    c.globalAlpha = active ? 1 : 0.56
    for (const [scale, width, color] of [
      [1, 0.24, '#182633'],
      [1.09, 0.05, '#7c8a8f'],
      [0.93, 0.041, active ? '#ffac36' : '#a7c4d2'],
      [0.879, 0.019, '#ffeecc'],
      [1.21, 0.019, '#ffac36'],
    ] as [number, number, string][]) {
      c.strokeStyle = color
      c.lineWidth = Math.max(width * r, 1)
      c.beginPath()
      if (scale > 1.1) c.setLineDash([0.83 * r, 0.38 * r])
      c.arc(a.x, a.y, Math.max(0.1, r * scale), t * 0.004, t * 0.004 + Math.PI * 2)
      c.stroke()
    }
    for (const i of [-1, 1]) flare(a.x + r * i, a.y, 0.45 * r, '#ff9732')
    c.restore()
  }
  if (s.mission === 'flight') {
    const circle = (
      x: number,
      h: number,
      y: number,
      radius: number,
      style: string,
      width: number,
      step = 0,
      phase = 0,
    ) => {
      const d = y - z.y
      if (d < -0.82 || d > 110) return
      const center = p(x, h + 0.95, y),
        radiusPx = Math.abs(p(x + radius, h + 0.95, y).x - center.x)
      const w = Math.max(1, radiusPx * width)
      c.save()
      c.globalAlpha = clamp(1 - (d - 35) / 97, 0.13, 1)
      c.beginPath()
      c.lineWidth = w
      if (step)
        c.setLineDash([radiusPx * ((2 * Math.PI) / step) * 0.78, radiusPx * ((2 * Math.PI) / step) * 0.22])
      c.arc(center.x, center.y, radiusPx, phase, phase + 2 * Math.PI)
      c.strokeStyle = style
      c.stroke()
      c.restore()
      return { center, radiusPx }
    }
    for (let i = s.length; i >= z.stage; i--) {
      const row = r!.areas[i],
        gate = flightRing(g, i)
      circle(gate.x, gate.h, gate.y, gate.radius + 0.28, '#142638', 0.182)
      circle(gate.x, gate.h, gate.y, gate.radius + 0.41, '#8b9d9f', 0.062)
      circle(gate.x, gate.h, gate.y, gate.radius + 0.78, '#192f42', 0.093, 12, t * 0.004)
      const info = circle(gate.x, gate.h, gate.y, gate.radius, '#ffaf47', 0.064, 12, t * 0.004)
      if (info)
        for (const d of [-1, 1])
          flare(info.center.x + d * info.radiusPx, info.center.y, info.radiusPx * 0.52, '#ff8c23')
      if (!row) continue
      if (hasCache(s) && !z.picked.includes(i)) {
        const cell = airCell(row)
        circle(cell.x, cell.h, cell.y, cell.radius, '#122f44', 0.13)
        circle(cell.x, cell.h, cell.y, cell.radius, '#79faff', 0.065, 12, -t * 0.004)
        const info = circle(cell.x, cell.h, cell.y, 0.24, '#d2ffff', 0.72)
        if (info) flare(info.center.x, info.center.y, info.radiusPx * 7, '#72f5ff')
      }
      circle(0, 4.05, row.start + 9, 10.9, '#142831', 0.073, 13)
      circle(0, 4.05, row.start + 9, 10.52, '#8decff', 0.009, 13)
      circle(0, 4.05, row.start + 9, 11.3, '#97a2ac', 0.019, 13)
    }
  } else {
    hoop(r!.endX, endY(s), 1.7, z.stage === s.length)
    for (const f of [...r!.areas].reverse()) {
      if (z.stage <= f.i) hoop(f.end, f.start + 34, 1, z.stage === f.i)
      if (has(s, 'rail') && f.i >= z.stage) {
        const m = coil(f)
        for (const sign of [-1, 1]) {
          let last: Point | undefined
          for (let k = 0; k <= 24; k++) {
            const a = railPath(f, f.x, f.start + 4.35, k / 24)
            if (a.y < z.y - 0.3) continue
            const pt = p(a.x + 0.94 * sign, a.h + 0.08, a.y)
            if (last) line(last, pt, '#53defcaa', 2)
            last = pt
          }
        }
        if (m.y > z.y - 1) {
          const at = p(m.x, m.h + 1, m.y)
          const r = Math.max(1, Math.abs(p(m.x + 2.16, m.h + 1, m.y).x - at.x))
          c.save()
          c.beginPath()
          c.arc(at.x, at.y, r, 0, 2 * Math.PI)
          c.lineWidth = r * 0.14
          c.strokeStyle = '#153450'
          c.stroke()
          c.setLineDash([r * 0.46, r * 0.068])
          c.lineWidth = Math.max(1, 0.062 * r)
          c.strokeStyle = '#70eaff'
          c.stroke()
          for (const i of [-1, 1]) flare(at.x + r * i, at.y, r * 0.48, '#59efff')
          c.restore()
        }
      }
      if (z.y > f.start + 18.5) continue
      if (hasCache(s) && !z.picked.includes(f.i)) {
        const m = p(f.side, 1, f.start + 17),
          h = p(f.side, 0, f.start + 17).y - m.y
        c.fillStyle = '#2e4452'
        c.fillRect(m.x - h * 0.36, m.y, h * 0.73, h)
        c.fillStyle = '#74f6fd'
        c.fillRect(m.x - h * 0.32, m.y + h * 0.14, h * 0.64, h * 0.35)
        flare(m.x, m.y - h * 0.48, Math.max(1, h * 0.84), '#a7fdff')
      }
      const w = wave(g, f)
      if (has(s, 'surge') && f.i > o.wave && (w.active || w.warning)) {
        const a = p(f.main - 2.71, 0, w.y),
          b = p(f.main + 2.71, 0, w.y),
          d = p(f.main + 2.71, 0.712, w.y),
          e = p(f.main - 2.71, 0.712, w.y)
        polygon([a, b, d, e], w.active ? '#ff5220aa' : '#ffbe3644')
        line(a, b, w.active ? '#ff6951' : '#ffc13d', 4)
        line(d, e, '#fff2c3', 1.6)
      }
    }
    if (s.mission === 'escape') {
      for (const f of r!.areas)
        if (f.start + 5.8 > z.y - 1 && f.start - z.y < 93)
          for (const sign of [-1, 1]) {
            const x = f.x + 8 * sign,
              y = f.start + 5.8
            const base = p(x, 0, y),
              top = p(x, 7, y),
              w = Math.abs(top.y - base.y)
            line(base, top, '#172d40', w * 0.19)
            line(base, top, '#c24b21', w * 0.095)
            line(top, p(x - 5 * sign, 7, y), '#222f39', w * 0.18)
            for (let i = 0; i < 3; i++)
              line(
                p(x - sign * i * 1.77, 6.8, y),
                p(x - sign * i * 1.77 - sign * 1.19, 7.2, y),
                '#ff8e3f',
                w * 0.035,
              )
            flare(top.x, top.y, Math.max(1, w * 0.24), '#ff5a12')
          }
    }
  }
  const a = p(z.x, o.h, z.y),
    b = p(z.x, o.h + 1.94, z.y),
    h = (a.y - b.y) * 1.065
  const speed = Math.hypot(z.vx, z.vy)
  const id = z.dash
    ? 15
    : z.ground < 0
      ? 9
      : speed < 1
        ? 0
        : z.vy < -2
          ? 10
          : Math.abs(z.vx) > 3
            ? z.vx < 0
              ? 11
              : 12
            : 1 + (Math.floor((o.steps * 8) / 3.08) % 8)
  const k = { cat: 0, rabbit: 1, fox: 2 }[s.hero]
  const m = p(z.x, 0, z.y)
  if (deckUnder(g)) {
    c.fillStyle = '#071e2f86'
    c.beginPath()
    c.ellipse(m.x, m.y, h * 0.22, h * 0.069, 0, 0, Math.PI * 2)
    c.fill()
  }
  if (s.mission === 'flight') {
    const y = b.y + 0.36 * h
    for (const d of [-1, 1]) {
      const tip = { x: a.x + 0.7 * h * d, y: y - h * 0.048 + z.vx * 0.013 * d * h, z: 0 }
      line({ x: a.x, y, z: 0 }, tip, '#122636', 0.125 * h)
      line({ x: a.x, y: y - 0.02 * h, z: 0 }, tip, '#e1e8e6', 0.057 * h)
      line(tip, { x: tip.x, y: tip.y - h * 0.102, z: 0 }, '#f57532', 0.061 * h)
      flare(a.x + d * h * 0.36, y + 0.074 * h, h * 0.24, '#56faff')
    }
  }
  c.drawImage(
    images.pilot,
    (id % 8) * 210,
    (k * 2 + Math.floor(id / 8)) * 252,
    210,
    252,
    (a.x + b.x) / 2 - h * 0.416,
    b.y - h * 0.026,
    h * 0.833,
    h,
  )
  return p
}
