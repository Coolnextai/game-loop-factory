import { useMemo, useRef, type PointerEvent as PE } from 'react'
import { ChevronLeft, ChevronRight, Move, LockKeyhole, CheckCircle, TriangleAlert, X } from 'lucide-react'
import { useStudio } from '../studio.tsx'
import { type Spec, clamp, diff } from '../core/spec.ts'
import { routeOverlay } from '../core/route.ts'
import { Picture } from '../runtime/Stage.tsx'
import { IconBtn } from './ui.tsx'
export function RouteView({ s, index }: { s: Spec; index: number }) {
  const ui = useStudio()
  const i = clamp(index, 1, s.length - 1)
  const { g, x, y, w, best, px, py, paths } = useMemo(() => routeOverlay(s, i), [s, i])
  const stage = useRef<HTMLDivElement>(null)
  const anchor = useRef<{ x: number; y: number; dx: number; dy: number; scale: number } | null>(null)
  const disabled = ui.p.locks.includes('seed')
  const handleDown = (e: PE<HTMLButtonElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const o = s.offsets[i] || { x: 0, y: 0 }
    anchor.current = {
      x: e.clientX,
      y: e.clientY,
      dx: o.x,
      dy: o.y,
      scale: 960 / stage.current!.getBoundingClientRect().width,
    }
  }
  const set = (dx: number, dy: number) => {
    const o = { x: clamp(Math.round(dx), -45, 45), y: clamp(Math.round(dy), -55, 55) }
    const offsets: Spec['offsets'] = { ...s.offsets, [i]: o }
    if (!o.x && !o.y) delete offsets[i]
    const next = { ...s, offsets }
    ui.setDraft(diff(ui.s, next).length ? next : undefined)
  }
  const drag = (e: PE<HTMLButtonElement>) => {
    const a = anchor.current
    if (a) set(a.dx + (e.clientX - a.x) * a.scale, a.dy + (e.clientY - a.y) * a.scale)
  }
  const away = best.points.at(-1)!
  return (
    <div className="route-view" ref={stage}>
      <Picture s={s} width={960} images={ui.w.library} game={g} />
      <svg viewBox="0 0 960 540" aria-hidden="true">
        <rect
          x={x - 2}
          y={y - 6}
          width={w + 4}
          height={19}
          rx="9"
          fill="#ffffff70"
          stroke="#fafaff"
          strokeWidth="2.5"
          strokeDasharray="7 6"
        />
        {paths.map((path, n) => (
          <g key={n} opacity={path === best ? 1 : 0.42}>
            <polyline
              points={path.points.map(pt => pt.x + ',' + pt.y).join(' ')}
              fill="none"
              stroke="#33244d66"
              strokeWidth="7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points={path.points.map(pt => pt.x + ',' + pt.y).join(' ')}
              fill="none"
              stroke={path.valid ? '#fafffb' : '#ffad88'}
              strokeWidth={path === best ? '4.5' : '3'}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={path === best ? '2 9' : '8 12'}
            />
          </g>
        ))}
        <circle
          cx={away.x}
          cy={away.y}
          r="8"
          fill={best.valid ? '#27b482' : '#f47261'}
          stroke="white"
          strokeWidth="3"
        />
      </svg>
      <div className="route-nav">
        <IconBtn label="前一座岛" disabled={i === 1} onClick={() => ui.showMap(i - 1)}>
          <ChevronLeft />
        </IconBtn>
        <b>
          浮岛 {i + 1} / {s.length}
        </b>
        <IconBtn label="后一座岛" disabled={i === s.length - 1} onClick={() => ui.showMap(i + 1)}>
          <ChevronRight />
        </IconBtn>
      </div>
      <button
        type="button"
        aria-label={'拖动第 ' + (i + 1) + ' 座岛'}
        disabled={disabled}
        className="island-drag"
        style={{ left: (x + w / 2) / 9.6 + '%', top: Math.max(y - 26, 70) / 5.4 + '%' }}
        onPointerDown={handleDown}
        onPointerMove={drag}
        onLostPointerCapture={() => {
          anchor.current = null
        }}
        onKeyDown={e => {
          const old = s.offsets[i] || { x: 0, y: 0 }
          if (e.key.startsWith('Arrow')) {
            e.preventDefault()
            e.stopPropagation()
            set(
              old.x + ({ ArrowLeft: -3, ArrowRight: 3 }[e.key] || 0),
              old.y + ({ ArrowUp: -3, ArrowDown: 3 }[e.key] || 0),
            )
          }
        }}
      >
        {disabled ? <LockKeyhole /> : <Move />}
        <b>{disabled ? '已锁定' : '拖动岛屿'}</b>
      </button>
      <div className="route-result">
        {best.valid ? <CheckCircle /> : <TriangleAlert />}
        <b>{best.valid ? '预测可落地' : '这条路径未落地'}</b>
        <span>间距 {px} px</span>
        <span>高差 {py} px</span>
      </div>
      <IconBtn label="退出落点预演" className="close-route" onClick={() => ui.showMap()}>
        <X />
      </IconBtn>
    </div>
  )
}
