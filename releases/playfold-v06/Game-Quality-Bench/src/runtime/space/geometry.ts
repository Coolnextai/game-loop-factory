import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
export type RGB = number | string
const flat = new T.BoxGeometry()
const round = new T.CylinderGeometry(1, 1, 1, 12)
const temp = new T.Object3D()
const color = new T.Color()
// Merge non-moving pieces once. Tint is stored per vertex, so a whole station shares a draw call.
export class Parts {
  chunks: T.BufferGeometry[] = []
  add(
    src: T.BufferGeometry,
    tint: RGB,
    x: number,
    y: number,
    z: number,
    w = 1,
    h = 1,
    d = 1,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const geo = src.index ? src.toNonIndexed() : src.clone()
    temp.position.set(x, y, z)
    temp.rotation.set(rx, ry, rz)
    temp.scale.set(w, h, d)
    temp.updateMatrix()
    geo.applyMatrix4(temp.matrix)
    color.set(tint)
    const n = geo.attributes.position.count,
      c = new Float32Array(3 * n)
    for (let i = 0; i < n; i++) color.toArray(c, 3 * i)
    geo.setAttribute('color', new T.BufferAttribute(c, 3))
    this.chunks.push(geo)
  }
  box(tint: RGB, x: number, y: number, z: number, w: number, h: number, d: number, rx = 0, ry = 0, rz = 0) {
    this.add(flat, tint, x, y, z, w, h, d, rx, ry, rz)
  }
  bevel(tint: RGB, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.012) {
    const source = new RoundedBoxGeometry(w, h, d, 1, r)
    this.add(source, tint, x, y, z)
    source.dispose()
  }
  ring(
    tint: RGB,
    x: number,
    y: number,
    z: number,
    r: number,
    tube: number,
    arc = Math.PI * 2,
    roll = 0,
    seg = 48,
  ) {
    const source = new T.TorusGeometry(r, tube, 6, seg, arc)
    this.add(source, tint, x, y, z, 1, 1, 1, 0, 0, roll)
    source.dispose()
  }
  tube(tint: RGB, x: number, y: number, z: number, r: number, h: number, rx = 0, rz = 0) {
    this.add(round, tint, x, y, z, r, h, r, rx, 0, rz)
  }
  build<M extends T.Material>(material: M) {
    const geometry = mergeGeometries(this.chunks, false)!
    this.chunks.forEach(c => c.dispose())
    this.chunks = []
    return new T.Mesh(geometry, material)
  }
}
export function makeTexture(image: HTMLImageElement, srgb: boolean, flip = true) {
  const t = new T.Texture(image)
  t.flipY = flip
  t.needsUpdate = true
  if (srgb) t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}
export function radial(kind: 'glow' | 'shadow' | 'spark') {
  const canvas = document.createElement('canvas')
  const l = 128
  canvas.width = canvas.height = l
  const ctx = canvas.getContext('2d')!,
    gr = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  const list =
    kind === 'shadow'
      ? [
          [0, 0.92],
          [0.35, 0.74],
          [0.7, 0.32],
          [1, 0],
        ]
      : kind === 'glow'
        ? [
            [0, 1],
            [0.06, 0.84],
            [0.18, 0.44],
            [0.5, 0.13],
            [1, 0],
          ]
        : [
            [0, 1],
            [0.34, 0.9],
            [1, 0],
          ]
  for (const [n, v] of list) gr.addColorStop(n, 'rgba(255,255,255,' + v + ')')
  ctx.fillStyle = gr
  ctx.fillRect(0, 0, l, l)
  return new T.CanvasTexture(canvas)
}
export const metal = () =>
  new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.22 })
export const lit = () => new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
export function glow(tex: T.Texture, color: RGB, w: number, h: number, opacity = 1) {
  const s = new T.Sprite(
    new T.SpriteMaterial({
      map: tex,
      color,
      opacity,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
      fog: false,
    }),
  )
  s.scale.set(w, h, 1)
  return s
}
