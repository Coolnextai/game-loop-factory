// Exercise the distributed HTML without touching the live workspace.
import { chromium, webkit } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const engine = process.env.PLAYFOLD_ENGINE === 'webkit' ? webkit : chromium
const browser = await engine.launch({ headless: true })
const faults = []
const sizes = [
  [1440, 900],
  [1280, 720],
  [1024, 768],
  [921, 680],
  [820, 975],
  [844, 390],
  [700, 720],
  [390, 844],
  [360, 790],
  [320, 688],
]
const checks = []
const url = pathToFileURL(resolve('build/Playfold.html')).href + '?showcase=bell'
const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
p.setDefaultTimeout(7000)
p.on('pageerror', e => faults.push(e.message))
await p.route(/^https?:/, r => {
  faults.push('unexpected network request ' + r.request().url())
  return r.abort()
})
const check = async (name, element) => {
  await p.locator(element).first().waitFor()
  await p.evaluate(() => document.fonts.ready)
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height })
    const issues = await p.evaluate(async () => {
      await new Promise(r =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))),
      )
      const items = []
      if (document.documentElement.scrollWidth > innerWidth + 1) items.push('page width')
      if (document.querySelector('.be-fault')) items.push('artwork')
      const selectors = [
        '.fl-top',
        '.fl-brand',
        '.fl-mode',
        '.fl-head-actions',
        '.fl-head',
        '.fl-footnav',
        '.fl-scroll-page',
        '.fl-inspect',
        '.fl-scroll',
        '.fl-page-title',
        '.fl-evidence-table',
        '.fl-panel',
        '.fl-options',
        '.fl-transport',
        '.fl-caption',
        '.fl-ruler',
        '.fl-camera-ops',
        '.fl-runbar',
        '.lc-ranking',
        '.lc-option',
        '.lc-control',
        '.lc-extra',
        '.lc-scrub',
        '.lc-kind',
        '.lc-track',
        '.lc-style',
        '.lc-chain',
        '.lc-bottom-row',
        '.lc-explain',
        '.lc-jump',
        '.lc-switch',
        '.lc-moves',
        '.lc-title',
        '.lc-frame-under',
        '.lc-legend',
        '.lc-batch',
        '.fl-nav',
        '.fl-camera-title',
        '.fl-hud',
        '.fl-review-unit',
        '.fl-node-top',
        '.fl-slider',
        '.fl-moment',
        '.fl-film',
        '.fl-modal',
        '.fl-modes',
        '.fl-pair-report',
        '.fl-horizon',
        '.fl-settings-line',
        '.fl-conclusion',
        '.fl-fork',
        '.be-bar',
        '.be-frame',
        '.be-touchpad',
        '.be-bottom',
      ]
      for (const el of document.querySelectorAll(selectors.join(','))) {
        if (!el.offsetWidth || !el.clientWidth) continue
        const overflow = el.scrollWidth - el.clientWidth
        if (overflow > 2 && !['scroll', 'auto'].includes(getComputedStyle(el).overflowX))
          items.push([el.className, overflow])
      }
      for (const el of document.querySelectorAll(
        '.fl-inspect,.fl-modes,.fl-modal,.fl-top,.fl-footnav,.be-frame,.be-touchpad',
      )) {
        if (!el.offsetWidth) continue
        const box = el.getBoundingClientRect()
        if (box.left < -2 || box.right > innerWidth + 2)
          items.push(['bounds', el.className, box.x, box.right])
      }
      return items
    })
    checks.push({ name, width, height })
    if (issues.length) faults.push({ name, width, height, issues })
  }
  await p.setViewportSize({ width: 1440, height: 900 })
}
const click = selector => p.locator(selector).first().click()
const close = () => p.keyboard.press('Escape')
try {
  await p.goto(url)
  await check('board', '.fl-board')
  await click('.lc-switch button:last-child')
  await p.waitForTimeout(390)
  await check('focus', '.lc-focus')
  await click('.lc-evidence')
  await check('evidence', '.lc-shared')
  await click('[data-candidate="B"]')
  await check('candidate', '.lc-clear')
  await click('.lc-clear')
  await click('.lc-switch button:first-child')
  await p.waitForTimeout(390)
  for (const node of ['idea', 'loop', 'art', 'map', 'actor', 'build', 'test']) {
    await p
      .locator('.fn-' + node + ' .fl-open')
      .first()
      .click({ position: { x: 37, y: 19 } })
    await check(node, '.fl-inspect')
    await close()
    await p.locator('.fl-inspect').waitFor({ state: 'hidden' })
  }
  await click('.fl-mode')
  await check('mode', '.fl-modes')
  await click('.fl-mode')
  for (const action of ['add', 'config', 'export']) {
    await click('.fl-' + action)
    await check(action, '.fl-modal')
    await close()
    await p.locator('.fl-modal').waitFor({ state: 'hidden' })
  }
  await click('.fl-process')
  await click('button[aria-label="暂停回放"]')
  await click('.fn-map .fl-open')
  await check('timeline', '.fl-making .fn-map .be-still')
  for (const [query, sel] of [
    ['focus=loop&cue=5-3', '.lc-shot'],
    ['view=parallel', '.fl-transport'],
    ['view=rsi', '.fl-evidence-table'],
    ['view=history', '.fl-history-view'],
    ['view=decision', '.fl-forks'],
    ['view=decision&moment=whale&after=1', '.fl-conclusion p:has-text("1.32 秒")'],
    ['view=decision&moment=encore&after=1', '.fl-conclusion p:has-text("1.40 秒")'],
    ['play=bell', '.be-go'],
  ]) {
    await p.goto(url + '&' + query)
    await check(query, sel)
  }
  console.log(engine.name(), checks.length, 'checks', faults.length, 'warnings')
  if (faults.length) console.log(JSON.stringify(faults.slice(0, 24)))
  assert.equal(faults.length, 0)
} finally {
  await browser.close()
}
