import type { DatabaseSync } from 'node:sqlite'
import type { Project, Space } from '../src/core/project.ts'
import { checkSpace } from '../src/core/validate.ts'
import {
  ticket,
  runAuto,
  applyAuto,
  failedCycle,
  type LiveJob,
  type Delivery,
} from '../src/core/autopilot.ts'

// Author edits keep using optimistic sequence numbers. Background deliveries are mergeable data,
// written atomically with the workspace and retained until a client acknowledges that result.
export function automatic(db: DatabaseSync, read: () => { seq: number; space?: Space }, limit: number) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS automatic_delivery(pid TEXT PRIMARY KEY, ticket TEXT NOT NULL, job TEXT NOT NULL)',
  )
  const jobs = new Map<string, LiveJob>(),
    queue = new Map<string, Project>()
  const stale = new Error('任务已变更')
  const getDelivery = (id: string) => {
    const row = db.prepare('SELECT job FROM automatic_delivery WHERE pid=?').get(id)
    return row ? (JSON.parse(String(row.job)) as Delivery) : undefined
  }
  let running = false,
    closed = false
  function merge(incoming: Space): Space {
    // A late write from the browser may have been composed before the server finished a batch.
    const rows = db.prepare('SELECT pid,ticket FROM automatic_delivery').all()
    if (!rows.length) return incoming
    const list = incoming.list.map(p => {
      const old = rows.find(r => r.pid === p.id)
      if (!old || ticket(p) !== old.ticket) return p
      const job = getDelivery(p.id)!
      return applyAuto(p, job)
    })
    for (const row of rows) {
      if (!incoming.list.some(p => p.id === row.pid && ticket(p) === row.ticket))
        db.prepare('DELETE FROM automatic_delivery WHERE pid=?').run(row.pid)
    }
    const next = { ...incoming, list }
    checkSpace(next)
    return next
  }
  function finish(job: Delivery) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const { space, seq } = read()
      const project = space?.list.find(p => p.id === job.pid)
      if (!project || !space || ticket(project) !== job.ticket) throw stale
      const next = applyAuto(project, job)
      if (next === project) throw stale
      const data = { ...space, list: space.list.map(x => (x === project ? next : x)) }
      checkSpace(data)
      const json = JSON.stringify(data)
      if (Buffer.byteLength(json) > limit - 1024) throw new Error('工作区空间不足，自动优化已停止。')
      db.prepare('INSERT OR REPLACE INTO automatic_delivery(pid,ticket,job) VALUES (?,?,?)').run(
        job.pid,
        job.ticket,
        JSON.stringify(job),
      )
      db.prepare('UPDATE space SET value=? WHERE id=1 AND seq=?').run(json, seq)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  async function pump() {
    if (running || closed) return
    running = true
    try {
      while (queue.size && !closed) {
        const [id, p] = queue.entries().next().value!
        queue.delete(id)
        const job = jobs.get(id)!
        const live = () => !closed && jobs.get(id) === job
        if (!job || !live()) continue
        job.status = 'running'
        try {
          const outcome = await runAuto(p, async message => {
            if (!live()) throw stale
            job.index++
            job.detail = message
            // Yield between candidates. Project changes and stopping the service cancel future writes.
            await new Promise<void>(ok => setTimeout(ok, 27))
            if (!live()) throw stale
          })
          if (!live()) continue
          finish(outcome)
          job.status = 'done'
          job.detail = outcome.result.message
        } catch (error) {
          if (!live() || error === stale) continue
          const note = error instanceof Error ? error.message : '本轮未完成，保留原版。'
          job.detail = note
          job.status = 'failed'
          try {
            finish(failedCycle(p, note))
          } catch {
            /* Retain the last valid workspace on disk. */
          }
        }
      }
    } finally {
      running = false
    }
  }
  function schedule(space?: Space) {
    if (closed || !space) return
    const active = new Set<string>()
    for (const p of space.list) {
      const key = ticket(p)
      if (!key) continue
      active.add(p.id)
      if (jobs.get(p.id)?.ticket === key) continue
      jobs.set(p.id, {
        ticket: key,
        status: 'queued',
        detail: '等待本地试跑',
        index: 0,
        total: 4 + p.auto!.rounds * 9 * (p.auto!.continuous ? 3 : 1),
      })
      queue.set(p.id, p)
    }
    for (const id of jobs.keys())
      if (!active.has(id)) {
        jobs.delete(id)
        queue.delete(id)
      }
    void pump()
  }
  function status(ids: unknown) {
    if (!Array.isArray(ids) || ids.length > 200) return []
    return ids.flatMap(row => {
      if (!row || typeof row.id !== 'string' || typeof row.ticket !== 'string') return []
      const { id } = row,
        work = jobs.get(id)
      const done = getDelivery(id)
      if (done && done.ticket === row.ticket)
        return [
          {
            id,
            job: {
              ticket: row.ticket,
              status: 'done',
              detail: done.result.message,
              index: 1,
              total: 1,
              delivery: done,
            } as LiveJob,
          },
        ]
      if (work?.ticket === row.ticket) return [{ id, job: work }]
      return []
    })
  }
  return {
    schedule,
    merge,
    status,
    close() {
      closed = true
      queue.clear()
      jobs.clear()
    },
  }
}
