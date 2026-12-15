import { waveInfo, type AudioKind } from './wave.ts'
import { voiceLine, voiceMatches } from './voice.ts'
import { waveFor } from './media.ts'
import { Chimes } from '../bell/sound.ts'
import type { Game } from './world.ts'
import { mapping } from './cues.ts'
const melody = [4, 7, 12, 7, 2, 0, 2, 7, 9, 12, 16, 19, 12, 9, 7, 0]
export class Song extends Chimes {
  private decoded = new Map<string, AudioBuffer>()
  private backing?: { id: string; source: AudioBufferSourceNode }
  private cues = new Set<AudioBufferSourceNode>()
  private playFile(id: string, kind: AudioKind, offset = 0) {
    if (!this.active || !this.ctx || !this.bus) return
    let buffer = this.decoded.get(id)
    if (!buffer) {
      const raw = waveFor(id)
      if (!raw) return
      const meta = waveInfo(raw, kind)
      const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength)
      buffer = this.ctx.createBuffer(meta.channels, meta.frames, meta.rate)
      for (let ch = 0; ch < meta.channels; ch++) {
        const out = buffer.getChannelData(ch)
        for (let i = 0; i < meta.frames; i++)
          out[i] = v.getInt16(meta.offset + (i * meta.channels + ch) * 2, true) / 32768
      }
      this.decoded.set(id, buffer)
    }
    const src = this.ctx.createBufferSource(),
      gain = this.ctx.createGain()
    src.buffer = buffer
    src.loop = kind === 'music'
    gain.gain.value = src.loop ? 0.41 : kind === 'voice' ? 1 : 0.61
    src.connect(gain)
    gain.connect(this.bus)
    src.onended = () => {
      src.disconnect()
      gain.disconnect()
      this.cues.delete(src)
    }
    src.start(0, offset % buffer.duration)
    return src
  }
  private speech?: AudioBufferSourceNode
  get speaking() {
    return !!this.speech && this.ctx?.state === 'running'
  }
  speak(g: Game) {
    this.hush()
    const id = g.d.materials?.voice,
      line = voiceLine(g.d)
    if (id && line?.scene === g.screen && voiceMatches(waveFor(id), line)) {
      const source = this.playFile(id, 'voice')
      this.speech = source
      source?.addEventListener(
        'ended',
        () => {
          if (this.speech === source) this.speech = undefined
        },
        { once: true },
      )
    }
  }
  hush() {
    this.speech?.stop()
    this.speech = undefined
  }
  silence() {
    this.hush()
    this.backing?.source.stop()
    this.backing = undefined
    for (const s of this.cues) s.stop()
    this.cues.clear()
  }
  override mute() {
    this.silence()
    super.mute()
  }
  override dispose() {
    this.silence()
    this.decoded.clear()
    super.dispose()
  }
  pulse(g: Game) {
    if (!this.active) return
    const { music, sfx } = g.d.materials || {}
    if (this.backing && (this.backing.id !== music || g.screen !== 'play')) this.silence()
    if (music && !this.backing && g.screen === 'play') {
      const source = this.playFile(music, 'music', g.local / 60)
      if (source) this.backing = { id: music, source }
    }
    let custom = false
    for (let i = g.logs.length - 1; i >= 0 && g.logs[i].at === g.t; i--) {
      const event = g.logs[i].kind
      if (sfx && ['skill', 'jump', 'pick', 'chain'].includes(event)) {
        if (custom || this.cues.size >= 4) continue
        const effect = this.playFile(sfx, 'sfx')
        if (effect) {
          this.cues.add(effect)
          custom = true
          continue
        }
      }
      const k = mapping[event]
      if (k) this.cue(k, g.stage.i + g.step)
    }
    if (!this.backing && g.screen === 'play' && g.local % 24 === 0) {
      const u = Math.floor(g.local / 24),
        k = melody[(u + g.stage.i * 3) % melody.length]
      if (g.stage.i === 4 && g.port && u % 2 === 0) {
        this.note(k + 12, 0.8, 0.029, 0.1)
        this.note(k + 19, 0.91, 0.011, 0.21)
      }
      if (g.d.music === 'bells') {
        this.note(k, 1.3, 0.052)
        this.note(k + 12, 0.44, 0.018, 0.06)
      } else {
        this.note(k - 12, 0.67, 0.037, 0, 'triangle')
        this.note(k + 7, 1.12, 0.012, 0.08)
      }
      if (u % 4 === 0) this.note([-24, -20, -27, -29][Math.floor(u / 4) % 4], 2.4, 0.084)
    }
  }
}
