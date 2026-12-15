import * as T from 'three'
import { districts } from './portDistricts.js'
import { random } from './rules.ts'
import { JUNCTIONS, laneWidth } from './harbor.ts'
import { glass, water, farmland, mistTexture } from './portMaterials.js'
const pi = Math.PI,
  tau = pi * 2,
  R = 355,
  spacing = 318,
  lane = 19
const river = s => 28 * Math.sin(s * 0.0062 + 0.15) + 18 * Math.sin(s * 0.012 - 0.52)
const width = s => 66 + 8 * Math.sin(s * 0.012) + 4 * Math.sin(s * 0.029)
const altitude = s => 24 + 8 * Math.cos(0.011 * s) + 5 * Math.sin(0.019 * s + 0.13)
const v3 = (x, y, z) => new T.Vector3(x, y, z)
const color = c => new T.Color(c)
const ringColor = { crew: 0x36fff5, archive: 0xe3a0ff, charge: 0xffbd4f }
const lit = (c, k = 1) => new T.MeshBasicMaterial({ color: color(c).multiplyScalar(k) })
const shell = c => new T.MeshPhongMaterial({ color: c, specular: 0x6e8187, shininess: 47, flatShading: true })
function add(parent, geo, mat, x = 0, y = 0, z = 0) {
  const item = new T.Mesh(geo, mat)
  item.position.set(x, y, z)
  parent.add(item)
  return item
}
function box(g, m, x, y, z, w, h, l) {
  return add(g, new T.BoxGeometry(w, h, l), m, x, y, z)
}
function band(g, m, r, y, z, start = 0, arc = tau, thick = 0.65) {
  const ring = add(g, new T.TorusGeometry(r, thick, 5, Math.ceil((96 * arc) / tau), arc), m, 0, y, z)
  ring.rotation.z = start
  return ring
}
function link(g, mat, a, b, r, n = 7) {
  const delta = b.clone().sub(a),
    p = a.clone().lerp(b, 0.5)
  const beam = add(g, new T.CylinderGeometry(r, r, delta.length(), n), mat, p.x, p.y, p.z)
  beam.quaternion.setFromUnitVectors(v3(0, 1, 0), delta.normalize())
  return beam
}
function skiff() {
  const g = new T.Group(),
    metal = shell(0xc4cccc),
    dark = shell(0x273946),
    trim = shell(0xd07537)
  const ice = lit(0x82f8ff, 3.4),
    blue = lit(0x168dd5, 2.1),
    nav = lit(0xff5c25, 3.7)
  const ell = (m, x, y, z, w, h, l) => {
    const p = add(g, new T.SphereGeometry(1, 14, 10), m, x, y, z)
    p.scale.set(w, h, l)
    return p
  }
  ell(metal, 0, 0, -0.35, 0.81, 0.51, 2.72)
  ell(dark, 0, 0.31, -0.62, 0.62, 0.44, 1.68)
  box(g, metal, 0, 0.56, -0.29, 0.08, 0.09, 2.9)
  box(g, dark, 0, -0.16, 1.44, 1.32, 0.56, 1.38)
  box(g, ice, 0, 0.1, 2.11, 0.93, 0.1, 0.12)
  for (const sign of [-1, 1]) {
    const foil = new T.Shape()
    foil.moveTo(0.2, -1.9)
    foil.lineTo(3.16, 1.33)
    foil.lineTo(3.19, 1.96)
    foil.lineTo(1.29, 1.32)
    foil.lineTo(0.29, 1.55)
    foil.closePath()
    const wing = add(
      g,
      new T.ExtrudeGeometry(foil, {
        bevelSize: 0.028,
        bevelThickness: 0.022,
        depth: 0.115,
        bevelSegments: 1,
      }),
      metal,
    )
    wing.rotation.x = pi * 0.5
    wing.scale.x = sign
    box(g, dark, sign * 2.86, 0, 1.43, 0.27, 0.24, 1.17)
    box(g, sign > 0 ? ice : nav, sign * 3.03, 0.045, 1.45, 0.053, 0.085, 0.64)
    box(g, trim, sign * 2.58, -0.013, 1.06, 0.15, 0.086, 1.22)
    const x = sign * 1.13
    ell(dark, x, 0.04, 0.67, 0.45, 0.4, 1.81)
    ell(metal, x, 0.17, 0.36, 0.42, 0.36, 1.46)
    box(g, trim, x, 0.48, 0.58, 0.22, 0.08, 1.55)
    for (let j = 0; j < 4; j++) box(g, dark, x, 0.43, 1 + j * 0.12, 0.58, 0.055, 0.053)
    const tail = box(g, metal, x, 0.69, 1.6, 0.105, 1.02, 0.61)
    tail.rotation.x = 0.48
    tail.rotation.z = -sign * 0.33
    box(g, nav, x + sign * 0.16, 1.12, 1.95, 0.14, 0.06, 0.29)
    for (const [z, r, m] of [
      [2.08, 0.39, dark],
      [2.18, 0.34, trim],
      [2.28, 0.29, blue],
      [2.32, 0.225, ice],
    ]) {
      add(g, new T.CylinderGeometry(r * 0.9, r, 0.22, 12), m, x, 0, z).rotation.x = pi / 2
    }
    const jet = add(
      g,
      new T.ConeGeometry(0.176, 3.53, 10),
      new T.MeshBasicMaterial({
        color: 0x83efff,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
      x,
      0,
      4.14,
    )
    jet.rotation.x = pi / 2
  }
  for (const side of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const p = box(g, dark, side * (1.72 + 0.213 * k), 0.038, 0.69 + 0.16 * k, 0.044, 0.026, 0.77 - 0.04 * k)
      p.rotation.y = -0.42 * side
    }
    const rail = box(g, trim, 0.65 * side, 0.225, 0.28, 0.073, 0.1, 2.35)
    rail.rotation.z = -side * 0.1
    box(g, nav, side * 0.63, -0.12, 2.18, 0.14, 0.11, 0.09)
  }
  return g
}
function ribbon(get, m, group) {
  const pos = [],
    uv = [],
    idx = []
  for (let i = 0; i <= 386; i++) {
    const s = 10 * i - 440
    for (const side of [-1, 1]) {
      const [x, y] = get(s, side)
      pos.push(x, y, -s)
      uv.push((side + 1) * 0.5, i / 386)
    }
    const a = 2 * i
    if (i) idx.push(a - 2, a - 1, a, a, a - 1, a + 1)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return add(group, geo, m)
}
export class PortScene {
  constructor(u, d) {
    this.u = u
    const rng = random(79511)
    const scene = (this.scene = new T.Scene()),
      dark = d.light === 'eclipse' ? 0.79 : d.light === 'ice' ? 0.25 : 0
    const sky = color(
      d.light === 'ice' ? 0x97c6de : d.light === 'eclipse' ? 0x54658d : 0x8db4cb,
    ).multiplyScalar(dark > 0.5 ? 0.8 : 1.09)
    scene.background = sky
    scene.fog = new T.FogExp2(sky, 0.0011)
    this.clock = { value: 0 }
    const hemi = new T.HemisphereLight(0xc9e5ff, 0x8db2c4, 1.43 - dark)
    scene.add(hemi)
    const sun = new T.DirectionalLight(d.light === 'ice' ? 0xd4eeff : 0xffddba, 2.26 - dark * 2)
    sun.position.set(-0.55, 1, -0.48)
    scene.add(sun)
    const paint = shell(0xb9caca),
      shade = shell(0x546a75),
      coal = shell(0x203547)
    const white = lit(0xfff7dc, 2.18),
      amber = lit(0xffae42, 3.6)
    const floor = farmland(rng)
    const rock = new T.CylinderGeometry(R, R, 3980, 196, 160, true)
    const vertices = rock.attributes.position
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i),
        z = vertices.getZ(i),
        s = 1480 - vertices.getY(i)
      const d = Math.abs(x - river(s)) - width(s)
      if (z > 0 && d < 39) vertices.setZ(i, z + (R + 3.2 - z) * Math.min(1, (39 - d) / 28))
    }
    rock.computeVertexNormals()
    const wall = add(scene, rock, new T.MeshLambertMaterial({ map: floor, side: T.BackSide }), 0, R, -1480)
    wall.rotation.x = pi / 2
    const clock = this.clock
    this.mirror = new T.WebGLRenderTarget(592, 332, { type: T.UnsignedByteType, generateMipmaps: false })
    this.eye = new T.PerspectiveCamera()
    this.water = ribbon(
      (s, a) => [river(s) + a * width(s), 1.56],
      water(sky, dark, clock, this.mirror),
      scene,
    )
    for (const side of [-1, 1]) {
      const bank = s => river(s) + side * width(s)
      ribbon(
        (s, a) => [bank(s) + side * (14 + 15 * a), 1.74 + (1 + a) * 11.5],
        new T.MeshLambertMaterial({ color: 0x304b3a, side: T.DoubleSide }),
        scene,
      )
      ribbon(
        (s, a) => [bank(s) + side * (2.8 + a * 3.5), 2.42 + a * 0.19],
        new T.MeshLambertMaterial({ color: 0xb5bdb3, side: T.DoubleSide }),
        scene,
      )
      ribbon((s, a) => [bank(s) + side * (5.8 + a * 0.31), 2.97], white, scene)
      ribbon(
        (s, a) => [bank(s) + side * (14 + a * 5), 15.4 + Math.sin(s * 0.014) * 2.5],
        new T.MeshLambertMaterial({ color: 0x526878, side: T.DoubleSide }),
        scene,
      )
      ribbon((s, a) => [bank(s) + side * (10 + a * 0.66), 16 + Math.sin(s * 0.014) * 2.5], white, scene)
    }
    // Urban districts in cylindrical coordinates. Batches cull independently along the route.
    const facade = glass(sky, dark),
      geo = new T.BoxGeometry(1, 1, 1)
    const dummy = new T.Object3D()
    const palette = [0xf1eeda, 0x8ea3af, 0xbfd5db, 0xe3eee8, 0x99adad, 0x768f9d, 0xf2dbc2]
    const batches = Array.from({ length: 12 }, () => [])
    const place = (x, y, z, w, h, l, roll, c, tilt = 0) => {
      dummy.position.set(x, y, z)
      dummy.rotation.set(0, tilt, roll, 'ZXY')
      dummy.scale.set(w, h, l)
      dummy.updateMatrix()
      batches[Math.max(0, Math.min(11, Math.floor((500 - z) / 350)))].push([dummy.matrix.clone(), color(c)])
    }
    const polar = (a, s, b, w, h, l, c, tilt = 0) => {
      place((R - b - h * 0.5) * Math.sin(a), R - (R - b - h * 0.5) * Math.cos(a), -s, w, h, l, a, c, tilt)
    }
    const trees = []
    for (let s = -220; s < 3410; s += 12) {
      for (const sign of [-1, 1]) {
        const x = river(s) + sign * width(s),
          x2 = x + sign * 14
        place(x2, 7.5, -s, 2.25, 15 + Math.sin(s * 0.014) * 5, 2.5, 0, 0xd7e0de)
        for (let j = 0; j < 4; j++) {
          const ff = rng() * 4 + 1
          const ox = x + sign * (5 + rng() * 6),
            oz = -s + rng() * 10
          const w = 1 + rng() * 3,
            l = rng() * 4 + 3
          place(ox, 3.75 + ff * 0.5, oz, w * 0.29, ff, l * 0.17, 0, 0x614f35)
          trees.push([ox, 5 + ff, oz, w, l])
        }
        if (rng() < 0.15) {
          place(x - sign * 7, 1.91, -s, 14, 0.87, 4.6, 0, 0xb49678)
          place(x - sign * 13, 2.18, -s, 3, 1, 13, 0, 0xb5b1a2)
          place(x - sign * 17, 2.48, -s, 2.4, 1.56, 7, 0, 0xebede1)
          place(x - sign * 17, 3.76, -s, 1.9, 0.78, 3.9, 0, 0x6d929c)
        }
      }
    }
    const count = Math.round((u.level === 0 ? 4300 : 6800) * (0.45 + 0.55 * d.activity))
    for (let j = 0; j < count; j++) {
      const s = rng() * 3630 - 260
      let a = (rng() * 2 - 1) * pi
      if (j % 4 === 0) a = (river(s) + (rng() > 0.5 ? 1 : -1) * (width(s) + 33 + rng() * 106)) / R
      const district =
        0.47 +
        0.19 * Math.cos(10 * a + s * 0.011) +
        0.15 * Math.sin(s * 0.023 - 4 * a) +
        0.18 * Math.sin(28 * a)
      const ground = Math.sin(a) * R
      if (Math.cos(a) > 0.5 && Math.abs(ground - river(s)) < width(s) + 30) continue
      if (rng() > district * 1.26 && Math.abs(a) > 0.74) continue
      const tower = Math.pow(rng(), 2.95),
        w = 5 + rng() * 13,
        l = w * (0.52 + rng() * 0.8),
        c = palette[Math.floor(rng() * 7)]
      let h = (8 + tower * 110) * (0.52 + district * 0.7)
      if (Math.abs(a) < 0.64) h = Math.min(h, 22 + (Math.abs(ground - river(s)) - width(s)) * 0.95)
      const yaw = (rng() - 0.5) * 0.84
      polar(a, s, -0.6, w, h, l, c, yaw)
      polar(a, s, -0.7, w * 1.43, 3 + rng() * 5, l * 1.48, 0xc4c7b7, yaw)
      if (h > 30) {
        polar(a, s, h - 0.7, w * 1.04, 0.85, l * 1.04, 0xe3e1ca, yaw)
        polar(a, s, h, w * 0.69, 1 + rng() * 4, l * 0.69, 0x78898b, yaw)
        if (h > 56) {
          polar(a, s, h + 2, 0.54, 6 + rng() * 11, 0.54, 0xb5c9c9)
          polar(a, s, h * 0.66, w * 1.041, 1.33, l * 1.04, 0xe3e5d6, yaw)
          polar(a, s, h * 0.38, w * 1.04, 0.86, l * 1.04, 0x7f8b8a, yaw)
        }
      }
    }
    for (let i = 0; i < 10; i++) {
      const s = 118 + spacing * i + Math.cos(i * 2) * 51
      const x = river(s),
        h = i % 2 ? 64 : 51
      place(x, h, -s, 269, 3.2, 12, 0, 0x4d6971)
      for (const side of [-1, 1]) {
        const end = x + side * (width(s) - 11)
        place(x, h + 1.5, -s + 5.98 * side, 269, 1.58, 0.56, 0, 0xd5e0df)
        place(x, h - 0.89, -s + 6.39 * side, 269, 0.34, 0.27, 0, 0xffb754)
        for (const k of [1, -1]) {
          const z = -s + k * 4.87
          place(end, (h + 33) * 0.5, z, 3, h + 33, 3.6, side * 0.048, 0xecf3f0)
          place(end - side * 2, h + 33, z, 2, 0.87, 2, 0, 0xff793e)
          for (let j = 0; j < 7; j++) {
            const a = v3(end - side * 2, h + 32 - j * 2, z),
              b = v3(end - side * (j + 1) * 6.7, h + 1, z)
            place(
              (a.x + b.x) / 2,
              (a.y + b.y) / 2,
              z,
              0.24,
              a.distanceTo(b),
              0.24,
              -Math.atan2(a.x - b.x, a.y - b.y),
              0xdde5d9,
            )
          }
        }
        place(end, h + 28, -s, 5, 2.35, 14, 0, 0xb7cfd0)
      }
      if (i % 2 === 0) {
        band(scene, shade, R - 15, R, -s - 137, -pi / 2 + 0.43, tau - 0.86, 3.8)
        band(scene, white, R - 19, R, -s - 136, -pi / 2 + 0.43, tau - 0.86, 0.57)
        for (let a = 0.45; a < tau - 0.45; a += 0.17) polar(a, s + 137, 0, 5, 17, 4.6, 0xd1dde0)
      }
    }
    for (const b of batches) {
      const im = new T.InstancedMesh(geo, facade, b.length)
      b.forEach(([mt, col], i) => {
        im.setMatrixAt(i, mt)
        im.setColorAt(i, col)
      })
      scene.add(im)
    }
    this.districts = districts(scene, river, width, facade, u.level === 0, dark)
    const treeRng = random(111)
    const leaves = new T.InstancedMesh(
      new T.IcosahedronGeometry(1, 0),
      new T.MeshLambertMaterial({ flatShading: true }),
      trees.length * 2,
    )
    trees.forEach(([x, y, z, w, l], i) => {
      for (let k = 0; k < 2; k++) {
        dummy.position.set(x, y - k * 0.63, z + k * 1.5)
        dummy.rotation.set(0.3 * treeRng(), treeRng() * pi, 0.34)
        dummy.scale.set(w * 0.88, 1.74 + treeRng() * 2, l * 0.42)
        dummy.updateMatrix()
        leaves.setMatrixAt(2 * i + k, dummy.matrix)
        leaves.setColorAt(
          2 * i + k,
          color(k === 0 ? 0x53823e : 0x325c39).multiplyScalar(0.44 + treeRng() * 0.87),
        )
      }
    })
    scene.add(leaves)
    leaves.visible = u.level === 0
    // The axial mirror is suspended by spokes. Rings and the terminal drum supply vanishing points.
    link(scene, lit(0xfff6de, 5), v3(-9, R, -3480), v3(-9, R, 403), 8, 22)
    for (let i = 0; i < 9; i++) {
      const s = i * 450 + 142
      band(scene, paint, 23, R, -s, 0, tau, 3).position.x = -9
      band(scene, white, 27, R, -s, 0, tau, 0.93).position.x = -9
      if (i % 2)
        for (let j = 0; j < 6; j++) {
          const a = (j * pi) / 3 + 0.13
          link(
            scene,
            shade,
            v3(-9 + Math.cos(a) * 24, R + Math.sin(a) * 24, -s),
            v3(Math.cos(a) * R, R + Math.sin(a) * R, -s),
            1.03,
          )
        }
    }
    for (const [r, m, l] of [
      [350, paint, 12],
      [329, shade, 8],
      [299, white, 4],
      [251, paint, 20],
      [210, amber, 4],
      [145, coal, 6],
      [90, shade, 18],
    ]) {
      band(scene, m, r, R, -3095, 0, tau, l)
    }
    add(scene, new T.CircleGeometry(357, 88), lit(0xc3c9bc, 1.7), 0, R, -3111)
    const haze = mistTexture(rng),
      smoke = new T.SpriteMaterial({
        map: haze,
        depthWrite: false,
        transparent: true,
        opacity: 0.39,
        fog: false,
        color: dark > 0.5 ? 0x92a2cc : 0xffffff,
      })
    for (let i = 0; i < (u.level === 0 ? 16 : 46); i++) {
      const a = rng() * tau,
        r = R - 96 - rng() * 155
      const cloud = new T.Sprite(smoke)
      cloud.position.set(r * Math.sin(a), R - r * Math.cos(a), -rng() * 3250)
      cloud.scale.set(120 + rng() * 175, 34 + rng() * 75, 1)
      scene.add(cloud)
    }
    const craft = (this.craft = skiff())
    scene.add(craft)
    this.liners = []
    for (let i = 0; i < 10; i++) {
      const g = new T.Group(),
        big = i % 3 === 0
      const p = add(g, new T.SphereGeometry(1, 23, 12), paint)
      p.scale.set(5.2, 4.5, 16.4)
      box(g, coal, 0, -3.85, 1, 4, 2.06, 15)
      box(g, white, 0, -4, 1, 4.12, 0.4, 12.8)
      for (const sign of [-1, 1]) {
        const f = box(g, shade, 4 * sign, 0.39, 10, 7, 0.45, 5.18)
        f.rotation.y = -sign * 0.41
        box(g, amber, sign * 7.18, 0.56, 11, 0.48, 0.38, 1.29)
      }
      g.scale.setScalar(big ? 1.4 : 0.68)
      scene.add(g)
      this.liners.push(g)
    }
    this.rows = Array.from({ length: 2 }, () => {
      const g = new T.Group()
      scene.add(g)
      const markers = Array.from({ length: 3 }, (_, i) => {
        const p = new T.Group(),
          m = lit(0x6cf7fd, 2.4)
        p.position.x = (i - 1) * lane
        g.add(p)
        band(p, coal, 7.16, 0, 0, 0.14, pi - 0.28, 0.33)
        band(p, shade, 7.16, 0, 0, pi + 0.13, pi - 0.26, 0.28)
        band(p, m, lane * laneWidth, 0, 0, 0.05, tau - 0.1, 0.14)
        for (let j = 0; j < 8; j++) {
          const a = j * pi * 0.25
          const tip = box(p, m, 7 * Math.sin(a), 7 * Math.cos(a), 0, 0.36, 1, 0.32)
          tip.rotation.z = -a
        }
        const active = band(p, m, 7.85, 0, 0, 0, tau, 0.092)
        return { m, active }
      })
      return { g, markers }
    })
    this.cam = new T.PerspectiveCamera(61, 1, 0.15, 3400)
    this.flare = new T.Vector2()
    this.temp = v3()
  }
  draw(t, time, overview, cockpit, still, free) {
    const { u, cam, craft, scene } = this
    const s = free ? free.distance : (t.tick / t.span) * spacing,
      delta = s - this.lastS
    this.lastS = s
    this.clock.value = time
    this.districts(s, time)
    const x = river(s) + (t.x - 1) * lane
    const y = (free ? free.altitude : altitude(s)) + 0.27 * Math.sin(time * 2.3)
    const f = river(s + 26) - river(s)
    craft.position.set(x, y, -s)
    craft.rotation.set(
      Math.atan2(altitude(s + 14) - y, 14) * 0.72,
      -Math.atan2(f, 26) - t.v * 0.066,
      -Math.min(0.72, Math.max(-0.72, t.v * 0.237 + f * 0.024)),
      'YXZ',
    )
    craft.visible = !(cockpit && !overview)
    this.liners.forEach((g, i) => {
      const z = i * 292 + 132
      g.position.set(
        river(z) + (i % 2 ? -1 : 1) * (32 + Math.sin(i * 32.88 + time * 0.12) * 32),
        71 + Math.cos(i * 16 + time * 0.26) * 11,
        -z + (time - 3.35 * i) * 3.1,
      )
      g.rotation.y = i % 2 ? -0.87 : 1.21
    })
    this.rows.forEach(({ g, markers }, idx) => {
      const section = t.history.length + idx
      g.visible = !free && section < JUNCTIONS && (!overview || idx === 0)
      if (!g.visible) return
      const center = (section + 1) * spacing
      g.position.set(river(center), altitude(center), -center)
      markers.forEach(({ m, active }, i) => {
        active.visible = i === t.lane && !idx
        m.color.setHex(ringColor[t.route[section][i].kind]).multiplyScalar(active.visible ? 3.35 : 1.52)
      })
    })
    const narrow = Math.max(0, 1 - u.aspect)
    const offset = (t.x - 1) * lane
    if (free) {
      const ox = free.pan,
        oy = free.tilt
      if (cockpit) {
        cam.position.set(x, y + 0.7, -s - 2)
        cam.lookAt(river(s + 61) + offset, y + 2, -s - 61)
        cam.rotateY(ox)
        cam.rotateX(oy)
      } else {
        const radius = 17 + narrow * 7
        const around = Math.atan2(f, 26) + ox
        cam.position.set(
          x - Math.sin(around) * radius * Math.cos(oy),
          Math.max(3.7, y + 1.8 - Math.sin(oy) * radius),
          -s + Math.cos(around) * radius * Math.cos(oy),
        )
        cam.lookAt(x, y + 1, -s)
      }
      cam.fov = 62 + narrow * 28
    } else if (overview) {
      cam.position.set(
        river(s - 72) + 29 + Math.sin(time * 0.11) * 12,
        65 + 4 * Math.sin(time * 0.1),
        -s + 78,
      )
      cam.lookAt(river(s + 145) - 16, 43, -s - 165)
      cam.fov = 56 + narrow * 23
    } else if (cockpit) {
      cam.position.set(x, y + 0.7, -s - 2)
      cam.lookAt(river(s + 61) + offset, altitude(s + 61) + 3, -s - 61)
      cam.fov = 73 + narrow * 27
    } else {
      const distance = 14.6 + narrow * 12
      cam.position.set(x - f * 0.36 - t.v * 0.88, y + 1.97 + narrow * 2, -s + distance)
      cam.lookAt(river(s + 51) + offset * 0.84, y + (altitude(s + 51) - y) * 0.46 - 1.38, -s - 51)
      cam.fov = 64 + narrow * 27
    }
    cam.aspect = u.aspect
    cam.rotateZ(u.reduced || overview || free ? 0 : -t.v * (cockpit ? 0.079 : 0.035) - f * 0.009)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    // Render from the eye mirrored below the canal, then distort the reflection with the waves.
    const mat = this.water.material.uniforms,
      r = u.fx.r
    mat.real.value = u.level > 0 ? 1 : 0
    if (u.level > 0) {
      this.water.visible = false
      const eye = this.eye
      eye.copy(cam)
      eye.position.y = 3.12 - cam.position.y
      eye.up.set(0, 1, 0).applyQuaternion(cam.quaternion)
      eye.up.set(-eye.up.x, eye.up.y, -eye.up.z)
      cam.getWorldDirection(this.temp)
      this.temp.y = -this.temp.y
      eye.lookAt(this.temp.add(eye.position))
      eye.updateMatrixWorld()
      if (this.mirror.width !== (u.aspect < 1 ? 330 : 592))
        this.mirror.setSize(u.aspect < 1 ? 330 : 592, u.aspect < 1 ? 592 : 332)
      mat.resolution.value.set(u.fx.width, u.fx.height)
      r.setRenderTarget(this.mirror)
      r.clear()
      r.render(scene, eye)
      r.setRenderTarget(null)
      this.water.visible = true
    }
    const a = this.temp.set(-70, 283, -s - 541).project(cam)
    this.flare.set(0.5 + 0.5 * a.x, 0.5 + 0.5 * a.y)
    const passed = !free && t.history.length && t.tick % t.span < 12
    u.fx.draw(scene, cam, time, {
      glare: 0.35,
      flare: this.flare,
      low: 0,
      reduced: u.reduced,
      flash:
        passed && !u.reduced && !still && delta >= 0 && !t.history.at(-1).miss
          ? 0.11 * (1 - (t.tick % t.span) / 12)
          : 0,
    })
  }
  dispose() {
    const items = new Set()
    this.scene.traverse(o => {
      if (o.isInstancedMesh) items.add(o)
      if (o.geometry && !o.isSprite) items.add(o.geometry)
      if (o.material) {
        items.add(o.material)
        if (o.material.map) items.add(o.material.map)
      }
    })
    for (const item of items) item.dispose()
    this.mirror.dispose()
    this.scene.clear()
  }
}
