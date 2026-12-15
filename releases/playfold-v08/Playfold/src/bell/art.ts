import type { Actor, Theme } from './rules.ts'
export const files = [
  'bellsun',
  'belldusk',
  'bellnight',
  'bellwhale',
  'bellplum',
  'bellbridge',
  'bellportrait',
  'bellposes',
  'bellrun',
  'bellwarden',
  'bellwposes',
  'bellwrun',
] as const
export type Media = (typeof files)[number]
export type Art = Record<Media, HTMLImageElement>
declare global {
  interface Window {
    __BELL__?: Partial<Record<Media, string>>
    __BELL_SCRIPT__?: string
    __BELL_SOURCE__?: string
  }
}
export const asset = (id: Media) =>
  window.__BELL__?.[id] ||
  (window as Window & { __ART__?: Record<string, string> }).__ART__?.[id] ||
  './assets/' + id + '.webp'
export const sky = (theme: Theme) =>
  (({ dawn: 'bellsun', dusk: 'belldusk', lunar: 'bellnight' }) as const)[theme]
export const portrait = (actor: Actor) => (actor === 'warden' ? 'bellwarden' : 'bellportrait')
const decoded: Partial<Record<Media, Promise<HTMLImageElement>>> = {}
let cache: Promise<Art> | undefined
export function loadArt() {
  return (cache ??= prepare().catch(e => {
    cache = undefined
    throw e
  }))
}
async function prepare() {
  const art = {} as Art
  await Promise.all(
    files.map(async k => {
      decoded[k] ??= new Promise<HTMLImageElement>((ok, fail) => {
        const im = new Image()
        im.onload = () => ok(im)
        im.onerror = () => {
          delete decoded[k]
          fail(new Error('无法加载素材 ' + k + '，请检查本地资源后重试。'))
        }
        im.src = asset(k)
      })
      art[k] = await decoded[k]
    }),
  )
  return art
}
export async function embedAssets() {
  const items = await Promise.all(
    files.map(async k => {
      const url = asset(k)
      if (url.startsWith('data:image/webp;base64,')) return [k, url] as const
      const res = await fetch(url)
      if (!res.ok) throw new Error('缺少 ' + k)
      const data = await res.blob()
      const value = await new Promise<string>((resolve, reject) => {
        const f = new FileReader()
        f.onload = () => resolve(String(f.result))
        f.onerror = () => reject(new Error('图片读取失败'))
        f.readAsDataURL(data)
      })
      return [k, value] as const
    }),
  )
  return Object.fromEntries(items)
}
