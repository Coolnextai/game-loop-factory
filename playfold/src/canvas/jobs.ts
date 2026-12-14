import { useEffect, useRef, useState } from 'react'
import type { Space } from '../core/project.ts'
import { api } from '../storage.ts'
import { execute, type Book, type Live } from './flow.ts'
export type Deliver = (id: string, token: string, book: Book) => void
export function useLine(w: Space, server: boolean, blocked: boolean, receive: Deliver) {
  const [progress, setProgress] = useState<Record<string, Live>>({})
  const current = useRef(receive)
  current.current = receive
  const pending = (w.desk?.books || []).filter(b => b.job)
  const rows = pending.map(b => ({ id: b.id, token: b.job!.token }))
  const ids = JSON.stringify(rows)
  useEffect(() => {
    if (!pending.length) {
      setProgress({})
      return
    }
    if (blocked) return
    const controller = new AbortController(),
      signal = controller.signal
    const first = pending[0],
      id = first.id,
      token = first.job!.token
    let timer = 0
    async function poll() {
      try {
        const updates = (await api('line', 'POST', rows, signal)) as Live[]
        if (signal.aborted) return
        const active: Record<string, Live> = {}
        for (const row of updates) {
          if (row.finish) current.current(row.id, row.token, row.finish)
          else active[row.id] = row
        }
        setProgress(active)
      } catch {
        if (signal.aborted) return
        setProgress({
          [id]: {
            id,
            token,
            done: [],
            node: 'idea',
            step: '正在重新连接本机制作任务',
            round: 0,
            total: first.job!.rounds,
            tests: 0,
          },
        })
      }
      if (!signal.aborted) timer = window.setTimeout(poll, 150)
    }
    async function browser() {
      try {
        const next = await execute(first, async pulse => {
          signal.throwIfAborted()
          setProgress({ [id]: pulse })
          await new Promise(ok => window.setTimeout(ok, 24))
          signal.throwIfAborted()
        })
        if (!signal.aborted) current.current(id, token, next)
      } catch (e) {
        if (!signal.aborted)
          current.current(id, token, {
            ...first,
            job: undefined,
            error: e instanceof Error ? e.message : '制作未完成。',
          })
      }
    }
    if (server) void poll()
    else void browser()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [ids, server, blocked])
  return progress
}
