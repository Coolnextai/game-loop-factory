import { spawn } from 'node:child_process'
import { watch } from 'node:fs'
import { make } from './build.mjs'
process.env.PLAYFOLD_DEV = '1'
await make()
let child, timer
function start() {
  child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'build/serve.mjs'], {
    stdio: 'inherit',
  })
}
start()
for (const path of ['src', 'server', 'public', 'scripts'])
  watch(path, { recursive: true }, () => {
    clearTimeout(timer)
    timer = setTimeout(async () => {
      try {
        await make()
        child.once('exit', start)
        child.kill()
      } catch (e) {
        console.error(e.message)
      }
    }, 300)
  })
process.once('SIGINT', () => {
  child.kill()
  process.exit(0)
})
