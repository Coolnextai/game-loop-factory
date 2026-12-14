import { checkDesign, type Design } from './design.ts'
import { images } from './art.ts'
export function packHtml(
  script: string,
  title: string,
  d: Design,
  media: Record<string, string>,
  blind?: Design,
) {
  checkDesign(d)
  if (blind) checkDesign(blind)
  const asset: Record<string, string> = {}
  for (const key of images) {
    if (!media[key]?.startsWith('data:image/webp;base64,')) throw Error('素材缺失 · ' + key)
    asset[key] = media[key]
  }
  const data = (
    'window.__BELL__=' +
    JSON.stringify(asset) +
    ';window.__TIDE__=' +
    JSON.stringify({ title, d, blind }) +
    ';'
  ).replaceAll('<', '\\u003c')
  return (
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#101d31"><title>' +
    title.replace(/[<>"'&]/g, '') +
    '</title><style>body{margin:0;background:#0c1221}</style></head><body><div id="root"></div><script>' +
    data +
    script.replace(/<\/script/gi, '<\\/script') +
    '</script></body></html>'
  )
}
