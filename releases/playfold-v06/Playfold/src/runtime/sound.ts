import type { Spec } from '../core/spec.ts'
import type { State } from '../core/play.ts'
const tunes = {
  breeze: [
    72, 76, 79, 81, 0, 79, 76, 74, 71, 74, 79, 83, 81, 79, 0, 74, 69, 72, 76, 81, 0, 76, 72, 67, 65, 69, 72,
    76, 74, 0, 67, 71,
  ],
  waltz: [69, 72, 76, 81, 0, 76, 74, 72, 69, 67, 69, 72, 65, 69, 72, 77, 0, 76, 72, 71, 67, 69, 71, 74],
  bells: [
    81, 0, 88, 0, 84, 0, 83, 0, 79, 0, 86, 83, 0, 81, 79, 76, 72, 76, 79, 0, 84, 0, 83, 79, 77, 0, 81, 0, 79,
    76, 72, 0,
  ],
}
export class AudioBus {
  ctx?: AudioContext
  playing = false
  enabled = false
  timeout = 0
  beat = 0
  music: Spec['music'] = 'none'
  enable(yes: boolean) {
    this.enabled = yes
    if (yes) {
      if (!this.ctx && window.AudioContext) this.ctx = new AudioContext()
      this.ctx?.resume().catch(() => {})
    } else {
      this.stop()
      this.ctx?.suspend().catch(() => {})
    }
  }
  tone(n: number, duration = 0.2, level = 0.04, shape: OscillatorType = 'sine', at = 0) {
    if (!this.enabled || !this.ctx || !n) return
    const ctx = this.ctx,
      o = ctx.createOscillator(),
      gain = ctx.createGain()
    const time = ctx.currentTime + at
    o.type = shape
    o.frequency.value = 440 * Math.pow(2, (n - 69) / 12)
    gain.gain.setValueAtTime(0.0001, time)
    gain.gain.exponentialRampToValueAtTime(level, time + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration)
    o.connect(gain)
    gain.connect(ctx.destination)
    o.start(time)
    o.stop(time + duration + 0.01)
  }
  private bed?: GainNode
  private air?: AudioBuffer
  private foot = 0
  private swell(hz: number, to: number, len: number, amp: number, attack = 0.04, at = 0, noise = false) {
    const ctx = this.ctx
    if (!this.enabled || !ctx) return
    const start = ctx.currentTime + at,
      envelope = ctx.createGain()
    envelope.gain.setValueAtTime(0.0001, start)
    envelope.gain.exponentialRampToValueAtTime(amp, start + attack)
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + len)
    envelope.connect(this.bed || ctx.destination)
    if (noise) {
      if (!this.air) {
        this.air = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.25), ctx.sampleRate)
        const samples = this.air.getChannelData(0)
        for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() - 0.5) * 1.8
      }
      const wind = ctx.createBufferSource(),
        filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.Q.value = 0.84
      filter.frequency.setValueAtTime(hz, start)
      filter.frequency.exponentialRampToValueAtTime(to, start + len)
      wind.buffer = this.air
      wind.loop = true
      wind.connect(filter)
      filter.connect(envelope)
      wind.start(start)
      wind.stop(start + len)
    } else {
      const source = ctx.createOscillator()
      source.frequency.setValueAtTime(hz, start)
      source.frequency.exponentialRampToValueAtTime(to, start + len)
      source.connect(envelope)
      source.start(start)
      source.stop(start + len)
    }
  }
  private score() {
    if (!this.playing || !this.enabled || !this.ctx) return
    const night = this.music === 'bells',
      red = this.music === 'waltz'
    const root = (red ? [38, 36, 33, 35] : night ? [41, 38, 45, 43] : [38, 34, 41, 36])[
      Math.floor(this.beat / 8) % 4
    ]
    if (this.beat % 8 === 0) {
      for (const [i, n] of [0, 7, 12, 14, 19].entries()) {
        const hz = 440 * Math.pow(2, (n + root - 69) / 12)
        this.swell(hz, hz * 1.003, 6.7, 0.052 / (1 + 0.47 * i), 1.49 + i * 0.14)
      }
      this.swell(380, 764, 5.6, 0.043, 1.83, 0, true)
    }
    if (this.beat % (red ? 2 : 4) === 0) this.swell(96, 38, 0.76, 0.078, 0.023)
    if (this.beat % 4 === (night ? 1 : 3)) {
      const n = (night ? [19, 24, 26, 31] : [7, 14, 19, 24])[Math.floor(this.beat / 4) % 4]
      const hz = 440 * Math.pow(2, (n + root - 69) / 12)
      this.swell(hz, hz * 0.998, 2, 0.025, 0.11)
      this.swell(hz * 2, hz * 1.994, 2, 0.012, 0.09, 0.193)
    }
    this.beat++
    this.timeout = window.setTimeout(() => this.score(), red ? 352 : night ? 536 : 461)
  }
  play(music: Spec['music'], space = false) {
    if (this.playing || !this.enabled || !this.ctx || music === 'none') return
    this.music = music
    this.playing = true
    if (space) {
      this.bed = this.ctx.createGain()
      this.bed.connect(this.ctx.destination)
      this.score()
      return
    }
    const song = tunes[music],
      tempo = music === 'waltz' ? 235 : music === 'bells' ? 316 : 204
    const schedule = () => {
      if (!this.playing || !this.enabled) return
      const note = song[this.beat % song.length]
      this.tone(
        note,
        music === 'bells' ? 1.1 : 0.47,
        music === 'bells' ? 0.046 : 0.034,
        music === 'bells' ? 'sine' : 'triangle',
      )
      const bar = music === 'waltz' ? 6 : 8
      if (this.beat % (bar / 2) === 0)
        this.tone(
          (music === 'waltz' ? [45, 43, 41, 43] : [48, 43, 45, 41])[Math.floor(this.beat / bar) % 4],
          0.82,
          0.049,
        )
      this.beat++
      this.timeout = window.setTimeout(schedule, tempo)
    }
    schedule()
  }
  stop() {
    if (this.bed && this.ctx) {
      this.bed.gain.setTargetAtTime(0, this.ctx.currentTime, 0.038)
      const old = this.bed
      window.setTimeout(() => old.disconnect(), 350)
      this.bed = undefined
    }
    this.playing = false
    clearTimeout(this.timeout)
  }
  event(z: State, last: { score: number; hearts: number; vy: number; day: number; fast: number }, s: Spec) {
    if (!this.enabled) return
    if (s.kind === 'space' && z.orbit) {
      const o = z.orbit
      if (z.status !== 'playing') {
        this.stop()
        const final = z.status === 'won' ? [146.8, 220, 294, 440] : [73, 69, 38]
        final.forEach((hz, i) => this.swell(hz, hz, 2.61, 0.067, 0.102, i * 0.183))
        return
      }
      if (s.effects.includes('flare') && z.stage < s.length) {
        const left = o.solarAt - z.t
        if (left <= 180 && left > 0 && left % 60 === 0) this.swell(970, 780, 0.25, 0.045, 0.01)
        if (o.flashAt === z.t) this.swell(3400, 87, 1.97, 0.13, 0.03, 0, true)
      }
      if (o.railAt === z.t) {
        this.swell(111, 556, 1.049, 0.074, 0.067)
        this.swell(337, 2003, 0.816, 0.044, 0.081, 0, true)
      }
      if (z.t - o.railAt === 51) this.swell(441, 639, 0.135, 0.038, 0.012)
      if (z.t === o.railWin) {
        this.swell(694, 1388, 0.444, 0.065, 0.014)
        this.swell(924, 1850, 0.414, 0.043, 0.033, 0.07)
      }
      if (o.missAt === z.t) {
        this.swell(208, 121, 0.219, 0.064, 0.011)
        this.swell(199, 103, 0.278, 0.031, 0.025, 0.115)
      }
      if (o.air <= 900 && o.air % 180 === 0) this.swell(642, 468, 0.31, 0.047, 0.019)
      if (o.damagedAt === z.t) {
        this.swell(144, 32, 0.71, 0.148)
        this.swell(1187, 125, 0.53, 0.13, 0.032, 0, true)
      }
      if (o.dodgeAt === z.t) {
        this.swell(1690, 189, 0.68, 0.163, 0.05, 0, true)
        this.swell(76, 232, 0.37, 0.061)
      }
      if (o.liftAt === z.t) this.swell(311, 1724, 0.38, 0.073, 0.054, 0, true)
      if (o.scan === z.t) {
        this.swell(410, 1610, 0.62, 0.031, 0.049)
        this.swell(820, 456, 1.28, 0.029, 0.062, 0.28)
      }
      if (o.repairedAt === z.t || o.collectedAt === z.t || z.bonusAt === z.t) {
        const root = o.repairedAt === z.t ? 196 : 392
        ;[1, 1.5, 2].forEach((f, i) =>
          this.swell(root * f, root * f, 1.78 - i * 0.21, 0.061, 0.018, i * 0.111),
        )
      }
      const n = Math.floor(o.steps / 1.54)
      if (z.lastLand === z.t || (z.ground >= 0 && n !== this.foot && !z.dash)) {
        this.swell(107, 48, 0.18, z.lastLand === z.t ? 0.115 : 0.067, 0.013)
        this.swell(1120, 182, 0.23, 0.06, 0.008, 0, true)
      }
      this.foot = n
      return
    }
    if (z.status !== 'playing') {
      this.stop()
      const notes = z.status === 'won' ? [72, 76, 79, 84] : [64, 60, 55, 48]
      notes.forEach((n, i) => this.tone(n, 0.54, 0.08, 'triangle', i * 0.13))
      return
    }
    if (z.hearts < last.hearts) {
      this.tone(49, 0.35, 0.068, 'triangle')
      this.tone(42, 0.41, 0.08, 'triangle', 0.09)
    }
    if (last.vy >= -6 && z.vy < -11) {
      this.tone(72, 0.12, 0.032, 'square')
      this.tone(79, 0.21, 0.036, 'triangle', 0.04)
    }
    if (z.fast > last.fast) {
      this.tone(53, 0.26, 0.035, 'sawtooth')
      this.tone(67, 0.53, 0.035, 'triangle', 0.13)
    }
    if ((z.score > last.score && s.kind === 'jump') || z.day !== last.day) {
      this.tone(84, 0.09, 0.046)
      this.tone(88, 0.25, 0.052, 'sine', 0.062)
    }
  }
  dispose() {
    this.stop()
    if (this.ctx && this.ctx.state !== 'closed') this.ctx.close().catch(() => {})
  }
}
