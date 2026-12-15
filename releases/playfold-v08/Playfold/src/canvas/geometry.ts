import { nodeOrder, inputs, type CardId, type Layout } from './flow.ts'
import type { Point } from '../bell/rules.ts'
type Card = Point & { w: number; h: number }
type LayoutMap = Record<CardId, Card>
export type Connection = { a: Point; b: Point; n: CardId; from: CardId; d: string }
export type ReturnPath = { x: number; y: number; d: string; port?: Point }
export type Format = 'make' | 'all' | 'focus'
export type Density = 'regular' | 'compact' | 'phone'
const card = (x: number, y: number, w: number, h: number): Card => ({ x, y, w, h })
function classic(width: number) {
  const density: Density = width < 700 ? 'phone' : width < 1120 ? 'compact' : 'regular'
  if (density === 'regular') {
    return {
      density,
      w: 1326,
      h: 607,
      rects: {
        idea: card(0, 187, 199, 206),
        loop: card(256, 26, 238, 218),
        art: card(256, 311, 238, 218),
        map: card(557, 26, 238, 218),
        actor: card(557, 311, 238, 218),
        build: card(861, 40, 465, 370),
        test: card(861, 451, 465, 91),
      },
    }
  }
  if (density === 'compact') {
    return {
      density,
      w: 1002,
      h: 670,
      rects: {
        idea: card(25, 0, 513, 110),
        loop: card(25, 165, 225, 203),
        art: card(25, 428, 225, 203),
        map: card(312, 165, 226, 203),
        actor: card(312, 428, 226, 203),
        build: card(592, 143, 410, 338),
        test: card(592, 543, 410, 87),
      },
    }
  }
  const w = Math.max(282, width - 28),
    col = (w - 16) / 2,
    h = Math.round(col * 0.5625) + 75,
    y = 158,
    gap = 44
  const b = y + 2 * h + 2 * gap,
    hh = Math.round(w * 0.5625) + 97
  return {
    density,
    w,
    h: b + hh + 166,
    rects: {
      idea: card(0, 6, w, 112),
      loop: card(0, y, col, h),
      art: card(col + 16, y, col, h),
      map: card(0, y + h + gap, col, h),
      actor: card(col + 16, y + h + gap, col, h),
      build: card(0, b, w, hh),
      test: card(0, b + hh + 34, w, 81),
    },
  }
}
const port = (n: Card, d: 'r' | 'l' | 'b' | 't', t = 0.5): Point => ({
  x: n.x + n.w * (d === 'l' ? 0 : d === 'r' ? 1 : t),
  y: n.y + n.h * (d === 't' ? 0 : d === 'b' ? 1 : t),
})
const coord = (p: Point) => p.x + ',' + p.y
function wire(a: Point, b: Point, vertical: boolean) {
  const len = vertical ? Math.abs(b.y - a.y) * 0.56 : Math.abs(b.x - a.x) * 0.56
  const d = Math.max(vertical ? 14 : 22, len)
  const mx = vertical ? 0 : d,
    my = vertical ? d : 0
  return (
    'M' +
    coord(a) +
    ' C' +
    (a.x + mx) +
    ',' +
    (a.y + my) +
    ' ' +
    (b.x - mx) +
    ',' +
    (b.y - my) +
    ' ' +
    coord(b)
  )
}
function links(layout: LayoutMap, mode: Density): Connection[] {
  return nodeOrder.flatMap(n =>
    inputs[n].map((from, i) => {
      const u = layout[from],
        v = layout[n],
        phone = mode === 'phone'
      const vertical = phone || n === 'test'
      let a = port(u, vertical ? 'b' : 'r'),
        b = port(v, vertical ? 't' : 'l')
      const first = from === 'idea'
      if (first) {
        if (phone) a = port(u, 'b', n === 'loop' ? 0.245 : 0.755)
        else a = port(u, 'r', n === 'loop' ? 0.32 : 0.68)
      }
      if (n === 'build')
        b = port(v, phone ? 't' : 'l', phone ? (i === 0 ? 0.245 : 0.755) : i === 0 ? 0.31 : 0.77)
      if (first && mode === 'compact') {
        a = port(u, 'l')
        b = port(v, 'l')
        const length = n === 'loop' ? 21 : 39,
          x = Math.min(a.x, b.x) - length
        const d =
          'M' +
          coord(a) +
          ' C' +
          x +
          ',' +
          a.y +
          ' ' +
          x +
          ',' +
          a.y +
          ' ' +
          x +
          ',' +
          (a.y + length) +
          ' L' +
          x +
          ',' +
          (b.y - length) +
          ' Q' +
          x +
          ',' +
          b.y +
          ' ' +
          coord(b)
        return { a, b, n, from, d }
      }
      return { a, b, n, from, d: wire(a, b, vertical) }
    }),
  )
}
function feedback(l: LayoutMap, density: Density) {
  if (density === 'phone') return { d: '', x: l.test.w / 2, y: l.test.y + l.test.h + 32 }
  if (density === 'compact') {
    const a = port(l.test, 't', 0.82),
      b = port(l.loop, 't', 0.64)
    const x = Math.max(l.test.x + l.test.w, l.build.x + l.build.w) + 16,
      y = l.idea.y + 54
    return {
      x: l.build.x + 209,
      y,
      d:
        'M' +
        coord(a) +
        ' q0 -16 16 -16 H' +
        (x - 14) +
        ' q14 0 14 -14 V' +
        (y + 18) +
        ' q0 -18 -18 -18 H' +
        (l.idea.x + l.idea.w + 55) +
        ' q-17 0 -17 16 V' +
        (b.y - 41) +
        ' q0 13 -13 13 H' +
        (b.x + 13) +
        ' Q' +
        b.x +
        ',' +
        (b.y - 28) +
        ' ' +
        b.x +
        ',' +
        (b.y - 9),
    }
  }
  const a = port(l.test, 'b', 0.46),
    b = port(l.loop, 'b', 0.58)
  const y = Math.max(l.test.y + l.test.h, l.actor.y + l.actor.h, l.art.y + l.art.h) + 44
  const left = Math.min(l.art.x, l.loop.x) - 26
  const d =
    'M' +
    coord(a) +
    ' V' +
    (y - 16) +
    ' q0 16 -16 16 H' +
    (left + 16) +
    ' q-16 0 -16 -16 V' +
    (b.y + 45) +
    ' q0 -14 14 -14 H' +
    (b.x - 16) +
    ' q16 0 16 -16 V' +
    (b.y + 8)
  return { d, x: (left + a.x) * 0.5, y }
}

const all: CardId[] = [...nodeOrder, 'evolve']
const only: CardId[] = ['loop', 'test', 'evolve']
type Plan = {
  density: Density
  w: number
  h: number
  rects: LayoutMap
  keys: readonly CardId[]
  format: Format
}
export function arrange(width: number, format: Format): Plan {
  const initial = classic(width)
  const { density } = initial
  const rects = { ...initial.rects, evolve: card(0, 0, 0, 0) }
  if (format === 'make') return { ...initial, rects, keys: nodeOrder, format }
  const lens = format === 'focus'
  const keys = lens ? only : all
  if (density === 'phone') {
    const w = initial.w,
      c = (w - 16) / 2
    const loopY = lens ? 8 : 138
    const loop = card(0, loopY, w, lens ? 350 : 204)
    const row = loop.y + loop.h + 32
    const tile = Math.min(212, Math.round(((c - 14) * 9) / 16) + 70)
    const b = row + tile + 119
    const build = card(0, b, w, Math.round(((w - 22) * 9) / 16) + 99)
    const test = card(
      0,
      lens ? row : build.y + build.h + 34,
      w,
      lens ? Math.min(760, Math.round((w - 24) * 1.125) + 278) : Math.min(462, Math.round(w * 0.67) + 167),
    )
    const evolve = card(0, test.y + test.h + 34, w, lens ? 440 : 368)
    return {
      density,
      format,
      keys,
      w,
      h: evolve.y + evolve.h + 62,
      rects: {
        idea: card(0, 8, w, 100),
        loop,
        art: card(c + 16, row, c, tile),
        map: card(0, row, c, tile),
        actor: card(c + 16, row + tile + 26, c, 65),
        build,
        test,
        evolve,
      },
    }
  }
  if (lens) {
    if (density === 'compact')
      return {
        density,
        format,
        keys,
        w: 974,
        h: 856,
        rects: {
          ...rects,
          loop: card(0, 10, 290, 539),
          test: card(336, 10, 638, 539),
          evolve: card(0, 598, 974, 238),
        },
      }
    return {
      density,
      format,
      keys,
      w: 1344,
      h: 662,
      rects: {
        ...rects,
        loop: card(0, 9, 320, 603),
        test: card(384, 9, 960, 351),
        evolve: card(384, 406, 960, 206),
      },
    }
  }
  if (density === 'compact')
    return {
      density,
      format,
      keys,
      w: 966,
      h: 1032,
      rects: {
        idea: card(34, 8, 423, 114),
        loop: card(34, 176, 205, 254),
        map: card(279, 191, 178, 213),
        art: card(34, 513, 205, 210),
        actor: card(279, 513, 178, 210),
        build: card(516, 8, 450, 357),
        test: card(516, 417, 450, 338),
        evolve: card(34, 798, 932, 206),
      },
    }
  return {
    density,
    format,
    keys,
    w: 1344,
    h: 654,
    rects: {
      idea: card(33, 8, 448, 100),
      loop: card(33, 149, 218, 224),
      map: card(295, 163, 186, 195),
      art: card(33, 420, 218, 185),
      actor: card(295, 420, 186, 185),
      build: card(535, 15, 406, 343),
      test: card(995, 8, 349, 357),
      evolve: card(535, 414, 809, 191),
    },
  }
}
// Persist offsets in the 4.0 coordinate system, so a saved arrangement keeps the same edits.
// The three-node lens has its own unsaved camera and positions.
function delta(plan: Plan, id: CardId) {
  if (plan.format !== 'all' || id === 'evolve' || plan.density === 'phone') return { x: 0, y: 0 }
  const old = classic(plan.density === 'regular' ? 1440 : 960).rects[id]
  return { x: plan.rects[id].x - old.x, y: plan.rects[id].y - old.y }
}
export function encodePosition(plan: Plan, id: CardId, point: Point) {
  const d = delta(plan, id)
  return { x: point.x - d.x, y: point.y - d.y }
}
export function place(plan: Plan, positions: Layout, moving: Layout) {
  const rects = { ...plan.rects }
  if (plan.density === 'phone') return rects
  for (const id of plan.keys) {
    const input = positions[id],
      d = delta(plan, id)
    const p = moving[id] || (input ? { x: input.x + d.x, y: input.y + d.y } : undefined)
    if (p) rects[id] = { ...rects[id], ...p }
  }
  return rects
}
function branch(a: Point, b: Point, via: number) {
  const sign = b.y > a.y ? 1 : -1
  const r = Math.min(16, Math.abs(b.y - a.y) * 0.4, Math.abs(a.x - via), Math.abs(b.x - via))
  return (
    'M' +
    coord(a) +
    ' H' +
    (via + r) +
    ' Q' +
    via +
    ',' +
    a.y +
    ' ' +
    via +
    ',' +
    (a.y + sign * r) +
    ' V' +
    (b.y - sign * r) +
    ' Q' +
    via +
    ',' +
    b.y +
    ' ' +
    (via + r) +
    ',' +
    b.y +
    ' H' +
    b.x
  )
}
export function network(plan: Plan, l: LayoutMap): { back: ReturnPath; paths: Connection[] } {
  const { density, format } = plan
  if (format === 'make') return { paths: links(l, density), back: feedback(l, density) }
  const phone = density === 'phone',
    thin = density === 'compact',
    lens = format === 'focus'
  const paths: Connection[] = []
  function add(from: CardId, n: CardId, vertical = false, fa = 0.5, fb = 0.5) {
    const a = port(l[from], vertical ? 'b' : 'r', fa),
      b = port(l[n], vertical ? 't' : 'l', fb)
    paths.push({ from, n, a, b, d: wire(a, b, vertical) })
  }
  if (lens) add('loop', 'test', phone, phone ? 0.5 : 0.26)
  else if (phone) {
    add('idea', 'loop', true)
    add('loop', 'map', true, 0.235)
    const a = port(l.idea, 'r', 0.7),
      b = port(l.art, 't')
    const right = l.idea.w + 7
    paths.push({
      from: 'idea',
      n: 'art',
      a,
      b,
      d:
        'M' +
        coord(a) +
        ' Q' +
        right +
        ',' +
        a.y +
        ' ' +
        right +
        ',' +
        (a.y + 9) +
        ' V' +
        (b.y - 27) +
        ' Q' +
        right +
        ',' +
        (b.y - 17) +
        ' ' +
        (right - 10) +
        ',' +
        (b.y - 17) +
        ' H' +
        (b.x + 12) +
        ' Q' +
        b.x +
        ',' +
        (b.y - 17) +
        ' ' +
        b.x +
        ',' +
        b.y,
    })
    add('art', 'actor', true)
    add('map', 'build', true, 0.5, 0.235)
    add('actor', 'build', true, 0.5, 0.765)
    add('build', 'test', true)
  } else {
    add('idea', 'loop', true, 0.243)
    const a = port(l.idea, 'l'),
      b = port(l.art, 'l'),
      via = Math.min(a.x, b.x, l.loop.x) - 29
    paths.push({ a, b, from: 'idea', n: 'art', d: branch(a, b, via) })
    add('loop', 'map')
    add('art', 'actor')
    add('map', 'build', false, 0.45, 0.32)
    add('actor', 'build', false, 0.5, 0.77)
    add('build', 'test', thin)
  }
  add('test', 'evolve', true, 0.5, phone ? 0.5 : thin ? (lens ? 0.673 : 0.759) : lens ? 0.57 : 0.785)
  if (phone) return { paths, back: { x: l.evolve.w / 2, y: l.evolve.y + l.evolve.h + 30, d: '' } }
  if (lens) {
    if (thin) {
      const a = port(l.evolve, 't', 0.143),
        b = port(l.loop, 'b')
      return {
        paths,
        back: { d: 'M' + coord(a) + ' L' + b.x + ',' + (b.y + 7), x: b.x, y: (a.y + b.y) / 2, port: a },
      }
    }
    const a = port(l.evolve, 'l'),
      b = port(l.loop, 'r', 0.829)
    return { paths, back: { d: 'M' + coord(a) + ' L' + (b.x + 7) + ',' + b.y, x: -5000, y: -5000, port: a } }
  }
  const b = port(l.loop, 'b', 0.5)
  if (thin) {
    const a = port(l.evolve, 't', 0.06),
      right = l.art.x + l.art.w + 19,
      y = (l.loop.y + l.loop.h + l.art.y) / 2
    return {
      paths,
      back: {
        d:
          'M' +
          coord(a) +
          ' v-18 q0 -14 14 -14 H' +
          (right - 13) +
          ' q13 0 13 -13 V' +
          (y + 13) +
          ' q0 -13 -13 -13 H' +
          (b.x + 13) +
          ' q-13 0 -13 -13 V' +
          (b.y + 7),
        x: right,
        y: l.art.y + l.art.h + 43,
        port: a,
      },
    }
  }
  const a = port(l.evolve, 'b', 0.19),
    y = Math.max(a.y, l.art.y + l.art.h, l.actor.y + l.actor.h) + 30
  const right = l.art.x + l.art.w + 21
  const mid = (b.y + l.art.y) / 2
  const d =
    'M' +
    coord(a) +
    ' V' +
    (y - 14) +
    ' q0 14 -14 14 H' +
    (right + 14) +
    ' q-14 0 -14 -14 V' +
    (mid + 14) +
    ' q0 -14 -14 -14 H' +
    (b.x + 14) +
    ' q-14 0 -14 -14 V' +
    (b.y + 7)
  return { paths, back: { x: (right + a.x) / 2, y, d, port: a } }
}
