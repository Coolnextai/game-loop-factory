import * as esbuild from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { strict as assert } from 'node:assert'
const get = path => readFileSync(path, 'utf8')
export async function bellPlayer(credits) {
  const r = await esbuild.build({
    entryPoints: ['src/bell/standalone.tsx'],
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
  const { copyGame } = await import('../src/bell/package.ts')
  const { files } = await import('../src/bell/art.ts')
  const { replay } = await import('../src/bell/pilot.ts')
  const { hashGame } = await import('../src/bell/game.ts')
  const { name, spec } = JSON.parse(get('game.json'))
  const js = await bellPlayer(get('docs/THIRD_PARTY.txt'))
  const images = Object.fromEntries(
    files.map(id => [
      id,
      'data:image/webp;base64,' + readFileSync('assets/' + id + '.webp').toString('base64'),
    ]),
  )
  const built = copyGame(js, name, spec, images)
  if (process.argv.includes('--verify')) {
    const m = JSON.parse(get('manifest.json'))
    assert.equal(
      createHash('sha256').update(get('index.html')).digest('hex'),
      m.htmlSHA256,
      'HTML fingerprint mismatch',
    )
    assert(get('index.html') === built, 'Bundled script or media differ from delivery')
    if (m.proof) {
      for (const [file, route] of [
        ['replay.json', 'garden'],
        ['replay-canal.json', 'canal'],
      ]) {
        const { seed, trace, hash } = JSON.parse(get(file))
        const g = replay(spec, seed, trace)
        assert(
          g.phase === 'won' && g.route === route && g.t === trace.length && hash === hashGame(g),
          'Replay did not reach the ending',
        )
        console.log('Verified ' + route + ' campaign in ' + g.t + ' ticks, replay ' + hash)
      }
    }
    console.log('Verified offline package and reproducible HTML')
  } else writeFileSync('index.html', built)
}
