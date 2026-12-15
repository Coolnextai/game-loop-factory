import * as THREE from 'three'
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
export const clamp = (a, l = 0, h = 1) => Math.min(h, Math.max(l, a))
export const mix = (a, b, x) => a + (b - a) * x
export function smooth(a, b, t) {
  const x = clamp((t - a) / (b - a))
  return x * x * (3 - 2 * x)
}
export function noise(seed) {
  let v = seed >>> 0
  return () => {
    v = (Math.imul(v, 1664525) + 1013904223) >>> 0
    return v / 4294967296
  }
}
export const pi = Math.PI,
  tau = pi * 2
export const unit = (x, y, z) => V(x, y, z).normalize()
export const back = V(0, 0, 1)
export const up = V(0, 1, 0)
export const axisX = V(1, 0, 0)
export const lightDir = unit(-0.6, 0.73, 0.27)
export const spriteVertex = `
 vec4 mv = modelViewMatrix * vec4(position,1.);
 vec4 at = projectionMatrix * mv;
 gl_Position = at;
`
export const shader = (vertexShader, fragmentShader, uniforms = {}, extra = {}) =>
  new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    ...extra,
  })
export const addBlend = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }
export function addMesh(scene, geom, mat, priority = 0) {
  const m = new THREE.Mesh(geom, mat)
  m.frustumCulled = false
  m.renderOrder = priority
  scene.add(m)
  return m
}
export function put(scene, obj, priority = 0) {
  obj.frustumCulled = false
  obj.renderOrder = priority
  scene.add(obj)
  return obj
}
export const scalar = value => ({ value })
export const vel = (o, a, b, t) => o.copy(a).lerp(b, t)
