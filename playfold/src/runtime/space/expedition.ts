import * as T from 'three'
import { airCell, flightRing, hasCache, iceFront } from '../../core/orbit.ts'
import { rand, clamp } from '../../core/spec.ts'
import { Parts, metal, lit, glow, makeTexture } from './geometry.ts'
import { vista } from './vista.ts'
import type { Game } from '../../core/play.ts'

const pi = Math.PI,
  graphite = 0x1b2b3e,
  steel = 0x465568,
  pale = 0xcad7dd,
  ember = 0xff7431,
  cyan = 0x5eeaff
// Floating guidance rotors are anchored to the exact centres tested by the simulation.
export function skyway(g: Game, image: HTMLImageElement, hullImage: HTMLImageElement, halo: T.Texture) {
  const terrain = new T.Group(),
    map = makeTexture(image, true),
    hull = makeTexture(hullImage, true)
  const rng = rand(g.spec.seed * 59 + g.seed + 438),
    metallic = metal(),
    lights = lit()
  const update = vista(g, terrain, halo)
  const rig = new Parts(),
    stripes = new Parts()
  const rotors: { object: T.Group; index: number; cell: boolean }[] = []
  function rotor(x: number, h: number, y: number, r: number, index: number, cell = false) {
    const object = new T.Group(),
      wheel = new Parts(),
      bars = new Parts()
    object.position.set(x, h + 0.95, -y)
    const accent = cell ? cyan : 0xffae43
    const size = cell ? 0.52 : 1
    wheel.ring(graphite, 0, 0, 0, r + 0.19 * size, 0.23 * size)
    wheel.ring(pale, 0, 0, -0.32 * size, r + 0.36 * size, 0.07 * size)
    bars.ring(accent, 0, 0, 0.16 * size, r, 0.054 * size)
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * 2 * pi
      const dx = Math.cos(angle),
        dy = Math.sin(angle)
      bars.ring(accent, 0, 0, 0.3 * size, r + 0.28 * size, 0.07 * size, 0.362, angle + 0.07, 7)
      const k = r + 0.48 * size
      wheel.box(steel, k * dx, k * dy, 0, 0.65 * size, 0.24 * size, 1.05 * size, 0, 0, angle)
      wheel.box(
        i % 3 ? graphite : cell ? 0x37a7bf : 0xec7526,
        k * dx,
        k * dy,
        0.52 * size,
        0.52 * size,
        0.19 * size,
        0.09 * size,
        0,
        0,
        angle,
      )
      if (i % 3 === 0) {
        bars.box(0xfff5db, k * dx, k * dy, 0.61 * size, 0.28 * size, 0.062 * size, 0.07, 0, 0, angle)
        const flare = glow(halo, accent, 2.8 * size, 2.8 * size, 0.86)
        flare.position.set(k * dx, k * dy, 0.68 * size)
        object.add(flare)
      }
    }
    if (cell) {
      bars.add(new T.OctahedronGeometry(0.3), 0xbafaff, 0, 0, 0)
      object.add(glow(halo, cyan, 2.7, 2.7, 0.75))
    }
    object.add(wheel.build(metallic), bars.build(lights))
    terrain.add(object)
    rotors.push({ object, index, cell })
  }
  for (let i = 0; i <= g.spec.length; i++) {
    const target = flightRing(g, i)
    rotor(target.x, target.h, target.y, target.radius, i)
    const f = g.region!.areas[i]
    if (f) {
      const c = airCell(f)
      rotor(c.x, c.h, c.y, c.radius, i, true)
    }
    // Turbine frames and broken docking ribs at altitude. There is no ground plane.
    const z = -i * 34 - 9
    const r = 10.8 + (i % 2)
    for (let j = 0; j < 13; j++) {
      const a = (j * 2 * pi) / 13 + 0.12 * i
      const x = r * Math.cos(a),
        y = 5 + r * Math.sin(a)
      rig.box(graphite, x, y, z, 0.44, 4.47, 2.92, 0, 0, a)
      rig.box(steel, x * 0.97, y - 0.31 * Math.sin(a), z + 0.32, 0.29, 4.12, 3.43, 0, 0, a)
      rig.box(pale, x, y, z + 1.51, 0.55, 3.98, 0.16, 0, 0, a)
      rig.box(j % 3 === 1 ? 0xdc6721 : graphite, x, y, z + 1.63, 0.37, 3.54, 0.15, 0, 0, a)
      stripes.box(cyan, x, y, z + 1.76, 0.09, 2.44, 0.08, 0, 0, a)
    }
    rig.ring(graphite, 0, 5, z, 11.1 + (i % 2), 0.29)
    stripes.ring(cyan, 0, 5, z + 1.42, 10.31 + (i % 2), 0.036)
    for (const d of [-1, 1]) {
      const p = 12.5 * d
      rig.box(steel, p, 4, z - 12, 1.4, 2.3, 31)
      for (let n = 0; n < 10; n++) {
        rig.box(n % 3 ? graphite : pale, p, 4, z - n * 3, 2.04, 2.77, 1.92)
        stripes.box(0xffaf52, p - d * 1.08, 4.63, z - n * 3, 0.08, 0.073, 1.86)
      }
    }
  }
  for (let j = 0; j < 180; j++) {
    const x = (11 + rng() * 31) * (j % 2 ? 1 : -1),
      y = rng() * 30 - 14,
      z = -rng() * 215
    const span = 0.24 + rng() * 2.1
    rig.box(
      j % 3 ? steel : pale,
      x,
      y,
      z,
      span,
      span * (0.2 + rng()),
      span * 1.5,
      rng() * pi,
      rng() * pi,
      rng() * pi,
    )
  }
  const plane = new T.MeshStandardMaterial({ vertexColors: true, map: hull, roughness: 0.7, metalness: 0.24 })
  terrain.add(rig.build(plane), stripes.build(lights))
  return {
    terrain,
    map,
    hull,
    pose(game: Game, t: number) {
      update(game, t)
      for (const b of rotors) {
        const d = -b.object.position.z - game.state.y
        b.object.visible =
          d > -2.6 &&
          d < 92 &&
          b.index >= game.state.stage &&
          (!b.cell || (hasCache(game.spec) && !game.state.picked.includes(b.index)))
        b.object.rotation.z = (b.cell ? -1 : 1) * t * 0.0042 + b.index
      }
    },
  }
}

export function breach(g: Game, parent: T.Group, halo: T.Texture) {
  const gantry = new Parts(),
    led = new Parts()
  const rng = rand(742153 + g.spec.seed)
  for (const f of g.region!.areas) {
    for (const d of [-1, 1]) {
      const x = f.x + d * 8,
        z = -f.start - 5.8
      gantry.box(graphite, x, 2, z, 1.3, 12, 1.6, 0, 0, -d * 0.08)
      gantry.box(steel, x, 0.8, z + 1.1, 1.6, 7, 0.5)
      gantry.box(0xb5451b, x, 4.9, z, 1.93, 1.6, 2.12)
      gantry.box(pale, x * 0.99, 6.7, z, 0.96, 2.01, 1.8)
      led.box(ember, x, 0.72, z + 1.44, 0.12, 6.13, 0.18)
      for (let i = 0; i < 7; i++) {
        const y = 0.62 * i + 0.45
        led.box(0xffb34a, x, y, z + 1.485, 1.24, 0.15, 0.12, 0, 0, -d * 0.48)
      }
      const flap = glow(halo, ember, 2.8, 2.8, 0.85)
      flap.position.set(x, 5, z + 1.21)
      parent.add(flap)
      for (let j = 0; j < 3; j++) {
        const cx = f.main + d * (3 + j * 2.26)
        gantry.box(j === 1 ? 0xdf4f1a : graphite, cx, 7.3, z, 2.05, 1.17, 1.37)
        led.box(0xff8033, cx, 7.3, z + 0.73, 1.43, 0.16, 0.08, 0, 0, -d * 0.35)
      }
      for (let j = 0; j < 4; j++) {
        const y = -f.start - 12 - j * 3.8
        gantry.box(graphite, f.main + 1.7 * d, -0.4, y, 0.43, 0.48, 2.8)
        led.box(0xff5531, f.main + 1.622 * d, 0.03, y, 0.073, 0.08, 2.7)
      }
    }
  }
  const ice = new T.Group(),
    shards = new Parts(),
    lights = new Parts()
  for (let i = 0; i < 80; i++) {
    const x = rng() * 38 - 19,
      y = rng() * 3 - 2
    shards.box(
      i % 3 ? 0x77dbf6 : 0xe4fcfe,
      x,
      y,
      rng() * 3,
      1 + rng(),
      3 + rng() * 5,
      1.2,
      rng(),
      0,
      rng() - 0.5,
    )
    lights.box(0xaffaff, x, y, rng() * 1.6 - 1, 0.14, 1 + rng() * 3, 0.12, 0.18, 0, rng() - 0.5)
  }
  ice.add(shards.build(metal()), lights.build(lit()))
  parent.add(gantry.build(metal()), led.build(lit()), ice)
  return (game: Game, t: number) => {
    const front = iceFront(game)
    ice.position.set(0, Math.sin(t * 0.16) * 0.31, -front)
    ice.visible = clamp(game.state.y - front, 0, 24) < 12
  }
}
