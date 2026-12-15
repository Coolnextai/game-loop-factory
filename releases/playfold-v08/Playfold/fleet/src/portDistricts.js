import * as T from 'three'
import { random } from './rules.ts'

const PI = Math.PI,
  TAU = 2 * PI
function foliage() {
  const c = document.createElement('canvas')
  c.width = 192
  c.height = 192
  const rng = random(2661),
    ctx = c.getContext('2d')
  ctx.lineWidth = 5
  ctx.fillStyle = '#483728'
  ctx.fillRect(93, 84, 7, 109)
  for (let i = 0; i < 82; i++) {
    const angle = rng() * TAU,
      r = 66 * Math.sqrt(rng()),
      x = 96 + r * Math.cos(angle),
      y = 86 + r * 0.9 * Math.sin(angle)
    const size = 9 + 16 * rng()
    for (let j = 0; j < 33; j++) {
      const a = rng() * TAU,
        d = rng() * size
      const h = x + d * Math.cos(a),
        v = y + d * Math.sin(a)
      const lum = 21 + 32 * (1 - v / 170) + 14 * rng()
      ctx.fillStyle = `hsl(${68 + 18 * rng()},${35 + rng() * 22}%,${lum}%)`
      ctx.beginPath()
      ctx.ellipse(h, v, rng() * 4.5 + 1.9, rng() * 3 + 1.3, a, 0, TAU)
      ctx.fill()
    }
  }
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}
function batch(g, geo, mat, list) {
  const obj = new T.Object3D(),
    im = new T.InstancedMesh(geo, mat, list.length)
  for (let i = 0; i < list.length; i++) {
    const [x, y, z, w, h, l, a, b, tint] = list[i]
    obj.position.set(x, y, z)
    obj.scale.set(w, h, l)
    obj.rotation.set(0, b, a, 'ZXY')
    obj.updateMatrix()
    im.setMatrixAt(i, obj.matrix)
    im.setColorAt(i, new T.Color(tint))
  }
  g.add(im)
  return im
}
function barkScene(g, list) {
  const texture = foliage()
  const mat = new T.MeshLambertMaterial({
    map: texture,
    side: T.DoubleSide,
    alphaTest: 0.44,
    emissive: 0x15220f,
  })
  const geo = new T.PlaneGeometry(1, 1)
  const planes = []
  for (const [x, y, z, w, h, angle, tint] of list) {
    planes.push([x, y, z, w, h, 1, 0, angle, tint], [x, y, z, w * 0.91, h * 0.98, 1, 0, angle + PI / 2, tint])
  }
  batch(g, geo, mat, planes)
}
// Repeatable landmarks and moving infrastructure use a fixed number of draw calls.
export function districts(scene, river, width, structures, low, twilight) {
  const rng = random(2535901)
  const crowns = [],
    cores = [],
    bands = [],
    needles = [],
    walks = [],
    quays = [],
    terraces = [],
    forest = [],
    solar = []
  const cylinder = new T.CylinderGeometry(1, 1, 1, low ? 12 : 22, 1, false)
  const cuboid = new T.BoxGeometry(1, 1, 1)
  const white = new T.MeshPhongMaterial({ color: 0xffffff, specular: 0x587177, shininess: 65 })
  const deep = new T.MeshPhongMaterial({ color: 0xacc9ca, specular: 0xffdfab, shininess: 22 })
  const lit = new T.MeshBasicMaterial({ color: new T.Color(2.65, 2.38, 2.15) })
  const trees = (x, y, z, w, h) =>
    forest.push([
      x,
      y,
      z,
      w,
      h,
      rng() * 0.65,
      [0x83a26c, 0x5f8256, 0x436d53, 0xb4be7a, 0x6e966a, 0x507651][Math.floor(rng() * 6)],
    ])
  // Terraced botanical towers, deliberately asymmetric on the two banks.
  for (let i = 0; i < 29; i++) {
    const s = -57 + i * 104 + (rng() - 0.5) * 45
    const side = i % 2 === 0 ? 1 : -1
    const x = river(s) + side * (width(s) + 30 + rng() * 18)
    const h = 28 + rng() * 44,
      r = 7 + rng() * 6
    const glass = i % 3 === 0 ? 0x2e595f : i % 3 === 1 ? 0x254254 : 0x386470
    cores.push([x, 13 + h * 0.5, -s, r, h, r, 0, 0, glass])
    crowns.push([x, 13.5, -s, r * 1.22, 4.5, r * 1.22, 0, 0, 0xd8e4dd])
    crowns.push([x, 13 + h, -s, r * 1.09, 1.2, r * 1.09, 0, 0, 0xd7dcd2])
    cores.push([x, 15 + h, -s, r * 0.7, 4, r * 0.7, 0, 0, 0x455757])
    const steps = Math.ceil(h / 2.75)
    for (let j = 1; j < steps; j++) {
      const y = 13 + (j * h) / steps
      const balcony = j % 5 === 1
      const radius = balcony ? r * 1.21 : r * 1.026
      crowns.push([x, y, -s, radius, balcony ? 0.93 : 0.35, radius, 0, 0, balcony ? 0xd8d1bb : 0xc7d0c6])
      if (balcony) {
        bands.push([x, y + 0.5, -s, r * 1.15, 0.66, r * 1.15, 0, 0, 0x375d38])
        if (!low)
          for (let a = 0; a < 9; a++) {
            const theta = rng() * TAU
            trees(x + r * 1.13 * Math.sin(theta), y + 1.55, -s + r * 1.13 * Math.cos(theta), 3.2, 3.3)
          }
      }
    }
    for (let k = 0; k < 10; k++) {
      const a = k * PI * 0.2
      needles.push([
        x + r * Math.sin(a),
        13 + h * 0.5,
        -s + r * Math.cos(a),
        0.38,
        h + 2,
        0.4,
        0,
        a,
        0xd2d6cf,
      ])
    }
    const mast = 26 + rng() * 20
    needles.push([x, h + mast / 2 + 15, -s, 0.58, mast, 0.58, 0, 0.5, 0x889ba0])
    solar.push([x, h + mast + 15, -s, 0.7, 0.69, 0.7, 0, 0, 0xff734a])
  }
  // Glass atria, roof gardens and a long public promenade just above river level.
  for (let s = -105; s < 3060; s += 6) {
    for (const side of [-1, 1]) {
      const coast = river(s) + side * width(s)
      const derivative = (river(s + 2) - river(s - 2) + side * (width(s + 2) - width(s - 2))) / 4
      const angle = -Math.atan(derivative)
      const l = 6.28 * Math.sqrt(1 + derivative * derivative)
      const promenade = coast + side * 2.35
      walks.push([promenade, 2.12, -s, 6.1, 0.75, l, 0, angle, 0xc6beac])
      quays.push([coast - side * 0.58, 1.82, -s, 0.55, 1.62, l, 0, angle, 0x565e5c])
      quays.push([coast - side * 0.21, 3.18, -s, 0.11, 0.12, l, 0, angle, 0x394b4d])
      quays.push([coast - side * 0.21, 2.76, -s, 0.12, 0.86, 0.145, 0, angle, 0x465057])
      const top = 16 + Math.sin(s * 0.014) * 2.5
      quays.push([coast + side * 14, top - 2.8, -s, 8.2, 2.3, l, 0, angle, 0x445861])
      walks.push([coast + side * 14, top - 1, -s, 9.54, 0.86, l, 0, angle, 0xdeebea])
      solar.push([coast + side * 9.17, top - 0.85, -s, 0.16, 0.21, l, 0, angle, 0x86c8fa])
      for (let j = 0; j < (low ? 2 : 6); j++) {
        const u = rng(),
          w = 4 + rng() * 5
        const v = rng() * 6
        trees(coast + side * (5 + u * 20), 6 + u * 15.8, -s + v, w, w * (1 + rng() * 0.64))
      }
      if (s % 30 === -15 || s % 30 === 15) {
        quays.push([coast + side * 1.6, 4.48, -s, 0.14, 3.8, 0.14, 0, angle, 0x1a3138])
        solar.push([coast + side * 1.6, 6.4, -s, 0.35, 0.35, 0.35, 0, 0, 0xffda7c])
        const x = coast + side * 29
        for (let i = 0; i < 3; i++) {
          terraces.push([x, 19 + 3.84 * i, -s, 16 - i * 3, 3.73, 21, 0, angle, i % 2 ? 0xb9c4c1 : 0x557374])
          terraces.push([x, 17.25 + 3.84 * i, -s, 16.4 - i * 3, 0.42, 22, 0, angle, 0xe3ede5])
        }
      }
    }
  }
  if (!low) barkScene(scene, forest)
  batch(scene, cylinder, white, crowns)
  batch(scene, cylinder, deep, cores)
  batch(scene, cylinder, new T.MeshLambertMaterial({ color: 0xf4ffd1 }), bands)
  for (const list of [needles, walks, quays]) batch(scene, cuboid, white, list)
  batch(scene, cuboid, lit, solar)
  batch(scene, cuboid, structures, terraces)
  // A small local train crosses each bridge in turn. Wheels and window lights share the same mesh transforms.
  const rail = new T.Group()
  const cars = [],
    windows = [],
    guides = []
  for (let i = -3; i <= 3; i++) {
    const x = i * 11.43
    cars.push([x, 0, 0, 11.21, 2.17, 2.53, 0, 0, i % 3 ? 0xdbe5e3 : 0xdbd4b5])
    cars.push([x, -1, 0, 11.3, 0.27, 2.6, 0, 0, 0x304053])
    for (let j = -3; j <= 3; j++)
      windows.push([x + j * 1.45, 0.14, 1.28, 1.2, 0.72, 0.11, 0, 0, twilight > 0.45 ? 0xc99045 : 0x273b4b])
    guides.push([x, -0.55, 1.29, 11.15, 0.14, 0.12, 0, 0, 0xf8ae35])
  }
  batch(rail, cuboid, white, cars)
  batch(rail, cuboid, white, windows)
  batch(rail, cuboid, lit, guides)
  scene.add(rail)
  const halo = []
  for (let i = 0; i < 152; i++) {
    const a = (TAU * i) / 152
    halo.push([
      Math.sin(a) * 272,
      355 - Math.cos(a) * 272,
      -3081,
      2,
      i % 4 ? 64 : 154,
      8,
      a,
      0,
      i % 2 ? 0x869da4 : 0xd6dfd5,
    ])
  }
  batch(scene, cuboid, white, halo)
  return (s, time) => {
    const ix = Math.max(0, Math.min(9, Math.floor((s + 62) / 318)))
    const bridge = 118 + ix * 318 + Math.cos(ix * 2) * 51
    const x = river(bridge) + Math.sin(time * 0.38 + ix * 3.47) * 98
    rail.position.set(x, (ix % 2 ? 64 : 51) + 2.71, -bridge)
  }
}
