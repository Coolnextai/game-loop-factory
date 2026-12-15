import { useEffect, useRef, useState } from 'react'
import { type Space } from './core/project.ts'
import { api } from './storage.ts'
import { ticket, runAuto, type Delivery, type LiveJob } from './core/autopilot.ts'
export type Jobs = Record<string, LiveJob>
export function useAutomatic(w: Space, server: boolean, blocked: boolean, receive: (job: Delivery) => void) {
  const [status, show] = useState<Jobs>({})
  const fresh = useRef(receive)
  fresh.current = receive
  const pending = w.list.filter(p => !!ticket(p))
  const mapping = pending.map(p => ({ id: p.id, ticket: ticket(p) }))
  const keys = JSON.stringify(mapping)
  useEffect(() => {
    if (blocked || !pending.length) {
      show({})
      return
    }
    const ctl = new AbortController(),
      sig = ctl.signal
    const first = pending[0],
      id = first.id
    let timer = 0
    async function poll() {
      try {
        const list = (await api('automatic', 'POST', mapping, sig)) as { id: string; job: LiveJob }[]
        if (sig.aborted) return
        const progress: Jobs = {}
        for (const r of list) {
          progress[r.id] = r.job
          if (r.job.delivery) fresh.current(r.job.delivery)
        }
        show(progress)
      } catch (e) {
        if (sig.aborted) return
        show({
          [id]: {
            ticket: ticket(first),
            status: 'failed',
            detail: '后台状态暂不可用，将自动重连。',
            index: 0,
            total: 1,
          },
        })
      }
      if (!sig.aborted) timer = window.setTimeout(poll, 390)
    }
    async function browser() {
      let index = 0
      const key = ticket(first)
      try {
        const job = await runAuto(first, async detail => {
          sig.throwIfAborted()
          show({
            [id]: {
              ticket: key,
              status: 'running',
              detail,
              index: ++index,
              total: 4 + first.auto!.rounds * 9 * (first.auto!.continuous ? 3 : 1),
            },
          })
          await new Promise(ok => window.setTimeout(ok, 26))
          sig.throwIfAborted()
        })
        if (!sig.aborted) fresh.current(job)
      } catch (error) {
        if (!sig.aborted)
          show({
            [id]: {
              ticket: key,
              status: 'failed',
              detail: '本次已停止。' + (error instanceof Error ? error.message : ''),
              index,
              total: index + 1,
            },
          })
      }
    }
    if (server) void poll()
    else void browser()
    return () => {
      ctl.abort()
      clearTimeout(timer)
    }
  }, [keys, server, blocked])
  return status
}
