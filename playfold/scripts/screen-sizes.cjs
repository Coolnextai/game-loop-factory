const { chromium, webkit } = require('playwright'),
  fs = require('node:fs'),
  { pathToFileURL } = require('node:url'),
  assert = require('node:assert/strict'),
  { resolve } = require('node:path')
;(async () => {
  const wk = process.env.PLAYFOLD_ENGINE === 'webkit',
    folder = resolve('build/size-' + (wk ? 'webkit' : 'chromium'))
  fs.mkdirSync(folder, { recursive: true })
  const b = await (wk ? webkit : chromium).launch({
    headless: true,
    ...(wk ? {} : { args: ['--enable-unsafe-swiftshader'] }),
  })
  try {
    const p = await b.newPage({
      viewport: { width: 1440, height: 900 },
      locale: 'zh-CN',
      reducedMotion: 'reduce',
    })
    const errors = []
    p.setDefaultTimeout(8500)
    p.on('pageerror', e => errors.push(e.message))
    let failures = 0,
      count = 0
    const go = async name => p.getByRole('button', { name, exact: true }).first().click()
    await p.goto(
      pathToFileURL(resolve('build/Playfold.html')).href + '?showcase=orbit&view=parallel&screens=3',
    )
    await p.waitForSelector('.duo canvas[data-renderer]')
    const snap = async name => {
      await p.waitForTimeout(100)
      await p.screenshot({ path: folder + '/' + name + '.png' })
    }
    const measure = async (mode, w, h) => {
      await p.setViewportSize({ width: w, height: h })
      count++
      const info = await p.evaluate(async mode => {
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
        const sel = x => document.querySelector(x)
        const metrics = [
          '.parallel-page',
          '.duo-settings',
          '.duo-canvases',
          '.duo-actions',
          '.duo-objectives',
          '.duo-transport',
          '.duo-transport .scrub-ruler',
          '[role=dialog]',
          '.make-form',
          '.mission-choices',
          '.production-mode',
          '.modal-body',
        ]
        const problems = []
        if (document.documentElement.scrollWidth > innerWidth) problems.push('document')
        for (const q of metrics) {
          let el = sel(q)
          if (el && el.offsetWidth && el.scrollWidth > el.clientWidth + 2)
            problems.push(q + ' overflow ' + (el.scrollWidth - el.clientWidth))
        }
        if (mode !== 'new') {
          let controls = [
            '.duo-settings h1',
            '.demo-switch',
            '.view-switch',
            '.duo-settings .pf-graphics',
            '.duo-settings button[aria-label=关闭平行试玩]',
          ]
            .map(sel)
            .filter(x => x && x.offsetWidth > 0)
          const tops = controls.map(x =>
            Math.round(x.getBoundingClientRect().top + x.getBoundingClientRect().height / 2),
          )
          if (Math.max(...tops) - Math.min(...tops) > 10) problems.push('wrap ' + tops)
        }
        if (mode === 'new' && !sel('#game-query')) problems.push('dialog')
        return problems
      }, mode)
      if (info.length) {
        failures++
        console.log(mode, w, info.join(' | '))
      }
      if (info.length || ([320, 390, 768, 840, 1024, 1440].includes(w) && !wk))
        await snap('layout-' + mode + '-' + w)
    }
    for (const mode of ['triple', 'shared', 'new']) {
      if (mode !== 'triple') await p.setViewportSize({ width: 1440, height: 900 })
      if (mode === 'shared') await go('共享操作')
      if (mode === 'new') {
        await go('关闭平行试玩')
        await go('新建游戏')
        await go('断桥撤离')
      }
      for (const w of [
        320, 350, 360, 365, 369, 375, 380, 381, 390, 400, 414, 430, 458, 478, 490, 524, 560, 598, 612, 640,
        708, 768, 800, 801, 815, 820, 840, 880, 900, 960, 980, 1024, 1061, 1100, 1161, 1194, 1280, 1366, 1440,
        1728,
      ])
        await measure(mode, w, w < 365 ? 680 : w > 780 && w < 1000 ? 530 : w < 1280 ? 800 : 900)
    }
    console.log(count, 'responsive states', failures, 'layout warnings', errors)
    assert.equal(count, 120)
    assert.deepEqual(errors, [])
    assert.equal(failures, 0)
  } finally {
    await b.close()
  }
})().catch(e => {
  console.error(e)
  process.exitCode = 1
})
