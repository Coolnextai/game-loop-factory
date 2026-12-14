const fs = require('node:fs'),
  assert = require('node:assert/strict'),
  { resolve } = require('node:path'),
  { pathToFileURL } = require('node:url')
const { chromium, webkit } = require('playwright')
// Measures actual DOM canvas presentations in the workstation, without controlling time, input history or the renderer.
;(async () => {
  const wk = process.env.PLAYFOLD_ENGINE === 'webkit',
    engine = wk ? 'webkit' : 'chromium'
  const browser = await (wk ? webkit : chromium).launch({
    headless: true,
    ...(wk ? {} : { args: ['--enable-unsafe-swiftshader'] }),
  })
  try {
    const errors = [],
      results = []
    const p = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1440, height: 900 } })
    p.on('pageerror', err => errors.push(err.message))
    await p.route(/^https?:/, r => r.abort())
    await p.goto(pathToFileURL(resolve('build/Playfold.html')).href + '?view=parallel&screens=3')
    const btn = name => p.getByRole('button', { name, exact: true }).first()
    for (const n of [3, 2]) {
      if (n === 2) await btn('并排').click()
      await p.waitForFunction(n => document.querySelectorAll('.duo canvas[data-renderer]').length === n, n)
      await btn('回到起点').click()
      await btn('播放对照').click()
      const r = await p.evaluate(async () => {
        const canvases = [...document.querySelectorAll('.duo canvas')]
        const times = [],
          t0 = performance.now()
        let mismatches = 0,
          last = -1
        do {
          await new Promise(r => requestAnimationFrame(r))
          const t = performance.now() - t0,
            frames = canvases.map(e => Number(e.dataset.frame))
          if (frames.some(f => f !== frames[0])) mismatches++
          if (t >= 1100 && frames[0] !== last) {
            last = frames[0]
            times.push({ t, f: last })
          }
        } while (performance.now() - t0 < 6200)
        if (times.length < 3) throw Error('Not enough visible frame changes to estimate display rate')
        const first = times[0],
          end = times.at(-1),
          duration = end.t - first.t,
          ds = times
            .slice(1)
            .map((x, i) => x.t - times[i].t)
            .sort((a, b) => a - b)
        return {
          screens: canvases.length,
          outputs: canvases.map(x => x.dataset.renderer),
          resolutions: canvases.map(x => +x.dataset.resolution),
          frames: ds.length,
          seconds: +(duration / 1000).toFixed(3),
          displayFps: +((ds.length * 1000) / duration).toFixed(1),
          p95: +ds[Math.floor(ds.length * 0.95)].toFixed(1),
          speed: +(((end.f - first.f) * 1000) / duration / 60).toFixed(3),
          mismatches,
        }
      })
      await btn('暂停对照').click()
      console.log(engine, JSON.stringify(r))
      assert.equal(r.screens, n)
      assert.equal(r.mismatches, 0)
      assert(r.displayFps > 0 && r.speed > 0)
      results.push(r)
    }
    assert.deepEqual(errors, [])
    fs.writeFileSync(
      'build/parallel-' + engine + '-fps.json',
      JSON.stringify(
        {
          engine,
          version: browser.version(),
          viewport: [1440, 900],
          headless: true,
          runMs: 6200,
          warmupMs: 1100,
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
