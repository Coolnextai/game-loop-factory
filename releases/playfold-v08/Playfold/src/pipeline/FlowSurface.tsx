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

// Keep the chosen layout when a creator opens a module and returns or refreshes.
export function useFreeLayout() {
  const [free, select] = useState(() => new URLSearchParams(location.search).get('layout') === 'free')
  return [
    free,
    (on: boolean) => {
      select(on)
      const url = new URL(location.href)
      if (on) url.searchParams.set('layout', 'free')
      else url.searchParams.delete('layout')
      try {
        history.replaceState(history.state, '', url)
      } catch {
        /* A local file can disallow URL changes. */
      }
    },
  ] as const
}

type Fork = { staged?: boolean; count: number; selected: number; tabs?: boolean; exercises?: boolean }
function Lines({
  links,
  hot,
  height,
  width,
  feedback,
  fork,
}: {
  links: Wire[]
  hot: Position[]
  height: number
  width: number
  feedback: boolean
  fork?: Fork
}) {
  return (
    <svg className="pf-wires" aria-hidden width={width} height={height}>
      {links.map(({ from, to, start, end, d, arrow, branch }) => {
        const on = arrow ? feedback : hot.includes(to)
        return (
          <g
            key={from + '-' + to + (branch ?? '')}
            data-branch={branch}
            data-selected={branch !== undefined ? branch === fork?.selected : undefined}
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
  fork,
}: {
  diagram: RefObject<HTMLDivElement | null>
  hot: Position[]
  feedback: boolean
  fork?: Fork
}) {
  const [map, set] = useState<{ width: number; height: number; links: Wire[] }>()
  useLayoutEffect(() => {
    const node = diagram.current
    if (!node) return
    const nodes = cards.map(k => node.querySelector<HTMLElement>('.pf-unit[data-key="' + k + '"]')!)
    let prev = ''
    function measure() {
      if (!node?.clientWidth || nodes.some(n => !n?.offsetWidth)) return
      const origin = node.getBoundingClientRect()
      const rects = Object.fromEntries(
        nodes.map((n, i) => {
          // Grid rows can be taller than the rendered card (especially WebKit).
          const bounds = (n.firstElementChild || n).getBoundingClientRect()
          return [
            cards[i],
            { x: bounds.left - origin.left, y: bounds.top - origin.top, w: bounds.width, h: bounds.height },
          ]
        }),
      ) as Layout
      const id = JSON.stringify([rects, node.clientWidth, node.clientHeight])
      if (id === prev) return
      prev = id
      set({
        width: node.clientWidth,
        height: node.clientHeight,
        links: narrowWires(rects, node.clientWidth, fork?.count, fork?.staged),
      })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(node)
    for (const n of nodes)
      if (n) {
        ro.observe(n)
        if (n.firstElementChild) ro.observe(n.firstElementChild)
      }
    return () => ro.disconnect()
  }, [diagram, fork?.count, fork?.staged])
  return map ? <Lines {...map} fork={fork} hot={hot} feedback={feedback} /> : null
}
type Drag = { x: number; y: number; id?: Position; dx: number; dy: number }
type SurfaceProps = {
  blocks: Record<Position, ReactNode>
  status?: ReactNode
  focus?: Position
  mobileAction?: ReactNode
  hot: Position[]
  approval?: Position
  feedback: boolean
  fork?: Fork
  layout: Line['layout']
  onLayout: (next: Line['layout']) => void
  review?: boolean
  reviewing?: object
  planning?: boolean
}
export function FlowSurface({
  blocks,
  status,
  focus,
  mobileAction,
  hot,
  approval,
  feedback,
  fork,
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
  // Use a temporary camera for the node beside its inspector. The user's
  // transform is untouched, even after switching nodes or resizing the host.
  const spot = focus && !mobile && size.x >= 1200 && focus !== 'content' ? rects[focus] : undefined
  const gutter = size.x * 0.24
  const zoomed = spot ? Math.min(1.07, (gutter - 36) / spot.w, (size.y - 120) / spot.h) : factor
  const camera = spot
    ? {
        x: (gutter - spot.w * zoomed) / 2 - spot.x * zoomed,
        y: (size.y - spot.h * zoomed) / 2 - spot.y * zoomed - 20,
      }
    : pos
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
      data-spot={spot ? focus : undefined}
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
          mobile
            ? {}
            : {
                width: w,
                height: h,
                transform: 'translate(' + camera.x + 'px,' + camera.y + 'px) scale(' + zoomed + ')',
              }
        }
      >
        {mobile ? (
          <StackedLines fork={fork} diagram={diagram} hot={hot} feedback={feedback} />
        ) : (
          <Lines
            fork={fork}
            links={broadWires(rects, fork?.count, fork?.tabs, fork?.exercises, fork?.staged)}
            height={h}
            width={w}
            hot={hot}
            feedback={feedback}
          />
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
              data-source={spot && focus === k ? true : undefined}
              style={mobile ? {} : { left: r.x, top: r.y, width: r.w, height: r.h }}
            >
              {blocks[k]}
            </div>
          )
        })}
      </div>
      {!review && (!mobile || status || mobileAction) && (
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
