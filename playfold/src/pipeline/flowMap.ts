import type { Point, Position } from './line.ts'
import type { Node } from './plan.ts'

export type Rect = Point & { w: number; h: number }
export type Layout = Record<Position, Rect>
export const initial: Layout = {
  producer: { x: 0, y: 0, w: 243, h: 359 },
  design: { x: 281, y: 0, w: 296, h: 359 },
  content: { x: 0, y: 402, w: 577, h: 226 },
  build: { x: 618, y: 0, w: 410, h: 359 },
  trial: { x: 1070, y: 0, w: 292, h: 359 },
  rsi: { x: 618, y: 402, w: 744, h: 226 },
}
export const cards: Position[] = ['producer', 'design', 'content', 'build', 'trial', 'rsi']
export const group: Record<Position, Node[]> = {
  producer: ['producer'],
  design: ['echo', 'counter', 'guide', 'salvage', 'mix'],
  content: ['visual', 'quest', 'cast', 'narrative', 'enemies', 'sound'],
  build: ['map', 'box', 'build', 'audit'],
  trial: ['trial'],
  rsi: ['rsi'],
}
export const nodeGroup = (id: Node) => cards.find(k => group[k].includes(id))!
export const initialSize = { w: 1362, h: 628 }
export type Wire = { from: Position; to: Position; d: string; start: Point; end: Point; arrow?: string }
type Edge = 'l' | 'r' | 't' | 'b'
type Route = [Position, Position, Edge, Edge, number, number]
const links: Route[] = [
  ['producer', 'design', 'r', 'l', 0.64, 0.42],
  ['producer', 'content', 'b', 't', 0.5, 0.21],
  ['design', 'build', 'r', 'l', 0.45, 0.45],
  ['content', 'build', 'r', 'l', 0.51, 0.87],
  ['build', 'trial', 'r', 'l', 0.5, 0.5],
  ['trial', 'rsi', 'b', 't', 0.5, 0.81],
  ['rsi', 'design', 't', 'b', 0.19, 0.55],
]
const point = (r: Rect, side: Edge, where: number): Point => {
  if (side === 'b' || side === 't') return { x: r.x + r.w * where, y: r.y + (side === 'b' ? r.h : 0) }
  return { x: r.x + (side === 'r' ? r.w : 0), y: r.y + r.h * where }
}
const pair = (p: Point) => p.x + ' ' + p.y
function link(rects: Layout, route: Route, joints: Point[] = []): Wire {
  const [from, to, first, last, f, t] = route
  const start = point(rects[from], first, f),
    end = point(rects[to], last, t)
  const h = Math.max(16, Math.abs(end.x - start.x) * 0.53)
  const k = Math.max(15, Math.abs(end.y - start.y) * 0.56) * (from === 'rsi' ? 1.35 : 1)
  const handle = (p: Point, side: Edge) => ({
    x: p.x + (side === 'l' ? -h : side === 'r' ? h : 0),
    y: p.y + (side === 't' ? -k : side === 'b' ? k : 0),
  })
  let d = 'M ' + pair(start)
  if (joints.length) {
    // Round the right angles around the outside of narrow columns.
    let prev = start
    const approach = (a: Point, b: Point) => {
      const dx = b.x - a.x,
        dy = b.y - a.y
      const n = Math.min(0.5, 9 / Math.max(1, Math.hypot(dx, dy)))
      return { x: a.x + dx * n, y: a.y + dy * n }
    }
    joints.forEach((p, i) => {
      const next = joints[i + 1] || end
      d += ' L ' + pair(approach(p, prev)) + ' Q ' + pair(p) + ' ' + pair(approach(p, next))
      prev = p
    })
    d += ' L ' + pair(end)
  } else d += ' C ' + pair(handle(start, first)) + ' ' + pair(handle(end, last)) + ' ' + pair(end)
  const arrow =
    from === 'rsi'
      ? last === 'r'
        ? 'M ' + (end.x + 12) + ' ' + (end.y - 4) + ' l-6 4 6 4'
        : 'M ' + (end.x - 5) + ' ' + (end.y + 12) + ' l5 -6 5 6'
      : undefined
  return { from, to, start, end, d, arrow }
}
export const broadWires = (r: Layout) => links.map(v => link(r, v))
// A CSS grid wraps at tablet widths. Read its *actual* bounds so wires stay attached
// when content, font metrics, the conversation rail, or the screen orientation change.
export function narrowWires(r: Layout, w: number): Wire[] {
  const p = r.producer,
    d = r.design,
    c = r.content,
    b = r.build,
    t = r.trial,
    a = r.rsi
  const upright = d.y > p.y + p.h / 2
  const lower = t.y > b.y + b.h / 2
  const outside = w - 6,
    inside = w - 15
  const designPath = upright
    ? link(r, ['producer', 'design', 'b', 't', 0.54, 0.54])
    : link(r, ['producer', 'design', 'r', 'l', 0.65, 0.44])
  const contentPath = upright
    ? link(
        r,
        ['producer', 'content', 'l', 'l', 0.71, 0.42],
        [
          { x: 7, y: p.y + p.h * 0.71 },
          { x: 7, y: c.y + c.h * 0.42 },
        ],
      )
    : link(r, ['producer', 'content', 'b', 't', 0.35, (p.x + p.w * 0.35 - c.x) / c.w])
  const m = (c.y + c.h + b.y) / 2
  const mixPath = lower
    ? link(
        r,
        ['design', 'build', 'r', 'r', 0.58, 0.4],
        [
          { x: inside, y: d.y + d.h * 0.58 },
          { x: inside, y: b.y + b.h * 0.4 },
        ],
      )
    : link(
        r,
        ['design', 'build', 'r', 't', 0.63, 0.81],
        [
          { x: inside, y: d.y + d.h * 0.63 },
          { x: inside, y: m },
          { x: b.x + b.w * 0.81, y: m },
        ],
      )
  const join = link(r, ['content', 'build', 'b', 't', (b.x + b.w * 0.32 - c.x) / c.w, 0.32])
  const both = lower
    ? link(r, ['build', 'trial', 'b', 't', 0.5, 0.5])
    : link(r, ['build', 'trial', 'r', 'l', 0.54, 0.52])
  const judge = link(r, ['trial', 'rsi', 'b', 't', 0.55, (t.x + t.w * 0.55 - a.x) / a.w])
  const ret = link(
    r,
    ['rsi', 'design', 'r', 'r', 0.5, 0.22],
    [
      { x: outside, y: a.y + a.h * 0.5 },
      { x: outside, y: d.y + d.h * 0.22 },
    ],
  )
  return [designPath, contentPath, mixPath, join, both, judge, ret]
}
