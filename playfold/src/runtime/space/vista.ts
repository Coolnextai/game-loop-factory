import * as T from 'three'
import type { Game } from '../../core/play.ts'
import { rand, clamp, has } from '../../core/spec.ts'
import { Parts, lit, metal, glow } from './geometry.ts'

// One silhouette and moving landmark per biome. Keep the run and both detours clear.
const pi = Math.PI
const stone = 0x46515c,
  carbon = 0x16212d,
  silver = 0xc3bca9,
  brass = 0xc07230,
  blue = 0x9bf7ff
function tender(parent: T.Group, halo: T.Texture, home: boolean, n: number) {
  const ship = new T.Group(),
    hull = new Parts(),
    lights = new Parts()
  const paint = home ? 0x73788f : silver
  // Nose points down -X. Recessed cockpit, pressurised modules, paired folded solar wings.
  hull.box(carbon, 0, -0.15, 0, 14, 1.3, 2.5)
  hull.bevel(paint, -4.84, 0.31, 0, 4.52, 1.4, 3, 0.32)
  hull.box(stone, -7.51, -0.14, 0, 1.62, 0.87, 2.23, 0, 0, 0.22)
  hull.box(0x162935, -6.41, 0.64, 0, 2.27, 0.42, 3.12)
  hull.box(carbon, -2.55, 0.16, 0, 0.46, 2.2, 2.78)
  for (let i = 0; i < 4; i++) {
    const x = -1.56 + i * 1.82
    hull.box(stone, x, 0, 0, 1.7, 1.53, 2.79)
    hull.box(i === 0 ? brass : paint, x, 0.85, 0, 1.52, 0.34, 2.39)
    hull.box(carbon, x, -0.93, 0, 1.31, 0.4, 1.81)
    for (const d of [-1, 1]) {
      hull.tube(i === 0 ? brass : paint, x, 0.03, 1.5 * d, 0.57, 1.68, 0, pi / 2)
      hull.box(carbon, x, 0.65, 1.64 * d, 1.72, 0.13, 0.2)
      for (let j = 0; j < 3; j++) lights.box(0xffda92, x - 0.5 + 0.5 * j, 0.72, d * 1.74, 0.28, 0.066, 0.026)
    }
  }
  for (const d of [-1, 1]) {
    hull.box(carbon, 2.31, 0.22, 3.19 * d, 1.36, 0.34, 4.14, 0, -0.32 * d)
    hull.box(stone, 3.05, 0.41, 5.22 * d, 3.7, 0.31, 4.2, 0.29 * d, 0, 0.08 * d)
    for (let i = 0; i < 5; i++) {
      hull.box(0x163251, 1.68 + i * 0.692, 0.52, 5.22 * d, 0.59, 0.346, 3.98, 0.29 * d, 0, 0.08 * d)
      hull.box(silver, 1.37 + i * 0.692, 0.54, 5.22 * d, 0.051, 0.34, 3.98, 0.29 * d, 0, 0.08 * d)
    }
    hull.tube(0x5e6570, 5.45, 0.01, 1.47 * d, 1.02, 4.32, 0, pi / 2)
    hull.tube(brass, 4.77, 0.01, 1.47 * d, 1.05, 0.49, 0, pi / 2)
    hull.tube(carbon, 7.72, 0.01, 1.47 * d, 0.83, 1.35, 0, pi / 2)
    for (let i = 0; i < 4; i++) hull.tube(stone, 7.29 + i * 0.24, 0.01, 1.47 * d, 0.899, 0.114, 0, pi / 2)
    lights.tube(blue, 8.45, 0.01, 1.47 * d, 0.66, 0.19, 0, pi / 2)
    hull.box(paint, 6.42, 1.53, 1.47 * d, 0.77, 2.61, 0.29, d * 0.21, 0, -0.39)
    for (let i = 0; i < 4; i++) lights.box(blue, -7.07 + i * 0.401, 0.66, d * 1.58, 0.27, 0.128, 0.051)
    hull.tube(stone, -7.96, -0.14, d * 1.172, 0.066, 2.1, 0, pi / 2)
    lights.box(0xff8740, -9.03, -0.14, d * 1.172, 0.137, 0.12, 0.14)
    const lamp = glow(halo, 0x35d6ff, 5.23, 2.33, 0.89)
    lamp.position.set(8.91, 0, d * 1.47)
    ship.add(lamp)
  }
  for (let i = 0; i < 3; i++) hull.tube(stone, -3.67 + i * 0.55, 1.5, 0, 0.066, 2.07 - 0.31 * i)
  lights.box(0xff5124, -3.66, 2.58, 0, 0.158, 0.145, 0.15)
  ship.add(hull.build(metal()), lights.build(lit()))
  parent.add(ship)
  const duration = 1920
  return (g: Game, t: number) => {
    const x = 34 - (((t + 333) % duration) / duration) * 126
    const target = home ? 34 * n + 23 : 45
    ship.position.set(
      x,
      g.spec.mission === 'flight' ? 16 : home ? 7.65 : 10.26,
      -target + Math.cos(t * 0.0026) * 1.59,
    )
    ship.rotation.set(
      home ? 0.43 : 0.19,
      0.32 + 0.061 * Math.cos(t * 0.006),
      -0.063 + 0.021 * Math.sin(t * 0.008),
    )
    ship.scale.setScalar(home ? 0.87 : 0.82)
    ship.visible = target > g.state.y + 4 && target - g.state.y < 105
  }
}

function eclipse(g: Game, parent: T.Group, halo: T.Texture) {
  const rng = rand(g.spec.seed + 898)
  const staticHull = new Parts(),
    fires = new Parts()
  const beacons: T.Sprite[] = []
  const pieces: { obj: T.Mesh; spin: number; y: number }[] = []
  const mat = metal()
  for (const f of g.region!.areas) {
    const sign = f.side > f.main ? -1 : 1
    // Torn open solar collector over the fast route, partially embedded in the station floor.
    const x = f.main + sign * 13.9,
      z = -f.start - 19.1
    const arc = sign > 0 ? 0.47 : pi - 1.76
    for (let i = 0; i < 9; i++) {
      if (i === 1 || i === 6) continue
      const t = arc + i * 0.261
      staticHull.ring(i % 2 ? stone : carbon, x, -3.4, z, 12.3, 0.95, 0.238, t, 9)
      staticHull.ring(0x6c3927, x, -3.4, z + 0.18, 10.89, 0.43, 0.238, t, 9)
      fires.ring(0xfc6923, x, -3.4, z + 0.907, 12.32, 0.078, 0.195, t, 7)
      for (const edge of [t, t + 0.218]) {
        staticHull.box(
          stone,
          x + Math.cos(edge) * 11.85,
          -3.4 + Math.sin(edge) * 11.85,
          z,
          2.95,
          0.24,
          2.12,
          0,
          0,
          edge,
        )
      }
    }
    for (let j = 0; j < 5; j++) {
      const t = sign > 0 ? 1.7 + 0.21 * j : pi - 1.7 - 0.21 * j
      const s = glow(halo, 0xff4309, 1.5 + rng() * 3, 0.76 + rng() * 1.1)
      s.position.set(x + Math.cos(t) * 12, -3.4 + Math.sin(t) * 12, z + 1.02)
      beacons.push(s)
      parent.add(s)
    }
    for (let j = 0; j < 6; j++) {
      const h = new Parts(),
        size = 0.42 + rng() * 0.869
      for (let k = 0; k < 6; k++)
        h.box(
          [stone, carbon, brass][k % 3],
          (rng() - 0.5) * 1.2,
          rng() * 0.6,
          0,
          0.28 + rng(),
          0.12 + rng() * 0.36,
          0.44 + rng() * 0.64,
          0,
          rng() * 0.4,
          rng(),
        )
      const obj = h.build(mat),
        y = 2.26 + rng() * 5.75
      obj.position.set((j % 2 ? -1 : 1) * (10.91 + rng() * 8), y, z + 9 - rng() * 19)
      obj.scale.setScalar(size)
      const spin = (rng() - 0.5) * 0.015
      parent.add(obj)
      pieces.push({ obj, spin, y })
    }
  }
  parent.add(staticHull.build(mat), fires.build(lit()))
  return (game: Game, t: number) => {
    const { state: z } = game,
      o = z.orbit!
    const heat = has(game.spec, 'flare') ? clamp(1 - (o.solarAt - z.t) / 280, 0, 1) : 0
    for (const [i, b] of beacons.entries())
      b.material.opacity = 0.53 + 0.18 * Math.sin(0.106 * t + i) + 0.25 * heat
    for (const { obj, spin, y } of pieces) {
      obj.visible = -obj.position.z > z.y - 2 && -obj.position.z < z.y + 49
      if (obj.visible) {
        obj.rotation.set(t * spin, t * spin * 0.411, t * 0.003 + spin * 380)
        obj.position.y = y + 0.84 * Math.sin(t * 0.013 + spin * 530)
      }
    }
  }
}

function receiver(g: Game, parent: T.Group, halo: T.Texture) {
  const parts = new Parts(),
    lines = new Parts(),
    light = lit(),
    surface = metal()
  const rings: T.Group[] = []
  for (const f of g.region!.areas) {
    // Two broken, interleaved arcs around a suspended gyro. Opening > 20 m at the running surface.
    const x = f.main,
      z = -f.start - 24
    const group = new T.Group(),
      segments = new Parts(),
      energy = new Parts()
    for (let i = 0; i < 12; i++) {
      const t = (i * pi) / 6
      segments.ring(stone, 0, 0, 0, 11.14, 0.277, 0.4, t, 8)
      segments.ring(carbon, 0, 0, 0, 10.87, 0.42, 0.37, t, 8)
      energy.ring(i % 3 ? 0x4be7fe : 0xb3a1ff, 0, 0, 0.412, 10.88, 0.057, 0.358, t, 8)
      for (let a = 0; a < 4; a++) energy.ring(blue, 0, 0, 0.38, 11.34, 0.032, 0.022, t + 0.066 * a, 3)
    }
    group.add(segments.build(surface), energy.build(light))
    group.position.set(x, -3.3, z)
    parent.add(group)
    rings.push(group)
    for (const d of [-1, 1]) {
      const px = x + 12.68 * d
      parts.box(stone, px, -1.24, z, 1.58, 12.6, 1.47, 0, 0, -d * 0.14)
      parts.box(carbon, px, -1.24, z + 0.72, 0.97, 12.4, 0.32, 0, 0, -d * 0.14)
      lines.box(0xb398ff, px, -1.24, z + 0.92, 0.126, 12.46, 0.12, 0, 0, -d * 0.14)
      for (let i = 0; i < 6; i++)
        parts.box(stone, px + 0.14 * d * i, 4 + 0.63 * i, z, 1.61 - 0.24 * i, 0.45, 1.23)
      const flare = glow(halo, 0x605bff, 2, 3, 0.82)
      flare.position.set(px + 0.58 * d, 6, z + 0.99)
      parent.add(flare)
    }
  }
  parent.add(parts.build(surface), lines.build(light))
  return (game: Game, t: number) => {
    rings.forEach((a, i) => {
      a.visible = -a.position.z > game.state.y - 3 && -a.position.z < game.state.y + 70
      if (a.visible) a.rotation.z = (1 + (i % 2) * -2) * (t * 0.0034 + i * 0.77)
    })
  }
}
export function vista(g: Game, parent: T.Group, halo: T.Texture) {
  const scene = g.spec.theme
  const space =
    scene === 'sky' || scene === 'moon' ? tender(parent, halo, scene === 'moon', g.spec.length) : undefined
  const landmark =
    scene === 'moon' ? receiver(g, parent, halo) : scene === 'sunset' ? eclipse(g, parent, halo) : undefined
  return (game: Game, t: number) => {
    space?.(game, t)
    landmark?.(game, t)
  }
}
