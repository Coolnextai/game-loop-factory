// Synthesized score and UI signals, all sound is opt-in after an interaction.
import { random, bounded } from './rules.ts'
const cantus = [50, 57, 53, 52, 48, 55, 55, 52, 46, 53, 57, 60, 48, 55, 52, 57]
const triads = [
  [38, 45, 53, 64],
  [34, 41, 50, 57],
  [36, 43, 52, 62],
  [33, 40, 48, 55],
  [38, 45, 53, 60],
  [41, 48, 55, 64],
  [36, 43, 50, 60],
  [33, 40, 52, 55],
]
const hz = n => 440 * 2 ** ((n - 69) / 12)
const notes = [36.708, 32.703, 29.135, 27.5, 36.708, 41.203, 32.7, 27.5]
export class Soundtrack {
  constructor(volume, bank) {
    this.bank = bank
    this.voiced = true
    this.lines = new Map()
    this.epoch = 0
    this.volume = volume
    this.tick = -1
    this.playing = false
    this.enabled = volume > 0
    this.ctx = null
    this.channels = 0
    this.legTick = -1
    this.stamp = ''
  }
  init(ctx) {
    this.ctx = ctx
    this.bus = ctx.createGain()
    this.room = ctx.createGain()
    this.reflections = ctx.createGain()
    this.reflections.gain.value = 0.22
    this.reflections.connect(this.room)
    this.resetScore()
    const partials = new Float32Array([
      0, 1, 0.39, 0.28, 0.095, 0.13, 0.06, 0.048, 0.025, 0.018, 0.011, 0.008,
    ])
    this.reed = ctx.createPeriodicWave(new Float32Array(partials.length), partials)
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -16
    comp.ratio.value = 6
    comp.attack.value = 0.003
    comp.release.value = 0.24
    this.out = ctx.createGain()
    this.out.connect(comp)
    this.bus.connect(this.out)
    comp.connect(ctx.destination)
    // Reflections at different times in each ear. A short filtered feedback loop
    // is cheaper and more reproducible than a bundled impulse response.
    for (const sign of [-1, 1]) {
      const line = ctx.createDelay(1)
      line.delayTime.value = sign > 0 ? 0.127 : 0.192
      const tint = ctx.createBiquadFilter()
      tint.type = 'lowpass'
      tint.frequency.value = sign > 0 ? 1660 : 2170
      const damping = ctx.createGain()
      damping.gain.value = 0.28
      const returnGain = ctx.createGain()
      returnGain.gain.value = 0.168
      this.room.connect(tint)
      tint.connect(line)
      line.connect(damping)
      damping.connect(tint)
      if (ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner()
        pan.pan.value = sign * 0.73
        line.connect(pan)
        pan.connect(returnGain)
      } else line.connect(returnGain)
      returnGain.connect(this.bus)
    }
    this.bus.gain.value = this.enabled ? this.volume * 0.71 : 0
    const n = ctx.sampleRate * 3
    this.cloud = ctx.createBuffer(1, n, ctx.sampleRate)
    const track = this.cloud.getChannelData(0)
    const r = random(44521)
    for (let i = 0; i < n; i++) track[i] = r() * 2 - 1
  }
  // Voices remain close to the listener while music and flybys occupy the room.
  // Fade the old music bus at a cut so a skipped scene cannot resume a delayed note.
  resetScore() {
    const c = this.ctx
    if (!c || c.state === 'closed') return
    if (this.score) {
      const old = this.score.gain,
        t = c.currentTime
      old.cancelScheduledValues(t)
      old.setTargetAtTime(0, t, 0.036)
    }
    this.score = c.createGain()
    this.score.connect(this.bus)
    this.score.connect(this.room)
  }
  // The inline MP3 bank also works offline on file://. Decode only played calls.
  speechData(key) {
    if (this.lines.has(key)) return this.lines.get(key)
    const entry = this.bank?.querySelector('[data-call="' + key + '"]')
    if (!entry || !this.ctx) return Promise.resolve(null)
    const bytes = Uint8Array.from(atob(entry.textContent), c => c.charCodeAt(0))
    const data = this.ctx.decodeAudioData(bytes.buffer).catch(() => null)
    this.lines.set(key, data)
    return data
  }
  silence() {
    ++this.epoch
    this.pending = false
    if (!this.ctx || this.ctx.state === 'closed') return
    const t = this.ctx.currentTime
    if (this.call) {
      this.call.a.gain.setTargetAtTime(0, t, 0.009)
      try {
        this.call.node.stop(t + 0.044)
      } catch {}
      this.call = null
    }
    this.until = 0
    const duck = this.score.gain
    duck.cancelScheduledValues(t)
    duck.setTargetAtTime(1, t, 0.11)
  }
  voiceTrack(data, t, offset = 0) {
    const c = this.ctx,
      node = c.createBufferSource(),
      a = c.createGain()
    node.buffer = data
    const end = t + data.duration - offset
    a.gain.value = 1.04
    node.connect(a)
    a.connect(this.bus)
    a.connect(this.reflections)
    const duck = this.score.gain
    duck.setTargetAtTime(0.46, t, 0.019)
    duck.setTargetAtTime(1, end, 0.12)
    node.start(t, offset)
    this.channels++
    return { node, a, end }
  }
  async speak(key, elapsed = 0, priority = false) {
    if (!this.ctx || !this.voiced || !this.enabled || !this.volume || this.ctx.state === 'closed') return
    const start = this.ctx.currentTime
    if (!priority && (this.pending || this.until > start)) return
    this.silence()
    const epoch = this.epoch
    this.pending = true
    try {
      const data = await this.speechData(key)
      if (!data || this.epoch !== epoch || !this.voiced || !this.enabled || this.ctx.state === 'closed')
        return
      const now = this.ctx.currentTime,
        offset = Math.max(0, elapsed + Math.max(0, now - start - 0.08))
      if (offset > data.duration - 0.12) return
      const call = (this.call = this.voiceTrack(data, now + 0.018, offset))
      this.until = call.end + 0.17
      call.node.onended = () => {
        if (this.call === call) this.call = null
      }
    } catch {
      // Subtitles stay available on browsers without an MP3 decoder.
    } finally {
      if (epoch === this.epoch) this.pending = false
    }
  }
  start() {
    if (!this.enabled) return
    try {
      if (!this.ctx) this.init(new (window.AudioContext || window.webkitAudioContext)())
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
      this.gate(false)
      this.level()
    } catch {}
  }
  level() {
    if (!this.enabled || !this.volume) this.silence()
    if (this.ctx && this.ctx.state !== 'closed')
      this.bus.gain.setTargetAtTime(this.enabled ? this.volume * 0.71 : 0, this.ctx.currentTime, 0.017)
  }
  gate(freeze) {
    if (!this.ctx || this.ctx.state === 'closed') return
    clearTimeout(this.suspendJob)
    const now = this.ctx.currentTime,
      amp = this.out.gain
    amp.cancelScheduledValues(now)
    amp.setTargetAtTime(freeze ? 0.00001 : 1, now, freeze ? 0.042 : 0.021)
    if (freeze)
      this.suspendJob = setTimeout(() => {
        if (this.ctx?.state === 'running') this.ctx.suspend()?.catch(() => {})
      }, 195)
  }
  pause(freeze) {
    if (freeze) this.silence()
    if (!this.ctx || this.ctx.state === 'closed') return
    try {
      this.gate(freeze)
      if (!freeze && this.enabled && this.ctx.state === 'suspended') this.ctx.resume()?.catch(() => {})
    } catch {}
  }
  dispose() {
    this.silence()
    clearTimeout(this.suspendJob)
    if (this.ctx && this.ctx.state !== 'closed') this.ctx.close().catch(() => {})
  }
  tone(freq, target, dur, level, shape = 'sine', at = 0, attack = 0.012, pan = 0, delay = 0) {
    const c = this.ctx
    if (!c || !this.enabled || !this.volume || c.state === 'closed') return
    const t = (at || c.currentTime) + delay
    const node = shape === 'noise' ? c.createBufferSource() : c.createOscillator()
    const a = c.createGain()
    a.gain.setValueAtTime(0.0001, t)
    a.gain.exponentialRampToValueAtTime(Math.max(0.0001, level), t + attack)
    a.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    if (shape === 'noise') {
      node.buffer = this.cloud
      const low = c.createBiquadFilter()
      low.type = 'lowpass'
      low.frequency.setValueAtTime(freq, t)
      low.frequency.exponentialRampToValueAtTime(target, t + dur * 0.76)
      node.connect(low)
      low.connect(a)
    } else {
      node.type = shape
      node.frequency.setValueAtTime(freq, t)
      node.frequency.exponentialRampToValueAtTime(target, t + dur * 0.85)
      node.connect(a)
    }
    if (Math.abs(pan) > 0.001 && c.createStereoPanner) {
      const p = c.createStereoPanner()
      p.pan.value = bounded(pan, -1, 1)
      a.connect(p)
      p.connect(this.score)
    } else a.connect(this.score)
    node.start(t)
    node.stop(t + dur + 0.01)
    this.channels++
  }
  // Two bowed sections, independently detuned and panned, open their filters
  // as each chord swells. Pitch and duration are independent of the render loop.
  strings(notes, at = 0, gain = 0.1, dur = 5, rise = 0.35) {
    const c = this.ctx
    if (!c || !this.enabled || !this.volume || c.state === 'closed') return
    const t = at || c.currentTime
    for (const side of [-1, 1]) {
      const amp = c.createGain(),
        lp = c.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.setValueAtTime(350, t)
      lp.frequency.exponentialRampToValueAtTime(1630, t + dur * rise)
      lp.frequency.exponentialRampToValueAtTime(410, t + dur)
      amp.gain.setValueAtTime(0.00001, t)
      amp.gain.linearRampToValueAtTime(gain * 0.51, t + dur * rise)
      amp.gain.linearRampToValueAtTime(gain * 0.32, t + dur * 0.78)
      amp.gain.exponentialRampToValueAtTime(0.00001, t + dur)
      lp.connect(amp)
      if (c.createStereoPanner) {
        const pan = c.createStereoPanner()
        pan.pan.value = 0.63 * side
        amp.connect(pan)
        pan.connect(this.score)
      } else amp.connect(this.score)
      for (const [k, midi] of notes.entries()) {
        const node = c.createOscillator(),
          start = t + 0.027 * k
        node.setPeriodicWave(this.reed)
        node.frequency.value = hz(midi)
        node.detune.setValueAtTime(side * (4.7 + k * 1.13) - 11, start)
        node.detune.linearRampToValueAtTime(side * (3.6 + k * 0.76), start + 0.27)
        node.detune.linearRampToValueAtTime(side * (2 + k * 0.31), start + dur)
        node.connect(lp)
        node.start(start)
        node.stop(t + dur + 0.02)
      }
    }
  }
  chord(i, at = 0, gain = 1, hold = 4.3, delay = 0) {
    const triad = triads[((i % 8) + 8) % 8]
    triad.forEach((n, k) => {
      const p = hz(n),
        side = k % 2 ? 1 : -1
      const vol = (k === 0 ? 0.096 : k === 1 ? 0.062 : 0.036) * gain
      const onset = delay + k * 0.1
      this.tone(p, p * 1.001, hold * 1.41, vol, 'sine', at, 0.72 + k * 0.08, 0.31 * side, onset)
      this.tone(
        p * 0.995,
        p * 1.004,
        hold * 1.86,
        vol * 0.48,
        'triangle',
        at,
        0.88 + k * 0.16,
        -0.57 * side,
        onset,
      )
      this.tone(p * 2.002, p * 1.998, hold * 1.41, vol * 0.21, 'sine', at, 1.26, side * 0.63, onset)
    })
  }
  bell(n, gain, at = 0, delay = 0) {
    const p = hz(n)
    this.tone(p, p, 2.93, gain, 'sine', at, 0.028, 0.12, delay)
    this.tone(p * 2.004, p * 2.001, 2.16, gain * 0.39, 'sine', at, 0.016, -0.55, delay)
    this.tone(p * 4.12, p * 4.113, 0.88, gain * 0.17, 'sine', at, 0.008, 0.62, delay)
    this.tone(p * 8, p * 0.5, 0.33, gain * 0.25, 'noise', at, 0.01, 0.15, delay)
  }
  flightBeat(k, boost, id, at = 0) {
    const deep = id !== 'contact'
    const measure = Math.floor(k / 8)
    if (k % 8 === 0) {
      this.chord(measure, at, deep ? 0.81 : 1.21)
      this.strings(triads[measure % 8].slice(1), at, deep ? 0.055 : 0.041, deep ? 4.17 : 5.51)
    }
    if (k % 4 === 0) this.bell(cantus[(k / 4) % cantus.length] + (deep ? 0 : 12), 0.037, at, 0.145)
    if (k % 2 === 0) {
      this.tone(76 + boost * 32, 62 + boost * 29, 2.48, 0.083 + boost * 0.052, 'sine', at, 0.46, -0.22)
      this.tone(270 + 320 * boost, 120 + 90 * boost, 2.71, 0.39 + boost * 0.26, 'noise', at, 0.47, 0.1)
      this.tone(222 + boost * 26, 225 + boost * 31, 2.31, 0.018 + boost * 0.013, 'triangle', at, 0.42, 0.63)
    }
    if (deep) {
      this.tone(141, 39, 0.44, k % 2 ? 0.087 : 0.17, 'sine', at, 0.008)
      if (k % 4 === 0) {
        this.tone(477, 90, 1.06, 0.45, 'noise', at, 0.031, -0.21)
        this.tone(80, 31, 1.3, 0.19, 'triangle', at, 0.021, 0.07)
      }
      if (k % 4 === 1) this.tone(1000, 210, 0.43, 0.11, 'noise', at, 0.009, 0.39, 0.16)
      if (k % 8 === 6) this.bell(cantus[Math.floor(k / 4) % 16] + 7, 0.029, at, 0.087)
    }
  }
  flight(t, boost, id) {
    const tick = Math.floor(t / (id === 'contact' ? 0.525 : 0.405))
    if (tick !== this.legTick || id !== this.stamp) this.flightBeat(tick, boost, id)
    this.legTick = tick
    this.stamp = id
  }
  beat(tick, n = 0, at = 0) {
    const base = notes[(tick >> 3) % notes.length]
    const intense = n > 7
    if (tick % 8 === 0) {
      this.chord((tick >> 3) + 2, at, 0.67)
      if (n > 3)
        this.strings(triads[((tick >> 3) + 2) % 8].slice(0, 3), at, intense ? 0.067 : 0.042, 4.84, 0.52)
    }
    if (n >= 3 && tick % 4 === 2) this.bell(cantus[(tick >> 2) % 16], 0.028, at, 0.12)
    if (n >= 8 && tick % 2 === 1)
      this.tone(1212, 208, 0.31, 0.095, 'noise', at, 0.039, tick % 3 ? 0.45 : -0.45, 0.21)
    if (tick % 8 === 0) {
      this.tone(base, base * 0.995, 7.5, 0.138, 'sine', at, 0.74)
      this.tone(base * 3, base * 3.009, 6.9, 0.037, 'triangle', at, 1.4, -0.43)
      this.tone(base * 6.01, base * 6, 6.83, 0.018, 'triangle', at, 1.35, 0.65)
      this.tone(192, 41, 2.07, 0.17, 'noise', at, 0.62, -0.27)
    }
    if (tick % 2 === 0 || intense) this.tone(105, 32, 0.46, 0.11, 'sine', at)
    if (tick % 4 === 0) this.tone(218, 73, 1.7, 0.11, 'noise', at, 0.075)
    if (intense || (n > 3 && tick % 2 === 1))
      this.tone(
        base * (tick % 3 === 0 ? 8 : 4),
        base * 4,
        0.33,
        0.027,
        'triangle',
        at,
        0.063,
        ((tick % 2) - 0.5) * 0.75,
      )
  }
  port(t, power) {
    const beat = Math.floor(t / 0.62)
    if (beat === this.tick) return
    this.tick = beat
    const chords = [
      [38, 45, 52, 57],
      [43, 50, 57, 59],
      [40, 47, 55, 62],
      [36, 43, 50, 59],
    ]
    const c = chords[Math.floor(beat / 8) % 4]
    if (beat % 8 === 0) {
      this.strings(c, 0, 0.058, 5.8, 1.5)
      this.tone(230, 550, 5.5, 0.14, 'noise', 0, 1.8, -0.22)
    }
    if (beat % 4 === 0) this.bell(c[3] + 12, 0.034, 0, 0.165)
    if (beat % 4 === 2) this.bell(c[2] + 12, 0.023)
    if (!power && beat % 2 === 0) this.tone(360, 322, 0.31, 0.046, 'sine')
  }
  update(t, n) {
    const beat = Math.floor(t / 0.48)
    if (beat !== this.tick) this.beat(beat, n)
    this.tick = beat
  }
  cue(type, group = -1, n = 0, at = 0) {
    const pan = [-0.65, 0, 0.65, -0.4, 0.4][group] || 0
    const play = (f, end, d, v, w = 'sine', delay = 0, a = 0.008) =>
      this.tone(f, end, d, v, w, at, a, pan, delay)
    switch (type) {
      case 'duel-fire':
        play(870, 160, 0.18, 0.064, 'triangle', 0, 0.004)
        play(4100, 280, 0.12, 0.121, 'noise')
        play(145, 54, 0.21, 0.09)
        break
      case 'duel-burst':
        play(3200, 165, 0.19, 0.24, 'noise')
        play(119, 52, 0.2, 0.17)
        break
      case 'duel-impact':
        play(159, 35, 0.73, 0.38, 'sine', 0.025)
        play(2720, 191, 0.51, 0.35, 'noise')
        play(794, 94, 1.14, 0.38, 'noise', 0.07, 0.19)
        play(65, 32, 1.35, 0.19, 'triangle', 0.12, 0.045)
        break
      case 'duel-return':
        play(165, 1190, 0.46, 0.17, 'triangle', 0, 0.025)
        play(2400, 390, 0.41, 0.3, 'noise', 0.05)
        this.bell(81, 0.096, at, 0.035)
        this.bell(88, 0.059, at, 0.144)
        break
      case 'duel-dodge':
        play(123, 33, 0.57, 0.132)
        play(80, 2750, 0.39, 0.28, 'noise', 0, 0.113)
        break
      case 'duel-guard':
        play(210, 480, 0.32, 0.07, 'sine', 0.01, 0.04)
        break
      case 'duel-track':
        play(678, 390, 0.29, 0.071)
        play(678, 390, 0.29, 0.064, 'sine', 0.26)
        break
      case 'port-select':
        play(420, 740, 0.12, 0.055)
        break
      case 'port-pass':
        this.bell(74, 0.047, at)
        this.bell(n === 2 ? 86 : 81, 0.058, at, 0.15)
        play(146, 350, 0.62, 0.09, 'sine', 0, 0.08)
        play(160, 1250, 0.76, 0.22, 'noise', 0, 0.19)
        break
      case 'port-miss':
        play(270, 140, 0.55, 0.13, 'triangle')
        break
      case 'port-dock':
        this.strings(n ? [38, 45, 52, 57, 62] : [40, 47, 52, 55], 0, 0.051, 6.3, 0.94)
        this.bell(n ? 81 : 74, 0.055, at, 0.41)
        break
      case 'crossing':
        this.bell(77, 0.047, at)
        play(676, 969, 0.28, 0.054, 'sine', 0, 0.053)
        break
      case 'flight-ghost':
      case 'counter':
        this.bell(81, 0.086, at)
        this.bell(86, 0.051, at, 0.135)
        play(87, 245, 0.67, 0.23, 'triangle', 0.05, 0.17)
        play(118, 2307, 1.3, 0.38, 'noise', 0, 0.41)
        break
      case 'phantom':
        play(3612, 192, 0.88, 0.55, 'noise')
        play(145, 36, 1.26, 0.45)
        this.bell(74, 0.081, at, 0.08)
        break
      case 'mirror':
        this.strings([38, 45, 53, 64], at, 0.083, 6.2, 0.54)
        this.tone(55, 42, 6.8, 0.134, 'sine', at, 1.41)
        break
      case 'opening':
        this.bell(62, 0.1, at)
        this.bell(67, 0.092, at, 0.28)
        this.chord(2, at, 1.16, 6)
        play(451, 98, 2.4, 0.36, 'noise', 0, 0.45)
        break
      case 'flight-scan':
        this.bell(74, 0.11, at)
        this.bell(81, 0.074, at, 0.113)
        play(510, 1450, 0.78, 0.081, 'triangle', 0.023, 0.51)
        break
      case 'depart':
        play(44, 67, 1.66, 0.23)
        play(67, 640, 2.1, 0.51, 'noise', 0, 0.86)
        play(313, 31, 2.72, 0.32, 'triangle', 0.48, 0.61)
        break
      case 'clock':
        play(936, 902, 0.18, 0.068)
        break
      case 'radio':
        play(1700, 410, 0.24, 0.069, 'noise')
        play(830, 869, 0.14, 0.027)
        play(790, 731, 0.13, 0.019, 'sine', 0.084)
        break
      case 'flight-gate':
        this.bell([74, 77, 81, 84, 86][n % 5] || 74, 0.105, at)
        play(388, 107, 1, 0.16, 'noise')
        play(148, 294, 0.64, 0.052, 'triangle')
        break
      case 'flight-lockon':
        play(670, 300, 1.14, 0.134, 'sine', 0, 0.062)
        play(801, 712, 0.146, 0.083, 'triangle')
        play(801, 712, 0.146, 0.083, 'triangle', 0.19)
        play(101, 379, 1.85, 0.125, 'triangle', 0, 0.57)
        play(81, 3122, 1.66, 0.21, 'noise', 0, 0.47)
        break
      case 'flight-escaped':
        play(4269, 102, 1.15, 0.49, 'noise')
        play(1326, 82, 1.36, 0.079, 'triangle')
        play(135, 40, 1, 0.263)
        this.bell(79, 0.077, at, 0.13)
        break
      case 'flight-crossed':
      case 'flight-hit':
        play(134, 27, 1.5, 0.73)
        play(4011, 190, 0.65, 0.47, 'noise')
        play(162, 34, 1.1, 0.27, 'triangle', 0.031)
        play(330, 223, 0.25, 0.11, 'triangle', 0.36)
        break
      case 'flight-miss':
        play(249, 133, 0.52, 0.094, 'triangle')
        play(214, 123, 0.41, 0.061, 'triangle', 0.16)
        break
      case 'flight-near':
        play(3878, 126, 0.64, 0.17, 'noise')
        break
      case 'flight-empty':
        play(654, 152, 0.49, 0.063, 'sine')
        play(1891, 316, 0.52, 0.14, 'noise', 0.1)
        break
      case 'flight-boost':
        play(75, 153, 1.4, 0.137, 'triangle', 0, 0.16)
        play(97, 956, 0.99, 0.47, 'noise', 0, 0.22)
        play(813, 67, 1.13, 0.32, 'noise', 0.21, 0.23)
        break
      case 'flight-failed':
        play(97, 26, 2, 0.53)
        play(471, 46, 1.85, 0.27, 'noise')
        break
      case 'flight-finish':
        this.chord(0, at, 0.84)
        play(108, 72, 3.53, 0.18, 'sine', 0, 0.48)
        break
      case 'rising':
        this.strings([36, 43, 58, 61], at, 0.107, 3.58, 0.61)
        play(34, 216, 2.6, 0.37, 'sine', 0, 1.48)
        play(156, 6021, 2.66, 0.26, 'noise', 0, 1.74)
        play(513, 623, 2.65, 0.071, 'sine', 0, 1.78)
        break
      case 'flyby':
        this.tone(235, 76, 2.3, 0.21, 'triangle', at, 0.51, -0.78)
        this.tone(1298, 174, 2.26, 0.55, 'noise', at, 0.8, 0.79)
        this.tone(356, 56, 2.1, 0.29, 'noise', at, 0.29, -0.71)
        play(64, 27, 2.8, 0.23, 'sine', 0, 0.62)
        break
      case 'rupture':
        this.strings([29, 41, 48, 57], at, 0.092, 4.66, 0.24)
        play(740, 68, 2.58, 0.67, 'noise', 0, 0.07)
        play(87, 23, 3.4, 0.83, 'sine', 0.054, 0.038)
        play(146, 29, 1.5, 0.19, 'triangle', 0.23)
        for (let i = 0; i < 13; i++)
          this.tone(
            3611 - 128 * i,
            180 + i * 22,
            0.38 + i * 0.057,
            0.13,
            'noise',
            at,
            0.03,
            i % 2 ? 0.6 : -0.6,
            i * 0.107,
          )
        break
      case 'horizon':
        this.strings(n ? [38, 50, 57, 65] : [34, 41, 50, 57], at, 0.097, 4.64, 0.49)
        this.strings(
          n ? [41, 48, 57, 65] : [33, 40, 52, 55],
          (at || this.ctx?.currentTime || 0) + 3.2,
          0.087,
          4.85,
          0.31,
        )
        this.chord(n ? 0 : 1, at, 1.62, 6.38)
        this.chord(n ? 5 : 7, at, 1.32, 4.32, 3.28)
        for (const [j, note] of [62, 69, 65, 64, 60, 62].entries())
          this.bell(note + 12, 0.072, at, 0.3 + j * 0.75)
        play(123, 36, 4.16, 0.48, 'sine', 0, 0.19)
        play(753, 56, 2.81, 0.43, 'noise', 0, 0.38)
        break
      case 'click':
        play(545, 437, 0.09, 0.038)
        break
      case 'order':
        play(466, 531, 0.155, 0.107)
        play(720, 812, 0.26, 0.064, 'sine', 0.065)
        play(970, 210, 0.424, 0.06, 'noise')
        break
      case 'cancel':
        play(341, 265, 0.18, 0.09)
        break
      case 'sync':
      case 'reveal':
        play(1021, 1240, 0.58, 0.085)
        play(1544, 1222, 0.6, 0.044, 'sine', 0.145)
        play(1800, 84, 1, 0.095, 'noise')
        break
      case 'start':
        play(180, 192, 0.25, 0.08, 'triangle')
        play(362, 302, 0.52, 0.067, 'triangle', 0.155)
        break
      case 'sweep':
        play(170, 3908, 0.94, 0.32, 'noise', 0, 0.601)
        play(1321, 83, 1.31, 0.164, 'noise', 0.3, 0.328)
        play(220, 1112, 0.81, 0.047, 'sine', 0, 0.384)
        break
      case 'impact':
        play(121, 22, 2.3, 0.96)
        play(8264, 113, 0.79, 0.54, 'noise')
        play(550, 37, 2.81, 0.84, 'noise', 0, 0.056)
        play(93, 31, 1.45, 0.28, 'triangle', 0.084)
        play(753, 65, 1.09, 0.32, 'noise', 0.231)
        break
      case 'perfect':
        play(1477, 1470, 0.67, 0.103, 'sine', 0.136)
      case 'pass':
        play(829, 163, 1.19, 0.24, 'noise')
        play(736, 734, 0.54, 0.099)
        play(1104, 1107, 0.69, 0.073, 'sine', 0.067)
        break
      case 'echo':
        play(1360, 128, 2, 0.25, 'noise')
        play(62, 31, 2.75, 0.46)
        play(185, 742, 2, 0.155, 'triangle', 0, 0.33)
        play(1154, 72, 1.88, 0.095, 'sine', 0.282)
        break
      case 'exit':
        play(93, 35, 3.8, 0.28)
        play(147, 147, 3.61, 0.103, 'triangle', 0, 0.66)
        play(81, 4178, 2.45, 0.29, 'noise', 0, 1.12)
        play(4100, 72, 2.32, 0.31, 'noise', 1.19)
        break
      case 'end':
        play(146, 146, 2.28, 0.099)
        play(n ? 220 : 172, n ? 220 : 172, 2.5, 0.092, 'sine', 0.21)
        break
      case 'launch':
        play(44, 32, 2.23, 0.28)
        play(480, 111, 1.43, 0.25, 'noise', 0, 0.33)
        break
    }
  }
}
