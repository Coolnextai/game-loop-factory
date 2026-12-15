import type { Design } from '../../tide/design.ts'
import { mapping } from '../../tide/cues.ts'
import { bytesOf, slots, type FileAsset } from '../../tide/media.ts'
import type { Stamp, EventKind } from '../../tide/world.ts'
import { waveInfo, type AudioKind } from '../../tide/wave.ts'
import { voiceLine, lineID } from '../../tide/voice.ts'

// Inspect the event routes the real player uses. These checks cannot hear a
// speaker, assess a composition or prove end-to-end device latency.
const essential = new Set<EventKind>(['warn', 'strike', 'harm', 'miss', 'clear', 'won', 'lost'])
export function cueStats(logs: Stamp[]) {
  let events = 0,
    routed = 0
  for (const { kind, at } of logs)
    if (essential.has(kind) && at > 0) {
      events++
      if (mapping[kind]) routed++
    }
  return { events, routed }
}

export function inspectWave(raw: Uint8Array, kind: AudioKind) {
  const { offset, channels, frames, rate, voice } = waveInfo(raw, kind)
  const data = new DataView(raw.buffer, raw.byteOffset + offset, frames * channels * 2)
  const count = frames * channels
  let peak = 0,
    clipped = 0,
    start = -1,
    sum = 0
  for (let i = 0; i < count; i++) {
    const amplitude = Math.abs(data.getInt16(i * 2, true))
    peak = Math.max(peak, amplitude)
    sum += amplitude * amplitude
    if (amplitude >= 32767) clipped++
    if (start < 0 && amplitude >= 328) start = Math.floor(i / channels)
  }
  return {
    kind,
    durationMs: Math.round((1000 * frames) / rate),
    onsetMs: start < 0 ? undefined : Math.round((1000 * start) / rate),
    peak,
    clipped,
    count,
    rmsDb: sum ? Math.round(200 * Math.log10(Math.sqrt(sum / count) / 32768)) / 10 : undefined,
    voice,
  }
}
const cache = new WeakMap<FileAsset, ReturnType<typeof inspectWave>>()
export function audioFiles(d: Design, files: FileAsset[] = []) {
  const problems: string[] = [],
    warnings: string[] = []
  const tracks: ReturnType<typeof inspectWave>[] = []
  const line = voiceLine(d)
  for (const kind of ['music', 'sfx', 'voice'] as const) {
    const id = d.materials?.[kind]
    if (!id) continue
    const file = files.find(f => f.id === id && f.kind === kind)
    if (!file) {
      problems.push(slots[kind] + '文件缺失')
      continue
    }
    const m = cache.get(file) ?? inspectWave(bytesOf(file.data), kind)
    cache.set(file, m)
    tracks.push(m)
    if (!m.peak) problems.push(slots[kind] + '全程静音')
    else if (m.rmsDb !== undefined && m.rmsDb < -48) warnings.push(slots[kind] + '电平偏低')
    if (m.clipped * 100 >= m.count) warnings.push(slots[kind] + '满幅采样 ≥ 1%，请检查削波')
    if (kind === 'sfx' && m.onsetMs !== undefined && m.onsetMs > 150)
      warnings.push('音效起音延迟 ' + m.onsetMs + ' ms')
    if (kind === 'voice' && (!line || m.voice !== lineID(line))) problems.push('配音与当前角色或台词不匹配')
  }
  return { tracks, problems, warnings }
}
