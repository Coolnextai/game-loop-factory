import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { setTimeout as pause } from 'node:timers/promises'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const port = Number(process.env.PORT || 4387)
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('请选择 1024 到 65535 的端口。')
const address = 'http://127.0.0.1:' + port
const [major, minor] = process.versions.node.split('.').map(Number)
if (major < 22 || (major === 22 && minor < 18)) {
  console.log('需要 Node.js 22.18 或更新版本。可直接打开 build/Playfold.html 使用离线工作台。')
  process.exit(1)
}
if (!existsSync('build/serve.mjs')) {
  console.log('还未构建，请运行 npm ci 和 npm run build。')
  process.exit(1)
}
async function serving() {
  try {
    const r = await fetch(address + '/api/info', {
      headers: { 'X-Playfold': 'studio' },
      signal: AbortSignal.timeout(800),
      redirect: 'error',
    })
    return r.ok && (await r.json()).product === 'Playfold'
  } catch {
    return false
  }
}
function browse() {
  if (process.env.PLAYFOLD_NO_BROWSER === '1') return
  const child =
    process.platform === 'darwin'
      ? spawn('open', [address], { detached: true, stdio: 'ignore' })
      : process.platform === 'win32'
        ? spawn('explorer.exe', [address], { detached: true, stdio: 'ignore' })
        : spawn('xdg-open', [address], { detached: true, stdio: 'ignore' })
  child.on('error', () => console.log('请使用浏览器访问 ' + address))
  child.unref()
}
if (await serving()) {
  console.log('Playfold 已在运行 · ' + address)
  browse()
} else {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'build/serve.mjs'], {
    stdio: 'inherit',
  })
  child.once('exit', code => {
    if (code) process.exitCode = code
  })
  process.once('SIGTERM', () => child.kill('SIGTERM'))
  process.once('SIGINT', () => child.kill('SIGINT'))
  for (let i = 0; i < 40; i++) {
    await pause(130)
    if (child.exitCode !== null) break
    if (await serving()) {
      console.log('按 Control + C 停止本机服务。项目将保存在 data 目录。')
      browse()
      break
    }
  }
}
