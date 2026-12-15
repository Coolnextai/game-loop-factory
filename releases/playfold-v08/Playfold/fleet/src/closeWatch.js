import speech from '../assets/radio.json' with { type: 'json' }
import { bounded } from './rules.ts'
import {
  canUpload,
  createDuel,
  stepDuel,
  readDuel,
  refit,
  CHAPTERS,
  REFITS,
  bonus,
  decodeEntry,
  HZ,
  recharge,
} from './duel.ts'
import { lessons, practice, opportunity, prompt as lessonPrompt, stepPractice } from './duelLesson.ts'
import { highlight, playFrom, filmRate } from './duelReel.ts'
import { beginBattle } from './saga.ts'
import { DuelScene } from './duelScene.js'
import { chart, instruments } from './duelHud.js'
import { icon } from './instruments.js'

const btn = (k, t, cls = '') => `<button type="button" class="${cls}" data-close="${k}">${t}</button>`
const keys = (k, t) => `<kbd>${k}</kbd><span>${t}</span>`
const seconds = ticks => (ticks / HZ).toFixed(2) + ' s'
const two = n => String(n).padStart(2, '0')
const calls = { zf_xiaobei: '观测席', zm_yunjian: '舰长', zm_yunyang: '通信席', zf_xiaoni: '失联舱' }
const cues = {
  surf: 'flight-scan',
  link: 'flight-ghost',
  fire: 'duel-fire',
  dry: 'port-miss',
  burst: 'duel-burst',
  break: 'duel-impact',
  hit: 'duel-impact',
  cut: 'phantom',
  save: 'port-pass',
  box: 'flight-scan',
  parry: 'duel-return',
  skim: 'duel-return',
  dodge: 'duel-dodge',
  ring: 'duel-guard',
  drop: 'duel-track',
  chain: 'duel-burst',
  ram: 'duel-impact',
}
const move = ['a', 'd', 'w', 's', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown']
const hold = ['j', 'f']
const copy = (node, txt) => {
  if (node.textContent !== txt) node.textContent = txt
}
const voice = k => 'h8' + k
const touchDevice = () => matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0
const easing = a => a * a * (3 - 2 * a)
const getLocal = key => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const setLocal = (key, value) => {
  try {
    localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

export class CloseWatch {
  constructor(app) {
    this.app = app
    this.enabled = !!app.spec.duel && !app.settings.white
    this.el = app.$('duel')
    if (!this.enabled) return
    this.pressed = new Set()
    this.touch = touchDevice()
    this.el.innerHTML = `
   <canvas id="dGlass" aria-hidden="true"></canvas>
   <div id="dFog"></div>
   <nav id="dTools">
    <button class="flat sq volume" aria-label="声音">${icon('sound')}</button>
    <button class="flat sq full" aria-label="全屏">${icon('expand')}</button>
    <button class="flat sq" data-close="inspect" id="dLook" title="检视舰体 · C" aria-label="检视舰体">${icon('calibrate')}</button>
    <button class="flat sq" data-close="pause" id="dPause" title="暂停 · P" aria-label="暂停">${icon('pause')}</button>
    <button class="flat sq" data-close="home" id="dHome" aria-label="回到主界面" title="回到主界面">${icon('enter')}</button>
   </nav>
   <div id="dPractice" hidden><span></span>${btn('untrain', '退出练习', 'flat')}</div>
   <div id="dInfo" hidden>
    <div class="d-line"><small id="dStage"></small><span id="dClock"></span></div>
    <b id="dTally"></b>
    <div id="dIntegrity"></div>
   </div>
   <div id="dStatus" hidden><b id="dLead"></b><span id="dHint"></span></div>
   <div id="dConsole" hidden>
    <div class="d-move">${keys('W A S D', '操舰')}</div>
    ${btn('pulse', keys('F', '脉冲'), 'd-press')}
    ${btn('guard', keys('Q', '回波'), 'd-press')}
    ${btn('dash', keys('空格', '侧闪'), 'd-press')}
    ${btn('relay', keys('E', '联动 0'), 'd-press d-relay')}
   </div>
   <div id="dStick" hidden><i></i></div>
   <div id="dSub" hidden><b></b><span></span></div>
   <div id="dPanel" hidden></div>
   <div id="dView" hidden><div><span>联合舰队　/　072</span><strong>归航号</strong></div><small>拖动旋转　·　滚轮缩放</small>${btn('back', '返回　C', 'ghost')}</div>
   <div id="dFilm" hidden><span>操舰回放</span>${btn('stop', '结束回放', 'ghost')}</div>`
    this.nodes = {}
    for (const node of this.el.querySelectorAll('[id]')) this.nodes[node.id.slice(1)] = node
    const n = this.nodes
    this.ctx = n.Glass.getContext('2d')
    app.on(app.$('toDuel'), 'click', () => this.start())
    app.on(window, 'keyup', e => this.pressed.delete(e.key.toLowerCase()))
    app.on(window, 'blur', () => {
      if (app.screen === 'duel') this.resetControls()
    })
    app.on(this.el, 'click', e => {
      if (app.screen !== 'duel') return
      const action = e.target.closest('[data-close]')?.dataset.close
      if (action && (!['dash', 'pulse', 'guard', 'relay'].includes(action) || e.detail === 0))
        this.act(action)
    })
    app.on(this.el, 'pointerdown', e => this.down(e))
    app.on(this.el, 'pointermove', e => this.move(e))
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) app.on(this.el, k, e => this.up(e))
    app.on(this.el, 'contextmenu', e => e.preventDefault())
    app.on(
      this.el,
      'wheel',
      e => {
        if (!this.inspect) return
        e.preventDefault()
        this.zoom = bounded(this.zoom * Math.exp(-e.deltaY * 0.0014), 0.6, 1.97)
        app.dirty = true
      },
      { passive: false },
    )
  }
  get animated() {
    return !this.app.reduced || this.mode === 'playing' || this.mode === 'replay' || this.pose !== this.goal
  }
  get playing() {
    return this.mode === 'playing' || this.mode === 'replay'
  }
  get poseKey() {
    return ['won', 'lost', 'refit', 'ready', 'paused'].includes(this.mode)
  }
  get slot() {
    const d = this.s.spec
    return ['pf-helm-8', this.app.settings.slot || 'local', d.seed, +d.hard, d.tempo].join(':')
  }
  get flat() {
    return this.app.map
  }
  release() {
    this.scene?.dispose()
    this.scene = null
    if (this.inspect) {
      this.inspect = false
      this.show(this.mode)
    }
  }
  leave() {
    this.resetControls()
    this.app.audio.silence()
    this.inspect = false
    this.saved = null
    this.clip = null
    this.replay = null
    this.release()
  }
  resetControls() {
    this.pressed.clear()
    this.aim = -1
    this.firePointer = null
    this.stick = null
    this.cueDash = this.cueGuard = this.cueRelay = this.cueFire = false
    this.drag = null
    this.pinch = null
    this.nodes.Stick.hidden = true
  }
  start(campaign = false, from) {
    const a = this.app
    if (!this.enabled) return
    if (!campaign) a.saga.close()
    a.field?.hide()
    a.viz?.hide()
    this.lesson = null
    this.campaign = campaign
    this.logs = []
    this.bestMark = 0
    this.newBest = false
    this.s = from || createDuel(campaign ? a.saga.m.spec : a.saga.settings)
    this.simple = !!this.s.spec.concise
    this.resetControls()
    this.clip = null
    this.replay = null
    this.saved = null
    this.inspect = false
    this.time = 0
    this.clock = 0
    this.slow = 0
    this.pose = 1
    this.goal = 1
    this.poseTime = 0
    this.frames = []
    this.since = 0
    this.openTime = 0
    this.newRadio()
    a.show('duel')
    this.el.classList.toggle('d-touch', this.touch)
    this.show(from ? 'refit' : 'ready')
    a.render(0)
    a.last = performance.now() * 0.001
  }
  newRadio() {
    this.queue = []
    this.sent = new Set()
    this.speaking = null
    this.nodes.Sub.hidden = true
    this.nextCall = 0
  }
  store() {
    if (!this.campaign) return
    const a = this.app,
      m = a.saga.m
    const recovered = readDuel(m.spec, this.s.record)
    if (!['refit', 'won'].includes(recovered.state)) return
    m.crossing = recovered
    m.memory.crossing = recovered.record
    beginBattle(m)
    a.saga.snapshot()
  }
  finish() {
    const a = this.app,
      m = a.saga.m
    if (!this.campaign || !m) return a.home()
    if (this.s.state === 'won') this.store()
    else if (m.crossing?.state !== 'won') {
      delete m.crossing
      delete m.memory.crossing
      beginBattle(m)
      a.saga.snapshot()
    }
    a.saga.resume()
  }
  show(mode) {
    const a = this.app,
      n = this.nodes,
      s = this.s
    this.mode = mode
    const view = !!this.inspect,
      run = this.playing && !view,
      play = mode === 'playing' && !view
    this.goal = run ? 0 : 1
    this.poseTime = 0
    this.lastPose = this.pose
    if (a.reduced || view || mode === 'paused') this.pose = view ? 1 : mode === 'paused' ? 0 : this.goal
    if (mode === 'paused') this.goal = 0
    this.el.dataset.state = view ? 'inspect' : mode
    n.View.hidden = !view
    n.Tools.hidden = view
    n.Panel.hidden = run || view
    n.Practice.hidden = !this.lesson || !play
    if (this.lesson && play) this.el.dataset.lesson = String(this.lesson.index)
    else delete this.el.dataset.lesson
    n.Info.hidden = !!this.lesson || !run || !!this.clip
    n.Status.hidden = !run || !!this.clip
    n.Console.hidden = !play
    n.Film.hidden = mode !== 'replay' || view
    n.Home.hidden = run
    n.Pause.hidden = !run
    n.Look.hidden = this.flat
    n.Fog.hidden = view
    if (view || mode === 'paused') n.Sub.hidden = true
    if (!run) this.resetControls()
    a.paused = mode === 'paused' && !view
    a.dirty = true
    if (view || run) return
    const head = (k, t) => `<div class="d-cap">${k}</div><h2>${t}</h2>`
    const row = (...items) => '<div class="d-row">' + items.join('') + '</div>'
    const main = (key, label) => btn(key, label + icon('double'), 'primary')
    const exit = this.campaign ? btn('skip', '直接接管舰队', 'flat') : btn('home', '返回主界面', 'flat')
    const look = this.flat ? '' : btn('inspect', '检视舰体', 'ghost')
    const base = `<span>${this.campaign ? '战役' : '单章'}　/　归航号</span>`
    const guide = `<div class="d-brief">
   <p>${keys(this.touch ? '拖动' : 'WASD', '操舰')}<em>靠近蓝圈，接回船员</em></p>
   <p>${keys(this.touch ? '按住' : 'F', '脉冲')}<em>击散橙色碎片带</em></p>
   <p>${keys(this.touch ? '点按' : 'Q', '回波')}<em>金色碎片近身时反弹</em></p>
   <p>${keys(this.touch ? '点按' : '空格', '侧闪')}<em>横闪避让，迎面借尾流</em></p>
   <p>${keys(this.touch ? '点按' : 'E', '联动')}<em>双线破障或远传航迹</em></p></div>`
    let body = ''
    if (mode === 'trained') {
      body =
        head('归航号　/　操舰练习', '准备就绪') +
        '<p class="d-desc">金色碎片可反弹，水滴只能避让。实战中需要自己操舰，把船开进蓝圈，救回至少三舱。</p>' +
        row(main('begin', '进入交锋'), btn('train', '再练一次', 'ghost')) +
        row(btn('untrain', '返回简报', 'flat'))
    } else if (mode === 'log') {
      body =
        head('归航号　/　本次收听', '通讯记录') +
        '<div class="d-log">' +
        this.logs
          .map(({ id, stage }, index) => {
            const [who, line] = speech[id]
            return btn(
              'listen' + index,
              `<small>${two(stage + 1)}　${calls[who]}</small><span>${line}</span><i aria-hidden="true">▷</i>`,
              'd-take',
            )
          })
          .join('') +
        '</div>' +
        row(btn('logback', '返回结算', 'ghost'))
    } else if (mode === 'ready' || mode === 'paused') {
      const paused = mode === 'paused'
      const saved = !paused && !this.campaign && this.loadLast()
      body =
        head(paused ? '操舰暂停' : base, paused ? CHAPTERS[s.stage] : '近舰交锋') +
        '<p class="d-desc">' +
        (paused
          ? '完美回波和极限侧闪能蓄能，转场保留一格会自动修复。看见「借尾流」时松开方向控制并侧闪，按住脉冲破障，松开脉冲截获航迹。按 H 切换精简提示。'
          : '穿过三段舰阵，至少接回三个救生舱。水滴无法反弹。') +
        '</p>' +
        guide +
        row(
          main(paused ? 'resume' : 'begin', paused ? '继续操舰' : '进入交锋'),
          paused ? btn('retry', '重新开始', 'ghost') : look,
        ) +
        row(
          paused ? '' : btn('train', '操舰练习', 'flat'),
          saved ? btn('last', '上次回放', 'flat') : '',
          exit,
        )
    } else if (mode === 'refit') {
      body =
        head(two(s.stage + 1) + '　/　' + CHAPTERS[s.stage], '转移供能') +
        `<p class="d-desc">接回 ${s.done} 舱　·　航迹 ${s.boxes} 份　·　船体 ${s.hull} 格${s.drops.some(e => e.kind === 'repair') ? '（已自修 +1）' : ''}</p>` +
        `<div class="d-options">${REFITS.map(([title, tip], i) => (s.upgrades.includes(i) ? '' : btn('up' + i, `<kbd>${i + 1}</kbd><span>${title}<small>${tip}</small></span>${icon('double')}`, 'd-refit'))).join('')}</div>` +
        '<p class="d-desc d-next">' +
        (s.stage === 0
          ? '水滴会直角折返。沿线迎向它侧闪，按住脉冲可借尾流破障，松开则截获航迹。'
          : '最后一段，碎片带会互相补充。集中清空一侧，注意外扩的冲击环。') +
        '</p>'
    } else {
      const win = mode === 'won',
        b = bonus(s),
        title = !win
          ? s.hull
            ? '错过接驳'
            : '舰桥失联'
          : s.done === 6
            ? s.boxes === 3
              ? '无人掉队'
              : '最后一盏灯'
            : '航道重开'
      const line = !win
        ? s.hull
          ? '至少接回三舱才可撤离。清空碎片带后靠近蓝圈。'
          : s.pierces
            ? '水滴无法反弹。看到折线后，移出航迹或等它贴近再侧闪。'
            : '金色碎片靠近时按回波，反弹能击散阻碍并消除过热。'
        : (this.campaign ? '带入舰队指挥' : '战役中可换取') + '　回响 +' + b.rescue + '　校时 +' + b.track
      const clock =
        win && s.fullAt
          ? `<p class="d-record">全收集　${seconds(s.fullAt)}　${this.newBest ? '本机新纪录' : this.bestMark ? '最佳 ' + seconds(this.bestMark) : ''}</p>`
          : ''
      body =
        head(base, title) +
        `<div class="d-score"><span>接回 <b>${s.done}</b> / 6 舱</span><span>航迹 <b>${s.boxes}</b> / 3</span></div>
       <p class="d-count">回波 ${s.parries}　·　侧闪 ${s.perfect}　·　借尾流 ${s.slips}　·　船体 ${s.hull}</p>${clock}<p class="d-desc">${line}</p>` +
        row(
          this.campaign && win ? main('skip', '接管舰队') : main('retry', '再次出航'),
          btn('highlight', '高光回看', 'ghost'),
        ) +
        row(
          btn('watch', '全程回放', 'flat'),
          this.logs.length ? btn('log', '通讯记录', 'flat') : '',
          this.campaign && win ? btn('retry', '重新挑战', 'flat') : exit,
        )
    }
    n.Panel.innerHTML = body
    n.Panel.scrollTop = 0
  }
  loadLast() {
    if (this.previous?.key === this.slot) return this.previous.data
    const val = getLocal(this.slot)
    if (!val || val.length > 180000) return null
    try {
      const data = JSON.parse(val),
        s = readDuel(this.s.spec, data)
      if (!['won', 'lost'].includes(s.state)) return null
      this.previous = { key: this.slot, data }
      return data
    } catch {
      return null
    }
  }
  enterPractice(index = 0, tries = 0) {
    this.lesson = practice(this.s.spec, index, tries)
    this.s = this.lesson.s
    this.app.audio.silence()
    this.begin()
  }
  closePractice(finished = false) {
    this.lesson = null
    this.s = createDuel(this.s.spec)
    this.resetControls()
    this.newRadio()
    this.app.audio.pause(true)
    this.show(finished ? 'trained' : 'ready')
  }
  advancePractice(dt) {
    const l = this.lesson,
      a = this.app
    const slow = l.index < 2 && opportunity(l)
    this.dt += dt * HZ * (slow ? (l.tries ? 0.09 : 0.19) : 1)
    while (this.dt >= 1) {
      this.dt--
      const result = stepPractice(l, this.input())
      for (const e of this.s.drops) if (e.at === this.s.tick && cues[e.kind]) a.audio.cue(cues[e.kind], 1, 1)
      if (result === 'again') return this.enterPractice(l.index, l.tries + 1)
      if (result === 'next') return this.enterPractice(l.index + 1)
      if (result === 'done') return this.closePractice(true)
    }
  }
  begin() {
    const a = this.app
    this.resetControls()
    this.slow = 0
    this.dt = 0
    this.time = 0
    const carryOver = !this.replay && this.s.stage > 0 && this.speaking && this.mode === 'refit'
    if (!carryOver) this.newRadio()
    else {
      this.queue = this.queue.filter(t => ['h8eyes', 'h8hand', 'h8reply'].includes(t.id))
      this.sent.clear()
    }
    a.starting()
    this.show(this.replay ? 'replay' : 'playing')
    this.frameZero = true
    if (this.lesson) {
      a.last = performance.now() * 0.001
      return
    }
    if (this.replay) {
      this.index = 0
      this.lastInput = null
      copy(this.nodes.Film.children[0], this.clip ? '高光 · ' + this.clip.label : '操舰回放')
      if (this.clip) {
        a.last = performance.now() * 0.001
        return
      }
    }
    if (this.s.stage === 0) {
      if (this.campaign) this.say('back', 7)
      else this.say('line', 7)
    } else if (this.s.stage === 1) {
      if (!this.s.done) {
        this.say('ghost', 6)
      } else if (this.s.boxes) this.say('fleet', 8)
      else {
        this.say('again', 6)
        this.say('track', 9)
      }
    } else {
      this.say('sick', 6)
      this.say(this.s.done >= 3 ? 'name' : this.s.lost >= 2 ? 'left' : 'quiet', 9)
    }
    this.talk()
    a.last = performance.now() * 0.001
  }
  playTape(data, focus = false) {
    if (!data) return
    this.saved = { s: this.s, mode: this.mode }
    this.replay = data
    this.clip = focus ? highlight(this.s.spec, data) : null
    const at = this.clip && playFrom(this.s.spec, data, this.clip)
    this.s = at ? at.s : createDuel(this.s.spec)
    this.app.audio.silence()
    this.begin()
    if (at) {
      this.index = at.index
      this.lastInput = at.input
      this.pose = this.lastPose = this.goal = 0
      this.time = this.s.tick / HZ
    }
  }
  stopTape() {
    if (!this.saved) return
    this.s = this.saved.s
    const mode = this.saved.mode
    this.saved = null
    this.clip = null
    this.replay = null
    this.newRadio()
    this.app.audio.pause(true)
    this.show(mode)
  }
  act(k) {
    const a = this.app,
      n = this.nodes
    if (this.inspect) {
      if (k === 'back' || k === 'inspect') {
        this.inspect = false
        this.show(this.mode)
        if (this.playing) {
          this.pose = 0
          this.lastPose = 0
          this.resumeAudio()
        }
      }
      return
    }
    if (k === 'train' && ['ready', 'trained'].includes(this.mode)) return this.enterPractice()
    if (k === 'untrain') return this.closePractice()
    if (k === 'log' && ['won', 'lost'].includes(this.mode)) {
      this.beforeLog = this.mode
      this.hearing = null
      a.audio.silence()
      n.Sub.hidden = true
      return this.show('log')
    }
    if (this.mode === 'log' && k === 'logback') {
      a.audio.silence()
      this.speaking = null
      this.nextCall = 0
      this.show(this.beforeLog)
      this.talk()
      return
    }
    if (this.mode === 'log' && k.startsWith('listen')) {
      const entry = this.logs[Number(k.slice(6))]
      if (!entry) return
      if (!a.audio.enabled || !a.audio.voiced) {
        a.info('请先在设置中开启声音和中文通讯')
        return
      }
      a.audio.start()
      a.audio.pause(false)
      a.audio.silence()
      for (const el of n.Panel.querySelectorAll('.d-take')) el.removeAttribute('aria-current')
      if (this.hearing?.key === k) {
        this.hearing = null
        return
      }
      a.audio.speak(entry.id, 0, true)
      const el = n.Panel.querySelector('[data-close="' + k + '"]')
      el.setAttribute('aria-current', 'true')
      this.hearing = { key: k, el, until: this.clock + speech[entry.id][2] }
      return
    }
    if (k === 'home') return a.home()
    if (k === 'stop') return this.stopTape()
    if (k === 'skip') return this.finish()
    if (k === 'pause') return this.pause()
    if (k === 'inspect' && !this.flat) {
      this.angle = -0.28
      this.pitch = 0.48
      this.zoom = 1
      this.inspect = true
      a.audio.pause(true)
      this.show(this.mode)
      n.View.querySelector('small').textContent = this.touch
        ? '拖动旋转　·　双指缩放'
        : '拖动旋转　·　滚轮缩放'
      return
    }
    if (k === 'highlight') return this.playTape(this.s.record, true)
    if (k === 'watch') return this.playTape(this.s.record)
    if (k === 'last') return this.playTape(this.loadLast())
    if (k === 'retry') {
      if (this.lesson) return this.enterPractice()
      this.logs = []
      this.bestMark = 0
      this.newBest = false
      this.s = createDuel(this.s.spec)
      this.since = 0
      this.frames = []
      this.clip = null
      this.replay = null
      this.saved = null
      return this.begin()
    }
    if (k === 'resume') {
      this.show(this.replay ? 'replay' : 'playing')
      this.pose = this.lastPose = 0
      this.resumeAudio()
      return
    }
    if (k === 'begin' && ['ready', 'trained'].includes(this.mode)) return this.begin()
    if (k.startsWith('up') && this.mode === 'refit' && refit(this.s, +k[2])) return this.begin()
    if (this.mode === 'playing') {
      if (k === 'guard') this.cueGuard = true
      if (k === 'relay') this.cueRelay = true
      if (k === 'dash') this.cueDash = true
      if (k === 'pulse') this.cueFire = true
    }
  }
  resumeAudio() {
    const a = this.app
    a.audio.start()
    a.audio.pause(false)
    a.last = performance.now() * 0.001
    if (this.speaking) {
      const { id, at } = this.speaking
      if (this.clock - at < speech[id][2]) {
        a.audio.speak(id, this.clock - at, true)
        this.nodes.Sub.hidden = false
      }
    }
  }
  pause() {
    if (this.inspect) {
      this.inspect = false
      this.show(this.mode)
    }
    if (!this.playing) return
    this.app.audio.pause(true)
    this.show('paused')
  }
  key(e) {
    const k = e.key.toLowerCase()
    if (k === 'tab') return
    if ((k === ' ' || k === 'enter') && e.composedPath()[0]?.matches('button:focus-visible') && !this.playing)
      return
    if (
      ![
        ...move,
        ...hold,
        'e',
        'q',
        'k',
        'shift',
        ' ',
        'p',
        'c',
        'escape',
        'enter',
        '1',
        '2',
        '3',
        'r',
        'm',
        'h',
      ].includes(k)
    )
      return
    e.preventDefault()
    if (e.repeat) return
    if (k === 'm') return this.app.flipAudio()
    if (k === 'h' && !this.lesson) {
      this.simple = !this.simple
      this.app.dirty = true
      return
    }
    if (k === 'c') return this.act('inspect')
    if (this.inspect) {
      if (k === 'escape') this.act('back')
      return
    }
    if (k === 'escape' || k === 'p') {
      if (this.mode === 'log') return this.act('logback')
      if (k === 'escape' && (this.lesson || this.mode === 'trained')) return this.closePractice()
      if (this.mode === 'paused') return this.act('resume')
      if (this.playing) return this.pause()
      if (k === 'escape') this.act('home')
      return
    }
    if (this.mode === 'refit' && '123'.includes(k)) return this.act('up' + (+k - 1))
    if (k === 'r' && ['won', 'lost', 'paused'].includes(this.mode)) return this.act('retry')
    if (k === 'enter' || (k === ' ' && !this.playing)) {
      if (this.mode === 'paused') this.act('resume')
      else if (['ready', 'trained'].includes(this.mode)) this.act('begin')
      else if (['lost', 'won'].includes(this.mode))
        this.act(this.mode === 'won' && this.campaign ? 'skip' : 'retry')
      return
    }
    if (this.mode !== 'playing') return
    this.pressed.add(k)
    if (k === 'e') this.cueRelay = true
    if (k === 'q' || k === 'k') this.cueGuard = true
    if (k === ' ' || k === 'shift') this.cueDash = true
    if (hold.includes(k)) this.cueFire = true
  }
  down(e) {
    if (this.app.screen !== 'duel') return
    const b = e.target.closest('button'),
      id = e.pointerId
    if (b && !['pulse', 'guard', 'dash', 'relay'].includes(b.dataset.close)) return
    if (this.inspect) {
      e.preventDefault()
      this.el.setPointerCapture(id)
      if (this.drag && this.drag.id !== id) {
        this.pinch = {
          id,
          d: Math.hypot(this.drag.x - e.clientX, this.drag.y - e.clientY) || 1,
          z: this.zoom,
        }
        return
      }
      this.drag = { id, x: e.clientX, y: e.clientY }
      return
    }
    if (this.mode !== 'playing') return
    e.preventDefault()
    if (e.pointerType === 'touch' && !this.touch) {
      this.touch = true
      this.el.classList.add('d-touch')
    }
    if (b && b.dataset.close !== 'pulse') {
      this.act(b.dataset.close)
      return
    }
    this.el.setPointerCapture(id)
    const rc = this.el.getBoundingClientRect(),
      x = e.clientX - rc.left,
      y = e.clientY - rc.top
    if (!b && (e.pointerType === 'touch' || e.pointerType === 'pen')) {
      this.stick = { id, x: e.clientX, y: e.clientY, u: 0, v: 0 }
      const el = this.nodes.Stick
      el.hidden = false
      el.style.left = x + 'px'
      el.style.top = y + 'px'
      el.firstElementChild.style.transform = 'none'
    } else if (e.button === 2) {
      this.cueGuard = true
    } else {
      this.firePointer = id
      this.cueFire = true
      this.aim = -1
      if (!b) this.target(x, y)
    }
  }
  target(x, y) {
    let best = Infinity
    this.hud?.ally.forEach((p, i) => {
      const d = Math.hypot(p.x - x, p.y - y)
      if (d < best && this.s.foes[i].seal) {
        best = d
        this.aim = i
      }
    })
  }
  move(e) {
    const d = this.drag,
      p = this.pinch,
      id = e.pointerId
    if (d && this.inspect) {
      if (p && p.id === id) {
        this.zoom = bounded((p.z * Math.hypot(d.x - e.clientX, d.y - e.clientY)) / p.d, 0.6, 1.97)
      } else if (d.id === id) {
        if (!p) {
          this.angle -= (e.clientX - d.x) * 0.008
          this.pitch = bounded(this.pitch + (e.clientY - d.y) * 0.006, -1.16, 1.46)
        }
        d.x = e.clientX
        d.y = e.clientY
      }
      this.app.dirty = true
      return
    }
    if (this.stick?.id === id) {
      const dx = e.clientX - this.stick.x,
        dy = e.clientY - this.stick.y,
        m = Math.max(35, Math.hypot(dx, dy))
      this.stick.u = dx / m
      this.stick.v = -dy / m
      this.nodes.Stick.firstElementChild.style.transform = `translate(${(dx / m) * 33}px,${(dy / m) * 33}px)`
    } else if (this.firePointer === id && e.pointerType === 'mouse' && this.aim !== -1) {
      const rc = this.el.getBoundingClientRect()
      this.target(e.clientX - rc.left, e.clientY - rc.top)
    }
  }
  up(e) {
    const i = e.pointerId
    if (this.drag?.id === i) {
      this.drag = null
      this.pinch = null
    }
    if (this.pinch?.id === i) this.pinch = null
    if (this.firePointer === i) {
      this.firePointer = null
      this.aim = -1
    }
    if (this.stick?.id === i) {
      this.stick = null
      this.nodes.Stick.hidden = true
    }
  }
  input() {
    if (this.replay) {
      const entry = this.replay.legs[this.s.stage].actions[this.index]
      if (entry && entry[0] === this.s.tick) {
        this.lastInput = decodeEntry(entry)
        this.index++
      }
      return this.lastInput || { x: 0, y: 0, pulse: false }
    }
    const down = (...names) => +names.some(k => this.pressed.has(k))
    const x = this.stick?.u ?? down('d', 'arrowright') - down('a', 'arrowleft'),
      y = this.stick?.v ?? down('w', 'arrowup') - down('s', 'arrowdown')
    const control = {
      x,
      y,
      pulse: this.cueFire || this.firePointer != null || !!down(...hold),
      guard: this.cueGuard,
      dash: this.cueDash,
      relay: this.cueRelay,
      aim: this.aim,
    }
    this.cueDash = this.cueGuard = this.cueRelay = this.cueFire = false
    return control
  }
  say(name, ttl = 3.7, urgent = false) {
    if (this.sent.has(name) || !speech[voice(name)]) return
    this.sent.add(name)
    const item = { id: voice(name), ttl: this.clock + ttl }
    if (urgent) this.queue.unshift(item)
    else this.queue.push(item)
  }
  talk() {
    const n = this.nodes,
      s = this.s
    if (this.mode === 'log') {
      if (this.hearing && this.clock >= this.hearing.until) {
        this.hearing.el.removeAttribute('aria-current')
        this.hearing = null
      }
      return
    }
    if (this.speaking && this.clock >= this.speaking.until) {
      this.speaking = null
      n.Sub.hidden = true
    }
    if (this.inspect || this.mode === 'paused' || this.clock < this.nextCall) return
    while (this.queue.length && this.queue[0].ttl < this.clock) this.queue.shift()
    if (!this.queue.length) return
    const id = this.queue.shift().id,
      [v, line, span] = speech[id]
    this.speaking = { id, at: this.clock, until: this.clock + span + 0.08 }
    this.nextCall = this.clock + span + 0.25
    this.app.audio.speak(id, 0, true)
    n.Sub.hidden = false
    copy(n.Sub.children[0], calls[v])
    copy(n.Sub.children[1], line)
    if (!this.replay) this.logs.push({ id, stage: s.stage })
    if (id === 'h8back') this.say('window', 7, true)
    if (id === 'h8line') this.say('turn', 7, true)
    if (id === 'h8fleet') this.say('gone', 7, true)
    if (id === 'h8range') this.say('eyes', 7, true)
    if (id === 'h8noecho') this.say('reply', 7, true)
    if (id === 'h8helm') this.say('hand', 7, true)
    if (id === 'h8name') this.say('answer', 7, true)
    if (id === 'h8ghost') this.say('fade', 6, true)
    if (id === 'h8all') this.say('alone', 7, true)
    if (id === 'h8alone' && s.boxes === 3) this.say('record', 7, true)
    if (id === 'h8record') this.say('black', 7, true)
    if (id === 'h8truth' && s.state === 'won') this.say('end', 6, true)
  }
  follow(e) {
    const a = this.app,
      s = this.s
    if (cues[e.kind]) a.audio.cue(cues[e.kind], e.x < -5 ? 0 : e.x > 5 ? 2 : 1, s.stage)
    if (this.clip) return
    if (!a.reduced && !s.spec.realTime) {
      if (e.kind === 'break') this.slow = 0.147
      if (e.kind === 'parry' || e.kind === 'skim' || e.kind === 'surf') this.slow = 0.216
      if (e.kind === 'hit') this.slow = 0.099
    }
    switch (e.kind) {
      case 'surf':
        if (e.value === 1) this.say('split', 4)
        break
      case 'link':
        this.say('team', 3.4)
        break
      case 'break':
        this.say(s.stage === 0 ? 'break' : s.done < 3 ? 'other' : 'wake', 4)
        break
      case 'save':
        this.say(
          s.done === 1 ? 'save' : s.done === 2 ? 'find' : s.foes.every(f => f.crew) ? 'save' : 'half',
          4,
        )
        break
      case 'drop':
        this.say(s.stage === 0 ? 'veil' : s.stage === 1 ? 'flare' : 'ice', 2.74)
        break
      case 'hit':
        this.say(s.hull < 3 ? 'brace' : 'salvo', 3, s.hull < 3)
        break
      case 'box':
        this.say(s.boxes === 1 ? 'box' : 'keep', 4)
        break
    }
  }
  outcome() {
    const s = this.s,
      a = this.app
    if (this.replay) {
      if (s.state === 'refit') {
        refit(s, this.replay.legs[s.stage].refit)
        this.begin()
      } else this.stopTape()
      return
    }
    if (this.campaign && ['won', 'refit'].includes(s.state)) this.store()
    if (s.state !== 'refit') {
      const tape = s.record
      this.previous = { key: this.slot, data: tape }
      setLocal(this.slot, JSON.stringify(tape))
      if (s.state === 'won' && s.fullAt) {
        // Count fixed simulation ticks, never waiting time, menu time or slow-motion.
        const key = this.slot + ':fast'
        let best = 0
        const old = getLocal(key)
        if (old && old.length < 180000)
          try {
            const b = readDuel(s.spec, JSON.parse(old))
            if (b.state === 'won') best = b.fullAt
          } catch {}
        this.newBest = (!best || s.fullAt < best) && setLocal(key, JSON.stringify(tape))
        this.bestMark = this.newBest ? s.fullAt : best
      }
      if (a.settings.onDuel && this.frames.length) {
        const f = [...this.frames].sort((x, y) => x - y)
        a.settings.onDuel({
          spec: s.spec,
          tape,
          frames: f.length,
          seconds: this.since,
          p95ms: f[Math.ceil(f.length * 0.95) - 1],
          over50: f.filter(x => x > 50).length,
          renderer: a.map ? '2D' : '3D',
          audio: !!a.audio.ctx && a.audio.enabled && a.audio.voiced,
        })
      }
    }
    this.queue = []
    if (s.state === 'won') this.say(s.done === 6 ? 'all' : s.boxes ? 'truth' : 'listen', 11, true)
    else if (s.state === 'lost') {
      this.say(s.hull ? 'late' : 'lost', 9, true)
      this.say(s.hull ? 'wait' : 'warn', 13)
    } else {
      const line = s.foes.some(f => !f.crew)
        ? s.done
          ? 'noecho'
          : 'miss'
        : s.stage === 0
          ? s.slips
            ? 'range'
            : 'other'
          : s.done === 4
            ? 'helm'
            : 'listen'
      this.say(line, 8, true)
    }
    this.show(s.state)
    a.audio.cue(s.state === 'lost' ? 'phantom' : 'port-dock', 1, s.state === 'won' ? 1 : 0)
    this.talk()
  }
  tick(dt, raw) {
    this.time += dt
    this.poseTime += dt
    const amount = bounded(this.poseTime / (this.playing ? 0.78 : 0.57))
    this.pose = this.app.reduced ? this.goal : this.lastPose + (this.goal - this.lastPose) * easing(amount)
    if (this.inspect) return
    this.clock += dt
    this.talk()
    if (!this.playing || this.pose > 0.03) return
    const s = this.s,
      a = this.app
    if (this.lesson) return this.advancePractice(dt)
    if (!this.clip && s.tick === 0 && s.stage === 0) this.say('lock', 11)
    if (this.frameZero) this.frameZero = false
    else if (!this.replay && raw > 0) {
      this.frames.push(raw * 1000)
      this.since += raw
    }
    const slow = this.slow > 0
    this.slow = Math.max(0, this.slow - dt)
    const speed = this.clip && !a.reduced && !s.spec.realTime ? filmRate(this.clip, s.tick) : slow ? 0.32 : 1
    this.dt += dt * speed * HZ
    while (this.dt >= 1 && s.state === 'playing') {
      this.dt--
      stepDuel(s, this.input())
      for (const e of s.drops) if (e.at === s.tick) this.follow(e)
      if (this.clip && s.tick >= this.clip.out) return this.stopTape()
    }
    a.audio.update(s.tick / HZ, s.stage * 4 + 2)
    if (s.state !== 'playing') this.outcome()
  }
  draw() {
    const { s, nodes: n, app: a, pose } = this
    const u = a.u,
      w = u.width,
      h = u.height
    if (!w || !h) return
    const canvas = n.Glass,
      dpr = Math.min(2, devicePixelRatio || 1)
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    let at
    if (a.map) at = chart(u, s, this.time, pose)
    else {
      if (!this.scene) this.scene = new DuelScene(u, s.seed)
      this.scene.draw(s, this.time, {
        pose,
        clip: this.clip && !this.inspect && this.playing && !a.reduced ? this.clip : null,
        inspect: this.inspect,
        angle: this.angle,
        pitch: this.pitch,
        zoom: this.zoom,
        reduced: a.reduced,
        paused: a.paused,
        on: this.playing,
      })
      at = (x, y, z) => this.scene.at(x, y, z)
    }
    if (!this.playing || this.inspect || pose > 0.63 || (this.clip && !a.map)) {
      this.ctx.clearRect(0, 0, w, h)
      return
    }
    const simple = this.simple && !this.lesson
    n.Console.hidden = this.mode !== 'playing' || (simple && !this.touch)
    const d = (this.hud = instruments(this.ctx, s, w, h, at, 1 - pose, this.touch, this.replay, simple))
    const remaining = s.remaining / HZ
    copy(n.Stage, two(s.stage + 1) + '　' + CHAPTERS[s.stage])
    copy(n.Clock, two(Math.floor(remaining)) + '.' + (Math.floor(remaining * 10) % 10) + ' s')
    copy(n.Tally, '接回 ' + s.done + ' / 6　航迹 ' + s.boxes + ' / 3')
    const hp = s.spec.hard ? 5 : 7
    if (n.Integrity.dataset.hp !== String(s.hull)) {
      n.Integrity.dataset.hp = s.hull
      n.Integrity.innerHTML = '<i></i>'.repeat(s.hull) + '<i class="empty"></i>'.repeat(hp - s.hull)
    }
    const blue = s.foes.some(f => !f.crew && !f.seal),
      all = s.foes.every(f => f.crew)
    const joining = s.charge > 0 && !s.link && canUpload(s)
    const task =
      d.warning ||
      (joining
        ? this.touch
          ? '联动远传航迹'
          : 'E  远传航迹'
        : blue
          ? '靠近蓝圈，接回船员'
          : all
            ? s.core.got
              ? '准备转移'
              : s.core.ready
                ? '驶向金色航迹'
                : '保持机动，等待水滴掠过'
            : '击散橙色碎片带')
    copy(n.Lead, simple ? d.warning : task)
    n.Status.classList.toggle('d-hot', d.danger)
    const tip = d.warning.includes('水滴接近')
      ? this.touch
        ? '松开摇杆，等提示借尾流'
        : '松开方向键，等提示借尾流'
      : d.warning.includes('借尾流')
        ? '按住脉冲破障，松开截获航迹'
        : s.alert
          ? '脉冲过热　·　回波命中可立刻冷却'
          : d.warning
            ? ''
            : joining
              ? '消耗 1 格蓄能'
              : s.charge && !all && !blue
                ? this.touch
                  ? '联动可同时击散两侧碎片'
                  : 'E 联动破障　·　保留蓄能可自修'
                : blue
                  ? '在圈内停留片刻'
                  : all
                    ? ''
                    : '按住' +
                      (this.touch ? '脉冲' : ' F ') +
                      '持续发射' +
                      (s.stage === 2 ? '　·　集中清空一侧' : '')
    copy(n.Hint, simple ? '' : tip)
    if (this.lesson) {
      const l = this.lesson,
        [lead, hint] = lessonPrompt(l, this.touch)
      copy(n.Practice.children[0], two(l.index + 1) + ' / 03　' + lessons[l.index])
      copy(n.Lead, lead)
      copy(n.Hint, hint)
      n.Status.classList.toggle('d-hot', opportunity(l))
    }
    if (this.mode === 'playing') {
      const call = n.Console.children[4]
      copy(call.children[1], (joining ? '远传 ' : '联动 ') + s.charge)
      call.classList.toggle('d-armed', s.charge > 0 && !s.link && (!all || joining))
      const cd = [
        s.alert / 80,
        s.guard / 98,
        s.dash / recharge(s),
        s.charge && (!all || joining) ? s.link / 51 : 1,
      ]
      for (let i = 0; i < 4; i++) {
        const key = n.Console.children[i + 1]
        key.classList.toggle('d-cool', cd[i] > 0)
        key.style.setProperty('--ready', (1 - cd[i]) * 100 + '%')
      }
    }
  }
}
