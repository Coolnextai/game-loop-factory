// Rehearse the four earlier game engines in a clean browser profile with HTTP disabled.
import { chromium, webkit } from 'playwright'
import { mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const wk = process.env.PLAYFOLD_ENGINE === 'webkit',
  engine = wk ? 'webkit' : 'chromium'
const out = resolve('build/project-canvas-' + engine)
mkdirSync(out, { recursive: true })
const b = await (wk ? webkit : chromium).launch({
  headless: true,
  ...(wk ? {} : { args: ['--enable-unsafe-swiftshader'] }),
})
const p = await b.newPage({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
p.setDefaultTimeout(9000)
const errs = [],
  issues = []
p.on('pageerror', e => {
  errs.push(e.message)
  console.log(e.stack.slice(0, 290))
})
p.on('console', m => {
  if (m.type() === 'error') console.log(m.text().slice(0, 170))
})
await p.route(/^https?:/, r => {
  errs.push(r.request().url())
  return r.abort()
})
const el = s => p.locator(s).first(),
  click = s => el(s).click(),
  see = (s, timeout = 12000) => el(s).waitFor({ state: 'visible', timeout })
const base = pathToFileURL(resolve('build/Playfold.html')).href
const snap = async name => {
  await p.waitForTimeout(365)
  await p.mouse.move(5, 62)
  await p.screenshot({ path: join(out, name + '.png'), animations: 'disabled' })
  const warnings = await p.evaluate(() => {
    const w = []
    if (document.documentElement.scrollWidth > innerWidth + 1) w.push('page width')
    if (document.querySelector('.stage-error')) w.push('image')
    for (const e of document.querySelectorAll(
      '.fl-hud,.fl-node-top,.pg-steps,.lc-audit,.lc-bottom-row,.lc-extra,.lc-selectline,.lc-insight,.lc-frame-under,.lc-option,.fl-build-bottom,.lc-track,.pg-candidate',
    )) {
      if (!e.offsetWidth) continue
      if (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 2)
        w.push(e.className + ' ' + [e.clientWidth, e.scrollWidth, e.clientHeight, e.scrollHeight].join(','))
    }
    return w
  })
  if (warnings.length) {
    issues.push({ name, warnings })
    console.log(name, warnings)
  }
}
const zoom = async on => {
  await click('.lc-switch button:' + (on ? 'last' : 'first') + '-child')
  await see(on ? '.lc-focus' : '.lc-all')
}
const visit = async kind => {
  await p.goto(base + '?view=canvas&' + (kind === 'orbit' ? 'showcase' : 'project') + '=' + kind)
  await see('.fl-legacy .fn-build canvas')
  await see('.lc-shot canvas')
}
try {
  for (let kind of ['jump', 'grow', 'rally', 'space', 'orbit']) {
    await visit(kind)
    assert.equal(await p.locator('.fl-node').count(), 8)
    await snap(kind)
    console.log(kind, await el('.pg-verb').innerText(), await el('.lc-insight').innerText())
    const start = await el('.lc-track input').inputValue()
    await click('.lc-result')
    assert.notEqual(await el('.lc-track input').inputValue(), start)
    await click('[aria-label="下一个测试场景"]')
    assert.equal(await el('[aria-label="画布决策场景"]').inputValue(), '1')
    await zoom(true)
    await snap(kind + '-focus')
    if (kind === 'orbit' || kind === 'jump') {
      await click('.pg-groups button:has-text("A 优")')
      const loc = el('[aria-label="画布决策场景"]')
      const a = await loc.inputValue()
      await click('.pg-groups button:has-text("B 优")')
      assert.notEqual(await loc.inputValue(), a)
      await snap(kind + '-alternative')
    }
    await click('.lc-kind button:last-child')
    await see('[aria-label="画布对照版本"]')
    await click('.lc-track .lc-run')
    await see('[aria-label="暂停画布推演"]')
    await p.waitForTimeout(130)
    if (await el('[aria-label="暂停画布推演"]').isVisible()) await click('.lc-track .lc-run')
    await snap(kind + '-versions')
    await click('.lc-option:nth-of-type(2)')
    await see('.pg-next .btn:has-text("设为主版本")')
    await click('.lc-option.is-main')
    await zoom(false)
  }
  console.log('Five projects, strategies, synced traces, version selectors OK')
  await click('.fn-map .fl-open')
  await see('.fl-inspect')
  await click('.fl-inspect footer .btn')
  await see('.design-body')
  await click('.side-tab:first-child')
  await click('.fl-graph-link')
  await see('.fl-legacy')
  await click('.fl-mode')
  await click('.fl-modes button:has-text("专业模式")')
  await click('.fn-art .fl-open')
  await see('.media-grid')
  await click('.side-tab:first-child')
  await click('.fl-graph-link')
  await click('.fn-build .btn')
  await see('.play-toggle:has-text("暂停")')
  await click('.play-toggle')
  await click('.fl-graph-link')
  await click('.fl-mode')
  await click('.fl-modes button:has-text("导演模式")')
  await zoom(true)
  await click('[aria-label="进入平行试玩"]')
  await see('.parallel-page')
  console.log(engine, 'map editing / pro assets / play / parallel views OK')
  await visit('orbit')
  for (const focus of [false, true]) {
    if (focus) await zoom(true)
    for (let [width, height] of [
      [1280, 800],
      [1024, 768],
      [820, 760],
      [700, 940],
      [390, 844],
      [320, 688],
      [844, 390],
    ]) {
      await p.setViewportSize({ width, height })
      await snap('size' + width + (focus ? 'f' : ''))
      if (width <= 390) {
        await click('.lc-jump button:nth-child(2)')
        await p.waitForTimeout(420)
        await snap('parallel' + width + (focus ? 'f' : ''))
        await click('.lc-jump button:nth-child(3)')
        await p.waitForTimeout(420)
        await snap('rsi' + width + (focus ? 'f' : ''))
        await click('.lc-jump button:first-child')
        await p.waitForTimeout(420)
      }
    }
    await p.setViewportSize({ width: 1440, height: 900 })
  }
  await click('.lc-kind button:last-child')
  await click('.lc-shot')
  await see('.parallel-page')
  await visit('jump')
  await el('[aria-label="每批优化轮数"]').selectOption('1')
  await click('.pg-next button:has-text("开启全自动")')
  await see('.pg-next button:has-text("关闭自动")')
  await see('.fn-evolve .lc-title:has-text("已完成")', 60000)
  await snap('automatic')
  await click('.pg-next button:has-text("关闭自动")')
  await see('.fl-mode:has-text("导演模式")')
  console.log(engine, 'legacy auto checked; issues', issues.length)
  assert.deepEqual(errs, [])
  assert.equal(issues.length, 0)
} catch (e) {
  await snap('failure').catch(() => {})
  throw e
} finally {
  await b.close()
}
