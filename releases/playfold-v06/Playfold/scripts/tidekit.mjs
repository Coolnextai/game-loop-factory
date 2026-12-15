import * as esbuild from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { strict as assert } from 'node:assert'
const get = path => readFileSync(path, 'utf8')
export async function tidePlayer(credits) {
  const r = await esbuild.build({
    entryPoints: ['src/tide/standalone.tsx'],
    platform: 'browser',
    bundle: true,
    minify: true,
    write: false,
    format: 'iife',
    target: ['es2022'],
    outdir: 'out',
    jsx: 'automatic',
    loader: { '.woff2': 'dataurl' },
    legalComments: 'none',
  })
  const file = k => r.outputFiles.find(f => f.path.endsWith(k)).text
  const banner = '/*! Playfold · Third-party notices\n' + credits.replaceAll('*/', '* /') + '\n*/\n'
  return (
    banner +
    '(()=>{const s=document.createElement("style");s.textContent=' +
    JSON.stringify(file('.css')) +
    ';document.head.appendChild(s)})();' +
    file('.js')
  )
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { packHtml } = await import('../src/tide/package.ts')
  const { assetExt, validRef } = await import('../src/tide/media.ts')
  const { images } = await import('../src/tide/art.ts')
  const { replay, hash } = await import('../src/tide/pilot.ts')
  const { d, title, custom = [] } = JSON.parse(get('game.json'))
  const js = await tidePlayer(get('docs/THIRD_PARTY.txt'))
  const atlas = Object.fromEntries(
    images.map(id => [
      id,
      'data:image/webp;base64,' + readFileSync('assets/' + id + '.webp').toString('base64'),
    ]),
  )
  const items = custom.map(f => {
    if (!Object.hasOwn(assetExt, f.kind) || !validRef(f.id, f.kind)) throw Error('Invalid resource ID')
    return {
      ...f,
      data: readFileSync('assets/' + f.id + assetExt[f.kind]).toString('base64'),
    }
  })
  const html = packHtml(js, title, d, atlas, undefined, items)
  if (process.argv.includes('--verify')) {
    const { htmlSHA256 } = JSON.parse(get('manifest.json'))
    assert.equal(
      createHash('sha256').update(get('index.html')).digest('hex'),
      htmlSHA256,
      'HTML fingerprint mismatch',
    )
    assert.equal(html === get('index.html'), true, 'Rebuilt offline page changed')
    const list = JSON.parse(get('replays.json'))
    assert(list.length >= 1)
    for (const r of list) {
      if (r.entry) {
        const { inheritedEntry } = await import('../src/tide/world.ts')
        const root = list[r.previous]
        const parent = replay(d, root.seed, root.trace)
        assert.deepEqual(r.entry, inheritedEntry(parent, r.entry.gift))
        assert.equal(r.seed, root.seed + 97)
      }
      const g = replay(d, r.seed, r.trace, r.entry)
      assert(g.screen === 'won' && g.t === r.trace.length && hash(g) === r.hash)
      console.log(r.actor, g.t, g.result, r.hash)
    }
    console.log('Verified reproducible standalone and inputs')
  } else writeFileSync('index.html', html)
}
