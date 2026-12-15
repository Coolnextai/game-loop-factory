import { assigned, meet, roster, markDispatch } from './dispatch.js'
import { CloseWatch } from './closeWatch.js'
import { Harbor } from './harbor.js'
import { Campaign } from './campaign.js'
import { Universe } from './stage.js'
import { Field } from './field.js'
import { drive } from './director.js'
import { Chart } from './map.js'
import { Soundtrack } from './audio.js'
import {
  DEFAULT,
  create,
  advance,
  command,
  slowed,
  victory,
  target,
  active,
  obscured,
  counterWindow,
  remaining,
  upcoming,
  replay,
  labels,
  DETAILS,
  validateSpec,
  precision,
  bounded,
  current,
  NAMES,
  MAX_ECHO,
} from './rules.ts'
import { Transport, pilot } from './pilot.ts'
import { Instruments, icon, format } from './instruments.js'

const saved = key => {
  try {
    return localStorage.getItem('pf-fleet-1-' + key)
  } catch {
    return null
  }
}
const save = (key, value) => {
  try {
    localStorage.setItem('pf-fleet-1-' + key, String(value))
  } catch {}
}
const esc = s =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const latency = () => performance.now() * 0.001
const lowMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const debug = typeof __DEBUG__ !== 'undefined' && __DEBUG__
const resolveRoot = (root, id) => root.querySelector('#' + id)

export function mount(root = document, settings = {}) {
  const session = new Session(root, settings)
  session.ready = session.setup().catch(e => session.failed(e))
  return session
}
export class Session {
  constructor(root, settings) {
    this.root = root
    this.settings = settings
    this.$ = id => resolveRoot(root, id)
    this.bridge = this.$('bridge')
    this.disposers = []
    this.on = (el, type, cb, opts) => {
      el.addEventListener(type, cb, opts)
      this.disposers.push(() => el.removeEventListener(type, cb, opts))
    }
    this.spec = { ...DEFAULT, ...settings.spec }
    this.screen = 'home'
    this.modal = ''
    this.hard = this.spec.hard
    this.follow = false
    this.paused = false
    this.map = !!settings.white
    this.ui = new Instruments(this)
    this.saga = new Campaign(this)
    this.harbor = new Harbor(this)
    this.watch = new CloseWatch(this)
    this.audio = new Soundtrack(this.spec.gain, this.$('speechBank'))
    this.voiceKey = this.spec.voice === false ? 'captionVoice' : 'voice'
    this.audio.voiced = (saved(this.voiceKey) ?? (this.spec.voice === false ? '0' : '1')) === '1'
    if (saved('muted') === '1') this.audio.enabled = false
    this.reduced = (saved('motion') ?? (lowMotion() ? '0' : '1')) === '0'
    this.quality = saved('quality') || 'auto'
    if (!['auto', '0', '1', '2'].includes(this.quality)) this.quality = 'auto'
    this.initialLevel = innerWidth < 800 || navigator.hardwareConcurrency <= 4 ? 1 : 2
    this.liveLevel = this.initialLevel
    this.rate = 1
    this.started = latency()
    this.time = 0
    this.dead = false
    this.events = 0
    this.hud = true
    this._capture = null
    this.lock = false
    this.frames = 0
    this.frameSpan = 0
    this.showUI = true
    this.progress = 0
  }
  failed(e) {
    if (this.dead) return
    console.error(e)
    const div = this.$('loading')
    div.hidden = false
    div.querySelector('p').textContent = '场景加载失败。请重新打开游戏。'
    this.settings.onError?.(String(e))
  }
  async setup() {
    validateSpec(this.spec)
    let canvas = this.$('cosmos')
    if (!this.map) {
      try {
        if (
          !canvas.getContext('webgl2', {
            powerPreference: 'high-performance',
            alpha: false,
            antialias: false,
          })
        )
          throw Error('WEBGL2')
        this.u = new Universe(canvas)
        if (this.u.fx.software) this.liveLevel = this.initialLevel = 0
        await this.u.load(this.root)
        if (this.dead) {
          this.u.destroy()
          return
        }
        this.field = new Field(this.u)
        this.on(canvas, 'webglcontextlost', e => {
          e.preventDefault()
          if (this.dead) return
          this.fallback()
          if (
            this.screen === 'command' ||
            this.saga.flying ||
            this.screen === 'duel' ||
            this.screen === 'port'
          )
            this.pause()
        })
      } catch (e) {
        if (this.dead) return
        if (e.message !== 'WEBGL2') console.warn('切换到战术视图', e.message)
        this.fallback()
      }
    } else this.u = new Chart(canvas)
    this.u.mood = this.spec.light
    this.u.reduced = this.reduced
    const fit = () => this.resize()
    const ro = new ResizeObserver(fit)
    ro.observe(this.bridge)
    this.disposers.push(() => ro.disconnect())
    this.resize()
    this.listen()
    this.brand()
    this.last = latency()
    this.show('home')
    this.render(0)
    this.$('loading').hidden = true
    this.good = true
    this.settings.onReady?.(this.map ? '2D' : '3D')
    if (this.settings.autostart === 'duel' && this.watch.enabled) this.watch.start()
    else if (this.settings.autostart === 'port' && this.harbor.enabled)
      this.harbor.start(undefined, !!this.settings.slot?.endsWith(':preview'))
    else if (this.settings.autostart === 'chapters' && this.saga.supported) this.dialog('chapters')
    else if (this.settings.autostart === 'film') this.film()
    else if (this.settings.autostart === 'play') this.launch()
    else if (this.settings.autostart === 'campaign') this.saga.start()
    else if (
      this.saga.supported &&
      ['contact', 'incident', 'return', 'carry', 'handover'].includes(this.settings.autostart)
    )
      this.saga.test(this.settings.autostart)
    if (this.dead) return
    this.raf = requestAnimationFrame(() => this.frame())
    return true
  }
  fallback() {
    const old = this.$('cosmos')
    this.map = true
    const canvas = old.cloneNode(false)
    old.replaceWith(canvas)
    this.field = null
    this.viz = null
    this.watch.release()
    this.harbor.release()
    this.u?.destroy()
    this.u = new Chart(canvas)
    this.u.reduced = this.reduced
    this.$('fallback').textContent = '此设备已启用 2D 战术视图'
    this.$('fallback').hidden = false
    this.resize()
  }
  destroy() {
    this.dead = true
    cancelAnimationFrame(this.raf)
    for (const off of this.disposers) off()
    this.disposers = []
    this.watch.release()
    this.harbor.release()
    this.audio.dispose()
    clearTimeout(this.noticeTimer)
    if (this.good) this.u?.destroy()
  }
  brand() {
    const mode = this.root.querySelector('.brand span:last-child')
    if (this.settings.white) mode.textContent = '白模 · ' + labels[this.spec.mechanic]
    if (this.settings.white) {
      const p = this.root.querySelector('.cover p')
      p.textContent = this.detail(this.spec)
      p.style.maxWidth = '26em'
    }
    if (!document.fullscreenEnabled && !document.webkitFullscreenEnabled && !this.settings.full)
      this.all('.full', el => (el.hidden = true))
    this.soundUI()
    this.difficulty(this.hard)
  }
  all(selector, fn) {
    this.root.querySelectorAll(selector).forEach(fn)
  }
  resize() {
    if (!this.u || this.dead) return
    const w = this.bridge.clientWidth,
      h = this.bridge.clientHeight
    if (!w || !h) return
    this.u.resize(w, h, this.quality === 'auto' ? this.liveLevel : +this.quality)
    this.dirty = true
  }
  difficulty(hard) {
    this.hard = hard
    this.all('.difficulty', x => x.setAttribute('aria-pressed', String(Boolean(+x.dataset.level) === hard)))
    if (!this.settings.white)
      this.root.querySelector('.cover p').textContent = hard
        ? '绝境来袭，保住至少 ' + format(target({ ...this.spec, hard })) + ' 艘战舰。'
        : '水滴来袭，指挥 2,000 艘战舰突破封锁。'
    this.saga.menu()
  }
  soundUI() {
    this.all('.volume', el => {
      el.innerHTML = icon(this.audio.enabled ? 'sound' : 'silent')
      el.title = this.audio.enabled ? '关闭声音' : '打开声音'
      el.setAttribute('aria-label', el.title)
    })
  }
  fullscreen() {
    if (this.settings.full) {
      this.settings.full()
      return
    }
    try {
      const result =
        document.fullscreenElement || document.webkitFullscreenElement
          ? (document.exitFullscreen || document.webkitExitFullscreen).call(document)
          : (this.bridge.requestFullscreen || this.bridge.webkitRequestFullscreen).call(this.bridge)
      if (result) result.catch(() => this.info('浏览器未允许全屏'))
    } catch {
      this.info('浏览器未允许全屏')
    }
  }
  flipAudio() {
    this.audio.enabled = !this.audio.enabled
    if (this.audio.enabled && !this.audio.volume) this.audio.volume = 0.65
    save('muted', this.audio.enabled ? 0 : 1)
    this.audio.start()
    this.audio.level()
    this.soundUI()
  }
  listen() {
    const $ = this.$
    this.saga.listen()
    const click = (id, fn) => this.on($(id), 'click', fn)
    click('sortie', () => this.launch())
    click('cinema', () => this.film())
    click('hold', () => this.pause())
    click('how', () => this.dialog('manual'))
    click('gear', () => this.dialog('settings'))
    click('toggleFilm', () => this.toggleFilm())
    click('hide', () => this.clean(true))
    click('leaveFilm', () => this.leaveFilm())
    click('speed', () => {
      this.rate = { 1: 1.5, 1.5: 2, 2: 0.5, 0.5: 1 }[this.rate]
      $('speed').textContent = this.rate + '×'
    })
    click('take', () => this.take())
    click('dispatch', () => meet(this))
    click('sync', () => this.act('sync'))
    click('counter', () => this.act('sync'))
    click('echo', () => this.act('echo'))
    click('follow', () => this.tracking())
    this.on($('overlay'), 'click', e => {
      if (e.target === $('overlay')) this.back()
      const action = e.target.closest('button')?.dataset.action
      if (action) this.action(action)
    })
    this.on($('panel'), 'input', e => {
      if (e.target.id !== 'mixdown') return
      this.audio.volume = +e.target.value
      this.audio.enabled = !!this.audio.volume
      this.audio.start()
      this.audio.level()
      this.soundUI()
    })
    this.all('.difficulty', el => this.on(el, 'click', () => this.difficulty(!!+el.dataset.level)))
    this.all('.full', el => this.on(el, 'click', () => this.fullscreen()))
    this.all('.volume', el => this.on(el, 'click', () => this.flipAudio()))
    this.on(this.bridge, 'pointermove', e => {
      if (e.pointerType === 'touch') return
      const r = this.bridge.getBoundingClientRect()
      if (
        !e.target.closest('button') &&
        this.screen === 'command' &&
        !this.modal &&
        (active(this.f) || this.saga.window)
      )
        this.bridge.style.cursor = this.ui.hitTest(e.clientX - r.x, e.clientY - r.y) >= 0 ? 'pointer' : ''
      else this.bridge.style.cursor = ''
      this.u.pointer.set((2 * (e.clientX - r.x)) / r.width - 1, (2 * (e.clientY - r.y)) / r.height - 1)
    })
    this.on(this.bridge, 'pointerleave', () => this.u.pointer.set(0, 0))
    this.on(this.bridge, 'pointerdown', e => {
      if (!this.audio.ctx) this.audio.start()
      if (
        e.button !== 0 ||
        this.modal ||
        this.screen !== 'command' ||
        e.target.closest('button,input') ||
        !(active(this.f) || this.saga.window)
      )
        return
      const rect = this.bridge.getBoundingClientRect()
      const i = this.ui.hitTest(e.clientX - rect.left, e.clientY - rect.top)
      if (i >= 0) this.act(i)
    })
    this.on(this.bridge, 'click', e => {
      if (e.target.closest('button') && this.screen !== 'command') this.audio.cue('click')
    })
    this.on($('theater'), 'click', e => {
      if (e.target === $('theater')) this.clean(!$('theater').classList.contains('clean'))
    })
    this.on($('scrub'), 'pointerdown', () => {
      this.scrubbing = true
    })
    this.on($('scrub'), 'input', e => {
      this.seek(+e.currentTarget.value)
    })
    const release = () => {
      this.scrubbing = false
    }
    this.on(window, 'pointerup', release)
    this.on(window, 'pointercancel', release)
    this.on($('scrub'), 'change', release)
    this.on(document, 'visibilitychange', () => {
      if (document.hidden) {
        if (
          (this.screen === 'command' ||
            this.saga.flying ||
            this.screen === 'duel' ||
            this.screen === 'port') &&
          !this.modal
        )
          this.pause()
        if (this.screen === 'theater' && !this.paused) this.toggleFilm()
        this.audio.pause(true)
      } else this.last = latency()
    })
    this.on(window, 'keydown', e => this.key(e))
  }
  key(e) {
    if (
      this.dead ||
      e.defaultPrevented ||
      e.isComposing ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      this.settings.blocked?.()
    )
      return
    const node = e.composedPath()[0]
    if (node?.matches?.('textarea,select,input:not([type="range"]),[contenteditable="true"]')) return
    if (this.settings.canKey && !this.settings.canKey(e)) return
    if (this.screen === 'duel') return this.watch.key(e)
    if (this.screen === 'port') return this.harbor.key(e)
    const k = e.key.toLowerCase()
    if (this.modal) {
      if (this.modal === 'dispatch' && !e.repeat && /^[1-5e]$/.test(k)) {
        e.preventDefault()
        if (k === 'e') this.back()
        else this.action('pair:' + (Number(k) - 1))
        return
      }
      if (k === 'escape' || (k === 'p' && this.modal === 'pause')) {
        e.preventDefault()
        this.back()
      }
      if (k === 'tab') {
        const list = [
          ...this.$('panel').querySelectorAll('button:not(:disabled),input,summary,details[open] a'),
        ]
        if (!list.length) return
        if (!e.shiftKey && node === list.at(-1)) {
          e.preventDefault()
          list[0].focus()
        }
        if (e.shiftKey && (node === list[0] || node === this.$('panel'))) {
          e.preventDefault()
          list.at(-1).focus()
        }
      }
      return
    }
    if (this.screen === 'home') {
      if (k === 'enter' && !node?.closest?.('button')) {
        e.preventDefault()
        this.saga.start()
      }
      return
    }
    if (
      (k === ' ' || k === 'enter') &&
      node?.tagName === 'BUTTON' &&
      node.matches(':focus-visible') &&
      k === 'enter'
    )
      return
    const movie = this.screen === 'theater'
    if (k === 'escape') {
      e.preventDefault()
      movie ? this.leaveFilm() : this.pause()
      return
    }
    if (this.saga.flying) {
      if (
        k === 'p' ||
        k === 'm' ||
        k === 'f' ||
        k === 'enter' ||
        (this.screen === 'flight' && this.saga.visor.key(k, e.repeat)) ||
        (this.screen === 'cut' && k === ' ')
      ) {
        e.preventDefault()
        if (e.repeat) return
        if (k === 'p') this.pause()
        if (k === 'm') this.flipAudio()
        if (k === 'f') this.fullscreen()
        if (k === 'enter' && this.screen === 'flight') this.saga.skipOpen()
        if ((k === 'enter' || k === ' ') && this.screen === 'cut') this.saga.endCut()
      }
      return
    }
    if (!(/^[1-5peqchmfr ]$/.test(k) || (movie && (k === 'arrowleft' || k === 'arrowright')))) return
    e.preventDefault()
    if (e.repeat) return
    if (k === 'm') this.flipAudio()
    else if (k === 'f') this.fullscreen()
    else if (movie) {
      if (k === 'h') this.clean(!this.$('theater').classList.contains('clean'))
      if (k === ' ' || k === 'p') this.toggleFilm()
      if (k === 'arrowleft' || k === 'arrowright') this.seek(this.playhead + (k === 'arrowright' ? 3 : -3))
    } else if (k === 'p') this.pause()
    else if (k === 'c') this.tracking()
    else if (k === 'e') meet(this)
    else if (k === 'q') this.act('sync')
    else if (k === ' ') this.act('echo')
    else if (k >= '1' && k <= '5') this.act(+k - 1)
  }
  tracking() {
    this.follow = !this.follow && !this.map && !this.reduced
    this.preferClose = this.follow
    this.notice(this.follow ? '已开启穿阵特写' : '使用全局指挥视角')
  }
  notice(text) {
    this.note = text
    this.noteUntil = latency() + 1.61
  }
  info(text) {
    const label = this.$('message')
    label.hidden = false
    label.textContent = text
    clearTimeout(this.noticeTimer)
    this.noticeTimer = setTimeout(() => {
      label.hidden = true
    }, 2150)
  }
  show(name) {
    if (this.screen === 'duel' && name !== 'duel') this.watch.leave()
    this.audio.silence()
    this.audio.resetScore()
    this.screen = name
    this.$('command').classList.remove('departure')
    delete this.bridge.dataset.interlude
    this.bridge.style.cursor = ''
    for (const screen of ['home', 'command', 'theater', 'flight', 'cut', 'port', 'duel']) {
      this.$(screen).hidden = screen !== name
      this.$(screen).inert = false
    }
    this.$('overlay').hidden = true
    this.modal = ''
    this.$('radio').hidden = this.$('entry').hidden = this.$('message').hidden = true
    this.$('fallback').hidden = !this.map || name !== 'home' || this.settings.white === true
    this.noteUntil = 0
    this.paused = false
    this.scrubbing = false
    this.last = latency()
    this.dirty = true
    this.settings.onState?.(name)
  }
  home() {
    this.saga.close()
    this.show('home')
    this.field?.hide()
    this.audio.pause(true)
    this.f = null
    this.u.aim?.set(0, 0)
    this.difficulty(this.hard)
  }
  starting() {
    this.audio.start()
    this.audio.pause(false)
    this.events = 0
    this.audio.tick = -1
    this.swoops = new Set()
    this.audio.cue('launch')
    this.audioOffset = this.audio.channels
    this.frames = 0
    this.frameSpan = 0
  }
  launch(seed, existing, story = false) {
    if (!story) this.saga.close()
    this.show('command')
    this.starting()
    const spec = { ...this.spec, hard: this.hard, seed: seed || this.spec.seed }
    this.f = existing || create(spec)
    this.inherited = !story && !!existing
    this.events = this.f.events.length
    this.history = null
    this.$('targets').hidden = true
    this.render(0)
  }
  act(key) {
    if (this.screen !== 'command' || this.modal || this.paused) return
    const f = this.f
    if (this.saga.window) return this.saga.pick(key)
    const msg = command(f, key)
    this.audio.start()
    if (msg) this.notice(msg)
    else this.noteUntil = 0
    this.sound()
    this.dirty = true
  }
  film(record, story = false) {
    if (!story) this.saga.close()
    this.viz?.hide()
    this.show('theater')
    this.starting()
    this.rate = 1
    this.$('speed').textContent = '1×'
    const spec = { ...this.spec, hard: this.hard }
    const r = record || pilot(spec, 'cinema')
    this.recorded = !!record
    this.history = record || null
    this.timeline = new Transport(r.spec, r.log, r.plan)
    this.f = this.timeline.f
    this.playhead = 0
    this.clean(false)
    this.filmButtons()
    this.render(0)
  }
  seek(t) {
    this.playhead = bounded(t, 0, 60)
    this.f = this.timeline.seek((this.playhead * this.timeline.f.schedule.duration) / 60)
    this.events = this.f.events.length
    this.dirty = true
    this.swoops.clear()
    this.ui.track(this.f)
  }
  filmButtons() {
    const b = this.$('toggleFilm')
    b.innerHTML = icon(this.paused ? 'resume' : 'pause')
    b.setAttribute('aria-label', this.paused ? '继续播放' : '暂停播放')
    this.$('take').textContent = this.f?.finished || this.f?.evacuating ? '重新指挥' : '接管舰队'
  }
  toggleFilm() {
    this.paused = !this.paused
    if (!this.paused && this.playhead >= 59.999) this.seek(0)
    if (!this.paused) this.audio.start()
    this.audio.pause(this.paused)
    this.filmButtons()
    this.clean(false)
  }
  clean(value) {
    this.$('theater').classList.toggle('clean', value)
    this.$('hide').setAttribute('aria-pressed', String(value))
  }
  leaveFilm() {
    if (this.saga.out) return this.saga.returnFromFilm()
    if (this.history) {
      this.f = this.history
      this.show('command')
      this.dialog('end')
      this.audio.pause(true)
    } else this.home()
  }
  take() {
    const f = this.f
    if (!f || f.evacuating || !f.left || f.round < 0) this.launch()
    else {
      const next = replay(f.spec, f.log, f.t, f.plan)
      this.hard = f.spec.hard
      this.launch(f.spec.seed, next)
      this.notice('已接管 · 从当前进度继续')
    }
  }

  pause() {
    if (this.screen === 'duel') return this.watch.pause()
    if (this.screen === 'port') return this.harbor.pause()
    if (this.modal) return
    if (this.saga.active && !this.saga.out) return this.saga.pause()
    if (this.screen !== 'command' || !this.f || this.f.finished) return
    this.paused = true
    this.dialog('pause')
    this.audio.pause(true)
  }
  back() {
    if (this.modal === 'end') return this.home()
    if (this.modal === 'manual' && this.previous === 'handover') return this.saga.prompt('handover')
    if (this.saga.isPrompt(this.modal) && this.modal !== 'restart') return
    if (this.modal !== 'pause' && this.saga.flying) return this.dialog('pause')
    if (this.modal !== 'pause' && this.modal !== 'dispatch' && this.screen === 'command')
      return this.dialog('pause')
    this.modal = ''
    this.$('overlay').hidden = true
    this.$(this.screen).inert = false
    this.paused = false
    this.dirty = true
    this.last = latency()
    if (this.screen !== 'home') {
      this.audio.start()
      this.audio.pause(false)
    }
  }
  action(key) {
    const [k, v] = key.split(':')
    switch (k) {
      case 'pair': {
        if (this.modal !== 'dispatch' || this.f.assignment || !this.f.units[+v] || this.f.plan?.early === +v)
          return
        if (this.paired.includes(+v)) this.paired = this.paired.filter(k => k !== +v)
        else this.paired = [...this.paired, +v].slice(-2)
        return this.dialog('dispatch')
      }
      case 'assign': {
        if (this.modal !== 'dispatch') return
        const msg = command(this.f, v)
        this.back()
        if (!msg) this.audio.cue('port-pass', 1, 1)
        this.notice(msg || '调度生效　·　' + assigned(v))
        return
      }
      case 'segment':
        if (v === 'duel' && this.watch.enabled) return this.watch.start()
        return v === 'port' ? this.harbor.start(undefined, true) : this.saga.test(v)
      case 'saga':
        return this.saga.handle(v)
      case 'dismiss':
        return this.back()
      case 'again':
        return this.launch(this.f.spec.seed)
      case 'other':
        return this.launch(crypto.getRandomValues(new Uint32Array(1))[0] || 1)
      case 'replay':
        return this.film(this.f)
      case 'home':
        return this.home()
      case 'manual':
      case 'settings':
        return this.dialog(k)
      case 'quality':
        this.quality = v
        save('quality', v)
        if (v === 'auto') this.liveLevel = this.initialLevel
        this.resize()
        return this.dialog('settings')
      case 'voice':
        this.audio.voiced = v === '1'
        if (!this.audio.voiced) this.audio.silence()
        save(this.voiceKey, v)
        return this.dialog('settings')
      case 'motion':
        this.u.reduced = this.reduced = v === '0'
        save('motion', v)
        if (this.reduced) this.follow = false
        this.dirty = true
        return this.dialog('settings')
      case 'begin':
        return this.launch()
    }
  }
  dialog(kind) {
    this.previous = this.modal
    this.modal = kind
    if (this.saga.posed) this.bridge.dataset.interlude = kind
    else delete this.bridge.dataset.interlude
    this.$('overlay').hidden = false
    this.$(this.screen).inert = true
    const d = this.f?.spec || { ...this.spec, hard: this.hard }
    const f = this.f
    const box = (code, text, css = 'ghost') =>
      '<button class="' + css + '" data-action="' + code + '">' + text + '</button>'
    const close =
      '<button class="flat sq dismiss" data-action="dismiss" aria-label="关闭">' + icon('cross') + '</button>'
    const heading = name => '<h2 id="dialogTitle">' + name + '</h2>'
    const block = (name, content) => '<h3>' + name + '</h3><p>' + content + '</p>'
    const choose = (title, name, list, selected) =>
      '<div class="row">' +
      title +
      '<div class="choices">' +
      list.map(([code, text]) => box(name + ':' + code, text, selected === code ? 'on' : '')).join('') +
      '</div></div>'
    const back =
      this.saga.active && kind === 'manual' && this.previous === 'handover'
        ? box('saga:handover', '返回', 'primary')
        : box(
            'dismiss',
            this.screen === 'command' || this.saga.flying || this.screen === 'duel' || this.screen === 'port'
              ? '返回暂停菜单'
              : '完成',
            'primary',
          )
    let html = close
    if (kind === 'dispatch') html += roster(this)
    else if (this.saga.isPrompt(kind) || (kind === 'pause' && this.saga.active)) {
      html = (kind === 'pause' ? close : '') + this.saga.message(kind)
    } else if (kind === 'chapters') {
      html += this.saga.message(kind)
    } else if (kind === 'pause') {
      html +=
        heading('指挥暂停') +
        '<p>第 ' +
        Math.max(1, f.round + 1) +
        ' / 12 波　·　生还 ' +
        format(f.left) +
        ' 艘</p>' +
        block(labels[d.mechanic], this.detail(d)) +
        '<div class="bottom">' +
        box('dismiss', '继续指挥', 'primary') +
        box('manual', '指挥手册') +
        box('settings', '偏好设置') +
        box('again', '重试本局') +
        box('home', '返回主界面', 'flat') +
        '</div>'
    } else if (kind === 'manual') {
      html +=
        heading(this.settings.white ? '白模指挥手册' : this.saga.supported ? '战役手册' : '指挥手册') +
        (this.saga.supported
          ? block(
              '接触艇驾驶',
              'WASD、方向键或在画面上拖动。白点是接触艇前方的投影。让白点留在青色光环中，三次校准可带入两次校时及一格回响。红色警示出现时先避让。',
            ) +
            (d.deep
              ? block(
                  '扫描与预撤',
                  '校准至少两处，飞近水滴时保持对准 1.2 秒。取得镜面样本，便能在第八波后的预撤窗口看见下一波的首个目标。点一队让其脱离，指令上限减一，也可保留全阵。',
                ) +
                block(
                  '光环速度',
                  '折返救援时松开推进，共速通过光环能带回更多船。送信时加速过环，争取更多时间。',
                )
              : '') +
            (d.pursuit && d.deep
              ? block(
                  '水滴折返',
                  '两条撤离线各有两次追击。红线出现后，上升或下降，保持到水滴飞过。指挥时每成功反制一次，就能带一枚幻影上艇，最多两枚。警报时按 Q 或点幻影，可以引开水滴。',
                )
              : '') +
            block(
              '撤离',
              '按住空格或推进键加速。光环补充能量，松开键也能恢复。至少通过三个接应点或接力点，在航道关闭前脱离。',
            )
          : '') +
        '<p>木星外轨，2,000 艘战舰遭遇水滴。撑过 12 波突袭，让至少 ' +
        format(target(d)) +
        ' 艘战舰脱离封锁。</p>' +
        block(
          '01　点击散阵　1 – 5',
          '点亮起的编队或按对应数字，提前 0.52 秒让开航道。命中前可再点撤回。每波恢复一条指令，第 5、9 波补满。',
        ) +
        block('02　' + labels[d.mechanic], this.detail(d)) +
        (d.logistics
          ? block(
              '舰桥调度　E',
              '航迹亮起后按 E，指挥暂停。每四波可花两格回响让两队结对、立即补充一条指令，或在战役中储备撤离幻影。结对持续到当前的四波结束。',
            )
          : '') +
        (d.harbor
          ? block(
              '回声港　1 – 3',
              '每站选门接人、送信或补能。选好后按空格可额外消耗电量和一个接头，捎上另一类载荷。未用掉的幻影可转成接头。也可选择自由巡航，拖动环顾。',
            )
          : '') +
        block(
          '03　智子干扰　Q',
          this.spec.counter
            ? '出现紫色信号后，可以立刻校时辨明目标。等中央白线进入青区再按 Q 或点中心，还能把一次突袭引向幻影。两种操作都消耗一次校时。'
            : '紫色标记混入了假航迹。等待变橙，或用校时提前辨明目标并短暂减速。战术演练有两次机会。战役由校准数和你的分流选择决定。',
        ) +
        block(
          '04　引力回响　空格',
          '每次成功避开积累一格。满四格释放回响，让水滴偏离本波剩余目标。尽量留给多次连击。',
        ) +
        '<details><summary>控制、创作与素材来源</summary><p>P 或 Esc 暂停，M 切换声音，F 全屏，C 切换穿阵特写。观战时按 H 隐藏或显示界面，空格暂停，左右方向键跳转。</p><p>Playfold · 基于《三体Ⅱ》的非官方互动演绎。引力回响、干扰规则及战役结果为游戏改编。Three.js 渲染，程序合成配乐与音效。中文通讯由 <a href="https://huggingface.co/hexgrad/Kokoro-82M" target="_blank" rel="noopener noreferrer">Kokoro-82M</a> 本地合成。</p><p><a href="https://svs.gsfc.nasa.gov/12021/" target="_blank" rel="noopener noreferrer">木星表面</a> NASA / Goddard Space Flight Center / STScI。<a href="https://svs.gsfc.nasa.gov/4851/" target="_blank" rel="noopener noreferrer">银河背景</a> NASA / Goddard Scientific Visualization Studio，ESA / Gaia / DPAC。</p></details>' +
        '<div class="bottom">' +
        back +
        '</div>'
    } else if (kind === 'settings') {
      html += heading('偏好设置')
      html +=
        '<div class="row"><label for="mixdown">主音量</label><input type="range" id="mixdown" min="0" max="1" step=".05" value="' +
        (this.audio.enabled ? this.audio.volume : 0) +
        '"></div>'
      if (this.saga.supported)
        html += choose(
          '中文通讯',
          'voice',
          [
            ['1', '配音'],
            ['0', '仅字幕'],
          ],
          this.audio.voiced ? '1' : '0',
        )
      if (!this.map)
        html += choose(
          '画质',
          'quality',
          [
            ['auto', '自动'],
            ['0', '流畅'],
            ['1', '均衡'],
            ['2', '精细'],
          ],
          this.quality,
        )
      html +=
        choose(
          '镜头动态',
          'motion',
          [
            ['1', '完整'],
            ['0', '减少'],
          ],
          this.reduced ? '0' : '1',
        ) +
        '<p>' +
        (this.map ? '当前使用 2D 战术视图。' : '自动画质会根据设备帧率调低分辨率。') +
        '减少动态可关闭近景切换和震屏，观战改为固定全景。</p><div class="bottom">' +
        back +
        '</div>'
    } else if (kind === 'end') {
      const won = victory(f),
        escaped = won ? '突围成功' : '未能突围'
      const perfect = f.results.filter(x => x.method === 'perfect').length
      const unique = f.results.filter(x => !x.loss && x.left && x.method !== 'echo').length
      const echos = f.log.filter(k => k.key === 'echo').length
      const best = saved(this.scoreKey(f))
      const advice = won
        ? f.left === 2000
          ? '整支舰队已经脱离封锁。'
          : '还可以再救下 ' + (2000 - f.left) + ' 艘战舰。'
        : '还差 ' +
          format(target(d) - f.left) +
          ' 艘。' +
          (echos < 2
            ? '多次突袭时试试引力回响。'
            : perfect < 4
              ? '试着在临界窗口下令。'
              : '把校时留给最后四波。')
      html +=
        '<div class="result">' +
        (this.inherited ? '中途接管' : d.hard ? '绝境' : '标准') +
        '　/　' +
        labels[d.mechanic] +
        '</div>' +
        heading(escaped) +
        '<div class="score"><span class="' +
        (won ? 'alive' : 'dead') +
        '">' +
        format(f.left) +
        '</span><small> / 2,000 艘</small></div>' +
        '<p>目标 ' +
        format(target(d)) +
        ' 艘' +
        (best ? '　·　整局最佳 ' + format(+best) + ' 艘' : '') +
        '</p>' +
        '<div class="statline"><div>成功散阵<b>' +
        unique +
        '</b></div><div>临界避让<b>' +
        perfect +
        '</b></div><div>引力回响<b>' +
        echos +
        '</b></div><div>最长连避<b>' +
        f.best +
        '</b></div></div>' +
        '<p>' +
        advice +
        '</p><div class="bottom horizontal">' +
        box('again', '重试本局', 'primary') +
        box('replay', icon('play') + '指挥回放') +
        '</div><div class="bottom horizontal">' +
        box('other', '换条航线', 'flat') +
        box('home', '返回主界面', 'flat') +
        '</div>'
    }
    const panel = this.$('panel')
    panel.innerHTML = html
    panel.scrollTop = 0
    panel.focus({ preventScroll: true })
  }
  detail(d) {
    return (
      DETAILS[d.mechanic].replace('1.25', String(precision(d))) +
      (d.mechanic === 'pulse' || d.mechanic === 'braid'
        ? '临界窗口为命中前 0.52 至 ' + precision(d) + ' 秒。'
        : '')
    )
  }
  scoreKey(f) {
    const d = f.spec
    return [d.mechanic, d.hard, d.tempo, d.goal, 'best'].join('-') + (d.counter ? '-counter' : '')
  }
  finish() {
    const f = this.f
    if (!this.saga.active && !this.inherited)
      save(this.scoreKey(f), Math.max(f.left, Number(saved(this.scoreKey(f)) || 0)))
    if (this.saga.active) this.saga.fought()
    else this.dialog('end')
    this.paused = true
    if (!this.inherited && !this.saga.preview)
      this.settings.onFinish?.({
        spec: f.spec,
        frames: this.frames,
        fps: this.frameSpan ? Math.round((10 * this.frames) / this.frameSpan) / 10 : 0,
        audio: this.audio.channels > this.audioOffset && this.audio.ctx?.state === 'running',
        renderer: this.settings.white ? '白模' : this.map ? '战术图' : 'WebGL 2',
        left: f.left,
        win: victory(f),
        manual: true,
      })
  }
  sound() {
    const f = this.f
    while (this.events < f.events.length) {
      const e = f.events[this.events++]
      if (f.t - e.t < 0.35) {
        this.audio.cue(e.type, e.group, e.type === 'end' ? +victory(f) : e.n)
        if (e.type === 'counter' && this.saga.active && this.screen === 'command')
          this.audio.speak('captured', 0, true)
      }
    }
    const next = upcoming(f)
    if (this.screen === 'command' && counterWindow(f)?.open && !this.swoops.has('counter' + f.round)) {
      this.swoops.add('counter' + f.round)
      this.audio.cue('crossing')
    }
    if (this.saga.active && this.screen === 'command' && active(f)) {
      if (obscured(f) && !this.swoops.has('fake')) {
        this.swoops.add('fake')
        this.audio.speak(counterWindow(f) ? 'phase' : 'warning')
      }
      if (f.round === f.schedule.waves.length - 1 && !this.swoops.has('last')) {
        this.swoops.add('last')
        this.audio.speak('last')
      }
    }
    if (active(f) && next.at - f.t < 0.64 && !this.swoops.has(next.at)) {
      this.swoops.add(next.at)
      this.audio.cue('sweep', next.group)
    }
  }
  frame() {
    if (this.dead) return
    try {
      const now = latency(),
        raw = now - this.last,
        dt = bounded(raw, 0, 0.125)
      this.last = now
      if (!document.hidden && this.bridge.clientWidth > 0) {
        if (!this.paused && !this.modal && !this.scrubbing && !this.lock) {
          if (this.screen === 'home') {
            this.time += dt
            if (!this.reduced) this.dirty = true
          } else if (this.screen === 'duel') {
            this.watch.tick(dt, raw)
            if (this.watch.animated) this.dirty = true
          } else if (this.screen === 'port') {
            this.harbor.tick(dt, raw)
            if (!this.reduced || this.harbor.mode === 'flying' || this.harbor.mode === 'cruise')
              this.dirty = true
          } else if (this.saga.flying) {
            this.saga.tick(dt)
            this.dirty = true
          } else {
            if (this.screen === 'theater') {
              this.playhead = Math.min(60, this.playhead + dt * this.rate)
              this.f = this.timeline.seek((this.playhead / 60) * this.timeline.f.schedule.duration)
              if (this.f.finished) {
                this.toggleFilm()
                this.filmButtons()
              } else if (this.f.evacuating && this.$('take').textContent === '接管舰队') this.filmButtons()
            } else {
              const scale = slowed(this.f) ? 0.43 : 1
              const to = this.f.t + dt * scale
              if (!this.saga.active || !this.saga.advance(to)) advance(this.f, to)
              this.frames++
              this.frameSpan += raw
            }
            this.sound()
            this.audio.update(this.f.t, this.f.round)
            this.dirty = true
          }
          this.adaptive(raw)
        }
        if (this.saga.posed && !this.reduced && !this.lock) {
          this.time += dt
          if (this.time - (this.stillStamp || 0) > 1 / 32) {
            this.dirty = true
            this.stillStamp = this.time
          }
        }
        if (this.dirty) this.render(dt)
        if (this.screen === 'command' && this.f?.finished && !this.modal) this.finish()
      }
    } catch (e) {
      this.failed(e)
      return
    }
    this.raf = requestAnimationFrame(() => this.frame())
  }
  adaptive(dt) {
    if (this.map || this.quality !== 'auto' || this.liveLevel === 0 || dt > 0.34 || dt < 0.003) return
    this.ns = (this.ns || 0) + 1
    this.budget = (this.budget || 0) + dt
    if (this.budget > 2.2) {
      if (this.ns / this.budget < (this.liveLevel === 2 ? 39 : 27)) {
        this.liveLevel--
        this.resize()
      }
      this.ns = 0
      this.budget = 0
    }
  }
  render(dt) {
    this.dirty = false
    if (this.screen === 'duel') return this.watch.draw()
    if (this.screen === 'port') return this.harbor.draw()
    if (this.saga.posed) return this.saga.still()
    if (this.screen === 'home') {
      this.u.title(this.time, dt)
      return
    }
    if (this.saga.flying) return this.saga.render()
    const watch = this.screen === 'theater'
    if (this.map) this.u.frame(this.f)
    else drive(this.field, this.f, watch, dt, this.follow)
    if (watch) this.ui.track(this.f)
    else {
      this.ui.update(this.f)
      markDispatch(this)
      const radio = this.$('radio')
      const line = this.noteUntil > latency() ? this.note : ''
      if (radio.hidden === !!line) radio.hidden = !line
      if (line && radio.textContent !== line) radio.textContent = line
    }
  }
}
