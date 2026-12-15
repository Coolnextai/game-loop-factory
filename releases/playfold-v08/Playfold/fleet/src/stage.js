import * as T from 'three'
import { V, unit, smooth, clamp, noise, scalar, mix, pi, tau, back } from './math.js'
import { Optics } from './lens.js'
import { makeSky } from './sky.js'
import { Foundry } from './hulls.js'
import { Probe } from './probe.js'
import { Lights, SKY, SUN, SILK, CYAN } from './light.js'

const sun = unit(-0.014, 0.178, -1)
export const rot = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x, y, z, 'YXZ'))
export const face = (x, y, z) => new T.Quaternion().setFromUnitVectors(back, unit(x, y, z))

function vessels() {
  const rand = noise(36557),
    list = []
  for (let i = 0; i < 10; i++) {
    const sx =
      i === 0
        ? 0.43
        : i === 1
          ? 0.14
          : i === 2
            ? 0.27
            : i === 3
              ? -0.12
              : i === 4
                ? -0.24
                : i === 5
                  ? -0.47
                  : i === 6
                    ? 0.81
                    : i === 7
                      ? -0.72
                      : i === 8
                        ? 0.7
                        : 0.31
    const sy = [-0.03, 0.33, -0.34, 0.05, 0.39, -0.4, -0.36, 0.19, 0.42, -0.195][i]
    const depth = 49 + rand() * 55
    const n = 190
    const q = rot(0.036 + rand() * 0.117, 0.38 + 0.3 * rand(), rand() * 0.18)
    for (let j = 0; j < n; j++) {
      const l = (j % 10) - 5
      const row = ((j / 10) | 0) - 10
      const x = sx * depth + 3.6 * l - row * 1.7 + (rand() - 0.5) * 1.8
      const y =
        sy * depth +
        (0.3 * row - 0.13 * l) +
        Math.sin(l / 3) * 1.6 +
        ((j % 3) - 1) * 2.58 +
        (rand() - 0.5) * 1.5
      const z = -depth - 2.85 * row - rand() * 1.6
      list.push({ q, x, y, z, l: 1.05 + (j % 31 === 0 ? 3 : rand() * 0.95), class: j % 3, s: rand() * tau })
    }
  }
  return list
}

export class Universe {
  constructor(canvas) {
    this.fx = new Optics(canvas)
    this.scene = new T.Scene()
    this.cam = new T.PerspectiveCamera(46, 1, 0.05, 2600)
    this.flare = new T.Vector2()
    this.t = 0
    this.level = 1
    this.glint = V()
    this.pointer = new T.Vector2()
    this.aim = new T.Vector2()
    this.sun = sun
    this.vessels = vessels()
  }
  async load(root = document) {
    const u = (this.u = await makeSky(this.scene, root))
    Object.assign(u, {
      flashes: scalar(Array.from({ length: 5 }, () => V())),
      flashEnergy: scalar(new Float32Array(5)),
    })
    this.ships = new Foundry(this.scene, u)
    this.lights = new Lights(this.scene)
    this.probe = new Probe(this.scene, u, this.fx.hdr)
    return this
  }
  resize(w, h, level, scale = 1) {
    this.level = level
    this.width = w
    this.height = h
    this.aspect = this.cam.aspect = w / h
    this.fx.resize(w, h, level, scale)
  }
  project(pos, out = V()) {
    out.copy(pos).project(this.cam)
    out.x = (0.5 + 0.5 * out.x) * this.width
    out.y = (0.5 - 0.5 * out.y) * this.height
    return out
  }
  begin(t, eye, look, fov = 46, roll = 0) {
    const c = this.cam,
      u = this.u
    this.t = t
    c.position.copy(eye)
    c.up.set(0, 1, 0)
    c.lookAt(look)
    c.rotateZ(roll)
    c.fov = fov
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
    u.height.value = this.fx.height
    u.clock.value = t
    u.flashEnergy.value.fill(0)
    u.starScale.value = 1
    u.eclipse.value = this.mood === 'eclipse' ? 1 : 0
    this.ships.begin(c, u, this.level)
    this.lights.begin(c, this.level)
    this.probe.mesh.visible = false
    this.flash = 0
    this.low = this.mood === 'ice' ? 0.55 : 0
    this.glare = this.mood === 'eclipse' ? 0.31 : 1
  }
  end() {
    const { fx, scene, cam, level, t } = this
    this.ships.end()
    this.lights.end()
    this.probe.capture(fx.r, cam, performance.now() * 0.001, level)
    const a = this.glint.copy(this.sun).multiplyScalar(1500).add(cam.position).project(cam)
    this.flare.set(0.5 + 0.5 * a.x, 0.5 + 0.5 * a.y)
    const power =
      a.z >= 1 || a.z < 0 ? 0 : this.glare * smooth(1.5, 0.75, Math.max(Math.abs(a.x), Math.abs(a.y)))
    fx.draw(scene, cam, t, {
      flash: this.flash * (this.reduced ? 0.32 : 1),
      low: this.low,
      reduced: this.reduced,
      flare: this.flare,
      glare: power,
    })
  }
  destroy() {
    this.scene.traverse(o => {
      o.geometry?.dispose()
      o.material?.dispose()
      if (o.isInstancedMesh) o.dispose()
    })
    this.u?.jove.value.dispose()
    this.u?.stars.value.dispose()
    this.u?.hullGrid?.value.dispose()
    this.probe?.eye.renderTarget.dispose()
    this.fx.destroy()
  }
  title(time, dt) {
    const t = this.reduced ? 0 : time
    const h = this.aspect,
      compact = h < 1.02
    const a = clamp((h - 0.7) / 0.87)
    const x = compact ? 0.05 : 0
    if (!this.reduced) this.aim.lerp(this.pointer, 1 - Math.exp(-3 * dt))
    else this.aim.set(0, 0)
    const c = V(
      this.aim.x * 0.226 + 0.14 * Math.sin(t * 0.229),
      -this.aim.y * 0.132 + 0.1 * Math.sin(0.297 * t),
      -0.115 * Math.sin(0.253 * t),
    )
    const pitch = compact ? -0.119 : 0
    this.begin(t, c, V(x * 50, pitch * 50, -50), 46, 0.018 * Math.sin(t * 0.11))
    this.u.jCenter.value.copy(unit(compact ? 0.27 : 0.435, compact ? 0.114 : 0.055, -1))
    const light = this.lights
    const pos = V()
    for (const ship of this.vessels) {
      const drift = Math.sin(t * 0.118)
      if (!compact && ship.x + 0.12 * -ship.z < 0 && Math.abs(ship.y / ship.z) < 0.22) continue
      pos.set(
        ship.x - 1.29 * drift,
        ship.y + 0.31 * drift + 0.07 * Math.sin(t * 0.43 + ship.s),
        ship.z - 2.23 * drift,
      )
      this.ships.place(ship.class, pos, ship.q, ship.l, 1.45 + 0.41 * Math.sin(t * 3 + ship.s))
    }
    const near = [
      [0.251, -0.157, -19, 14.6, 0.159, 0.645, -0.064, 2],
      [-0.042, -0.263, -35, 13.3, 0.117, 0.51, -0.12, 0],
      [0.725, 0.058, -33, 11, 0.154, 0.34, 0.03, 1],
      [-0.195, 0.335, -46, 13.9, 0.18, 0.47, 0.07, 0],
      [0.364, 0.253, -40, 10.6, 0.08, 0.51, 0.007, 2],
      [0.154, 0.022, -45, 5, 0.098, 0.54, 0.02, 1],
      [0.75, -0.244, -49, 15.5, 0.112, 0.55, 0.12, 1],
      [-0.275, -0.115, -40, 8.5, 0.123, 0.69, -0.21, 0],
      [0.086, -0.4, -26, 10, 0.14, 0.68, 0.15, 1],
      [0.04, 0.242, -56, 6, 0.08, 0.48, 0.22, 0],
      [0.48, -0.042, -34, 8, 0.08, 0.82, 0.13, 0],
      [-0.397, 0.055, -40, 9, 0.111, 0.36, -0.1, 1],
      [-0.585, -0.329, -25, 11, 0.12, 0.69, 0.06, 2],
    ]
    for (const [i, [rx, ry, z, l, tilt, yaw, bank, model]] of near.entries()) {
      const sway = Math.sin(t * 0.161 + i * 0.86)
      const k = compact && i === 0 ? 0.8 : 1
      const mount = -z * (compact && i === 0 ? 0.102 : i === 0 ? (rx * h) / 1.72 : rx)
      const vertical = -z * (compact && i === 0 ? -0.116 : ry)
      pos.set(mount - 0.57 * sway, vertical + 0.126 * sway + 0.09 * Math.sin(t * 0.338), z - 0.79 * sway)
      const q = rot(tilt, yaw, bank + 0.023 * Math.sin(t * 0.311 + i))
      const length = k * l * (i === 0 && !compact ? clamp(h / 1.65, 0.77, 1.3) : 1)
      this.ships.place(model, pos, q, length, 1.01 + 0.09 * Math.sin(t * 6 + i), 0, true)
    }
    const focus = V(
      compact ? 0.522 : h * 1.18 + (1 - a) * 0.38 + 0.073 * Math.sin(t * 0.216),
      compact ? 0.617 : 0.725 + 0.033 * Math.sin(t * 0.267),
      -6,
    )
    const dir = unit(0.87, 0.358 + 0.047 * Math.sin(t * 0.239), -0.38 + 0.12 * Math.sin(t * 0.163))
    const len = compact ? h * 2.3 : 1.99 * (1 + 0.057 * Math.sin(t * 0.206))
    this.probe.set(focus, dir, len)
    const point = V()
      .copy(focus)
      .addScaledVector(dir, -0.34 * len)
      .addScaledVector(unit(-0.46, 0.62, 0.68), len * 0.247)
    light.light(point, len * 0.15, SILK, 1.3)
    light.light(point, len * 0.54, SKY, 0.56, 3)
    this.end()
  }
}
