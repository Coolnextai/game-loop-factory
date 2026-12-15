import { zipSync, unzipSync, strToU8 } from 'fflate'
import { embedAssets } from '../bell/art.ts'
import { verifyRoutes } from '../bell/verification.ts'
import { type Pair, tasks } from '../bell/pair.ts'
import { copyGame } from '../bell/package.ts'
import { attempt } from '../bell/pilot.ts'
import { signature } from '../bell/rules.ts'
import { download } from '../delivery.ts'
import { getMain, portableBook, roleNote, ver, type Book } from './flow.ts'

const decode = (base: string) => Uint8Array.from(atob(base), v => v.charCodeAt(0))
const text = (d: unknown) => JSON.stringify(d, null, 2)
const local = (name: string, file: BlobPart, mime: string) => download(name, new Blob([file], { type: mime }))
const get = async (path: string) => {
  const res = await fetch('./' + path)
  if (!res.ok) throw new Error('未找到导出组件，请重新构建。')
  return res
}
export type Product = 'project' | 'design' | 'game' | 'kit' | 'audit'
export async function releaseTrial(title: string, pair: Pair) {
  const js = window.__BELL_SCRIPT__ || (await (await get('bell.js')).text())
  const html = copyGame(js, '渡铃 · 两轮盲测', pair.base, await embedAssets(), pair)
  local(title + '-' + tasks[pair.scope].name + '-双版盲测.html', html, 'text/html;charset=utf-8')
}
export async function release(b: Book, type: Product) {
  const main = getMain(b),
    title = b.title
  if (type === 'project') return local(title + '.playfold.json', text(portableBook(b)), 'application/json')
  if (type === 'design') return local(title + '-设计稿.md', roleNote(b), 'text/markdown;charset=utf-8')
  if (type === 'audit')
    return local(
      title + '-复验.json',
      text({ template: 'bell', title, goal: b.goal, reviews: b.reviews, blindResponses: b.votes ?? [] }),
      'application/json',
    )
  if (!main) throw new Error('请先完成实机合成')
  const spec = main.spec
  if (!verifyRoutes(spec, main.proof)) throw new Error('无法验证双路线回放，请重新合成')
  const js = window.__BELL_SCRIPT__ || (await (await get('bell.js')).text())
  const images = await embedAssets()
  const html = copyGame(js, title, spec, images)
  const stem = title + '-' + ver(main.num)
  if (type === 'game') return local(stem + '.html', html, 'text/html;charset=utf-8')
  const sources = window.__BELL_SOURCE__
    ? decode(window.__BELL_SOURCE__)
    : new Uint8Array(await (await get('bell.zip')).arrayBuffer())
  const items = unzipSync(sources)
  const entry = strToU8(html)
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(entry))
  const htmlSHA256 = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('')
  items['index.html'] = entry
  items['game.json'] = strToU8(text({ name: title, spec }))
  for (const [k, url] of Object.entries(images)) items['assets/' + k + '.webp'] = decode(url.split(',')[1])
  const seed = main.proof?.seed ?? 7
  const playback = attempt(spec, seed, 'guide', { record: true })
  const down = main.proof?.canal
  const second = down && attempt(spec, down.seed, 'guide', { record: true })
  const proof =
    playback.result.won &&
    playback.result.route === 'garden' &&
    playback.hash === main.proof?.hash &&
    second?.result.won &&
    second.result.route === 'canal' &&
    second.hash === down?.hash
  if (!proof || !second || !down) throw new Error('两条通关回放未通过校验，请重新合成。')
  items['replay.json'] = strToU8(text({ seed, trace: playback.trace, hash: playback.hash }))
  items['replay-canal.json'] = strToU8(text({ seed: down.seed, trace: second.trace, hash: second.hash }))
  items['design.md'] = strToU8(roleNote({ ...b, draft: spec, goal: main.goal, brief: main.brief }))
  items['manifest.json'] = strToU8(
    text({
      format: 'playfold-bell-4',
      title,
      version: main.num,
      htmlSHA256,
      signature: signature(spec),
      proof,
    }),
  )
  local(
    stem + '-源码.zip',
    new Uint8Array(zipSync(items, { level: 5, mtime: new Date(2020, 0, 1) })),
    'application/zip',
  )
}
