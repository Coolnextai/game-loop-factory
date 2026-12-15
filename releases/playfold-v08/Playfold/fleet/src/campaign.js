import { alternate, NAMES, create, replay, labels, DETAILS, mechanicOf, target, victory } from './rules.ts'
import {
  ghostsEarned,
  chapterNames,
  createMission,
  beginBattle,
  planFrom,
  restore,
  report,
  forkTime,
  windowTime,
  towUnits,
  checkpointKey,
  rescueLimit,
  rescued,
  startExit,
} from './saga.ts'
import { closeup } from './crossing.js'
import { fly, scanning, course, travel, simulate, timeOf, gap, seconds, HZ } from './flight.ts'
import { pilot } from './pilot.ts'
import { intermission } from './intermission.js'
import { FlightScene } from './flightScene.js'
import { cutScene, subtitles, lengthOf } from './encounter.js'
import { Visor } from './visor.js'
import { format } from './instruments.js'

const checkpoint = new Set(['handover', 'fork', 'evac', 'retry', 'final', 'restart'])
const introTime = 3.15
const legLabel = { contact: '校准', return: '接应', carry: '接力' }
const resultTitles = {
  constellation: '两千盏灯',
  home: '归队的灯火',
  lights: '最后的航标',
  distant: '无人回答',
  truth: '黑暗中的信使',
  data: '远方的回音',
  silence: '沉默航道',
  ashes: '未熄的余烬',
}
const box = (key, name, kind = 'ghost') =>
  '<button data-action="saga:' + key + '" class="' + kind + '">' + name + '</button>'
const bar = (...items) => '<div class="returning">' + items.join('') + '</div>'
const action = (key, name, hint, kind = 'ghost') =>
  box(key, '<strong>' + name + '</strong><small>' + hint + '</small>', kind)
const buttons = (...items) => '<div class="branch">' + items.join('') + '</div>'
const title = (k, v) => '<div class="missionNo">' + k + '</div><h2 id="dialogTitle">' + v + '</h2>'
const home = box('home', '返回主界面', 'flat')
const ask = box('manual', '操作手册', 'flat')
const readHandle = k => {
  try {
    return localStorage.getItem('pf-fleet-1-' + k)
  } catch {
    return null
  }
}
const writeHandle = (k, v) => {
  try {
    localStorage.setItem('pf-fleet-1-' + k, v)
    return true
  } catch {
    return false
  }
}

export class Campaign {
  constructor(app) {
    this.app = app
    this.window = 0
    this.visor = new Visor(app)
    this.slots = new Map()
    this.m = null
    this.out = false
    this.supported = !!app.spec.story && !app.settings.white
  }
  listen() {
    const a = this.app,
      $ = a.$
    this.visor.listen()
    for (const [key, fn] of Object.entries({
      campaign: () => this.start(),
      pickChapter: () => a.dialog('chapters'),
      restart: () => a.dialog('restart'),
      flyHold: () => a.pause(),
      cutHold: () => a.pause(),
      skip: () => this.endCut(),
      retain: () => this.pick(-1),
    }))
      a.on($(key), 'click', fn)
  }
  get posed() {
    return (
      this.active && !this.app.map && ['handover', 'fork', 'evac', 'retry', 'final'].includes(this.app.modal)
    )
  }
  still() {
    this.app.field?.hide()
    intermission(this.scene(), this.app.modal, this.m, this.app.reduced ? 0 : this.app.time)
  }
  get active() {
    return !!this.m
  }
  get settings() {
    return { ...this.app.spec, hard: this.app.hard }
  }
  get flying() {
    return this.app.screen === 'flight' || this.app.screen === 'cut'
  }
  get spec() {
    return this.m?.spec || this.settings
  }
  key(d) {
    return checkpointKey(d) + (this.app.settings.slot ? '-' + this.app.settings.slot : '')
  }
  snapshot() {
    if (!this.active || this.preview) return
    const k = this.key(this.m.spec),
      s = JSON.stringify(this.m.memory)
    this.slots.set(k, s)
    if (!writeHandle(k, s) && !this.nowarn) {
      this.app.info('当前浏览器仅在本次打开期间保留进度')
      this.nowarn = true
    }
  }
  saved() {
    const d = this.settings,
      k = this.key(d)
    // V07 can resume a V06 control journal. Earlier builds never read V07 commands.
    const former = d.duel
      ? this.key({ ...d, duel: false })
      : d.logistics
        ? this.key({ ...d, logistics: false })
        : null
    const raw =
      this.slots.get(k) || readHandle(k) || (former && (this.slots.get(former) || readHandle(former)))
    if (raw && raw.length < 1200000) {
      try {
        return restore(d, JSON.parse(raw))
      } catch {}
    }
    return null
  }
  menu() {
    if (!this.supported) return
    const a = this.app,
      $ = a.$
    const place = a.root.querySelector('.chapters')
    const c = $('campaign'),
      practice = $('sortie')
    practice.className = 'flat'
    practice.innerHTML = '<svg class="icon"><use href="#fleet"/></svg>战术演练'
    place.prepend(practice)
    if (a.spec.duel) {
      const cinema = $('cinema')
      cinema.className = 'flat'
      place.insertBefore(cinema, $('pickChapter'))
      $('toDuel').hidden = false
    }
    place.hidden = false
    c.hidden = false
    const m = this.saved()
    const finished = m?.memory.stage === 'final'
    const resume = m && m.memory.stage !== 'contact'
    c.querySelector('span').textContent = finished ? '查看结局' : resume ? '继续战役' : '开始战役'
    $('restart').hidden = !resume
    $('saveName').textContent = resume ? '进度 · ' + chapterNames[m.memory.stage] : ''
    a.root.querySelector('.cover p').textContent = a.hard
      ? '绝境来袭，保住至少 ' + format(target(this.settings)) + ' 艘战舰。'
      : '驾驶接触艇，带领 2,000 艘战舰突围。'
  }
  close() {
    this.visor.release()
    this.app.viz?.hide()
    this.m = null
    this.out = false
    this.preview = false
    this.window = 0
  }
  start(fresh = false) {
    if (!this.supported) return this.app.launch()
    this.close()
    this.m = (!fresh && this.saved()) || createMission(this.settings)
    if (this.app.preferClose == null) this.app.follow = !this.app.map && !this.app.reduced
    this.resume()
  }
  // Chapter playtests have their own temporary state, isolated from saved games.
  test(leg) {
    this.close()
    this.preview = true
    const m = (this.m = createMission(this.settings))
    if (leg === 'contact') return this.run(leg)
    m.inbound = simulate(m.spec, 'contact', 'adaptive')
    m.memory.contact = m.inbound.log
    beginBattle(m)
    if (leg === 'incident') {
      this.app.f = m.battle
      this.app.starting()
      return this.roll('contact')
    }
    if (leg === 'handover') return this.resume()
    m.memory.protocol = 'keep'
    if (m.spec.deep) m.memory.early = -1
    m.battle = pilot(m.spec, 'cinema', undefined, planFrom(m))
    m.memory.log = m.battle.log
    startExit(m, leg)
    this.run(leg)
  }
  resume() {
    const a = this.app,
      m = this.m
    const stage = m.memory.stage
    a.f = m.battle || null
    a.history = null
    a.inherited = false
    if (stage === 'contact' || stage === 'carry' || stage === 'return') return this.run(stage)
    a.field?.hide()
    a.viz?.hide()
    if (stage === 'final') {
      a.show('cut')
      this.cut = m.memory.exit
      this.cutTime = lengthOf(this.cut)
      this.cutOpt = report(m)
      a.render(0)
    } else {
      a.show('command')
      a.events = a.f.events.length
      a.render(0)
      if (stage === 'handover') {
        if (a.map) a.u.sky(0)
        else {
          a.field.hide()
          cutScene(this.scene(), 'contact', 15.84)
        }
        a.$('entry').hidden = true
      }
    }
    if (stage === 'window') {
      a.starting()
      this.openWindow()
      return
    }
    if (stage === 'handover' && m.crossing?.state === 'refit') return a.watch.start(true, m.crossing)
    this.prompt(stage)
  }
  prompt(stage) {
    const a = this.app
    this.visor.release()
    a.paused = true
    a.audio.pause(true)
    a.dialog(stage)
    if (this.posed) a.render(0)
  }
  scene() {
    const a = this.app
    return a.viz || (a.viz = new FlightScene(a.u))
  }
  run(leg) {
    const m = this.m,
      a = this.app
    if (leg !== 'contact') startExit(m, leg)
    this.snapshot()
    a.field?.hide()
    this.f = fly(course(m.spec, leg, ghostsEarned(m.battle)))
    this.visor.start(this.f)
    this.age = 0
    this.calls = 0
    this.offset = a.reduced ? 0.94 : introTime
    this.claimed = false
    this.lockCall = false
    this.finishDelay = 0
    a.show('flight')
    a.starting()
    if (leg === 'contact' || m.spec.deep)
      a.audio.speak(
        leg === 'contact' ? 'approach' : leg === 'return' && m.battle?.left === 2000 ? 'convoy' : leg,
      )
    a.render(0)
  }
  skipOpen() {
    if (this.app.screen === 'flight' && this.age < this.offset) this.age = this.offset
  }
  event(e) {
    const a = this.app,
      v = this.visor,
      f = this.f
    const id = f.course.id
    if (e.k === 'hit' || e.k === 'crossed')
      v.toast(f, f.damage === 3 ? '艇体失去响应' : '撞击 · 剩余 ' + (3 - f.damage) + ' 格艇体', true)
    if (e.k === 'miss') v.toast(f, '错过' + f.course.gates[e.index].name, true, 1.16)
    if (e.k === 'gate') {
      const found = id === 'return' ? rescued(this.m.battle, towUnits(f)) : 0
      const label =
        id === 'return'
          ? found
            ? '已接应 ' + found + ' 艘失联舰'
            : '接应点已确认'
          : id === 'carry'
            ? '通讯窗口 +' + (e.exact ? '1.32' : '0.83') + ' 秒'
            : f.signals === 3
              ? '校准完成 · 回响 +1'
              : f.signals === 2
                ? '时钟对齐 · 校时 +1'
                : '首个航标已校准'
      if (f.course.deep && id === 'carry')
        v.toast(f, e.bonus ? '高速接力 · 通讯 +1.70 秒' : '常速接力 · 通讯 +0.42 秒')
      else if (f.course.deep && id === 'return')
        v.toast(
          f,
          (e.bonus ? '共速接应' : '高速掠过 · 接应减半') + (found ? '　已接回 ' + found + ' 艘' : ''),
          !e.bonus,
          1.33,
        )
      else v.toast(f, label)
    }
    if (e.k === 'scan') v.toast(f, '已取得镜面样本 · 预撤时可预判', false, 2.06)
    if (e.k === 'near' && v.toastUntil < timeOf(f)) v.toast(f, '擦身而过 · 推进恢复', false, 0.96)
    if (e.k === 'empty' && v.toastUntil < timeOf(f)) v.toast(f, '推进器冷却', true, 0.89)
    if (e.k === 'lockon') a.audio.speak(e.index ? 'wake' : 'dive', 0, true)
    if (e.k === 'escaped')
      v.toast(
        f,
        e.bonus ? '幻影生效 · 水滴偏航' : e.exact ? '近距避让 · 推进恢复' : '已避开水滴',
        false,
        1.15,
      )
    if (e.k === 'scan') a.audio.speak('sample', 0, true)
    if ((e.k === 'hit' || e.k === 'crossed') && f.damage < 3) a.audio.speak('hull')
    const pass = f.passes.at(-1)
    const side = pass && e.k === 'escaped' ? (pass.sign > 0 ? 0 : 2) : -1
    a.audio.cue('flight-' + e.k, side, e.index)
  }
  fly(dt) {
    const f = this.f,
      a = this.app,
      m = this.m
    this.age += dt
    if (this.age < this.offset) return
    if (this.finishDelay) {
      this.finishDelay -= dt
      if (this.finishDelay > 0) return
      if (f.result === 'arrived') {
        if (f.course.id === 'contact') {
          m.inbound = f
          m.memory.contact = f.log.slice()
          beginBattle(m)
          this.snapshot()
        } else {
          m.outbound = f
          m.memory.last = f.log.slice()
          m.memory.stage = 'final'
          this.snapshot()
        }
        this.reportFlight()
        this.roll(f.course.id, true)
      } else this.prompt('retry')
      return
    }
    const input = this.visor.input()
    const before = f.step
    const speed = a.reduced ? 1 : 1 - 0.59 * closeup(f)
    travel(f, Math.min(this.age - this.offset, dt) * speed, input)
    if (before !== f.step) this.visor.pulse = false
    a.frames++
    a.frameSpan += dt
    while (this.calls < f.events.length) this.event(f.events[this.calls++])
    if (f.course.id === 'contact' && f.target === 1 && !this.claimed && f.s >= 258) {
      this.visor.toast(f, '对准青色光环，松开方向保持航线', false, 2.2)
      this.claimed = true
    }
    if (!this.lockCall && scanning(f)) {
      a.audio.speak('lock')
      this.lockCall = true
    }
    if (
      f.course.limit &&
      Math.floor(seconds(f) + (f.step - before) / HZ) !== Math.floor(seconds(f)) &&
      seconds(f) < 6
    )
      a.audio.cue('clock')
    a.audio.flight?.(timeOf(f), f.boost, f.course.id)
    if (f.result !== 'flying') this.finishDelay = f.result === 'arrived' ? 0.13 : 0.38
  }
  reportFlight() {
    const a = this.app,
      f = this.f
    if (!a.settings.onFlight || this.preview) return
    a.settings.onFlight({
      leg: f.course.id,
      signals: f.signals,
      damage: f.damage,
      perfect: f.perfect,
      seconds: timeOf(f),
      result: f.result,
    })
  }
  roll(leg, played = false) {
    this.afterFlight = played
    const a = this.app
    this.visor.release()
    a.show('cut')
    this.cut = leg
    this.cutTime = 0
    this.line = ''
    this.spoken = ''
    this.cutOpt = leg === 'contact' ? null : report(this.m)
    a.audio.cue('flyby')
    if (leg === 'contact') a.audio.cue('mirror')
    a.render(0)
  }
  endCut() {
    const a = this.app
    if (a.screen !== 'cut' || a.modal) return
    const first = this.cut === 'contact'
    if (first) a.f = this.m.battle
    this.cutTime = lengthOf(this.cut)
    a.render(0)
    if (!first && !this.preview && this.afterFlight) this.writeFinal()
    this.afterFlight = false
    if (first && a.watch.enabled && !this.m.crossing) return a.watch.start(true)
    this.prompt(first ? 'handover' : 'final')
  }
  writeFinal() {
    const a = this.app,
      m = this.m,
      r = report(m),
      o = m.outbound
    a.settings.onResult?.({
      spec: m.spec,
      manual: true,
      route: o.course.id,
      grade: r.grade,
      left: r.total,
      win: r.success,
      signals: m.inbound.signals,
      rescued: r.found,
      protocol: m.memory.protocol,
      damage: o.damage,
      links: o.signals,
    })
  }
  tick(dt) {
    const a = this.app
    if (a.screen === 'flight') return this.fly(dt)
    const was = this.cutTime
    this.cutTime += dt
    const intro = this.cut === 'contact'
    const cues = intro
      ? [
          [4.8, 'rising'],
          [6.24, 'sync'],
          [7.09, 'flyby'],
          [9.25, 'impact'],
          [9.65, 'rupture'],
          [10.93, 'sweep'],
          [13.61, 'sweep'],
        ]
      : [
          [0.1, 'rupture'],
          [2.43, 'flyby'],
          [4.21, 'horizon'],
          [7.73, 'end'],
        ]
    for (const [at, key] of cues)
      if (was < at && this.cutTime >= at) a.audio.cue(key, 2, this.cutOpt?.success ? 1 : 0)
    if (this.cutTime >= lengthOf(this.cut)) this.endCut()
  }
  render() {
    const a = this.app,
      u = a.u
    if (a.screen === 'flight') {
      const o = Math.min(1, this.age / this.offset)
      if (!a.map) this.scene().render(this.f, o)
      this.visor.render(this.f, o, this.m)
      return
    }
    const { cut, cutTime: t } = this
    const win = this.cutOpt?.success ?? true
    if (a.map) {
      if (this.m?.battle) a.u.frame(this.m.battle)
      else a.u.sky(t)
    } else
      cutScene(
        this.scene(),
        cut,
        t,
        win,
        this.cutOpt?.total,
        this.cutOpt?.grade === 'constellation',
        a.spec.harbor,
      )
    // Radio reception and the strategic fleet objective can have different outcomes.
    const answered =
      !this.cutOpt ||
      (cut === 'carry' && this.cutOpt.delivered) ||
      (cut === 'return' && (this.cutOpt.found > 0 || win))
    const radio = subtitles(
      cut,
      t,
      answered,
      this.cutOpt?.grade === 'constellation',
      a.spec.harbor,
      a.spec.duel,
    )
    if (this.line !== radio[2]) {
      this.line = radio[2]
      a.root.querySelector('.caption span').textContent = radio[1]
      a.root.querySelector('.caption strong').textContent = radio[2]
      a.$('callSign').textContent = cut === 'contact' ? '前哨站　/　接触记录' : '木星外轨　/　最后通讯'
      if (!a.paused && !a.lock) a.audio.cue('radio')
    }
    if (!a.paused && !a.lock && this.spoken !== radio[3] && t < lengthOf(cut)) {
      this.spoken = radio[3]
      a.audio.speak(radio[3], t - radio[0], true)
    }
  }
  openWindow() {
    const a = this.app
    const f = a.f
    this.window = f.spec.hard ? 8 : 11
    a.audio.cue('opening')
    a.audio.speak('exit', 0, true)
    a.$('command').classList.add('departure')
    const prediction = f.schedule.waves[8].hits[0].group
    a.$('forecast').textContent = f.plan.sampled
      ? '样本预判 · 下一波先袭 ' + NAMES[prediction]
      : '选择先行撤离的编队'
    a.noteUntil = 0
    a.dirty = true
  }
  pick(i) {
    const a = this.app,
      f = a.f
    if (!this.window || a.modal || a.screen !== 'command') return
    if (i === 'echo') i = -1
    if (!Number.isInteger(i) || i < -1 || i > 4) return
    if (i !== -1 && !f.units[i]) {
      a.notice('该队已经失联')
      return
    }
    f.plan.early = this.m.memory.early = i
    this.window = 0
    a.$('command').classList.remove('departure')
    a.dirty = true
    a.audio.cue(i === -1 ? 'order' : 'depart', i)
    a.audio.silence()
    if (i !== -1) a.audio.speak('evacuated')
    a.notice(i === -1 ? '保留全阵 · 3 条指令' : NAMES[i] + '先行 · ' + format(f.units[i]) + ' 艘脱离')
  }
  advance(to) {
    const m = this.m,
      a = this.app
    const f = m.battle
    if (this.window) {
      this.window = Math.max(0.00001, this.window - (to - f.t))
      if (this.window <= 0.00002) this.pick(-1)
      return true
    }
    if (f.spec.deep && f.plan.protocol && f.plan.early == null && to >= windowTime(f)) {
      a.f = m.battle = replay(f.spec, f.log, windowTime(f), f.plan)
      m.memory.log = f.log.slice()
      m.memory.stage = 'window'
      delete m.memory.early
      this.snapshot()
      this.openWindow()
      return true
    }
    if (f.plan.protocol || to < forkTime(f)) return false
    this.moveToFork(f)
    m.memory.log = f.log.slice()
    m.memory.stage = 'fork'
    this.snapshot()
    this.prompt('fork')
    return true
  }
  moveToFork(f) {
    // A fixed simulation boundary makes a save and a live game interchangeable.
    this.app.f = this.m.battle = replay(f.spec, f.log, forkTime(f), f.plan)
  }
  choose(protocol) {
    const m = this.m,
      a = this.app
    m.memory.protocol = protocol
    m.battle.plan.protocol = protocol
    a.f = m.battle
    if (!a.swoops) {
      a.starting()
      a.frames = 0
      a.frameSpan = 0
    }
    a.viz?.hide()
    a.show('command')
    a.events = a.f.events.length
    a.audio.start()
    a.audio.pause(false)
    a.notice(
      protocol === 'keep' ? labels[m.spec.mechanic] + ' · 校时 +1' : '启用' + labels[alternate(m.spec)],
    )
  }
  fought() {
    const a = this.app,
      m = this.m
    m.battle = a.f
    m.memory.log = a.f.log.slice()
    m.memory.stage = 'evac'
    this.snapshot()
    this.prompt('evac')
  }
  replay() {
    this.out = true
    this.app.film(this.m.battle, true)
  }
  returnFromFilm() {
    this.out = false
    this.app.audio.pause(true)
    this.resume()
  }
  pause() {
    this.spoken = ''
    this.visor.release()
    this.prompt('pause')
  }
  handle(key) {
    const a = this.app,
      m = this.m
    switch (key) {
      case 'port':
        return a.harbor.start(m)
      case 'home':
        return a.home()
      case 'resume':
        return a.back()
      case 'pause':
        return this.prompt('pause')
      case 'handover':
        return this.prompt('handover')
      case 'manual':
        return a.dialog('manual')
      case 'settings':
        return a.dialog('settings')
      case 'new':
        return this.start(true)
      case 'back':
        return a.back()
      case 'duel':
        if (a.watch.enabled) return a.watch.start(true)
        return
      case 'battle': {
        this.window = 0
        a.viz?.hide()
        const f = beginBattle(m)
        this.snapshot()
        a.launch(undefined, f, true)
        return
      }
      case 'link':
      case 'keep':
        return this.choose(key)
      case 'carry':
      case 'return':
        return this.run(key)
      case 'redo':
        return this.run(this.f.course.id)
      case 'evac': {
        m.memory.stage = 'evac'
        delete m.memory.exit
        delete m.memory.last
        delete m.outbound
        this.snapshot()
        return this.resume()
      }
      case 'replay':
        return this.replay()
      case 'final':
        return this.roll(m.memory.exit)
      case 'encounter':
        return this.roll('contact')
    }
  }
  isPrompt(key) {
    return checkpoint.has(key)
  }

  message(kind) {
    const m = this.m,
      a = this.app
    if (kind === 'chapters') {
      const entry = (id, k, text, description) =>
        '<button data-action="segment:' +
        id +
        '" class="ghost"><span>' +
        k +
        '</span><div><strong>' +
        text +
        '</strong><small>' +
        description +
        '</small></div><svg class="icon"><use href="#double"/></svg></button>'
      return (
        title('CHAPTERS　/　单章试玩', '章节选择') +
        '<p>前序战况由系统模拟。单章试玩不会覆盖战役存档。</p>' +
        '<div class="segmentList">' +
        entry(
          'contact',
          '01',
          '近距接触',
          this.settings.deep ? '驾驶接触艇，扫描镜面' : '驾驶接触艇，校准航标',
        ) +
        entry('incident', '02 A', '水滴转向', '从首次撞击前开始，随后接管舰队') +
        (a.watch.enabled ? entry('duel', '02 B', '近舰交锋', '驾驶归航号，击散碎片带，接应失联舱') : '') +
        entry('handover', a.watch.enabled ? '02 C' : '02 B', '舰队指挥', '直接指挥 2,000 艘战舰避让') +
        entry(
          'return',
          '03 A',
          '折返救援',
          this.settings.pursuit && this.settings.deep
            ? '应对水滴追击，减速接应失联舰'
            : '穿过残骸，接回失联舰',
        ) +
        entry(
          'carry',
          '03 B',
          '送出记录',
          this.settings.pursuit && this.settings.deep
            ? '避开两次折返，加速通过中继站'
            : '穿过中继站，抢在通讯中断前抵达',
        ) +
        (this.settings.harbor
          ? entry('port', '04', '回声港', '战后推演 · 穿过环城航站，分配电量接人送信')
          : '') +
        '</div>'
      )
    }
    if (kind === 'restart')
      return (
        title('CAMPAIGN　/　00', '从头开始？') +
        '<p>本难度下的战役进度将被替换。</p>' +
        buttons(box('new', '开始新战役', 'primary'), box('back', '保留现有进度'))
      )
    const inbound = m?.inbound,
      f = m?.battle,
      flight = this.f
    const missed = f ? rescueLimit(f) : 0
    if (kind === 'pause') {
      const fly = a.screen === 'flight',
        movie = a.screen === 'cut'
      const name = fly ? flight.course.name : movie ? '舰队通讯' : '舰队指挥'
      const stage = fly
        ? '通过光环 ' +
          flight.signals +
          ' / ' +
          flight.course.gates.length +
          '　·　艇体 ' +
          (3 - flight.damage) +
          '/3'
        : movie
          ? '通讯暂停'
          : '第 ' + Math.max(1, f.round + 1) + ' / 12 波　·　生还 ' + format(f.left) + ' 艘'
      return (
        title(this.preview ? 'PLAYFOLD　/　章节试玩' : 'PAUSED　/　战役暂停', name) +
        '<p>' +
        stage +
        '</p>' +
        (!movie && !fly
          ? '<h3>' +
            labels[mechanicOf(f)] +
            '</h3><p>' +
            a.detail({ ...f.spec, mechanic: mechanicOf(f) }) +
            '</p>'
          : '') +
        '<div class="bottom">' +
        box('resume', '继续战役', 'primary') +
        box('manual', '操作手册') +
        box('settings', '偏好设置') +
        (movie ? '' : box(fly ? 'redo' : 'battle', '重试本章')) +
        home +
        '</div>'
      )
    }
    if (kind === 'handover') {
      const charged = planFrom(m).signals
      const resources =
        (charged >= 2 ? 2 : 1) +
        (planFrom(m).track || 0) +
        ' 次校时' +
        (charged >= 3 || planFrom(m).rescue
          ? ' · ' + (Number(charged >= 3) + (planFrom(m).rescue || 0)) + ' 格回响'
          : '') +
        (inbound.focus === 1 ? ' · 样本已取得' : '')
      return (
        title('02　/　末日战役', '接管联合舰队') +
        '<p>水滴正在转向。守住 12 波，带至少 <strong>' +
        format(target(m.spec)) +
        '</strong> 艘战舰离开。</p>' +
        '<h3>点击亮起的编队，让开航道</h3><p>按 1 – 5 也能下令。散阵需要 0.52 秒，每波补一条指令。</p>' +
        '<h3>' +
        labels[m.spec.mechanic] +
        '</h3><p>' +
        a.detail(m.spec) +
        '</p>' +
        (m.spec.logistics ? '<p>按 E 暂停调度。每四波可用两格回响换一次编队结对、补令或储备幻影。</p>' : '') +
        '<p class="readyLine">校准 ' +
        charged +
        '/3　·　' +
        resources +
        '</p>' +
        (m.crossing
          ? '<p>近舰交锋　接回 ' + m.crossing.done + ' 舱 · 航迹 ' + m.crossing.boxes + ' 份</p>'
          : '') +
        buttons(
          box('battle', '接管舰队', 'primary'),
          a.watch.enabled && !m.crossing ? box('duel', '近舰交锋') : '',
        ) +
        bar(box('encounter', '重播通讯', 'flat'), ask, home)
      )
    }
    if (kind === 'fork') {
      const next = alternate(m.spec)
      return (
        title('02　/　第四波结束', '智子正在伪造航迹') +
        '<p>还剩 ' +
        format(f.left) +
        ' 艘。' +
        (f.spec.counter
          ? '紫色航迹中混有假信号。按 Q 可校时辨真伪。等中央白线进入青区再按 Q 或点中心，还能把一次突袭引向幻影。'
          : '紫色目标混有假信号，按 Q 提前辨明，或等真目标变橙。选择后沿用至第十二波。') +
        '</p>' +
        buttons(
          action('keep', '保留' + labels[m.spec.mechanic] + '　·　校时 +1', a.detail(m.spec), 'primary'),
          action('link', '切换为' + labels[next], DETAILS[next] + ' 替换当前散阵规则。'),
        ) +
        bar(home)
      )
    }
    if (kind === 'evac') {
      const room = target(m.spec) - f.left,
        impossible = missed < room
      const text = impossible
        ? '已无法达到 ' + format(target(m.spec)) + ' 艘的目标。可以重试指挥，也可以带着这份记录离开。'
        : room > 0
          ? '再接回 ' + format(room) + ' 艘，才能达到撤离目标。'
          : '航道只能保持片刻。接触艇还有一次出航机会。'
      const alternative = missed ? '穿越残骸，最多可接回 ' + missed + ' 艘。' : '护送舰队穿过残骸，保持通讯。'
      return (
        title('03　/　抉择', '留下，还是离开？') +
        '<p>已撤出 ' +
        format(f.left) +
        ' / 2,000 艘。' +
        text +
        '</p>' +
        buttons(
          action(
            'return',
            missed ? '折返救援' : '护送舰队',
            alternative + (m.spec.deep ? ' 松开推进，共速接应。' : ' 至少通过 3 个接应点。'),
            'primary',
          ),
          action(
            'carry',
            '送出记录',
            m.spec.deep
              ? '带着记录突围。加速穿过接力点，可延长通讯 1.7 秒。'
              : '尽快离开封锁区。通过至少 3 个接力点，延长通讯时间。',
          ),
        ) +
        '<p class="readyLine">至少通过 3 个光环，限时抵达。' +
        (m.spec.pursuit && m.spec.deep
          ? '水滴将折返两次。' +
            (ghostsEarned(f)
              ? '已装载 ' + ghostsEarned(f) + ' 枚幻影，警报时按 Q 释放。'
              : '上下移动避开红线。')
          : '按住空格或推进键加速。') +
        '</p>' +
        bar(box('battle', '重试指挥', 'flat'), box('replay', '指挥回放', 'flat'), home)
      )
    }
    if (kind === 'retry') {
      const first = flight.course.id === 'contact',
        late = flight.result === 'time'
      return (
        title(
          first ? '01　/　近距接触' : '03　/　' + flight.course.name,
          late ? '航道已封闭' : '接触艇失联',
        ) +
        '<p>' +
        legLabel[flight.course.id] +
        ' ' +
        flight.signals +
        '/' +
        flight.course.gates.length +
        '　·　已飞过 ' +
        Math.floor((flight.s * 100) / flight.course.length) +
        '%</p>' +
        '<p>' +
        (late
          ? '早点使用推进。穿过光环补充能量，松开推进键也能恢复。'
          : '红色弧线表示前方有碰撞风险。先避让碎片，再靠回青色光环。') +
        '</p>' +
        buttons(box('redo', '重试本段', 'primary'), first ? '' : box('evac', '重新选择航线')) +
        bar(ask, home)
      )
    }
    if (kind === 'final') {
      const o = m.outbound,
        r = report(m),
        save = o.course.id === 'return'
      const text =
        r.grade === 'constellation'
          ? '最后一轮点名只用了三秒。两千个应答信号，沿着木星的晨昏线次第亮起。'
          : r.grade === 'home'
            ? '最后一盏识别灯亮了。所有接应点都已回应。'
            : r.grade === 'lights'
              ? '引导信标顺次亮起。失去联系的船，沿着你的尾焰追上了舰队。'
              : r.grade === 'truth'
                ? '四段记录全部送达。下一支舰队，将提前得知水滴的转向。'
                : r.grade === 'data'
                  ? o.signals === 4
                    ? '四段记录全部送达。中继站在噪声中补齐了航迹。'
                    : '记录有缺页。中继站仍然收到了最关键的那一帧。'
                  : !r.met
                    ? (r.delivered
                        ? '记录送达了。'
                        : save && r.found
                          ? '你又接回了 ' + r.found + ' 艘船。'
                          : '你离开了残骸区。') +
                      '距离撤离目标还差 ' +
                      format(target(m.spec) - r.total) +
                      ' 艘。'
                    : '接触艇平安抵达，但通讯断断续续。通过至少三个光环，才能完成任务。'
      const saved = save ? (f.left === 2000 ? '失联舰只' : '接回舰只') : '记录送达'
      const stat = save ? String(r.found) : r.delivered ? '是' : '否'
      return (
        title('EPILOGUE　/　' + (r.success ? '任务完成' : '未达目标'), resultTitles[r.grade]) +
        '<div class="score"><span class="' +
        (r.met ? 'alive' : 'dead') +
        '">' +
        format(r.total) +
        '</span><small> / 2,000 艘</small></div>' +
        '<div class="statline"><div>校准<b>' +
        inbound.signals +
        '/3</b></div><div>最长连避<b>' +
        f.best +
        '</b></div><div>' +
        legLabel[o.course.id] +
        '<b>' +
        o.signals +
        '/' +
        o.course.gates.length +
        '</b></div><div>' +
        saved +
        '<b>' +
        stat +
        '</b></div></div>' +
        '<p>' +
        text +
        '</p>' +
        (m.spec.deep
          ? '<p class="readyLine">' +
            (save ? '共速接应 ' : '高速接力 ') +
            o.linked +
            ' / ' +
            o.course.gates.length +
            (m.spec.pursuit
              ? '　·　避让 ' + o.passes.filter(x => x.clear).length + '/2'
              : m.memory.early >= 0
                ? '　·　' + NAMES[m.memory.early] + '先行'
                : '') +
            '</p>'
          : '') +
        (this.settings.harbor
          ? buttons(box('port', '进入回声港', 'primary'), box('evac', '重新选择航线'))
          : buttons(box('evac', '重新选择航线', 'primary'))) +
        bar(box('replay', '指挥回放', 'flat'), box('final', '重播结局', 'flat'), home)
      )
    }
    return ''
  }
}
