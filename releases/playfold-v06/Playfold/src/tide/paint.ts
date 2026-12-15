import { drawActor, landingAge } from './animate.ts'
import { drawProp, selectedSky, motionFor, effectFor } from './media.ts'
import { drawVoyage } from './voyagePaint.ts'
import { drawFlight, streamers } from './windPaint.ts'
import { chargeHint } from './wind.ts'
import { drawBoard } from './sigilPaint.ts'
import { W, H } from '../bell/rules.ts'
import { sky, portrait } from '../bell/art.ts'
import {
  stand,
  ground,
  light,
  ring,
  line,
  dot,
  oval,
  text,
  rect,
  diamond,
  cross,
  grad,
} from '../bell/paint.ts'
import { scene, partner, roomName, playbooks } from './design.ts'
import {
  type Game,
  type Stamp,
  sweet,
  nextHit,
  inDanger,
  exitAt,
  rewardY,
  east,
  clamp,
  progressText,
  count,
  capacity,
} from './world.ts'
import { cue } from './signals.ts'
import type { Atlas } from './art.ts'
type C = CanvasRenderingContext2D
const tau = Math.PI * 2,
  { sin, cos } = Math
const ink = '#12223d',
  paper = '#f1fcff',
  gold = '#ffe49c',
  mint = '#91fff2',
  red = '#ff8078'
const noise = (i: number) => Math.abs(sin(i * 79.193 + 3) * 8923) % 1
function stage(c: C, g: Game, a: Atlas, t: number, box: boolean) {
  const y = g.stage.height
  const move = g.x / W - 0.5
  const sceneKey = scene(g.d, g.stage.i, g.port)
  const advanced = g.d.signal === 'stage'
  if (box) {
    grad(c, 0, H, '#dce3ec', '#f5f8fc')
    for (let x = -4; x < W; x += 40) line(c, x, 0, x, H, 0.75, '#a4afbc66')
    for (let y = -2; y < H; y += 40) line(c, 0, y, W, y, 0.75, '#a4afbc66')
    for (let i = 0; i < 8; i++) {
      const x = 65 + 165 * i + cos(i * 33) * 54,
        l = 70 + noise(i + 44) * 200
      rect(c, x, y - l, 96, l, 1, '#b7c3d340')
      rect(c, x + 96, y - l, 20, l, 1, '#a7b6c640')
    }
    line(c, 0, y + 81, W, y + 81, 1.5, '#939faf')
  } else {
    c.drawImage(
      sceneKey === 'port' ? a.tideport : sceneKey === 'kiln' ? a.tidekiln : a[sky(sceneKey)],
      -18 - move * 32,
      -12,
      W + 36,
      H + 24,
    )
    if (sceneKey === 'port') {
      for (let i = 0; i < 34; i++) {
        const px = ((noise(47 + i) * W + t * 0.24) % (W + 15)) - 10
        const py = 665 - ((noise(71 + i) * 620 + t * (0.38 + noise(i) * 0.25)) % 620)
        const v = 0.42 + 0.26 * sin(t * 0.043 + i * 7)
        if (i % 4 === 0) light(c, px, py, 13, gold, v)
        diamond(c, px, py, 1.25 + noise(i) * 2.45, i % 4 === 0 ? '#ffdf98cf' : '#97fff57a')
      }
    } else if (g.stage.i !== 5 && sceneKey !== 'kiln') {
      const dir = g.stage.direction
      const whaleX = (g.stage.i === 0 ? 850 : 360) + sin(t * 0.004) * 95 - move * 40
      c.save()
      c.globalAlpha = 0.53
      c.drawImage(a.bellwhale, whaleX - 128, 147 + sin(t * 0.014) * 8, 256, 128)
      c.globalAlpha = 0.89
      if (dir < 0) {
        c.translate(W, 0)
        c.scale(-1, 1)
      }
      c.drawImage(a.bellplum, -284 - move * 60, 221 + sin(t * 0.024) * 3, 520, 475)
      c.restore()
    }
    grad(c, 720, 272, sceneKey === 'lunar' ? '#001539bf' : '#0c385d87', '#07254300')
    if (advanced) {
      const focus = g.stage.verb === 'counter' ? g.center : g.x
      const sh = c.createRadialGradient(focus, y - 120, 120, focus, y - 120, 824)
      sh.addColorStop(0, '#1028390d')
      sh.addColorStop(0.58, '#0a183710')
      sh.addColorStop(1, '#10172f50')
      c.fillStyle = sh
      c.fillRect(0, 0, W, H)
      grad(c, H, 555, '#11223c91', '#24345500')
    }
  }
  for (const p of g.stage.tiles) ground(c, a, p, box, false)
}
function creature(c: C, g: Game, a: Atlas, t: number, box: boolean) {
  const s = g.stage,
    enemy = s.enemy
  if (enemy === 'none') return
  const boss = enemy === 'whale',
    ray = enemy === 'ray'
  const dist = nextHit(g)
  const motion = g.finish ? Math.min(1, (g.local - g.finish) / 60) : 0
  const lift = sin(t * 0.023 + g.seed) * 15 - motion * 220
  const rush = !g.finish && !g.parried && dist < 30 && enemy === 'moth' ? Math.pow(1 - dist / 30, 2) : 0
  const restX = boss ? 653 : ray ? 813 : 858
  const x = restX + sin(t * 0.008) * 73 + (g.center - restX) * rush - (g.x - 640) * 0.042
  const y = (boss ? 226 : ray ? 192 : 230) + lift + rush * 196
  const w = boss ? 658 : ray ? 369 : 248
  c.save()
  c.globalAlpha = 1 - motion * 0.78
  c.translate(x, y)
  if (box) {
    if (boss) {
      oval(c, 0, 0, 235, 79, '#8f9eb3')
      line(c, 178, 0, 268, -72, 28, '#7b899b')
    }
    if (ray) {
      diamond(c, 0, 0, 71, '#7d8ea9')
      line(c, 41, 5, 196, -85, 11, '#72829a')
    }
    if (enemy === 'moth') {
      oval(c, 27, -21, 44, 68, '#94a1b4', 0.6)
      oval(c, -45, 7, 38, 45, '#62758a', -0.3)
    }
    dot(c, boss ? -123 : -43, 11, 11, '#ffb063')
  } else {
    if (boss) {
      light(c, 0, 15, 336, g.vow ? gold : mint, 0.35)
      for (let i = 0; i < 3; i++) {
        const r = 122 + i * 19,
          u = t * 0.006 * (i === 1 ? -1 : 1)
        ring(c, 0, 0, r, 2.5, '#ffebb1b2', 0.88, u)
        diamond(c, cos(u) * r, sin(u) * r, 7, gold)
      }
      c.drawImage(a.bellwhale, -w / 2, -w / 4, w, w / 2)
      light(c, -192, 27, 39, g.vow ? mint : '#ff7979', 0.98)
    } else {
      light(c, -27, 18, 138, ray ? '#54c7ff' : '#ffc486', 0.36)
      c.rotate(sin(t * 0.022) * 0.062 - 0.08)
      if (g.x > x + 134) c.scale(-1, 1)
      c.drawImage(ray ? a.tideray : a.tidemoth, -w * 0.48, ray ? -w * 0.54 : -w * 0.515, w, w)
    }
  }
  c.restore()
}
function mark(c: C, g: Game, x: number, y: number, size: number, alarm = false, response = false) {
  const s = cue(g.d),
    color = response ? s.answer : alarm ? s.alarm : s.target
  if (s.edge) ring(c, x, y, size, s.stroke + 8, s.edge)
  ring(c, x, y, size, s.stroke, color)
}
function label(c: C, x: number, y: number, w: number, str: string, accent = false) {
  const b = clamp(x, w / 2 + 4, W - w / 2 - 4)
  rect(c, b - w / 2, y - 20, w, 40, 13, accent ? gold : '#0e2038eb')
  text(c, str, b, y + 1, 21, accent ? ink : paper)
}
function token(c: C, g: Game, x: number, y: number, t: number, active: boolean, hue: string, size = 1) {
  c.save()
  c.translate(x, y + sin(t * 0.048 + x * 0.25) * 3)
  c.scale(size, size)
  if (active) {
    light(c, 0, 0, 84, hue, 0.58)
    ring(c, 0, 0, 42, 1.5, paper, 0.8, t * 0.012)
  }
  dot(c, 0, 0, 30, active ? '#102940f5' : '#273852c0')
  mark(c, g, 0, 0, 29, false, hue === gold)
  diamond(c, 0, 0, active ? 14 : 9, hue)
  cross(c, -2, -3, 10, '#fff')
  c.restore()
}
function lamp(c: C, a: Atlas, x: number, y: number, t: number, size: number, box: boolean, dir: number) {
  c.save()
  c.translate(x, y + sin(t * 0.076) * 5)
  c.scale(dir, 1)
  if (box) {
    dot(c, 0, 0, size * 0.27, '#efab48')
    diamond(c, 5, 12, 12, '#e07d38')
    ring(c, 0, 0, size * 0.29, 4, ink)
  } else {
    light(c, 5, 9, size * 0.7, gold, 0.71)
    c.drawImage(a.tidelight, -size / 2, -size / 2, size, size)
  }
  c.restore()
}
function gate(c: C, g: Game, t: number) {
  const x = exitAt(g),
    y = g.stage.height - 84,
    ready = !!g.finish
  if (!ready && g.stage.verb === 'salvage') return
  c.save()
  c.translate(x, y)
  if (ready) light(c, 0, 0, 156, gold, 0.8)
  c.scale(0.54, 1)
  ring(c, 0, 0, 95, 12, ready ? ink : '#42577678')
  ring(c, 0, 0, 95, 5, ready ? gold : '#f7f9ffa6')
  if (ready) {
    ring(c, 0, 0, 110, 3, '#fff', 0.8, t * 0.026)
    dot(c, 0, 0, 86, '#abd7e742')
  }
  c.restore()
  if (ready) {
    label(c, x, y - 131, 92, east(g) ? '渡门 →' : '← 渡门', true)
  } else diamond(c, x, y - 95, 11, gold)
}
function goals(c: C, g: Game, a: Atlas, t: number, box: boolean, small: boolean) {
  const s = g.stage,
    y = s.height
  gate(c, g, t)
  if (!g.prize && !g.finish) {
    const m = rewardY(s) + sin(0.036 * t) * 6
    if (!box) light(c, s.prize, m, 49, gold, 0.46)
    diamond(c, s.prize, m, 20, '#764626')
    diamond(c, s.prize, m, 16, '#ffce60')
    cross(c, s.prize, m, 13, paper)
  }
  if (g.finish && !g.saved && s.verb !== 'guide') return
  if (s.verb === 'echo') {
    const marks = s.marks
    if (g.step && !g.finish) {
      let x = marks[0]
      c.save()
      c.globalAlpha = 0.46
      c.translate(x, y)
      stand(c, 0, 0, s.direction, 0, false, g.d.hero, a, box)
      c.restore()
      for (let i = 1; i <= g.step; i++) {
        const to = i === g.step ? g.x : marks[i],
          dy = i === g.step ? g.y : y
        line(c, x, y - 84, to, dy - 84, 10, '#4b6ce49e')
        line(c, x, y - 84, to, dy - 84, 4, mint)
        x = to
      }
    }
    for (const [i, x] of marks.entries()) {
      const active = g.step === i
      c.save()
      c.globalAlpha = i > g.step ? 0.61 : 1
      token(c, g, x, y - 74, t, active, i < g.step ? gold : mint)
      if (active && !small) label(c, x, y - 196, 104, i === 0 ? 'J  留影' : 'J  连印')
      if (active) oval(c, x, y - 2, 56, 8, '#83fff9ba')
      if (!active && !small) text(c, String(i + 1), x, y - 72, 27, '#fff')
      c.restore()
    }
  } else if (s.verb === 'guide') {
    const target = s.marks[1]
    if (g.beacon) token(c, g, 640, 460, t, true, gold, 0.82)
    oval(c, target, y - 2, 52, 9, '#ffe1a7')
    line(c, target, y - 2, target, y - 116, 7, '#7d523c')
    diamond(c, target, y - 115, 18, gold)
    const point = g.bird
    const h = box ? 394 : 387
    lamp(c, a, point, h, t, 105, box, s.direction)
    for (let i = 0; i < g.flame; i++) {
      diamond(c, point - 16 + i * 16, h - 52, 8, '#843033')
      diamond(c, point - 16 + i * 16, h - 52, 6, gold)
    }
    if (!g.follow && !small && !g.finish) label(c, point, h - 94, 126, g.lock ? 'J  再出发' : 'J  唤灯')
    if (g.follow) {
      c.save()
      c.setLineDash([5, 12])
      line(c, g.x, g.y - 58, g.bird, h + 27, 3, '#ffedb1be')
      c.restore()
    }
  } else if (s.verb === 'salvage') {
    for (const x of [108, 1172]) {
      rect(c, x - 50, y - 54, 100, 53, 10, ink)
      rect(c, x - 46, y - 51, 92, 46, 8, '#99632b')
      line(c, x - 45, y - 35, x + 45, y - 35, 4, gold)
      diamond(c, x, y - 32, 11, gold)
      if (!small && !g.finish) label(c, x, y - 183, 108, g.carry ? 'J  入仓' : '仓台')
    }
    for (const [i, x] of s.marks.entries())
      if (!(g.collect & (1 << i))) {
        token(c, g, x, y - 82, t, true, gold, 0.83)
        diamond(c, x - 20, y - 91, 10, gold)
        diamond(c, x + 18, y - 68, 10, gold)
      }
    if (g.carry)
      for (let i = 0; i < count(g.carry); i++)
        diamond(c, g.x - (34 + i * 19) * g.face, g.y - 154 + i * 6, 11, gold)
  }
  if (s.verb !== 'guide' && (g.saved || g.ally)) lamp(c, a, g.x - g.face * 86, g.y - 166, t, 76, box, g.face)
}
export type CueInk = { x: number; y: number; r: number; sweep: boolean }
function warnings(c: C, g: Game, t: number, small: boolean, opts: Layer) {
  const s = g.stage
  if (g.finish || g.parried || s.enemy === 'none') return
  const signal = cue(g.d),
    left = nextHit(g),
    active = inDanger(g)
  const anticipate = left <= s.warn + signal.preview
  const high = s.verb === 'counter',
    response = sweet(g) && high
  const x = g.center,
    y = s.height
  const boss = s.enemy === 'whale'
  if (!active && high) {
    oval(c, x, y - 2, 84, 11, '#133859c4')
    oval(c, x, y - 4, 73, 6, '#a1fff8')
    diamond(c, x, y - 154, 19, ink)
    diamond(c, x, y - 154, 14, gold)
    if (!small) label(c, x, y - 206, 148, '站进反震圈')
  }
  if (!anticipate) return
  const colour = response ? signal.answer : signal.alarm
  const f = clamp(left / s.warn, 0, 1)
  if (!active) {
    if (g.kind === 'spot') ring(c, x, y - 85, 136, 4, colour, 0.7, t * 0.02)
    else line(c, 0, y - 74, W, y - 74, 4, colour)
    return
  }
  if (g.kind === 'sweep') {
    grad(c, y, y - 91, '#ff476f9b', '#ff847023')
    for (let a = 0; a < W + 40; a += 42) line(c, a, y - 89, a - 44, y - 4, 3, '#ff8c8460')
    if (!high) {
      opts.measure?.({ x: 0, y: y - 91, r: 0, sweep: true })
    }
    if (!opts.omitCue || high) {
      if (signal.edge) line(c, 0, y - 91, W, y - 91, 10, signal.edge)
      line(c, 0, y - 91, W, y - 91, 4, colour)
    }
    line(c, 0, y - 5, W * (1 - f), y - 5, 5, colour)
    if (!high && !small) label(c, 644, y - 275, 156, '横扫 · 跳起')
  } else {
    const leftEdge = x - 133
    grad(c, y, y - 288, '#fa3d65a8', '#fa536100', [leftEdge, 266])
    oval(c, x, y - 2, 133, 13, '#c822558f')
    c.save()
    c.setLineDash([9, 8])
    line(c, leftEdge, y - 4, leftEdge, y - 218, 3, colour)
    line(c, x + 133, y - 4, x + 133, y - 218, 3, colour)
    c.restore()
    if (signal.preview) {
      for (const j of [-1, 1]) line(c, x + j * 24, y - 245, x, y - 218, 6, colour)
      if (boss) diamond(c, x, y - 272, 14, gold)
    }
  }
  if (g.kind === 'spot' || high) {
    const r = 67 + clamp((left - s.window) / (s.warn - s.window), 0, 1) * 61
    ring(c, x, y - 94, 67, 4, '#ffffffc9')
    opts.measure?.({ x, y: y - 94, r, sweep: false })
    if (!opts.omitCue) mark(c, g, x, y - 94, r, true, response)
    if (response || (high && !small)) label(c, x, y - 268, 154, response ? 'J  反震' : '等环重合', response)
  }
}
function hero(c: C, g: Game, a: Atlas, box: boolean, t: number, quiet?: boolean) {
  const x = g.x,
    y = g.y
  const floor = g.stage.tiles
    .filter(p => x >= p.left && x <= p.right && p.y >= y - 1)
    .sort((p, q) => p.y - q.y)[0]
  if (floor) oval(c, x, floor.y, 33 - clamp((floor.y - y) * 0.07, 0, 20), 6, '#0a1d41a0')
  const run = g.floor && Math.abs(g.vx) > 1 && g.cast <= 0
  const frame = run ? Math.floor(t / 4) % 6 : g.cast > 0 ? 5 : !g.floor ? (g.vy < 1 ? 2 : 3) : 0
  c.save()
  if (g.invincible && Math.floor(g.t / 4) % 2 === 0) c.globalAlpha = 0.52
  c.translate(x, y)
  if (!box && g.d.signal === 'stage') {
    light(c, 0, -85, 98, '#ffedba', 0.45)
    if (run)
      for (let i = 0; i < 5; i++) {
        const u = (t * 1.5 + i * 8) % 40
        oval(
          c,
          -(u * 2 + 13) * g.face,
          -4 - u * 0.38,
          3 + u * 0.24,
          2 + (i % 4),
          i % 2 ? '#fffad7ae' : '#ffe69b80',
        )
      }
  }
  c.scale(1.19, 1.19)
  const mat = quiet || box ? undefined : g.d.materials
  drawActor(
    c,
    a,
    g.d.hero,
    box,
    {
      t,
      face: g.face,
      frame,
      running: run,
      cast: g.cast,
      vy: g.floor ? undefined : g.vy,
      landed: landingAge(g, t, g.floor),
    },
    motionFor(mat),
    effectFor(mat),
  )
  c.restore()
  if (g.ward) {
    dot(c, x, y - 87, 111, '#82faff22')
    ring(c, x, y - 87, 108, 3, ink)
    ring(c, x, y - 87, 107, 6, mint, 0.9, t * 0.04)
    ring(c, x, y - 87, 116, 2, paper, g.ward / 84, t * 0.02)
  }
}

function burst(c: C, g: Game, e: Stamp, compact: boolean) {
  const age = g.t - e.at
  if (
    age < 0 ||
    age > 42 ||
    ![
      'pick',
      'chain',
      'harm',
      'guard',
      'save',
      'skill',
      'bonus',
      'strike',
      'clear',
      'miss',
      'help',
      'jump',
    ].includes(e.kind)
  )
    return
  const p = age / 42,
    harm = e.kind === 'harm' || e.kind === 'strike',
    color = harm ? red : e.kind === 'skill' || e.kind === 'guard' ? mint : gold
  const x = e.x,
    y = e.kind === 'jump' ? e.y + 108 : e.y
  c.save()
  c.globalAlpha = Math.min(1, (1 - p) * 2)
  if (e.kind !== 'miss' && g.d.signal !== 'plain') {
    const r = (e.kind === 'jump' ? 42 : 127) * Math.sqrt(p + 0.01)
    light(c, x, y, r, color, 0.39 * (1 - p))
    ring(c, x, y, r, 1.8, '#fff9eaa4', 0.78, p * 4)
    for (let i = 0; i < (compact ? 7 : 15); i++) {
      const a = i * 2.39996
      const b = (0.6 + noise(i)) * r
      const px = x + cos(a) * b,
        py = y + sin(a) * b * (e.kind === 'jump' ? 0.3 : 0.84) + p * 26
      if (i % 2) line(c, px, py, px + cos(a) * 13, py + sin(a) * 13, 3, color)
      else cross(c, px, py, (1 - p) * 9 + 2, color)
    }
  }
  if (!compact && !['strike', 'jump', 'guard', 'clear', 'bonus'].includes(e.kind) && age > 4) {
    const w = clamp(e.note.length * 21 + 30, 112, 398),
      x0 = clamp(x, w / 2 + 6, W - w / 2 - 6)
    rect(c, x0 - w / 2, y - 140 - p * 47, w, 36, 11, '#102039e3')
    text(c, e.note, x0, y - 122 - p * 47, 20, harm ? '#ff9c8b' : paper)
  }
  c.restore()
}
function overlay(c: C, g: Game, a: Atlas, box: boolean) {
  const d = g.d
  rect(c, 22, 18, 366, 83, 18, '#101e36df')
  if (!box) {
    c.save()
    c.beginPath()
    c.arc(66, 59, 33, 0, tau)
    c.clip()
    c.drawImage(a[portrait(d.hero)], 5, 25, 121, 68)
    c.restore()
    ring(c, 66, 59, 33, 2, '#fff3ca')
  } else {
    dot(c, 66, 59, 31, '#687684')
    text(c, 'P1', 66, 59, 21)
  }
  text(
    c,
    (g.duet ? '归潮回程' : roomName(g.stage.i, g.port)) + ' · ' + playbooks[g.stage.verb].name,
    115,
    44,
    22,
    paper,
    'left',
  )
  for (let i = 0; i < g.maxhp; i++) {
    rect(c, 115 + i * 25, 68, 21, 12, 4, i < g.health ? '#ff8978' : '#535467')
  }
  const str = progressText(g)
  rect(c, 966, 18, 291, 83, 18, '#101e36df')
  text(c, str, 990, 44, 22, paper, 'left')
  diamond(c, 1001, 77, 10, gold)
  text(c, '星砂 ' + g.dust + ' / ' + capacity, 1023, 77, 19, gold, 'left')
  if (g.ally) text(c, '守护', 1234, 77, 18, mint, 'right')
  if (g.contract === 'active' && g.stage.i === 4) {
    const ok = g.d.pact === 'light' ? g.prize : g.damage === g.stakeAt
    rect(c, 966, 112, 291, 45, 12, '#101e36df')
    text(
      c,
      (g.d.pact === 'light' ? '追光委托' : '无伤委托') +
        ' · ' +
        (ok ? '满足条件' : g.d.pact === 'light' ? '收集星砂' : '已受伤'),
      990,
      135,
      20,
      ok ? mint : gold,
      'left',
    )
  }
  if (g.until && !g.finish) {
    const duration = g.stage.duration
    rect(c, 456, 44, 366, 14, 7, '#0f2147d0')
    rect(c, 457, 45, 364 * clamp((g.until - g.local) / duration, 0, 1), 12, 6, gold)
  }
}
export type Layer = {
  independent?: boolean
  omitCue?: boolean
  measure?: (ink: CueInk) => void
  box?: boolean
  split?: number
  hud?: boolean
  compact?: boolean
  quiet?: boolean
}
function render(c: C, g: Game, a: Atlas, box: boolean, opts: Layer) {
  if (g.voyage && g.screen === 'play')
    return drawVoyage(c, g, a, box, !!opts.quiet, !!opts.compact && !opts.hud, opts.independent)
  if (g.flight && g.screen === 'play')
    return drawFlight(c, g.flight, a, g.d.hero, g.t, {
      box,
      guide: box && !!opts.compact,
      independent: opts.independent,
      quiet: opts.quiet,
      materials: g.d.materials,
      mini: !!opts.compact && !opts.hud,
    })
  if (g.board && g.screen === 'play')
    return drawBoard(c, g.board, a, g.d.hero, g.t, {
      box,
      quiet: opts.quiet,
      materials: g.d.materials,
      mini: !!opts.compact && !opts.hud,
    })
  if (!box && g.screen === 'won' && g.result === '双岸来信') {
    c.drawImage(a.tideletter, 0, 0, W, H)
    return
  }
  const t = g.t,
    compact = !!opts.compact
  c.save()
  c.lineCap = 'round'
  c.lineJoin = 'round'
  stage(c, g, a, opts.quiet ? 0 : t, box)
  creature(c, g, a, t, box)
  goals(c, g, a, t, box, compact)
  warnings(c, g, t, compact, opts)
  if (g.wing) streamers(c, g.x, g.y, g.wing, g.vx, g.vy, t, box)
  hero(c, g, a, box, t, opts.quiet)
  if (['ask', 'duet'].includes(g.screen)) {
    const x = g.x < W / 2 ? g.x + 208 : g.x - 208
    stand(c, x, g.stage.height, east(g) ? 1 : -1, 0, false, partner(g.d), a, box)
  }
  for (let i = g.logs.length - 1; i >= 0 && t - g.logs[i].at <= 42; i--) {
    const e = g.logs[i]
    if (e.i === g.stage.i) burst(c, g, e, compact || box)
  }
  if (!box && !opts.quiet)
    for (let i = 0; i < (compact ? 17 : 38); i++) {
      const x = W + 30 - ((noise(i) * 1341 + t * (0.76 + 1.5 * noise(i + 0.46))) % 1341),
        y = ((noise(i + 11) * 776 + t * 0.63 + sin(t * 0.025 + i) * 24) % 776) - 20
      if (i % 2 === 0) cross(c, x, y, 3 + noise(i) * 7, '#ffeca4d9')
      else oval(c, x, y, 5 + noise(i) * 4, 2.2, i % 3 ? '#fd896aaf' : '#fffdd8bf', sin(t * 0.025 + i) * 2)
    }
  if (opts.hud) overlay(c, g, a, box)
  if (opts.hud && g.wing && g.d.wind && !compact) {
    rect(c, 22, 110, 277, 45, 12, '#101e36db')
    text(c, chargeHint(g.wing, g.d.wind.law), 160, 133, 21, g.wing.charge ? mint : gold)
  }
  c.restore()
}
export function paint(c: C, g: Game, a: Atlas, opts: Layer = {}) {
  const p = clamp(opts.split ?? (opts.box ? 1 : 0), 0, 1)
  c.save()
  c.scale(c.canvas.width / W, c.canvas.height / H)
  if (p < 1) {
    const bg = selectedSky(g.d.materials)
    const art = bg ? { ...a, bellsun: bg, bellnight: bg, belldusk: bg, tideport: bg, tidekiln: bg } : a
    render(c, g, art, false, opts)
    if (g.screen === 'play') {
      const x = g.voyage ? 640 : g.board || g.flight ? 1108 : exitAt(g)
      const y = g.voyage ? 349 : g.board || g.flight ? 178 : g.stage.height - 179
      drawProp(c, g.d.materials, opts.quiet ? 0 : g.t, x, y, g.voyage ? 86 : 126)
    }
  }
  if (p > 0) {
    c.save()
    c.beginPath()
    c.rect(0, 0, p * W, H)
    c.clip()
    render(c, g, a, true, opts)
    c.restore()
  }
  c.restore()
}
