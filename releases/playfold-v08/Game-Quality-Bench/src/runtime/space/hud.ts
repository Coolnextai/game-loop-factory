import { renderMode } from './quality.ts'
import { newBudget, observeFrame } from './budget.ts'
import type { Game } from '../../core/play.ts'
import { has, clamp } from '../../core/spec.ts'
import { rewards } from '../../core/logic.ts'
import {
  relay,
  flightRing,
  flightDistance,
  airCell,
  iceFront,
  cellReadout,
  clearance,
  hasCache,
  skyLog,
  wave,
  tune,
  flarePeriod,
  riding,
  railFrames,
  railWindow,
  railPad,
} from '../../core/orbit.ts'
import { renderWorld, type Projector } from './world.ts'
import { compatible } from './compatible.ts'
import type { Art } from '../art.ts'
type Pen = CanvasRenderingContext2D
const aqua = '#85ebff',
  ivory = '#f0f9ff',
  amber = '#ffbf63',
  red = '#ff8659'
function glass(c: Pen, g: Game, t: number) {
  const { state: z, spec: s } = g,
    o = z.orbit!
  const sun = s.theme === 'sunset' ? [132, 69] : [173, 220]
  const atmosphere = c.createRadialGradient(480, 245, 93, 480, 245, 582)
  atmosphere.addColorStop(0, '#060b1600')
  atmosphere.addColorStop(0.61, '#060d1c12')
  atmosphere.addColorStop(1, '#03132272')
  c.fillStyle = atmosphere
  c.fillRect(0, 0, 960, 540)
  if (!s.art && s.theme !== 'moon') {
    const x = sun[0] + 14 * Math.sin(0.018 * z.y),
      y = sun[1] - (z.orbit!.h > 0 ? z.orbit!.h * 25 : 0) - clamp(Math.hypot(z.vx, z.vy) / 6.55, 0, 1) * 23
    c.save()
    c.globalCompositeOperation = 'screen'
    const haze = c.createRadialGradient(x, y, 0, x, y, 175)
    haze.addColorStop(0, '#ffb56673')
    haze.addColorStop(0.6, '#ff9e5621')
    haze.addColorStop(1, '#ffbe7100')
    c.fillStyle = haze
    c.fillRect(0, 0, 500, 510)
    c.translate(x, y)
    c.scale(1, 0.051)
    const beam = c.createRadialGradient(0, 0, 0, 0, 0, 220)
    beam.addColorStop(0, '#ffe7af93')
    beam.addColorStop(1, '#ffbd7600')
    c.fillStyle = beam
    c.fillRect(-220, -220, 440, 440)
    c.restore()
  }
  if (s.mission === 'escape') {
    const danger = clamp(1 - (z.y - iceFront(g)) / 15, 0, 1)
    if (danger > 0) {
      const fog = c.createLinearGradient(0, 540, 0, 246)
      fog.addColorStop(0, 'rgba(148,241,255,' + danger * 0.87 + ')')
      fog.addColorStop(1, '#64edff00')
      c.fillStyle = fog
      c.fillRect(0, 244, 960, 296)
    }
  }
  if (has(s, 'flare') && z.stage < s.length) {
    const heat = clamp(1 - (o.solarAt - z.t) / 260, 0, 1)
    const after = clamp(1 - (z.t - o.flashAt) / 52, 0, 1)
    if (heat || after) {
      c.save()
      c.globalCompositeOperation = 'screen'
      c.globalAlpha = 0.62 * heat + after * 0.81
      const grad = c.createRadialGradient(480, 270, 90, 480, 270, 540)
      grad.addColorStop(0, '#f3761100')
      grad.addColorStop(1, '#ff6200cc')
      c.fillStyle = grad
      c.fillRect(0, 0, 960, 540)
      if (after) {
        c.globalAlpha = 0.32 * after
        c.fillStyle = '#ffbd6b'
        c.fillRect(0, 0, 960, 540)
      }
      c.restore()
    }
  }
  const scan = z.t - o.scan
  if (scan >= 0 && scan < 160) {
    c.save()
    c.globalCompositeOperation = 'screen'
    const band = c.createLinearGradient(0, 540 - scan * 6 - 80, 0, 540 - scan * 6 + 5)
    band.addColorStop(0, '#52dcff00')
    band.addColorStop(0.94, '#66e7ff1f')
    band.addColorStop(0.98, '#adeeffad')
    band.addColorStop(1, '#74fbff00')
    c.fillStyle = band
    c.fillRect(0, 0, 960, 540)
    c.restore()
  }
  if (z.dash || riding(g) || z.t - o.damagedAt < 36) {
    c.save()
    const hot = z.t - o.damagedAt < 36
    c.globalAlpha = hot
      ? 1 - (z.t - o.damagedAt) / 36
      : 0.25 + 0.57 * Math.sin((riding(g) ? (z.t - o.railAt) / railFrames : z.dash / 15) * Math.PI)
    const r = c.createRadialGradient(480, 220, 180, 480, 220, 561)
    r.addColorStop(0, '#86eaff00')
    r.addColorStop(1, hot ? '#ff4820c9' : '#60e6ff8f')
    c.fillStyle = r
    c.fillRect(0, 0, 960, 540)
    if (!hot) {
      for (let i = 0; i < 76; i++) {
        const q = i * 0.222 + t * 0.002,
          d = 268 + Math.cos(i * 13 + t * 0.67) * 76
        c.beginPath()
        c.moveTo(480 + 1.36 * d * Math.cos(q), 207 + d * Math.sin(q))
        c.lineTo(480 + 1.36 * (d + 165) * Math.cos(q), 207 + (d + 165) * Math.sin(q))
        c.strokeStyle = 'rgba(178,237,246,.28)'
        c.lineWidth = 1.32
        c.stroke()
      }
    }
    c.restore()
  }
}
function overlay(c: Pen, g: Game, p: Projector) {
  const { state: z, spec: s, region: r } = g,
    o = z.orbit!,
    goal = relay(g)
  const scene = r!.areas[z.stage],
    scan = has(s, 'compass') && z.t - o.scan < 195
  const touch = c.canvas.dataset.controls === 'touch'
  const compact = touch && c.canvas.clientWidth <= 590
  const pct = clamp(o.air / (s.goal * 60), 0, 1)
  const ink = o.air < 1200 ? red : aqua
  const text = (
    str: string,
    x: number,
    y: number,
    size = 16,
    color = ivory,
    align: CanvasTextAlign = 'left',
    weight = 600,
  ) => {
    if (compact) size = Math.max(20, Math.round(size * 1.25))
    c.fillStyle = color
    c.font =
      weight + ' ' + size + 'px "Manrope Variable","PingFang SC","Microsoft YaHei",system-ui,sans-serif'
    c.textAlign = align
    c.textBaseline = 'middle'
    c.fillText(str, x, y)
  }
  const fill = (x: number, y: number, w: number, h: number, col: string) => {
    c.fillStyle = col
    c.fillRect(x, y, w, h)
  }
  const diamond = (x: number, y: number, color: string) => {
    c.save()
    c.translate(x, y)
    c.rotate(Math.PI / 4)
    c.shadowBlur = 5
    c.shadowColor = '#010916'
    c.strokeStyle = color
    c.lineWidth = 2
    c.strokeRect(-6, -6, 12, 12)
    fill(-2, -2, 4, 4, color)
    c.restore()
  }
  const band = c.createLinearGradient(0, 0, 0, 540)
  band.addColorStop(0, '#020c1e80')
  band.addColorStop(0.18, '#02081700')
  band.addColorStop(0.76, '#03122000')
  band.addColorStop(1, '#061224bc')
  c.fillStyle = band
  c.fillRect(0, 0, 960, 540)
  c.save()
  c.shadowColor = 'rgba(1,10,20,.94)'
  c.shadowBlur = 5
  c.shadowOffsetY = 1.25
  // A thin mission marker and a projected waypoint keep the center of the scene clear.
  fill(32, 31, 3, 44, amber)
  const flight = s.mission === 'flight',
    evac = s.mission === 'escape'
  text(
    flight
      ? goal.exit
        ? '穿越星门'
        : '飞越引力环'
      : evac
        ? goal.exit
          ? '冲向撤离舱'
          : '逃离冰裂'
        : goal.exit
          ? '启动星门'
          : has(s, 'sync')
            ? '校准中继信号'
            : '接通中继站',
    49,
    41,
    20,
  )
  text(
    (goal.exit ? '终点' : '0' + (z.stage + 1) + '  /  0' + s.length) +
      '    ' +
      (goal.exit ? '返回轨道' : skyLog(s).zones[z.stage]),
    49,
    68,
    14,
    '#d7e4f2',
    'left',
    550,
  )
  if (has(s, 'archive')) {
    text('航行日志', compact ? 834 : 866, 42, 15, '#e9f6fb', 'right', 550)
    text('0' + z.score + ' / 0' + s.length, 930, 42, 15, ivory, 'right', 700)
    for (let i = 0; i < s.length; i++)
      fill(927 - i * 16, 60, 10, 3, z.picked.includes(s.length - 1 - i) ? aqua : '#d9ebfe77')
  }
  if (!goal.exit && has(s, 'flare')) {
    const remain = Math.max(0, o.solarAt - z.t)
    const warning = remain < 270
    const color = warning ? red : amber
    text('下一次耀斑  ' + (remain / 60).toFixed(1) + ' s', 480, 43, 16, color, 'center')
    fill(397, 60, 166, 3, '#ffd9b266')
    fill(397, 60, 166 * clamp(remain / flarePeriod(s), 0, 1), 3, color)
  }
  if (evac) {
    const distance = Math.max(0, z.y - iceFront(g)),
      color = distance < 9 ? red : amber
    text('领先冰裂   ' + distance.toFixed(1) + ' m', 480, 43, 17, color, 'center')
    fill(397, 60, 166, 3, '#fbecda66')
    fill(397, 60, 166 * clamp(distance / 28, 0, 1), 3, color)
  }
  if (flight) {
    const ring = flightRing(g),
      center = p(ring.x, ring.h + 0.95, ring.y)
    const dx = ring.x - z.x,
      dh = ring.h - o.h,
      dist = flightDistance(g, ring)
    const close = dist <= ring.radius
    const aim = close
      ? '航线对齐'
      : (Math.abs(dx) > 1.11 ? (dx > 0 ? '向右 ' : '向左 ') : '') +
        (Math.abs(dh) > 1.2 ? (dh > 0 ? '爬升' : '下降') : '')
    text(
      aim + '   /   ' + Math.max(0, Math.ceil(ring.y - z.y)) + ' m',
      480,
      43,
      17,
      close ? aqua : amber,
      'center',
    )
    const pilot = p(z.x, o.h + 0.95, ring.y)
    const x = clamp(pilot.x, 72, 888),
      y = clamp(pilot.y, 100, 426)
    c.beginPath()
    c.lineWidth = 2
    c.strokeStyle = close ? aqua : ivory
    for (const d of [-1, 1]) {
      c.moveTo(x + d * 4, y)
      c.lineTo(x + d * 14, y)
      c.moveTo(x, y + d * 4)
      c.lineTo(x, y + d * 14)
    }
    c.stroke()
    if (!close || scan) {
      c.beginPath()
      c.moveTo(x, y)
      c.setLineDash([3, 6])
      c.lineWidth = 1.5
      c.strokeStyle = amber
      c.lineTo(clamp(center.x, 49, 911), clamp(center.y, 91, 421))
      c.stroke()
      c.setLineDash([])
    }
    if (scan && scene && hasCache(s) && !z.picked.includes(scene.i) && z.y < scene.start + 16.8) {
      const cell = airCell(scene),
        pt = p(cell.x, cell.h + 0.95, cell.y)
      text(
        has(s, 'oxygen') ? cellReadout(scene) : '回收日志',
        clamp(pt.x, 99, 870),
        clamp(pt.y - 42, 105, 408),
        15,
        aqua,
        'center',
      )
    }
  }
  if (!flight && goal.distance > 4.8 && !riding(g)) {
    const target = p(goal.x, goal.exit ? 7.84 : 4.65, goal.y)
    const x = clamp(target.x, 73, 887),
      y = clamp(target.y - 6, 101, 320)
    if (target.z < 1) {
      diamond(x, y, amber)
      text(Math.ceil(goal.distance) + ' m', x, y - 23, 16, '#ffdd9a', 'center', 750)
    }
  }
  if (
    !flight &&
    scene &&
    !riding(g) &&
    hasCache(s) &&
    !z.picked.includes(scene.i) &&
    z.y < scene.start + 18
  ) {
    const loc = p(scene.side, 2.3, scene.start + 17)
    const x = clamp(loc.x, 76, 884),
      y = clamp(loc.y, 129, 307)
    if (loc.z < 1) {
      diamond(x, y, aqua)
      if (scan) {
        text(
          (s.mission === 'escape'
            ? '延缓 ' + clearance(scene).toFixed(1) + ' 米'
            : has(s, 'oxygen')
              ? '氧气 +' + scene.supply + ' 秒'
              : '') + (has(s, 'archive') ? '  日志' : ''),
          x,
          y - 23,
          16,
          aqua,
          'center',
          700,
        )
        const spots = [
          [scene.x, scene.start + 5.72],
          [scene.side, scene.start + 5.72],
          [scene.side, scene.start + 28.56],
          [scene.end, scene.start + 28.56],
          [scene.end, scene.start + 34],
        ]
        c.beginPath()
        c.setLineDash([9, 6])
        c.lineWidth = 2
        c.strokeStyle = '#96edffc7'
        for (const [x, y] of spots) {
          const pt = p(x, 0.11, Math.max(y, z.y - 1.97))
          c.lineTo(pt.x, pt.y)
        }
        c.stroke()
        c.setLineDash([])
      }
    }
  }
  text('O₂', 33, 466, 21, ink)
  text(Math.ceil(o.air / 60) + ' s', 204, 466, 20, ivory, 'right', 700)
  fill(33, 482, 171, 5, '#b9e7fb55')
  fill(33, 482, 171 * pct, 5, ink)
  for (let i = 0; i < s.lives; i++)
    fill(33 + 32 * i, 499, 26, 6, i < z.hearts ? (o.guard ? aqua : ivory) : '#d4e8f644')
  if (o.guard) text('护盾', 219, 500, 13, aqua)
  if (s.rules.some(x => x.give === 'bank')) text('奖励点  ' + (z.tokens || 0) + ' / 5', 33, 432, 16, aqua)
  if (has(s, 'impulse')) {
    text(
      o.cool > 0 ? '推进  ' + (o.cool / 60).toFixed(1) + ' s' : '推进就绪',
      927,
      485,
      17,
      o.cool > 0 ? '#c8d4de' : aqua,
      'right',
      650,
    )
    fill(810, 501, 117, 4, '#e9ffff38')
    fill(810, 501, 117 * clamp(1 - o.cool / (has(s, 'charge') && z.chain ? 47 : 91), 0, 1), 4, aqua)
  }
  let message = '',
    tone = ivory
  if (riding(g)) {
    const d = z.t - o.railAt,
      w = railWindow(s)
    const active = d >= w.from && d <= w.to,
      pre = d < w.from
    const gained = o.railWin >= o.railAt
    if (o.railTapped || d > w.to) {
      message = gained ? '磁环共振   +6 秒氧气' : '错过充能   滑行至下站'
      tone = gained ? aqua : ivory
    } else {
      message = (pre ? '光标进入蓝区时' : '现在') + (touch ? '按「充能」' : '按空格充能')
      tone = active ? aqua : ivory
      fill(299, 358, 362, 42, '#061121cf')
      fill(317, 376, 326, 7, '#a5c6da6b')
      fill(
        317 + (326 * w.from) / railFrames,
        371,
        (326 * (w.to - w.from)) / railFrames,
        17,
        active ? '#64fbff' : '#2a82c0',
      )
      fill(314 + (326 * d) / railFrames, 366, 6, 27, ivory)
    }
  } else if (railPad(g) && o.air > 300) {
    tone = aqua
    message = touch ? '「磁轨」腾空 −5 s   /   跳跃直穿' : 'E   磁轨飞越 −5 s    /    空格   跳跃直穿'
  } else if (!s.mission && goal.distance <= 3.1 && o.h >= 0 && o.h <= 1.65) {
    const repair = has(s, 'service') && z.hearts < s.lives && o.air > 8 * 60
    message = goal.exit ? 'E   启动星门' : 'E   接通中继站' + (repair ? '     F   用 8 秒氧气维修' : '')
    tone = amber
    if (!goal.exit && has(s, 'sync')) {
      const dial = tune(g)
      if (!dial.needs) message = '日志已解码　E 接通' + (repair ? '　F 维修' : '')
      else {
        const n = z.t - o.missAt
        const label = n < 45 ? '频率偏移 −2 s　请松开重试' : dial.ok ? '现在按 E 校准' : '等光标进入蓝区按 E'
        tone = n < 45 ? red : dial.ok ? aqua : ivory
        message = label + (repair && n >= 45 ? '　或按 F 维修' : '')
        fill(321, 361, 318, 39, '#061121cc')
        fill(340, 377, 280, 7, '#a5c6da6b')
        const lo = Math.max(0, dial.center - dial.radius),
          hi = Math.min(1, dial.center + dial.radius)
        fill(340 + lo * 280, 373, 280 * (hi - lo), 15, dial.ok ? '#64fbff' : '#2a82c0')
        fill(338 + 280 * dial.mark, 369, 4, 23, '#f4ffff')
      }
    }
  } else if (z.t - z.eventAt < 111 && z.event && z.eventAt > 0) {
    message = z.event
    tone = z.t - o.damagedAt < 100 ? red : ivory
  } else if (flight && z.t < 160) {
    message = touch ? '摇杆控制升降与左右  ·  按住减速微调' : 'W / S 升降    A / D 转向    E 减速'
  } else if (scene && z.ground >= 0) {
    const y = z.y - scene.start,
      d = r!.decks[z.ground]
    const w = wave(g, scene)
    if (
      (d?.kind === 'hub' && y > 1.87 && y < 7.6 && Math.abs(z.x - scene.main) < 3.03) ||
      (d?.kind === 'bridge' && y > 20.56)
    ) {
      message = '空格   跳过断口'
    } else if (d?.kind === 'bridge' && has(s, 'surge') && w.active && w.y > z.y && w.y - z.y < 6.47) {
      message = has(s, 'impulse') ? '跳跃或推进穿过震荡波' : '跳过震荡波'
      tone = amber
    }
  }
  if (message) {
    if (touch && goal.distance <= 3.1 && o.h >= 0 && o.h <= 1.65 && !riding(g)) {
      const needs = !goal.exit && tune(g).needs
      message = message
        .replace('现在按 E 校准', '现在按「校准」')
        .replace('等光标进入蓝区按 E', '蓝区按「校准」')
        .replace('E   启动星门', '按「启动」开启星门')
        .replace('E   接通中继站', '按「接通」修复中继站')
        .replace('E 接通', '按「接通」')
        .replace('F   用 8 秒氧气维修', '维修 −8 s')
        .replace('F 维修', '维修')
      if (needs && z.t - o.missAt < 45) message = '偏移 −2 s  ·  松开重试'
    }
    if (touch && message === '空格   跳过断口') message = '按「跳跃」越过断口'
    c.font = '600 ' + (compact ? 23 : 18) + 'px "PingFang SC",system-ui,sans-serif'
    const w = Math.min(860, Math.ceil(c.measureText(message).width) + 52)
    fill(480 - w / 2, 402, w, 40, '#061121cf')
    fill(480 - w / 2, 402, 3, 40, tone)
    text(message, 480, 423, 18, tone, 'center', 600)
  }
  if (z.bonus && z.t - z.bonusAt < 100) text('+ ' + rewards[z.bonus], 480, 83, 17, aqua, 'center')
  if (
    has(s, 'collapse') &&
    o.unstable >= 0 &&
    z.ground >= 0 &&
    r!.decks[z.ground]?.kind === 'bridge' &&
    z.t < o.collapseAt
  )
    text('坍塌  ' + ((o.collapseAt - z.t) / 60).toFixed(1) + ' s', 480, 481, 18, red, 'center')
  c.restore()
}
const quality = new WeakMap<HTMLCanvasElement, ReturnType<typeof newBudget>>()
export function drawSpace(c: Pen, g: Game, a: Art, t: number, hud: boolean) {
  const start = performance.now()
  const canvas = c.canvas
  canvas.dataset.frame = String(g.state.t)
  if (renderMode !== 'adaptive') quality.delete(canvas)
  const state = quality.get(canvas) ?? newBudget(canvas.width)
  c.imageSmoothingEnabled = true
  c.imageSmoothingQuality = 'high'
  const main = canvas.width >= 736
  const res =
    renderMode === 'smooth'
      ? Math.min(canvas.width, 816)
      : renderMode === 'fidelity'
        ? canvas.width
        : main && g.state.t !== 0
          ? state.res
          : canvas.width
  const limited = renderMode === 'adaptive' && main && g.state.t > 0 && state.fallback
  let project = renderMode === 'compatible' || limited ? undefined : renderWorld(c, g, a, t, res)
  canvas.dataset.resolution = String(project ? res : canvas.width)
  if (!project) {
    project = compatible(c, g, a, t)
    canvas.dataset.renderer = 'compatible'
  } else canvas.dataset.renderer = 'webgl2'
  glass(c, g, t)
  if (hud) overlay(c, g, project)
  if (
    canvas.dataset.renderer === 'webgl2' &&
    renderMode === 'adaptive' &&
    main &&
    state.frame !== g.state.t
  ) {
    observeFrame(state, g.state.t, start, performance.now() - start)
    quality.set(canvas, state)
  }
}
