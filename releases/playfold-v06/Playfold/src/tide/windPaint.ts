import { drawActor, landingAge } from './animate.ts'
import { motionFor, effectFor, type Materials } from './media.ts'
import {
  type Flight,
  type Wing,
  goalRing,
  floorY,
  chargeHint,
  flightHint,
  windStatus,
  setupFrames,
} from './wind.ts'
import { trajectory } from './aerobatics.ts'
import { ground, light, dot, ring, line, oval, text, rect, diamond, cross, grad } from '../bell/paint.ts'
import type { Atlas } from './art.ts'
import type { Design } from './design.ts'
type C = CanvasRenderingContext2D
const { sin, cos, PI } = Math
const sky = '#85fff0',
  gold = '#ffe08e',
  white = '#f4fbff',
  navy = '#152642'
const saved = new WeakMap<Flight['wind'], Map<number, ReturnType<typeof trajectory>>>()
export function exampleFlight(f: Flight) {
  const w = f.wind
  let memo = saved.get(w)
  if (!memo) {
    memo = new Map()
    saved.set(w, memo)
  }
  const out = memo.get(f.index) || trajectory(w, f.index, goalRing(f).plan, true)
  if (!memo.has(f.index)) memo.set(f.index, out)
  return out
}
export function streamers(
  c: C,
  x: number,
  y: number,
  w: Wing,
  vx: number,
  vy: number,
  t: number,
  box = false,
) {
  const a = box ? '#284775' : w.tail ? gold : sky
  if (w.age) {
    c.save()
    c.translate(x, y - 63)
    c.rotate(Math.atan2(vy, vx))
    const len = Math.min(158, w.age * 19)
    for (let k = -1; k <= 1; k++) {
      c.beginPath()
      c.moveTo(0, 6 * k)
      c.quadraticCurveTo(-len * 0.52, 31 * k + Math.sin(t * 0.15) * 7, -len, 8 * k)
      c.lineWidth = k ? 3 : 7
      c.strokeStyle = a
      c.globalAlpha = k ? 0.6 : 0.92
      c.stroke()
    }
    c.restore()
    light(c, x, y - 68, 100, a, 0.4)
  } else if (w.charge) {
    light(c, x, y - 23, 62, a, 0.44)
    for (const dir of [-1, 1]) {
      diamond(c, x + dir * 38, y - 29 + sin(t * 0.12) * 6, 6, a)
      diamond(c, x + dir * 51, y - 18 + cos(t * 0.12) * 6, 3, white)
    }
  }
}
function halo(
  c: C,
  x: number,
  y: number,
  r: number,
  n: number,
  t: number,
  hit: boolean,
  active: boolean,
  box: boolean,
) {
  const shade = box
    ? hit
      ? '#077773'
      : active
        ? '#b55c19'
        : '#61718b'
    : hit
      ? sky
      : active
        ? gold
        : '#f8f1ce'
  c.save()
  if (!active && !hit) c.globalAlpha = 0.75
  if (!box) {
    light(c, x, y, r * 1.95, hit ? '#6cf5f0' : '#ffb958', active ? 0.72 : 0.34)
    dot(c, x, y, r, '#18244748')
  }
  ring(c, x, y, r, 13, navy)
  ring(c, x, y, r, 8, shade)
  ring(c, x, y, r - 5, 2, white)
  for (let j = 0; j < 4; j++) {
    const theta = (PI / 2) * j + t * 0.014
    ring(c, x, y, r + 12, 3, shade, 0.16, theta)
    diamond(c, x + (r + 12) * cos(theta), y + (r + 12) * sin(theta), 6, shade)
  }
  dot(c, x, y, 22, navy)
  if (hit) {
    line(c, x - 10, y, x - 2, y + 7, 4, sky)
    line(c, x - 2, y + 7, x + 12, y - 8, 4, sky)
  } else text(c, '' + n, x, y, 25, shade)
  c.restore()
}
export function drawFlight(
  c: C,
  f: Flight,
  a: Atlas,
  actor: Design['hero'],
  time: number,
  opts: {
    materials?: Materials
    box?: boolean
    quiet?: boolean
    mini?: boolean
    guide?: boolean
    independent?: boolean
  } = {},
) {
  const t = opts.quiet ? 0 : time
  const { box = false, mini = false } = opts
  const w = f.wing,
    course = goalRing(f),
    l = f.wind.law,
    ghost = !opts.independent && !!(opts.guide || f.guide || f.wing.casts >= 2)
  c.save()
  c.lineCap = 'round'
  c.lineJoin = 'round'
  if (box) {
    grad(c, 0, 720, '#bed5eb', '#f8fafc')
    for (let k = 0; k < 33; k++) line(c, k * 40, 0, k * 40, 720, 1, '#61748c70')
    for (let k = 0; k < 19; k++) line(c, 0, k * 40, 1280, k * 40, 1, '#61748c70')
  } else {
    const sway = sin(t * 0.006) * 14
    c.drawImage(
      f.index === 0 ? a.belldusk : f.index === 1 ? a.bellsun : a.bellnight,
      -20 + sway,
      -10,
      1320,
      743,
    )
    c.save()
    c.globalAlpha = 0.78
    c.translate(1020 + sway, 249 + sin(t * 0.019) * 10)
    c.rotate(-0.08 + cos(t * 0.01) * 0.03)
    c.drawImage(a.bellwhale, -216, -108, 432, 216)
    c.restore()
    c.drawImage(a.bellplum, 1137 + sway, 178, 494, 421)
    grad(c, 0, 222, '#0f234aa9', '#0f234a00')
    grad(c, 720, 301, '#0d2146ed', '#0d214600')
    for (let j = 0; j < 49; j++) {
      const x = 1280 - ((83 * j + 0.53 * t) % 1280),
        y = 540 - ((193 * j + 0.255 * t) % 471)
      if (j % 6 === 0) cross(c, x, y, 3 + 2 * sin(t * 0.04 + j * 4), gold)
      else oval(c, x, y, (j % 5) + 2, 2, '#ffedc6a6', sin(j + t * 0.024))
    }
  }
  ground(c, a, { left: -20, right: 1300, y: floorY }, box, false)
  const ref = exampleFlight(f)
  const { jump, fire } = course.plan
  const lead = setupFrames(l)
  const step = ref.points[jump + lead]
  if (step) {
    const x = step[0]
    oval(c, x, floorY - 2, 45, 7, box ? navy : sky)
    for (let i = -2; i <= 2; i++) diamond(c, x + i * 22, floorY + 15, 5 - Math.abs(i), white)
    if (!mini) {
      rect(c, x - 46, floorY + 21, 92, 32, 8, navy)
      text(c, '起跳', x, floorY + 37, 21, sky)
    }
  }
  if (ghost) {
    for (let i = lead + jump; i < ref.points.length; i += 2) {
      const [x, y] = ref.points[i]
      dot(c, x, y, 5, navy)
      dot(c, x, y, 3.3, i < lead + fire ? white : sky)
    }
    const tap = ref.points[lead + fire]
    if (tap) {
      const [x, y] = tap
      diamond(c, x, y, 15, navy)
      diamond(c, x, y, 10, sky)
      if (!mini) {
        rect(c, x - 74, y + 23, 148, 34, 8, navy)
        text(c, '再按空格', x, y + 40, 21, sky)
      }
    }
  }
  course.gates.forEach(([x, y], i) => halo(c, x, y, course.radius, i + 1, t, i < f.pass, i === f.pass, box))
  oval(c, f.x, floorY, Math.max(12, 35 - (floorY - f.y) * 0.054), 6, '#06193192')
  const running = f.floor && Math.abs(f.vx) > 1
  const pose = running ? Math.floor(t / 4) % 6 : !f.floor ? (f.vy < 1 ? 2 : 3) : 0
  streamers(c, f.x, f.y, w, f.vx, f.vy, t, box)
  c.save()
  c.translate(f.x, f.y)
  c.scale(1.26, 1.26)
  const mat = opts.quiet || box ? undefined : opts.materials
  drawActor(
    c,
    a,
    actor,
    box,
    {
      t,
      face: f.face,
      frame: pose,
      running,
      vy: f.floor ? undefined : f.vy,
      landed: landingAge(f, t, f.floor),
    },
    motionFor(mat),
    effectFor(mat),
  )
  c.restore()
  if (f.pass && f.frame - f.at < 24) {
    const [x, y] = course.gates[f.pass - 1]
    c.save()
    c.globalAlpha = 1 - (f.frame - f.at) / 24
    ring(c, x, y, course.radius + 2.8 * (f.frame - f.at), 6, white)
    c.restore()
  }
  if (!mini) {
    rect(c, 26, 26, 421, 63, 16, '#0f203ee9')
    diamond(c, 62, 57, 9, sky)
    text(c, ['试飞', '连环', '乘风'][f.index] + '　·　' + windStatus(f), 88, 58, 26, white, 'left')
    rect(c, 907, 26, 346, 63, 16, '#0f203ee9')
    text(
      c,
      w.charge || w.age ? chargeHint(w, l) : '风能　0 / 1',
      1080,
      58,
      25,
      w.charge || w.age ? sky : gold,
    )
    rect(c, 20, 631, 1240, 66, 18, '#101e37ec')
    text(c, f.assisted ? '引航中　可观察起跳与发力位置' : flightHint(f), 53, 664, 27, white, 'left')
    text(
      c,
      f.done
        ? '通过'
        : w.casts >= 2 && f.retry
          ? 'K　引航穿越'
          : ghost
            ? '菱形标记　空格发力'
            : 'J　参考航线',
      1222,
      664,
      25,
      gold,
      'right',
    )
  }
  c.restore()
}
