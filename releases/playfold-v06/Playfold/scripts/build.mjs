import * as esbuild from 'esbuild'
import { flightPlugin } from '../fleet/tools/extension.mjs'
import { tidePlayer } from './tidekit.mjs'
import { bellPlayer } from './bellkit.mjs'
import { cpSync, readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import { zipSync, strToU8 } from 'fflate'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('..', import.meta.url))
process.chdir(root)
const out = 'build/studio'
const get = path => readFileSync(path, 'utf8')
const write = (name, data) => writeFileSync(join(out, name), data)
const internal = code => code.replace(/<\/script/gi, '<\\/script')
const bundle = async (name, entry) =>
  esbuild.build({
    entryPoints: [entry],
    entryNames: name,
    plugins: name === 'studio' ? [flightPlugin()] : [],
    define: { __DEBUG__: 'false' },
    platform: 'browser',
    target: ['es2022'],
    format: 'iife',
    bundle: true,
    minify: true,
    write: false,
    outdir: out,
    jsx: 'automatic',
    loader: { '.woff2': 'dataurl' },
    legalComments: 'none',
    logLevel: 'warning',
  })
const sources = (dir, items = {}, prefix = '') => {
  for (const file of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, file.name)
    if (file.name.startsWith('.')) continue
    if (file.isDirectory()) sources(path, items, prefix + file.name + '/')
    if (file.isFile()) items[prefix + file.name] = new Uint8Array(readFileSync(path))
  }
  return items
}
const libraries = [
  'react',
  'react-dom',
  'scheduler',
  'three',
  'lucide-react',
  'esbuild',
  'fflate',
  '@fontsource-variable/manrope',
]
function licenseFiles() {
  const items = {}
  for (const name of libraries) {
    const root = 'node_modules/' + name + '/'
    const file = ['LICENSE', 'LICENSE.txt', 'LICENSE.md'].find(x => existsSync(root + x))
    if (!file) throw new Error('Missing notice for ' + name)
    items[name] = get(root + file)
  }
  return items
}
const notices = licenseFiles()
const credits = Object.entries(notices)
  .map(
    ([name, license]) =>
      name + ' ' + JSON.parse(get('node_modules/' + name + '/package.json')).version + '\n\n' + license,
  )
  .join('\n\n---------------------------------------------\n\n')
const banner = '/*! Playfold · Third-party notices\n' + credits.replaceAll('*/', '* /') + '\n*/\n'
function kit() {
  const files = sources('src/runtime', {}, 'src/runtime/')
  for (const path of [
    'src/core/spec.ts',
    'src/core/play.ts',
    'src/core/orbit.ts',
    'src/core/logic.ts',
    'scripts/rebuild.mjs',
    'scripts/verify-game.mjs',
    'docs/ART.md',
    'tsconfig.json',
    'package-lock.json',
    'package.json',
  ]) {
    files[path] = new Uint8Array(readFileSync(path))
  }
  for (const [name, license] of Object.entries(notices))
    files['licenses/' + name.replace('/', '-') + '.txt'] = strToU8(license)
  files['licenses/NOTICE.txt'] = strToU8(credits)
  files['README.md'] = strToU8(
    '# Playfold 独立游戏\n\n直接打开 index.html 即可运行。键盘、触控和音频不依赖模型或网络。\n\n## 重新构建\n\n安装 Node.js 22.22.2 或更新版本。在本目录执行 npm ci，再执行 npm run build 即可根据 game.json 和 assets 重新生成 index.html。原样重建后可执行 npm run verify 检查规格、素材、HTML 和脚本回放。验证只对交付包中的原始内容有效，主动修改内容后会提示差异。\n\nsrc/core 负责规则和固定时间步进，src/runtime 负责画面、音乐、输入与播放器。design.md 提供设计稿，manifest.json 记录来源、校验信息、版本差异和测试摘要。replay.json 是脚本玩家在同版规则上的输入序列。项目不包含 API 凭据和盲测原始记录。自定义素材的使用与传播权限由创作者确认。\n',
  )
  const pkg = JSON.parse(get('package.json'))
  pkg.scripts = {
    build: 'node --experimental-strip-types scripts/rebuild.mjs',
    verify: 'node --experimental-strip-types scripts/verify-game.mjs',
  }
  files['package.json'] = strToU8(JSON.stringify(pkg, null, 2))
  return zipSync(files, { level: 6, mtime: new Date(2020, 0, 1) })
}
function bellKit() {
  const files = sources('src/bell', {}, 'src/bell/')
  const pkg = JSON.parse(get('package.json'))
  pkg.scripts = {
    build: 'node --experimental-strip-types scripts/bellkit.mjs',
    verify: 'node --experimental-strip-types scripts/bellkit.mjs --verify',
  }
  files['package.json'] = strToU8(JSON.stringify(pkg, null, 2))
  for (const path of [
    'tsconfig.json',
    'package-lock.json',
    'scripts/bellkit.mjs',
    'docs/THIRD_PARTY.txt',
    'docs/4.0-美术素材与提示词.md',
  ])
    files[path] = new Uint8Array(readFileSync(path))
  files['docs/4.0-美术素材与提示词.md'] = strToU8(
    get('docs/4.0-美术素材与提示词.md').replaceAll('../public/assets/', '../assets/'),
  )
  files['README.md'] = strToU8(
    '# 渡铃独立游戏工程\n\n直接打开 index.html 可离线游玩。请使用 Node.js 22.22.2 或兼容版本，npm ci 后执行 npm run verify 检查原交付的内容。修改 game.json 后可执行 npm run build 构建新版本。原始指纹用于核对未修改的交付版本。\n\n源文件位于 src/bell。rules.ts 定义场景和乐句，game.ts 定义固定时间步进，pilot.ts 提供输入脚本。玩家按键和自动演示都经过 tick。\n',
  )
  return zipSync(files, { level: 6, mtime: new Date(2020, 0, 1) })
}
function tideKit() {
  const folder = sources('src/tide', {}, 'src/tide/')
  const pkg = JSON.parse(get('package.json'))
  pkg.scripts = {
    build: 'node --experimental-strip-types scripts/tidekit.mjs',
    verify: 'node --experimental-strip-types scripts/tidekit.mjs --verify',
  }
  folder['package.json'] = strToU8(JSON.stringify(pkg, null, 2))
  for (const path of [
    'tsconfig.json',
    'package-lock.json',
    'scripts/tidekit.mjs',
    'docs/THIRD_PARTY.txt',
    'src/bell/rules.ts',
    'src/bell/game.ts',
    'src/bell/paint.ts',
    'src/bell/sound.ts',
    'src/bell/art.ts',
  ])
    folder[path] = new Uint8Array(readFileSync(path))
  for (const name of ['4.0-美术素材与提示词', '5.0-原创生物与提示词'])
    folder['docs/' + name + '.md'] = strToU8(
      get('docs/' + name + '.md').replaceAll('../public/assets/', '../assets/'),
    )
  folder['README.md'] = strToU8(
    '# Playfold · 独立游戏工程\n\n直接打开 index.html 离线游玩。安装 Node.js 22.22.2 或兼容版，执行 npm ci 和 npm run verify 核对交付版及完整输入记录。修改 game.json 后执行 npm run build 重新生成页面。\n\n设计规则在 src/tide/design.ts，状态与交互在 world.ts，脚本与回放在 pilot.ts，画面在 paint.ts，音乐在 sound.ts。双船规则见 voyage.ts，剧情支线见 episode.ts，生成素材见 game.json 的 custom 清单和 assets 目录。replays.json 只包含脚本通关输入。交付项目不含真人试玩数据、提示记录或密钥。\n',
  )
  return zipSync(folder, { level: 6, mtime: new Date(2020, 0, 1) })
}
export async function make() {
  mkdirSync(out, { recursive: true })
  cpSync('public/assets', out + '/assets', { recursive: true })
  writeFileSync('docs/THIRD_PARTY.txt', credits)
  const [web, player, trial] = await Promise.all([
    bundle('studio', 'src/main.tsx'),
    bundle('player', 'src/runtime/player.tsx'),
    bundle('trial', 'src/trial.tsx'),
    esbuild.build({
      entryPoints: ['server/service.ts'],
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'node22',
      outfile: 'build/serve.mjs',
      legalComments: 'none',
    }),
  ])
  const file = (bundle, extension) => bundle.outputFiles.find(f => f.path.endsWith(extension)).text
  const pc = file(player, '.css') + get('src/runtime/player.css')
  const inline = (css, b) =>
    banner +
    '(()=>{const s=document.createElement("style");s.textContent=' +
    JSON.stringify(css) +
    ';document.head.appendChild(s)})();' +
    file(b, '.js')
  const js = inline(pc, player),
    study = inline(file(trial, '.css'), trial)
  const script = banner + file(web, '.js'),
    styles = file(web, '.css')
  const icon =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 38 38"><path d="M3 7Q3 1 9 4L33 16Q37 19 33 22L9 35Q3 37 3 31Z" fill="#7456dc"/><path d="M3 20L19 12V20L3 29Z" fill="#ab96ff"/></svg>'
  const head =
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#ffffff"><title>Playfold 创作台</title>'
  const rootTag = '</head><body><div id="root"></div>'
  const end = '</body></html>'
  const pack = kit(),
    bellPack = bellKit(),
    bell = await bellPlayer(credits)
  const tide = await tidePlayer(credits),
    tideSource = tideKit()
  write('tide.js', tide)
  write('tide.zip', tideSource)
  write('bell.js', bell)
  write('bell.zip', bellPack)
  write('favicon.svg', icon)
  write('source.zip', pack)
  write('player.js', js)
  write('trial.js', study)
  write('studio.js', script)
  write('studio.css', styles)
  write(
    'index.html',
    head +
      '<link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/studio.css">' +
      rootTag +
      '<script src="/studio.js"></script>' +
      end,
  )
  const assets = {}
  for (const f of readdirSync('public/assets'))
    if (f.endsWith('.webp') || f === 'suit.glb')
      assets[f.split('.')[0]] =
        'data:' +
        (f === 'suit.glb' ? 'model/gltf-binary' : 'image/webp') +
        ';base64,' +
        readFileSync('public/assets/' + f).toString('base64')
  const init =
    'window.__PLAYFOLD__=true;window.__TIDE_PLAYER__=' +
    JSON.stringify(tide) +
    ';window.__TIDE_PACK__="' +
    Buffer.from(tideSource).toString('base64') +
    '";window.__BELL_SCRIPT__=' +
    JSON.stringify(bell) +
    ';window.__BELL_SOURCE__="' +
    Buffer.from(bellPack).toString('base64') +
    '";window.__ART__=' +
    JSON.stringify(assets) +
    ';window.__SOURCE__="' +
    Buffer.from(pack).toString('base64') +
    '";window.__GAME_SCRIPT__=' +
    JSON.stringify(js) +
    ';window.__STUDY_SCRIPT__=' +
    JSON.stringify(study) +
    ';'
  writeFileSync(
    'build/Playfold.html',
    head +
      '<link rel="icon" href="data:image/svg+xml,' +
      encodeURIComponent(icon) +
      '"><style>' +
      styles +
      '</style>' +
      rootTag +
      '<script>' +
      internal(init + script) +
      '</script>' +
      end,
  )
  console.log('Playfold studio + standalone player + portable workstation built.')
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await make()
