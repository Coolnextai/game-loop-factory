import { useEffect, useState, useRef, type ReactNode } from 'react'
import { Focus, Workflow, Pause, Play, RotateCcw } from 'lucide-react'
import { IconBtn } from '../components/ui.tsx'
export function usePlayer(first: number, last: number, keyframe: number, stop: boolean) {
  const [at, seek] = useState(keyframe)
  const [playing, roll] = useState(false)
  const pos = useRef(keyframe)
  const update = (n: number) => {
    pos.current = n
    seek(n)
  }
  const move = (n: number) => {
    roll(false)
    update(n)
  }
  useEffect(() => {
    if (stop) roll(false)
  }, [stop])
  useEffect(() => {
    if (!playing || stop) return
    let req = 0,
      begin = 0
    const from = pos.current
    function frame(now: number) {
      if (!begin) begin = now
      const next = Math.min(last, from + Math.floor((now - begin) * 0.06))
      if (next !== pos.current) update(next)
      if (next < last) req = requestAnimationFrame(frame)
      else roll(false)
    }
    req = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(req)
  }, [playing, stop, last])
  function play() {
    if (playing) {
      roll(false)
      return
    }
    if (pos.current >= last || pos.current === keyframe) update(first)
    roll(true)
  }
  return { first, last, keyframe, at, move, play, playing, stop }
}
export type Timeline = ReturnType<typeof usePlayer>
export function Scrub({
  timeline: t,
  point,
  label,
  children,
}: {
  timeline: Timeline
  point?: number
  label: string
  children?: ReactNode
}) {
  const pct = (n: number) => ((n - t.first) * 100) / Math.max(1, t.last - t.first) + '%'
  return (
    <div className="lc-track lc-control">
      <IconBtn
        className="lc-run"
        disabled={t.stop}
        label={t.playing ? '暂停画布推演' : '播放画布推演'}
        onClick={t.play}
      >
        {t.playing ? (
          <Pause fill="currentColor" />
        ) : t.at >= t.last ? (
          <RotateCcw />
        ) : (
          <Play fill="currentColor" />
        )}
      </IconBtn>
      {children}
      <div className="lc-scrub">
        <input
          aria-label="画布推演时间轴"
          aria-valuetext={label}
          type="range"
          min={t.first}
          max={Math.max(t.last, t.first + 1)}
          disabled={t.first === t.last}
          value={t.at}
          onChange={e => t.move(+e.currentTarget.value)}
          style={{ background: 'linear-gradient(to right,var(--accent) ' + pct(t.at) + ',#e6e5ee 0)' }}
        />
        {point !== undefined && <i style={{ left: pct(point) }} />}
      </div>
      <output>{label}</output>
      <button className="lc-result" onClick={() => t.move(t.last)}>
        结果
      </button>
    </div>
  )
}
export function ZoomSwitch({ zoom, focus }: { zoom: boolean; focus: (mode: boolean) => void }) {
  return (
    <div className="lc-switch" role="group" aria-label="画布范围">
      <button aria-pressed={!zoom} onClick={() => focus(false)}>
        <Workflow />
        全部节点
      </button>
      <button aria-pressed={zoom} onClick={() => focus(true)}>
        <Focus />
        聚焦玩法
      </button>
    </div>
  )
}

export const moveTo = (id: 'loop' | 'test' | 'evolve') => {
  const board = document.querySelector<HTMLElement>('.lc-board')
  const target = board?.querySelector<HTMLElement>('.fn-' + id)
  if (!board || !target || board.scrollHeight <= board.clientHeight + 1) return
  const top = target.getBoundingClientRect().top - board.getBoundingClientRect().top + board.scrollTop
  const pad = board.querySelector<HTMLElement>('.fl-hud')?.offsetHeight || 0
  board.scrollTo({
    top: Math.max(0, top - pad - 9),
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  })
}
