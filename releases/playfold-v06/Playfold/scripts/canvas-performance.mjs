// Observe actual rAF presentation intervals. Sample the canvas playhead, not physical GPU frames. Never modify the clock, game speed or simulation.
import { chromium, webkit } from 'playwright'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const wk = process.env.PLAYFOLD_ENGINE === 'webkit'
const browser = await (wk ? webkit : chromium).launch({ headless: true })
const engine = wk ? 'webkit' : 'chromium'
const report = {
  engine,
  version: browser.version(),
  environment:
    'macOS headless, deviceScaleFactor=1, local HTML, observations from requestAnimationFrame, no physical phone or GPU benchmark',
  results: [],
}
const errors = []
const sample = async (page, view) => {
  const row = await page.evaluate(async () => {
    const target = document.querySelector('.lc-track input')
    const at = () => Number(target.value)
    const lag = [],
      t = performance.now(),
      initial = at()
    let frame = initial,
      stamp = t
    do {
      await new Promise(ok => requestAnimationFrame(ok))
      const value = at()
      if (value !== frame) {
        const now = performance.now()
        lag.push(now - stamp)
        stamp = now
        frame = value
      }
    } while (performance.now() - t < 3750)
    const duration = performance.now() - t
    const sorted = lag.slice().sort((a, b) => a - b)
    const q = n => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * n))] * 10) / 10
    return {
      width: innerWidth,
      height: innerHeight,
      seconds: +(duration / 1000).toFixed(3),
      medianIntervalMs: q(0.5),
      p95IntervalMs: q(0.95),
      playheadUpdatesPerSecond: +((lag.length * 1000) / duration).toFixed(1),
      simulationTicksPerSecond: +(((frame - initial) * 1000) / duration).toFixed(1),
      gapsOver100ms: lag.filter(n => n > 100).length,
    }
  })
  assert(row.playheadUpdatesPerSecond > 0 && row.simulationTicksPerSecond > 0)
  report.results.push({ view, ...row })
  console.log(
    view,
    row.width,
    row.playheadUpdatesPerSecond,
    'updates/s',
    row.simulationTicksPerSecond,
    'ticks/s',
  )
}
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const p = await browser.newPage({ viewport: { width, height }, locale: 'zh-CN', deviceScaleFactor: 1 })
    p.on('pageerror', e => errors.push(e.message))
    await p.route(/^https?:/, r => r.abort())
    const url = pathToFileURL(resolve('build/Playfold.html')).href + '?showcase=bell'
    p.setDefaultTimeout(12000)
    await p.goto(url + '&focus=loop')
    await p.locator('.lc-mark:has-text("最大间距")').waitFor({ state: 'attached' })
    const play = async (name, count) => {
      assert.equal(await p.locator('.lc-shot').count(), count)
      await p.locator('.lc-run').click()
      await p.waitForTimeout(360)
      await sample(p, name)
      await p.locator('[aria-label="暂停画布推演"]').click()
    }
    await play('choice-pair', 2)
    await p.locator('.lc-evidence').click()
    await p.locator('.lc-shot').nth(2).waitFor({ state: 'attached' })
    await play('three-candidates', 3)
    await p.close()
  }
  assert.deepEqual(errors, [])
  writeFileSync('build/4.1-canvas-' + engine + '-timing.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser.close()
}
