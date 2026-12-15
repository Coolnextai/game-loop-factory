import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { zlibSync, strToU8 } from 'fflate'
const url = f => new URL('../' + f, import.meta.url)
const get = f => readFileSync(url(f), 'utf8')
const pic = f => 'data:image/jpeg;base64,' + readFileSync(url('assets/' + f + '.jpg')).toString('base64')
export function assets() {
  const waves = Object.keys(JSON.parse(get('assets/radio.json')))
    .map(key => {
      const data = readFileSync(url('assets/radio/' + key + '.mp3')).toString('base64')
      return '<span data-call="' + key + '">' + data + '</span>'
    })
    .join('')
  return {
    template: get('src/shell.html').replace('<!-- VOICES -->', () => waves),
    style: get('src/studio.css') + '\n' + get('src/harbor.css') + '\n' + get('src/duel.css'),
    gas: pic('jupiter'),
    sky: pic('milkyway'),
    rights: get('assets/three-LICENSE.txt'),
  }
}
export async function player(debug = false) {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(url('src/main.js'))],
    platform: 'browser',
    target: ['safari16', 'chrome109'],
    format: 'iife',
    bundle: true,
    legalComments: 'none',
    minify: true,
    charset: 'utf8',
    write: false,
    define: { __DEBUG__: String(debug) },
  })
  return outputFiles[0].text
}
export function flightPlugin() {
  return {
    name: 'playfold-fleet',
    setup(b) {
      b.onResolve({ filter: /^playfold:fleet$/ }, () => ({ path: 'flight.template', namespace: 'fleet' }))
      b.onLoad({ filter: /./, namespace: 'fleet' }, async () => {
        const worker = await build({
          stdin: {
            contents:
              "import {auditFleet} from './audit.ts'; self.onmessage=e=>{try {self.postMessage({result:auditFleet(e.data)})}catch{self.postMessage({error:true})}}",
            resolveDir: fileURLToPath(url('src/')),
            loader: 'ts',
          },
          platform: 'browser',
          target: ['safari16', 'chrome109'],
          format: 'iife',
          bundle: true,
          legalComments: 'none',
          minify: true,
          charset: 'utf8',
          write: false,
        })
        const js = Buffer.from(zlibSync(strToU8(await player()))).toString('base64')
        return {
          contents:
            'export const fleetWorker=' +
            JSON.stringify(worker.outputFiles[0].text) +
            ';export const bundle=' +
            JSON.stringify(assets()) +
            ';export const launcher="' +
            js +
            '";',
          loader: 'js',
        }
      })
    },
  }
}
