import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, webkit } from 'playwright'
const apple = process.env.PLAYFOLD_ENGINE === 'webkit'
const browser = await (apple ? webkit : chromium).launch({
  headless: true,
  ...(apple
    ? {}
    : { args: ['--enable-unsafe-swiftshader'], executablePath: process.env.PLAYFOLD_CHROMIUM || undefined }),
})
const url = pathToFileURL(resolve('build/Playfold.html')).href + '?role=designer'
const issues = []
const ctx = await browser.newContext({ viewport: { width: 1320, height: 840 }, locale: 'zh-CN' })
try {
  await ctx.route(/^https?:/, route => {
    issues.push('Network request in local mode')
    return route.abort()
  })
  await ctx.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext
    window.evidence = { made: 0, lost: 0, restored: 0 }
    HTMLCanvasElement.prototype.getContext = function (name, ...args) {
      const gl = get.call(this, name, ...args)
      if (name === 'webgl2' && gl) {
        window.evidence.made++
        this.addEventListener('webglcontextlost', () => window.evidence.lost++)
        this.addEventListener('webglcontextrestored', () => window.evidence.restored++)
        window.gpuSwitch = gl.getExtension('WEBGL_lose_context')
      }
      return gl
    }
  })
  let forced = false
  const page = await ctx.newPage()
  const monitor = p => {
    p.setDefaultTimeout(29000)
    p.on('pageerror', e => issues.push(e.message))
    p.on('console', m => {
      if (m.type() !== 'error') return
      if (forced && /^WebGL: context lost\.?$/.test(m.text())) return
      issues.push(m.text().slice(0, 120))
    })
  }
  monitor(page)
  const read = async p =>
    p.evaluate(
      () =>
        new Promise((done, fail) => {
          const req = indexedDB.open('playfold-studio', 1)
          req.onerror = () => fail(req.error)
          req.onsuccess = () => {
            const db = req.result
            const r = db.transaction('work').objectStore('work').get('workspace')
            r.onerror = () => fail(r.error)
            r.onsuccess = () => {
              const w = r.result?.space
              const a = w?.list.find(q => q.id === w.current)
              done({
                count: a?.versions.length,
                mode: a?.auto?.last?.mode,
                cycles: a?.auto?.cycles,
                enabled: a?.auto?.enabled,
                main: a?.head,
                logs: a?.experiments.length,
              })
              db.close()
            }
          }
        }),
    )
  async function until(p, test) {
    const stop = Date.now() + 35000
    let s
    do {
      s = await read(p)
      if (test(s)) return s
      await delay(160)
    } while (Date.now() < stop)
    throw Error('offline state did not settle ' + JSON.stringify(s))
  }
  const click = (p, title) => p.getByRole('button', { name: title, exact: true }).click()
  await page.goto(url)
  await page.locator('.play-toggle:enabled').waitFor()
  await until(page, x => x.count === 4 && x.mode === 'adopted')
  await click(page, '新建游戏')
  await page
    .locator('#game-query')
    .fill('第三人称太空动作冒险，在冰海空间站用 80 秒氧气接通 3 座中继站，找回航行日志。')
  await click(page, '由我选版')
  await click(page, '生成三个版本')
  const before = await until(page, x => x.count === 3)
  await page.locator('.play-toggle:enabled').waitFor()
  const stage = page.locator('canvas.gameframe').first()
  const at = async () => stage.getAttribute('data-frame')
  const renderer = async mode =>
    page.waitForFunction(name => document.querySelector('canvas.gameframe')?.dataset.renderer === name, mode)
  const readable = async () =>
    stage.evaluate(c => {
      const small = document.createElement('canvas')
      small.width = 32
      small.height = 18
      const g = small.getContext('2d')
      g.drawImage(c, 0, 0, 32, 18)
      const px = g.getImageData(0, 0, 32, 18).data
      return new Set(Array.from(px).filter((_, i) => i % 4 === 1)).size > 35
    })
  await click(page, '试玩')
  await page.keyboard.down('w')
  await delay(560)
  await page.keyboard.up('w')
  await page.keyboard.press('p')
  await page.getByText('已暂停', { exact: true }).waitFor()
  const frame = await at()
  assert(+frame > 0)
  const canLose = await page.evaluate(() => !!window.gpuSwitch)
  if (!apple) assert(canLose)
  if (canLose) {
    for (let i = 1; i <= 3; i++) {
      forced = true
      await page.evaluate(() => window.gpuSwitch.loseContext())
      await renderer('compatible')
      assert.equal(await at(), frame)
      assert(await readable(), 'nonempty compatible frame')
      await delay(200)
      await page.evaluate(() => window.gpuSwitch.restoreContext())
      await renderer('webgl2')
      assert.equal(await at(), frame)
      assert(await readable(), 'nonempty restored frame')
      const state = await page.evaluate(() => window.evidence)
      assert.equal(state.lost, i)
      assert.equal(state.restored, i)
      assert(state.made >= i + 1)
      console.log('verified graphics cycle', i, JSON.stringify(state))
      forced = false
    }
  } else console.log('Loss extension unavailable. Exercising the compatibility switch.')
  const quality = page.getByRole('combobox', { name: '画质' })
  await quality.selectOption('compatible')
  await renderer('compatible')
  await page.keyboard.down('w')
  await delay(400)
  await page.keyboard.up('w')
  await page.keyboard.press('p')
  await page.getByText('已暂停', { exact: true }).waitFor()
  assert(+(await at()) > +frame)
  await click(page, '重新开始 (R)')
  assert.deepEqual(issues, [])
  await click(page, '全自动 RSI')
  await click(page, '开启全自动')
  const running = await until(page, x => x.enabled)
  assert.equal(running.cycles, 0)
  await page.close()
  const other = await ctx.newPage()
  monitor(other)
  await other.goto(url)
  await other.locator('.play-toggle:enabled').waitFor()
  const result = await until(other, x => x.mode === 'adopted')
  assert.equal(result.cycles, 1)
  assert.equal(result.count, 4)
  assert.equal(result.logs, 1)
  assert.notEqual(result.main, before.main)
  await other.reload()
  await other.locator('.play-toggle:enabled').waitFor()
  await delay(850)
  assert.deepEqual(await read(other), result)
  await click(other, '全自动 RSI')
  await click(other, '撤回并暂停')
  const undo = await until(other, x => x.mode === 'restored')
  assert(!undo.enabled)
  assert.equal(undo.main, before.main)
  assert.deepEqual(issues, [])
  console.log(
    'Offline workstation verified: no network, closed at cycle 0, adopted exactly once on reopen, restored original main.',
  )
} finally {
  await browser.close()
}
