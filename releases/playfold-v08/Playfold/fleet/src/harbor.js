import speech from '../assets/radio.json' with { type: 'json' }
import { PortScene } from './portScene.js'
import { plotPort } from './portChart.js'
import {
  HZ,
  JUNCTIONS,
  advancePort,
  embark,
  finished,
  quote,
  steer,
  supply,
  verdict,
  gates,
  cargoNames,
  contracts,
  circuitNote,
  CIRCUITS,
  recordPort,
  replayPort,
} from './harbor.ts'
import { icon } from './instruments.js'

const btn = (key, label, kind = '') =>
  `<button type="button" class="${kind}" data-port="${key}">${label}</button>`
const two = x => String(x).padStart(2, '0')
const roles = { zf_xiaobei: '接触艇', zm_yunyang: '通信席', zf_xiaoni: '回声港' }
const endings = {
  both: ['两岸灯火', '所有乘员都有人来接。广场上的屏幕，开始播放那最后几秒。'],
  crew: ['有人等你', '名单上的人都在。送到档案馆的影像还差几帧。'],
  archive: ['远方来信', '信号已发往下一座城。码头仍有几盏引航灯没有熄灭。'],
  empty: ['夜航', '两个泊位仍在呼叫。你可以用相同的航门次序重飞。'],
}
export class Harbor {
  constructor(app) {
    this.a = app
    this.enabled = !!app.spec.harbor && !app.settings.white
    this.el = app.$('port')
    app.$('enterPort').hidden = !this.enabled
    if (!this.enabled) return
    this.el.innerHTML = `<canvas id="pChart" hidden></canvas>
    <div id="pCab" hidden aria-hidden="true"><i></i><i></i><div>⌁　 ┄┄　 ·　 ┄┄　 ⌁</div></div>
    <div id="pExplore" hidden>
      <div id="pExploreTitle"></div><div id="pExpNav">
        <span>拖动环顾　·　WASD 移动　·　H 隐藏</span>
        ${btn('look', '回正') + btn('raise', '升高') + btn('lower', '降低') + btn('stop', '悬停') + btn('quiet', '净屏') + btn('back', '结束巡航')}
      </div>
    </div>
    <div class="port-tools">
      <button class="flat" data-port="leave">‹　主界面</button>
      <span id="pTools" hidden>${btn('camera', '舷外', 'port-small')}${btn('speed', '1×', 'port-small')}</span>
      <button class="flat sq volume" title="切换声音" aria-label="切换声音"></button>
      <button class="flat sq full" title="全屏" aria-label="全屏">${icon('expand')}</button>
      <button id="pPause" hidden class="flat sq" data-port="pause" aria-label="暂停" title="暂停　P">${icon('pause')}</button>
    </div>
    <div id="portSheet"></div>
    <div id="portHud" hidden>
      <div class="pHeading">
        <div><small id="pStep"></small><strong id="pPlace"></strong></div>
        <div class="pLoads" id="pLoads"></div>
      </div>
      <div id="pTimer"><i></i></div>
      <div id="pTip" role="status"></div>
      <div id="pConsole">
        <div id="pRead"><span id="pTime"></span><span id="pNext"></span></div>
        <div id="pLanes">${[0, 1, 2].map(i => btn(String(i), '')).join('')}</div>
        <div id="pLink">${btn('pair', '')}<span id="pHint"></span></div>
      </div>
    </div>
    <div id="portRadio" role="status" hidden></div>`
    app.on(app.$('enterPort'), 'click', () => this.start(app.saga.saved()))
    app.on(this.el, 'pointerdown', e => {
      if (!this.free || e.target.closest('button')) return
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, pan: this.free.pan, tilt: this.free.tilt }
      this.el.setPointerCapture(e.pointerId)
    })
    app.on(this.el, 'pointermove', e => {
      const d = this.drag,
        v = this.free
      if (!d || !v || d.id !== e.pointerId) return
      v.pan = d.pan + (e.clientX - d.x) * 0.006
      v.tilt = Math.max(-0.63, Math.min(0.93, d.tilt + (e.clientY - d.y) * 0.0043))
      if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 5) d.moved = true
    })
    const end = e => {
      if (!this.drag || e.pointerId !== this.drag.id) return
      if (!this.drag.moved && this.el.classList.contains('pQuiet')) this.el.classList.remove('pQuiet')
      this.drag = undefined
    }
    app.on(this.el, 'pointerup', end)
    app.on(this.el, 'pointercancel', end)
    app.on(window, 'keyup', e => this.free?.keys.delete(e.key.toLowerCase()))
    app.on(window, 'blur', () => this.free?.keys.clear())
    app.on(this.el, 'click', e => {
      const item = e.target.closest('[data-port]')
      if (!item || item.disabled || app.screen !== 'port') return
      const n = item.dataset.port
      if (/^[012]$/.test(n)) this.move(+n)
      else this.action(n)
    })
  }
  get keyName() {
    const a = this.a,
      s = this.t.spec
    return [
      'pf-port-v1',
      a.settings.slot || 'solo',
      s.seed,
      s.hard,
      s.tempo,
      s.grid || 'standard',
      s.mechanic,
      this.base.from,
    ].join(':')
  }
  release() {
    this.scene?.dispose()
    this.scene = null
  }
  start(m, temporary = false) {
    if (!this.enabled) return
    const a = this.a
    this.preview = temporary || a.saga.preview
    this.resetExplore()
    this.flat = !!a.u.fx?.software && a.quality === 'auto'
    this.prefer3d = false
    this.slowSeconds = 0
    this.slowFrames = 0
    this.base = supply(m)
    this.source =
      m?.memory.stage === 'final' && m.outbound?.result !== 'arrived'
        ? '撤离未抵达，改用独立推演的补给。'
        : ''
    this.cockpit = !!a.spec.cockpit && !a.map
    this.now = 0
    a.saga.close()
    a.field?.hide()
    a.show('port')
    a.f = null
    this.newTrip(this.base)
    if (!this.preview)
      try {
        const raw = localStorage.getItem(this.keyName)
        if (raw && raw.length < 75000) {
          const save = JSON.parse(raw)
          const t = replayPort(this.t.spec, save)
          if (t.tick > 0 && !finished(t)) {
            const expected =
              t.supply.from === 'exercise' && this.base.from === 'exercise'
                ? supply(undefined, t.supply.contract)
                : this.base
            if (Object.keys(expected).every(k => t.supply[k] === expected[k])) {
              this.newTrip(expected)
              this.resume = t
            }
          }
        }
      } catch {}
    this.intro()
  }
  newTrip(pack) {
    const a = this.a
    this.t = embark({ ...a.spec, hard: a.hard }, pack)
    this.cockpit = !!a.spec.cockpit && !a.map
    this.slowSeconds = 0
    this.slowFrames = 0
    this.resume = null
    this.speed = 1
    this.carry = 0
    this.cool = 0
    this.frames = 0
    this.duration = 0
    this.timings = []
    this.used3d = false
    this.usedMap = false
    this.clock = 0
    this.shown = new Set()
    this.hideRadio()
  }
  sheet(content, active = false) {
    const a = this.a
    this.el.dataset.mode = this.mode
    a.$('pExplore').hidden = this.mode !== 'cruise'
    a.$('pCab').hidden = !(active && this.cockpit && !this.flat && !a.map)
    a.$('portSheet').innerHTML = content
    a.$('portSheet').hidden = active || this.mode === 'cruise'
    a.$('portSheet').scrollTop = 0
    for (const k of ['portHud', 'pTools', 'pPause']) a.$(k).hidden = !active
    if (this.mode === 'cruise') a.$('pTools').hidden = false
    a.dirty = true
  }
  intro() {
    const t = this.t,
      p = t.supply,
      from = p.from !== 'exercise'
    this.mode = 'brief'
    this.a.paused = false
    this.a.audio.pause(true)
    this.sheet(`<div class="pBrief"><div class="pIndex">04　 /　战后推演</div>
    <h2>回声港</h2>
    <p>沿河飞过八座航站，每站选一扇门。<br>接人和送信会耗电，金色航门可补能。</p>
    <div class="pGoal">${from ? '承接撤离　·　' + contracts[p.contract] : '选择任务'}<b>${p.power} 格电量　/　${p.links} 次双接</b></div>
    ${
      from
        ? `<div class="pRequirement">接回 ${t.goal[0]} 组乘员，送达 ${t.goal[1]} 段记录</div>`
        : '<div class="pRoutes">' +
          Object.keys(contracts)
            .map(k => btn(k, contracts[k], k === p.contract ? 'picked' : ''))
            .join('') +
          '</div>'
    }
    ${from ? '' : `<div class="pRequirement">接回 ${t.goal[0]} 组乘员，送达 ${t.goal[1]} 段记录</div>`}
    <p class="pAside">${this.flat ? '当前使用航线图。可在进港后切换至 3D。' : this.source || circuitNote[t.circuit]}</p>
    <div class="pAction">${this.resume ? btn('resume', '继续航行', 'primary major') + btn('begin', '从头推演', 'ghost') : btn('begin', '开始进港　' + icon('double'), 'primary major')}${from ? btn('joint', '独立推演', 'ghost') : !this.a.map ? btn('cruise', '自由巡航', 'ghost') : ''}</div>
    <small>键盘 1 / 2 / 3 或轻点选门　·　空格双接</small></div>`)
  }
  play(resume = false) {
    const a = this.a
    if (resume && this.resume) {
      this.t = this.resume
      this.resume = null
    }
    this.mode = 'flying'
    this.sheet('', true)
    a.audio.silence()
    a.audio.resetScore()
    a.starting()
    a.paused = false
    this.lastFrame = performance.now()
    a.last = this.lastFrame * 0.001
    a.$('pTip').hidden = true
    this.drawHud()
    this.checkpoint()
    if (!this.t.tick)
      this.say(
        this.t.supply.from === 'convoy' ? 'hreturn' : this.t.supply.from === 'archive' ? 'hcarry' : 'hport',
      )
  }
  checkpoint() {
    if (this.preview) return
    try {
      if (finished(this.t)) localStorage.removeItem(this.keyName)
      else localStorage.setItem(this.keyName, JSON.stringify(recordPort(this.t)))
    } catch {}
  }
  hideRadio() {
    this.a.$('portRadio').hidden = true
    this.until = 0
  }
  say(id) {
    if (!speech[id] || this.shown.has(id)) return false
    this.shown.add(id)
    const a = this.a,
      r = a.$('portRadio'),
      [who, line, seconds] = speech[id]
    r.innerHTML = `<b>${roles[who] || '舰桥'}</b>${line}`
    r.hidden = false
    this.until = this.now + seconds + 0.16
    a.audio.speak(id, 0, true)
    return true
  }
  move(k) {
    if (this.mode !== 'flying' || this.a.paused) return
    if (steer(this.t, k)) {
      this.a.audio.cue('port-select', this.t.lane)
      this.drawHud()
    }
  }
  action(n) {
    const a = this.a,
      t = this.t
    if (n === 'leave') {
      this.resetExplore()
      if (this.mode === 'flying') this.checkpoint()
      this.hideRadio()
      this.release()
      a.$('cosmos').hidden = false
      return a.home()
    }
    if (n === 'cruise') return this.explore()
    if (n === 'camera') {
      if (a.map) return
      if (this.flat) {
        this.flat = false
        this.prefer3d = true
        this.cockpit = false
      } else this.cockpit = !this.cockpit
      a.$('pCab').hidden = !this.cockpit
      this.updateControls()
    } else if (n === 'speed') {
      this.speed = this.speed === 1 ? 2 : 1
      this.updateControls()
    } else if (this.free) {
      const v = this.free
      if (n === 'back') {
        this.resetExplore()
        Object.assign(this, this.beforeCruise)
        a.audio.silence()
        a.audio.resetScore()
        this.intro()
      } else if (n === 'look') v.pan = v.tilt = 0
      else if (n === 'raise') v.altitude = Math.min(40, v.altitude + 5)
      else if (n === 'lower') v.altitude = Math.max(5, v.altitude - 5)
      else if (n === 'quiet') this.el.classList.toggle('pQuiet')
      else if (n === 'stop') {
        v.stop = !v.stop
        if (!v.stop) a.audio.start()
        a.audio.pause(v.stop)
        this.el.querySelector('[data-port=stop]').textContent = v.stop ? '继续' : '悬停'
      }
    } else if (n === 'pause') this.pause()
    else if (n === 'pair') this.move(3)
    else if (n === 'begin') this.play()
    else if (n === 'resume') this.play(true)
    else if (n === 'retry') {
      this.newTrip(t.supply)
      this.play()
    } else if (n === 'choose') {
      this.newTrip(this.base)
      this.intro()
    } else if (n === 'continue') {
      this.mode = 'flying'
      a.paused = false
      a.last = performance.now() * 0.001
      a.audio.start()
      a.audio.pause(false)
      this.sheet('', true)
      this.drawHud()
    } else if (Object.hasOwn(contracts, n)) {
      if (n === t.supply.contract && t.supply.from === 'exercise') return
      this.newTrip(supply(undefined, n))
      this.intro()
    }
  }
  key(e) {
    const k = e.key.toLowerCase()
    if (this.free) {
      if (['w', 's', 'a', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        this.free.keys.add(k)
        e.preventDefault()
        return
      }
      const action = {
        h: 'quiet',
        p: 'stop',
        ' ': 'stop',
        c: 'camera',
        f: 'speed',
        escape: 'back',
        r: 'look',
      }[k]
      if (action) {
        if (!e.repeat) this.action(action)
        e.preventDefault()
      }
      return
    }
    if (e.repeat) return
    if (k === 'escape' || k === 'p') {
      if (this.mode === 'paused') this.action('continue')
      else if (this.mode === 'flying') this.pause()
      else this.action('leave')
    } else if (this.mode === 'flying') {
      if ('123'.includes(k) && k) this.move(+k - 1)
      else if (k === 'arrowleft' || k === 'a') this.move(Math.max(0, this.t.lane - 1))
      else if (k === 'arrowright' || k === 'd') this.move(Math.min(2, this.t.lane + 1))
      else if (k === ' ') this.move(3)
      else if (k === 'c') this.action('camera')
      else if (k === 'f') this.action('speed')
      else if (k === 'm') this.a.flipAudio()
      else return
    } else if (k === 'enter' && !e.composedPath()[0]?.matches?.('button')) {
      this.action(
        this.mode === 'paused'
          ? 'continue'
          : this.mode === 'end'
            ? 'retry'
            : this.resume
              ? 'resume'
              : 'begin',
      )
    } else return
    e.preventDefault()
  }
  pause() {
    if (this.free) {
      this.free.keys.clear()
      if (!this.free.stop) this.action('stop')
      this.a.audio.pause(true)
      return
    }
    if (this.mode !== 'flying') return
    const t = this.t
    this.mode = 'paused'
    this.a.paused = true
    this.a.audio.pause(true)
    this.hideRadio()
    this.checkpoint()
    this
      .sheet(`<div class="pBrief"><div class="pIndex">回声港　/　${gates[t.history.length]}</div><h2>暂停航行</h2>
      <p>${circuitNote[t.circuit]} 双接会消耗一个接头和额外电量，捎上另一类载荷。</p>
      <p class="pAside">1 / 2 / 3 选门　 ·　空格双接　 ·　C 视角　 ·　F 倍速</p>
      <div class="pAction">${btn('continue', '继续航行', 'primary major')}${btn('retry', '重新出发', 'ghost')}</div></div>`)
  }
  finish() {
    const a = this.a,
      t = this.t,
      r = verdict(t),
      [title, story] = endings[r.ending]
    this.mode = 'end'
    this.checkpoint()
    this
      .sheet(`<div class="pBrief"><div class="pIndex">战后推演　 /　${r.clear ? '双线抵达' : '航程结束'}</div>
      <h2>${title}</h2><p>${story}</p>
      <div class="pReport">接人 <b>${t.crew} / ${t.goal[0]}</b>　 送信 <b>${t.archive} / ${t.goal[1]}</b></div>
      <div class="pTrace">${t.history.map((v, i) => `<span class="${v.miss ? 'miss' : v.kind}"><small>${gates[i]}</small>${v.miss ? '错过' : v.dual ? '双接' : cargoNames[v.kind]}</span>`).join('')}</div>
      <p class="pAside">${r.misses ? '提前换道，电量不足时优先充能。' : t.links && !r.clear ? '还有接头可用，选好航门后试试双接。' : r.clear ? '这条航线的两项任务均已完成。' : '留意下一站的报价，尽量用一格电换两份载荷。'}</p>
      <div class="pAction">${btn('retry', '再飞一次', 'primary major')}${btn('choose', '选择任务', 'ghost')}</div></div>`)
    a.audio.cue('port-dock', 1, Number(r.clear))
    this.say('h' + r.ending)
    if (t.log.length)
      a.settings.onHarbor?.({
        spec: t.spec,
        tape: recordPort(t),
        frames: this.frames,
        seconds: this.duration,
        p95ms:
          Math.round(
            this.timings.sort((x, y) => x - y)[Math.max(0, Math.ceil(this.timings.length * 0.95) - 1)] *
              10000,
          ) / 10,
        over50: this.timings.filter(x => x > 0.05).length,
        renderer: this.usedMap ? (this.used3d ? '混合视图' : '战术图') : 'WebGL 2',
        audio: a.audio.channels > a.audioOffset && a.audio.ctx?.state === 'running',
      })
  }
  drawHud() {
    const a = this.a,
      t = this.t,
      i = t.history.length
    if (finished(t)) return
    a.$('pStep').textContent = '回声港　' + two(i + 1) + ' / 08'
    a.$('pPlace').textContent = gates[i]
    a.$('pLoads').innerHTML = [
      ['接人', t.crew, t.goal[0], 'crew'],
      ['送信', t.archive, t.goal[1], 'archive'],
      ['电量', t.power, t.capacity, 'charge'],
    ]
      .map(
        ([name, x, n, c]) =>
          `<div class="${c}">${name}<b>${x}<small> / ${n}</small>${x >= n && c !== 'charge' ? ' ✓' : ''}</b></div>`,
      )
      .join('')
    a.$('pLanes')
      .querySelectorAll('button')
      .forEach((b, k) => {
        const active = t.lane === k
        const q = quote(t, k, active && t.dual)
        b.className = q.kind
        b.setAttribute('aria-pressed', String(active))
        b.innerHTML = `<kbd>${k + 1}</kbd><b>${cargoNames[q.kind]}${q.kind === 'charge' ? '' : ' +' + q.value}</b>
          <small>${!q.valid ? '电量不足' : q.kind === 'charge' ? (q.power ? '+' + q.power + ' 电' : '已充满') : '−' + q.cost + ' 电' + (q.rebate ? '　返 1' : '')}</small>`
      })
    const doubles = quote(t, t.lane, true),
      pair = a.$('pLink').querySelector('button')
    pair.disabled = !doubles.pair
    pair.setAttribute('aria-pressed', String(t.dual))
    pair.innerHTML = `<kbd>空格</kbd>${t.dual ? '取消双接' : '双接'} × ${t.links}`
    a.$('pHint').textContent = !t.links
      ? '接头已用尽'
      : doubles.kind === 'charge'
        ? '充能时无法双接'
        : !doubles.pair
          ? '双接还需 ' + (doubles.cost + doubles.linkCost - t.power) + ' 格电'
          : (t.dual ? '同时' : '多用 ' + doubles.linkCost + ' 格电，') +
            (doubles.kind === 'crew' ? '送信' : '接人') +
            ' +1'
    a.$('pNext').hidden = !!t.spec.concise
    this.el.querySelector('[data-port="camera"]').hidden = a.map
    a.$('pNext').textContent =
      i === 7
        ? '最后一站'
        : '下一站　' +
          t.route[i + 1]
            .map(o => {
              const mark = o.kind === 'charge' ? '电' : o.kind === 'crew' ? '人' : '信'
              return (
                mark +
                ' +' +
                (o.value + Number(o.kind === 'charge' && t.circuit === 'buffer')) +
                (o.cost ? ' / ' + o.cost + '电' : '')
              )
            })
            .join('　')
    this.updateControls()
    this.timer()
  }
  updateControls() {
    this.el.querySelector('[data-port="camera"]').textContent = this.flat
      ? '恢复 3D'
      : this.cockpit
        ? '座舱'
        : '舷外'
    this.el.querySelector('[data-port="speed"]').textContent = this.speed + '×'
  }
  timer() {
    const t = this.t,
      n = 1 - (t.tick % t.span) / t.span
    const bar = this.a.$('pTimer').firstElementChild
    bar.style.transform = 'scaleX(' + n + ')'
    bar.style.background = n < 0.2 ? '#ffc074' : '#93f7ea'
    this.a.$('pTime').textContent = ((n * t.span) / HZ / this.speed).toFixed(1) + ' s'
  }
  resetExplore() {
    this.free = null
    this.drag = undefined
    this.el.classList.remove('pQuiet')
    this.a.$('pExplore').hidden = true
  }
  explore() {
    if (this.a.map) return
    this.beforeCruise = { speed: this.speed, cockpit: this.cockpit, flat: this.flat, clock: this.clock }
    this.mode = 'cruise'
    this.speed = 1
    this.cockpit = true
    this.flat = false
    this.free = { distance: 0, altitude: 20, pan: 0, tilt: 0, stop: false, x: 1, v: 0, keys: new Set() }
    this.sheet('')
    this.a.$('pCab').hidden = false
    this.el.querySelector('[data-port=stop]').textContent = '悬停'
    this.a.audio.silence()
    this.a.audio.resetScore()
    this.a.starting()
    this.updateControls()
  }
  flyby(dt) {
    const v = this.free,
      keys = v.keys
    if (!v.stop) {
      const axis = (p, n) => Number(keys.has(p)) - Number(keys.has(n))
      const turn = axis('d', 'a') + axis('arrowright', 'arrowleft')
      const climb = axis('w', 's') + axis('arrowup', 'arrowdown')
      v.v += (turn - v.v) * Math.min(1, dt * 4.9)
      v.distance = (v.distance + dt * 28 * this.speed) % (JUNCTIONS * 318)
      v.x = Math.min(2.35, Math.max(-0.35, v.x + v.v * dt * 1.22))
      v.altitude = Math.min(40, Math.max(5, v.altitude + climb * dt * 15))
      this.clock += dt
      this.a.audio.port(this.clock, 3)
    }
    const message =
      '回声港　 /　' + gates[Math.floor(v.distance / 318)] + '　 ·　' + v.altitude.toFixed(0) + ' m'
    if (this.a.$('pExploreTitle').textContent !== message) this.a.$('pExploreTitle').textContent = message
  }
  tick(dt, raw) {
    const a = this.a,
      t = this.t
    if (this.mode === 'cruise') {
      if (!a.map) {
        this.now += dt
        return this.flyby(dt)
      }
      this.resetExplore()
      this.intro()
      return
    }
    if (!a.reduced || this.mode === 'flying') this.now += dt
    else if (this.until) this.now += dt
    if (this.until && this.now > this.until) this.hideRadio()
    if (this.mode !== 'flying') return
    this.frames++
    this.duration += raw
    this.timings.push(raw)
    if (this.flat || a.map) this.usedMap = true
    else this.used3d = true
    // Heavy software rasterizers can saturate the CPU even on the lowest 3D tier.
    // Switch the view only, preserving the exact same trip and allowing explicit opt-in.
    if (!a.map && !this.flat && !this.prefer3d && a.quality === 'auto' && this.frames > 3) {
      this.slowSeconds += Math.min(raw, 0.48)
      if (++this.slowFrames >= 12 && this.slowSeconds >= 1.6) {
        if (this.slowFrames / this.slowSeconds < 14) {
          this.flat = true
          this.updateControls()
          a.$('pCab').hidden = true
          a.$('pTip').hidden = false
          a.$('pTip').textContent = '帧率较低，已切到航线图'
          this.cool = this.now + 2.6
        }
        this.slowFrames = 0
        this.slowSeconds = 0
      }
    }
    const i = t.history.length,
      prev = { power: t.power, archive: t.archive, crew: t.crew }
    this.carry += HZ * dt * this.speed
    const n = Math.floor(this.carry)
    this.carry -= n
    advancePort(t, n)
    this.clock += dt
    a.audio.port(this.clock, t.power)
    if (finished(t)) return this.finish()
    if (t.history.length !== i) {
      const p = t.history.at(-1),
        tip = a.$('pTip')
      tip.hidden = false
      tip.textContent = p.miss
        ? '未接通　·　' + (t.power < t.route[i][p.lane].cost ? '电量不足' : '换道太晚')
        : ['crew', 'archive', 'power']
            .filter(k => t[k] > prev[k])
            .map(k => ({ crew: '接人', archive: '送信', power: '电量' })[k] + ' +' + (t[k] - prev[k]))
            .join('　') || '电量已满'
      this.cool = this.now + 1.48
      a.audio.cue(p.miss ? 'port-miss' : 'port-pass', p.lane, p.dual ? 2 : 1)
      this.checkpoint()
      this.drawHud()
      if (i === 6) this.say('hfinal')
      else if (t.power === 0 && this.say('hlow')) return
      else if (p.dual && this.say('hdual')) return
      else if (i === 2) this.say('hbridge')
      else if (i === 0) this.say('hpilot')
    }
    if (this.now > this.cool) a.$('pTip').hidden = true
    this.timer()
  }
  draw() {
    const a = this.a
    const canvas = a.$('pChart'),
      flat = this.flat && !a.map
    if (canvas.hidden === flat) canvas.hidden = !flat
    const cosmos = a.$('cosmos')
    if (cosmos.hidden !== flat) cosmos.hidden = flat
    if (a.map) return plotPort(a.u, this.t)
    if (flat) {
      const { width, height } = a.u
      const scale = Math.min(1, Math.sqrt(335000 / (width * height)))
      const w = Math.max(1, Math.floor(width * scale)),
        h = Math.max(1, Math.floor(height * scale))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      return plotPort(
        { width: w, height: h, ctx: canvas.getContext('2d', { alpha: false, willReadFrequently: true }) },
        this.t,
      )
    }
    if (!this.scene) this.scene = new PortScene(a.u, a.spec)
    const record = this.free ? { ...this.t, x: this.free.x, v: this.free.v } : this.t
    this.scene.draw(
      record,
      this.now,
      this.mode === 'brief' || this.mode === 'end',
      this.cockpit,
      a.paused,
      this.free,
    )
  }
}
