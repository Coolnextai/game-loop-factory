import * as T from 'three'
import { type Field, coil, railPath, riding, railFrames } from '../../core/orbit.ts'
import type { Game } from '../../core/play.ts'
import { clamp } from '../../core/spec.ts'
import { Parts, glow, lit, metal } from './geometry.ts'

// The rail curves out over empty space on the side opposite the supply deck.
export function addRails(parent: T.Group, areas: Field[], light: T.Texture) {
  const cyan = 0x66f4ff,
    blue = 0x40a8ed,
    rim = 0xb3cbdd,
    navy = 0x122d42
  const magnetic = areas.map(f => {
    const rail = new T.Group(),
      guide = new Parts(),
      core = new Parts(),
      edge = new Parts()
    const m = coil(f)
    for (const sign of [-1, 1]) {
      const path = Array.from({ length: 41 }, (_, i) => {
        const u = i / 40,
          at = railPath(f, f.x, f.start + 4.35, u)
        return new T.Vector3(at.x + 0.94 * sign, at.h + 0.06, -at.y)
      })
      const cable = new T.TubeGeometry(new T.CatmullRomCurve3(path), 44, 0.026, 5, false)
      guide.add(cable, blue, 0, 0, 0)
      cable.dispose()
      for (let j = 0; j < 10; j++) {
        const pt = path[2 + j * 4]
        guide.box(cyan, pt.x, pt.y, pt.z, 0.082, 0.048, 0.099)
      }
      for (let j = 0; j < 3; j++)
        guide.box(
          cyan,
          f.x + 0.51 * sign,
          0.037,
          -f.start - 2.68 - j * 0.54,
          1.04,
          0.01,
          0.082,
          0,
          -0.46 * sign,
        )
    }
    for (let j = 0; j < 8; j++) {
      const a = (Math.PI / 4) * j
      const k = j % 2 ? 1 : 0.92
      core.ring(navy, 0, 0, 0, 2.17, 0.19, 0.705, a, 10)
      core.ring(rim, 0, 0, 0.115, 2.29, 0.042, 0.67, a + 0.02, 10)
      edge.ring(k === 1 ? cyan : blue, 0, 0, 0.126, 2.05, 0.049, 0.65, a + 0.067, 9)
      edge.ring(cyan, 0, 0, 0.101, 2.45, 0.035, 0.18, a + 0.1, 6)
      core.box(j % 2 ? navy : rim, Math.cos(a) * 2.13, Math.sin(a) * 2.13, 0, 0.68, 0.28, 0.54, 0, 0, a)
      for (let i = 0; i < 4; i++) {
        const angle = a + 0.213 + i * 0.079
        edge.box(cyan, Math.cos(angle) * 2.38, Math.sin(angle) * 2.38, 0.21, 0.105, 0.052, 0.07, 0, 0, angle)
      }
    }
    const ring = new T.Group()
    const chamber = core.build(metal()),
      pulse = edge.build(lit())
    ring.add(chamber, pulse)
    ring.position.set(m.x, m.h + 1, -m.y)
    for (const sign of [-1, 1]) {
      const line = glow(light, cyan, 3.95, 0.74, 0.86)
      line.position.set(2.16 * sign, 0, 0.328)
      ring.add(line)
    }
    const ribbon = guide.build(lit())
    ribbon.material.transparent = true
    ribbon.material.opacity = 0.79
    ribbon.material.depthWrite = false
    ribbon.material.blending = T.AdditiveBlending
    rail.add(ribbon, ring)
    parent.add(rail)
    return { f, rail, ring, pulse, ribbon }
  })
  return (g: Game, t: number) => {
    const z = g.state,
      o = z.orbit!
    for (const { f, rail, ring, pulse, ribbon } of magnetic) {
      const delta = f.start + 17 - z.y
      rail.visible = f.i >= z.stage && delta > -14.2 && delta < 90
      if (!rail.visible) continue
      ring.visible = delta > -1.4
      ring.rotation.z = t * 0.0033 + f.i * 0.46
      pulse.rotation.z = -t * 0.012
      const k = 1 - clamp((z.t - o.railWin) / 25, 0, 1)
      const active = riding(g) && o.railAtStage === f.i
      ring.scale.setScalar(1 + (active ? k * 0.5 : 0))
      ribbon.material.opacity = active ? 0.97 : 0.67 + 0.14 * Math.sin(t * 0.05)
      if (active) {
        const p = (z.t - o.railAt) / railFrames
        pulse.material.color.setScalar(1 + 2 * Math.sin(Math.PI * p))
      } else pulse.material.color.setScalar(1)
    }
  }
}
