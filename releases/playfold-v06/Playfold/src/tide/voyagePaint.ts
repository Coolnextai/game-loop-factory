import { motionFor, effectFor } from './media.ts'
import { sailPose } from './clips.ts'
import { wakeTrail } from './animate.ts'
import { diamond, dot, light, line, oval, rect, ring, text } from '../bell/paint.ts'
import { sky } from '../bell/art.ts'
import type { Atlas } from './art.ts'
import type { Game } from './world.ts'
import { bow, currents, fee, helmKey, sail, steer, voyageText, voyageTip, weaveHint } from './voyage.ts'
import { clauseFor, following, invertLight, tides, triggers, shiftText } from './weave.ts'
type C = CanvasRenderingContext2D
const amber = '#ffdb83',
  jade = '#79fff2',
  ivory = '#fffdf8',
  red = '#ff968a',
  ink = '#0e203c'
export function ship(c: C, x: number, y: number, hue: string, box: boolean, angle: number) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  if (!box) {
    light(c, 0, 0, 78, hue, 0.62)
    oval(c, 0, 24, 30, 9, ink + '55')
    for (const s of [-1, 1]) {
      c.fillStyle = hue
      c.beginPath()
      c.moveTo(0, -35)
      c.quadraticCurveTo(13 * s, 9, 38 * s, 24)
      c.lineTo(11 * s, 19)
      c.lineTo(5 * s, 31)
      c.closePath()
      c.fill()
      c.fillStyle = ink
      c.beginPath()
      c.moveTo(2 * s, -19)
      c.lineTo(25 * s, 17)
      c.lineTo(8 * s, 12)
      c.closePath()
      c.fill()
    }
  }
  diamond(c, 0, 0, 23, box ? '#374764' : ink)
  diamond(c, 0, 0, 17, hue)
  diamond(c, 0, 0, 10, ivory)
  line(c, 0, -24, 0, -38, 3, hue)
  dot(c, 0, -39, 4, ivory)
  c.restore()
}
export function drawVoyage(
  c: C,
  g: Game,
  a: Atlas,
  box: boolean,
  quiet: boolean,
  mini: boolean,
  independent = false,
) {
  const p = g.voyage!,
    r = bow(p),
    sea = p.sea,
    law = sea.config
  const effectRow = law.weave && r.keys.includes('F') ? r.keys.indexOf('F') + 2 : -1
  const castTide = effectRow > 0 ? following(law.weave, p.history[effectRow - 1]) : 'calm'
  const tide = following(law.weave, r)
  const special = law.weave && !p.won ? sail(sea, r, 'F') : undefined
  const cast = special && typeof special !== 'string' ? special : undefined
  const traceColor = box ? '#6340b0' : '#e3b5ff'
  const now = quiet ? 0 : g.t,
    turn = r.keys.length,
    count = sea.cells.length
  const x = (side: number, lane: number) => 326 + side * 628 + (lane - 1) * 165
  const y = (i: number) => 526 - i * (370 / count)
  const mat = box || quiet ? undefined : g.d.materials
  const motion = motionFor(mat),
    effect = effectFor(mat)
  const age = quiet ? 100 : g.t - p.changed
  const { progress: lerp } = sailPose(motion, now, age, 0)
  const old = p.blocked ? r : p.history[Math.max(0, turn - 1)]
  const carnelian = box ? '#bd3448' : red,
    ochre = box ? '#9b6100' : amber,
    blue = box ? '#087878' : jade
  c.save()
  c.lineJoin = 'round'
  c.lineCap = 'round'
  if (box) {
    rect(c, 0, 0, 1280, 720, 0, '#e1e7f0')
    for (let x = 0; x <= 1280; x += 40) line(c, x, 0, x, 720, 1, '#b2bed599')
    for (let y = 0; y < 720; y += 40) line(c, 0, y, 1280, y, 1, '#b2bed599')
  } else {
    c.drawImage(
      sea.phase === 1 ? a.tideport : sea.phase === 2 ? a.bellnight : a[sky(g.d.sky)],
      0,
      0,
      1280,
      720,
    )
    rect(c, 0, 0, 1280, 720, 0, '#091c3a27')
    for (let i = 0; i < 50; i++) {
      const px = (i * 881 + Math.sin(now / 170 + i) * 10 + 1280) % 1280,
        py = (i * 79 + 1080 - ((now * 0.27) % 720)) % 720
      diamond(c, px, py, 2 + (i % 3), i % 2 ? amber : jade)
    }
  }
  for (let side = 0; side < 2; side++) {
    const center = x(side, 1),
      hue = side ? jade : amber
    rect(c, center - 285, 100, 570, 476, 26, box ? '#f7f9fcce' : '#081d39a8')
    for (let lane = 0; lane < 3; lane++) {
      const px = x(side, lane)
      line(c, px, y(0), px, y(count), 2, box ? '#a7b6ca' : '#e1effe83')
      for (let i = 1; i <= count; i++) {
        const py = y(i),
          raw = sea.cells[i - 1][lane + side * 3],
          cell = effectRow === i && castTide === 'prism' ? invertLight(raw) : raw
        if (lane !== 2) line(c, px, py, px + 165, py, 1.5, box ? '#b5c2d6' : '#e4ebff4d')
        c.save()
        if (i <= turn) c.globalAlpha = 0.25
        if (effectRow === i && castTide === 'veil' && cell === '#') {
          ring(c, px, py, 22, 2, traceColor)
          line(c, px - 6, py + 6, px + 6, py - 6, 4, traceColor)
        } else if (cell === '#') {
          diamond(c, px, py, 26, box ? '#e8d5dc' : '#672e46')
          line(c, px - 9, py - 9, px + 9, py + 9, 5, carnelian)
          line(c, px + 9, py - 9, px - 9, py + 9, 5, carnelian)
        } else if (cell === '.') {
          dot(c, px, py, 7, box ? '#8b9ab4' : '#acc4dd')
          ring(c, px, py, 13, 1.5, box ? '#71859d' : '#ebf8ff9c')
        } else {
          const tint = cell === 'a' ? ochre : blue
          if (!box) light(c, px, py, 58, tint, 0.58)
          ring(c, px, py, 22 + Math.sin(i + now * 0.05) * 1.7, 1.8, tint)
          if (cell === 'a') {
            diamond(c, px, py, 18, tint)
            diamond(c, px, py, 8, ivory)
          } else {
            dot(c, px, py, 15, tint)
            dot(c, px, py, 6, ivory)
          }
        }
        c.restore()
      }
    }
    if (!p.won)
      for (const k of steer) {
        const next = sail(sea, r, k)
        if (typeof next === 'string') continue
        const dest = x(side, next.lanes[side]),
          row = y(turn + 1)
        c.save()
        c.setLineDash([6, 9])
        line(c, x(side, r.lanes[side]), y(turn), dest, row, 3, box ? '#42588d' : hue)
        c.restore()
      }
    if (cast) {
      const tx = x(side, cast.lanes[side]),
        ty = y(turn + 1)
      c.save()
      c.setLineDash([12, 9])
      line(c, x(side, r.lanes[side]), y(turn), tx, ty, 5, traceColor)
      c.restore()
      ring(c, tx, ty, 28, 3, traceColor)
      rect(c, tx + 23, ty - 21, 32, 32, 9, box ? '#553b99' : '#442377')
      text(c, 'F', tx + 39, ty - 4, 20, ivory)
    }
    for (let i = 1; i <= turn; i++) {
      const from = p.history[i - 1].lanes[side],
        to = p.history[i].lanes[side]
      const v = i === turn ? lerp : 1
      line(
        c,
        x(side, from),
        y(i - 1),
        x(side, from + (to - from) * v),
        y(i - 1 + v),
        6,
        r.keys[i - 1] === 'F' ? traceColor : box ? '#4a68b2' : hue,
      )
    }
    const delta = r.lanes[side] - old.lanes[side]
    const { tilt, bob } = sailPose(motion, now, age, delta)
    const sx = x(side, old.lanes[side] + delta * lerp)
    const sy = y(old.keys.length + (turn - old.keys.length) * lerp) + bob
    if (effect) wakeTrail(c, effect, sx, sy, tilt, now, lerp < 1)
    ship(c, sx, sy, hue, box, tilt)
    const active = law.motion !== 'relay' || side === turn % 2
    if (!mini)
      text(
        c,
        tide === 'tow'
          ? '同向'
          : law.motion === 'relay'
            ? active
              ? '本步操舵'
              : '本步直行'
            : side
              ? law.motion === 'mirror'
                ? '反向'
                : '跟随 ' + helmKey(r.wake < 0 ? '<' : r.wake > 0 ? '>' : 'J')
              : '领航',
        center,
        119,
        20,
        box ? ink : active ? hue : ivory,
      )
  }
  rect(c, 32, 22, 1216, 63, 16, ink + 'eb')
  text(c, currents[law.motion] + '　0' + (sea.phase + 1), 61, 54, 29, ivory, 'left')
  text(c, '灯火  ' + (r.amber + r.jade) + ' / ' + sea.goal, 636, 54, 28, ivory)
  text(c, '金 ' + r.amber, 880, 54, 25, amber)
  text(c, '青 ' + r.jade, 1000, 54, 25, jade)
  text(c, '变轨 ×' + (fee(sea.phase) - r.used), 1214, 54, 24, ivory, 'right')
  rect(c, 32, 596, 1216, 102, 16, ink + 'ed')
  text(c, voyageTip(p, g.t, independent), 640, 627, 27, p.blocked ? red : p.won ? amber : ivory)
  if (law.weave && !p.won) {
    const w = cast?.deflected && law.weave.reef ? law.weave.reef : turn ? clauseFor(law.weave, r) : law.weave
    const status = weaveHint(p)
    const action = cast
      ? shiftText(w) + ' · ' + tides[w.tide] + ' · 消耗一次变轨'
      : !turn
        ? triggers[w.when] +
          (law.weave.otherwise ? '或' + triggers[law.weave.otherwise.when] : '') +
          '时可发动 · 与 K 共用变轨'
        : '← → 操舵　J 直行　K 变轨　L 撤回'
    text(c, status + '　' + action, 640, 668, 24, cast || tide !== 'calm' ? traceColor : jade)
  } else text(c, '← → 转向　 J 直行　 ' + voyageText(law) + '　 L 撤回', 640, 668, 24, jade)
  c.restore()
}
