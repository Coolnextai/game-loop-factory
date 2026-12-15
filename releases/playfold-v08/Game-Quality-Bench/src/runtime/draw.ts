import { missionStatus, floorY, progress, maturity, type Game } from '../core/play.ts'
import { clamp, has, colors } from '../core/spec.ts'
import {
  drawHero,
  rect,
  box,
  label,
  coin,
  heart,
  pixels,
  spark,
  flag,
  arrow,
  mailbox,
  type Pen,
} from './pixels.ts'
import type { Art } from './art.ts'
import { drawSpace } from './space/hud.ts'
import { drawRally } from './road.ts'
import { rewards } from '../core/logic.ts'

function background(c: Pen, g: Game, a: Art, t: number) {
  const { spec: s, state: z } = g
  const picture = a[s.art || s.theme]
  if (!picture) {
    rect(c, 0, 0, 960, 540, colors[s.theme])
    return
  }
  const w = picture.naturalWidth,
    h = picture.naturalHeight
  const u = Math.max(975 / w, 554 / h)
  const pan = s.kind === 'jump' ? Math.sin(z.cam / 1150) * 7 : s.kind === 'rally' ? z.x * 5 : 0
  c.drawImage(
    picture,
    Math.round((960 - w * u) / 2 - pan),
    Math.round((540 - h * u) / 2),
    Math.ceil(w * u),
    Math.ceil(h * u),
  )
  c.save()
  if (!s.art)
    for (let i = 0; i < 21; i++) {
      const p = (t * 0.013 + i * 72.44) % 6.283
      c.globalAlpha = (s.theme === 'moon' ? 0.8 : 0.65) * (0.52 + Math.cos(p) * 0.48)
      if (c.globalAlpha < 0.2) continue
      spark(c, (76 + i * 317 + t * 0.025) % 960, 22 + ((i * 53) % 305) + Math.sin(p) * 4, i % 4 === 0 ? 5 : 3)
    }
  c.restore()
}
// Lazily cache tinted textures. Applying a CSS filter to every grass pixel stalls software renderers.
const textures = new WeakMap<HTMLImageElement, Map<string, HTMLCanvasElement>>()
function tint(img: HTMLImageElement, shade: string) {
  if (!shade || shade === 'none') return img
  let versions = textures.get(img)
  if (!versions) {
    versions = new Map()
    textures.set(img, versions)
  }
  const hit = versions.get(shade)
  if (hit) return hit
  const surface = document.createElement('canvas')
  surface.width = img.naturalWidth
  surface.height = img.naturalHeight
  const ctx = surface.getContext('2d')!
  ctx.filter = shade
  ctx.drawImage(img, 0, 0)
  versions.set(shade, surface)
  return surface
}
function grass(
  c: Pen,
  a: Art,
  x: number,
  y: number,
  w: number,
  depth: number,
  large = false,
  index = 0,
  shade = 'none',
) {
  if (!a.grass) return
  const img = tint(a.grass, shade)
  const y0 = Math.round(y - 93 * depth)
  const h = Math.ceil(374 * depth)
  // Keep both rounded rock ends and use different mid-sections as the island grows.
  if (large) c.drawImage(img, 0, 175, 2172, 374, Math.round(x), y0, w, h)
  else {
    const cap = Math.round(Math.min(w * 0.25, 62)),
      mw = w - cap * 2
    c.drawImage(img, 0, 175, 177, 374, x, y0, cap, h)
    const mid = [1230, 177, 840, 1490][index % 4]
    c.drawImage(img, mid, 175, Math.min(1990 - mid, mw * 3.55), 374, x + cap - 1, y0, mw + 2, h)
    c.drawImage(img, 1995, 175, 177, 374, x + w - cap, y0, cap, h)
  }
}
function tree(c: Pen, a: Art, x: number, y: number, w: number, flip = false, shade = 'none') {
  if (!a.tree) return
  c.save()
  c.translate(x, y)
  c.scale(flip ? -1 : 1, 1)
  c.drawImage(
    tint(a.tree, shade),
    0,
    0,
    1254,
    1078,
    Math.round(-w * 0.25),
    -Math.round(0.859 * w),
    w,
    Math.round(0.859 * w),
  )
  c.restore()
}
function flower(c: Pen, x: number, y: number, id: number) {
  const p = {
    o: '#3e672d',
    l: '#7cb524',
    y: '#f9b836',
    w: ['#fff8da', '#fff7d2', '#ff82a2', '#fbda47'][id % 4],
  }
  pixels(c, x, y, 2, ['..w..', '.wyw.', '..w..', '..o.l', 'lloho', '..o..'.replace('h', '')], p)
}
function playfield(c: Pen, g: Game, a: Art, t: number) {
  const { state: z, islands, spec: s } = g
  const cam = Math.round(z.cam)
  c.save()
  for (let i = 0; i < islands.length; i++) {
    const p = islands[i],
      x = p.x - cam,
      w = p.w,
      y = Math.round(floorY(g, i))
    if (x + w < -180 || x > 1180) continue
    const first = i === 0,
      last = i === islands.length - 1
    const big = first || last
    const shade =
      s.theme === 'moon'
        ? 'brightness(0.73) saturate(0.91) hue-rotate(42deg)'
        : s.theme === 'sunset'
          ? 'sepia(0.23) saturate(1.2) hue-rotate(-18deg)'
          : 'none'
    if (first) tree(c, a, 23 - cam, y + 4, 278, false, shade)
    if (last) tree(c, a, x + w - 15, y + 4, 230, true, shade)
    if (!big && i % 4 === 0) tree(c, a, x + w * 0.85, y + 3, 130, true, shade)
    for (let j = 0; j < 4; j++) flower(c, Math.round(x + w * 0.25 + j * 11), y - 14 - (j % 3) * 2, j + i)
    grass(c, a, x, y, w, big ? 0.61 : i % 3 === 1 ? 0.32 : 0.4, big, i, shade)
    if (first || (i % 5 === 4 && !last)) arrow(c, first ? 108 - cam : x + w * 0.54, y - 2)
    if (i % 4 === 1 && !last && z.high < i) {
      const lift = z.x > p.x - 104 ? Math.max(0, (z.x - p.x + 104) * 1.3) : 0
      const bird = lift < 1 || t % 18 > 8
      pixels(
        c,
        x + w * 0.49 + lift * 0.6,
        y - 28 - lift,
        3,
        [
          '...oooo....',
          '..owwwwo...',
          '..owowwo...',
          'yywwwwwo..o',
          '..owwwwwowo',
          bird ? '..owwaaaao.' : '..owwoooo..',
          '...oooooo..',
          lift < 1 ? '....y.y....' : '',
        ],
        { o: '#534458', w: '#fffdf3', a: '#c0d0df', y: '#ee9217' },
      )
    }
    if (last) mailbox(c, x + w * 0.6, y - 2)
    if (has(s, 'save') && i > 0 && i % 3 === 2 && !last) flag(c, x + w * 0.33, y - 1, t, i <= z.checkpoint)
    if (has(s, 'drift') && i > 0 && i % 3 !== 2) {
      const up = floorY(g, i, z.t + 2) < floorY(g, i)
      label(c, up ? '▲' : '▼', x + w * 0.5, y + 39, 15, '#fff2bc', 'center')
    }
  }
  for (const p of islands) {
    if (p.x - cam < -60 || p.x - cam > 1270) continue
    for (const f of p.coins)
      if (!z.picked.includes(f.id)) {
        const cx = f.x - cam,
          cy = f.y + 3 * Math.sin(t * 0.075 + f.id * 1.25)
        if (cx < -30 || cx > 990) continue
        coin(c, cx, cy, t + f.id * 3, 2.15)
      }
  }
  const x = Math.round(z.x - cam),
    y = Math.round(z.y)
  if (z.ground !== -1) {
    c.fillStyle = 'rgba(55,42,48,.32)'
    c.beginPath()
    c.ellipse(x - 2, y + 1, 27, 5, 0, 0, Math.PI * 2)
    c.fill()
  }
  if (z.dash > 1)
    for (let n = 1; n < 4; n++) {
      c.globalAlpha = (4 - n) * 0.16
      drawHero(c, s, x - z.face * n * 16, y, t, z.face, false, true)
    }
  c.globalAlpha = z.respawn % 10 >= 5 ? 0.55 : 1
  drawHero(c, s, x, y, t, z.face, Math.abs(z.vx) > 0.5, z.ground < 0)
  c.restore()
  if (has(s, 'glide') && z.vy === 2.55) {
    c.fillStyle = '#fff4cb'
    c.beginPath()
    c.ellipse(x, y - 72, 40, 18, 0, Math.PI, Math.PI * 2)
    c.fill()
    rect(c, x - 2, y - 72, 4, 23, '#5d3b48')
    rect(c, x - 36, y - 76, 72, 4, '#ef764d')
  }
  if ((has(s, 'magnet') || z.t < z.magnetUntil) && z.t > 0 && pulsing(z.t)) {
    c.strokeStyle = 'rgba(255,249,193,.56)'
    c.lineWidth = 2
    c.setLineDash([4, 9])
    c.beginPath()
    c.arc(x, y - 26, 118, 0, Math.PI * 2)
    c.stroke()
    c.setLineDash([])
  }
  if (z.ground >= 0 && z.t - z.lastLand < 12) {
    const d = z.t - z.lastLand
    c.save()
    c.globalAlpha = 1 - d / 12
    for (let j = 0; j < 5; j++)
      rect(c, x + (j % 2 ? -1 : 1) * (10 + j * 3 + d * 2), y - 4 - d * (j % 3), 6, 4, '#fff1d1')
    c.restore()
  }
  // Distant passing petals use independent motion, never displace collision geometry.
  c.save()
  c.globalAlpha = 0.87
  for (let i = 0; i < 11; i++) {
    const x = ((((i * 331 + 38 + t * 0.21 - cam * 0.35) % 1100) + 1100) % 1100) - 70
    const y = ((27 + i * 61 + t * 0.34) % 510) + Math.sin(t * 0.038 + i) * 6
    const color = s.theme === 'moon' ? '#ffccda' : i % 2 ? '#fffbd2' : '#aee561'
    rect(c, x, y, 5, 3, color)
    rect(c, x + 4, y - 2, 3, 3, color)
  }
  c.restore()
  if (z.event && z.t - z.eventAt < 50) {
    const w = z.event.length * 18 + 30,
      xx = clamp(x, 12 + w / 2, 948 - w / 2),
      yy = clamp(y - 111 - (z.t - z.eventAt) * 0.3, 88, 445)
    box(c, xx - w / 2, yy - 17, w, 34, '#24334cda', 17)
    label(c, z.event, xx, yy + 1, 16, '#fff', 'center')
  }
}
const digits = [
  '111101101101111',
  '010110010010111',
  '111001111100111',
  '111001111001111',
  '101101111001001',
  '111100111001111',
  '111100111101111',
  '111001010010010',
  '111101111101111',
  '111101111001111',
]
function num(c: Pen, n: number, x: number, y: number) {
  const text = String(n).padStart(2, '0')
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < text.length; i++)
      for (let f = 0; f < 15; f++) {
        if (digits[+text[i]][f] !== '1') continue
        const xx = x + i * 19 + (f % 3) * 4.6,
          yy = y + Math.floor(f / 3) * 4.6
        if (!j) rect(c, xx - 2, yy - 2, 9, 10, '#422f38')
        else rect(c, xx, yy, 5, 5, '#fffef6')
      }
}
export function hud(c: Pen, g: Game) {
  const { spec: s, state: z } = g
  if (s.kind === 'grow') return
  for (let i = 0; i < s.lives; i++) heart(c, 26 + i * 39, 26, i < z.hearts)
  if (s.kind === 'jump') {
    const offset = 26 + s.lives * 39 + 28
    coin(c, offset, 40, 5, 2.25)
    num(c, z.score, offset + 24, 29)
    if (s.goal) {
      label(c, ' / ' + s.goal, offset + 62, 40, 20, '#403845')
    }
    const px = 790,
      py = 29
    box(c, px - 14, py - 9, 161, 38, '#16385a70', 19)
    pixels(
      c,
      px,
      py + 1,
      2,
      [
        'wwwwwwwwwwww',
        'wyywwwwwwyyw',
        'wyywwwwwwyyw',
        'wwyywwwwyyww',
        'wwwwyyyywwww',
        'wwwwwwwwwwww',
        'wwwwwwwwwwww',
        'wwwwwwwwwwww',
        'wwwwwwwwwwww',
      ],
      { w: '#fffbeb', y: '#ff9153' },
    )
    rect(c, px + 35, py + 9, 80, 4, '#ffffff66')
    rect(c, px + 35, py + 9, Math.ceil(80 * progress(g)), 4, '#fff')
    box(c, px + 31 + Math.ceil(80 * progress(g)), py + 6, 10, 10, '#fff', 5)
    rect(c, px + 124, py + 1, 2, 20, '#fff')
    rect(c, px + 126, py + 1, 12, 9, '#ff6155')
  }
}
function pulsing(t: number) {
  return t % 48 < 16
}
function field(c: Pen, g: Game, a: Art, t: number) {
  const { state: z, spec: s, days } = g,
    today = days[z.day - 1],
    next = days[z.day]
  tree(c, a, 26, 422, 335)
  tree(c, a, 920, 409, 227, true)
  grass(c, a, -174, 448, 1280, 0.64, true)
  for (let i = 0; i < 6; i++) {
    const x = 274 + (i % 3) * 158,
      y = 295 + Math.floor(i / 3) * 105,
      h = z.plants[i],
      ripe = h >= maturity(s)
    box(c, x - 17, y - 30, 150, 83, '#4c2f34', 14)
    box(c, x - 17, y - 39, 150, 82, '#d48549', 14)
    box(c, x - 11, y - 33, 138, 70, '#a05230', 11)
    for (let n = 0; n < 3; n++) box(c, x, y - 24 + n * 19, 118, 13, '#763929', 6)
    if (!h) continue
    const scale = ripe ? 4 : Math.min(3, h + 1)
    const p = {
      a: '#184633',
      y: '#fcc741',
      r: ripe ? '#ff5142' : '#679831',
      w: ripe ? '#fff2aa' : '#bde362',
      s: ripe ? '#c03834' : '#40723d',
      b: '#57862f',
      g: '#93cc3c',
    }
    const current = ripe
      ? [
          '......a.....',
          '..aaa.aa.aaa',
          '..aggagagbaa',
          '...abaabba..',
          '...arrarra..',
          '..awrraarra.',
          '..awrrrrrra.',
          '..arrrrrrsa.',
          '...arrrssa..',
          '....aaaaa...',
          '.....ab.....',
          '.....aa.....',
        ]
      : [
          '......a.....',
          '.....aga....',
          '..aaaaga....',
          '.agggaba....',
          '..aabaaa....',
          '....aaaggaa.',
          '.....aabbaa.',
          '.....aa.....',
        ]
    for (const n of [0, 1])
      pixels(c, x + 27 + n * 62 - 6 * scale, y + 8 - current.length * scale, scale, current, p)
    if (ripe) spark(c, x + 110, y - 29 + Math.sin(t * 0.08 + i) * 6, 7)
    label(c, ripe ? '可收获' : '还需 ' + (maturity(s) - h) + ' 天', x + 57, y + 25, 15, '#fff2b4', 'center')
  }
  drawHero(c, s, 184, 448, t, 1, false, false, 4)
  arrow(c, 809, 444)
  if (today.rain) {
    rect(c, 0, 0, 960, 540, '#25497b44')
    for (let j = 0; j < 68; j++)
      rect(c, (((j * 257 - t * 0.85) % 960) + 960) % 960, (j * 117 + t * 4) % 540, 2, 12, '#e8f3ffab')
  }
  box(c, 24, 20, 247, 84, '#1e2c46cf', 15)
  label(c, '第 ' + z.day + ' / ' + s.length + ' 天    ' + (today.rain ? '小雨' : '晴天'), 43, 45, 23)
  label(
    c,
    '售价  ' + today.price + ' 金 / 颗' + (z.day < s.length ? '    明日' + (next.rain ? '雨' : '晴') : ''),
    43,
    80,
    17,
    '#dae8ff',
  )
  box(c, 687, 20, 249, 84, '#1e2c46cf', 15)
  coin(c, 722, 46, 2)
  label(c, z.cash + ' / ' + s.goal + ' 金币', 749, 46, 22, '#ffe689')
  label(
    c,
    '库存 ' + z.stock + ' 颗    土壤 Lv.' + (g.spec.mission === 'garden' ? z.soil : z.soil + 1),
    709,
    80,
    17,
  )
  const message =
    has(s, 'order') && z.day % 3 === 0
      ? '订单日 · 售出至少 4 颗额外 +10'
      : z.event && z.t > 0
        ? '上次行动  ' + z.event
        : '今天先做什么？'
  const w = message.length * 19 + 44
  box(c, 480 - w / 2, 144, w, 42, '#173855ad', 21)
  label(c, message, 480, 166, 18, '#fff', 'center')
}
export function draw(c: Pen, g: Game, a: Art, t = g.state.t, withHud = true) {
  c.save()
  c.setTransform(c.canvas.width / 960, 0, 0, c.canvas.height / 540, 0, 0)
  if (g.spec.kind === 'space') {
    drawSpace(c, g, a, t, withHud)
    c.restore()
    return
  }
  c.imageSmoothingEnabled = false
  background(c, g, a, t)
  if (g.spec.kind === 'jump') playfield(c, g, a, t)
  if (g.spec.kind === 'rally') drawRally(c, g, t)
  if (g.spec.kind === 'grow') field(c, g, a, t)
  if (withHud) {
    hud(c, g)
    const mission = missionStatus(g)
    if (mission && g.spec.mission !== 'stamp') {
      const y = g.spec.kind === 'rally' ? 125 : 48
      box(c, 391, y - 20, 178, 40, '#15294ade', 13)
      label(c, mission, 480, y + 1, 20, '#fff6c9', 'center')
    }
    if (g.spec.rules.some(r => r.give === 'bank')) {
      const y = g.spec.kind === 'grow' ? 208 : 116
      box(c, 28, y - 16, 126, 32, '#1d2d53d8', 14)
      label(c, '奖励点  ' + (g.state.tokens || 0) + ' / 5', 91, y, 16, '#b4efff', 'center')
    }
  }
  const z = g.state
  if (z.bonus && z.t - z.bonusAt < (g.spec.kind === 'grow' ? 24 : 66)) {
    const labelY = g.spec.kind === 'grow' ? 486 : 81
    const text = '✦  ' + rewards[z.bonus]
    const width = text.length * 16 + 36
    box(c, 480 - width / 2, labelY - 17, width, 36, '#302450de', 18)
    label(c, text, 480, labelY + 1, 17, '#ffeaaa', 'center')
  }
  c.restore()
}
