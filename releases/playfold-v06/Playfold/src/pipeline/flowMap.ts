import type { Point, Position } from './line.ts'
import type { Node } from './plan.ts'

export type Rect = Point & { w: number; h: number }
export type Layout = Record<Position, Rect>
export const initial: Layout = {
  producer: { x: 0, y: 0, w: 243, h: 359 },
  design: { x: 281, y: 0, w: 296, h: 359 },
  box: { x: 615, y: 0, w: 314, h: 359 },
  build: { x: 967, y: 0, w: 395, h: 359 },
  content: { x: 0, y: 406, w: 577, h: 264 },
  rsi: { x: 615, y: 406, w: 407, h: 264 },
  trial: { x: 1060, y: 406, w: 302, h: 264 },
}
export const cards: Position[] = ['producer', 'design', 'box', 'content', 'build', 'trial', 'rsi']
export const nodeNames: Record<Position, string> = {
  producer: '需求与制作人',
  design: '玩法设计',
  content: '内容制作',
  box: '关卡白模',
  build: '实机合成',
  trial: '平行推演',
  rsi: '自动进化',
}
export const group: Record<Position, Node[]> = {
  producer: ['producer'],
  design: ['echo', 'counter', 'guide', 'salvage', 'probe', 'refine', 'mix'],
  content: ['visual', 'quest', 'cast', 'narrative', 'enemies', 'sound', 'code', 'animate', 'tech', 'hud'],
  box: ['map', 'box', 'scope'],
  build: ['build', 'audit'],
  trial: ['trial'],
  rsi: ['rsi'],
}
export const nodeGroup = (id: Node) => cards.find(k => group[k].includes(id))!
export const initialSize = { w: 1362, h: 670 }
export type Wire = {
  from: Position
  to: Position
  d: string
  start: Point
  end: Point
  arrow?: string
  branch?: number
}
type Edge = 'l' | 'r' | 't' | 'b'
type Route = [Position, Position, Edge, Edge, number, number]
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
      ? last === 'l'
        ? 'M ' + (end.x - 12) + ' ' + (end.y - 4) + ' l6 4 -6 4'
        : last === 'r'
          ? 'M ' + (end.x + 12) + ' ' + (end.y - 4) + ' l-6 4 6 4'
          : 'M ' + (end.x - 5) + ' ' + (end.y + 12) + ' l5 -6 5 6'
      : undefined
  return { from, to, start, end, d, arrow }
}
// Each branch terminates at its own playable blockout. On stacked screens
// there is room to fan the ports across the shared horizontal edge instead.
function branches(r: Layout, count: number, vertical: boolean, tabs = false, exercises = false): Wire[] {
  const n = Math.max(1, count)
  const centre = (i: number, bar: boolean) => {
    const h = bar ? 212 : 246
    return (179 + (bar ? 18 : 0) + (i - (n - 1) / 2) * Math.min(81, h / n)) / 359
  }
  return Array.from({ length: n }, (_, i) => {
    const stop = (i + 1) / (n + 1)
    const wire = vertical
      ? link(r, ['design', 'box', 'b', 't', stop, stop])
      : link(r, ['design', 'box', 'r', 'l', centre(i, tabs), centre(i, exercises)])
    return count ? { ...wire, branch: i } : wire
  })
}
export function broadWires(r: Layout, count = 0, tabs = false, exercises = false, staged = false): Wire[] {
  const c = r.content,
    m = r.box,
    b = r.build,
    a = r.rsi,
    d = r.design
  // Keep the two feed lines in the remaining gutter when moving a card.
  // Leave unrelated paths alone unless a moved neighbour actually occludes one.
  const right = d.x + d.w,
    base = d.y + d.h
  const between = (Math.max(c.x + c.w, right < m.x ? right : c.x + c.w) + m.x) / 2
  const floor = Math.min(c.y, a.y)
  const free = base < floor && d.x < c.x + c.w * 0.84 && right > c.x + c.w * 0.84
  const lane = Math.max(c.y - (c.y - b.y - b.h) * 0.33, free ? base + (floor - base) * 0.67 : -Infinity)
  const loop = base + (a.y - base) * 0.33
  return [
    link(r, ['producer', 'design', 'r', 'l', 0.64, 0.45]),
    ...(staged ? [] : [link(r, ['producer', 'content', 'b', 't', 0.5, 0.21])]),
    ...branches(r, count, false, tabs, exercises),
    staged
      ? link(
          r,
          ['box', 'content', 'l', 'r', 0.925, 0.4],
          [
            { x: between, y: m.y + m.h * 0.925 },
            { x: between, y: c.y + c.h * 0.4 },
          ],
        )
      : link(
          r,
          ['content', 'box', 'r', 'l', 0.4, 0.925],
          [
            { x: between, y: c.y + c.h * 0.4 },
            { x: between, y: m.y + m.h * 0.925 },
          ],
        ),
    link(
      r,
      ['content', 'build', 't', 'b', 0.84, 0.17],
      [
        { x: c.x + c.w * 0.84, y: lane },
        { x: b.x + b.w * 0.17, y: lane },
      ],
    ),
    link(r, ['box', 'build', 'r', 'l', 0.51, 0.51]),
    link(r, ['build', 'trial', 'b', 't', 0.62, 0.5]),
    link(r, ['trial', 'rsi', 'l', 'r', 0.5, 0.5]),
    ...(staged ? [link(r, ['rsi', 'content', 'l', 'r', 0.7, 0.7])] : []),
    link(
      r,
      ['rsi', 'design', 't', 'b', 0.35, 0.48],
      [
        { x: a.x + a.w * 0.35, y: loop },
        { x: d.x + d.w * 0.48, y: loop },
      ],
    ),
  ]
}
// Use measured bounds for tablet and phone. Long paths go around the cards,
// leaving their controls, miniature levels and text unobstructed.
export function narrowWires(r: Layout, w: number, count = 0, staged = false): Wire[] {
  const { producer: p, design: d, content: c, build: b, trial: t, rsi: a } = r
  const upright = d.y > p.y + p.h / 2
  const mid = (c.y + c.h + b.y) / 2
  const side = (from: Position, to: Position, edge: 'l' | 'r', x: number, y0: number, y1: number) =>
    link(
      r,
      [from, to, edge, edge, y0, y1],
      [
        { x, y: r[from].y + r[from].h * y0 },
        { x, y: r[to].y + r[to].h * y1 },
      ],
    )
  return [
    upright
      ? link(r, ['producer', 'design', 'b', 't', 0.5, 0.5])
      : link(r, ['producer', 'design', 'r', 'l', 0.65, 0.44]),
    ...(staged
      ? []
      : [
          upright
            ? side('producer', 'content', 'l', 6, 0.7, 0.43)
            : link(r, ['producer', 'content', 'b', 't', 0.45, 0.45]),
        ]),
    ...branches(r, count, true),
    staged
      ? upright
        ? link(r, ['box', 'content', 'b', 't', 0.47, 0.47])
        : link(r, ['box', 'content', 'l', 'r', 0.57, 0.55])
      : upright
        ? link(r, ['content', 'box', 't', 'b', 0.47, 0.47])
        : link(r, ['content', 'box', 'r', 'l', 0.55, 0.57]),
    upright
      ? link(r, ['content', 'build', 'b', 't', 0.41, 0.41])
      : link(
          r,
          ['content', 'build', 'b', 't', 0.78, 0.29],
          [
            { x: c.x + c.w * 0.78, y: mid },
            { x: b.x + b.w * 0.29, y: mid },
          ],
        ),
    upright ? side('box', 'build', 'r', w - 14, 0.68, 0.25) : link(r, ['box', 'build', 'b', 't', 0.67, 0.67]),
    upright
      ? link(r, ['build', 'trial', 'b', 't', 0.51, 0.51])
      : link(r, ['build', 'trial', 'l', 'r', 0.5, 0.5]),
    link(r, ['trial', 'rsi', 'b', 't', 0.5, (t.x + t.w * 0.5 - a.x) / a.w]),
    ...(staged ? [side('rsi', 'content', 'l', 6, 0.55, 0.43)] : []),
    side('rsi', 'design', 'r', w - 5, 0.5, 0.22),
  ]
}
