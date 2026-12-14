import { checkSpec, type Spec } from './rules.ts'
import { checkPair, type Pair } from './pair.ts'
import { files } from './art.ts'

export function copyGame(
  script: string,
  name: string,
  spec: Spec,
  images: Record<string, string>,
  pair?: Pair,
) {
  checkSpec(spec)
  if (pair) checkPair(pair)
  const icon =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><path fill="#e4b478" d="M20 1 38 20 20 39 2 20Z"/><circle cx="20" cy="20" r="8" fill="#10283e"/></svg>'
  const title = name.replace(/[<>&"']/g, '')
  const media = Object.fromEntries(files.map(id => [id, images[id]]))
  const data = (
    'window.__BELL__=' +
    JSON.stringify(media) +
    ';window.__BELL_GAME__=' +
    JSON.stringify({ name, spec, pair }) +
    ';'
  ).replaceAll('<', '\\u003c')
  return (
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#09131f"><link rel="icon" href="data:image/svg+xml,' +
    encodeURIComponent(icon) +
    '"><title>' +
    title +
    '</title><style>body{margin:0;background:#09131f}</style></head><body><div id="root"></div><script>' +
    data +
    script.replace(/<\/script/gi, '<\\/script') +
    '</script></body></html>'
  )
}
