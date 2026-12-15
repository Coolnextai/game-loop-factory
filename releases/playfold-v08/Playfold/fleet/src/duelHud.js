import { bounded } from './rules.ts'
import {
  trackNeeded,
  trackWindow,
  canUpload,
  guardTime,
  recharge,
  traceHead,
  project,
  radius,
  intercept,
} from './duel.ts'
const cyan = '#81edff',
  amber = '#ffc479',
  red = '#ff7048',
  white = '#f5fbff',
  tau = Math.PI * 2
const clamp = (x, min, max) => Math.min(max, Math.max(min, x))
function path(c, a, b, tint, width) {
  c.beginPath()
  c.moveTo(a.x, a.y)
  c.lineTo(b.x, b.y)
  c.strokeStyle = tint
  c.lineWidth = width
  c.stroke()
}
function arc(c, p, r, a, b, tint, width, ratio = 0.8) {
  c.strokeStyle = tint
  c.lineWidth = width
  c.beginPath()
  c.ellipse(p.x, p.y, Math.max(0, r), Math.max(0, r * ratio), 0, a, b)
  c.stroke()
}
function diamond(c, p, r, k) {
  c.beginPath()
  c.moveTo(p.x, p.y - r)
  c.lineTo(p.x + r, p.y)
  c.lineTo(p.x, p.y + r)
  c.lineTo(p.x - r, p.y)
  c.closePath()
  c.lineWidth = 1.55
  c.strokeStyle = k
  c.stroke()
}
function text(c, p, label, color, size) {
  c.font = '600 ' + size + 'px "PingFang SC","Microsoft YaHei",sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.lineJoin = 'round'
  c.lineWidth = 3.4
  c.strokeStyle = 'rgba(2,9,15,.84)'
  c.strokeText(label, p.x, p.y)
  c.fillStyle = color
  c.fillText(label, p.x, p.y)
}
function glint(c, x, y, r, tint) {
  const d = c.createRadialGradient(x, y, 0, x, y, r)
  d.addColorStop(0, tint)
  d.addColorStop(1, tint + '00')
  c.fillStyle = d
  c.fillRect(x - r, y - r, r * 2, r * 2)
}
export function chart(u, s, time, pose) {
  const c = u.ctx,
    w = u.width,
    h = u.height,
    r = Math.min(w / 63, h / 50),
    at = (x, y) => ({ x: w / 2 + x * r, y: h * 0.494 - y * r * 0.86 })
  c.fillStyle = '#06121f'
  c.fillRect(0, 0, w, h)
  glint(c, w * 0.96, 0, Math.max(w, h) * 0.65, '#513b30')
  c.fillStyle = '#c0d6e7'
  for (let i = 0; i < 491; i++) {
    c.globalAlpha = 0.15 + 0.65 * ((i * 0.353) % 1)
    c.fillRect(((i * 0.96432) % 1) * w, ((i * 0.67833) % 1) * h, 0.45 + (i % 2), 0.45 + (i % 2))
  }
  c.globalAlpha = 1
  c.save()
  const pos = at(s.x, s.y)
  c.translate(pose ? w * 0.65 : pos.x, pose ? h * 0.5 : pos.y)
  const scale = pose ? Math.min(h, w) * 0.048 : r
  c.scale(scale, scale)
  c.rotate(pose ? -0.33 : -s.heading)
  for (const z of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      glint(c, -4.72, z * (0.45 + i * 1.25), 1.6, cyan)
      c.fillStyle = '#486676'
      c.fillRect(-4.5, z * (0.45 + i * 1.25) - 0.5, 5, 1)
      c.fillStyle = cyan
      c.fillRect(-4.55, z * (0.45 + i * 1.25) - 0.36, 0.17, 0.72)
    }
  }
  c.beginPath()
  c.moveTo(-4.05, -1.54)
  c.lineTo(5.13, -0.21)
  c.lineTo(5.13, 0.21)
  c.lineTo(-4.05, 1.54)
  c.closePath()
  c.fillStyle = '#adbec5'
  c.fill()
  c.fillStyle = '#284863'
  c.fillRect(-2.61, -0.58, 4.7, 1.16)
  c.fillStyle = amber
  c.fillRect(-2.6, -2.22, 0.36, 4.44)
  c.fillStyle = white
  c.fillRect(-1.7, -0.4, 1.72, 0.8)
  c.restore()
  if (!pose) {
    for (const f of s.foes)
      if (!f.crew) {
        const p = at(f.x, f.y)
        glint(c, p.x, p.y, 3.3 * r, f.seal ? amber : cyan)
        diamond(c, p, r * 1.58, white)
      }
    for (const b of s.bolts) {
      const p = at(b.x, b.y),
        k = b.kind === 'gold' ? amber : cyan
      path(c, p, at(b.x - 3 * b.vx, b.y - 3 * b.vy), k, 2)
      glint(c, p.x, p.y, r * 0.76, k)
    }
    for (const a of s.traces)
      if (a.at <= s.tick && s.tick - a.at < 45) {
        const p = traceHead(a, s.tick),
          q = traceHead(a, s.tick - 14)
        path(c, at(p.x, p.y), at(q.x, q.y), cyan, 3)
      }
    for (const d of s.drops)
      if (['hit', 'cut', 'parry', 'burst', 'break', 'skim'].includes(d.kind)) {
        const a = (s.tick - d.at) / d.life,
          p = at(d.x, d.y)
        c.globalAlpha = 1 - a
        glint(c, p.x, p.y, (1 + a * 3) * r, d.kind === 'parry' ? cyan : amber)
      }
    c.globalAlpha = 1
  }
  return at
}
const labels = {
  surf: '借尾流',
  skim: '极限侧闪',
  parry: '完美回波',
  save: '接回 1 舱',
  box: '航迹已录',
  hit: '船体受损',
  dry: '冷却中',
  ram: '破障',
  echo: '碎片回流',
  chain: '干扰减弱',
}
export function instruments(c, s, w, h, at, lean, touch, replay, simple = false) {
  c.clearRect(0, 0, w, h)
  const ship = at(s.x, s.y),
    unit = at(s.x + 1, s.y).x - ship.x,
    size = clamp(Math.min(w, h) * 0.017, 11, 16)
  const k = size / 13,
    slim = w < 650 || h < 424
  const bound = (p, a = 45) => ({ x: clamp(p.x, a, w - a), y: clamp(p.y, slim ? 46 : 68, h - 37) })
  const ring = (p, r, a, b, tint, l = 1) => arc(c, p, r, a, b, tint, l, 0.79)
  c.save()
  c.globalAlpha = lean
  if (Math.abs(s.x) > 21 || Math.abs(s.y) > 12) {
    const edge = [at(-27, -17), at(27, -17), at(27, 17), at(-27, 17)]
    c.setLineDash([3, 10])
    for (let i = 0; i < 4; i++) path(c, edge[i], edge[(i + 1) % 4], '#aec8d755', 1)
    c.setLineDash([])
  }
  let warning = '',
    danger = false
  for (const q of s.traces) {
    if (q.hit || q.at + q.length / 2.2 < s.tick) continue
    const lead = q.at < s.tick ? (q.at - s.tick) * 2.2 : q.leg === 0 ? 42 : 0,
      next = q.leg === 0 && s.stage > 0 ? 0 : 42
    const p = at(q.x - lead * q.vx, q.y - lead * q.vy),
      b = at(q.x + (q.length + next) * q.vx, q.y + (q.length + next) * q.vy),
      left = q.at - s.tick
    const near = project(q, s),
      close = near.offset < 3.22 && near.at >= s.tick
    const v = close ? '#ff8559' : '#ffd49d',
      t = bounded(left / 80)
    path(c, p, b, close ? '#f5532e26' : '#f9b46516', unit * 4.96)
    path(c, p, b, close ? '#ff785965' : '#ffc08445', 1.5)
    c.setLineDash([6, 9])
    c.lineDashOffset = left * 0.62
    path(c, p, b, v, 1.25 * k)
    c.setLineDash([])
    const factor = 1 - bounded((q.at - s.tick) / (q.at - q.announce))
    path(c, p, { x: p.x + (b.x - p.x) * factor, y: p.y + (b.y - p.y) * factor }, v, 2.1 * k)
    for (let j = 0; j < 4; j++) {
      const z = (j * 0.25 + factor * 1.6) % 1
      const pos = { x: p.x + (b.x - p.x) * z, y: p.y + (b.y - p.y) * z }
      c.save()
      c.translate(pos.x, pos.y)
      c.rotate(Math.atan2(b.y - p.y, b.x - p.x))
      path(c, { x: -6 * k, y: -4 * k }, { x: 0, y: 0 }, v, 1.55)
      path(c, { x: -6 * k, y: 4 * k }, { x: 0, y: 0 }, v, 1.55)
      c.restore()
    }
    if (q.leg) diamond(c, p, 6, v)
    if (close) {
      danger = true
      const sec = Math.max(0.01, (near.at - s.tick) / 60).toFixed(1)
      warning = '水滴接近  ' + sec + 's　' + (touch ? '侧闪脱离' : '空格侧闪')
      if (t < 0.36) ring(ship, unit * 5.32, 0, tau, red, 2)
    } else if (!danger) warning = s.stage ? '水滴折返　保持在线外' : '已避开水滴航迹'
  }
  const wake = intercept(s)
  if (wake) {
    warning = touch ? '松开摇杆 · 侧闪借尾流' : '松开方向键 · 空格借尾流'
    danger = true
    ring(ship, unit * 5.54, 0, tau, cyan, 2.1)
  }
  for (const q of s.rings) {
    const r = (s.tick - q.at) * 0.32
    if (r <= 0) continue
    const a = at(q.x, q.y)
    ring(a, r * unit, 0, tau, '#f5763950', unit * 1.62)
    ring(a, r * unit, 0, tau, '#ffd09bca', 1.5)
  }
  const ally = []
  for (const f of s.foes) {
    const p = at(f.x, f.y)
    ally[f.id] = p
    if (f.crew) continue
    const r = (f.seal ? 3.91 : radius(s)) * unit,
      focused = f.id === s.focus
    if (f.seal) {
      ring(p, r, 0, tau, '#ffc27942')
      const step = 2.48 / f.max
      for (let j = 0; j < f.max; j++)
        ring(
          p,
          r,
          0.33 + j * step,
          0.33 + (j + 1) * step - 0.045,
          j < f.seal ? (f.flash ? white : amber) : '#d393774f',
          2.35 * k,
        )
      if (f.jam) ring(p, r + 0.35 * unit, 3.64, 3.64 + (1.99 * f.jam) / 3, '#dbbaef', 2)
      if (focused) {
        const z = -Math.PI / 2
        for (const i of [-1, 1])
          ring(p, r + 0.37 * unit, z + i * 1.37 - 0.19, z + i * 1.37 + 0.19, white, 1.7 * k)
      }
    } else {
      c.setLineDash([2, 4])
      ring(p, r, 0, tau, cyan, 1.33)
      c.setLineDash([])
      ring(p, r, 0, (f.bit / 20) * tau, cyan, 3)
    }
    const word = f.seal ? (f.jam ? '干扰层' : (focused ? '碎片带　' : '') + f.seal) : '靠近接驳'
    const label = bound({ x: p.x, y: p.y - r * 0.79 - 1.27 * size }, 38)
    if (Math.abs(ship.y - label.y) < size * 2 && Math.abs(ship.x - label.x) < 4.1 * unit)
      label.y = p.y + r * 0.79 + 1.34 * size
    if (!simple) text(c, label, word, f.seal ? amber : cyan, size)
  }
  if (s.core.ready && !s.core.got) {
    const p = at(s.core.x, s.core.y),
      left = s.core.until - s.tick
    diamond(c, p, Math.max(8, unit * 1.14), white)
    ring(p, 4.85 * unit, 0, tau, '#ffd99d69', 1.3)
    if (s.core.progress)
      ring(
        p,
        4.85 * unit,
        -Math.PI / 2,
        -Math.PI / 2 + tau * bounded(s.core.progress / trackNeeded(s)),
        white,
        2.67 * k,
      )
    arc(
      c,
      p,
      Math.max(12, unit * 1.63),
      -Math.PI / 2,
      -Math.PI / 2 + (left / trackWindow(s)) * tau,
      amber,
      1.6,
      1,
    )
    const label =
      s.charge && !s.link && canUpload(s)
        ? touch
          ? '联动读取'
          : 'E 远传'
        : s.core.progress
          ? '读取中'
          : '航迹'
    const gap = ship.y >= p.y ? -1 : 1
    if (!simple)
      text(
        c,
        bound({ x: p.x, y: p.y + gap * (4.12 * unit + size) }),
        label + ' ' + Math.max(0, left / 60).toFixed(1) + 's',
        amber,
        size,
      )
  }
  const outer = unit * 5.96,
    top = Math.PI * 0.17
  ring(ship, outer, top, Math.PI - top, '#a5dee445', 1)
  const hull = s.spec.hard ? 5 : 7
  for (let i = 0; i < hull; i++) {
    const p = (Math.PI - 2 * top) / hull
    ring(
      ship,
      outer,
      top + i * p + 0.016,
      top + (i + 1) * p - 0.016,
      i >= hull - s.hull ? (s.hull <= 2 ? red : cyan) : '#556f7a',
      2.04 * k,
    )
  }
  if (s.charge > 0)
    for (let i = 0; i < s.charge; i++)
      ring(ship, outer + 4 * k, 1.39 + 0.205 * i, 1.56 + 0.205 * i, white, 1.88 * k)
  if (s.shield > 0) ring(ship, outer + 0.4 * unit, 0, (tau * s.shield) / guardTime(s), cyan, 2.55)
  if (s.heat > 0) {
    ring(ship, outer + 4.9 * k, -0.41, 0.83, '#eee7c840', 1.45)
    ring(ship, outer + 4.9 * k, -0.41, -0.41 + (1.24 * s.heat) / 100, s.alert ? red : amber, 2.25 * k)
  }
  if (s.dash > 0)
    ring(
      ship,
      outer + 4.9 * k,
      Math.PI - 0.81,
      Math.PI - 0.81 + 1.22 * (1 - s.dash / recharge(s)),
      '#e1faffae',
      2.05,
    )
  // A short, visible safety cue at the edge of the parry window.
  let incoming = false
  for (const b of s.bolts) {
    if (b.kind !== 'gold') continue
    const d = Math.hypot(s.x - b.x, s.y - b.y)
    if (d > 12) continue
    const v = (b.vx - s.vx) * (s.x - b.x) + (b.vy - s.vy) * (s.y - b.y)
    if (v <= 0) continue
    const bearing = Math.atan2(s.y - b.y, b.x - s.x)
    ring(ship, outer + 0.69 * unit, bearing - 0.29, bearing + 0.29, s.guard ? red : amber, 3 * k)
    incoming = true
  }
  if (incoming && !s.guard && !danger && !replay) warning = touch ? '回波  ·  现在' : 'Q  回波  ·  现在'
  const surf = s.drops.some(e => e.kind === 'surf' && s.tick - e.at <= 44)
  const newest = s.drops.filter(e => labels[e.kind] && s.tick - e.at <= 44 && !(surf && e.kind === 'skim'))
  const show = newest.filter((e, i) => !newest.slice(i + 1).some(v => v.kind === e.kind)).slice(-2)
  for (let i = 0; !simple && i < show.length; i++) {
    const e = show[i],
      age = s.tick - e.at
    const p = at(e.x, e.y),
      word =
        e.kind === 'surf'
          ? ['尾流截获航迹', '尾流破障', '借尾流'][e.value]
          : e.kind === 'parry' && e.value > 1
            ? '回波连锁 × ' + e.value
            : labels[e.kind]
    const good = ['surf', 'skim', 'parry', 'save', 'box'].includes(e.kind)
    const z = bound({ x: p.x, y: p.y - 3.57 * unit - size * (age * 0.047 + i * 1.44 + 1) })
    c.globalAlpha = lean * bounded((44 - age) / 12)
    text(c, z, word, good ? white : amber, size * 1.17)
  }
  c.restore()
  return { ally, warning, danger, ship }
}
