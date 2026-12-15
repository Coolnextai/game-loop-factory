import { V, clamp, smooth } from './math.js'
import {
  active,
  upcoming,
  remaining,
  current,
  recent,
  helpFor,
  obscured,
  slowed,
  target,
  victory,
  MAX_ECHO,
  LIMIT,
  NAMES,
  DETAILS,
  precision,
  CLEAR,
  ROUNDS,
  pair,
  labels,
} from './rules.ts'
export const format = n => Number(n).toLocaleString('en-US')
export const icon = k => '<svg class="icon" aria-hidden="true"><use href="#' + k + '"/></svg>'
const where = V()
const phrase = (n, text) => {
  if (n.textContent !== text) n.textContent = text
}
const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')
const digits = x => String(x).padStart(2, '0')
const number = '12345'
const acts = ['初次接触', '智子干扰', '最后突围']
export class Instruments {
  constructor(app) {
    this.app = app
    const $ = app.$
    this.nodes = {}
    for (const k of [
      'counter',
      'phaseTip',
      'status',
      'eta',
      'hint',
      'survival',
      'goal',
      'act',
      'wave',
      'progress',
      'targets',
      'order',
      'entry',
      'radar',
      'stock',
      'stocks',
      'sync',
      'syncs',
      'echo',
      'energy',
      'charge',
      'chapter',
      'filmCount',
      'scrub',
      'clock',
      'follow',
      'record',
    ])
      this.nodes[k] = $(k)
    this.nodes.radar = $('status').parentElement.parentElement
    this.marks = Array.from({ length: 5 }, (_, i) => {
      const b = document.createElement('button')
      b.dataset.group = i
      b.className = 'fleetTarget'
      b.innerHTML =
        '<span class="tag"><b>' +
        number[i] +
        '</b><span>' +
        NAMES[i] +
        '</span><em>400</em></span><i class="stem"></i><span class="signal"></span>'
      this.nodes.targets.append(b)
      app.on(b, 'click', () => app.act(i))
      return { b, count: b.querySelector('em'), signal: b.querySelector('.signal') }
    })
    this.nodes.progress.innerHTML = '<i></i>'.repeat(ROUNDS)
    this.parts = Array.from(this.nodes.progress.children)
    this.stocks = Array.from(this.nodes.stocks.children)
  }
  hitTest(x, y) {
    const { field, u, map } = this.app,
      w = u.width,
      h = u.height
    if (this.nodes.targets.hidden || y < h * 0.14 || y > h * 0.81) return -1
    const portrait = u.aspect < 0.925
    let top = 1,
      idx = -1
    const wide = map
      ? Math.min(h * 0.094, w * 0.147) * 1.27
      : Math.min(w * (portrait ? 0.207 : 0.128), h * (portrait ? 0.134 : 0.247))
    for (let i = 0; i < 5; i++) {
      const c = map ? u.anchors[i] : u.project(field.centers[i], where)
      const cost =
        ((x - c.x) / Math.max(wide, 37)) ** 2 + ((y - c.y) / Math.max(25, h * (portrait ? 0.059 : 0.09))) ** 2
      if (cost < top) {
        top = cost
        idx = i
      }
    }
    return idx
  }
  track(f) {
    const app = this.app,
      n = this.nodes,
      t = app.playhead
    const w = current(f)
    phrase(
      n.chapter,
      f.evacuating
        ? '终幕 · 撤离'
        : f.round < 0
          ? '序幕 · 木星外轨'
          : digits(w.i + 1) + ' / ' + acts[Math.floor(w.i / 4)],
    )
    phrase(n.record, (app.recorded ? '指挥回放' : '观战模式') + '　·　末日战役')
    phrase(n.filmCount, format(f.left) + ' / 2,000')
    phrase(n.clock, clock(t) + ' / 1:00')
    if (!app.scrubbing) n.scrub.value = t
    n.scrub.style.setProperty('--pct', (t / 60) * 100 + '%')
  }
  update(f) {
    const app = this.app,
      n = this.nodes
    const { u, field } = app,
      { width: w, height: h } = u
    const next = upcoming(f),
      live = active(f),
      fog = obscured(f),
      last = recent(f),
      t = f.t
    const close = next ? Math.max(0, next.at - t) : 0
    const incident = current(f)
    const keep = f.left >= target(f.spec)
    const echo = !!incident && f.deflected[incident.i] != null
    const warn = remaining(f)
    const compact = w < 820 || h < 510
    const portrait = u.aspect < 0.925
    const newWave = f.round < 0 ? 0 : f.round
    const tight = mechanicOf(f) === 'return' || mechanicOf(f) === 'braid' || mechanicOf(f) === 'pulse'
    const timeFrame = precision(f.spec)
    const precise = close <= timeFrame && close >= CLEAR
    const context = last && f.t - last.at < 1.28 ? last : null
    const force = live && f.power === MAX_ECHO
    const retreat = app.saga.window > 0
    const ahead = departed(f)
    const beat = counterWindow(f),
      counter = n.counter
    counter.hidden = !beat
    if (beat) {
      const place = app.map ? { x: w * 0.5, y: h * 0.54 } : u.project(field.phantom.anchor, where)
      const at = counter.style
      at.left = place.x + 'px'
      at.top = place.y + 'px'
      at.setProperty('--where', beat.progress * 100 + '%')
      at.setProperty('--from', beat.start * 100 + '%')
      at.setProperty('--span', beat.width * 100 + '%')
      counter.dataset.tone = beat.open ? 'hit' : beat.late ? 'late' : 'wait'
      phrase(n.phaseTip, beat.open ? '现在反制' : beat.late ? '校时' : '等待对齐')
    }
    const lure = f.diverted[f.round]
    phrase(n.survival, format(f.left))
    n.survival.style.color = keep ? '' : '#ffa278'
    phrase(n.goal, '撤离目标 ' + format(target(f.spec)) + ' 艘')
    phrase(n.act, retreat ? '预撤窗口' : f.evacuating ? '开始撤离' : acts[Math.floor(newWave / 4)])
    phrase(n.wave, retreat ? app.saga.window.toFixed(1) + ' s' : digits(newWave + 1) + ' / 12')
    this.parts.forEach((item, i) => {
      const c = i < newWave ? 'pass' : i === newWave ? 'live' : ''
      if (item.className !== c) item.className = c
    })
    n.follow.setAttribute('aria-pressed', app.follow ? 'true' : 'false')
    n.follow.hidden = app.map || u.reduced
    const show =
      retreat ||
      (t > 1.92 && !f.evacuating && !(app.follow && !live && context?.method !== 'echo' && context))
    n.targets.hidden = !show
    if (show)
      this.marks.forEach(({ b, count, signal }, i) => {
        const anchor = app.map ? u.anchors[i] : u.project(field.centers[i], where)
        const upper = portrait ? i === 0 : anchor.y < h * 0.5
        const left = Math.round(clamp(anchor.x, b.offsetWidth * 0.5 + 1, w - b.offsetWidth * 0.5 - 1))
        const yo = portrait ? (i === 0 ? -0.066 : i > 2 ? 0.07 : -0.066) : upper ? -0.092 : 0.102
        const top = Math.round(
          clamp(
            anchor.y + h * yo,
            compact ? 49 : h * 0.132,
            h - (portrait ? Math.max(135, 0.227 * h) : Math.max(61, 0.155 * h)),
          ),
        )
        const x = warn.indexOf(i)
        const marked = x >= 0,
          hold = !!helpFor(f, i)
        const prior = retreat && f.plan?.sampled && f.schedule.waves[8].hits[0].group === i
        const lastHere = context && context.group === i
        const injured = lastHere && context.loss > 0
        let c = 'fleetTarget' + (upper ? ' upper' : '')
        if (injured || !f.units[i]) c += ' lost'
        else if (retreat) c += prior ? ' prior' : ' eligible'
        else if (i === ahead) c += ' away'
        else if (hold) c += ' ready'
        else if (marked) c += fog ? ' ghosted' : x === 0 && close < timeFrame ? ' hot red' : ' hot'
        if (f.assignment?.startsWith('bond') && [f.assignment[4], f.assignment[5]].includes(String(i)))
          c += ' bonded'
        if (b.className !== c) b.className = c
        if (b._x !== left || b._y !== top) {
          b.style.left = left + 'px'
          b.style.top = top + 'px'
          b._x = left
          b._y = top
        }
        const can = (retreat || live) && i !== ahead && f.units[i] > 0
        const linked = pair(mechanicOf(f), i)
        const msg =
          retreat && f.units[i]
            ? prior
              ? '首个目标'
              : '可预撤'
            : i === ahead
              ? '已脱离'
              : injured
                ? '−' + context.loss + ' 艘'
                : !f.units[i]
                  ? '失联'
                  : lastHere && context.method !== 'echo'
                    ? context.refund
                      ? '临界 +1'
                      : '避开'
                    : live && (hold || marked)
                      ? hold
                        ? i === lure
                          ? '幻影掩护'
                          : helpFor(f, i).aid
                            ? '联动'
                            : '已散阵'
                        : fog
                          ? '信号存疑'
                          : x === 0
                            ? close < CLEAR
                              ? '紧急散阵'
                              : precise && tight
                                ? '临界窗口'
                                : linked >= 0
                                  ? '联动 → ' + (linked + 1)
                                  : '点击散阵'
                            : '第 ' + (x + 1) + ' 目标'
                      : ''
        phrase(signal, msg)
        phrase(count, String(f.units[i]))
        const lbl = i + 1 + ' 号 ' + NAMES[i] + ' ' + f.units[i] + ' 艘 ' + msg
        if (b.getAttribute('aria-label') !== lbl) b.setAttribute('aria-label', lbl)
        b.disabled = !can && (!f.units[i] || i === ahead)
      })
    phrase(n.stock, f.stock + '/' + available(f))
    this.stocks.forEach((e, i) => e.classList.toggle('spent', i >= available(f)))
    this.stocks.forEach((e, i) => e.classList.toggle('live', i < f.stock))
    phrase(n.energy, f.power + '/' + MAX_ECHO)
    phrase(n.syncs, String(f.sync))
    n.charge.style.width = (100 * f.power) / MAX_ECHO + '%'
    n.echo.classList.toggle('ready', force)
    n.sync.classList.toggle('ready', fog && f.sync > 0)
    n.echo.setAttribute('aria-label', '引力回响，已充能 ' + f.power + ' 格')
    n.sync.setAttribute('aria-label', '校时，剩余 ' + f.sync + ' 次')
    let title = '',
      hint = '',
      tone = 'plain',
      eta = ''
    const enter = t < 1.93
    if (enter || f.evacuating) {
      if (n.entry.hidden) {
        n.entry.innerHTML =
          (enter ? '联合舰队就位' : keep ? '突围航道开启' : '幸存舰只撤离') +
          '<small>' +
          (enter ? '木星外轨 · ' + labels[mechanicOf(f)] : '生还 ' + format(f.left) + ' 艘') +
          '</small>'
      }
      n.entry.hidden = false
      n.entry.style.opacity = String(
        enter ? smooth(0, 0.43, t) * smooth(1.93, 1.58, t) : smooth(0.06, 0.78, t - f.schedule.exit),
      )
    } else n.entry.hidden = true
    if (f.evacuating) {
      title = keep ? '已达到撤离目标' : '未达到撤离目标'
      hint = app.saga.active ? '寻找撤离窗口' : '准备进入战后复盘'
    } else if (f.round < 0) {
      title = '保住 ' + format(target(f.spec)) + ' 艘战舰'
      hint = '点击编队，或按数字 1–5 散阵'
    } else if (echo) {
      title = '引力回响已释放'
      tone = 'good'
      hint = '水滴偏航，本波剩余编队安全'
    } else if (!live) {
      if (context && context.loss > 0) {
        title = NAMES[last.group] + ' 损失 ' + last.loss + ' 艘'
        tone = 'urgent'
        hint =
          context.method === 'late'
            ? '散阵较迟，提前 0.52 秒可以完全避开'
            : '预留一条指令，优先保护尚未散开的编队'
      } else {
        title = last?.refund
          ? '临界避让 · 返还指令'
          : f.best >= 2 && f.streak >= 2
            ? '连续避让 × ' + f.streak
            : '避让成功'
        hint =
          f.round === ROUNDS - 1
            ? '水滴已离开舰阵'
            : (f.round + 1) % 4 === 0
              ? '下一阶段指令全部补满'
              : f.power === MAX_ECHO
                ? '回响已就绪，可避开下一波连续突袭'
                : f.round < 2
                  ? '每波补一条指令，满四格回响可避开整波'
                  : '下一波补充一条散阵指令'
        tone = 'good'
      }
    } else if (fog) {
      title = '智子干扰 · ' + warn.length + ' 选 ' + (incident.hits.length - f.index)
      tone = 'fog'
      hint = beat
        ? beat.open
          ? '按 Q 或点中心，让水滴扑空'
          : beat.late
            ? '仍可校时，提前看清真目标'
            : '白线进入青区时按 Q 或点中心反制'
        : f.sync
          ? '按 Q 或点校时排除假航迹，也可等待信号澄清'
          : '等待信号澄清，再点亮起的编队'
      eta = close.toFixed(1) + 's'
    } else {
      const pending = warn.filter(g => !helpFor(f, g) && f.units[g] > 0)
      const sent = !!helpFor(f, next.group)
      const openGap = f.ordered.some(o => warn.includes(o.group) && f.t < o.t + CLEAR)
      const linked = pair(mechanicOf(f), next.group)
      const safe = pending.length === 0
      eta = close.toFixed(1) + 's'
      title =
        (slowed(f) ? '校时 · ' : '') +
        (safe
          ? openGap
            ? '正在散阵'
            : '散阵完成'
          : sent
            ? '下一队 · ' + NAMES[pending[0]]
            : '水滴 → ' + NAMES[next.group])
      if (safe) tone = 'good'
      else if (close < CLEAR + 0.1 && !sent) tone = 'urgent'
      hint = safe
        ? next.group === ahead
          ? '水滴将穿过预撤留下的空位'
          : f.round < 2
            ? '再次点击可收回指令'
            : '静待穿阵，保留剩余指令'
        : force && pending.length >= 2
          ? '回响就绪，按空格或点回响避开整波'
          : !f.stock
            ? force
              ? '释放回响，保护剩余编队'
              : '指令用尽，可点已散阵的编队撤回'
            : f.round === 0
              ? '点击橙色编队，或按数字 ' + (pending[0] + 1) + ' 散阵'
              : linked >= 0
                ? '号令 ' + (next.group + 1) + ' 队，联动 ' + (linked + 1) + ' 队'
                : tight
                  ? precise
                    ? '现在下令，触发' + labels[mechanicOf(f)]
                    : '命中前 0.52–' + timeFrame.toFixed(2) + ' 秒散阵，触发' + labels[mechanicOf(f)]
                  : pending.length > 1
                    ? '依次散开，保护 ' + pending.map(x => x + 1).join('、') + ' 队'
                    : '点击 ' + NAMES[pending[0]] + ' 散阵'
    }
    if (lure != null && live && next?.group === lure) {
      title = '反制成功 · ' + NAMES[lure] + ' 安全'
      hint = warn.some(i => i !== lure && !helpFor(f, i) && f.units[i])
        ? '水滴转向幻影，保护其余橙色编队'
        : '水滴转向幻影，本次无需下令'
      tone = 'good'
    }
    phrase(n.status, title)
    phrase(n.hint, hint)
    phrase(n.eta, eta)
    if (n.radar.dataset.tone !== tone) n.radar.dataset.tone = tone
  }
}
import { mechanicOf, available, departed, counterWindow } from './rules.ts'
