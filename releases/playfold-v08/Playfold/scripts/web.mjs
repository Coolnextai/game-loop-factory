// Static web build. Prepend the local-storage flag before the first application
// instruction, keep every asset relative, and ship only the studio's browser files.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { zipSync, strToU8 } from 'fflate'
import { strict as assert } from 'node:assert'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const folder = 'build/studio/'
const files = {}
for (const file of [
  'bell.js',
  'bell.zip',
  'favicon.svg',
  'source.zip',
  'player.js',
  'trial.js',
  'tide.js',
  'tide.zip',
  'studio.css',
  'studio.js',
  'index.html',
])
  files[file] = readFileSync(folder + file)
for (const img of readdirSync('public/assets').sort())
  if (/^[a-zA-Z0-9_-]+\.(glb|webp)$/.test(img))
    files['assets/' + img] = readFileSync(folder + 'assets/' + img)
const version = JSON.parse(readFileSync('package.json')).version
const entry = files['index.html']
  .toString()
  .replaceAll('href="/', 'href="./')
  .replaceAll('src="/', 'src="./')
  .replace('studio.js"', 'studio.js?v=' + version + '"')
  .replace('studio.css"', 'studio.css?v=' + version + '"')
assert(entry.includes('src="./studio.js?v='))
files['index.html'] = strToU8(entry)
files['studio.js'] = strToU8('window.__PLAYFOLD__=true;\n' + files['studio.js'].toString())
files['_headers'] = strToU8(`/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src data:; connect-src 'self' data: blob:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'
  Cache-Control: no-cache
`)
const buf = zipSync(files, { level: 7, mtime: new Date(2020, 0, 1) })
writeFileSync('build/Playfold-web.zip', buf)
console.log('Static web ZIP', version, Object.keys(files).length, 'files', buf.length, 'bytes')
