// Samples real changes to rendered canvas ticks. No clock replacement or forced game state.
import { chromium, webkit } from 'playwright'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const engine = process.env.PLAYFOLD_ENGINE === 'webkit' ? 'webkit' : 'chromium'
const browser = await (engine === 'webkit' ? webkit : chromium).launch({ headless: true })
const report = {
  engine,
  version: browser.version(),
  environment:
    'macOS headless, DPR 1, offline, intervals between observed canvas ticks via requestAnimationFrame. Not physical display frame rates.',
  results: [],
}
const errors = []
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, locale: 'zh-CN' })
    p.on('pageerror', e => errors.push(e.message))
    p.setDefaultTimeout(14000)
    await p.route(/^https?:/, r => {
      errors.push(r.request().url().slice(0, 100))
      return r.abort()
    })
    const studio = pathToFileURL(resolve('build/Playfold.html')).href + '?showcase=tide'
    for (const [view, url, selector, control] of [
      ['canvas', studio, '.pf-pair-stills canvas', '播放推演'],
      ['parallel', studio + '&view=parallel&lap=2', '.pf-ab canvas', '播放双屏'],
      ['player', pathToFileURL(resolve('build/tide-study/归潮.html')).href, '.td-arena canvas', '看演示'],
    ]) {
      const started = performance.now()
      await p.goto(url)
      const canvas = p.locator(selector + '[data-frame]')
      await canvas.first().waitFor()
      await canvas.first().scrollIntoViewIfNeeded()
      await p.evaluate(() => document.fonts.ready)
      const ms = Math.round(performance.now() - started)
      const button = p.getByRole('button', { name: control, exact: true })
      await button.click()
      await p.waitForTimeout(320)
      const row = await p.evaluate(async selector => {
        const a = Array.from(document.querySelectorAll(selector))
        const read = () => +a[0].dataset.frame
        const start = performance.now()
        let last = start,
          first = read(),
          frame = first,
          skew = 0
        const changes = []
        while (performance.now() - start < 3300) {
          await new Promise(ok => requestAnimationFrame(ok))
          if (read() === frame) continue
          frame = read()
          const now = performance.now()
          changes.push(now - last)
          last = now
          if (a.length > 1) skew = Math.max(skew, Math.abs(frame - +a[1].dataset.frame))
        }
        const elapsed = (performance.now() - start) / 1000
        changes.sort((x, y) => x - y)
        const quantile = n => +changes[Math.floor((changes.length - 1) * n)]?.toFixed(1)
        return {
          samples: changes.length,
          seconds: +elapsed.toFixed(2),
          medianMs: quantile(0.5),
          p95Ms: quantile(0.95),
          over100ms: changes.filter(x => x > 100).length,
          updatesPerSecond: +(changes.length / elapsed).toFixed(1),
          ticksPerSecond: +((frame - first) / elapsed).toFixed(1),
          maxSkewTicks: skew,
        }
      }, selector)
      assert(row.ticksPerSecond > 0)
      report.results.push({ view, width, height, readyInMs: ms, ...row })
      console.log(
        view,
        width,
        ms + 'ms to canvas',
        row.updatesPerSecond,
        'updates/s',
        row.ticksPerSecond,
        'ticks/s',
        'p95',
        row.p95Ms,
        'skew',
        row.maxSkewTicks,
      )
    }
    await p.close()
  }
  assert.deepEqual(errors, [])
  writeFileSync('build/5.0-' + engine + '-timing.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser.close()
}
