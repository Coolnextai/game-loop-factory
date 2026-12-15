import { writeFileSync as write, mkdirSync, renameSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assets, player } from './extension.mjs'
import { html } from '../src/template.js'
const debug = process.argv.includes('--debug')
const dir = fileURLToPath(new URL('../dist', import.meta.url))
const input = process.argv.find(a => a.endsWith('.json'))
let spec
if (input) {
  const data = JSON.parse(readFileSync(input, 'utf8'))
  spec = data.versions ? data.versions[data.active].spec : data
}
const page = html(assets(), await player(debug), spec)
mkdirSync(dir, { recursive: true })
const file = resolve(dir, debug ? 'lab.html' : 'index.html')
write(file + '.pending', page)
renameSync(file + '.pending', file)
console.log(file, (Buffer.byteLength(page) / 1048576).toFixed(2) + ' MiB')
