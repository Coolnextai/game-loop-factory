import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type PointerEvent as PE,
  type KeyboardEvent as KE,
} from 'react'
import {
  Scan,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Hand,
  MousePointer2,
  Workflow,
  Repeat2,
  GripVertical,
  ArrowUpRight,
} from 'lucide-react'
import { nodeTitle, type CardId, type NodeId, type Layout } from './flow.ts'
import { arrange, place, network, encodePosition, type Density, type Format } from './geometry.ts'
import type { Point } from '../bell/rules.ts'
type View = { width: number; height: number; inset: number }
type Shift = Point & { zoom: number }
function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n))
}
type Props = {
  lab?: { focus: boolean; content: ReactNode; open: () => void; busy?: boolean; change?: boolean }
  positions: Layout
  compactPositions?: Layout
  change: (p: Layout, compact: boolean) => void
  select: (id: NodeId) => void
  active?: NodeId
  live?: NodeId
  feedback: string
  openFeedback: () => void
  render: (id: NodeId, density: Density) => ReactNode
  controls?: ReactNode
  foot?: ReactNode
  close?: () => void
}
export function Board(props: Props) {
  const idPrefix = useId().replaceAll(':', '')
  const el = useRef<HTMLDivElement>(null)
  const [size, resize] = useState<View>({
    width: window.innerWidth,
    height: window.innerHeight - 62,
    inset: 0,
  })
  const format: Format = props.lab ? (props.lab.focus ? 'focus' : 'all') : 'make'
  const [panning, hand] = useState(false),
    [focus, highlight] = useState<CardId>(),
    [moving, moved] = useState<Layout>({})
  const [view, set] = useState<Shift>({ x: 0, y: 0, zoom: 1 })
  const scroll = useRef<Shift>(view)
  const drag = useRef<{ id?: CardId; index: number; x: number; y: number; from: Point; did: boolean } | null>(
    null,
  )
  const skip = useRef(false)
  const lenses = useRef<Record<string, Shift>>({})
  // The DOM may clamp scrollTop when the next composition has a shorter surface.
  // Remember each viewport from scroll events before switching its contents.
  const tops = useRef<Record<string, number>>({})
  const pendingTop = useRef<number | undefined>(undefined)
  const lensMoves = useRef<{ compact?: Layout; regular?: Layout }>({})
  const [, refresh] = useState(0)
  const pick = (id: CardId) => (id === 'evolve' ? props.lab?.open() : props.select(id))
  // Keep the user's layout when the side inspector narrows a wide desktop.
  const layout = arrange(
    !props.lab && props.active && window.innerWidth > 1250 && size.width >= 875
      ? window.innerWidth
      : size.width,
    format,
  )
  const phone = layout.density === 'phone'
  const compact = layout.density === 'compact'
  const avail = size.width - (compact ? 52 : 68)
  const usable = size.height - 121
  const autoScale = Math.min(1.24, avail / layout.w)
  const adaptive = !!props.lab
  const short =
    !phone &&
    (adaptive
      ? usable < layout.h * Math.min(autoScale, compact ? 0.76 : 0.78)
      : size.height < layout.h * 0.68 + 117)
  const minH = short
    ? adaptive
      ? Math.ceil(layout.h * autoScale) + 132
      : compact
        ? Math.min(740, Math.max(568, size.width * 0.76))
        : 630
    : size.height
  const base = phone
    ? 1
    : adaptive
      ? Math.min(autoScale, (minH - 121) / layout.h)
      : Math.min(
          1.23,
          Math.min((size.width - (compact ? 68 : 90)) / layout.w, Math.max(0.65, (minH - 120) / layout.h)),
        )
  const zoom = phone ? 1 : base * view.zoom
  const scrollable = adaptive && short
  const viewportH = scrollable ? Math.max(168, size.height - size.inset) : minH
  const heightFor = (z: number) => (scrollable ? Math.max(viewportH, Math.ceil(layout.h * z) + 132) : minH)
  const zoneH = heightFor(zoom)
  const center = { x: size.width / 2, y: zoneH / 2 }
  const off = phone
    ? { x: (size.width - layout.w) / 2, y: 0 }
    : { x: center.x - (layout.w * zoom) / 2 + view.x, y: center.y - (layout.h * zoom) / 2 + view.y }
  const lensKey = compact ? 'compact' : 'regular'
  const local = format === 'focus'
  const positions = local
    ? lensMoves.current[lensKey] || {}
    : compact
      ? props.compactPositions || {}
      : props.positions
  const rects = place(layout, positions, moving)
  const { back, paths } = network(layout, rects)
  const pushing = props.lab?.busy
  const mark = (pushing ? 'evolve' : props.live) || focus || props.active
  const persist = (next: Layout) => {
    if (local) {
      lensMoves.current[lensKey] = next
      refresh(n => n + 1)
    } else props.change(next, compact)
  }
  const shift = (v: Shift) => {
    scroll.current = v
    set(v)
  }
  function fit() {
    if (phone) {
      if (el.current) el.current.scrollTop = 0
      return
    }
    const cards = layout.keys.map(k => rects[k])
    const x0 = Math.min(0, ...cards.map(c => c.x)),
      x1 = Math.max(layout.w, ...cards.map(c => c.x + c.w))
    const y0 = Math.min(0, ...cards.map(c => c.y)),
      y1 = Math.max(layout.h, ...cards.map(c => c.y + c.h), back.y + 20)
    const ratio = Math.min(
      1,
      (size.width - 62) / ((x1 - x0) * base),
      (viewportH - (scrollable ? 134 : 120)) / ((y1 - y0) * base),
    )
    if (scrollable) pendingTop.current = 0
    shift({
      zoom: ratio,
      x: ((layout.w - x0 - x1) / 2) * base * ratio,
      y: ((layout.h - y0 - y1) / 2) * base * ratio,
    })
  }
  function zoomTo(factor: number, cx = 0, cursorY?: number) {
    const cy = cursorY ?? 0
    const prev = scroll.current,
      next = clamp(prev.zoom * factor, Math.min(0.35, prev.zoom), 2.3 / base)
    if (scrollable && el.current) {
      // Zoom buttons are in the footer. Keep them in reach. For a pinch, keep the
      // visible point under the pointer and account for the changing scroll height.
      const h0 = heightFor(prev.zoom * base),
        h1 = heightFor(next * base)
      const old = pendingTop.current ?? el.current.scrollTop
      const top = cursorY === undefined ? h1 - viewportH : old + (h1 - h0) / 2 + cy * (next / prev.zoom - 1)
      pendingTop.current = clamp(top, 0, h1 - viewportH)
    }
    shift({
      zoom: next,
      x: cx + ((prev.x - cx) * next) / prev.zoom,
      y: scrollable ? (prev.y * next) / prev.zoom : cy + ((prev.y - cy) * next) / prev.zoom,
    })
  }
  useLayoutEffect(() => {
    const parent = el.current!
    function update() {
      const next = {
        width: parent.clientWidth,
        height: parent.clientHeight,
        inset: parent.querySelector<HTMLElement>('.fl-zone')?.offsetTop || 0,
      }
      resize(s => (s.width === next.width && s.height === next.height && s.inset === next.inset ? s : next))
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(parent)
    const bar = parent.querySelector('.fl-hud')
    if (bar) ro.observe(bar)
    return () => ro.disconnect()
  }, [short, phone, compact, format])
  useEffect(() => {
    const node = el.current!
    function wheel(e: WheelEvent) {
      if (phone || (short && !e.ctrlKey && !e.metaKey) || !node.contains(e.target as Node)) return
      if ((e.target as Element)?.closest?.('textarea,select,.fl-hud,.fl-dock,.lc-scroll')) return
      e.preventDefault()
      const r = node.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey)
        zoomTo(
          Math.exp(-e.deltaY * 0.008),
          e.clientX - r.left - center.x,
          e.clientY - r.top - heightFor(base * scroll.current.zoom) / 2 + node.scrollTop - size.inset,
        )
      else {
        const p = scroll.current
        shift({ ...p, x: p.x - (e.shiftKey ? e.deltaY : e.deltaX), y: p.y - (e.shiftKey ? 0 : e.deltaY) })
      }
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  }, [phone, short, base, size.width, size.height, size.inset, format])
  const cameraKey = format + '-' + layout.density + '-' + short
  useLayoutEffect(() => {
    const cache = lenses.current[cameraKey]
    drag.current = null
    moved({})
    pendingTop.current = tops.current[cameraKey] || 0
    shift(cache || { x: 0, y: 0, zoom: 1 })
    highlight(undefined)
    return () => {
      lenses.current[cameraKey] = scroll.current
    }
  }, [cameraKey])
  useLayoutEffect(() => {
    const parent = el.current
    if (!parent || pendingTop.current === undefined || scroll.current !== view) return
    parent.scrollTop = pendingTop.current
    tops.current[cameraKey] = parent.scrollTop
    pendingTop.current = undefined
  }, [view, zoneH, cameraKey])
  function begin(e: PE<HTMLDivElement>) {
    if (phone || (short && e.pointerType === 'touch') || e.button > 1) return
    const src = e.target as Element
    if (src.closest('button:not(.fl-open),textarea,input,select,.fl-hud,.fl-dock,.lc-control')) return
    const id =
      panning || e.button === 1
        ? undefined
        : (src.closest<HTMLElement>('[data-flow]')?.dataset.flow as CardId | undefined)
    const from = id ? rects[id] : view
    skip.current = false
    drag.current = { id, index: e.pointerId, x: e.clientX, y: e.clientY, from, did: false }
  }
  function move(e: PE<HTMLDivElement>) {
    const d = drag.current
    if (!d || d.index !== e.pointerId) return
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y
    if (!d.did) {
      if (Math.abs(dx) + Math.abs(dy) < 4) return
      el.current!.setPointerCapture(e.pointerId)
      d.did = true
      skip.current = true
    }
    if (d.id) {
      const pos = { x: clamp(d.from.x + dx / zoom, -2300, 3400), y: clamp(d.from.y + dy / zoom, -2000, 2700) }
      moved(l => ({ ...l, [d.id!]: pos }))
    } else shift({ ...view, x: d.from.x + dx, y: d.from.y + dy })
  }
  function end(e: PE<HTMLDivElement>) {
    const d = drag.current
    if (!d || d.index !== e.pointerId) return
    drag.current = null
    if (d.id && d.did && !phone) {
      const p = rects[d.id]
      persist({ ...positions, [d.id]: encodePosition(layout, d.id, p) })
      moved({})
    }
    if (d.did)
      setTimeout(() => {
        skip.current = false
      }, 40)
  }
  function rearrange() {
    if (!phone) persist({})
    moved({})
    shift({ x: 0, y: 0, zoom: 1 })
  }
  function key(e: KE<HTMLDivElement>, id: CardId) {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      pick(id)
      return
    }
    if (e.key.startsWith('Arrow') && !phone) {
      e.preventDefault()
      const c = rects[id],
        k = e.shiftKey ? 35 : 9
      const to = {
        x: clamp(c.x + (e.key === 'ArrowLeft' ? -k : e.key === 'ArrowRight' ? k : 0), -2300, 3400),
        y: clamp(c.y + (e.key === 'ArrowUp' ? -k : e.key === 'ArrowDown' ? k : 0), -2000, 2700),
      }
      persist({ ...positions, [id]: encodePosition(layout, id, to) })
    }
  }
  const ctrl = (label: string, icon: ReactNode, action: () => void, pressed?: boolean) => (
    <button title={label} aria-label={label} aria-pressed={pressed} onClick={action}>
      {icon}
    </button>
  )
  return (
    <div
      className={
        'fl-board ' +
        layout.density +
        (short ? ' short' : '') +
        (panning ? ' hand' : '') +
        (adaptive ? ' lc-board lc-' + format : '') +
        (props.lab?.change ? ' changing' : '') +
        (pushing ? ' running' : '')
      }
      data-composition={format}
      ref={el}
      onScroll={e => {
        if (pendingTop.current === undefined) tops.current[cameraKey] = e.currentTarget.scrollTop
      }}
      onPointerDown={begin}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onClick={e => {
        const t = e.target as Element
        if (!skip.current && !t.closest('[data-flow],button,.fl-hud,.fl-dock')) props.close?.()
      }}
      style={{
        backgroundPosition: off.x + 'px ' + off.y + 'px',
        backgroundSize: Math.max(12, 19 * zoom) + 'px ' + Math.max(12, 19 * zoom) + 'px',
      }}
    >
      <div className="fl-hud">{props.controls}</div>
      <div className="fl-zone" style={phone ? { height: layout.h } : short ? { height: zoneH } : undefined}>
        <div
          className="fl-world"
          style={{
            width: layout.w,
            height: layout.h,
            transform: 'translate(' + off.x + 'px,' + off.y + 'px) scale(' + zoom + ')',
          }}
        >
          <svg
            className="fl-wires"
            viewBox={'0 0 ' + layout.w + ' ' + layout.h}
            width={layout.w}
            height={layout.h}
            aria-hidden="true"
          >
            <defs>
              <marker
                id={'arr' + idPrefix}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path d="M0 0 10 5 0 10Z" fill="#907edd" />
              </marker>
            </defs>
            {back.d && <path d={back.d} className="fl-return" markerEnd={'url(#arr' + idPrefix + ')'} />}
            {paths.map(({ n, d, from }) => (
              <g
                key={from + n}
                className={
                  'fl-edge' +
                  (mark === n || mark === from ? ' lit' : '') +
                  (props.live === n || (pushing && n === 'evolve') ? ' busy' : '')
                }
              >
                <path d={d} className="fl-under" />
                <path d={d} className="fl-arc" />
                <path
                  d={d}
                  className="fl-hit"
                  onClick={e => {
                    e.stopPropagation()
                    pick(n)
                  }}
                  onPointerEnter={() => highlight(n)}
                  onPointerLeave={() => highlight(undefined)}
                />
              </g>
            ))}
          </svg>
          {(!local || phone) && (
            <button
              className="fl-feedback"
              style={{ left: back.x, top: back.y }}
              onClick={props.openFeedback}
            >
              <Repeat2 />
              {props.feedback}
              <ArrowUpRight />
            </button>
          )}
          {layout.keys.map(n => {
            const c = rects[n]
            const name =
              n === 'evolve'
                ? '自动进化'
                : !adaptive
                  ? nodeTitle[n]
                  : n === 'loop'
                    ? '玩法设计'
                    : n === 'test'
                      ? '平行推演'
                      : nodeTitle[n]
            return (
              <div
                className={
                  'fl-node fn-' +
                  n +
                  (mark === n ? ' on' : '') +
                  (props.live === n || (pushing && n === 'evolve') ? ' live' : '')
                }
                role="group"
                key={n}
                data-flow={n}
                aria-label={name}
                style={{
                  left: c.x,
                  top: c.y,
                  width: c.w,
                  height: c.h,
                  zIndex: drag.current?.id === n ? 5 : props.active === n ? 3 : 1,
                }}
                onMouseEnter={() => highlight(n)}
                onMouseLeave={() => highlight(undefined)}
                onKeyDown={e => key(e, n)}
                onClick={e => {
                  if (
                    !skip.current &&
                    !(e.target as Element).closest('button,input,select,a,.lc-control') &&
                    !panning
                  )
                    pick(n)
                }}
              >
                <button
                  className="fl-open"
                  aria-label={'查看' + name}
                  onClick={() => {
                    if (!skip.current && !panning) pick(n)
                  }}
                  onKeyDown={e => {
                    if (e.key.startsWith('Arrow')) key(e as unknown as KE<HTMLDivElement>, n)
                  }}
                />
                {n === 'evolve' ? props.lab?.content : props.render(n, layout.density)}
                {n === 'evolve' && back.port && (
                  <i className="fl-port" style={{ left: back.port.x - c.x, top: back.port.y - c.y }} />
                )}
                <div className="fl-grip">
                  <GripVertical />
                </div>
                {paths
                  .flatMap(({ n: id, a, b, from }) => (from === n ? [a] : id === n ? [b] : []))
                  .map((p, i) => (
                    <i key={i} className="fl-port" style={{ left: p.x - c.x, top: p.y - c.y }} />
                  ))}
              </div>
            )
          })}
        </div>
      </div>
      {!phone && (
        <div className="fl-tools">
          {ctrl('选择和移动节点', <MousePointer2 />, () => hand(false), !panning)}
          {ctrl('平移画布', <Hand />, () => hand(true), panning)}
          <i />
          {ctrl('缩小', <ZoomOut />, () => zoomTo(1 / 1.16))}
          <button onClick={fit} title="适应窗口">
            {Math.round(zoom * 100)}%
          </button>
          {ctrl('放大', <ZoomIn />, () => zoomTo(1.16))}
          <i />
          {ctrl('查看全图', <Scan />, fit)}
          {ctrl('自动排列', <Workflow />, rearrange)}
          {view.x || view.y || view.zoom !== 1
            ? ctrl('回到初始视角', <RotateCcw />, () => shift({ x: 0, y: 0, zoom: 1 }))
            : null}
        </div>
      )}
      <div className="fl-dock">{props.foot}</div>
    </div>
  )
}
