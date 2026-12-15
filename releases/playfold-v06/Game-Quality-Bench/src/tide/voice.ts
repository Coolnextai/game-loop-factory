import type { Design } from './design.ts'
import { waveInfo } from './wave.ts'
export type LineToRead = { scene: 'encounter' | 'ask' | 'forge'; speaker: string; text: string }
export function voiceLine(d: Design): LineToRead | undefined {
  if (d.episode) return { scene: 'encounter', speaker: d.episode.npc, text: d.episode.ask }
  if (d.story !== 'letter') return { scene: 'ask', speaker: d.lines.sender, text: d.lines.ask }
  if (d.cycle !== 'simple') return { scene: 'forge', speaker: '铸铃师 · 朱弦', text: d.lines.smith }
}
export const lineID = (v: LineToRead) => {
  let h = 2166136261
  for (const ch of JSON.stringify([v.scene, v.speaker, v.text]))
    h = Math.imul(h ^ ch.codePointAt(0)!, 16777619)
  return h >>> 0
}
// Bind a clip to both the speaker and the exact caption. Keep the WAV playable by standard readers.
export function bindVoice(bytes: Uint8Array, line: LineToRead) {
  const meta = waveInfo(bytes, 'voice')
  if (meta.voice !== undefined) {
    if (meta.voice !== lineID(line)) throw Error('录音已关联其他台词，请重新配音或选择原始 WAV。')
    return bytes
  }
  const out = new Uint8Array(bytes.length + 12)
  out.set(bytes)
  const view = new DataView(out.buffer)
  view.setUint32(4, out.length - 8, true)
  out.set([112, 102, 118, 111, 4, 0, 0, 0], bytes.length)
  view.setUint32(bytes.length + 8, lineID(line), true)
  return out
}
export function voiceMatches(bytes: Uint8Array | undefined, line?: LineToRead) {
  return !!bytes && !!line && waveInfo(bytes, 'voice').voice === lineID(line)
}
