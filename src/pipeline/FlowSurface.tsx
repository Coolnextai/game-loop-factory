import {
  useState,
  useRef,
  useLayoutEffect,
  useEffect,
  type ReactNode,
  type PointerEvent as PE,
  type RefObject,
} from 'react'
import { Expand, Hand, Minus, MousePointer2, Plus, RotateCcw } from 'lucide-react'
import { IconBtn } from '../components/ui.tsx'
import { type Line, type Point, type Position } from './line.ts'
import { broadWires, cards, initial, initialSize, narrowWires, type Layout, type Wire } from './flowMap.ts'
import './board.css'
import './flowSurface.css'

function Lines({
  links,
  hot,
  height,
  width,
  feedback,
}: {
  links: Wire[]
  hot: Position[]
  height: number
  width: number
  feedback: boolean
}) {
  return (
    <svg className="pf-wires" aria-hidden width={width} height={height}>
      {links.map(({ from, to, start, end, d, arrow }) => {
        const on = arrow ? feedback : hot.includes(to)
        return (
          <g
            key={from + '-' + to}
            data-from={from}
            data-to={to}
            className={(on ? 'is-on ' : '') + (arrow ? 'is-back' : '')}
          >
            <path d={d} />
            {arrow && <path d={arrow} style={{ strokeDasharray: 'none' }} />}
            {on && <path className="pf-current" d={d} />}
            <circle cx={start.x} cy={start.y} r="4.1" />
            <circle cx={end.x} cy={end.y} r="4.1" />
          </g>
        )
      })}
    </svg>
  )
}
function StackedLines({
  diagram,
  hot,
  feedback,
}: {
  diagram: RefObject<HTMLDivElement | null>
  hot: Position[]
  feedback: boolean
}) {
  const [map, set] = useState<{ width: number; height: number; links: Wire[] }>()
  useLayoutEffect(() => {
    const node = diagram.current
    if (!node) return
    const nodes = cards.map(k => node.querySelector<HTMLElement>('.pf-unit[data-key="' + k + '"]')!)
    let prev = ''
    function measure() {
      if (!node?.clientWidth || nodes.some(n => !n?.offsetWidth)) return
      const rects = Object.fromEntries(
        nodes.map((n, i) => [
          cards[i],
          { x: n.offsetLeft, y: n.offsetTop, w: n.offsetWidth, h: n.offsetHeight },
        ]),
      ) as Layout
      const id = JSON.stringify([rects, node.clientWidth, node.clientHeight])
      if (id === prev) return
      prev = id
      set({ width: node.clientWidth, height: node.clientHeight, links: narrowWires(rects, node.clientWidth) })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(node)
    for (const n of nodes) if (n) ro.observe(n)
    return () => ro.disconnect()
  }, [diagram])
  return map ? <Lines {...map} hot={hot} feedback={feedback} /> : null
}
type Drag = { x: number; y: number; id?: Position; dx: number; dy: number }
type SurfaceProps = {
  blocks: Record<Position, ReactNode>
  status: ReactNode
  mobileAction?: ReactNode
  hot: Position[]
  approval?: Position
  feedback: boolean
  layout: Line['layout']
  onLayout: (next: Line['layout']) => void
  review?: boolean
  reviewing?: object
  planning?: boolean
}
export function FlowSurface({
  blocks,
  status,
  mobileAction,
  hot,
  approval,
  feedback,
  layout,
  onLayout,
  review,
  reviewing,
  planning,
}: SurfaceProps) {
  const outer = useRef<HTMLDivElement>(null)
  const diagram = useRef<HTMLDivElement>(null)
  const [size, resize] = useState({ x: 1440, y: 760 })
  const [zoom, scale] = useState(1),
    [pan, move] = useState<Point>({ x: 0, y: 0 }),
    [hand, touch] = useState(false)
  const [drag, dragging] = useState<Drag>(),
    [delta, offset] = useState<Point>()
  const mobile = size.x < 948 || size.y < 511
  useLayoutEffect(() => {
    const el = outer.current!
    const measure = () => resize({ x: el.clientWidth, y: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const rects = Object.fromEntries(
    cards.map(k => [k, { ...initial[k], ...layout?.[k], ...(drag?.id === k && delta ? delta : {}) }]),
  ) as Layout
  const left = Math.min(...cards.map(k => rects[k].x)),
    top = Math.min(...cards.map(k => rects[k].y))
  const width = Math.max(...cards.map(k => rects[k].x + rects[k].w)) - left,
    height = Math.max(...cards.map(k => rects[k].y + rects[k].h)) - top
  const { w, h } = initialSize
  const fit = Math.max(0.52, Math.min(1.32, (size.x - (size.x < 1100 ? 38 : 68)) / w, (size.y - 72) / h))
  const factor = fit * zoom
  const pos = { x: (size.x - w * factor) * 0.5 + pan.x, y: (size.y - h * factor) * 0.5 - 23 + pan.y }
  const grip = (e: PE<HTMLDivElement>) => {
    if (
      review ||
      mobile ||
      e.button > 1 ||
      !e.isPrimary ||
      !(e.target instanceof Element) ||
      e.target.closest('button,select,input,label,.pf-boardfoot')
    )
      return
    const anchor = e.target.closest<HTMLElement>('[data-grab]')
    if (!anchor && e.target.closest('.pf-unit') && !hand) return
    const id = hand
      ? undefined
      : (anchor?.closest<HTMLElement>('.pf-unit')?.dataset.key as Position | undefined)
    e.currentTarget.setPointerCapture(e.pointerId)
    dragging({ id, x: e.clientX, y: e.clientY, dx: id ? rects[id].x : pan.x, dy: id ? rects[id].y : pan.y })
  }
  const track = (e: PE<HTMLDivElement>) => {
    if (!drag) return
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y
    if (drag.id)
      offset({
        x: Math.max(-1700, Math.min(2600, Math.round(drag.dx + dx / factor))),
        y: Math.max(-900, Math.min(1500, Math.round(drag.dy + dy / factor))),
      })
    else move({ x: drag.dx + dx, y: drag.dy + dy })
  }
  const drop = () => {
    if (drag?.id && delta) onLayout({ ...layout, [drag.id]: delta })
    dragging(undefined)
    offset(undefined)
  }
  const home = () => {
    if (layout) {
      const val = Math.max(0.2, Math.min(1.32, (size.x - 62) / width, (size.y - 72) / height))
      scale(val / fit)
      move({ x: (w / 2 - left - width / 2) * val, y: (h / 2 - top - height / 2) * val })
    } else {
      move({ x: 0, y: 0 })
      scale(1)
    }
  }
  const reset = () => {
    if (layout) onLayout(undefined)
    move({ x: 0, y: 0 })
    scale(1)
    touch(false)
  }
  useEffect(() => {
    if (!mobile || !review || !outer.current) return
    const to = outer.current.querySelector<HTMLElement>('.pf-unit.active')
    if (to)
      outer.current.scrollTop +=
        to.getBoundingClientRect().top - outer.current.getBoundingClientRect().top - 7
  }, [mobile, reviewing, review])
  useEffect(() => {
    function wheel(e: WheelEvent) {
      if (mobile || !(e.ctrlKey || e.metaKey)) return
      e.preventDefault()
      scale(z => Math.max(0.45, Math.min(2.4, z * Math.exp(-e.deltaY * 0.005))))
    }
    const el = outer.current!
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [mobile])
  return (
    <div
      ref={outer}
      className={
        'pf-board' + (mobile ? ' is-stack' : '') + (hand ? ' is-hand' : '') + (drag ? ' dragging' : '')
      }
      data-stage={planning ? 'plan' : review ? 'replay' : 'production'}
      aria-label={planning ? '制作管线预演' : '制作管线画布'}
      role="region"
      data-layout={mobile ? 'stack' : 'wide'}
      onPointerDown={grip}
      onPointerMove={track}
      onPointerUp={drop}
      onLostPointerCapture={drop}
    >
      <div
        className="pf-diagram"
        ref={diagram}
        inert={review}
        style={
          mobile ? {} : { transform: 'translate(' + pos.x + 'px,' + pos.y + 'px) scale(' + factor + ')' }
        }
      >
        {mobile ? (
          <StackedLines diagram={diagram} hot={hot} feedback={feedback} />
        ) : (
          <Lines links={broadWires(rects)} height={h} width={w} hot={hot} feedback={feedback} />
        )}
        {cards.map(k => {
          const r = rects[k]
          return (
            <div
              key={k}
              className={
                'pf-unit pf-unit-' +
                k +
                (hot.includes(k) ? ' active' : '') +
                (approval === k ? ' approval' : '') +
                (drag?.id === k ? ' moving' : '')
              }
              data-key={k}
              style={mobile ? {} : { left: r.x, top: r.y, width: r.w, height: r.h }}
            >
              {blocks[k]}
            </div>
          )
        })}
      </div>
      {!review && (
        <div className="pf-boardfoot">
          {!mobile && (
            <div className="pf-cam">
              <IconBtn label="选择节点" aria-pressed={!hand} onClick={() => touch(false)}>
                <MousePointer2 />
              </IconBtn>
              <IconBtn label="平移画布" aria-pressed={hand} onClick={() => touch(true)}>
                <Hand />
              </IconBtn>
              <i />
              <IconBtn label="缩小画布" onClick={() => scale(z => Math.max(0.45, z - 0.15))}>
                <Minus />
              </IconBtn>
              <button className="pf-zoom" onClick={home} title="适应画布">
                {Math.round(factor * 100)}%
              </button>
              <IconBtn label="放大画布" onClick={() => scale(z => Math.min(2.4, z + 0.15))}>
                <Plus />
              </IconBtn>
              <IconBtn label="全部可见" onClick={home}>
                <Expand />
              </IconBtn>
              <IconBtn label="恢复布局" onClick={reset}>
                <RotateCcw />
              </IconBtn>
            </div>
          )}
          {status}
          {mobile && mobileAction}
        </div>
      )}
    </div>
  )
}
