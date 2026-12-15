import { pictureInfo } from './picture.ts'
import { readMesh, renderMesh, type Geometry } from './mesh.ts'
import { readClip, type MotionClip, type ParticleClip } from './clips.ts'
import { waveInfo, type AudioKind } from './wave.ts'
export const mediaKinds = ['scene', 'prop', 'motion', 'fx', 'music', 'sfx', 'voice'] as const
export type Medium = (typeof mediaKinds)[number]
export type Tool = { id: string; label: string; kind: Medium; remote: boolean }
export type Materials = Partial<Record<Medium, string>>
export type FileAsset = { id: string; kind: Medium; model: string; data: string }
export const slots: Record<Medium, string> = {
  scene: '2D 场景',
  prop: '3D 道具',
  motion: '动作',
  fx: '特效',
  music: '配乐',
  sfx: '音效',
  voice: '对白配音',
}
export const assetExt: Record<Medium, string> = {
  scene: '.jpg',
  prop: '.glb',
  motion: '.motion.json',
  fx: '.fx.json',
  music: '.wav',
  sfx: '.wav',
  voice: '.wav',
}
export const assetMime: Record<Medium, string> = {
  scene: 'image/jpeg',
  prop: 'model/gltf-binary',
  motion: 'application/json',
  fx: 'application/json',
  music: 'audio/wav',
  sfx: 'audio/wav',
  voice: 'audio/wav',
}
export const isAudio = (k: Medium): k is AudioKind => k === 'sfx' || k === 'music' || k === 'voice'
export const customVisual = (m?: Materials) => !!(m?.scene || m?.prop || m?.motion || m?.fx)
export function materialKeys(m?: Materials) {
  return mediaKinds.filter(k => !!m?.[k])
}
export function mediaDelta(a?: Materials, b?: Materials) {
  return mediaKinds.filter(k => a?.[k] !== b?.[k])
}
export const defaults: Tool[] = [
  { id: 'island', label: '云海图层 · 本地合成', kind: 'scene', remote: false },
  { id: 'orbit', label: '星轨天幕 · 本地绘制', kind: 'scene', remote: false },
  { id: 'beacon', label: '引航灯 · 本地建模', kind: 'prop', remote: false },
  { id: 'prism', label: '棱晶 · 本地建模', kind: 'prop', remote: false },
  { id: 'float', label: '轻盈 · 本地关键帧', kind: 'motion', remote: false },
  { id: 'surge', label: '疾行 · 本地关键帧', kind: 'motion', remote: false },
  { id: 'stars', label: '星屑 · 本地粒子', kind: 'fx', remote: false },
  { id: 'silk', label: '流光 · 本地拖尾', kind: 'fx', remote: false },
  { id: 'luna', label: '星弦 · 本地编曲', kind: 'music', remote: false },
  { id: 'pulse', label: '脉冲 · 本地编曲', kind: 'music', remote: false },
  { id: 'chime', label: '晶铃 · 本地合成', kind: 'sfx', remote: false },
  { id: 'sprite', label: '精灵语 · 本地拟声', kind: 'voice', remote: false },
  { id: 'bard', label: '旅人语 · 本地拟声', kind: 'voice', remote: false },
  { id: 'rush', label: '风啸 · 本地合成', kind: 'sfx', remote: false },
]
export function bytesOf(data: string) {
  const raw = atob(data),
    bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}
export function encodeBytes(bytes: Uint8Array) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 16384) s += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(s)
}
export function assetID(kind: Medium, data: string) {
  let a = 2166136261,
    b = 0x9e3779b9
  for (let i = 0; i < data.length; i++) {
    a = Math.imul(a ^ data.charCodeAt(i), 16777619)
    b = Math.imul(b ^ data.charCodeAt(data.length - i - 1), 0x85ebca6b)
  }
  return kind + '-' + (a >>> 0).toString(36) + '-' + (b >>> 0).toString(36)
}
export const validRef = (ref: string, k: Medium) =>
  typeof ref === 'string' &&
  ref.startsWith(k + '-') &&
  /^(?:scene|prop|motion|fx|music|sfx|voice)-[a-z0-9]{1,7}-[a-z0-9]{1,7}$/.test(ref)
export function checkMaterials(m: Materials) {
  if (
    !m ||
    typeof m !== 'object' ||
    Array.isArray(m) ||
    !Object.keys(m).length ||
    Object.entries(m).some(([k, id]) => !Object.hasOwn(slots, k) || !validRef(id, k as Medium))
  )
    throw Error('素材引用无效。')
}
const verified = new WeakMap<FileAsset, { id: string; data: string }>()
export function validateMedia(list: FileAsset[]) {
  if (!Array.isArray(list) || list.length > 32) throw Error('项目最多保留 32 个生成素材。')
  const known = new Set<string>()
  let total = 0
  for (const file of list) {
    if (
      !file ||
      !Object.hasOwn(slots, file.kind) ||
      typeof file.data !== 'string' ||
      file.data.length > 5600000 ||
      !validRef(file.id, file.kind) ||
      known.has(file.id) ||
      typeof file.model !== 'string' ||
      file.model.length > 64 ||
      !file.model.trim() ||
      Object.keys(file).length !== 4
    )
      throw Error('生成素材格式错误或重复。')
    total += file.data.length
    if (total > 12000000) throw Error('本项目素材已达 12 MB，请减小素材或缩短配乐后再试。')
    known.add(file.id)
    const cached = verified.get(file)
    if (cached?.id === file.id && cached.data === file.data) continue
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(file.data) || assetID(file.kind, file.data) !== file.id)
      throw Error('生成素材标识与内容不符。')
    const binary = bytesOf(file.data)
    if (file.kind === 'prop') readMesh(binary)
    else if (file.kind === 'motion' || file.kind === 'fx') readClip(file.kind, binary)
    else if (isAudio(file.kind)) {
      const meta = waveInfo(binary, file.kind)
      if (file.kind === 'voice' && meta.voice === undefined) throw Error('这段配音没有关联台词。')
    } else {
      const meta = pictureInfo(binary)
      if (meta?.mime !== 'image/jpeg' || meta.width !== 1280 || meta.height !== 720)
        throw Error('无效的合成图像。')
    }
    verified.set(file, { id: file.id, data: file.data })
  }
  return known
}
export const sourceOf = (file: FileAsset) => 'data:' + assetMime[file.kind] + ';base64,' + file.data
export function makeAsset(kind: Medium, model: string, data: string): FileAsset {
  const file = { kind, model, data, id: assetID(kind, data) }
  validateMedia([file])
  return file
}
type Entry = {
  file: FileAsset
  image?: HTMLImageElement
  geometry?: Geometry
  motion?: MotionClip
  fx?: ParticleClip
  pcm?: Uint8Array
  frames: Map<number, HTMLCanvasElement>
}
const library = new Map<string, Entry>()
let changed = 0
const listeners = new Set<() => void>()
const wake = () => {
  changed++
  listeners.forEach(fn => fn())
}
export const mediaRevision = () => changed
export function watchMedia(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export function installMedia(list: FileAsset[] = [], retainOthers = false) {
  validateMedia(list)
  const keep = new Set(list.map(x => x.id))
  if (!retainOthers) for (const id of library.keys()) if (!keep.has(id)) library.delete(id)
  const jobs: Promise<unknown>[] = []
  for (const file of list) {
    const cached = library.get(file.id)
    if (cached?.file.data === file.data) continue
    const entry: Entry = { file, frames: new Map() }
    if (file.kind === 'prop') entry.geometry = readMesh(bytesOf(file.data))
    else if (file.kind === 'motion') entry.motion = readClip('motion', bytesOf(file.data))
    else if (file.kind === 'fx') entry.fx = readClip('fx', bytesOf(file.data))
    else if (isAudio(file.kind)) entry.pcm = bytesOf(file.data)
    else {
      const im = new Image()
      im.src = sourceOf(file)
      jobs.push(
        im.decode().then(() => {
          entry.image = im
          wake()
        }),
      )
    }
    library.set(file.id, entry)
  }
  if (list.length) wake()
  return Promise.all(jobs)
}
export function assetsFor(...designs: { materials?: Materials }[]) {
  return Array.from(new Set(designs.flatMap(d => Object.values(d.materials || {})))).map(id => {
    const row = library.get(id)
    if (!row) throw Error('该版本的自定义资源尚未就绪。')
    return row.file
  })
}
export const motionFor = (m?: Materials) => (m?.motion ? library.get(m.motion)?.motion : undefined)
export const effectFor = (m?: Materials) => (m?.fx ? library.get(m.fx)?.fx : undefined)
export const waveFor = (id: string) => library.get(id)?.pcm
export function selectedSky(materials?: Materials) {
  return materials?.scene ? library.get(materials.scene)?.image : undefined
}
export function drawProp(
  c: CanvasRenderingContext2D,
  materials: Materials | undefined,
  t: number,
  x: number,
  y: number,
  size: number,
) {
  const it = materials?.prop ? library.get(materials.prop) : undefined
  if (!it?.geometry) return
  const phase = Math.floor(t / 7) % 24
  let frame = it.frames.get(phase)
  if (!frame) {
    frame = document.createElement('canvas')
    frame.width = frame.height = 192
    const ctx = frame.getContext('2d')
    if (!ctx) return
    ctx.translate(96, 96)
    renderMesh(ctx, it.geometry, (phase * Math.PI) / 12, 136)
    it.frames.set(phase, frame)
  }
  c.drawImage(frame, x - size / 2, y - size / 2 + Math.sin(t / 24) * 4, size, size)
}
