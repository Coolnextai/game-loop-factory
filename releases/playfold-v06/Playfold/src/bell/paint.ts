import { W, H, hand, type Point, type Actor, type Platform } from './rules.ts'
import {
  type Game,
  handAt,
  golden,
  till,
  needed,
  glow,
  tuned,
  hp,
  found,
  openGate,
  clamp,
  meter,
  phraseChoice,
  interval,
  onBeat,
  notePhase,
  waveY,
  waveX,
  waveRadius,
  birdCount,
  guidance,
  clock,
} from './game.ts'
import { type Art, sky, portrait } from './art.ts'
type C = CanvasRenderingContext2D
const tau = Math.PI * 2
const { sin, cos } = Math
const dark = '#142b43',
  paper = '#f8fdff',
  cyan = '#75fffc',
  amber = '#ffd680'
const font = '"Manrope Variable","PingFang SC","Microsoft YaHei",system-ui,sans-serif'
const noise = (n: number) => Math.abs(sin(92.13 * n) * 41235.12) % 1
function dot(c: C, x: number, y: number, r: number, color: string) {
  c.fillStyle = color
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fill()
}
function oval(c: C, x: number, y: number, w: number, h: number, color: string, angle = 0) {
  c.fillStyle = color
  c.beginPath()
  c.ellipse(x, y, w, h, angle, 0, tau)
  c.fill()
}
function line(c: C, x1: number, y1: number, x2: number, y2: number, w: number, color: string) {
  c.beginPath()
  c.moveTo(x1, y1)
  c.lineTo(x2, y2)
  c.lineWidth = w
  c.strokeStyle = color
  c.stroke()
}
function ring(
  c: C,
  x: number,
  y: number,
  r: number,
  w: number,
  color: string,
  progress = 1,
  angle = -tau / 4,
) {
  c.beginPath()
  c.arc(x, y, Math.max(0.1, r), angle, angle + Math.min(1, Math.max(0, progress)) * tau)
  c.lineWidth = w
  c.strokeStyle = color
  c.stroke()
}
function light(c: C, x: number, y: number, r: number, color: string, opacity = 1) {
  const grad = c.createRadialGradient(x, y, 0, x, y, r)
  grad.addColorStop(0, color)
  grad.addColorStop(1, color.slice(0, 7) + '00')
  c.save()
  c.globalAlpha *= opacity
  c.fillStyle = grad
  c.fillRect(x - r, y - r, r * 2, r * 2)
  c.restore()
}
function text(
  c: C,
  str: string,
  x: number,
  y: number,
  size: number,
  color = paper,
  align: CanvasTextAlign = 'center',
  bold = 650,
) {
  c.font = bold + ' ' + size + 'px ' + font
  c.textBaseline = 'middle'
  c.textAlign = align
  c.fillStyle = color
  c.fillText(str, x, y)
}
function rect(c: C, x: number, y: number, w: number, h: number, r: number, color: string) {
  c.fillStyle = color
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fill()
}
function diamond(c: C, x: number, y: number, r: number, color: string) {
  c.save()
  c.translate(x, y)
  c.rotate(tau / 8)
  c.fillStyle = color
  c.fillRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44)
  c.restore()
}
function cross(c: C, x: number, y: number, r: number, color: string) {
  c.save()
  c.translate(x, y)
  c.fillStyle = color
  c.beginPath()
  c.moveTo(0, -r)
  c.quadraticCurveTo(0, 0, r * 0.69, 0)
  c.quadraticCurveTo(0, 0, 0, r)
  c.quadraticCurveTo(0, 0, -r * 0.69, 0)
  c.quadraticCurveTo(0, 0, 0, -r)
  c.fill()
  c.restore()
}
function grad(c: C, y: number, end: number, from: string, to: string, area?: [number, number]) {
  const g = c.createLinearGradient(0, y, 0, end)
  g.addColorStop(0, from)
  g.addColorStop(1, to)
  c.fillStyle = g
  c.fillRect(area?.[0] || 0, Math.min(y, end), area?.[1] || W, Math.abs(y - end))
}
function hint(
  c: C,
  txt: string,
  x: number,
  y: number,
  color = paper,
  size = 20,
  fill = '#122335df',
  local = false,
) {
  c.font = '650 ' + size + 'px ' + font
  const w = c.measureText(txt).width + 28,
    mid = local ? x : clamp(x, w / 2 + 10, W - w / 2 - 10)
  rect(c, mid - w / 2, y - size * 0.87, w, size * 1.74, 8, fill)
  text(c, txt, mid, y + 0.5, size, color)
}
function ground(c: C, art: Art, platform: Platform, box: boolean, debug: boolean) {
  const { left: x, right, y } = platform,
    w = right - x
  if (box) {
    const h = clamp(w * 0.16, 44, 174)
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x + 28, y - 22)
    c.lineTo(right + 28, y - 22)
    c.lineTo(right, y)
    c.closePath()
    c.fillStyle = '#f7fafe'
    c.fill()
    c.beginPath()
    c.moveTo(right, y)
    c.lineTo(right + 28, y - 22)
    c.lineTo(right + 28, y + h - 22)
    c.lineTo(right, y + h)
    c.closePath()
    c.fillStyle = '#8895a9'
    c.fill()
    grad(c, y, y + h, '#bac4d1', '#9ca9bb', [x, w])
    line(c, x, y, right, y, 3, '#667589')
    for (let i = x + 4; i < right; i += 52) {
      line(c, i, y + 3, i, y + h, 1, '#f9fdff63')
      line(c, i, y - 1, i + 28, y - 22, 1, '#bbc7d7')
    }
    for (let i = 40; i < h; i += 40) line(c, x, y + i, right, y + i, 1, '#f9fdff48')
    if (debug) text(c, Math.round(w) + ' × ' + (H - y), x + w / 2, y + h / 2, 17, '#394b66')
    return
  }
  const img = art.bellbridge
  const h = clamp(w * 0.165, 77, 179)
  c.drawImage(img, 0, 111, img.width, 330, x - 3, y - h * 0.135, w + 6, h * 1.16)
  if (debug) line(c, x, y, right, y, 2, '#54ffe1')
}
function atmosphere(c: C, g: Game, art: Art, t: number, box: boolean, compact: boolean) {
  const z = g.zone
  const pan = g.x / W - 0.5
  if (box) {
    grad(c, 0, H, '#e0e6ee', '#f8fbff')
    for (let x = 0; x <= W; x += 40) line(c, x, 0, x, H, x % 200 === 0 ? 1.6 : 0.8, '#bbc5d76e')
    for (let y = 0; y <= H; y += 40) line(c, 0, y, W, y, y % 200 === 0 ? 1.6 : 0.8, '#bbc5d76e')
    for (let i = 0; i < 7; i++) {
      const x = noise(i + g.stage) * W,
        h = noise(i + 1) * 190 + 90
      rect(c, x, 620 - h, 70, h, 0, '#c2ccda45')
      rect(c, x + 70, 620 - h, 24, h, 0, '#aab6c744')
    }
  } else {
    c.drawImage(art[sky(z.sky)], -18 - pan * 32, -12, W + 36, H + 24)
    if (!z.boss) {
      // Near objects and clouds travel at different depths. The collision plane never moves.
      c.save()
      c.globalAlpha = 0.68
      if (g.stage % 2 !== 1)
        c.drawImage(
          art.bellplum,
          -246 - pan * 79,
          191 + (g.stage === 2 ? 105 : 0) + sin(t * 0.017) * 3,
          550,
          502,
        )
      else {
        c.translate(W, 0)
        c.scale(-1, 1)
        c.drawImage(art.bellplum, -233 + pan * 75, 238 + sin(t * 0.016) * 3, 555, 507)
      }
      c.restore()
      if (g.stage === 0 || g.stage === 4) {
        const x = 635 + 55 * sin(t * 0.005) - pan * 62,
          y = 148 + sin(t * 0.016) * 12
        c.save()
        c.globalAlpha = g.stage === 4 ? 0.7 : 0.5
        c.drawImage(art.bellwhale, x - 132, y, 264, 132)
        c.restore()
      }
      grad(c, H, 217, z.sky === 'lunar' ? '#091c4659' : '#1c426b4a', '#25446000')
    }
  }
  if (z.boss) {
    const stage = meter(g),
      a = openGate(g) ? 0.5 : 1
    const x = 639 + sin(t * 0.011 + g.seed) * 99 - pan * 38,
      y = 189 + cos(t * 0.021 + stage) * 12
    c.save()
    c.globalAlpha *= a
    if (box) {
      oval(c, x, y, 284, 106, '#9fabbc', 0.07)
      oval(c, x - 169, y - 32, 30, 30, '#67819a')
      line(c, x + 234, y, x + 338, y - 70, 33, '#8492a7')
    } else {
      light(
        c,
        x,
        y + 40,
        380,
        g.reply === 'breath'
          ? '#ffdfa1'
          : g.reply === 'anchor'
            ? '#65fcff'
            : stage === 2
              ? '#eda1ff'
              : '#78efff',
        0.32,
      )
      for (let i = 0; i < 3; i++) {
        const u = t * 0.007 * (i === 0 ? 1 : -1)
        ring(c, x, y + 5, 135 + i * 27, 2, '#faedd8a1', 0.87, u)
        diamond(c, x + cos(u) * (135 + i * 27), y + 5 + sin(u) * (135 + i * 27), 6, '#ffe0a7')
      }
      c.drawImage(art.bellwhale, x - 345, y - 154, 690, 345)
      light(c, x - 195, y - 35, 58, stage === 2 ? '#ff9498' : '#67ffff', 0.72)
    }
    c.restore()
  }
  if (!box) {
    grad(c, H, 488, '#0f294780', '#233d6b00')
    if (!compact)
      for (let i = 1; i <= 39; i++) {
        const x = W + 30 - ((t * (0.36 + noise(i + 0.5) * 1.9) + noise(i) * 1370) % 1340),
          y = (noise(i + 0.2) * 740 + t * (0.42 + 0.35 * noise(i + 4)) + sin(i + t * 0.021) * 24) % 750
        if (i % 3)
          oval(
            c,
            x,
            y,
            2 + noise(i) * 6,
            1.2 + noise(i + 1) * 1.8,
            i % 2 ? '#ffae57d6' : '#db4929cb',
            sin(i + t * 0.021) * 2,
          )
        else cross(c, x, y, 3 + noise(i + 2) * 6, '#fff0bee8')
      }
  }
  for (const p of z.platforms) ground(c, art, p, box, box && !compact)
}
function stand(
  c: C,
  x: number,
  y: number,
  dir: number,
  frame: number,
  run: boolean,
  actor: Actor,
  art: Art,
  box: boolean,
) {
  c.save()
  c.translate(x, y)
  c.scale(dir, 1)
  if (box) {
    const lean = frame === 4 && !run ? 29 : run ? 16 : 0
    const stride = run ? sin((frame * tau) / 6) * 32 : frame === 4 ? 25 : 10
    const color = '#425472'
    for (const side of [-1, 1]) {
      line(c, -lean * 0.28, -54, -lean * 0.2 + side * stride, -29, 12, color)
      line(c, -lean * 0.2 + side * stride, -29, -lean + side * stride * 1.3, -6, 11, color)
      line(c, lean * 0.36, -89, lean * 0.4 - stride * side, -52, 10, color)
      dot(c, -lean + side * stride * 1.3, -6, 6, color)
    }
    line(c, -lean * 0.28, -55, lean * 0.54, -89, 30, color)
    dot(c, lean * 0.74, -111, 16, color)
    line(c, lean * 0.74 + 5, -111, lean * 0.74 + 14, -111, 4, '#bcf7ff')
    c.restore()
    return
  }
  const w = actor === 'warden',
    img = w ? (run ? art.bellwrun : art.bellwposes) : run ? art.bellrun : art.bellposes
  const pivot = run
    ? w
      ? [
          [270, 470],
          [266, 485],
          [272, 486],
          [276, 490],
          [265, 500],
          [272, 500],
        ]
      : [
          [258, 462],
          [245, 489],
          [248, 494],
          [257, 474],
          [245, 492],
          [251, 492],
        ]
    : w
      ? [
          [246, 476],
          [247, 475],
          [252, 479],
          [238, 475],
          [220, 458],
          [261, 489],
        ]
      : [
          [257, 469],
          [254, 469],
          [240, 452],
          [245, 461],
          [223, 444],
          [258, 488],
        ]
  const [px, py] = pivot[frame]
  const unit = run ? 0.279 : 0.287
  const x0 = w && run && frame === 1 ? 24 : 0,
    y0 = 0
  c.drawImage(
    img,
    (frame % 3) * 512 + x0,
    Math.floor(frame / 3) * 512 + y0,
    512 - x0,
    512 - y0,
    (x0 - px) * unit,
    (y0 - py) * unit,
    (512 - x0) * unit,
    (512 - y0) * unit,
  )
  c.restore()
}
function actor(c: C, g: Game, art: Art, box: boolean, t: number) {
  const { x, y } = g
  const floor = g.zone.platforms
    .filter(p => p.y >= g.y - 0.1 && g.x >= p.left - 15 && g.x <= p.right + 15)
    .sort((a, b) => a.y - b.y)[0]
  if (floor) oval(c, x, floor.y + 2, 32 - clamp((floor.y - y) / 15, 0, 19), 5, '#111e4160')
  const running = g.floor && Math.abs(g.dx) > 1 && !g.cast && !g.landing
  const frame = g.dash
    ? 4
    : g.cast
      ? 5
      : g.landing
        ? 1
        : !g.floor
          ? g.dy < 0
            ? 2
            : 3
          : running
            ? Math.floor(t / 4) % 6
            : 0
  c.save()
  if (g.iFrames > 0 && !g.dash && Math.floor(g.t / 4) % 2 === 0) c.globalAlpha = 0.55
  if (g.dash) {
    for (let i = 3; i > 0; i--) {
      c.save()
      c.globalAlpha *= 0.26 / i
      stand(c, x - 27 * g.face * i, y, g.face, frame, false, g.spec.actor, art, box)
      c.restore()
      if (!box)
        line(c, x - 30 * g.face, y - 29 - i * 16, x - (66 + i * 27) * g.face, y - 29 - i * 16, 4, '#fff3baa3')
    }
  }
  if (!box) light(c, x, y - 77, 100, '#dcfaff', 0.52)
  stand(c, x, y, g.face, frame, running, g.spec.actor, art, box)
  c.restore()
  if (g.gift === 'ward' && g.harmony >= 2) ring(c, x, y - 67, 68, 3, '#baffee', 0.91, t * 0.025)
}

function bird(c: C, x: number, y: number, size: number, color: string, flap: number) {
  c.save()
  c.translate(x, y)
  c.scale(size, size)
  c.beginPath()
  c.moveTo(-19, -22 + flap)
  c.lineTo(1, -6)
  c.lineTo(10, -15)
  c.lineTo(25, -16)
  c.lineTo(13, -7)
  c.lineTo(2, 7)
  c.lineTo(-28, 16)
  c.lineTo(-9, 0)
  c.closePath()
  c.fillStyle = color
  c.fill()
  c.beginPath()
  c.moveTo(-6, 0)
  c.lineTo(10, -15)
  c.lineTo(1, 7)
  c.fillStyle = '#d2a057'
  c.fill()
  c.restore()
}
function gateAndBird(c: C, g: Game, t: number, box: boolean, compact: boolean) {
  const { door: d, bird: p } = g.zone
  const open = openGate(g)
  const color = box ? '#6484a6' : open ? '#ffe09a' : '#fff9e4'
  if (!found(g)) {
    const y = p.y + sin(t * 0.05) * 6
    if (!box) light(c, p.x, y, 53, '#ffc655', 0.83)
    dot(c, p.x, y, 24, box ? '#bfcddd' : '#7444198e')
    ring(c, p.x, y, 28, 1.5, color, 0.8, t * 0.02)
    bird(c, p.x, y, 0.89, box ? '#47627d' : '#fffada', sin(t * 0.18) * 6)
    cross(c, p.x + 25, y - 16, 7, '#fff5c4')
    if (!compact && g.stage === 0 && g.x > 738) hint(c, '拾取纸鸟', p.x, y - 52, '#ffedb1', 17)
  }
  c.save()
  c.translate(d.x, d.y - 84)
  c.globalAlpha = open ? 1 : 0.42
  if (open && !box) {
    light(c, 0, 0, 134, '#fff699', 0.77)
    oval(c, 0, 0, 45, 76, '#fffde8cc')
    for (let j = 0; j < 12; j++) {
      const f = (noise(j) + t / 72) % 1
      cross(c, (noise(j + 43) - 0.5) * 125, 85 - 210 * f, 8 * sin(f * Math.PI), '#ffffea')
    }
  }
  for (const w of [42, 51]) {
    c.beginPath()
    c.ellipse(0, 0, w, w * 1.6, 0, 0, tau)
    c.strokeStyle = box ? '#768da5' : '#5c4435'
    c.lineWidth = 6
    c.stroke()
    c.strokeStyle = color
    c.lineWidth = 3
    c.stroke()
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8
    diamond(c, sin(a) * 51, cos(a) * 82, 6, '#865138')
    diamond(c, sin(a) * 51, cos(a) * 82, 4, color)
  }
  if (open) {
    cross(c, 0, 0, 20 + 5 * sin(t * 0.12), '#edba51')
    if (!compact) hint(c, '风门', 0, -121, paper, 20, '#122335df', true)
  }
  c.restore()
}
function bell(c: C, p: Point, g: Game, t: number, ok: boolean, box: boolean, compact: boolean) {
  const kind = needed(g)
  const outer = kind === 'forward' ? '#793320' : kind === 'back' ? '#083871' : '#173e48'
  const mid = kind === 'forward' ? '#ffae27' : kind === 'back' ? '#59caff' : '#e4fff9'
  const lit = ok ? '#f6ffac' : mid
  const top = kind === 'forward' ? '#fff2aa' : kind === 'back' ? '#ccfaff' : '#ffffff'
  c.save()
  c.translate(p.x, p.y)
  if (!box) light(c, 0, 0, ok ? 83 : 63, lit, ok ? 0.98 : 0.57)
  if (!box && ok) {
    for (let i = 0; i < 6; i++) {
      const a = (i * tau) / 6 + t * 0.017
      cross(c, cos(a) * 45, sin(a) * 45, 4 + sin(a * 4 + t * 0.11) * 3, '#fff9cc')
    }
  }
  const radius = box ? g.spec.radius : 31
  if (interval(g)) {
    const offset = Math.abs(notePhase(g) - 42)
    ring(c, 0, 0, radius + 15, 3, outer)
    ring(c, 0, 0, radius + 15, 1.5, paper)
    ring(c, 0, 0, radius + offset, 3, onBeat(g) ? '#fbff92' : '#ff937f')
  }
  if (box) {
    dot(c, 0, 0, radius, ok ? '#7c6cff38' : '#92a2c828')
  }
  dot(c, 0, 0, 30, outer)
  ring(c, 0, 0, radius, 4, '#392e28')
  ring(c, 0, 0, radius, 2, lit)
  ring(c, 0, 0, radius + 5, 2, ok ? '#fffacd' : top, 0.68, t * 0.018)
  for (let i = 0; i < 4; i++) {
    const a = t * 0.009 + (i * tau) / 4
    diamond(c, cos(a) * radius, sin(a) * radius, 5, lit)
  }
  c.save()
  c.rotate(0.11 * sin(t * 0.085))
  ring(c, 0, -13, 5, 3, top)
  c.beginPath()
  c.moveTo(-15, 9)
  c.bezierCurveTo(-6, 1, -15, -12, 0, -13)
  c.bezierCurveTo(15, -12, 6, 1, 15, 9)
  c.closePath()
  const gl = c.createLinearGradient(-12, 0, 13, 0)
  gl.addColorStop(0, mid)
  gl.addColorStop(0.33, paper)
  gl.addColorStop(0.68, mid)
  gl.addColorStop(1, top)
  c.fillStyle = gl
  c.fill()
  line(c, -15, 10, 15, 10, 3, top)
  dot(c, 0, 15, 3, mid)
  c.restore()
  if (!compact && Math.abs(p.x - g.x) > 41) {
    const tx = kind === 'back' ? 'J' : kind === 'forward' ? 'K' : 'J / K'
    const y = box ? -71 : -58
    hint(c, tx, 0, y, top, 18, outer, true)
  }
  c.restore()
}
function tether(c: C, g: Game, art: Art, t: number, box: boolean) {
  if (!g.echo) return
  const a = handAt(g.echo),
    b = handAt(g),
    ok = tuned(g)
  const len = Math.hypot(b.x - a.x, b.y - a.y)
  const color = till(g) < 38 ? '#ff9677' : box ? '#594fd3' : ok ? '#ffffa5' : '#79fbff'
  c.save()
  c.globalAlpha = 0.57
  stand(c, g.echo.x, g.echo.y, g.echo.dir, 5, false, g.spec.actor, art, box)
  c.restore()
  ring(c, a.x, a.y, 54, 3, '#112b59aa')
  ring(c, a.x, a.y, 54, 4, color, till(g) / g.spec.stay)
  c.save()
  c.translate(a.x, a.y)
  c.rotate(Math.atan2(b.y - a.y, b.x - a.x))
  if (!box) {
    line(c, 0, 0, len, 0, 14, ok ? '#fff35e48' : '#3cfff462')
    for (const phase of [-1, 1]) {
      c.beginPath()
      c.moveTo(0, 0)
      for (let i = 1; i <= 44; i++) {
        const q = i / 44
        c.lineTo(q * len, phase * (sin(q * 19 - t * 0.21) * 6 + 4) * sin(q * Math.PI))
      }
      c.lineWidth = 1.5
      c.strokeStyle = color
      c.stroke()
    }
  }
  line(c, 0, 0, len, 0, 8, box ? '#eff5ff' : '#182c58b0')
  line(c, 0, 0, len, 0, 4, color)
  for (let j = 0; j < len / 60; j++) diamond(c, (j * 60 + t * 2.45) % len, 0, 4, box ? '#443fb2' : '#ffffff')
  c.restore()
}
function danger(c: C, g: Game, t: number, compact: boolean) {
  for (const w of g.waves) {
    if (w.passed) continue
    const age = g.local - w.start
    const y = waveY(g) + 9
    const x = waveX(g, w)
    c.save()
    const gilded = golden(g, w)
    const hot = gilded ? '#ffde76' : '#ff5161',
      outline = gilded ? '#744121' : '#6c153d',
      prog = clamp(1 + age / g.spec.warning, 0, 1)
    if (w.kind === 'shower') {
      grad(c, 95, 607, '#ff566700', age >= 0 ? '#fffaff' : gilded ? '#ffc33857' : '#f002464d', [x - 64, 128])
      for (const side of [-1, 1]) {
        line(c, x + side * 63, 186, x + side * 63, 600, 5, outline)
        line(c, x + side * 63, 186, x + side * 63, 600, 2, hot)
      }
      if (age >= 0) {
        rect(c, x - 58, 0, 116, 614, 5, '#ff7973ae')
        line(c, x, 0, x, 620, 16, '#fff8d4')
      } else {
        diamond(c, x, 179, 25, outline)
        ring(c, x, 179, 28, 4, hot, prog)
        text(c, gilded ? '音' : '!', x, 179, gilded ? 20 : 28)
        if (!compact && gilded) hint(c, '收弦借潮', x, 126, '#fff6db', 18, outline)
        line(c, x - 64, 586, x - 64 + prog * 128, 586, 7, hot)
      }
    } else if (age < 0) {
      const at = w.kind === 'ring' ? 640 : clamp(x, 47, W - 47)
      dot(c, at, y, 32, outline)
      ring(c, at, y, 34, 4, hot, prog)
      text(c, w.kind === 'ring' ? '↔' : w.dir === 1 ? '→' : '←', at, y, 30)
      if (!compact)
        hint(
          c,
          gilded ? '收弦借潮' : '跳起或冲刺',
          at < 85 ? 102 : at > 1195 ? 1178 : at,
          y - 79,
          '#fff6db',
          18,
          outline,
        )
    } else {
      const d = waveRadius(g, w)
      for (const at of w.kind === 'wash' ? [x] : [x - d, x + d]) {
        light(c, at, y, 93, hot, 0.76)
        for (let i = 0; i < 9; i++) {
          const len = 59 * sin(((i + 1) * Math.PI) / 10) + cos(t * 0.1 + i) * 5
          const px = at - 25 + i * 6
          line(c, px, y - len, px, y + len, 7, outline)
          line(c, px, y - len, px, y + len, 4, hot)
        }
        diamond(c, at, y, 21, '#fff3d2')
        diamond(c, at, y, 13, outline)
      }
    }
    c.restore()
  }
}
function bursts(c: C, g: Game, compact: boolean) {
  for (const e of g.events) {
    const k = e.kind,
      age = g.t - e.t
    const bad = ['hurt', 'fall', 'expire', 'warn', 'miss', 'wait'].includes(k)
    const color = bad ? '#ff8679' : k === 'return' || k === 'dodge' ? cyan : '#ffeaa1'
    if (k === 'danger' || k === 'arrival') continue
    const duration = k === 'borrow' ? 52 : k === 'good' ? 34 : 25
    c.save()
    if (age < duration) {
      const u = age / duration,
        f = 1 - (1 - u) ** 3
      c.save()
      c.globalAlpha *= 1 - u
      if (e.a && (k === 'play' || k === 'return' || k === 'miss')) {
        line(c, e.x, e.y, e.a.x, e.a.y, 16 * (1 - u), color)
        line(c, e.x, e.y, e.a.x, e.a.y, 7 * (1 - u), paper)
        const length = Math.hypot(e.a.x - e.x, e.a.y - e.y)
        for (let i = 0; i < length / 28; i++) {
          const q = noise(i + 1)
          cross(
            c,
            e.x + (e.a.x - e.x) * q,
            e.y + (e.a.y - e.y) * q + sin(i + 1) * f * 75,
            10 * (1 - u),
            paper,
          )
        }
      } else if (k === 'borrow' && e.a) {
        const a = e.a,
          u = age / duration,
          v = Math.sin(u * Math.PI)
        const x = e.x + (a.x - e.x) * u,
          y = e.y + (a.y - e.y) * u - v * 128
        ring(c, e.x, e.y, 32 + 94 * f, 7 * (1 - u), amber)
        for (let j = 0; j < 15; j++) {
          const q = j / 15
          const px = e.x + (a.x - e.x) * q,
            py = e.y + (a.y - e.y) * q - Math.sin(q * Math.PI) * 128
          cross(c, px, py, 5 + 9 * Math.max(0, 1 - 4 * Math.abs(u - q)), j % 2 ? amber : paper)
        }
        light(c, x, y, 105, amber, 0.8)
        diamond(c, x, y, 20, paper)
      } else if (['jump', 'land', 'shadow'].includes(k)) {
        oval(c, e.x, e.y, 14 + 35 * f, 5 - u * 4, '#fffad5')
      } else if (['good', 'dodge', 'bird', 'harmony', 'hurt', 'break'].includes(k)) {
        const y = e.y - (k === 'good' || k === 'bird' ? 0 : 56)
        for (let i = 0; i < 21; i++) {
          const a = (i * tau) / 21,
            r = 22 + f * (47 + noise(i) * 116)
          cross(c, e.x + cos(a) * r, y + sin(a) * r, 4 + 11 * noise(i + 31), i % 2 ? color : paper)
        }
        ring(c, e.x, y, 18 + 98 * f, 5 * (1 - u), color)
        light(c, e.x, y, 129, color, 0.48)
      }
      c.restore()
    }
    if (
      !compact &&
      e.label &&
      age <= 55 &&
      k !== 'portal' &&
      !g.events.some(j => j !== e && j.label && j.t > e.t && Math.hypot(j.x - e.x, j.y - e.y) < 196)
    ) {
      c.globalAlpha *= Math.min(1, (56 - age) / 15)
      hint(
        c,
        e.label,
        e.x,
        Math.max(122, e.y - (k === 'borrow' ? 60 : k === 'good' || k === 'bird' ? 103 : 164) - age * 0.63),
        bad ? '#fff1d6' : color,
        20,
        bad ? '#751c36ec' : '#10273ce3',
      )
    }
    c.restore()
  }
}
function previewLine(c: C, g: Game, box: boolean) {
  const phrase = g.zone.phrases[g.step]
  if (!phrase) return
  const a = handAt(phrase.start),
    b = handAt(phrase.end)
  if (phrase.shift) {
    a.x += phrase.shift.dx
    b.x += phrase.shift.dx
    a.y += phrase.shift.dy
    b.y += phrase.shift.dy
  }
  c.save()
  c.setLineDash([9, 9])
  line(c, a.x, a.y, b.x, b.y, 6, box ? '#fff' : '#071e46bc')
  line(c, a.x, a.y, b.x, b.y, 2.5, box ? '#5747be' : '#fffcce')
  for (const p of [a, b]) {
    line(c, p.x, p.y, p.x, p.y + hand, 2, box ? '#7361cb' : paper)
  }
  c.setLineDash([])
  for (const p of [a, b]) {
    oval(c, p.x, p.y + hand, 34, 8, box ? '#675beeaa' : '#fff2acd6')
    diamond(c, p.x, p.y, 13, box ? '#6353ca' : '#28385a')
    diamond(c, p.x, p.y, 8, paper)
    hint(c, p === a ? '留影' : '收弦', p.x, p.y - 91, paper, 18, box ? '#675ab7' : '#162b40dc')
  }
  c.restore()
}

// Telegraph a possible start for the *next* group, never a recommended key for the present one.
function anticipate(c: C, g: Game, box: boolean) {
  if (g.stage < 2 || g.phase !== 'play' || openGate(g) || needed(g) !== 'either') return
  const next = g.zone.phrases[g.step + 1]
  if (!next) return
  const { x, y } = next.start
  const ink = box ? '#5846aa' : '#0a2944ea'
  const label = box ? '#ffffff' : '#eefeff'
  const cy = Math.min(612, y + 34)
  diamond(c, x, y + 6, 10, ink)
  diamond(c, x, y + 6, 6, label)
  hint(c, '下组参考', x, cy, label, 17, ink)
}

function hud(c: C, g: Game, art: Art, box: boolean, showHint: boolean) {
  if (box) grad(c, 0, 112, '#eef4ffff', '#eef4ff00')
  else {
    grad(c, 0, 143, '#081d38c9', '#11294300')
    grad(c, H, 598, '#081b32d9', '#11223e00')
  }
  const tc = box ? dark : paper
  if (!box) {
    c.save()
    c.beginPath()
    c.arc(63, 58, 34, 0, tau)
    c.clip()
    c.drawImage(art[portrait(g.spec.actor)], g.spec.actor === 'warden' ? -81 : -73, 18, 228, 128)
    c.restore()
    ring(c, 63, 58, 35, 2.5, '#fff4c7')
  } else {
    diamond(c, 62, 55, 29, '#8393ae')
    text(c, '白', 62, 56, 22)
  }
  const n = hp(g)
  for (let i = 0; i < n; i++) {
    const x = 123 + i * 24
    diamond(c, x, 41, 12, box ? '#93a4bc' : '#321e35')
    diamond(c, x, 41, 10, i < g.fire ? (box ? '#5b6f9a' : '#ff8067') : '#5f5167')
    if (i < g.fire) diamond(c, x - 2, 39, 4, '#ffedb3')
  }
  const wid = Math.max(144, n * 24)
  for (let i = 0; i < 4; i++)
    rect(
      c,
      112 + (i * wid) / 4,
      62,
      wid / 4 - 5,
      7,
      3,
      g.harmony > i ? (box ? '#7164bf' : cyan) : box ? '#cad1de' : '#0e24398a',
    )
  if (g.still || g.harmony >= 2) {
    const title = g.still ? '静潮  ' + (g.still / 60).toFixed(1) + ' s' : 'L   静潮'
    text(c, title, 111, 91, 18, box ? dark : '#cefaff', 'left')
  } else if (g.gift) text(c, g.gift === 'wind' ? '风羽 · 二段跳' : '守潮 · 护音', 111, 91, 17, tc, 'left')
  else if (g.chain >= 2) text(c, g.chain + ' 连奏', 111, 91, 17, tc, 'left')
  const name = g.zone.boss
    ? '云鲸　' + ['初鸣', '返潮', '天籁'][meter(g)]
    : '0' + (g.stage + 1) + '　' + g.zone.name
  text(c, name, 640, 38, 25, tc)
  const total = g.zone.phrases.length
  for (let i = 0; i < total; i++) {
    const x = 640 + (i - (total - 1) / 2) * 34
    diamond(c, x, 72, 9, box ? '#aab6cd' : '#203044ae')
    diamond(
      c,
      x,
      72,
      7,
      i < g.step ? (box ? '#6852d4' : amber) : i === g.step ? tc : box ? '#d9e0ec' : '#738698',
    )
    if (i === g.step) diamond(c, x, 72, 4, box ? '#e7edff' : dark)
  }
  if (phraseChoice(g)) {
    hint(c, '下一乐章　 J 定铃　 K 缓潮', 640, 114, box ? dark : '#f7f8ff', 18, box ? '#f8faff' : '#071c34c9')
  } else if (g.reply && !openGate(g)) {
    const anchor = g.reply === 'anchor'
    hint(
      c,
      anchor ? '回身 · 两组铃固定' : '拨弦 · 首潮晚 1 秒',
      640,
      114,
      box ? dark : anchor ? cyan : amber,
      18,
      box ? '#f8faff' : '#071c34c9',
    )
  }
  bird(c, 1021, 42, 0.64, tc, -1)
  text(c, birdCount(g.finds) + ' / 6', 1046, 43, 21, tc, 'left')
  text(c, clock(g.t), 1246, 42, 26, tc, 'right')
  text(c, String(g.score).padStart(6, '0'), 1246, 77, 19, box ? '#485679' : '#fff2c5', 'right')
  if (box) rect(c, 16, 637, W - 32, 64, 10, '#f5f8fddf')
  if (showHint) {
    let copy = guidance(g)
    if (g.phase !== 'play')
      copy = g.phase === 'won' ? '云鲸归来' : g.phase === 'fallen' ? '心火熄灭' : '选择旅途的下一步'
    hint(c, copy, 640, 673, box ? dark : paper, 24, box ? '#f6f8fd' : '#071d31df')
  } else {
    text(c, g.zone.story, 640, 675, 22, tc)
  }
  const echo = g.echo
  const remaining = echo ? till(g) / 60 : 0
  const action = echo ? remaining.toFixed(1) + ' s' : g.cool ? '冷却' : '留影'
  rect(c, 29, 649, 153, 45, 9, box ? '#dce3ed' : '#0f243ab5')
  rect(c, 41, 658, 28, 27, 4, box ? '#fff' : echo ? '#affff0' : paper)
  text(c, 'J', 55, 672, 20, dark)
  text(c, action, 123, 673, 22, tc)
  rect(c, 1099, 649, 152, 45, 9, box ? '#dce3ed' : '#0f243ab5')
  rect(c, 1111, 658, 28, 27, 4, tuned(g) && needed(g) !== 'back' ? '#ffde8c' : paper)
  text(c, 'K', 1125, 672, 20, dark)
  text(c, '拨弦', 1192, 672, 22, tc)
}
export type PaintOptions = {
  box?: boolean
  hud?: boolean
  guide?: boolean
  quiet?: boolean
  time?: number
  hints?: boolean
}
export function draw(c: C, g: Game, art: Art, opts: PaintOptions = {}) {
  const box = !!opts.box,
    compact = opts.hud === false
  const t = opts.quiet ? 0 : (opts.time ?? g.t)
  c.save()
  c.setTransform(c.canvas.width / W, 0, 0, c.canvas.height / H, 0, 0)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.imageSmoothingEnabled = true
  atmosphere(c, g, art, t, box, compact)
  gateAndBird(c, g, t, box, compact)
  if (opts.guide && g.phase === 'play') previewLine(c, g, box)
  danger(c, g, t, compact)
  tether(c, g, art, t, box)
  if (g.still) {
    grad(c, 0, 200, '#91faff77', '#d5fcfe00')
    grad(c, H, H - 160, '#99ffff6e', '#d5fcfe00')
    ring(c, g.x, g.y - 58, 90, 3, box ? '#4b6ece' : cyan, g.still / 90)
  }
  const mask = glow(g)
  for (let i = 0; i < g.spots.length; i++) bell(c, g.spots[i], g, t, !!(mask & (1 << i)), box, compact)
  actor(c, g, art, box, opts.quiet ? g.t : t)
  bursts(c, g, compact)
  if (!compact && opts.hints !== false) anticipate(c, g, box)
  if (!compact) hud(c, g, art, box, opts.hints !== false)
  c.restore()
}

// Shared brush and sprite primitives for the multi-mechanic pipeline.
export { stand, ground, light, ring, line, dot, oval, text, rect, diamond, cross, grad }
