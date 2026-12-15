import type { Design } from '../tide/design.ts'
import { type Atlas } from '../tide/art.ts'
import { paint, type CueInk } from '../tide/paint.ts'
import { type Game, create, tick } from '../tide/world.ts'
import type { Take } from '../tide/pilot.ts'
import { ratio } from '../tide/signals.ts'

const linear = Array.from({ length: 256 }, (_, i) => {
  const u = i / 255
  return u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4
})
const y = (raw: Uint8ClampedArray, k: number) =>
  linear[raw[k]] * 0.2126 + linear[raw[k + 1]] * 0.7152 + linear[raw[k + 2]] * 0.0722
export type Shot = {
  time: number
  i: number
  hit: number
  n: number
  percent: number
  sweep: boolean
  blocked: number
}
export type PixelCheck = {
  key: Design['signal']
  hits: number
  total: number
  percent: number
  shots: Shot[]
}
// Compare the same rendered world with/without its warning stroke, including live foreground occlusion.
// A radial bin passes if any ink in its 18 px cross-section reaches the working contrast threshold.
export function sampleInk(
  raw: Uint8ClampedArray,
  bg: Uint8ClampedArray,
  w: number,
  h: number,
  ink: CueInk,
  ox: number,
  oy: number,
  scale: number,
) {
  let n = 0,
    hit = 0,
    blocked = 0
  const { x, y: cy, r, sweep } = ink
  for (let i = 0; i < 48; i++) {
    const k = (i + 0.5) / 48,
      angle = k * 2 * Math.PI
    const dx = sweep ? 0 : Math.cos(angle),
      dy = sweep ? 1 : Math.sin(angle)
    const ax = sweep ? 1280 * k : x + dx * r,
      ay = cy + dy * r
    if (ax < 9 || ax > 1271 || ay < 9 || ay > 711) continue
    n++
    let peak = 1
    for (let offset = -9; offset <= 9; offset++) {
      const u = Math.floor((ax + dx * offset) * scale) - ox,
        v = Math.floor((ay + dy * offset) * scale) - oy
      if (u < 0 || u >= w || v < 0 || v >= h) continue
      const j = (v * w + u) * 4
      peak = Math.max(peak, ratio(y(raw, j), y(bg, j)))
    }
    if (peak >= 3) hit++
    if (peak < 1.05) blocked++
  }
  return { hit, n, blocked, sweep, percent: Math.round((100 * hit) / Math.max(1, n)) }
}
export function keyTimes(r: Take) {
  const seen = new Set<string>()
  return r.game.logs
    .filter(x => {
      if (x.kind !== 'warn') return false
      const key = x.i + '-' + x.note
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .flatMap(x => [x.at + 8, x.at + 39])
    .filter(t => t < r.trace.length)
    .sort((a, b) => a - b)
}
export function check(
  c: CanvasRenderingContext2D,
  frame: Game,
  a: Atlas,
  signal: Design['signal'],
): Shot | undefined {
  const g = { ...frame, d: { ...frame.d, signal } }
  let ink: CueInk | undefined
  paint(c, g, a, {
    hud: true,
    measure: z => {
      ink = z
    },
  })
  if (!ink) return
  const scale = c.canvas.width / 1280
  const rr = ink.r + 13
  const x = ink.sweep ? 0 : Math.max(0, Math.floor((ink.x - rr) * scale))
  const y = Math.max(0, Math.floor((ink.y - rr) * scale))
  const w = ink.sweep ? c.canvas.width : Math.min(c.canvas.width - x, Math.ceil((ink.x + rr) * scale) - x)
  const h = Math.min(c.canvas.height - y, Math.ceil((ink.y + rr) * scale) - y)
  const full = c.getImageData(x, y, w, h).data
  paint(c, g, a, { hud: true, omitCue: true })
  const bg = c.getImageData(x, y, w, h).data
  return { ...sampleInk(full, bg, w, h, ink, x, y, scale), time: frame.t, i: frame.stage.i }
}
export async function measureReel(
  r: Take,
  a: Atlas,
  signal: AbortSignal,
  onStep: (i: number, n: number) => void,
) {
  const canvas = document.createElement('canvas')
  canvas.width = 960
  canvas.height = 540
  const c = canvas.getContext('2d', { willReadFrequently: true })
  if (!c) throw Error('当前浏览器无法读取实机合成帧。')
  const frames = keyTimes(r)
  const g = create(r.d, r.seed, r.entry)
  const rows: PixelCheck[] = (['plain', 'ink', 'stage'] as const).map(key => ({
    key,
    hits: 0,
    total: 0,
    percent: 0,
    shots: [],
  }))
  for (const [i, t] of frames.entries()) {
    signal.throwIfAborted()
    while (g.t < t && g.screen !== 'won' && g.screen !== 'lost') tick(g, r.trace[g.t])
    for (const row of rows) {
      const result = check(c, g, a, row.key)
      if (!result) continue
      row.shots.push(result)
      row.hits += result.hit
      row.total += result.n
    }
    onStep(i + 1, frames.length)
    await new Promise(resolve => setTimeout(resolve, 12))
  }
  for (const row of rows) {
    row.percent = Math.round((100 * row.hits) / Math.max(1, row.total))
    row.shots.sort((a, b) => a.percent - b.percent || a.time - b.time)
  }
  canvas.width = canvas.height = 1
  return rows
}

// A foreground, real-time frame probe under the current browser. This is a
// warm in-app sample. Cold load, device memory and experience still need QA.
export async function probeFrames(canvas: HTMLCanvasElement, reel: Take, a: Atlas, signal: AbortSignal) {
  const c = canvas.getContext('2d')
  if (!c) throw Error('无法启动实机采样。')
  const g = create(reel.d, reel.seed, reel.entry)
  const intervals: number[] = []
  let last = 0
  const draw = (now: number) => {
    if (document.hidden) throw Error('请保持窗口在前台，重新采样。')
    if (last) intervals.push(now - last)
    last = now
    // Spread samples across the segment, re-simulating the recorded inputs.
    const end = Math.floor((reel.trace.length * intervals.length) / 120)
    while (g.t < end && g.screen !== 'won' && g.screen !== 'lost') tick(g, reel.trace[g.t])
    paint(c, g, a, { hud: true })
  }
  await new Promise<void>((resolve, reject) => {
    let id = 0
    const abort = () => {
      cancelAnimationFrame(id)
      reject(new DOMException('已停止采样', 'AbortError'))
    }
    if (signal.aborted) return abort()
    signal.addEventListener('abort', abort, { once: true })
    const loop = (t: number) => {
      try {
        draw(t)
        if (intervals.length === 120) {
          signal.removeEventListener('abort', abort)
          resolve()
        } else id = requestAnimationFrame(loop)
      } catch (e) {
        signal.removeEventListener('abort', abort)
        reject(e)
      }
    }
    id = requestAnimationFrame(loop)
  })
  intervals.sort((x, y) => x - y)
  return {
    frame: Math.round(100 * intervals[Math.ceil(intervals.length * 0.95) - 1]) / 100,
    frames: intervals.length,
  }
}
