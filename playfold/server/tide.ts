import type { DatabaseSync } from 'node:sqlite'
import type { Space } from '../src/core/project.ts'
import { checkSpace } from '../src/core/validate.ts'
import { produce, type Line, type Pulse, combine, waiting } from '../src/pipeline/line.ts'

// The queue is rebuilt from SQLite on startup. Only the currently scheduled token can publish.
// A stage is pure, so a pause or restart can rerun a partially completed stage without an external call.
export function tideJobs(db: DatabaseSync, load: () => { seq: number; space?: Space }, max: number) {
  const pending = new Map<string, Pulse>()
  const queued = new Map<string, Line>()
  let busy = false,
    closed = false
  function replace(w: Space, fn: (p: Line) => Line): Space {
    const s = w.pipeline
    if (!s) return w
    const next = { ...w, pipeline: { ...s, projects: s.projects.map(fn) } }
    checkSpace(next)
    return next
  }
  function merge(w: Space) {
    if (!w.pipeline?.projects.some(p => p.job)) return w
    const old = load().space?.pipeline?.projects
    return replace(w, p => {
      const prev = old?.find(x => x.id === p.id)
      return p.job && prev?.completed === p.job.token ? combine(p, prev) : p
    })
  }
  function publish(target: Line, answer: Line) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const { space, seq } = load()
      const token = target.job!.token
      const curr = space?.pipeline?.projects.find(p => p.id === target.id)
      if (!space || curr?.job?.token !== token) throw Error('任务已更新。')
      const out = replace(space, p =>
        p === curr ? combine(curr, { ...answer, completed: token, job: undefined }) : p,
      )
      const data = JSON.stringify(out)
      if (Buffer.byteLength(data) > max - 1024) throw Error('工作区容量已满，请先导出项目。')
      db.prepare('UPDATE space SET value=? WHERE id=1 AND seq=?').run(data, seq)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  async function run() {
    if (busy || closed) return
    busy = true
    try {
      while (queued.size && !closed) {
        const x = queued.values().next().value!
        const id = x.id,
          token = x.job!.token
        queued.delete(id)
        const current = () => !closed && pending.get(id)?.token === token
        try {
          const result = await produce(x, async pulse => {
            if (!current()) throw Error('任务已停止。')
            pending.set(id, pulse)
            await new Promise(done => setTimeout(done, pulse.nodes.includes('rsi') ? 100 : 255))
            if (!current()) throw Error('任务已停止。')
          })
          if (current()) publish(x, result)
        } catch (error) {
          if (current()) {
            const issue = error instanceof Error ? error.message : '无法交付。'
            try {
              publish(x, { ...x, issue })
            } catch {
              /* Capacity or stale save. A simultaneous edit wins. */
            }
          }
        } finally {
          if (current()) pending.delete(id)
        }
      }
    } finally {
      busy = false
    }
  }
  function schedule(w: Space) {
    const list = w.pipeline?.projects || []
    for (const [id, p] of pending)
      if (!list.some(x => x.id === id && x.job?.token === p.token)) {
        pending.delete(id)
        queued.delete(id)
      }
    for (const x of list)
      if (x.job && pending.get(x.id)?.token !== x.job.token) {
        pending.set(x.id, waiting(x))
        queued.set(x.id, x)
      }
    if (queued.size) void run()
  }
  function status(rows: unknown): Pulse[] {
    if (!Array.isArray(rows) || rows.length > 64) return []
    const list = load().space?.pipeline?.projects
    return rows.flatMap(row => {
      if (!row || typeof row.id !== 'string' || typeof row.token !== 'string') return []
      const live = pending.get(row.id)
      if (live && live.token === row.token) return [live]
      const p = list?.find(x => x.id === row.id && x.completed === row.token)
      return p ? [{ ...waiting(p), token: row.token, finish: p }] : []
    })
  }
  return {
    merge,
    schedule,
    status,
    close() {
      closed = true
      queued.clear()
      pending.clear()
    },
  }
}
