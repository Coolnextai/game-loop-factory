import { customVisual, installMedia } from '../tide/media.ts'
import { fetchArt } from '../tide/art.ts'
import { renderSight } from './bench/screen.ts'
import { finishMedia } from './commissionMedia.ts'
import { useState, useEffect, useRef } from 'react'
import type { Space } from '../core/project.ts'
import { api } from '../storage.ts'
import { type Line, type Pulse, produce, waiting } from './line.ts'
export function useTide(
  w: Space,
  server: boolean,
  blocked: boolean,
  receive: (id: string, token: string, p: Line, clientWrite: boolean) => void,
) {
  const [state, show] = useState<Record<string, Pulse>>({})
  const onResult = useRef(receive)
  onResult.current = receive
  const active = w.pipeline?.projects.filter(x => x.job) || []
  const rows = active.map(p => ({ id: p.id, token: p.job!.token }))
  const key = JSON.stringify(rows)
  useEffect(() => {
    if (!rows.length) {
      show({})
      return
    }
    if (blocked) return
    const ctrl = new AbortController(),
      signal = ctrl.signal
    const first = active[0],
      job = first.job!
    let timer = 0
    async function accept(id: string, token: string, p: Line) {
      const result = await finishMedia(p, signal, status => {
        if (!signal.aborted)
          show(prev => ({ ...prev, [id]: { ...waiting(p), token, status, nodes: ['visual', 'sound'] } }))
      })
      // Measure new custom scenes in the browser before the next background
      // job starts. A failed decode can never fall back to the stock art score.
      if (
        !signal.aborted &&
        result !== p &&
        result.job &&
        result.q.mode === 'auto' &&
        result.order.workflow === 'staged' &&
        customVisual(result.d.materials) &&
        !result.locks.includes('signal') &&
        result.d.signal !== 'stage'
      ) {
        const progress = (status: string) => {
          if (!signal.aborted)
            show(prev => ({ ...prev, [id]: { ...waiting(p), token, status, nodes: ['audit'] } }))
        }
        try {
          progress('质量 Bench · 载入切片素材')
          const [atlas] = await Promise.all([fetchArt(), installMedia(result.media, true)])
          const sight = await renderSight(result.d, atlas, signal, progress)
          if (!signal.aborted) onResult.current(id, token, { ...result, job: { ...result.job, sight } }, true)
          return
        } catch {
          if (signal.aborted) return
          progress('实机预警待复测，保留当前样式')
        }
      }
      if (!signal.aborted) onResult.current(id, token, result, result !== p)
    }
    async function refresh() {
      try {
        const updates = (await api('tide', 'POST', rows, signal)) as Pulse[]
        if (signal.aborted) return
        const next: Record<string, Pulse> = {}
        for (const u of updates) {
          if (u.finish) await accept(u.id, u.token, u.finish)
          else next[u.id] = u
        }
        show(next)
      } catch {
        if (!signal.aborted) show({ [first.id]: { ...waiting(first), status: '正在重新连接本机任务' } })
      }
      if (!signal.aborted) timer = window.setTimeout(refresh, 125)
    }
    async function local() {
      try {
        const result = await produce(first, async u => {
          signal.throwIfAborted()
          show({ [first.id]: u })
          await new Promise(ok => window.setTimeout(ok, u.nodes.includes('rsi') ? 85 : 218))
          signal.throwIfAborted()
        })
        if (!signal.aborted) await accept(first.id, job.token, result)
      } catch (e) {
        if (!signal.aborted)
          onResult.current(
            first.id,
            job.token,
            {
              ...first,
              job: undefined,
              issue: e instanceof Error ? e.message : '本地制作中断。',
            },
            true,
          )
      }
    }
    if (server) void refresh()
    else void local()
    return () => {
      ctrl.abort()
      clearTimeout(timer)
    }
  }, [key, server, blocked])
  return state
}
