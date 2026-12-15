import { pi, tau, clamp, V, mix, smooth } from './math.js'
import {
  crossingState,
  radius,
  lane,
  scanning,
  aligned,
  synchronized,
  sampleRadius,
  HZ,
  HEIGHT,
  WIDTH,
  gap,
  timeOf,
  need,
  seconds,
  rockX,
  rockY,
} from './flight.ts'
import { crossingPath } from './crossing.js'
import { predict } from './flightScene.js'
import { rescued } from './saga.ts'

const aqua = '#8dffeb',
  cold = '#caefff',
  amber = '#ffd28e',
  hot = '#ff8b64',
  warn = '#ffb391'
const write = (el, s) => {
  if (el.textContent !== s) el.textContent = s
}
const keyList = ['w', 'a', 's', 'd', 'arrowup', 'arrowleft', 'arrowdown', 'arrowright', ' ', 'shift']
const touch = () => matchMedia('(pointer:coarse)').matches
const aim = V()
function chart(u, f, opening) {
  const { width: w, height: h, ctx: g } = u
  u.sky(timeOf(f))
  const c = f.course
  const z = deck(u, f)
  g.save()
  g.lineWidth = 1
  for (let i = 0; i < 26; i++) {
    const d = i * 14 - (f.s % 14)
    if (d < 0) continue
    const a = z(-WIDTH, HEIGHT, d),
      b = z(WIDTH, -HEIGHT, d)
    g.strokeStyle = 'rgba(114,191,233,' + (d > 82 ? 0.09 : 0.26) + ')'
    g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y)
  }
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      const a = z(x * WIDTH, y * HEIGHT, 0),
        b = z(x * WIDTH, y * HEIGHT, 370)
      g.beginPath()
      g.moveTo(a.x, a.y)
      g.lineTo(b.x, b.y)
      g.strokeStyle = '#99dfff7a'
      g.stroke()
    }
  const t = timeOf(f)
  for (let i = c.rocks.length - 1; i >= f.rock; i--) {
    const o = c.rocks[i],
      d = o.s - f.s
    if (d > 402) continue
    const p = z(rockX(o, t), rockY(o, t), d)
    const rad = o.r * p.scale
    g.save()
    g.translate(p.x, p.y)
    g.rotate(o.phase + o.roll * t)
    g.beginPath()
    for (let j = 0; j <= 10; j++) {
      const angle = (j * tau) / 10,
        s = rad * (0.96 + 0.12 * Math.cos(11 * j + i))
      g.lineTo(s * Math.cos(angle), s * Math.sin(angle))
    }
    g.closePath()
    g.fillStyle = '#354056'
    g.strokeStyle = '#d5a082'
    g.fill()
    g.stroke()
    g.restore()
  }
  const mark = gap(f)
  if (mark) {
    const p = z(mark.x, mark.y, mark.s - f.s)
    g.strokeStyle = aqua
    g.lineWidth = 2
    g.beginPath()
    g.arc(p.x, p.y, p.scale * mark.r, 0, tau)
    g.stroke()
  }
  const path = crossingPath(u, f)
  if (path && path.amp > 0.01) {
    const { at, d, spent, amp } = path
    const position = t => {
      const p = at(t)
      return z(p.x, p.y, t)
    }
    g.save()
    g.globalAlpha = amp
    const tip = position(d),
      tail = position(d + 34)
    if (spent && d > 0) {
      const lure = position(0)
      g.strokeStyle = aqua
      g.lineWidth = 2
      for (const k of [0.95, 1.54]) {
        g.beginPath()
        g.arc(lure.x, lure.y, k * lure.scale, 0, tau)
        g.stroke()
      }
    }
    const trail = g.createLinearGradient(tip.x, tip.y, tail.x, tail.y)
    trail.addColorStop(0, '#ecfbff')
    trail.addColorStop(1, '#81b9fc00')
    g.beginPath()
    g.moveTo(tip.x, tip.y)
    for (let j = 1; j <= 17; j++) {
      const p = position(d + j * 2)
      g.lineTo(p.x, p.y)
    }
    g.lineWidth = 2
    g.strokeStyle = trail
    g.stroke()
    g.translate(tip.x, tip.y)
    const dir = position(d + 1)
    g.rotate(Math.atan2(dir.y - tip.y, dir.x - tip.x))
    const r = clamp(tip.scale * 0.76, 4, 21)
    g.beginPath()
    g.moveTo(r * 2.6, 0)
    g.bezierCurveTo(-2.2 * r, -3.11 * r, -2.2 * r, 3.11 * r, 2.6 * r, 0)
    const metal = g.createLinearGradient(0, -r, 0, r)
    for (const [stop, color] of [
      [0, '#fff'],
      [0.46, '#b6d7fa'],
      [0.52, '#1d2d46'],
      [1, '#acddff'],
    ])
      metal.addColorStop(stop, color)
    g.fillStyle = metal
    g.fill()
    g.lineWidth = 1
    g.strokeStyle = 'white'
    g.stroke()
    g.restore()
  }
  const a = z(f.x, f.y, 0)
  g.translate(a.x, a.y)
  const size = Math.min(w * 0.087, h * 0.092)
  g.scale(size, size)
  g.rotate(-0.019 * f.vx)
  g.beginPath()
  g.moveTo(0, -0.74)
  g.lineTo(0.86, 0.41)
  g.lineTo(0, 0.19)
  g.lineTo(-0.86, 0.41)
  g.closePath()
  g.fillStyle = '#d2e8fc'
  g.fill()
  g.fillStyle = '#e4a560'
  g.fillRect(-0.051, -0.41, 0.102, 0.58)
  g.fillStyle = '#76ddf6'
  g.fillRect(-0.17, 0.31, 0.34, 0.31 + f.boost * 0.5)
  g.restore()
}
function deck(u, f) {
  const { width: w, height: h } = u
  return (x, y, d) => {
    const depth = Math.min(w / 43, h / 27)
    const scale = (depth * 29) / (29 + Math.max(0, d))
    return { x: w / 2 + (x - 0.37 * f.x) * scale, y: h * 0.43 + (2.4 + 0.37 * f.y - y) * scale, scale }
  }
}
function project3d(u) {
  const factor = u.height * u.cam.projectionMatrix.elements[5] * 0.5
  return (x, y, d) => {
    const p = u.project(aim.set(x, y, -d))
    const v = aim.set(x, y, -d).applyMatrix4(u.cam.matrixWorldInverse)
    return { x: p.x, y: p.y, scale: factor / Math.max(0.1, -v.z) }
  }
}
function line(g, x, y, x2, y2) {
  g.beginPath()
  g.moveTo(x, y)
  g.lineTo(x2, y2)
  g.stroke()
}
function ring(g, x, y, r, lo = 0, hi = tau, fill = false) {
  g.beginPath()
  g.arc(x, y, r, lo, hi)
  if (fill) g.fill()
  else g.stroke()
}
function label(g, x, y, text, color, px) {
  g.save()
  g.font = '600 ' + px + 'px "SFMono-Regular",Consolas,"PingFang SC","Microsoft Yahei",sans-serif'
  const w = g.measureText(text).width + 18
  const h = px + 10
  g.translate(clamp(x, w / 2 + 6, g.canvas.clientWidth - w / 2 - 6), y)
  g.fillStyle = 'rgba(1,11,22,.88)'
  g.fillRect(-w * 0.5, -h * 0.5, w, h)
  g.fillStyle = color
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 0, 1)
  g.restore()
}
const compass = (x, y) => {
  const i = Math.round((Math.atan2(-y, x) * 4) / pi)
  return ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'][(8 + i) % 8]
}

export class Visor {
  constructor(app) {
    this.app = app
    const $ = app.$
    this.glass = $('visor')
    this.g = this.glass.getContext('2d')
    this.keys = new Set()
    this.moving = null
    this.held = null
    this.thumb = { x: 0, y: 0 }
    this.knob = app.root.querySelector('.stick')
    this.traverse = app.root.querySelector('.traverse')
    this.cell = app.root.querySelector('#burn em')
    this.touch = touch()
  }
  listen() {
    const app = this.app,
      on = app.on,
      $ = app.$,
      screen = $('flight'),
      burn = $('burn')
    // A second finger can press this while steering or boosting. Browsers may
    // omit click entirely or send it to the pointer-capturing flight surface.
    on($('ghost'), 'pointerdown', e => {
      if (app.modal || e.button !== 0 || e.pointerType === 'mouse') return
      e.preventDefault()
      this.decoy()
    })
    // Mouse and assistive activation. decoy() just queues one pulse and the
    // flight rules accept only one resolved diversion per crossing.
    on($('ghost'), 'click', () => this.decoy())
    on(window, 'keyup', e => {
      this.keys.delete(e.key.toLowerCase())
    })
    on(window, 'blur', () => this.release())
    on(screen, 'pointerdown', e => {
      if (e.button !== 0 || app.modal || e.target.closest('button') || this.moving) return
      e.preventDefault()
      screen.setPointerCapture(e.pointerId)
      const rect = screen.getBoundingClientRect()
      if (e.pointerType === 'touch') this.touch = true
      this.moving = { x: e.clientX, y: e.clientY, id: e.pointerId }
      this.knob.style.left = e.clientX - rect.left + 'px'
      this.knob.style.top = e.clientY - rect.top + 'px'
      this.knob.hidden = false
      this.knob.firstElementChild.style.transform = ''
    })
    on(burn, 'pointerdown', e => {
      if (e.button !== 0 || this.held != null || app.modal) return
      e.preventDefault()
      this.held = e.pointerId
      burn.setPointerCapture(e.pointerId)
    })
    on(screen, 'pointermove', e => {
      if (e.pointerId !== this.moving?.id) return
      const x = e.clientX - this.moving.x,
        y = this.moving.y - e.clientY
      const k = Math.max(43, Math.hypot(x, y))
      this.thumb.x = x / k
      this.thumb.y = y / k
      this.knob.firstElementChild.style.transform =
        'translate(' + (32 * x) / k + 'px,' + (-32 * y) / k + 'px)'
    })
    const off = e => {
      if (e.pointerId === this.held) this.held = null
      if (e.pointerId === this.moving?.id) this.resetThumb()
    }
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) on(screen, ev, off)
  }
  resetThumb() {
    this.knob.hidden = true
    this.moving = null
    this.thumb.x = 0
    this.thumb.y = 0
  }
  release() {
    this.pulse = false
    this.keys.clear()
    this.held = null
    this.resetThumb()
  }
  decoy() {
    if (!this.app.$('ghost').hidden && !this.app.modal) this.pulse = true
  }
  key(k, repeat = false) {
    if (k === 'q') {
      if (!repeat) this.decoy()
      return true
    }
    if (!keyList.includes(k)) return false
    this.keys.add(k)
    if (k !== ' ' && k !== 'shift') this.touch = false
    return true
  }
  input() {
    const has = k => this.keys.has(k)
    const val = (a, b) => (has(a) || has(b) ? 1 : 0)
    return {
      x: this.thumb.x + val('d', 'arrowright') - val('a', 'arrowleft'),
      y: this.thumb.y + val('w', 'arrowup') - val('s', 'arrowdown'),
      boost: has(' ') || has('shift') || this.held != null,
      ghost: this.pulse,
    }
  }
  start(f) {
    const $ = this.app.$,
      c = f.course
    this.release()
    write($('legNumber'), c.id === 'contact' ? '01' : '03')
    write($('leg'), c.name)
    $('sigbar').innerHTML = '<i></i>'.repeat(c.gates.length)
    this.traverse.innerHTML =
      '<i></i>' + c.gates.map(g => '<b style="left:' + (100 * g.s) / c.length + '%"></b>').join('')
    this.route = this.traverse.firstElementChild
    this.help = ''
    $('comms').hidden = true
    $('ghost').hidden = true
    this.toastUntil = -1
  }
  toast(f, text, warning = false, duration = 1.64) {
    const el = this.app.$('comms')
    this.toastUntil = timeOf(f) + duration
    write(el, text)
    el.classList.toggle('warn', warning)
  }
  render(f, opening, m) {
    const a = this.app,
      u = a.u,
      $ = a.$,
      w = u.width,
      h = u.height,
      glass = this.glass
    const narrow = w < 820 || h < 526,
      portrait = w / h < 0.98
    const c = f.course,
      contact = c.id === 'contact',
      rescue = c.id === 'return'
    if (a.map) chart(u, f, opening)
    const fit = Math.min(2, devicePixelRatio || 1)
    const gw = Math.round(w * fit),
      gh = Math.round(h * fit)
    if (gw !== glass.width || gh !== glass.height) {
      glass.width = gw
      glass.height = gh
      this.g.setTransform(fit, 0, 0, fit, 0, 0)
    }
    const g = this.g
    g.clearRect(0, 0, w, h)
    const pass = crossingState(f)
    const scan = scanning(f),
      remaining = c.length - f.s
    const active = gap(f) || (scan ? { s: c.length + 12, r: sampleRadius(f), x: 0, y: 0 } : null)
    const zone = active && !contact && c.deep && (active.s - f.s) / f.v < 1.88
    const t = timeOf(f)
    const time = seconds(f)
    const shot = f.boost > 0.28
    const aimDir = a.map ? deck(u, f) : project3d(u)
    const get = (x, y, d) => aimDir(x, y, d)
    const risk = need(f)
    const force = !contact && risk > 2.2
    const offset = (f.step - f.hit) / HZ
    if (offset < 0.65 && !a.reduced) {
      g.save()
      const shade = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, 0.49 * Math.hypot(w, h))
      shade.addColorStop(0, '#d95a2500')
      shade.addColorStop(1, 'rgba(255,76,25,' + 0.67 * Math.exp(-6 * offset) + ')')
      g.fillStyle = shade
      g.fillRect(0, 0, w, h)
      g.restore()
    }
    write($('hp'), String(3 - f.damage) + '/3')
    for (let i = 0; i < 3; i++) $('keel').children[i].classList.toggle('off', i < f.damage)
    $('burn').classList.toggle('active', shot)
    $('burn').classList.toggle('cold', f.charging)
    this.cell.style.transform = 'scaleX(' + f.cell / 100 + ')'
    write($('burn').querySelector('b'), f.charging ? '充能' : shot ? '加速中' : '推进')
    this.route.style.transform = 'scaleX(' + f.s / c.length + ')'
    const telemetry = $('flight').dataset
    const align = active || { x: 0, y: 0, s: c.length }
    telemetry.deflectionX = (align.x - f.x).toFixed(2)
    telemetry.deflectionY = (align.y - f.y).toFixed(2)
    telemetry.toGate = (align.s - f.s).toFixed(2)
    telemetry.target = String(f.target)
    telemetry.speed = f.v.toFixed(2)
    telemetry.fuel = String(Math.floor(f.cell))
    telemetry.mode = scan ? 'scan' : zone ? (rescue ? 'coast' : 'fast') : active ? 'marker' : 'exit'
    telemetry.cross = pass ? (pass.p.spent != null ? 'decoy' : pass.clear ? 'clear' : 'danger') : ''
    telemetry.misses = String(f.passes.filter(p => p.clear === false).length)
    telemetry.track = String(pass ? pass.p.index + 1 : 0)
    telemetry.evade = pass ? (pass.center - f.y + pass.p.dir * (radius(c) + 1.6)).toFixed(2) : '0'
    telemetry.ghosts = String(f.ghosts)
    $('ghost').hidden = !pass || !f.ghosts || pass.p.spent != null || opening < 1
    if (pass) write($('ghostCount'), String(f.ghosts))
    telemetry.sample = String(Math.round(100 * f.focus))
    telemetry.links = String(f.linked)
    telemetry.pilot = opening < 1 ? 'inbound' : f.result
    write(
      $('signals'),
      (contact ? '已校准 ' : rescue ? '已接应 ' : '已中继 ') + f.signals + '/' + c.gates.length,
    )
    for (let i = 0; i < c.gates.length; i++) {
      const passed = f.target > i
      const ok = passed && f.events.some(e => e.k === 'gate' && e.index === i)
      $('sigbar').children[i].className = ok ? 'got' : passed ? 'missed' : ''
    }
    $('flight').classList.toggle('urgent', !contact && (time < 8 || risk > 0.43 * c.cruise))
    const distance = Math.ceil(remaining * 10)
    write(
      $('countdown'),
      contact
        ? (distance / 1000).toFixed(2) + ' km'
        : Math.max(0, time).toFixed(1) + ' s　' + (distance / 1000).toFixed(1) + ' km',
    )
    const fallback =
      contact && f.target === 0
        ? this.touch
          ? '拖动屏幕改变方向'
          : '<kbd>W A S D</kbd> 或方向键移动'
        : contact
          ? '沿光环飞行，避开碎片'
          : rescue
            ? '穿过接应点，带回失联舰'
            : '穿过接力点，延长通讯窗口'
    let help =
      opening < 1
        ? contact
          ? c.deep
            ? '校准至少两道光环，解锁扫描'
            : '飞过三道光环，靠近水滴'
          : rescue
            ? '接应失联舰，及时撤离'
            : '传出记录，穿过至少三道光环'
        : force && !shot && !f.charging
          ? this.touch
            ? '按住右下角推进，赶在封锁前离开'
            : '按住 <kbd>空格</kbd> 推进，赶在封锁前离开'
          : !active
            ? contact
              ? '准备近距接触'
              : '向前推进，离开封锁区'
            : contact && f.target === 1 && t < 12
              ? this.touch
                ? '拖动屏幕，让白点进入光环'
                : '<kbd>W A S D</kbd> 让白点进入光环'
              : Math.abs(f.x) >= 18.95 || Math.abs(f.y) >= 10.96
                ? '已到航道边缘，向内调整'
                : fallback
    if (opening >= 1 && c.deep) {
      if (scan) help = this.touch ? '拖动对准水滴，松开推进完成扫描' : '对准水滴，累计扫描 1.2 秒'
      else if (contact && !active) help = f.focus === 1 ? '镜面样本已记录' : '校准不足，无法提前预判'
      else if (zone)
        help = rescue
          ? '松开推进，共速接应更多船'
          : this.touch
            ? '按住推进，高速接力'
            : '按住 <kbd>空格</kbd> 高速接力'
      else if (!contact && !force && active) help = rescue ? '靠近光环时松开推进' : '加速过环，延长通讯时间'
    }
    if (pass) {
      const { p, clear, sign } = pass
      const up = sign > 0
      const move = this.touch
        ? up
          ? '向上拖动'
          : '向下拖动'
        : up
          ? '<kbd>W</kbd> 上移'
          : '<kbd>S</kbd> 下移'
      help = p.spent != null ? '幻影正在引开水滴' : clear ? '保持航向，等待水滴飞过' : move + '避开红线'
    }
    if (this.help !== help) {
      $('flightHelp').innerHTML = help
      this.help = help
    }
    $('comms').hidden = !!pass || t >= this.toastUntil || opening < 1
    if (opening < 1) return
    g.save()
    g.lineCap = 'round'
    g.shadowBlur = 3
    g.shadowColor = 'rgba(1,9,26,.9)'
    const pixels = narrow ? 11 : 13
    if (pass) {
      // One guidance cue at a time. Gate instructions resume on the tick
      // after the crossing. Top stripe marks the locked plane, independent
      // of camera pan. A text and shape cue accompany both colours.
      const { p, clear, sign, center, toGo } = pass
      const fake = p.spent != null
      const tint = clear ? aqua : '#ff9e77',
        cx = w * 0.5,
        cy = h * (portrait ? 0.276 : 0.235)
      const indicator = fake ? '幻影已释放' : clear ? '航线安全' : sign > 0 ? '↑  上移' : '↓  下移'
      const title = '水滴折返   ·   ' + indicator
      const wide = clamp(w * 0.26, 144, 241)
      const heightOffset = portrait ? 8 : 4
      label(g, cx, cy, title, tint, pixels + 2)
      g.lineWidth = 3
      g.strokeStyle = 'rgba(3,13,26,.9)'
      line(g, cx - wide / 2, cy + 23, cx + wide / 2, cy + 23)
      g.strokeStyle = tint
      line(g, cx - wide / 2, cy + 23, cx - wide / 2 + wide * clamp(toGo / p.span), cy + 23)
      if (!fake) {
        const z = Math.max(6, toGo)
        const pt = get(f.x, center, z)
        const left = get(f.x - 16, lane(p, f.x - 16), z)
        const right = get(f.x + 16, lane(p, f.x + 16), z)
        const angle = Math.atan2(right.y - left.y, right.x - left.x)
        g.save()
        g.translate(pt.x, pt.y)
        g.rotate(angle)
        g.lineWidth = 1.59
        g.strokeStyle = clear ? '#83ffdfa6' : '#ff8956'
        const r = clamp(w * 0.07, 22, 65)
        const bar = clamp(w * 0.28, 92, h * 0.5)
        for (const side of [-1, 1]) {
          const x = side * r
          g.globalAlpha = clear ? 0.44 : 0.76
          line(g, x, 0, side * bar, 0)
          g.lineWidth = 2.1
          g.globalAlpha = clear ? 0.59 : 1
          line(g, x, 0, x + side * 7, 7)
          line(g, x, 0, x + side * 7, -7)
        }
        g.restore()
        if (!clear) {
          for (const side of [-1, 1]) {
            const y = h * 0.51 - sign * (26 + heightOffset)
            const x = cx + side * clamp(w * 0.14, 31, 144)
            g.strokeStyle = tint
            g.lineWidth = 2.6
            for (let j = 0; j < 2; j++) {
              const base = y - sign * 9 * j
              line(g, x - 7, base, x, base - sign * 5)
              line(g, x + 7, base, x, base - sign * 5)
            }
          }
        }
      }
      g.restore()
      return
    }
    let warning
    for (let i = f.rock; i < c.rocks.length && c.rocks[i].s - f.s < 118; i++) {
      const o = c.rocks[i],
        z = o.s - f.s
      const d = predict(f, i)
      if (d.soon > 2.64 || d.miss > 1.34 || f.guard > d.soon + 0.03) continue
      const p = get(rockX(o, t), rockY(o, t), z)
      const r = clamp(o.r * p.scale + 6, 14, h * 0.19)
      const red = d.miss < 0.31
      g.strokeStyle = red ? hot : amber
      g.lineWidth = red ? 2 : 1.4
      g.globalAlpha = red ? 0.98 : 0.72
      for (let j = 0; j < 4; j++) ring(g, p.x, p.y, r, j * pi * 0.5 + 0.52, j * pi * 0.5 + 1.05)
      if (red && !warning && d.soon > 0) warning = { p, r, d }
    }
    g.globalAlpha = 1
    if (active) {
      const dist = active.s - f.s
      const x = active.x - f.x,
        y = active.y - f.y,
        len = Math.hypot(x, y)
      const good = len <= active.r
      const excellent = len <= active.r * 0.45
      const goal = get(active.x, active.y, dist),
        aim = get(f.x, f.y, dist)
      const within = goal.x > 12 && goal.x < w - 12 && goal.y > h * 0.17 && goal.y < h * 0.84
      const xx = clamp(goal.x, 34, w - 34),
        yy = clamp(goal.y, h * (h < 440 ? 0.31 : 0.26), h * 0.76)
      const trueRadius = goal.scale * active.r
      const rad = clamp(trueRadius, portrait ? 17 : 19, h * 0.24)
      const gain = rad / trueRadius
      const ax = clamp(xx + (aim.x - goal.x) * gain, 10, w - 10),
        ay = clamp(yy + (aim.y - goal.y) * gain, h * 0.16, h * 0.764)
      const A = within ? Math.atan2(yy - ay, xx - ax) : Math.atan2(-y, x)
      const color = good && (!zone || synchronized(f)) ? aqua : amber
      if (within) {
        g.strokeStyle = '#000918b3'
        g.lineWidth = 3.58
        ring(g, xx, yy, rad)
        g.strokeStyle = good ? '#70ffe2' : '#c4f3ff'
        g.lineWidth = 1.54
        ring(g, xx, yy, rad)
        for (let i = 0; i < 4; i++) {
          const a = (i * pi) / 2
          g.lineWidth = 2.07
          line(
            g,
            xx + Math.cos(a) * (rad + 2),
            yy + Math.sin(a) * (rad + 2),
            xx + Math.cos(a) * (rad + 7),
            yy + Math.sin(a) * (rad + 7),
          )
        }
      }
      if (!good) {
        const h = Math.hypot(xx - ax, yy - ay)
        g.save()
        g.translate(ax, ay)
        g.rotate(A)
        g.strokeStyle = amber
        g.lineWidth = 2.4
        g.beginPath()
        g.moveTo(11, -4.4)
        g.lineTo(16, 0)
        g.lineTo(11, 4.4)
        g.stroke()
        if (h > rad + 33) {
          g.globalAlpha = 0.83
          g.lineWidth = 1.4
          g.setLineDash([3, 6])
          line(g, 20, 0, h - rad - 9, 0)
        }
        g.restore()
      }
      g.lineWidth = 2
      g.strokeStyle = '#041428'
      g.fillStyle = good ? aqua : '#fff'
      ring(g, ax, ay, 3.65)
      ring(g, ax, ay, 3.65, 0, tau, true)
      if (good && rad > 23) {
        g.lineWidth = 1.35
        g.strokeStyle = excellent ? aqua : cold
        for (let i = 0; i < 4; i++) ring(g, ax, ay, 8, 0.24 + (i * pi) / 2, 1.33 + (i * pi) / 2)
      }
      if (scan && within) {
        g.save()
        g.lineWidth = 3.74
        g.strokeStyle = '#02101cd9'
        ring(g, xx, yy, rad + 9)
        if (f.focus > 0) {
          g.strokeStyle = good ? aqua : amber
          ring(g, xx, yy, rad + 9, -pi * 0.5, -pi * 0.5 + f.focus * tau)
        }
        g.restore()
      }
      const plane = good ? (excellent ? '正中' : '已对准') : compass(x, y) + '  调整'
      const range = dist > 100 ? (dist / 100).toFixed(1) + ' km' : Math.max(1, Math.round(dist * 10)) + ' m'
      const status = scan
        ? (good ? '扫描中' : compass(x, y) + ' 对准') + '  ' + Math.floor(f.focus * 100) + '%'
        : zone && good
          ? (rescue ? (synchronized(f) ? '共速' : '减速') : synchronized(f) ? '高速' : '加速') + '  ' + range
          : plane + '  ' + range
      const title = status
      const labelY = clamp(yy - rad - 22, h * (h < 510 ? 0.26 : 0.239), h * 0.59)
      if (!warning || Math.hypot(xx - warning.p.x, labelY - warning.p.y) > warning.r + 48)
        label(g, xx, labelY, title, color, pixels)
    }
    if (warning) {
      const { p, r, d } = warning
      const y = clamp(p.y + r + 21, h * 0.32, h * 0.72)
      const arrow = compass(-d.dx, -d.dy)
      label(g, p.x, y, arrow + '  避让  ' + d.soon.toFixed(1) + 's', warn, pixels)
    }
    g.restore()
  }
}
