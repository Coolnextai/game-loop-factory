import type { Design } from '../tide/design.ts'
import type { FileAsset, Medium } from '../tide/media.ts'
import { type Line, start } from './line.ts'
import { materialChange } from './materials.ts'

// Only a live user request can register a generator. The server, project files
// and recovered jobs only see the requested kinds, never a credential or a call.
type Render = (d: Design, signal: AbortSignal, show: (message: string) => void) => Promise<FileAsset[]>
const requests = new Map<string, { render: Render; inflight?: Promise<Line> }>()
export function queueMedia(p: Line, kinds: Medium[], render: Render): Line {
  requests.set(p.id, { render })
  if (requests.size > 40) requests.delete(requests.keys().next().value!)
  return { ...p, mediaPlan: [...new Set(kinds)] }
}
export function finishMedia(p: Line, signal: AbortSignal, show: (message: string) => void): Promise<Line> {
  if (!p.mediaPlan?.length || p.stopped !== '等待切片素材' || !p.deliveries.scope) return Promise.resolve(p)
  const request = requests.get(p.id)
  if (!request)
    return Promise.resolve({
      ...p,
      mediaPlan: undefined,
      issue: '素材请求已中断。可重新指定素材，或继续使用内置资源。',
    })
  if (request.inflight) return request.inflight
  const base = { ...p, mediaPlan: undefined, stopped: undefined }
  request.inflight = (async () => {
    try {
      const files = await request.render(p.d, signal, show)
      signal.throwIfAborted()
      const next = materialChange(base, files, undefined, true)
      return p.q.mode === 'pro' ? next : start(next)
    } catch (error) {
      return { ...base, issue: error instanceof Error ? error.message : '切片素材未生成，请检查模型配置。' }
    } finally {
      requests.delete(p.id)
    }
  })()
  return request.inflight
}
