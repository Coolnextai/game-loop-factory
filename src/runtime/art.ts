import { loadSuit } from './space/asset.ts'
import type { Spec } from '../core/spec.ts'
export type Art = Record<string, HTMLImageElement>
export type Library = Record<string, string>
declare global {
  interface Window {
    __ART__?: Library
    __PLAYFOLD__?: boolean
    __GAME_SCRIPT__?: string
    __SOURCE__?: string
  }
}
const pool = new Map<string, { url: string; image: HTMLImageElement; task: Promise<HTMLImageElement> }>()
export const standard = [
  'sky',
  'sunset',
  'moon',
  'tree',
  'grass',
  'dawn',
  'eclipse',
  'aurora',
  'suit',
  'deck',
  'hull',
  'pilot',
  'odyssey',
]
export const spaceBack = (s: Spec) => s.art || { sky: 'dawn', sunset: 'eclipse', moon: 'aurora' }[s.theme]
export const assetPath = (id: string) => id + (id === 'suit' ? '.glb' : '.webp')
export const assetMime = (id: string) => (id === 'suit' ? 'model/gltf-binary' : 'image/webp')
export const urlFor = (id: string, custom: Library = {}) =>
  standard.includes(id) ? (window.__ART__?.[id] ?? './assets/' + assetPath(id)) : custom[id]
export function preload(id: string, custom: Library = {}) {
  const url = urlFor(id, custom),
    it = pool.get(id)
  if (it?.url === url && it) return it.task
  const im = new Image()
  const task =
    id === 'suit'
      ? loadSuit(url, im).catch(e => {
          pool.delete(id)
          throw e
        })
      : new Promise<HTMLImageElement>((ok, bad) => {
          im.onload = () => ok(im)
          im.onerror = () => {
            pool.delete(id)
            bad(new Error('素材载入失败，请重新导入或切换场景。'))
          }
          im.src = url
        })
  pool.set(id, { url, image: im, task })
  return task
}
export function assetIds(s: Spec) {
  if (s.kind === 'space') return [spaceBack(s), 'suit', 'deck', 'hull', 'pilot']
  return [s.art || s.theme, ...(s.kind === 'rally' ? [] : ['tree', 'grass'])]
}
export async function loadArt(s: Spec, custom: Library = {}) {
  const a: Art = {}
  await Promise.all(
    assetIds(s).map(async id => {
      a[id] = await preload(id, custom)
    }),
  )
  return a
}
export function freeArt(ids: string[]) {
  for (const k of pool.keys()) if (!standard.includes(k) && !ids.includes(k)) pool.delete(k)
}
export function read(file: Blob) {
  return new Promise<string>((ok, bad) => {
    const reader = new FileReader()
    reader.onload = () => ok(reader.result as string)
    reader.onerror = () => bad(new Error('读取文件失败'))
    reader.readAsDataURL(file)
  })
}
export async function resizeArt(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024)
    throw new Error('请选择 12 MB 以内的 PNG、JPEG 或 WebP 图片')
  const im = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  const w = Math.min(1920, im.width)
  canvas.width = w
  canvas.height = Math.round((w * 9) / 16)
  const c = canvas.getContext('2d')!
  const scale = Math.max(w / im.width, canvas.height / im.height)
  c.drawImage(
    im,
    (w - im.width * scale) / 2,
    (canvas.height - im.height * scale) / 2,
    im.width * scale,
    im.height * scale,
  )
  im.close()
  return canvas.toDataURL('image/webp', 0.85)
}
export async function embedArt(specs: Spec[], custom: Library, extra: string[] = []) {
  const assets: Library = {}
  const ordered = [...new Set([...specs.flatMap(assetIds), ...extra])]
  await Promise.all(
    ordered.map(async id => {
      const url = urlFor(id, custom)
      if (!url) throw new Error('缺少素材 ' + id)
      if (url.startsWith('data:')) assets[id] = url
      else {
        const res = await fetch(url)
        if (!res.ok) throw new Error('读取媒体失败')
        assets[id] = await read(await res.blob())
      }
    }),
  )
  // Keep key order identical to scripts/rebuild.mjs even if local fetches finish out of order.
  return Object.fromEntries(ordered.map(id => [id, assets[id]]))
}
