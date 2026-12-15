import * as T from 'three'
import { V, smooth, clamp, noise, put, tau, pi, back } from './math.js'
import { hullMaterial } from './skiff.js'
import { SKY, SUN, SILK, CYAN } from './light.js'
import { HZ } from './flight.ts'

// The four relay arrays stand outside the steerable corridor. One static
// geometry is shared by every station, including its radiator fins and antennae.
function forge() {
  const raw = new T.BoxGeometry(1, 1, 1),
    cube = raw.toNonIndexed()
  const points = [],
    normals = [],
    paint = []
  const r = noise(61221)
  const alloy = [0.39, 0.45, 0.51, 0.27],
    ice = [0.72, 0.79, 0.86, 0.15],
    dark = [0.09, 0.13, 0.19, 0.34],
    orange = [0.92, 0.39, 0.039, 0.16],
    glow = [0.19, 0.75, 1.3, 3.4],
    red = [1, 0.07, 0.015, 4],
    glass = [0.034, 0.136, 0.284, 0.78]
  const pos = V(),
    size = V(),
    q = new T.Quaternion(),
    v = V(),
    m = new T.Matrix4(),
    n = new T.Matrix3()
  function girder(angle, radius, z, w, h, d, tint, offset = 0, tilt = 0) {
    const x = Math.cos(angle),
      y = Math.sin(angle)
    pos.set(radius * x - offset * y, radius * y + offset * x, z)
    q.setFromAxisAngle(back, angle + tilt)
    m.compose(pos, q, size.set(w, h, d))
    n.getNormalMatrix(m)
    for (let j = 0; j < cube.attributes.position.count; j++) {
      v.fromBufferAttribute(cube.attributes.position, j).applyMatrix4(m)
      points.push(v.x, v.y, v.z)
      v.fromBufferAttribute(cube.attributes.normal, j).applyMatrix3(n).normalize()
      normals.push(v.x, v.y, v.z)
      paint.push(...tint)
    }
  }
  for (let i = 0; i < 48; i++) {
    const a = (i * tau) / 48
    // A pair of circular beams with cross braces and broken sapphire rails.
    girder(a, 37.25, -1, 0.91, 4.99, 2.24, dark)
    girder(a, 35.27, 0.68, 0.68, 4.69, 0.88, alloy)
    girder(a, 36.31, 0.14, 0.38, 5.13, 0.45, ice, 0, i % 2 ? 0.41 : -0.41)
    if (i % 3 !== 2) girder(a, 34.76, 0.86, 0.22, 3.82, 0.26, glow)
    if (i % 12 < 10) {
      girder(a, 38.68, 0, 3.27, 4.8, 3.98, alloy)
      girder(a, 39.53, 2.19, 2.48, 4.66, 0.78, i % 5 === 2 ? orange : ice)
      girder(a, 37.87, 2.41, 0.44, 3.7, 0.52, dark)
      for (let j = 0; j < 3; j++)
        girder(a, 36.92, 2.1, 0.72, 1.29, 1.1 + r() * 1.7, r() > 0.48 ? ice : dark, (j - 1) * 1.44)
    }
    if (i % 12 === 4) {
      // Each communications hub has a bank of articulated cooling vanes.
      girder(a, 43, 0, 18, 7.16, 6.2, dark)
      girder(a, 42.66, 1.1, 14.41, 5.21, 6.87, ice)
      girder(a, 42.4, 3.75, 13.16, 2.33, 2.36, alloy)
      girder(a, 45.48, 5, 9.06, 0.27, 0.31, glow)
      girder(a, 34.12, 0.09, 3.12, 4.9, 6.1, orange)
      girder(a, 32.94, 0.41, 1.41, 3.17, 7.2, ice)
      girder(a, 31.96, 0.85, 0.62, 1.42, 6.21, glow)
      girder(a, 51.22, 0, 1.57, 49.2, 1.57, alloy)
      for (const sign of [-1, 1]) {
        for (let j = 0; j < 4; j++) {
          const off = sign * (6.64 + 5.64 * j)
          girder(a, 59.4, 0, 20.3, 4.87, 0.62, dark, off)
          for (let k = 0; k < 4; k++)
            girder(a, 52.06 + 4.89 * k, 0.38, 4.62, 4.54, 0.34, k % 2 ? glass : alloy, off)
          girder(a, 59.27, 0.76, 20.18, 0.104, 0.13, ice, off)
          if (j === 3) girder(a, 69.9, 0.4, 0.64, 0.57, 0.46, red, off)
        }
      }
    }
  }
  raw.dispose()
  cube.dispose()
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  geo.setAttribute('coating', new T.Float32BufferAttribute(paint, 4))
  geo.setAttribute('joint', new T.BufferAttribute(new Float32Array(points.length), 3))
  return geo
}

export class Relays {
  constructor(u) {
    this.u = u
    const body = forge(),
      skin = hullMaterial(u)
    this.rings = Array.from({ length: 4 }, () => put(u.scene, new T.Mesh(body, skin), 1))
    this.hide()
  }
  hide() {
    for (const mesh of this.rings) mesh.visible = false
  }
  render(f, s, t) {
    const u = this.u,
      l = u.lights
    const p = V(),
      q = V()
    for (const [i, mesh] of this.rings.entries()) {
      const g = f.course.gates[i]
      const z = s - g.s - 33
      mesh.visible = z < 34 && z > -875
      if (!mesh.visible) continue
      mesh.position.set(0, 0, z)
      mesh.rotation.set(0.12, 0.15 * Math.sin(i + 1), 0.075 * t * (i % 2 ? -1 : 1) + i * 1.16)
      const entry = f.events.find(e => e.k === 'gate' && e.index === i)
      const age = entry ? (f.step - entry.step) / HZ : -1
      const flash = age < 0 ? 0 : Math.exp(-age * 2) * (entry.bonus ? 1 : 0.53)
      const signal = entry?.bonus ? CYAN : SUN
      for (let j = 0; j < 4; j++) {
        const a = j * pi * 0.5 + pi / 6
        p.set(31.85 * Math.cos(a), 31.85 * Math.sin(a), 3.14)
          .applyQuaternion(mesh.quaternion)
          .add(mesh.position)
        if (l.visible(p, 9)) {
          l.light(p, 5.4, SKY, 0.9 + flash * 1.8)
          l.light(p, 2.9, SILK, 1.4 + flash * 1.86)
          if (age >= 0 && age < 0.69) {
            q.set(f.x, f.y, -1)
            l.line(q, p, 0.063, signal, 1.31 * flash, 0.116, 0.29, 0.1)
            q.lerp(p, clamp(age * 1.95))
            l.light(q, 1.6, signal, flash * 2.2)
          }
        }
      }
      if (flash > 0) {
        p.set(0, 0, 1).applyQuaternion(mesh.quaternion)
        l.halo(mesh.position, p, 31 * smooth(0, 0.62, age), signal, flash * 3, 0.49)
        if (age > 0.15) l.halo(mesh.position, p, 31 * smooth(0.17, 0.91, age), signal, flash * 1.83, 0.18)
      }
    }
  }
}
