// End-to-end verification against the standalone workbench, with the network disabled.
import { chromium, webkit } from 'playwright'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const engine = process.env.PLAYFOLD_ENGINE === 'webkit' ? webkit : chromium
const out = 'build/tide-sizes-' + engine.name()
mkdirSync(out, { recursive: true })
const base = pathToFileURL(resolve('build/Playfold.html')).href + '?showcase=tide'
const browser = await engine.launch({ headless: true })
const page = await browser.newPage({
  locale: 'zh-CN',
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
})
const errors = []
page.on('pageerror', e => errors.push(e.message))
await page.route(/^https?:/, r => {
  errors.push('external request')
  return r.abort()
})
page.setDefaultTimeout(5300)
const button = name => page.getByRole('button', { name, exact: true }).first()
const press = name => button(name).click()
const select = (name, value) => page.getByLabel(name, { exact: true }).selectOption(value)
const shot = async name => {
  await page.locator('.pf-ab canvas[data-frame]').first().waitFor()
  await page.screenshot({ path: out + '/decision-' + name + '.png' })
}
const read = () => page.locator('.pf-fork-summary').innerText()
const url = () => new URL(page.url()).searchParams
const frames = () =>
  page.locator('.pf-ab canvas').evaluateAll(nodes => nodes.map(x => Number(x.dataset.frame)))
try {
  await page.goto(base + '&view=parallel')
  await press('选择对照')
  await shot('port')
  assert.equal(await page.getByLabel('对照选择').inputValue(), '0-route')
  assert.equal(await page.getByLabel('对照版本').inputValue(), 'V06')
  await press('回到选择')
  const shared = await frames()
  assert.equal(shared.length, 2)
  assert.equal(shared[0], shared[1])
  const pixels = await page
    .locator('.pf-ab canvas')
    .evaluateAll(nodes => nodes.map(x => x.toDataURL()).every((x, i, all) => x === all[0]))
  assert(pixels)
  await press('接管 A')
  await press('继续试玩')
  await page.locator('.td-choice button:has-text("星落港")').waitFor()
  await press('关闭试玩')
  await press('首浪停手')
  await page.locator('.pf-ab-result:has-text("护幕挡潮")').waitFor()
  assert.match(await read(), /消耗阿璃援护/)
  await shot('first')
  await press('上一帧')
  const t = await frames()
  await page.waitForURL(u => u.searchParams.get('at') === '89')
  assert.equal(url().get('fork'), 'route')
  assert.equal(url().get('wait'), '1')
  assert.equal(url().get('at'), '89')
  await page.reload()
  await page.locator('.pf-ab canvas[data-frame]').first().waitFor()
  assert.deepEqual(await frames(), t)
  await press('下一帧')
  assert.deepEqual(
    await frames(),
    t.map(x => x + 1),
  )
  await press('白模')
  await press('实机')
  await select('共用试玩策略', 'sprinter')
  await press('首浪停手')
  assert.match(await read(), /损失心火/)
  assert.match(await read(), /护幕挡潮/)
  await select('共用试玩策略', 'keeper')
  for (const id of ['0-ask', '0-forge', '0-contract', '0-vow', '0-duet', '1-route', '1-post']) {
    await select('对照选择', id)
    await press('回到选择')
    const values = await frames()
    assert.equal(values[0], values[1])
    await press('定位分歧')
    assert((await frames())[0] > values[0])
    assert.equal(await page.locator('.pf-fork-finish').count(), 2)
  }
  await shot('post')
  assert.match(await read(), /双岸来信/)
  assert.match(await read(), /鲸鸣归海/)
  await press('换场景种子')
  await press('看结果')
  await page.locator('.pf-ab-choice:has-text("双岸来信")').waitFor()
  await page.waitForURL(u => u.searchParams.get('seed') === '40' && u.searchParams.get('fork') === 'post')
  assert.equal(url().get('seed'), '40')
  assert.equal(url().get('fork'), 'post')
  await press('接管 A')
  await page.locator('.td-postcard').waitFor()
  await press('关闭试玩')
  await select('对照版本', 'V01')
  assert.equal(await page.locator('[value="1-post"]').count(), 0)
  await select('共用试玩策略', 'spam')
  await page.locator('p[role=status]:has-text("本次策略")').waitFor()
  await select('共用试玩策略', 'keeper')
  await press('共用按键')
  await page.locator('.pf-track').waitFor()
  await page.waitForURL(u => !u.searchParams.has('fork') && !u.searchParams.has('wait'))
  assert(!url().has('fork') && !url().has('wait'))
  await page.goto(base + '&view=parallel&fork=post')
  assert.match(await read(), /双岸来信/)
  await page.goto(base + '&view=parallel&fork=route&wait=1')
  assert.match(await read(), /护幕挡潮/)
  await page.goto(base + '&view=rsi&round=5&axis=loop')
  const link = await page.locator('.pf-result button:has-text("选择对照")').evaluate(el => {
    el.click()
    return location.href
  })
  // The new address must restore this exact decision even on an immediate refresh.
  assert.equal(new URL(link).searchParams.get('axis'), 'loop')
  assert.equal(new URL(link).searchParams.get('fork'), 'post')
  await page.locator('.pf-fork-summary').waitFor()
  assert.equal(await page.getByLabel('对照选择').inputValue(), '1-post')
  assert.equal(url().get('axis'), 'loop')
  await page.reload()
  await press('返回第 5 轮的验证依据')
  await page.locator('.pf-result:has-text("双岸来信")').waitFor()
  await page.goto(base + '&view=rsi&round=4&candidate=3&axis=depth')
  await page.locator('.pf-result button:has-text("选择对照")').click()
  assert.equal(await page.getByLabel('对照选择').inputValue(), '0-route')
  await press('首浪停手')
  await page.locator('.pf-ab-result:has-text("护幕挡潮")').waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('phone')
  assert.deepEqual(errors, [])
  console.log(
    engine.name(),
    'matched pixels before selection, seven decisions, both first-wave outcomes, manual handoff, links and return to evidence passed',
  )
} catch (e) {
  console.error(e.message.slice(0, 680), errors.slice(0, 3))
  console.error(new URL(page.url()).search, (await page.locator('body').innerText()).slice(0, 470))
  await page.screenshot({ path: out + '/decision-error.png' })
  process.exitCode = 1
} finally {
  await browser.close()
}
