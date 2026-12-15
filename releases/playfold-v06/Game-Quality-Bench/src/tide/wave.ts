// Uncompressed PCM keeps the offline player independent of browser codecs.
export type AudioKind = 'music' | 'sfx' | 'voice'
export type WaveInfo = {
  voice?: number
  rate: number
  channels: number
  frames: number
  offset: number
  duration: number
}
const fail = (): never => {
  throw Error(
    '需要 16 位 PCM WAV，单声道或双声道，8–48 kHz。配乐上限 32 秒，配音上限 32 秒，音效上限 4 秒，单个文件不超过 4.2 MB。',
  )
}
export function waveInfo(data: Uint8Array, kind: AudioKind): WaveInfo {
  if (data.length < 44 || data.length > 4200000) return fail()
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const u = (i: number) => v.getUint32(i, true)
  const s = (i: number) => v.getUint16(i, true)
  const tag = (i: number) => String.fromCharCode(...data.subarray(i, i + 4))
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE' || u(4) + 8 !== data.length) return fail()
  let voice: number | undefined
  let channels = 0,
    rate = 0,
    frames = 0,
    offset = 0,
    chunks = 0
  for (let i = 12; i < data.length; ) {
    if (i + 8 > data.length || ++chunks > 64) return fail()
    const size = u(i + 4),
      p = i + 8,
      end = p + size + (size % 2)
    if (end > data.length) return fail()
    if (tag(i) === 'fmt ') {
      if (rate || size < 16 || s(p) !== 1 || s(p + 14) !== 16) return fail()
      channels = s(p + 2)
      rate = u(p + 4)
      if (
        channels < 1 ||
        channels > 2 ||
        rate < 8000 ||
        rate > 48000 ||
        u(p + 8) !== rate * 2 * channels ||
        s(p + 12) !== channels * 2
      )
        return fail()
    } else if (tag(i) === 'pfvo') {
      if (size !== 4 || voice !== undefined || kind !== 'voice') return fail()
      voice = u(p)
    } else if (tag(i) === 'data') {
      if (!rate || offset || !size || size % (channels * 2)) return fail()
      frames = size / (channels * 2)
      offset = p
    }
    i = end
  }
  const duration = frames / rate
  if (!offset || duration < (kind === 'music' ? 1 : 0.03) || duration > (kind === 'sfx' ? 4 : 32))
    return fail()
  return { rate, frames, channels, offset, duration, ...(voice !== undefined ? { voice } : {}) }
}
export function toWave(pcm: Float32Array, rate: number) {
  const data = new Uint8Array(44 + pcm.length * 2)
  const v = new DataView(data.buffer)
  const tag = (i: number, s: string) => data.set(new TextEncoder().encode(s), i)
  const u = (i: number, x: number) => v.setUint32(i, x, true)
  const s = (i: number, x: number) => v.setUint16(i, x, true)
  tag(0, 'RIFF')
  u(4, data.length - 8)
  tag(8, 'WAVEfmt ')
  u(16, 16)
  s(20, 1)
  s(22, 1)
  u(24, rate)
  u(28, rate * 2)
  s(32, 2)
  s(34, 16)
  tag(36, 'data')
  u(40, pcm.length * 2)
  let peak = 0.01
  for (const x of pcm) peak = Math.max(peak, Math.abs(x))
  const gain = 0.79 / peak
  for (let i = 0; i < pcm.length; i++)
    v.setInt16(44 + i * 2, Math.round(Math.tanh(pcm[i] * gain) * 32767), true)
  return data
}
export function waveform(data: Uint8Array, kind: AudioKind, cols = 96) {
  const { offset, frames, channels, duration } = waveInfo(data, kind)
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const bins = Array.from({ length: cols }, () => 0)
  let peak = 0
  for (let i = 0; i < frames * channels; i++) {
    const x = Math.abs(v.getInt16(offset + i * 2, true))
    const idx = Math.floor((i * cols) / (frames * channels))
    bins[idx] = Math.max(x, bins[idx])
    peak = Math.max(x, peak)
  }
  return { duration, bins: bins.map(n => n / Math.max(1, peak)) }
}
