import { interval, notePhase, type Game, type Effect } from './game.ts'

// Original five-note motif. Notes, cues and the shrinking beat rings share the simulation clock.
const motif = [
  0, 4, 7, 9, 7, 4, 2, 4, -3, 0, 4, 7, 9, 12, 9, 7, 4, 0, 2, 7, 4, 2, 0, -3, 0, 4, 7, 12, 14, 12, 7, 4,
]
const bass = [-24, -27, -22, -29, -20, -27, -29, -24]
const pitch = (k: number) => 293.6648 * 2 ** (k / 12)

export class Chimes {
  ctx?: AudioContext
  bus?: GainNode
  active = false
  last = -1
  start() {
    try {
      if (!this.ctx) {
        const ctx = new AudioContext()
        const bus = ctx.createGain()
        const echo = ctx.createDelay(0.8)
        const feedback = ctx.createGain(),
          comp = ctx.createDynamicsCompressor()
        bus.gain.value = 0.64
        echo.delayTime.value = 0.217
        feedback.gain.value = 0.24
        bus.connect(echo)
        echo.connect(feedback)
        feedback.connect(echo)
        feedback.connect(comp)
        bus.connect(comp)
        comp.connect(ctx.destination)
        this.ctx = ctx
        this.bus = bus
      }
      this.active = true
      void this.ctx.resume().catch(() => {
        this.active = false
      })
      return true
    } catch {
      return false
    }
  }
  mute() {
    this.active = false
    if (this.ctx?.state === 'running') void this.ctx.suspend().catch(() => {})
  }
  dispose() {
    this.active = false
    if (this.ctx && this.ctx.state !== 'closed') void this.ctx.close().catch(() => {})
  }
  note(k: number, duration: number, volume: number, delay = 0, wave: OscillatorType = 'sine', slide = 0) {
    if (!this.ctx || !this.bus || !this.active) return
    const start = this.ctx.currentTime + delay
    const o = this.ctx.createOscillator(),
      g = this.ctx.createGain()
    o.type = wave
    o.frequency.setValueAtTime(pitch(k), start)
    if (slide) o.frequency.exponentialRampToValueAtTime(pitch(k + slide), start + duration)
    g.gain.setValueAtTime(0.0001, start)
    g.gain.exponentialRampToValueAtTime(volume, start + 0.014)
    g.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    o.connect(g)
    g.connect(this.bus)
    o.start(start)
    o.stop(start + duration + 0.015)
  }
  cue(k: Effect, n = 0) {
    const root = motif[(n * 3) % motif.length]
    switch (k) {
      case 'jump':
        this.note(-9, 0.24, 0.043, 0, 'sine', 12)
        break
      case 'danger':
        this.note(-19, 0.8, 0.115, 0, 'triangle', -3)
        this.note(-12, 0.32, 0.078, 0.18)
        break
      case 'shadow':
        this.note(2, 0.22, 0.097, 0, 'triangle', 17)
        this.note(-12, 0.26, 0.108, 0, 'sine', -12)
        break
      case 'good':
      case 'bird':
      case 'harmony':
      case 'escape':
        ;(k === 'harmony' || k === 'escape'
          ? [0, 7, 12, 16, 19]
          : k === 'bird'
            ? [7, 12, 19]
            : [0, 7, 12]
        ).forEach((a, i) => {
          this.note(root + a, 1.62, 0.154 / (i + 1), i * 0.072)
          this.note(root + a + 12, 0.38, 0.043 / (i + 1), i * 0.072)
        })
        break
      case 'hurt':
      case 'fall':
        this.note(-4, 0.56, 0.18, 0, 'triangle', -24)
        break
      case 'wait':
      case 'miss':
      case 'warn':
        this.note(-5, 0.39, 0.08, 0, 'triangle', -4)
        break
      case 'borrow':
        for (let i = 0; i < 5; i++)
          this.note(root + [7, 12, 16, 19, 24][i], 1.65, 0.12 / (1 + i * 0.3), 0.035 * i)
        break
      case 'dodge':
      case 'still':
        this.note(12, 1.4, 0.1)
        this.note(19, 1.3, 0.085, 0.06)
        this.note(24, 1.1, 0.064, 0.14)
        break
      case 'arrival':
      case 'break':
        this.note(-10, 2, 0.086)
        this.note(-3, 1.8, 0.05, 0.08)
        break
      case 'return':
        this.note(17, 0.28, 0.075, 0, 'triangle', -17)
        break
      default:
        break
    }
  }
  step(g: Game) {
    if (!this.active) return
    for (let i = g.events.length - 1; i >= 0 && g.events[i].t === g.t; i--) {
      this.cue(g.events[i].kind, g.completed)
      if (g.events[i].kind === 'break') {
        const chord = g.reply === 'anchor' ? [7, 4, 0] : [0, 7, 12]
        chord.forEach((n, i) => this.note(n, 1.88, 0.11, i * 0.115))
      }
    }
    if (this.last === g.local || g.still) return
    this.last = g.local
    const beats = !!interval(g)
    if (beats && notePhase(g) === 30) {
      this.note(15, 0.16, 0.084)
      this.note(19, 0.36, 0.08, 0.095)
    }
    const speed = g.zone.boss || beats ? 21 : 28
    const clock = g.local + g.stage * 16 * speed
    if (clock % speed !== 0) return
    const step = clock / speed
    const bright = g.spec.melody === 'bells'
    const key = motif[step % motif.length]
    if (step % 4 === 0) {
      const low = bass[Math.floor(step / 4) % bass.length]
      this.note(low, 2.4, 0.11)
      this.note(low + 7, 2, 0.063, 0.09)
      if (g.zone.boss) this.note(-21, 0.33, 0.16, 0, 'sine', -10)
    }
    if (step % 8 !== 7) {
      this.note(key + (bright ? 12 : 0), bright ? 1.18 : 1.89, 0.056, 0, bright ? 'sine' : 'triangle')
      this.note(key + 12, 0.78, 0.029, 0.026)
    }
  }
}
