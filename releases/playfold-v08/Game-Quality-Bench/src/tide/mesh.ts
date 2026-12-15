import { Matrix4, Vector3, Quaternion } from 'three'

// Static geometry only. No loader, scripts, remote buffers, decoders or external texture requests.
export type Geometry = { vertices: Float32Array; indices: Uint32Array; colors: number[] }
export const maxFaces = 12000
const invalid = (): never => {
  throw Error('需要内嵌几何数据的静态 GLB 2.0 三角网格，最多 12,000 个三角面。')
}
const int = (x: unknown, max = 1 << 26): x is number =>
  typeof x === 'number' && Number.isSafeInteger(x) && x >= 0 && x <= max
const vec = (x: unknown, n: number): x is number[] =>
  Array.isArray(x) && x.length === n && x.every(i => Number.isFinite(i) && Math.abs(i) < 1e9)

export function readMesh(bytes: Uint8Array): Geometry {
  if (bytes.byteLength < 48 || bytes.byteLength > 4200000) return invalid()
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u = (i: number) => data.getUint32(i, true)
  if (u(0) !== 0x46546c67 || u(4) !== 2 || u(8) !== bytes.length || u(16) !== 0x4e4f534a) return invalid()
  const bin = 20 + u(12)
  if (
    bin + 8 > bytes.length ||
    bin > 480020 ||
    u(bin + 4) !== 0x004e4942 ||
    bin + 8 + u(bin) !== bytes.length
  )
    return invalid()
  const doc = JSON.parse(new TextDecoder().decode(bytes.subarray(20, bin)))
  if (
    doc?.asset?.version !== '2.0' ||
    doc.buffers?.length !== 1 ||
    doc.buffers[0]?.uri !== undefined ||
    !int(doc.buffers[0]?.byteLength, u(bin)) ||
    doc.extensionsRequired?.length ||
    doc.skins?.length ||
    doc.animations?.length ||
    !Array.isArray(doc.meshes) ||
    doc.meshes.length > 128 ||
    !Array.isArray(doc.nodes) ||
    doc.nodes.length > 256 ||
    !Array.isArray(doc.accessors) ||
    !Array.isArray(doc.bufferViews) ||
    doc.images?.some((im: { uri?: string }) => im.uri !== undefined)
  )
    return invalid()
  const result: number[] = [],
    faces: number[] = [],
    colors: number[] = []
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity]
  function access(id: number, position: boolean) {
    if (!int(id)) return invalid()
    const ac = doc.accessors[id]
    if (!ac || !int(ac.bufferView) || ac.sparse || !int(ac.count, maxFaces * 3) || !ac.count) return invalid()
    const b = doc.bufferViews[ac.bufferView]
    if (!b || b.buffer !== 0 || !int(b.byteLength) || !int(b.byteOffset ?? 0) || !int(ac.byteOffset ?? 0))
      return invalid()
    const bytesPer = position ? 12 : ac.componentType === 5121 ? 1 : ac.componentType === 5123 ? 2 : 4
    if (
      position
        ? ac.componentType !== 5126 || ac.type !== 'VEC3'
        : ac.type !== 'SCALAR' || ![5121, 5123, 5125].includes(ac.componentType)
    )
      return invalid()
    const step = b.byteStride ?? bytesPer,
      offset = ac.byteOffset ?? 0
    if (
      !int(step, 252) ||
      step < bytesPer ||
      offset + (ac.count - 1) * step + bytesPer > b.byteLength ||
      (b.byteOffset ?? 0) + b.byteLength > doc.buffers[0].byteLength
    )
      return invalid()
    const first = bin + 8 + (b.byteOffset ?? 0) + offset
    return { n: ac.count as number, byte: (i: number) => first + i * step, size: bytesPer }
  }
  const visited = new Set<number>()
  function visit(id: number, parent: Matrix4, depth = 0) {
    if (depth > 48 || visited.has(id) || !int(id, 255)) return invalid()
    visited.add(id)
    const node = doc.nodes[id]
    if (!node) return invalid()
    const local = new Matrix4()
    if (node.matrix) {
      if (!vec(node.matrix, 16)) return invalid()
      local.fromArray(node.matrix)
    } else {
      const t = node.translation ?? [0, 0, 0],
        q = node.rotation ?? [0, 0, 0, 1],
        s = node.scale ?? [1, 1, 1]
      if (!vec(t, 3) || !vec(q, 4) || !vec(s, 3)) return invalid()
      local.compose(
        new Vector3().fromArray(t),
        new Quaternion().fromArray(q).normalize(),
        new Vector3().fromArray(s),
      )
    }
    const world = new Matrix4().multiplyMatrices(parent, local)
    if (node.mesh !== undefined) {
      if (!int(node.mesh)) return invalid()
      const primitives = doc.meshes[node.mesh]?.primitives
      if (!Array.isArray(primitives) || primitives.length > 64) return invalid()
      for (const part of primitives) {
        if ((part.mode ?? 4) !== 4 || part.targets?.length || part.extensions?.KHR_draco_mesh_compression)
          return invalid()
        const p = access(part.attributes?.POSITION, true),
          idx = part.indices === undefined ? null : access(part.indices, false)
        const count = idx?.n ?? p.n
        if (count % 3 || count + faces.length > 3 * maxFaces || p.n + result.length / 3 > 3 * maxFaces)
          return invalid()
        const start = result.length / 3
        const tint = doc.materials?.[part.material]?.pbrMetallicRoughness?.baseColorFactor
        const color = vec(tint, 4)
          ? tint.slice(0, 3).map(a => Math.round(255 * Math.pow(Math.min(1, Math.max(0, a)), 0.45)))
          : [105, 189, 218]
        for (let i = 0; i < p.n; i++) {
          const k = p.byte(i)
          const v = new Vector3(
            data.getFloat32(k, true),
            data.getFloat32(k + 4, true),
            data.getFloat32(k + 8, true),
          )
            .applyMatrix4(world)
            .toArray()
          for (let a = 0; a < 3; a++) {
            if (!Number.isFinite(v[a]) || Math.abs(v[a]) > 1e9) return invalid()
            min[a] = Math.min(min[a], v[a])
            max[a] = Math.max(max[a], v[a])
            result.push(v[a])
          }
        }
        for (let i = 0; i < count; i++) {
          const k = idx?.byte(i) ?? 0,
            n = !idx ? i : idx.size === 1 ? data.getUint8(k) : idx.size === 2 ? data.getUint16(k, true) : u(k)
          if (n >= p.n) return invalid()
          faces.push(start + n)
          if (i % 3 === 0) colors.push(...color)
        }
      }
    }
    for (const child of node.children || []) visit(child, world, depth + 1)
  }
  const roots = doc.scenes?.[doc.scene ?? 0]?.nodes
  if (!Array.isArray(roots) || !roots.length) return invalid()
  for (const n of roots) visit(n, new Matrix4())
  const extent = Math.max(...max.map((v, i) => v - min[i]))
  if (!faces.length || !Number.isFinite(extent) || extent <= 1e-8) return invalid()
  const vertices = Float32Array.from(result, (x, i) => (x - (min[i % 3] + max[i % 3]) / 2) / extent)
  return { vertices, indices: Uint32Array.from(faces), colors }
}

// A compact offline lathe generates the same portable mesh format as an external provider.
export function localMesh(shape: 'beacon' | 'prism', seed: number) {
  const rings =
    shape === 'beacon'
      ? [
          [0.001, -0.55],
          [0.42, -0.37],
          [0.24, -0.32],
          [0.29, 0.14],
          [0.46, 0.16],
          [0.2, 0.32],
          [0.11, 0.34],
          [0, 0.55],
        ]
      : [
          [0, -0.68],
          [0.31, -0.12],
          [0.26, 0.29],
          [0, 0.68],
        ]
  const segments = shape === 'beacon' ? 8 + (seed % 5) : 5 + (seed % 4)
  const vertices: number[] = [],
    indices: number[] = []
  for (let i = 0; i < rings.length; i++)
    for (let j = 0; j < segments; j++) {
      const [r, y] = rings[i]
      const a = (j * Math.PI * 2) / segments + ((i + seed) % 3) * 0.12
      vertices.push(r * Math.cos(a), y, r * Math.sin(a))
      if (i) {
        const k = i * segments + j,
          n = i * segments + ((j + 1) % segments)
        indices.push(k - segments, k, n, n, n - segments, k - segments)
      }
    }
  const positions = new Float32Array(vertices)
  const faces = new Uint16Array(indices)
  const bytes = positions.byteLength + faces.byteLength
  const paint =
    shape === 'beacon'
      ? [0.96, 0.48, 0.096, 1]
      : [
          [0.1, 0.7, 0.96, 1],
          [0.46, 0.27, 0.98, 1],
          [0.17, 0.88, 0.62, 1],
        ][seed % 3]
  const dimensions = Array.from({ length: 3 }, (_, j) => Array.from(positions).filter((_, i) => i % 3 === j))
  const meta = {
    asset: { version: '2.0', generator: 'Playfold' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    materials: [
      { pbrMetallicRoughness: { baseColorFactor: paint, metallicFactor: 0.37, roughnessFactor: 0.38 } },
    ],
    buffers: [{ byteLength: bytes }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: faces.byteLength, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: positions.length / 3,
        type: 'VEC3',
        min: dimensions.map(x => Math.min(...x)),
        max: dimensions.map(x => Math.max(...x)),
      },
      { bufferView: 1, componentType: 5123, count: indices.length, type: 'SCALAR' },
    ],
  }
  const header = new TextEncoder().encode(JSON.stringify(meta)),
    aligned = Math.ceil(header.length / 4) * 4
  const body = Math.ceil(bytes / 4) * 4,
    out = new Uint8Array(28 + aligned + body)
  const view = new DataView(out.buffer)
  const u = (i: number, n: number) => view.setUint32(i, n, true)
  u(0, 0x46546c67)
  u(4, 2)
  u(8, out.length)
  u(12, aligned)
  u(16, 0x4e4f534a)
  out.fill(32, 20, 20 + aligned)
  out.set(header, 20)
  u(20 + aligned, body)
  u(24 + aligned, 0x004e4942)
  out.set(new Uint8Array(positions.buffer), 28 + aligned)
  out.set(new Uint8Array(faces.buffer), 28 + aligned + positions.byteLength)
  return out
}

export function renderMesh(c: CanvasRenderingContext2D, g: Geometry, angle: number, scale: number) {
  const v = g.vertices,
    index = g.indices,
    points = new Float32Array(v.length)
  const cs = Math.cos(angle),
    sn = Math.sin(angle)
  for (let i = 0; i < v.length; i += 3) {
    const z = v[i + 2] * cs - v[i] * sn
    points[i] = (v[i] * cs + v[i + 2] * sn) * scale
    points[i + 1] = (-v[i + 1] * 0.97 + z * 0.24) * scale
    points[i + 2] = (z * 0.97 + v[i + 1] * 0.24) * scale
  }
  const order = Array.from({ length: index.length / 3 }, (_, i) => i * 3)
  const depth = (k: number) =>
    points[index[k] * 3 + 2] + points[index[k + 1] * 3 + 2] + points[index[k + 2] * 3 + 2]
  order.sort((a, b) => depth(a) - depth(b))
  c.save()
  c.lineWidth = 0.65
  c.lineJoin = 'round'
  for (const k of order) {
    const a = index[k] * 3,
      b = index[k + 1] * 3,
      h = index[k + 2] * 3
    const ux = points[b] - points[a],
      uy = points[b + 1] - points[a + 1],
      uz = points[b + 2] - points[a + 2]
    const vx = points[h] - points[a],
      vy = points[h + 1] - points[a + 1],
      vz = points[h + 2] - points[a + 2]
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx
    const norm = Math.hypot(x, y, z)
    if (norm < 0.00001) continue
    const sun = Math.abs((-0.46 * x - 0.74 * y + 0.48 * z) / norm),
      edge = Math.pow(1 - Math.abs(z) / norm, 3)
    const rgb = (base: number) =>
      Math.min(255, Math.round(base * (0.41 + 0.74 * sun) + edge * 44 + Math.pow(sun, 17) * 65))
    c.fillStyle = c.strokeStyle =
      'rgb(' + rgb(g.colors[k]) + ',' + rgb(g.colors[k + 1]) + ',' + rgb(g.colors[k + 2]) + ')'
    c.beginPath()
    c.moveTo(points[a], points[a + 1])
    c.lineTo(points[b], points[b + 1])
    c.lineTo(points[h], points[h + 1])
    c.closePath()
    c.fill()
    c.stroke()
  }
  c.restore()
}
