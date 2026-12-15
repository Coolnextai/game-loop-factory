import type { DatabaseSync } from 'node:sqlite'
import type { Space } from '../src/core/project.ts'
import { type Book, type Live, complete, execute } from '../src/canvas/flow.ts'
import { checkSpace } from '../src/core/validate.ts'

// Jobs persist inside the same optimistic workspace. A completed token allows late snapshots to
// merge a background delivery without granting it permission to replace a newer creative decision.
export function canvasJobs(db: DatabaseSync, load: () => { seq: number; space?: Space }, max: number) {
  const running = new Map<string, Live>()
  const queue = new Map<string, Book>()
  const stale = new Error('制作计划已更新')
  let stopped = false,
    busy = false
  function merge(w: Space): Space {
    if (!w.desk?.books.some(b => b.job)) return w
    const saved = load().space?.desk
    if (!saved) return w
    const books = w.desk.books.map(b => {
      const prev = saved.books.find(p => p.id === b.id)
      return b.job && prev && !prev.job && prev.completedToken === b.job.token ? complete(b, prev) : b
    })
    const next = { ...w, desk: { ...w.desk, books } }
    checkSpace(next)
    return next
  }
  function commit(id: string, token: string, book: Book) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const { seq, space } = load()
      const old = space?.desk?.books.find(p => p.id === id)
      if (!space?.desk || !old?.job || old.job.token !== token) throw stale
      const next = complete(old, { ...book, job: undefined, completedToken: token })
      const out: Space = {
        ...space,
        desk: { ...space.desk, books: space.desk.books.map(b => (b.id === id ? next : b)) },
      }
      checkSpace(out)
      const bytes = JSON.stringify(out)
      if (Buffer.byteLength(bytes) > max - 1024) throw new Error('工作区容量已满，本次已停止。')
      db.prepare('UPDATE space SET value=? WHERE id=1 AND seq=?').run(bytes, seq)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  async function run() {
    if (busy) return
    busy = true
    try {
      while (!stopped && queue.size) {
        const item = queue.values().next().value!
        const id = item.id,
          token = item.job!.token
        queue.delete(id)
        const current = () => !stopped && running.get(id)?.token === token
        try {
          const result = await execute(item, async stage => {
            if (!current()) throw stale
            running.set(id, stage)
            await new Promise(ok => setTimeout(ok, 28))
            if (!current()) throw stale
          })
          if (current()) commit(id, token, result)
        } catch (e) {
          if (current() && e !== stale) {
            try {
              commit(id, token, { ...item, error: e instanceof Error ? e.message : '制作未完成，请重试。' })
            } catch {
              /* A concurrent save or disk failure invalidates the delivery. */
            }
          }
        } finally {
          if (current()) running.delete(id)
        }
      }
    } finally {
      busy = false
    }
  }
  function schedule(w: Space) {
    const books = w.desk?.books || []
    for (const [id, live] of running) {
      if (!books.some(b => b.id === id && b.job?.token === live.token)) {
        running.delete(id)
        queue.delete(id)
      }
    }
    for (const b of books)
      if (b.job && running.get(b.id)?.token !== b.job.token) {
        running.set(b.id, {
          id: b.id,
          token: b.job.token,
          done: [],
          node: b.job.node || 'idea',
          round: 0,
          total: b.job.rounds,
          tests: 0,
          step: '已排入本机制作队列',
        })
        queue.set(b.id, b)
      }
    if (queue.size) void run()
  }
  function status(rows: unknown): Live[] {
    if (!Array.isArray(rows) || rows.length > 48) return []
    const saved = load().space?.desk
    const result: Live[] = []
    for (const row of rows) {
      if (!row?.token || typeof row.id !== 'string') continue
      const live = running.get(row.id)
      if (live?.token === row.token) result.push(live!)
      else {
        const finish = saved?.books.find(b => b.id === row.id && !b.job && b.completedToken === row.token)
        if (finish)
          result.push({
            id: row.id,
            token: row.token,
            done: [],
            node: 'test',
            round: 0,
            total: 0,
            tests: 0,
            step: '已交付',
            finish,
          })
      }
    }
    return result
  }
  return {
    merge,
    schedule,
    status,
    close: () => {
      stopped = true
      running.clear()
      queue.clear()
    },
  }
}
