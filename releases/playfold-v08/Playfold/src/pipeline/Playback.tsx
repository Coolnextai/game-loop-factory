import { useEffect, useMemo, useState } from 'react'
import { Play, Pause, StepForward, StepBack, RotateCcw, X, Clapperboard } from 'lucide-react'
import { IconBtn } from '../components/ui.tsx'
import { Workshop, useWorkshop } from './context.tsx'
import { Board } from './Board.tsx'
import { atEvent } from './history.ts'
import { reviewIndex, remember } from './links.ts'
export function Playback() {
  const value = useWorkshop()
  const log = useMemo(() => value.p.events.filter(e => e.stage).reverse(), [value.p.events])
  const [initial] = useState(() => reviewIndex(new URLSearchParams(location.search), log.length))
  const [i, point] = useState(initial ?? 0)
  const [play, turn] = useState(
    () => initial === undefined && !matchMedia('(prefers-reduced-motion:reduce)').matches,
  )
  const last = log.length - 1
  const e = log[i]
  const { p, live, detail, section } = useMemo(() => atEvent(value.p, e), [value.p, e])
  const active = play && i < last
  useEffect(() => {
    if (active) return
    const timer = window.setTimeout(
      () =>
        remember(q => {
          if (q.get('review') === '1') q.set('stage', String(i + 1))
        }),
      110,
    )
    return () => window.clearTimeout(timer)
  }, [active, i])
  const seek = (n: number) => {
    turn(false)
    point(n)
  }
  useEffect(() => {
    if (!active) return
    const id = window.setTimeout(() => {
      if (!document.hidden) point(n => Math.min(last, n + 1))
      else turn(false)
    }, 1950)
    return () => window.clearTimeout(id)
  }, [i, active, last])
  return (
    <Workshop.Provider value={{ ...value, p, d: p.d, live, done: p.deliveries, bookmark: e.stage }}>
      <section className="pf-rewind" aria-label="制作过程回看">
        <div className="pf-rewind-title">
          <Clapperboard />
          <div>
            <strong>回看制作</strong>
            <small>
              {i + 1} / {log.length} 条记录
            </small>
          </div>
        </div>
        <div className="pf-rewind-controls">
          <IconBtn label="上一步制作" disabled={!i} onClick={() => seek(i - 1)}>
            <StepBack />
          </IconBtn>
          <IconBtn
            label={active ? '暂停回看' : i === last ? '重新回看' : '继续回看'}
            onClick={() => {
              if (i === last) point(0)
              turn(!active)
            }}
          >
            {active ? <Pause /> : i === last ? <RotateCcw /> : <Play fill="currentColor" />}
          </IconBtn>
          <IconBtn label="下一步制作" disabled={i === last} onClick={() => seek(i + 1)}>
            <StepForward />
          </IconBtn>
          <input
            aria-label="制作记录时间轴"
            min={0}
            max={last}
            value={i}
            type="range"
            onChange={q => seek(+q.target.value)}
          />
        </div>
        <div className="pf-rewind-copy" aria-live="polite">
          <b>{section}</b>
          <small title={detail}>{detail}</small>
        </div>
        <button className="pf-link" onClick={() => value.go('canvas')}>
          <X />
          退出回看
        </button>
      </section>
      <Board />
    </Workshop.Provider>
  )
}
