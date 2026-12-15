import type { Spec } from '../core/spec.ts'
import type { Library } from './art.ts'
import type { Campaign } from './campaign.ts'
export type Release = { campaign?: Campaign; name: string; spec: Spec; images: Library }
export const encode = (data: unknown) =>
  JSON.stringify(data)
    .replaceAll('<', '\\u003c')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029')
export const safeTitle = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export function portableGame(player: string, release: Release) {
  const meta = { name: release.name, spec: release.spec, campaign: release.campaign }
  const code = player.replace(/<\/script/gi, '<\\/script')
  return [
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
    '<title>',
    safeTitle(release.name),
    '</title><meta name="color-scheme" content="dark"></head>',
    '<body style="margin:0;background:#141620"><main id="root"></main><script>window.__ART__=',
    encode(release.images),
    ';window.__RELEASE__=',
    encode(meta),
    ';\n',
    code,
    '\n</script></body></html>',
  ].join('')
}
