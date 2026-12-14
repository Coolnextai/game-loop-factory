import { readFileSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'
import { verify } from '../src/core/spec.ts'
import { portableGame } from '../src/runtime/package.ts'
import { validateCampaign } from '../src/runtime/campaign.ts'
import { assetIds, assetPath } from '../src/runtime/art.ts'
const game = JSON.parse(readFileSync('game.json', 'utf8'))
verify(game.spec)
const images = {}
if (game.campaign) validateCampaign(game.campaign)
const ids = game.campaign
  ? [...new Set([...game.campaign.episodes.flatMap(ep => assetIds(ep.spec)), 'odyssey'])]
  : assetIds(game.spec)
for (const id of ids) {
  const raw = readFileSync('assets/' + assetPath(id))
  const format = raw[0] === 137 ? 'png' : raw[0] === 255 ? 'jpeg' : 'webp'
  images[id] =
    'data:' + (id === 'suit' ? 'model/gltf-binary' : 'image/' + format) + ';base64,' + raw.toString('base64')
}
const bundle = await build({
  entryPoints: ['src/runtime/player.tsx'],
  outdir: 'dist',
  platform: 'browser',
  legalComments: 'none',
  loader: { '.woff2': 'dataurl' },
  write: false,
  bundle: true,
  minify: true,
  format: 'iife',
  jsx: 'automatic',
  target: 'es2022',
})
const css =
  bundle.outputFiles.find(f => f.path.endsWith('css')).text + readFileSync('src/runtime/player.css', 'utf8')
const licenses = readFileSync('licenses/NOTICE.txt', 'utf8').replaceAll('*/', '* /')
const js =
  '/*! Playfold · Third-party notices\n' +
  licenses +
  '\n*/\n(()=>{const s=document.createElement("style");s.textContent=' +
  JSON.stringify(css) +
  ';document.head.appendChild(s)})();' +
  bundle.outputFiles.find(f => f.path.endsWith('js')).text
writeFileSync('index.html', portableGame(js, { ...game, images }))
console.log('已生成 index.html')
