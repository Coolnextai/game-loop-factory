import { useState, useEffect, useRef } from 'react'
import type { Space } from '../core/project.ts'
import { api } from '../storage.ts'
import { type Line, type Pulse, produce, waiting } from './line.ts'
export function useTide(
  w: Space,
  server: boolean,
  blocked: boolean,
  receive: (id: string, token: string, p: Line) => void,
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
    async function refresh() {
      try {
        const updates = (await api('tide', 'POST', rows, signal)) as Pulse[]
        if (signal.aborted) return
        const next: Record<string, Pulse> = {}
        for (const u of updates) {
          if (u.finish) onResult.current(u.id, u.token, u.finish)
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
        if (!signal.aborted) onResult.current(first.id, job.token, result)
      } catch (e) {
        if (!signal.aborted)
          onResult.current(first.id, job.token, {
            ...first,
            job: undefined,
            issue: e instanceof Error ? e.message : '本地制作中断。',
          })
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
