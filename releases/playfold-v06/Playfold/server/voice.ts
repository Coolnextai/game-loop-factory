import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { accessSync, constants } from 'node:fs'
import { waveInfo } from '../src/tide/wave.ts'
import type { Tool } from '../src/tide/media.ts'

const speakers = { 'system-tingting': 'Tingting', 'system-eddy': 'Eddy (Chinese (China mainland))' } as const
export function systemVoices(): Tool[] {
  if (process.platform !== 'darwin' || process.env.PLAYFOLD_SYSTEM_VOICES === 'off') return []
  try {
    accessSync('/usr/bin/say', constants.X_OK)
  } catch {
    return []
  }
  return Object.keys(speakers).map(id => ({
    kind: 'voice',
    remote: false,
    id,
    label: id === 'system-tingting' ? '婷婷 · 系统中文' : 'Eddy · 系统中文',
  }))
}
// Only fixed, locally installed voices. Text is sent via stdin, never parsed as a shell command or option.
export async function renderVoice(id: string, script: string, prompt: string, signal: AbortSignal) {
  if (!systemVoices().some(v => v.id === id)) throw Error('本机中文朗读不可用，请选择其他来源。')
  if (typeof script !== 'string' || !script.trim() || script.length > 100 || /[\[\]\x00-\x1f]/.test(script))
    throw Error('中文朗读需要 1 至 100 字的单行对白，不支持控制指令。')
  const actor = speakers[id as keyof typeof speakers]
  const rate = /慢|舒缓|从容/.test(prompt) ? 150 : /快|急|紧张/.test(prompt) ? 228 : 185
  const dir = await mkdtemp(join(tmpdir(), 'playfold-speech-'))
  const target = join(dir, 'dialogue.wav')
  try {
    signal.throwIfAborted()
    await new Promise<void>((resolve, reject) => {
      const job = execFile(
        '/usr/bin/say',
        ['-v', actor, '-r', String(rate), '--data-format=LEI16@24000', '-o', target],
        { signal, timeout: 20000, maxBuffer: 8192 },
        err => (err ? reject(err) : resolve()),
      )
      job.stdin?.on('error', reject)
      job.stdin?.end(script + '\n')
    })
    const bytes = await readFile(target)
    waveInfo(bytes, 'voice')
    return bytes
  } catch {
    throw Error(signal.aborted ? '朗读已中止。' : '本机未能完成朗读，请检查系统语音或换用其他来源。')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
