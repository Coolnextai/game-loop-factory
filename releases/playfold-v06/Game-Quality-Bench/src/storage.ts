import examples from './starters.json' with { type: 'json' }
import { type Space, type Project, newSpace, createProject, uid } from './core/project.ts'
import { checkSpace } from './core/validate.ts'
import { type Task, type Answer } from './core/producer.ts'

export type Boot = {
  space: Space
  seq: number
  producer?: string
  connected: boolean
  mode: 'SQLite' | 'IndexedDB' | '内存'
  fresh: boolean
  targeted?: boolean
}
type Saved = { model?: string; space?: Space; seq: number; connected?: boolean }
export const served = location.protocol === 'http:' || location.protocol === 'https:'
export const conflict = '工作区已在其他窗口更新。为防止覆盖，请先导出当前项目，再重新加载。'
let db: IDBDatabase | undefined
let seq = 0,
  mode: Boot['mode'] = '内存'
async function openDb() {
  if (!('indexedDB' in window)) return
  const r = indexedDB.open('playfold-studio', 1)
  return new Promise<IDBDatabase>((ok, bad) => {
    r.onupgradeneeded = () => r.result.createObjectStore('work')
    r.onerror = () => bad(r.error)
    r.onsuccess = () => ok(r.result)
  })
}
async function openLocal() {
  db = await openDb()
  if (!db) return
  return new Promise<Saved>((ok, bad) => {
    const r = db!.transaction('work').objectStore('work').get('workspace')
    r.onsuccess = () => ok(r.result || { seq: 0 })
    r.onerror = () => bad(r.error)
  })
}
export async function api(
  path: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal,
  extra?: Record<string, string>,
) {
  const res = await fetch('/api/' + path, {
    method,
    signal,
    headers: { 'X-Playfold': 'studio', ...(body ? { 'Content-Type': 'application/json' } : {}), ...extra },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    redirect: 'error',
  })
  if (res.status === 409) throw new Error(conflict)
  let parsed
  try {
    parsed = await res.json()
  } catch {
    throw new Error('本机服务没有返回可读取的数据')
  }
  if (!res.ok) throw new Error(parsed.error || '本机服务请求失败')
  return parsed
}
export function openingSpace(): Space {
  const list = structuredClone(examples) as unknown as Project[]
  return { ...newSpace(), list, current: list.find(t => t.versions[0].spec.kind === 'space')!.id }
}
// A built-in, locally simulated example. Merely visiting its link never writes an existing workspace.
export function loadExample(w: Space): Space {
  const existing = w.list.find(p => p.production?.sample && p.versions[0].spec.kind === 'space')
  if (existing) return { ...w, current: existing.id }
  if (w.list.length >= 200) return w
  const template = openingSpace()
  const sample = {
    ...template.list.find(p => p.id === template.current)!,
    name: '星环回声 · 越界',
    id: uid(),
  }
  return { ...w, current: sample.id, list: [sample, ...w.list] }
}
export async function boot(): Promise<Boot> {
  let saved: Saved | undefined
  if (served && !window.__PLAYFOLD__) {
    saved = await api('workspace')
    mode = 'SQLite'
  } else {
    try {
      saved = await openLocal()
      if (saved) mode = 'IndexedDB'
    } catch {
      mode = '内存'
    }
  }
  seq = saved?.seq || 0
  if (saved?.space) checkSpace(saved.space)
  let space = saved?.space || openingSpace()
  // Upgrade workspaces in place, preserving existing projects, selections and all evidence.
  let fresh = !saved?.space
  if (!space.era) {
    if (!space.list.some(p => p.versions[0].spec.kind === 'space') && space.list.length < 200) {
      space = { ...space, list: [...space.list, createProject('space')] }
    }
    space = { ...space, era: 2 }
    fresh = true
  }
  const query = new URLSearchParams(location.search)
  if (query.get('showcase') === 'orbit') space = loadExample(space)
  const focus = query.get('project')
  if (focus) {
    const target =
      space.list.find(p => p.id === focus) ||
      space.list.find(p => p.versions[0].spec.kind === focus && p.name === '星环回声') ||
      space.list.find(p => p.versions[0].spec.kind === focus)
    if (target && target.id !== space.current) {
      space = { ...space, current: target.id }
      fresh = true
    }
    if (served) {
      const path = new URL(location.href)
      path.searchParams.delete('project')
      if (!path.searchParams.has('view') && !path.searchParams.has('role') && !path.searchParams.has('play'))
        path.searchParams.set('view', 'studio')
      history.replaceState(null, '', path)
    }
  }
  checkSpace(space)
  return { space, seq, targeted: !!focus, producer: saved?.model, connected: !!saved?.connected, mode, fresh }
}
export async function save(s: Space) {
  checkSpace(s)
  if (mode === 'SQLite') {
    const res = await api('workspace', 'PUT', { space: s, seq })
    seq = res.seq
  } else if (mode === 'IndexedDB' && db) {
    await new Promise<void>((ok, bad) => {
      const tx = db!.transaction('work', 'readwrite'),
        store = tx.objectStore('work')
      const get = store.get('workspace')
      get.onsuccess = () => {
        if ((get.result?.seq ?? 0) !== seq) {
          bad(new Error(conflict))
          tx.abort()
          return
        }
        store.put({ space: s, seq: seq + 1 }, 'workspace')
      }
      tx.oncomplete = () => {
        seq++
        ok()
      }
      tx.onabort = () => bad(new Error('保存失败，请检查浏览器储存空间'))
    })
  }
}
export async function askAstra(
  request: string,
  task: Task,
  token: string,
  budget: number,
  signal: AbortSignal,
): Promise<Answer> {
  if (mode !== 'SQLite') throw new Error('Astra 仅可在本机服务版中使用。')
  return api(
    'produce',
    'POST',
    { request, task, budget },
    signal,
    token ? { 'X-Playfold-Key': token } : undefined,
  )
}
// Only one write at a time. Intermediate snapshots may be coalesced, the final one is always sent.
export class Writer {
  pending?: Space
  running = false
  issue = ''
  changed: (state: string, message?: string) => void
  constructor(update: Writer['changed']) {
    this.changed = update
  }
  write = (s: Space) => {
    this.pending = s
    this.changed('保存中')
    if (!this.running) void this.flush()
  }
  flush = async () => {
    if (this.running) return
    this.running = true
    try {
      while (this.pending) {
        const next = this.pending
        this.pending = undefined
        await save(next)
      }
      this.issue = ''
      this.changed(mode === '内存' ? '未持久化' : '已保存')
    } catch (err) {
      this.issue = err instanceof Error ? err.message : '保存失败'
      this.changed('保存失败', this.issue)
    } finally {
      this.running = false
    }
  }
}
