import { chromium, webkit } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { readSheet } from '../src/tide/survey.ts'
import preset from '../src/pipeline/example.json' with { type: 'json' }
const wk = process.env.PLAYFOLD_ENGINE === 'webkit',
  engine = wk ? 'webkit' : 'chrome'
const out = 'build/tide-' + engine + '/'
mkdirSync(out, { recursive: true })
const browser = await (wk ? webkit : chromium).launch({ headless: true })
const issues = []
async function open(url) {
  const p = await browser.newPage({
    acceptDownloads: true,
    offline: !wk,
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN',
  })
  p.setDefaultTimeout(11000)
  p.on('pageerror', e => issues.push(e.message))
  await p.route(/^https?:/, r => {
    issues.push(r.request().url().slice(0, 80))
    return r.abort()
  })
  await p.goto(url)
  await p.evaluate(() => document.fonts.ready)
  return p
}
const target = f => pathToFileURL(resolve(f)).href
const press = (p, name) => p.getByRole('button', { name, exact: true }).click()
const shot = async (p, name) => {
  await p.waitForTimeout(220)
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '横向溢出 ' + name)
  await p.screenshot({ path: out + name + '.png', animations: 'disabled' })
}
async function file(p, label, base) {
  const save = p.waitForEvent('download', { timeout: 18000 })
  await press(p, label)
  const download = await save
  const name = out + base
  await download.saveAs(name)
  return name
}
try {
  const p = await open(target('build/Playfold.html') + '?showcase=tide&view=rsi&round=2')
  const panel = p.locator('.pf-survey')
  await panel.locator('summary').click()
  await panel.scrollIntoViewIfNeeded()
  await shot(p, 'study-controls')
  const blind = await file(p, '导出双版盲测', '归潮-双版盲测.html')
  const html = readFileSync(blind, 'utf8')
  assert(!html.includes(preset.q.brief))
  assert(!html.includes(preset.id))
  const t = await open(target(blind))
  await t.locator('.td-survey').waitFor()
  await shot(t, 'survey-intro')
  await t.setViewportSize({ width: 375, height: 750 })
  await shot(t, 'survey-touch')
  for (const x of ['A', 'B']) {
    await press(t, '开始 ' + x + ' 版')
    assert.equal(await t.locator('button:has-text("看演示")').count(), 0)
    assert.equal(await t.locator('button:has-text("看白模")').count(), 0)
    await press(t, '开始试玩')
    await t.keyboard.down('d')
    await t.waitForFunction(() => Number(document.querySelector('.td-arena canvas')?.dataset.progress) > 14)
    await t.keyboard.press('j')
    await t.keyboard.press('l')
    await t.waitForFunction(() => Number(document.querySelector('.td-arena canvas')?.dataset.progress) > 55)
    await t.keyboard.up('d')
    await t.keyboard.press('j')
    await t.waitForFunction(() => Number(document.querySelector('.td-arena canvas')?.dataset.progress) > 312)
    await t.keyboard.press('p')
    await press(t, '完成这版试玩')
    await t.locator('.td-survey').waitFor()
    await t.setViewportSize({ width: 1280, height: 920 })
  }
  await t.getByRole('group', { name: '再玩偏好' }).getByRole('button', { name: 'A 版' }).click()
  await t.getByRole('group', { name: '视觉反馈' }).getByRole('button', { name: 'B 版' }).click()
  assert.equal(await t.getByRole('group', { name: '游戏循环' }).count(), 0)
  await shot(t, 'survey-sheet')
  await press(t, '确认选择')
  const json = await file(t, '不加玩，下载答卷', 'test-only-sheet.json')
  const sheet = JSON.parse(readFileSync(json))
  const r = preset.rounds.find(x => x.no === 2)
  const vote = readSheet({ a: r.candidates[0].d, b: r.candidates[r.best].d }, sheet)
  assert.equal(vote.choice, vote.reversed ? 'b' : 'a')
  assert.equal(vote.ratings.art, vote.reversed ? 'a' : 'b')
  await t.close()
  await p.bringToFront()
  await panel.locator('input').setInputFiles([json])
  // In the fixed round-2 fixture, neither short run reached the altered mechanic.
  // A verified receipt is expected. Counting these choices would be a regression.
  assert.equal(vote.first.exposed, false)
  assert.equal(vote.second.exposed, false)
  await panel.locator('.pf-unseen').waitFor()
  assert.equal(await panel.locator('.pf-votes').count(), 0)
  assert.match(await panel.innerText(), /计入 0 份/)
  assert.match(await panel.innerText(), /已收 1 份/)
  await p.locator('.fl-saved span:has-text("已保存")').waitFor({ state: 'attached' })
  await panel.locator('input').setInputFiles([json])
  await p
    .getByText(/不重复计票/)
    .first()
    .waitFor()
  assert.match(await panel.innerText(), /已收 1 份/)
  await p.reload()
  await p.locator('.pf-rounds button:has-text("第 2 轮")').click()
  await panel.locator('summary').click()
  await panel.locator('.pf-unseen').waitFor()
  assert.match(await panel.innerText(), /计入 0 份/)
  assert.match(await panel.innerText(), /已收 1 份/)
  await p.setViewportSize({ width: 360, height: 760 })
  await panel.locator('.pf-unseen').scrollIntoViewIfNeeded()
  await shot(p, 'survey-votes-mobile')
  assert(!(await panel.evaluate(e => e.scrollWidth > e.clientWidth + 2)))
  const next = await open(target('build/Playfold.html') + '?showcase=tide&view=rsi&round=5')
  await next.locator('.pf-survey summary').click()
  await next.locator('.pf-survey:has-text("首局")').waitFor()
  const file2 = await file(next, '导出双版盲测', '归潮-跨局盲测.html')
  const nextPage = await open(target(file2))
  await nextPage.locator('.td-survey:has-text("回音栈道")').waitFor()
  await shot(nextPage, 'next-survey')
  await press(nextPage, '开始 A 版')
  await nextPage.locator('.td-dialog:has-text("继承挑战 2")').waitFor()
  await press(nextPage, '开始试玩')
  await press(nextPage, '暂停试玩')
  assert(await nextPage.getByRole('button', { name: '完成这版试玩' }).isDisabled())
  await nextPage.close()
  await next.close()
  assert.deepEqual(issues, [])
  console.log(
    engine,
    'offline blind pair export, two manual-event fixtures, randomized side mapping, reply import, unseen-pair exclusion, deduplication and reload passed',
  )
} catch (err) {
  for (const [i, p] of browser
    .contexts()
    .flatMap(c => c.pages())
    .entries()) {
    console.error(p.url(), (await p.locator('body').innerText()).slice(-630))
    await p.screenshot({ path: out + 'test-fail-' + i + '.png' })
  }
  throw err
} finally {
  await browser.close()
}
