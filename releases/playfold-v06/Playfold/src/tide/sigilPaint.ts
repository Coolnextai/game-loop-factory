import { drawActor } from './animate.ts'
import { motionFor, effectFor, type Materials } from './media.ts'
import { ground, light, ring, line, oval, text, rect, diamond, cross, grad } from '../bell/paint.ts'
import { type BoardPlay, orbit, arena, exhausted, directions, outcome } from './sigilPlay.ts'
import { whenWords, actionText, progress, compile, transition } from './sigil.ts'
import type { Atlas } from './art.ts'
import type { Design } from './design.ts'

type C = CanvasRenderingContext2D
const W = 1280,
  H = 720,
  ink = '#0b2041',
  paper = '#f2fdff',
  gold = '#ffe6a3',
  mint = '#83fff0'
const { PI, sin, cos } = Math
const center = (j: number) => 112 + 176 * j
function flag(c: C, x: number, y: number, t: number, box: boolean) {
  const h = y - 193
  line(c, x + 40, h - 8, x + 40, y, 5, box ? '#54647f' : gold)
  diamond(c, x + 40, h - 13, 7, box ? '#203b51' : gold)
  c.beginPath()
  c.moveTo(x + 40, h)
  c.bezierCurveTo(x + 63, h + 10, x + 91, h - 11 + sin(t * 0.03) * 6, x + 115, h + 4)
  c.lineTo(x + 102, h + 21)
  c.lineTo(x + 113, h + 36)
  c.bezierCurveTo(x + 88, h + 26 + sin(t * 0.03) * 6, x + 70, h + 44, x + 40, h + 34)
  c.closePath()
  c.fillStyle = box ? '#bb5662' : '#f66868'
  c.fill()
  diamond(c, x + 68, h + 17, 8, paper)
}
function rune(c: C, a: Atlas, i: number, y: number, t: number, lit: boolean, mark: boolean, box: boolean) {
  const x = center(i)
  if (!box) {
    light(c, x, y + 8, lit ? 142 : 110, lit ? '#3fffc4' : '#192134', lit ? 0.46 : 0.8)
    if (lit) light(c, x, y - 36, 77, '#8ffff4', 0.46)
  }
  // Each pad has a physical top, cut stone body, and a glowing inlaid lens.
  ground(c, a, { left: x - 75, right: x + 75, y }, box, false)
  const shade = lit ? '#71fff2' : box ? '#708096' : '#5a83b4'
  if (!box) {
    const layer = c.createLinearGradient(x, y - 12, x, y + 64)
    layer.addColorStop(0, '#475885')
    layer.addColorStop(1, '#182542')
    c.beginPath()
    c.moveTo(x - 66, y)
    c.lineTo(x + 66, y)
    c.lineTo(x + 40, y + 48)
    c.lineTo(x, y + 69)
    c.lineTo(x - 40, y + 48)
    c.closePath()
    c.fillStyle = layer
    c.fill()
    for (const side of [-1, 1]) {
      line(c, x + side * 59, y + 6, x + side * 33, y + 40, 2.5, '#e0be83')
      line(c, x + side * 33, y + 40, x, y + 58, 2.5, '#e0be83')
      diamond(c, x + side * 41, y + 22, 5, shade)
    }
  }
  oval(c, x, y, 74, 15, shade)
  oval(c, x, y - 3, 70, 12, lit ? '#d9fff8' : box ? '#eff4fc' : '#263b66')
  if (lit) {
    oval(c, x, y - 4, 54, 7, '#67efdc')
    oval(c, x, y - 5, 46, 4, paper)
    for (let n = 0; n < 6; n++) {
      const f = (t * 1.14 + n * 31) % 126
      const px = x + cos(6.7 * n + i * 5) * 60
      cross(c, px, y - 10 - f, 4 * (1 - f / 126) + 1.6, box ? '#209989' : mint)
    }
  }
  const cy = y + 33
  if (mark) {
    light(c, x, cy, 65, '#ffbf65', 0.58)
    ring(c, x, cy, 28, 10, '#3f3851')
    ring(c, x, cy, 28, 6, '#ffda73')
    ring(c, x, cy, 24, 2, '#fff1c4')
    diamond(c, x, cy + 32, 6, gold)
    diamond(c, x, cy - 31, 6, gold)
  } else ring(c, x, cy, 21, 2, box ? '#4a6480' : '#92aacf')
  oval(c, x, cy, 21, 21, lit ? '#bffff8' : '#112649')
  if (lit) {
    line(c, x - 9, cy, x - 2, cy + 7, 4, '#0d5f6a')
    line(c, x - 2, cy + 7, x + 10, cy - 8, 4, '#0d5f6a')
  } else text(c, String(i + 1), x, cy + 1, 22, paper)
}
const fit = (
  c: C,
  txt: string,
  x: number,
  y: number,
  size: number,
  max: number,
  color: string,
  align: CanvasTextAlign = 'left',
) => {
  c.save()
  c.font = '600 ' + size + 'px system-ui, sans-serif'
  c.textBaseline = 'middle'
  c.fillStyle = color
  c.textAlign = align
  c.fillText(txt, x, y, max)
  c.restore()
}
export function drawBoard(
  c: C,
  b: BoardPlay,
  a: Atlas,
  actor: Design['hero'],
  frame: number,
  opts: {
    materials?: Materials
    box?: boolean
    quiet?: boolean
    mini?: boolean
    lab?: boolean
    blind?: boolean
  } = {},
) {
  const { box = false, quiet = false, mini = false, lab = false } = opts
  const l = b.s.logic,
    r = arena(b),
    g = orbit(b),
    t = quiet ? 0 : frame
  const mat = quiet || box ? undefined : opts.materials
  const motion = motionFor(mat)
  const duration = motion?.turn ?? 14
  const w = quiet ? 1 : Math.min(1, Math.max(0, (frame - b.changed) / duration))
  const u = 0.5 - 0.5 * cos(w * PI)
  const prev = b.previous
  const drift = quiet ? 0 : sin(t * 0.005) * 14
  const X = center(prev.x) + (center(g.x) - center(prev.x)) * u
  const shade = (j: number) => 436 - 8 * Math.abs(j - 3) + 5 * sin(j * 1.9 + t * 0.023)
  const jump =
    prev.x === g.x ? 0 : sin(PI * w) * Math.min(147, 60 + Math.abs(g.x - prev.x) * 16 + (motion?.lift ?? 0))
  const Y = shade(prev.x) + (shade(g.x) - shade(prev.x)) * u - jump
  const marked = l.goals.some(k => k === 'glow' || k === 'exact') || l.rules.some(c => c[1] === 'mark')
  const banner = l.goals.some(k => k === 'guide' || k === 'cross') || l.rules.some(c => c[3] === 'beacon')
  c.save()
  c.lineJoin = 'round'
  c.lineCap = 'round'
  if (box) {
    grad(c, 0, H, '#c0d3eb', '#f5f8fd')
    for (let i = 0; i < 32; i++) line(c, i * 40, 0, i * 40, H, 1, '#8292a957')
    for (let i = 0; i < 18; i++) line(c, 0, i * 40, W, i * 40, 1, '#8292a957')
  } else {
    c.drawImage(
      b.index === 0 ? a.bellnight : b.index === 1 ? a.belldusk : a.tideport,
      -18 + drift,
      -14,
      W + 36,
      H + 34,
    )
    c.save()
    c.globalAlpha = 0.82
    c.translate(855 + drift * 2, 180 + sin(t * 0.025) * 9)
    c.rotate(-0.08 + sin(t * 0.016) * 0.025)
    c.drawImage(a.bellwhale, -197, -99, 394, 197)
    c.restore()
    if (g.x !== 0 && g.y !== 0) c.drawImage(a.bellplum, -340 + drift, 151, 438, 399)
    grad(c, H, 224, '#071839f0', '#0a1e4200')
    grad(c, 0, 227, '#081832cc', '#08183200')
    for (let j = 0; j < 45; j++) {
      const xx = (399 * j + t * 0.32) % W,
        yy = 520 - ((j * 113 + t * 0.43) % 440)
      if (j % 3 === 0) cross(c, xx, yy, 4.5 + sin(t * 0.062 + j * 8) * 2, gold)
      else diamond(c, xx, yy, 2.2, '#fff8daba')
    }
  }
  if (banner) flag(c, center(r.dock), shade(r.dock), t, box)
  for (let i = 0; i < 6; i++) {
    line(c, center(i), shade(i) + 2, center(i + 1), shade(i + 1) + 1, 4, box ? '#7186a4' : '#c6ffff94')
    diamond(c, center(i) + 88, (shade(i) + shade(i + 1)) / 2, 5, box ? ink : mint)
  }
  for (let i = 0; i < 7; i++) {
    const x = center(i),
      y = shade(i)
    const on = !!(g.bits & (1 << i)),
      target = marked && !!(r.marks & (1 << i))
    rune(c, a, i, y, t, on, target, box)
    if (w < 1 && (prev.bits ^ g.bits) & (1 << i)) {
      c.save()
      c.globalAlpha = 1 - u
      ring(c, x, y + 20, 25 + u * 78, 5, on ? mint : gold)
      light(c, x, y - 20, 124, mint, 0.75)
      c.restore()
    }
  }
  if (l.rules.some(k => k[0] === 'after' && k[2] === 'repeat') && !b.won) {
    const next = transition(compile(l), r, g, 'J').y
    const xx = center(next),
      yy = shade(next) + 91
    diamond(c, xx, yy, 9, box ? '#405275' : '#ffd1a0')
    line(c, xx - 27, yy, xx - 15, yy, 2, box ? ink : gold)
    line(c, xx + 15, yy, xx + 27, yy, 2, box ? ink : gold)
    if (lab) text(c, '下一步', xx, yy + 26, 21, box ? ink : gold)
  }
  if (!box) {
    light(c, X, Y - 90, 127, '#0b2756', 0.95)
    light(c, X, Y - 86, 109, '#ffc996', 0.58)
  }
  oval(c, X, Y + jump, 38 + u * 8, 7, '#07173277')
  c.save()
  c.translate(X, Y - 6)
  c.scale(1.37, 1.37)
  drawActor(
    c,
    a,
    actor,
    box,
    {
      t,
      face: b.direction,
      frame: w < 1 ? (jump ? 2 : 4) : 0,
      running: false,
      vy: jump && w < 1 ? (w - 0.5) * 28 : undefined,
      landed: prev.x === g.x ? Infinity : frame - b.changed - duration,
    },
    motion,
    effectFor(mat),
  )
  c.restore()
  if (w === 1 && !b.won && !exhausted(b) && g.x !== g.y && !mini) {
    const marker = Y - 212 + sin(t * 0.085) * 3
    rect(c, X - 27, marker - 39, 54, 36, 18, ink + 'ee')
    text(c, '你', X, marker - 21, 22, paper)
    diamond(c, X, marker - 4, 7, gold)
  }
  const x = center(prev.y) + (center(g.y) - center(prev.y)) * u
  const y =
    shade(g.y) - (g.y === g.x ? 237 : 119) + sin(t * 0.06) * 7 - 60 * sin(PI * w) * Number(prev.y !== g.y)
  if (box) {
    diamond(c, x, y, 32, '#2e6785')
    diamond(c, x, y, 19, '#c0fffa')
  } else {
    light(c, x, y, 98, '#74fff0', 0.74)
    c.drawImage(a.tidelight, x - 71, y - 71, 142, 142)
  }
  if (!mini) {
    rect(c, 30, 25, 186, 54, 27, ink + 'dc')
    diamond(c, 61, 52, 8, gold)
    text(c, '星台　' + (b.index + 1) + ' / 3', 79, 53, 23, paper, 'left')
    rect(c, W - 246, 25, 216, 54, 27, ink + 'dc')
    text(c, '剩余 ' + (r.limit - b.path.length) + ' 步', W - 138, 53, 25, exhausted(b) ? '#ffbeb9' : paper)
    if (!lab) {
      fit(c, directions(b, frame).split('　·')[0], 640, 55, 31, 735, box ? ink : paper, 'center')
      fit(c, outcome(b), 640, 105, 23, 1100, box ? ink : mint, 'center')
      rect(c, 40, 548, 1200, 143, 24, '#091b3be9')
      for (const [j, k] of (['J', 'K'] as const).entries()) {
        const xx = 75 + j * 578
        rect(c, xx, 574, 49, 43, 10, j ? gold : mint)
        text(c, k, xx + 24, 597, 26, ink)
        fit(c, actionText(l, k), xx + 62, 597, 25, 491, paper)
      }
      const passive = Array.from(new Set(l.rules.map(c => c[0]).filter(v => v !== 'J' && v !== 'K'))).map(
        k => whenWords[k] + ' ' + actionText(l, k),
      )
      fit(
        c,
        passive.length ? passive.join('　·　') : '← → 移动　　L 撤回　　空格 重置星台',
        640,
        654,
        24,
        1130,
        '#b9d4ef',
        'center',
      )
    }
  } else {
    fit(c, b.index + 1 + ' / 3　' + progress(l, r, g), 40, 50, 34, 900, box ? ink : paper)
    fit(c, '余 ' + (r.limit - b.path.length) + ' 步', W - 35, 50, 32, 195, box ? ink : gold, 'right')
  }
  if (b.won || exhausted(b)) {
    rect(c, 356, 147, 568, 74, 37, ink + 'ec')
    text(
      c,
      b.won ? '星台点亮　·　' + b.path.length + ' 步' : '步数用完　·　撤回或重置',
      640,
      185,
      30,
      b.won ? mint : gold,
    )
  }
  c.restore()
}
