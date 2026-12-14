import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react'
import { filterMatches, searchSpace, type Match } from '../core/catalog.ts'
import { useStudio } from '../studio.tsx'
import { message } from './ui.tsx'

const pageSize = 10
export function Catalog({
  query,
  names,
  keep,
}: {
  query: string
  names: string[]
  keep: (items: string[]) => void
}) {
  const { s, p } = useStudio()
  const [items, set] = useState<Match[] | null>(null)
  const [error, warn] = useState('')
  const [size, limit] = useState(0)
  const [page, show] = useState(0)
  const lockKey = p.locks.join(',')
  useEffect(() => {
    set(null)
    warn('')
    show(0)
    const scan = searchSpace(s, p.locks),
      found: Match[] = []
    let id = 0
    const next = () => {
      const start = performance.now()
      try {
        do {
          const { done, value } = scan.next()
          if (done) {
            // Make pairs easy to find, without ranking by a made-up quality score.
            const order = [0, 2, 1, 3]
            found.sort((a, b) => order[a.names.length] - order[b.names.length])
            set(found)
            return
          }
          if (value) found.push(value)
        } while (performance.now() - start < 8)
        id = requestAnimationFrame(next)
      } catch (e) {
        warn(message(e))
      }
    }
    id = requestAnimationFrame(next)
    return () => cancelAnimationFrame(id)
  }, [s, lockKey])
  const results = useMemo(() => filterMatches(items || [], query, size), [items, query, size])
  useEffect(() => show(0), [query, size])
  if (error) return <p role="alert">{error}</p>
  if (!items)
    return (
      <p className="catalog-load" role="status">
        正在检查当前规则和锁定项…
      </p>
    )
  if (!items.length)
    return <p className="catalog-load">未找到可应用的方案。可切回自由搭配查看冲突原因，或检查锁定项。</p>
  const pages = Math.ceil(results.length / pageSize)
  const n = Math.max(0, Math.min(page, pages - 1))
  const step = (delta: number) => show(n + delta)
  return (
    <div className="catalog-browser">
      <div className="catalog-tools">
        <label className="catalog-count">
          <select value={size} aria-label="组合数量" onChange={e => limit(Number(e.target.value))}>
            <option value="0">全部搭配</option>
            <option value="1">只看单项</option>
            <option value="2">两项组合</option>
            <option value="3">三项组合</option>
          </select>
          <ChevronDown size={14} />
        </label>
        <span className="catalog-found" role="status" aria-live="polite">
          {results.length} 个结果
        </span>
        {pages > 1 && (
          <div className="catalog-pages">
            <button aria-label="上一页组合" disabled={!n} onClick={() => step(-1)}>
              <ChevronLeft size={16} />
            </button>
            <span>
              {n + 1} / {pages}
            </span>
            <button aria-label="下一页组合" disabled={n === pages - 1} onClick={() => step(1)}>
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
      {!results.length && <p className="catalog-load">没有符合条件的搭配。减少一个关键词或更换数量再试。</p>}
      {results.length > 0 && (
        <section aria-label="可用搭配">
          <div>
            {results.slice(n * pageSize, n * pageSize + pageSize).map(item => {
              const on = names.length === item.names.length && names.every(name => item.names.includes(name))
              return (
                <button
                  key={item.title}
                  aria-pressed={on}
                  aria-label={item.title}
                  onClick={() => keep(on ? [] : item.names)}
                >
                  <i>{on && <Check size={13} />}</i>
                  <div>
                    <b>{item.title}</b>
                    <p>{item.note}</p>
                  </div>
                </button>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}
