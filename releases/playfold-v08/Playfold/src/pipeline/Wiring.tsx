import { useEffect, useRef, useState, type PointerEvent } from 'react'
import {
  ArrowRight,
  Check,
  GripVertical,
  Minus,
  Move,
  Plus,
  SlidersHorizontal,
  X,
  Play,
  RotateCcw,
  LoaderCircle,
} from 'lucide-react'
import { useQuick } from './quickContext.tsx'
import { moduleFor } from './modulePlan.ts'
import { useWorkshop, nodeIcons } from './context.tsx'
import { type Node, baseGraph, connectionError, graph } from './plan.ts'
import { type Point, type Line, ready, wire, start, pending, affected } from './line.ts'
import './wiring.css'

const w = 156,
  h = 68,
  dx = 212,
  dy = 98
const fixed: Partial<Record<Node, [number, number]>> = {
  producer: [0, 2.5],
  mix: [2, 1.5],
  visual: [1, 4],
  narrative: [1, 5],
  cast: [3, 5],
  sound: [3, 6],
  enemies: [2, 3],
  quest: [2, 4.5],
  map: [3, 2.5],
  box: [3, 1],
  build: [4, 2.5],
  audit: [4, 3.5],
  trial: [4, 4.5],
  rsi: [4, 5.5],
}
const staged: Partial<Record<Node, [number, number]>> = {
  producer: [0, 2],
  box: [2, 2],
  probe: [3, 2],
  refine: [4, 2],
  mix: [5, 2],
  scope: [6, 2],
  narrative: [7, 0],
  map: [7, 1],
  code: [7, 2],
  visual: [7, 3],
  animate: [7, 4],
  tech: [7, 5],
  hud: [7, 6],
  sound: [7, 7],
  quest: [8, 0.5],
  enemies: [8, 2],
  cast: [8, 3],
  build: [9, 3],
  audit: [10, 3],
  trial: [11, 3],
  rsi: [12, 3],
}
function curve(a: Point, b: Point) {
  const x = a.x + w,
    y = a.y + h / 2,
    xx = b.x,
    yy = b.y + h / 2
  const bend = Math.max(26, Math.abs(xx - x) * 0.45)
  if (xx < x && Math.abs(yy - y) > 12)
    return [
      'M',
      x,
      y,
      'C',
      x + 68,
      y,
      x + 68,
      (y + yy) / 2,
      (x + xx) / 2,
      (y + yy) / 2,
      'S',
      xx - 68,
      yy,
      xx,
      yy,
    ].join(' ')
  return ['M', x, y, 'C', x + bend, y, xx - bend, yy, xx, yy].join(' ')
}
type Moving = { id: Node; at: Point; start: Point }
export function Wiring() {
  const { p, update, inspect, done, live } = useWorkshop()
  const quick = useQuick()
  const scroll = useRef<HTMLDivElement>(null),
    surface = useRef<HTMLDivElement>(null)
  const [z, zoom] = useState(0.89)
  const [moving, move] = useState<Moving>()
  const [shift, locate] = useState<Line['wiring']>()
  const [port, connect] = useState<{ from: Node; at: Point }>()
  const [source, choose] = useState<Node>('narrative')
  const [target, aim] = useState<Node>('visual')
  const [selected, select] = useState<Node>('narrative')
  const [armed, enable] = useState(false)
  const [hint, say] = useState('')
  const [remove, detach] = useState(false)
  const nodes = baseGraph(p.order),
    links = p.order.links || [],
    ordered = graph(p.order)
  const details = ordered.find(k => k.id === selected) || ordered[0]
  const name = (id: Node) => nodes.find(n => n.id === id)?.name
  const point = (id: Node) => {
    const [x, y] = (p.order.workflow === 'staged' ? staged : fixed)[id] || [
      1,
      p.order.rank.findIndex(k => k === id) + (4 - p.order.rank.length) / 2,
    ]
    return shift?.[id] || p.wiring?.[id] || { x: 36 + dx * x, y: 30 + dy * y }
  }
  const width = Math.max(...nodes.map(t => point(t.id).x + w + 46))
  const height = Math.max(...nodes.map(t => point(t.id).y + h + 40))
  const connected = links.some(k => k.from === source && k.to === target)
  const invalid = connected ? undefined : connectionError(p.order, source, target)
  const blocked = !!p.job || !!pending(p)
  const allow = ready(p)
  useEffect(() => {
    const el = scroll.current
    if (el) zoom(Math.max(0.7, Math.min(1, (el.clientWidth - 8) / width, (el.clientHeight - 8) / height)))
  }, [])
  function pointer(e: PointerEvent): Point {
    const r = surface.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / z, y: (e.clientY - r.top) / z }
  }
  function begin(e: PointerEvent, id: Node) {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    select(id)
    move({ id, at: point(id), start: pointer(e) })
  }
  function beginWire(id: Node) {
    choose(id)
    select(id)
    enable(true)
    detach(false)
    say('')
    const available = nodes.find(k => !connectionError(p.order, id, k.id))
    if (available) aim(available.id)
  }
  function pair(a: Node, b: Node) {
    choose(a)
    aim(b)
    enable(false)
    detach(false)
    say('')
    select(b)
  }
  function apply() {
    if (blocked || invalid) return
    if (connected && !remove) {
      detach(true)
      return
    }
    if (update(x => wire(x, source, target, connected))) {
      say((connected ? '已断开 ' : '已连接 ') + name(source) + ' → ' + name(target))
      enable(false)
      detach(false)
    }
  }
  const trace = affected(p, [target])
  const pendingCount = trace.filter(n => done[n]).length
  function focus(id: Node) {
    select(id)
    const el = scroll.current,
      pt = point(id)
    if (el)
      el.scrollTo({
        left: (pt.x + w / 2) * z - el.clientWidth / 2,
        top: (pt.y + h / 2) * z - el.clientHeight / 2,
      })
  }
  const options = nodes.map(n => (
    <option key={n.id} value={n.id}>
      {n.name}
    </option>
  ))
  return (
    <section
      className="pw-editor"
      aria-label="专业连线画布"
      onKeyDown={e => {
        if (e.key === 'Escape') {
          enable(false)
          connect(undefined)
          move(undefined)
          locate(undefined)
          detach(false)
        }
      }}
    >
      <div className="pw-line">
        <div className="pw-picker">
          <select
            aria-label="连线上游"
            value={source}
            onChange={e => {
              const t = e.target.value as Node
              pair(t, target)
              focus(t)
            }}
          >
            {options}
          </select>
          <ArrowRight />
          <select
            aria-label="连线下游"
            value={target}
            onChange={e => {
              const t = e.target.value as Node
              pair(source, t)
              focus(t)
            }}
          >
            {options}
          </select>
          <button className="pw-primary" disabled={blocked || !!invalid} onClick={apply}>
            {connected ? (remove ? '确认断开' : '断开') : '连接'}
          </button>
        </div>
        <small role="status">
          {p.job
            ? '任务运行中，暂停后可编辑连线。'
            : pending(p)
              ? '先处理待选版本，再修改连线。'
              : armed
                ? '点选目标节点，或将输出端拖到输入端。'
                : hint ||
                  invalid ||
                  (pendingCount
                    ? '将重跑 ' + pendingCount + ' 个已完成节点，保留已合成版本。'
                    : '下游将等待上游交付。灰色基础连接保留。')}
        </small>
      </div>
      <div className="pw-scroll" ref={scroll}>
        <div className="pw-size" style={{ width: width * z, height: height * z }}>
          <div
            ref={surface}
            className="pw-space"
            style={{ width, height, transform: 'scale(' + z + ')' }}
            onPointerMove={e => {
              if (port) {
                connect({ ...port, at: pointer(e) })
                return
              }
              if (!moving) return
              const pos = pointer(e)
              const x = Math.max(22, Math.min(3600, Math.round(moving.at.x + pos.x - moving.start.x)))
              const y = Math.max(20, Math.min(2400, Math.round(moving.at.y + pos.y - moving.start.y)))
              locate({ [moving.id]: { x, y } })
            }}
            onPointerUp={e => {
              if (moving && shift) update(x => ({ ...x, wiring: { ...x.wiring, ...shift } }))
              if (port) {
                const end = document
                  .elementFromPoint(e.clientX, e.clientY)
                  ?.closest<HTMLElement>('[data-work]')?.dataset.work as Node | undefined
                if (end && port.from !== end) pair(port.from, end)
              }
              connect(undefined)
              move(undefined)
              locate(undefined)
            }}
            onPointerCancel={() => {
              move(undefined)
              locate(undefined)
              connect(undefined)
            }}
          >
            <svg aria-hidden="true" width={width} height={height}>
              {ordered.map(t =>
                t.needs.map(k => {
                  const extra = links.some(l => l.from === k && l.to === t.id)
                  return (
                    <path
                      key={k + '-' + t.id}
                      data-edge={k + '-' + t.id}
                      data-custom={extra || undefined}
                      data-hot={t.id === selected || k === selected || undefined}
                      d={curve(point(k), point(t.id))}
                    />
                  )
                }),
              )}
              {port && (
                <path
                  data-custom="true"
                  d={curve(point(port.from), { x: port.at.x, y: port.at.y - h / 2 })}
                />
              )}
            </svg>
            {nodes.map(t => {
              const id = t.id,
                Icon = nodeIcons[id],
                running = live?.nodes.includes(id),
                ok = !!done[id],
                available = allow.some(x => x.id === id)
              const valid = armed && !connectionError(p.order, source, id)
              return (
                <div
                  key={id}
                  data-work={id}
                  style={{ left: point(id).x, top: point(id).y, width: w, height: h }}
                  data-selected={id === selected || undefined}
                  data-dragging={moving?.id === id || undefined}
                  data-valid={valid || undefined}
                >
                  <button
                    disabled={blocked}
                    className="pw-in"
                    aria-label={t.name + '输入端'}
                    onClick={() => pair(source, id)}
                  />
                  <button
                    className="pw-grip"
                    aria-label={'移动' + t.name}
                    onPointerDown={e => begin(e, id)}
                    onKeyDown={e => {
                      if (!e.key.startsWith('Arrow')) return
                      e.preventDefault()
                      const pt = point(id)
                      update(x => ({
                        ...x,
                        wiring: {
                          ...x.wiring,
                          [id]: {
                            x: Math.min(
                              3600,
                              Math.max(
                                22,
                                pt.x + (e.key === 'ArrowLeft' ? -12 : e.key === 'ArrowRight' ? 12 : 0),
                              ),
                            ),
                            y: Math.min(
                              2400,
                              Math.max(
                                20,
                                pt.y + (e.key === 'ArrowUp' ? -12 : e.key === 'ArrowDown' ? 12 : 0),
                              ),
                            ),
                          },
                        },
                      }))
                    }}
                  >
                    <GripVertical />
                  </button>
                  <button
                    className="pw-node"
                    onClick={() => {
                      if (armed) pair(source, id)
                      else {
                        select(id)
                        quick.open(moduleFor(id))
                      }
                    }}
                  >
                    <strong>
                      <Icon />
                      {t.name}
                    </strong>
                    <small>
                      {running ? (
                        <>
                          <LoaderCircle className="spin" />
                          执行中
                        </>
                      ) : ok ? (
                        <>
                          <Check />
                          已交付
                        </>
                      ) : available ? (
                        '可执行'
                      ) : (
                        '等待上游'
                      )}
                    </small>
                  </button>
                  <button
                    className="pw-out"
                    disabled={blocked}
                    aria-label={t.name + '输出端'}
                    onPointerDown={e => {
                      if (e.button !== 0) return
                      e.currentTarget.setPointerCapture(e.pointerId)
                      beginWire(id)
                      connect({ from: id, at: pointer(e) })
                    }}
                    onClick={e => {
                      if (e.detail === 0) beginWire(id)
                    }}
                  />
                </div>
              )
            })}
          </div>
        </div>
      </div>
      <div className="pw-zoom">
        <button aria-label="缩小连线" disabled={z <= 0.42} onClick={() => zoom(Math.max(0.42, z - 0.1))}>
          <Minus />
        </button>
        <button
          aria-label="适配连线全图"
          onClick={() => {
            const el = scroll.current!
            zoom(Math.max(0.42, Math.min(1, (el.clientWidth - 10) / width, (el.clientHeight - 10) / height)))
          }}
        >
          {Math.round(z * 100)}%
        </button>
        <button aria-label="放大连线" disabled={z >= 1.5} onClick={() => zoom(Math.min(1.5, z + 0.1))}>
          <Plus />
        </button>
        <button
          title="恢复默认位置"
          aria-label="恢复连线布局"
          onClick={() => update(x => ({ ...x, wiring: undefined }))}
        >
          <RotateCcw />
        </button>
      </div>
      <div className="pw-focus">
        <div>
          <strong>{details.name}</strong>
          <span>{details.owner}</span>
          <p>
            {details.needs.length ? '等待 ' + details.needs.map(name).join('、') + '。' : ''}
            {details.purpose}
          </p>
        </div>
        <button onClick={() => inspect(details.id)}>
          <SlidersHorizontal />
          编辑细节
        </button>
        <button
          className="pw-primary"
          disabled={blocked || !allow.some(n => n.id === details.id)}
          onClick={() => update(x => start(x, { kind: 'one', node: details.id }))}
        >
          <Play />
          执行节点
        </button>
      </div>
      <div className="pw-custom">
        <b>自定义连接 · {links.length}</b>
        {links.length ? (
          links.map(l => (
            <button
              key={l.from + '-' + l.to}
              onClick={() => {
                pair(l.from, l.to)
                focus(l.to)
              }}
            >
              {name(l.from)} <ArrowRight /> {name(l.to)} {source === l.from && target === l.to && <Check />}
            </button>
          ))
        ) : (
          <span>
            <Move />
            拖动手柄调整布局，点击节点右端开始连线
          </span>
        )}
        {armed && (
          <button onClick={() => enable(false)}>
            <X />
            取消
          </button>
        )}
      </div>
    </section>
  )
}
