const assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')
const { resolve } = require('node:path')
const fs = require('node:fs')
const { chromium, webkit } = require('playwright')
;(async () => {
  const wk = process.env.PLAYFOLD_ENGINE === 'webkit',
    engine = wk ? 'webkit' : 'chromium'
  const source = resolve(
    process.env.PLAYFOLD_GAME || 'build/space-' + (wk ? 'webkit' : 'chrome') + '/voyage.html',
  )
  if (!fs.existsSync(source))
    throw new Error('请先运行 npm run test:space，或将环境变量 PLAYFOLD_GAME 指向本机导出的多章远征 HTML。')
  const browser = await (wk ? webkit : chromium).launch({
    headless: true,
    ...(wk ? {} : { args: ['--enable-unsafe-swiftshader'] }),
  })
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: 'zh-CN' })
    await ctx.route(/^https?:/, r => r.abort())
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(pathToFileURL(source).href)
    await page.locator('.mission-go').click()
    await page.locator('.flight-tools button[aria-label=暂停]').waitFor()
    const c = page.locator('.gameframe')
    const results = []
    for (const mode of process.argv.slice(2).length
      ? process.argv.slice(2)
      : ['adaptive', 'fidelity', 'smooth', 'compatible']) {
      await page.getByRole('combobox', { name: '画质' }).selectOption(mode)
      await page.getByRole('button', { name: '重新挑战本章', exact: true }).click()
      await page.locator('.flight-tools button[aria-label=暂停]').waitFor()
      const result = await c.evaluate(async (canvas, mode) => {
        // Count distinct displayed game frames, not the 60 Hz simulation ticks. Do not replace the clock.
        const last = Number(canvas.dataset.frame)
        const samples = []
        let prev = -1,
          keys = new Set(),
          t0 = performance.now()
        function change(now) {
          for (const code of keys)
            if (!now.has(code))
              canvas.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true, cancelable: true }))
          for (const code of now)
            if (!keys.has(code))
              canvas.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }))
          keys = now
        }
        await new Promise((resolve, reject) => {
          function loop() {
            const elapsed = performance.now() - t0,
              num = Number(canvas.dataset.frame)
            if (elapsed > 12000) return reject(new Error('render timeout'))
            if (num !== prev) {
              const t = num - last
              prev = num
              let keys = new Set()
              if (t % 240 < 74) keys.add('KeyW')
              if (t % 240 >= 104 && t % 240 < 169) keys.add('KeyS')
              if (t % 72 < 5) keys.add('Space')
              if (t % 240 < 30) keys.add('KeyQ')
              change(keys)
              samples.push({
                time: elapsed,
                frame: t,
                res: Number(canvas.dataset.resolution),
                type: canvas.dataset.renderer,
              })
            }
            if (elapsed > 5100) {
              change(new Set())
              resolve()
            } else requestAnimationFrame(loop)
          }
          requestAnimationFrame(loop)
        })
        const stable = samples.filter(x => x.time >= 1050)
        if (stable.length < 3) throw new Error('本次测量有效画面不足。')
        const transitions = samples
          .filter((x, i) => !i || x.type !== samples[i - 1].type || x.res !== samples[i - 1].res)
          .map(x => ({ ms: Math.round(x.time), renderer: x.type, internalWidth: x.res }))
        const a = stable[0],
          b = stable.at(-1),
          ms = b.time - a.time,
          dt = stable
            .slice(1)
            .map((s, i) => s.time - stable[i].time)
            .sort((a, b) => a - b)
        return {
          mode,
          renderer: [...new Set(stable.map(s => s.type))].join(','),
          width: [...new Set(stable.map(s => s.res))],
          frames: dt.length,
          seconds: +(ms / 1000).toFixed(2),
          fps: +((dt.length * 1000) / ms).toFixed(1),
          simSpeed: +(((b.frame - a.frame) * 1000) / 60 / ms).toFixed(3),
          p50: +dt[Math.floor(dt.length * 0.5)].toFixed(1),
          p95: +dt[Math.floor(dt.length * 0.95)].toFixed(1),
          transitions,
        }
      }, mode)
      if (mode === 'compatible') assert.equal(result.renderer, 'compatible')
      assert(result.fps > 0 && result.simSpeed > 0)
      console.log(engine, mode, JSON.stringify(result))
      results.push(result)
    }
    assert.deepEqual(errors, [])
    fs.mkdirSync('build', { recursive: true })
    fs.writeFileSync(
      resolve('build/space-' + engine + '-fps.json'),
      JSON.stringify(
        {
          engine,
          version: browser.version(),
          viewport: [1440, 960],
          headless: true,
          runMs: 5100,
          warmupMs: 1050,
          results,
        },
        null,
        2,
      ),
    )
  } finally {
    await browser.close()
  }
})()
