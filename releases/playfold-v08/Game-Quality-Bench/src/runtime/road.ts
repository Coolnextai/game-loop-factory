import { Vector3 } from 'three'
import { type Game, curvature, carPos, SECTOR, PER_LAP, finish, timeStr } from '../core/play.ts'
import { has } from '../core/spec.ts'
import { label, rect, poly, box, pixels, type Pen } from './pixels.ts'

function car(c: Pen, x: number, y: number, w: number, other = false, fast = false, brake = false) {
  const paint = other ? '#226ad5' : '#dd3134'
  const p = {
    o: '#221d3b',
    k: '#12162c',
    a: '#43384f',
    s: '#e4ebf4',
    f: '#fff7ca',
    r: paint,
    h: other ? '#59bcff' : '#ff6450',
    d: other ? '#233e77' : '#9d2032',
    w: '#afdeff',
    b: '#253e70',
    l: '#ffb93f',
    z: brake ? '#ff2727' : '#fc6640',
  }
  c.save()
  c.translate(Math.round(x), Math.round(y))
  const u = w / 38
  c.scale(u, u)
  if (fast)
    for (const i of [-10, 10]) {
      poly(c, '#37e1fc', i - 3, -4, i + 3, -4, i, 12)
      poly(c, '#fffdd7', i - 2, -4, i + 2, -4, i, 7)
    }
  pixels(
    c,
    -19,
    -21,
    1,
    [
      '..........oooooooooooooooooo..........',
      '........ooohhhhhhhhhhhhhhhhooo........',
      '.......ohrroooooooooooooooorrho.......',
      '......ohrrobbwwwwwwwwbbbbbborrho......',
      '......oroobbbwwwwwwbbbbbbbbbooro......',
      '.....ohrorbbwwwbbbbbbbbbbbbbrorho.....',
      '..ooooororbbbbbbbbbbbbbbbbbbrorooooo..',
      '..ohhooorrbbbbbbbbbbbbbbbbbbrrboohoo..',
      '...ooddhhhhhhhhhhhsshhhhhhhhhhddoo....',
      '...oooooooooooooooooooooooooooooooo...',
      '...orrrrrrrrrrrrrrssrrrrrrrrrrrrrro...',
      '....ohhhhorrrrrrrrssrrrrrrrrohhhho....',
      '...orrdddoddddddddssddddddddodddrro...',
      '..orooooooooodddddssdddddoooooooooro..',
      '..orzffzzzzzorooooooooooorzzzzzffzro..',
      '..orddddddddddossffssofdddddddddddro..'.replace('ossffssof', 'ossfffsoo'),
      '..odrrrrrrrrrrooooooooorrrrrrrrrrddo..',
      '..oaooooooooooooooooooooooooooooooao..',
      '..okoaaooffooaaaaaaaaaaaaooffooaaoko..',
      '..okkkkooooooooooooooooooooooookkkko..',
      '..oooooo......................oooooo..',
    ],
    p,
  )
  c.restore()
}
type Slice = { x: number; y: number; w: number; pos: number; scale: number }
function stripe(c: Pen, p: Slice, q: Slice, m: number, n: number, color: string) {
  poly(
    c,
    color,
    p.x + p.w * m,
    Math.floor(p.y),
    p.x + p.w * n,
    Math.floor(p.y),
    q.x + q.w * n,
    Math.ceil(q.y),
    q.x + q.w * m,
    Math.ceil(q.y),
  )
}
export function drawRally(c: Pen, g: Game, t: number) {
  const { state: z, spec: s } = g
  const cyan = s.theme === 'sky',
    night = s.theme === 'moon'
  const sky = night ? '#8056a1' : cyan ? '#55becd' : '#e19083'
  const horizon = 220
  rect(c, 0, horizon, 960, 320, sky)
  for (let i = 0; i < 20; i++) {
    rect(c, ((t * 0.4 + i * 183) % 1020) - 50, horizon + 2 + i * 6, 34 + i * 3, 2, '#fff6c685')
  }
  // Camera space. Slice centers are accumulated in world coordinates, then projected.
  const center = new Vector3(0, 0, 0)
  const ss: Slice[] = []
  let turn = 0
  for (let i = 0; i <= 170; i++) {
    const d = -30 + i * 6
    const pos = z.y + d
    const f = 78 / (78 + d),
      w = 317 * f
    ss.push({ x: 480 + (center.x - z.x) * w, y: horizon + 206 * f, w, pos, scale: f })
    if (d >= 0) {
      turn += curvature(g, pos) * 0.00028
      center.x += turn * 6
    }
  }
  const lane = night ? ['#423d64', '#393660'] : ['#58566a', '#605e70']
  for (let i = ss.length - 1; i > 0; i--) {
    const p = ss[i],
      q = ss[i - 1],
      n = Math.floor(p.pos / 47) & 1
    stripe(c, p, q, -1.7, 1.7, night ? '#6d5094' : cyan ? '#60ad77' : '#cb8055')
    stripe(c, p, q, -1.22, 1.22, '#dcdbd1')
    stripe(c, p, q, -1.12, 1.12, n ? '#e74343' : '#fff0db')
    stripe(c, p, q, -1, 1, lane[n])
    for (const side of [-1, 1]) {
      stripe(c, p, q, 0.93 * side, 0.957 * side, '#f6ecdf')
      if (!n) stripe(c, p, q, 0.32 * side, 0.342 * side, '#dad5ce')
      stripe(c, p, q, 1.22 * side, 1.29 * side, '#61486040')
    }
    if (p.pos >= finish(s) - 26 && p.pos <= finish(s))
      for (let j = 0; j < 18; j++) {
        stripe(
          c,
          p,
          q,
          j / 9 - 1,
          (j + 1) / 9 - 1,
          (j + Math.floor((p.pos - finish(s)) / 12)) & 1 ? '#fff' : '#282534',
        )
      }
    if (p.pos >= 0 && Math.floor(p.pos / 90) !== Math.floor(q.pos / 90)) {
      for (const side of [-1, 1]) {
        const x = p.x + side * p.w * 1.2,
          y = p.y,
          h = p.scale * 92
        rect(c, x - h * 0.034, y - h, h * 0.07, h, '#f9f0d9')
        const marker = curvature(g, p.pos) > 0 ? '›' : '‹'
        const color = Math.abs(curvature(g, p.pos)) > 0.5 ? '#fec62e' : '#eee7ff'
        rect(c, x - h * 0.25, y - h, h * 0.5, h * 0.52, '#322945')
        if (h > 8) label(c, marker, x, y - h * 0.76, h * 0.52, color, 'center', '900')
        if (Math.floor(p.pos / 90) % 3 === 0) {
          for (let a = 0; a < 3; a++) {
            const tx = x + side * h * 0.77,
              ty = y - h * (1.8 + a * 0.42)
            poly(
              c,
              ['#245450', '#247453', '#4d9761'][a],
              tx,
              ty,
              tx - h * 0.53,
              ty + h * 1.3,
              tx + h * 0.53,
              ty + h * 1.3,
            )
          }
        }
      }
    }
    const j = Math.floor(p.pos / SECTOR),
      r = g.road[j]
    if (!r) continue
    if (has(s, 'gates') && p.pos >= r.start + 790 && q.pos < r.start + 790) {
      const x = p.x + p.w * r.gate,
        w = p.w * 0.68,
        h = p.w * 0.51
      const green = z[has(s, 'shared') ? 'energy' : 'shortcut'] ? '#5dffb7' : '#dbd8be'
      rect(c, x - w / 2, p.y - h, w, h, '#47ecb42d')
      rect(c, x - w / 2, p.y - h, 10 * p.scale, h, green)
      rect(c, x + w / 2, p.y - h, 10 * p.scale, h, green)
      rect(c, x - w / 2, p.y - h, w, h * 0.28, green)
      label(c, '近路  -1', x, p.y - h * 0.85, 24 * p.scale, '#124435', 'center')
    }
    if (has(s, 'traffic') && p.pos >= r.start + 458 && q.pos < r.start + 458) {
      car(c, p.x + p.w * carPos(r, z.t), p.y, p.w * 0.45, true)
    }
  }
  if (z.fast > 0) {
    for (let i = 0; i < 16; i++) {
      const x = (i % 2 ? 1 : -1) * (300 + ((i * 351 + t * 5) % 200))
      const y = 200 + ((i * 153 + t * 9) % 340)
      poly(c, '#faf4e785', 480 + x, y, 480 + x + 4, y, 480 + x * 0.8, y - (y - horizon) * 0.3)
    }
  }
  if (has(s, 'rain'))
    for (let i = 0; i < 95; i++)
      rect(c, (i * 47 + Math.floor(t * 0.4)) % 960, (i * 37 + t * 13) % 540, 1, 16, '#ffeae995')
  if (z.respawn % 8 < 5) {
    if (z.slide > 0)
      for (let i = 0; i < 7; i++) {
        const spread = (t * 3 + i * 23) % 69
        for (const j of [-1, 1])
          box(
            c,
            480 + j * (68 + spread * 0.5),
            415 + spread * 0.7,
            9 + spread * 0.29,
            12 + spread * 0.13,
            '#eaf2ff73',
            9,
          )
      }
    c.save()
    c.translate(480, 433)
    c.rotate(z.vx * (z.slide > 0 ? 4.8 : 1.4))
    c.fillStyle = 'rgba(15,18,40,.4)'
    c.beginPath()
    c.ellipse(0, -4, 93, 14, 0, 0, Math.PI * 2)
    c.fill()
    car(c, 0, 0, 182, false, z.fast > 0, !!(z.last & 16))
    c.restore()
  }
  box(c, 745, 19, 190, 72, '#191938c7', 13)
  label(
    c,
    'LAP  ' + Math.min(s.length, 1 + Math.floor(z.stage / PER_LAP)) + ' / ' + s.length,
    839,
    41,
    22,
    '#fff',
    'center',
    '900',
  )
  label(c, timeStr(z.t, true), 838, 71, 20, '#e7eeff', 'center')
  box(c, 25, 449, 207, 67, '#191938d9', 15)
  label(c, Math.round(z.vy * 61) + ' km/h', 43, 472, 23)
  label(
    c,
    '加速  ' + z.energy + (has(s, 'gates') ? '   近路  ' + (has(s, 'shared') ? z.energy : z.shortcut) : ''),
    43,
    499,
    17,
    '#8ce9ff',
  )
  if (has(s, 'gates')) {
    const route = g.road[z.stage],
      ahead = route.start + 790 - z.y
    const resource = z[has(s, 'shared') ? 'energy' : 'shortcut']
    const routeText =
      ahead > 0 ? (route.gate < 0 ? '← 左侧近路' : '右侧近路 →') + '   −' + route.skip + ' m' : '通过近路区'
    box(c, 724, 449, 211, 67, '#191938d9', 15)
    label(c, routeText, 829, 470, 18, resource ? '#8af5cc' : '#f1dec0', 'center')
    label(
      c,
      !resource && ahead > 0
        ? '能量已用完'
        : ahead > 0
          ? '距入口 ' + Math.ceil(ahead) + ' m'
          : '准备下一路段',
      829,
      498,
      16,
      '#f1f2fc',
      'center',
    )
  }
  if (z.slide > 0) {
    box(c, 399, 467, 162, 27, '#192044cc', 10)
    label(
      c,
      z.drifted ? '漂移蓄能完成' : '漂移  ' + Math.round((z.slide / 12) * 100) + '%',
      480,
      480,
      15,
      '#ffe081',
      'center',
    )
  }
  if (z.event && z.t - z.eventAt < 54) {
    box(c, 379, 116, 202, 42, '#232148ca', 22)
    label(c, z.event, 480, 137, 20, '#fff', 'center')
  }
}
