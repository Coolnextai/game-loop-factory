import { fingerprint, type Design } from '../../tide/design.ts'
import { assetsFor, selectedSky } from '../../tide/media.ts'
import { take } from '../../tide/pilot.ts'
import type { Atlas } from '../../tide/art.ts'
import { measureReel, probeFrames } from '../measure.ts'
import { type Sight, alignShots, cameras, sightKey, validateSight, type CrossSection } from './sight.ts'

export async function renderSight(
  d: Design,
  atlas: Atlas,
  signal: AbortSignal,
  step: (note: string) => void,
) {
  const ready = () => {
    signal.throwIfAborted()
    assetsFor(d)
    if (d.materials?.scene && !selectedSky(d.materials)?.naturalWidth)
      throw Error('请等待当前背景解码完成后重试。')
  }
  ready()
  const traces: CrossSection[][] = []
  for (const [i, c] of cameras.entries()) {
    const trace = take(d, c.actor, c.seed)
    const results = await measureReel(trace, atlas, signal, (index, n) => {
      ready()
      step((i ? '复验' : '初筛') + '预警画面 ' + index + ' / ' + n)
    })
    traces.push(alignShots(results))
  }
  const data = { scene: sightKey(d), train: traces[0], test: traces[1] }
  validateSight(data, d)
  return data
}

export async function sampleBrowser(
  d: Design,
  atlas: Atlas,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  progress: (s: string) => void,
) {
  signal.throwIfAborted()
  progress('测量当前浏览器的 120 个帧间隔…')
  const warm = await probeFrames(canvas, take(d, 'keeper', 17), atlas, signal)
  let sight: Sight | undefined
  let warning = ''
  try {
    sight = await renderSight(d, atlas, signal, progress)
  } catch (e) {
    signal.throwIfAborted()
    warning = e instanceof Error ? e.message : '暂无可用预警帧。'
  }
  signal.throwIfAborted()
  return { local: { id: fingerprint(d), warm, sight }, warning }
}
