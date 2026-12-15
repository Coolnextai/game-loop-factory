import * as T from 'three'
import { qualityEvent, renderMode } from './quality.ts'
import type { Game } from '../../core/play.ts'
import { clamp, rand, has } from '../../core/spec.ts'
import { relay, deckUnder, riding, railFrames } from '../../core/orbit.ts'
import { spaceBack, type Art } from '../art.ts'
import { pilot } from './pilot.ts'
import { skyway } from './expedition.ts'
import { station } from './station.ts'
import { radial, makeTexture } from './geometry.ts'

const profiles = {
  sky: {
    fog: 0x97bacc,
    sky: 0xc3e5fb,
    ground: 0x6889ab,
    key: 0xffdbab,
    rim: 0xfffff1,
    ambient: 1.75,
    exposure: 1.03,
    density: 0.0175,
  },
  sunset: {
    fog: 0x9a5640,
    sky: 0xcbbdce,
    ground: 0x615776,
    key: 0xff9447,
    rim: 0xffdcaa,
    ambient: 1.28,
    exposure: 1,
    density: 0.022,
  },
  moon: {
    fog: 0x536eb3,
    sky: 0x9eafff,
    ground: 0x473c70,
    key: 0xa1d5ff,
    rim: 0x88ffef,
    ambient: 1.24,
    exposure: 1.08,
    density: 0.019,
  },
}
export type Point = { x: number; y: number; z: number }
export type Projector = (x: number, h: number, y: number) => Point
export const frame = (g: Game, t: number) => {
  const { state: z } = g,
    o = z.orbit!
  const pace = clamp(Math.hypot(z.vx, z.vy) / 6.5, 0, 1)
  const dist = relay(g),
    sway = Math.sin(o.steps * 2) * 0.036 * pace
  const near = g.region!.areas[z.stage]
  const drift = near ? clamp((near.main - z.x) * 0.32, -1, 1) : 0
  const arc = riding(g) ? Math.sin((Math.PI * (z.t - o.railAt)) / railFrames) : 0
  const flight = Math.sin(Math.PI * clamp(z.dash / 15, 0, 1)) + arc * 0.99
  const shake = clamp(1 - (z.t - o.damagedAt) / 22, 0, 1)
  const speed = clamp((t - o.dodgeAt) / 22, 0, 1)
  const x = z.x + 1.22 + drift * 0.28 + sway + Math.sin(t * 34) * shake * 0.081
  const y =
    2.224 +
    arc * 1.55 +
    Math.max(o.h, -0.6) * (0.658 + 0.242 * arc) +
    0.031 * pace * Math.cos(o.steps * 4.08) +
    0.035 * Math.sin(t * 0.022)
  const fov = 51.6 + flight * 6.5 + (1 - speed) * 3
  const off = 4.15 + flight * 0.432
  const pitch =
    0.145 + 0.08 * arc + clamp(o.h, 0, 2) * 0.061 + clamp((8 - dist.distance) / 8, 0, 1) * 0.05 + pace * 0.061
  const yaw = 0.034 - drift * 0.073
  if (g.spec.mission === 'flight')
    return {
      x: z.x * 0.93 + 0.66,
      y: o.h + 2.53 + Math.sin(t * 0.047) * 0.045,
      z: -z.y + 4.74,
      pitch: 0.105 - o.dh * 0.006,
      yaw: z.vx * 0.004,
      fov: 57 + flight * 6,
    }
  if (g.spec.mission === 'escape')
    return {
      x: z.x + 0.32 + sway * 0.41,
      y: 3.58 + Math.max(o.h, -0.6) * 0.68,
      z: -z.y + 5.6,
      pitch: 0.275 + pace * 0.042,
      yaw: drift * -0.048,
      fov: 59 + flight * 5,
    }
  return { x, y, z: -z.y + off, pitch, yaw, fov }
}
export function cameraFor(g: Game, t: number, camera = new T.PerspectiveCamera(52, 16 / 9, 0.067, 260)) {
  const p = frame(g, t)
  camera.fov = p.fov
  camera.position.set(p.x, p.y, p.z)
  camera.rotation.order = 'YXZ'
  camera.rotation.set(-p.pitch, p.yaw, 0)
  camera.updateMatrixWorld()
  camera.updateProjectionMatrix()
  return camera
}
export function project(camera: T.PerspectiveCamera): Projector {
  const pos = new T.Vector3()
  return (x, h, y) => {
    pos.set(x, h, -y).project(camera)
    return { x: (pos.x + 1) * 480, y: (1 - pos.y) * 270, z: pos.z }
  }
}
function flurries(tex: T.Texture) {
  const n = 850,
    values = new Float32Array(n * 3)
  const rng = rand(2178)
  for (let i = 0; i < n; i++) {
    values[i * 3] = rng() * 45 - 22.5
    values[i * 3 + 1] = rng() * 17 - 6
    values[i * 3 + 2] = rng() * 56 - 49
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(values.slice(), 3))
  const mat = new T.PointsMaterial({
    size: 0.044,
    color: 0xffffff,
    map: tex,
    transparent: true,
    opacity: 0.73,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  const points = new T.Points(geometry, mat)
  points.frustumCulled = false
  return {
    points,
    step(g: Game, t: number) {
      points.position.z = -g.state.y
      const p = geometry.attributes.position
      for (let i = 0; i < n; i++) {
        const speed = 0.016 + (0.012 * (i % 7)) / 7
        const x = ((values[i * 3] + 22.5 + t * speed) % 45) - 22.5
        const fy = ((((values[i * 3 + 1] + 23 - t * speed * 0.68) % 17) + 17) % 17) - 6
        const y = g.spec.theme === 'sunset' ? 6 - fy : fy
        p.setXYZ(i, x, y, ((((values[i * 3 + 2] + 49 + g.state.y + t * speed * 0.31) % 56) + 56) % 56) - 49)
      }
      mat.color.set(g.spec.theme === 'sunset' ? 0xffa049 : 0xf2fcff)
      mat.size = g.spec.theme === 'sunset' ? 0.061 : 0.04
      p.needsUpdate = true
    },
  }
}
function releaseTerrain(level: ReturnType<typeof station>) {
  const materials = new Set<T.Material>()
  level.terrain.traverse(o => {
    if (o instanceof T.Mesh) o.geometry.dispose()
    if (o instanceof T.Mesh || o instanceof T.Sprite) materials.add(o.material)
  })
  for (const m of materials) m.dispose()
  level.map.dispose()
  level.hull.dispose()
}
function makeWorld(im: HTMLImageElement, gl: WebGL2RenderingContext) {
  const renderer = new T.WebGLRenderer({
    canvas: gl.canvas as HTMLCanvasElement,
    context: gl,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(52, 16 / 9, 0.067, 260)
  const fog = (scene.fog = new T.FogExp2(0x98b8ca, 0.017))
  const env = new T.HemisphereLight(0xc1e7ff, 0x7391aa, 1.64)
  const sun = new T.DirectionalLight(0xfff0cf, 3.26)
  const rim = new T.DirectionalLight(0xf1e7d7, 1.08)
  const bounce = new T.DirectionalLight(0xd0ebff, 0.72)
  bounce.position.set(-1, 2, 3)
  rim.position.set(6, 3, -3)
  scene.add(env, sun, sun.target, rim, bounce)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { near: 0.4, far: 58, left: -10.4, right: 10.4, bottom: -9.8, top: 9.8 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.015
  sun.shadow.bias = -0.00029
  const light = radial('glow')
  const player = pilot(im, light)
  const shadow = new T.Mesh(
    new T.PlaneGeometry(1.65, 1.36),
    new T.MeshBasicMaterial({
      color: 0x041526,
      map: radial('shadow'),
      depthWrite: false,
      opacity: 0.75,
      transparent: true,
    }),
  )
  shadow.rotation.x = -Math.PI / 2
  const snow = flurries(radial('spark'))
  scene.add(player.pivot, shadow, snow.points)
  const levels = new Map<string, ReturnType<typeof station>>()
  const skies = new Map<HTMLImageElement, T.Texture>()
  let current: ReturnType<typeof station> | undefined
  let w = 0,
    h = 0
  return {
    render(c: CanvasRenderingContext2D, g: Game, art: Art, t: number, res: number) {
      const { spec: s, state: z } = g,
        o = z.orbit!
      const targetW = Math.max(144, Math.round(res / 16) * 16),
        targetH = (targetW * 9) / 16
      if (w !== targetW || h !== targetH) {
        w = targetW
        h = targetH
        renderer.setSize(w, h, false)
      }
      const image = art[spaceBack(s)]
      if (!skies.has(image)) {
        if (skies.size >= 5) {
          const [old, tex] = skies.entries().next().value!
          tex.dispose()
          skies.delete(old)
        }
        skies.set(image, makeTexture(image, true))
      }
      const p = profiles[s.theme]
      const back = skies.get(image)!
      cameraFor(g, t, camera)
      const pitch = -camera.rotation.x,
        yaw = camera.rotation.y
      back.repeat.set(s.art ? 0.93 : 0.938, s.art ? 1 : 1.244)
      back.wrapT = T.MirroredRepeatWrapping
      back.offset.set(
        clamp(0.03 - yaw * 0.22 + z.x * 0.001, 0, 0.06),
        1 - back.repeat.y - Math.max(0, (pitch - 0.145) * 0.81),
      )
      scene.background = back
      env.color.set(p.sky)
      env.groundColor.set(p.ground)
      env.intensity = p.ambient
      sun.color.set(p.key)
      sun.intensity = s.theme === 'moon' ? 1.92 : 3.22
      sun.position.set(z.x - 10.5, 10.1, -z.y - 18)
      sun.target.position.set(z.x, 0, -z.y - 3.75)
      rim.color.set(p.rim)
      renderer.toneMappingExposure = p.exposure
      fog.color.set(p.fog)
      fog.density = p.density
      const key = [
        s.theme,
        s.mission,
        s.seed,
        g.seed,
        s.difficulty,
        s.length,
        s.yieldPct,
        has(s, 'rail'),
        JSON.stringify(s.layout),
      ].join('/')
      let track = levels.get(key)
      if (!track) {
        track = (s.mission === 'flight' ? skyway : station)(g, art.deck, art.hull, light)
        if (levels.size >= 3) {
          const [name, old] = levels.entries().next().value!
          scene.remove(old.terrain)
          releaseTerrain(old)
          levels.delete(name)
        }
        levels.set(key, track)
      }
      if (track !== current) {
        if (current) scene.remove(current.terrain)
        current = track
        scene.add(track.terrain)
      }
      track.pose(g, t)
      player.pose(g, t)
      shadow.visible = !!deckUnder(g)
      shadow.position.set(z.x, 0.048, -z.y)
      shadow.material.opacity = 0.81 / (1 + Math.max(0, o.h) * 2.12)
      snow.step(g, t)
      renderer.shadowMap.enabled = w >= 640 && renderMode !== 'smooth'
      renderer.render(scene, camera)
      c.drawImage(renderer.domElement, 0, 0, 960, 540)
      return project(camera)
    },
  }
}
let world: ReturnType<typeof makeWorld> | undefined
let failed = false
export function renderWorld(c: CanvasRenderingContext2D, g: Game, art: Art, t: number, res: number) {
  if (failed) return
  try {
    if (!world) {
      const canvas = document.createElement('canvas')
      const gl = canvas.getContext('webgl2', {
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      })
      if (!gl) {
        failed = true
        return
      }
      canvas.addEventListener('webglcontextlost', e => {
        e.preventDefault()
        failed = true
        // An old driver handle must never be deleted through a restored context. The deterministic
        // game state is separate from the renderer and survives a completely new scene and canvas.
        world = undefined
        e.stopImmediatePropagation()
        requestAnimationFrame(() => window.dispatchEvent(new Event(qualityEvent)))
      })
      canvas.addEventListener(
        'webglcontextrestored',
        e => {
          e.stopImmediatePropagation()
          failed = false
          requestAnimationFrame(() => window.dispatchEvent(new Event(qualityEvent)))
        },
        { once: true },
      )
      world = makeWorld(art.suit, gl)
    }
    return world.render(c, g, art, t, res)
  } catch (error) {
    failed = true
    console.warn('实时三维渲染不可用，已切换兼容画面。', error)
  }
}
