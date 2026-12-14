// Observe actual rAF presentation intervals. Never modify the clock, game speed or simulation.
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
const sample = async (page, view, selector, property) => {
  const row = await page.evaluate(
    async ({ selector, property }) => {
      const target = document.querySelector(selector)
      const at = () => Number(property === 'frame' ? target.dataset.frame : target.value)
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
      } while (performance.now() - t < 4500)
      const duration = performance.now() - t
      const sorted = lag.slice().sort((a, b) => a - b)
      const q = n => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * n))] * 10) / 10
      return {
        width: innerWidth,
        height: innerHeight,
        seconds: +(duration / 1000).toFixed(3),
        medianIntervalMs: q(0.5),
        p95IntervalMs: q(0.95),
        visibleUpdatesPerSecond: +((lag.length * 1000) / duration).toFixed(1),
        simulationTicksPerSecond: +(((frame - initial) * 1000) / duration).toFixed(1),
        gapsOver100ms: lag.filter(n => n > 100).length,
      }
    },
    { selector, property },
  )
  assert(row.visibleUpdatesPerSecond > 0 && row.simulationTicksPerSecond > 0)
  report.results.push({ view, ...row })
  console.log(
    view,
    row.width,
    row.visibleUpdatesPerSecond,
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
    await p.goto(url)
    await p.locator('.fl-cover-btn').click()
    await p.waitForFunction(() => Number(document.querySelector('.be-frame canvas')?.dataset.frame) > 30)
    await sample(p, 'game', '.be-frame canvas', 'frame')
    await p.goto(url + '&view=parallel')
    await p.locator('.fl-transport-play').click()
    await p.waitForTimeout(500)
    await sample(p, width >= 900 ? 'parallel-3' : 'parallel-1-visible', '.fl-track input', 'value')
    await p.close()
  }
  assert.deepEqual(errors, [])
  writeFileSync('docs/4.0-' + engine + '-timing.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser.close()
}
