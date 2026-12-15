import { choreography, particles } from './choreograph.ts'
import { pictureInfo } from '../tide/picture.ts'
import type { Medium } from '../tide/media.ts'
import { voiceLine, bindVoice } from '../tide/voice.ts'
import type { Design } from '../tide/design.ts'
import { score, soundEffect, chatter } from './compose.ts'
import { api, served } from '../storage.ts'
import { uid } from '../canvas/flow.ts'
import { fetchArt } from '../tide/art.ts'
import { bytesOf, defaults, type FileAsset, type Tool, makeAsset, encodeBytes } from '../tide/media.ts'
import { localMesh } from '../tide/mesh.ts'

export async function catalog(signal: AbortSignal) {
  if (!served || window.__PLAYFOLD__) return defaults
  const extra: Tool[] = await api('content-models', 'GET', undefined, signal)
  return [...defaults, ...extra]
}
function seedOf(s: string) {
  let hash = 2166136261
  for (let i = 0; i < s.length; i++) hash = Math.imul(hash ^ s.charCodeAt(i), 16777619)
  return hash >>> 0
}
const width = 1280,
  height = 720
function cover(c: CanvasRenderingContext2D, im: HTMLImageElement) {
  const w = im.naturalWidth,
    h = im.naturalHeight
  if (!w || !h || w * h > 16777216) throw Error('场景尺寸过大或无法读取，请使用不超过 1600 万像素的图片。')
  const ratio = Math.max(width / w, height / h)
  c.drawImage(im, (width - w * ratio) / 2, (height - h * ratio) / 2, w * ratio, h * ratio)
}
async function panorama(c: CanvasRenderingContext2D, s: string, orbit: boolean) {
  const atlas = await fetchArt()
  const night = /晚间|夜|月|冷色|银蓝|星空|深蓝/.test(s)
  const warm = /枫|落日|红|暖色|秋|黄昏|夕|霞|橙/.test(s)
  let seed = seedOf(s)
  const rand = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  cover(c, warm ? atlas.belldusk : night || orbit ? atlas.bellnight : atlas.bellsun)
  if (orbit) {
    const x = 245 + rand() * 790,
      y = 160 + rand() * 120,
      r = 130 + rand() * 110
    const base = c.createLinearGradient(0, 0, 0, 690)
    base.addColorStop(0, warm ? '#180e34' : '#050d28')
    base.addColorStop(0.35, warm ? '#461442ce' : '#112252ca')
    base.addColorStop(0.86, warm ? '#e34e4011' : '#60acfd18')
    c.fillStyle = base
    c.fillRect(0, 0, width, height)
    const halo = c.createRadialGradient(x, y, r * 0.45, x, y, r * 1.72)
    halo.addColorStop(0, '#ecf7ffcf')
    halo.addColorStop(0.45, warm ? '#ff93649a' : '#84d0f68c')
    halo.addColorStop(1, '#76baff00')
    c.fillStyle = halo
    c.fillRect(0, 0, width, height)
    c.save()
    c.translate(x, y)
    c.rotate(-0.2 - rand() * 0.35)
    const rings = (from: number) => {
      for (let i = 0; i < 39; i++) {
        c.lineWidth = 1 + rand() * 2.5
        c.strokeStyle = warm ? '#ffeac292' : '#c4e4ff89'
        c.globalAlpha = rand() * 0.56
        const k = r * (1.43 + i * 0.015 + (i >= 30 ? 0.12 : 0))
        c.beginPath()
        c.ellipse(0, 0, k, k * 0.14, 0, from, from + Math.PI)
        c.stroke()
      }
      c.globalAlpha = 1
    }
    rings(Math.PI)
    c.save()
    c.beginPath()
    c.arc(0, 0, r, 0, Math.PI * 2)
    c.clip()
    const fill = c.createRadialGradient(-r * 0.64, -r * 0.7, r * 0.04, -r * 0.46, -r * 0.6, r * 1.6)
    fill.addColorStop(0, '#fffadb')
    fill.addColorStop(0.27, warm ? '#ffb388' : '#8addee')
    fill.addColorStop(0.57, warm ? '#c94c46' : '#4e76b5')
    fill.addColorStop(0.74, warm ? '#54234a' : '#2d417d')
    fill.addColorStop(1, '#0f1439')
    c.fillStyle = fill
    c.fillRect(-r, -r, 2 * r, 2 * r)
    for (let i = 0; i < 380; i++) {
      const k = rand() * r * 2 - r
      c.strokeStyle = i % 2 ? '#efebff' : '#1a2f56'
      c.lineWidth = rand() ** 3 * 12 + 0.65
      c.globalAlpha = 0.09 * rand()
      c.beginPath()
      c.moveTo(-r, k)
      c.bezierCurveTo(-r * 0.5, k + r * 0.3, r * 0.82, k + 0.13 * r, r, k - 15)
      c.stroke()
    }
    c.restore()
    rings(0)
    c.restore()
  }
  const depth = orbit ? 390 : 130
  for (let i = 0; i < depth; i++) {
    const x = rand() * width,
      y = rand() ** 0.78 * (orbit ? 540 : 670)
    const size = 0.34 + rand() ** 6 * 2
    c.globalAlpha = 0.28 + rand() * 0.66
    c.fillStyle = i % 3 ? '#ffffff' : warm ? '#ffe0a7' : '#8fefff'
    c.beginPath()
    c.arc(x, y, size, 0, 6.29)
    c.fill()
    if (i % 35 === 0) {
      c.fillRect(x - 7, y - 0.45, 14, 0.9)
      c.fillRect(x - 0.45, y - 6, 0.9, 12)
    }
  }
  c.globalAlpha = 1
  const shade = c.createLinearGradient(0, 0, 0, height)
  shade.addColorStop(0, '#0b143455')
  shade.addColorStop(0.44, '#251d4700')
  shade.addColorStop(1, '#10183ab8')
  c.fillStyle = shade
  c.fillRect(0, 0, width, height)
}
export async function generateFile(
  tool: Tool,
  text: string,
  signal: AbortSignal,
  design?: Design,
): Promise<FileAsset> {
  const prompt = text.trim()
  if (!prompt || prompt.length > 600) throw Error('请用 1 至 600 字描述素材。')
  signal.throwIfAborted()
  const line = tool.kind === 'voice' && design ? voiceLine(design) : undefined
  if (tool.kind === 'voice' && !line) throw Error('当前没有可配音的对白，请先添加支线、救援或工坊。')
  const service = tool.remote || tool.id.startsWith('system-')
  const result = service
    ? await api(
        'content',
        'POST',
        { request: uid(), id: tool.id, prompt, ...(line ? { script: line.text } : {}) },
        signal,
      )
    : undefined
  signal.throwIfAborted()
  if (service && (!result || result.kind !== tool.kind || typeof result.data !== 'string'))
    throw Error('模型返回的素材类型不匹配。')
  if (tool.kind === 'voice' && line) {
    const wave = result ? bytesOf(result.data) : chatter(line.text, prompt, tool.id === 'sprite')
    return makeAsset('voice', tool.label, encodeBytes(bindVoice(wave, line)))
  }
  if (tool.kind !== 'scene' && tool.kind !== 'prop') {
    if (result) return makeAsset(tool.kind, tool.label, result.data)
    const seed = seedOf(prompt)
    const binary =
      tool.kind === 'music'
        ? score(prompt, seed, tool.id === 'pulse')
        : tool.kind === 'sfx'
          ? soundEffect(prompt, seed, tool.id === 'chime')
          : new TextEncoder().encode(
              JSON.stringify(
                tool.kind === 'motion'
                  ? choreography(prompt, tool.id === 'surge', seed)
                  : particles(prompt, tool.id === 'silk', seed),
              ),
            )
    signal.throwIfAborted()
    return makeAsset(tool.kind, tool.label, encodeBytes(binary))
  }
  if (tool.kind === 'prop') {
    const data =
      result?.data ?? encodeBytes(localMesh(tool.id === 'beacon' ? 'beacon' : 'prism', seedOf(prompt)))
    return makeAsset('prop', tool.label, data)
  }
  return imageFile(tool.label, prompt, tool.id === 'orbit', signal, result)
}
async function imageFile(
  label: string,
  prompt: string,
  orbit: boolean,
  signal: AbortSignal,
  result?: { mime: string; data: string },
) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const c = canvas.getContext('2d', { alpha: false })
  if (!c) throw Error('浏览器不支持场景合成。')
  if (result) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(result.mime))
      throw Error('仅支持 PNG、JPEG 与 WebP。')
    const im = new Image()
    im.src = 'data:' + result.mime + ';base64,' + result.data
    try {
      await im.decode()
    } catch {
      throw Error('模型返回的场景无法解码，请检查图片格式。')
    }
    cover(c, im)
  } else await panorama(c, prompt, orbit)
  signal.throwIfAborted()
  return makeAsset('scene', label, canvas.toDataURL('image/jpeg', 0.88).split(',')[1])
}
export async function importAsset(kind: Medium, file: File, design: Design, signal: AbortSignal) {
  signal.throwIfAborted()
  const limit = kind === 'scene' ? 8400000 : kind === 'motion' || kind === 'fx' ? 4096 : 4200000
  if (!file.size || file.size > limit)
    throw Error('文件为空或超过上限（' + (limit === 4096 ? '4 KB' : limit / 1000000 + ' MB') + '）。')
  const raw = new Uint8Array(await file.arrayBuffer())
  signal.throwIfAborted()
  const label = '本地导入'
  if (kind === 'scene') {
    const info = pictureInfo(raw)
    if (!info) throw Error('请使用 1600 万像素以内的 PNG、JPEG 或 WebP 文件。')
    if (
      info.mime === 'image/jpeg' &&
      info.width === 1280 &&
      info.height === 720 &&
      raw.byteLength <= 4200000
    ) {
      const image = new Image()
      const data = encodeBytes(raw)
      image.src = 'data:image/jpeg;base64,' + data
      await image.decode()
      signal.throwIfAborted()
      return makeAsset(kind, label, data)
    }
    return imageFile(label, '', false, signal, { mime: info.mime, data: encodeBytes(raw) })
  }
  if (kind === 'voice') {
    const line = voiceLine(design)
    if (!line) throw Error('当前没有可配音的对白，请先添加支线、救援或工坊。')
    return makeAsset(kind, label, encodeBytes(bindVoice(raw, line)))
  }
  return makeAsset(kind, label, encodeBytes(raw))
}
