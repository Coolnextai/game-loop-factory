// Run in an isolated, offline browser. Never submit fixtures to a real workspace.
import { chromium, webkit } from 'playwright'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { checkLine } from '../../src/pipeline/check.ts'
import { recheck } from '../../src/pipeline/evolve.ts'
import { qualityBench } from '../../src/pipeline/bench/report.ts'

const engine = process.env.PLAYFOLD_ENGINE === 'webkit' ? webkit : chromium
const browser = await engine.launch()
const desk = { width: 1440, height: 924 }
const page = await browser.newPage({
  viewport: desk,
  locale: 'zh-CN',
  reducedMotion: 'reduce',
  acceptDownloads: true,
})
const shell = pathToFileURL(resolve('build/Playfold.html')).href
const errors = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 310))
})
await page.route(/^https?:/, r => {
  errors.push(r.request().url())
  return r.abort()
})
page.setDefaultTimeout(12000)
const btn = name => page.getByRole('button', { name, exact: true })
const click = name => btn(name).click()
const text = s => page.locator(s).first().innerText()
const wait = s => page.locator(s).first().waitFor()
const enter = () => wait('.gqa canvas[data-frame]')
const eq = () =>
  page
    .locator('.gqa-pair canvas')
    .evaluateAll(xs => xs.length === 2 && xs[0].dataset.frame === xs[1].dataset.frame)
async function fit() {
  await page.evaluate(() => document.fonts.ready)
  const errors = await page.evaluate(() => {
    const overflow = [...document.querySelectorAll('.gqa,.gq-panel,.gqa *:not(select):not(input)')]
      .filter(x => x.clientWidth > 0 && x.scrollWidth > x.clientWidth + 2)
      .map(x => x.className)
    const path = document.querySelector('.gqa-path'),
      scrub = document.querySelector('.gqa-scrub')
    if (path && scrub && path.getBoundingClientRect().bottom > scrub.getBoundingClientRect().top + 1)
      overflow.push('progress overlays results')
    return overflow
  })
  assert.deepEqual(errors, [], JSON.stringify({ width: page.viewportSize().width, errors }))
}

async function current() {
  return page.evaluate(
    () =>
      new Promise((ok, fail) => {
        const req = indexedDB.open('playfold-studio')
        req.onsuccess = () => {
          const db = req.result
          if (!db.objectStoreNames.contains('work')) {
            db.close()
            return ok(null)
          }
          const r = db.transaction('work').objectStore('work').get('workspace')
          r.onsuccess = () => {
            const d = r.result?.space?.pipeline
            db.close()
            ok(d?.projects?.find(x => x.id === d.selected) || null)
          }
          r.onerror = () => fail(r.error)
        }
        req.onerror = () => fail(req.error)
      }),
  )
}

async function settled(no) {
  for (let i = 0; i < 170; i++) {
    const p = await current()
    if (p?.issue) throw Error(p.issue)
    if (p && !p.job && p.rounds[0]?.no === no) {
      checkLine(p, true)
      const r = p.rounds[0]
      assert(r.discovery)
      assert.equal(await recheck(r, undefined, p.media), r.tests)
      const quality = qualityBench(p)
      assert(!quality.productionReady && !quality.blind.returned)
      return p
    }
    await page.waitForTimeout(145)
  }
  throw Error('round ' + no + ' not persisted')
}
try {
  await page.goto(shell + '?showcase=voyage&surface=graph')
  await click('查看玩法创造')
  await enter()
  assert(await eq())
  assert.match(await text('.gqa-result'), /已合入 V05/)
  assert.match(await text('.gqa-human'), /有效 0 份/)
  await page.locator('.gqa-risk summary').click()
  assert.match(await text('.gqa-risk'), /96 → 144/)
  await page.locator('.gqa-risk summary').click()
  await fit()
  const before = Number(await page.locator('.gqa-pair canvas').first().getAttribute('data-frame'))
  await click('同步回放')
  await page.waitForFunction(
    n => Number(document.querySelector('.gqa-pair canvas')?.dataset.frame) < n,
    before,
  )
  await click('看分岔')
  await page.waitForFunction(
    n => Number(document.querySelector('.gqa-pair canvas')?.dataset.frame) === n,
    before,
  )
  assert(await eq())
  await click('接手这一步')
  await page.keyboard.press('f')
  await wait('.gqa-hands[data-keys=">F"]')
  assert(await btn('联动').isDisabled())
  await page.keyboard.press('j')
  assert.match(await text('.gqa-hands .gqa-note'), /获得星砂/)
  await click('回到分岔')
  await click('直行')
  await click('直行')
  assert.match(await text('.gqa-hands .gqa-note'), /获得护幕/)
  await click('返回对照')
  await click('看下一关')
  await wait('.gqa-doors canvas[data-frame]')
  assert.deepEqual(await page.locator('.gqa-doors strong').allInnerTexts(), ['续时开门', '未开门'])
  await fit()
  await click('不停')
  assert.deepEqual(await page.locator('.gqa-doors strong').allInnerTexts(), ['已开门', '已开门'])
  await click('7 秒')
  assert.deepEqual(await page.locator('.gqa-doors strong').allInnerTexts(), ['未开门', '未开门'])
  await click('返回航线')
  for (const i of [1, 2, 0]) {
    await page.locator('.gqa-tabs button').nth(i).click()
    assert((await page.locator('.gqa-tabs button').nth(i).getAttribute('aria-pressed')) === 'true')
    await fit()
  }
  await page.locator('.gqa-more summary').filter({ hasText: '多想一步' }).click()
  assert.match(await text('.gqa-more[open]'), /666/)
  assert.deepEqual(await page.locator('.gqa-more[open] td').allInnerTexts(), [
    '167',
    '303',
    '311',
    '210',
    '366',
    '377',
  ])
  await page.locator('.gqa-more summary').filter({ hasText: 'RSI 搜索过程' }).click()
  const [download] = await Promise.all([page.waitForEvent('download'), click('下载本轮记录')])
  const log = JSON.parse(await readFile(await download.path(), 'utf8'))
  await download.delete()
  assert.equal(log.discovery.audit.playback.verified, 20)
  assert.equal(log.discovery.audit.playback.future.flipped, 6)
  assert.equal(log.discovery.plan.tried, 36)
  assert.equal(log.ruleTest.returned, 0)
  assert.equal(log.ruleTest.control, '9btauo')
  assert.equal(log.ruleTest.candidate, '1yfjt10')
  assert.equal(log.discovery.audit.positions.after.distinctForks, 48)
  await page.locator('.gqa-study summary').click()
  assert.match(await text('.gqa-study'), /7596/)
  const [summary] = await Promise.all([page.waitForEvent('download'), click('下载实验汇总')])
  const study = JSON.parse(await readFile(await summary.path(), 'utf8'))
  await summary.delete()
  assert.equal(study.feedback.focused.solved, 52)
  assert.equal(study.multiple.guided.failed, 13)
  assert.equal(study.multiple.guided.executions, 4805)
  assert.equal(await current(), null)
  console.log('paired playback, hands-on controls, continuation and saved evidence OK')
  for (const width of [412, 375, 320, 768]) {
    await page.setViewportSize({ width, height: 814 })
    for (const title of ['首次创造', '后续改法', '定向反馈', '连续进化']) {
      await click(title)
      await fit()
    }
    await fit()
    await click('看下一关')
    await fit()
    await click('返回航线')
    await click('接手这一步')
    await fit()
    await click('返回对照')
  }
  await page.setViewportSize(desk)
  await page.getByLabel('自动进化轮数').selectOption('3')
  await btn('连跑 3 轮').waitFor()
  await page.getByLabel('自动进化轮数').selectOption('1')
  await click('再创造一轮')
  const next = await settled(6)
  assert(next.d.voyage.weave.otherwise)
  assert.equal(next.rounds[0].discovery.audit.lost, 0)
  assert.equal(new URL(page.url()).searchParams.get('showcase'), next.id)
  assert.match(await text('.gqa-result'), /已合入 V06/)
  await page.reload()
  await enter()
  assert.match(await text('.gqa-question'), /保留「金灯折光」/)
  await page.getByLabel('查看创造轮次').selectOption('5')
  assert.match(await text('.gqa-result'), /已合入 V05/)
  await page.getByLabel('查看创造轮次').selectOption('6')
  await page.keyboard.press('Escape')
  console.log('follow-up branch, saved project, reload and round switch OK')
  const prompt = page.getByRole('textbox', { name: '与制作人对话' })
  await prompt.fill('这轮新玩法有什么变化？')
  await prompt.press('Enter')
  await page
    .getByText(/个只看一步的策略/)
    .first()
    .waitFor()
  await prompt.fill('根据评测再创造一个新玩法，自动进化 3 轮')
  await prompt.press('Enter')
  const last = await settled(7)
  assert.deepEqual(last.d, next.d)
  assert.equal(last.rounds[0].gate, 'blocked')
  assert(last.rounds[0].discovery.audit.veto.length)
  await click('查看本轮对照')
  await enter()
  assert.match(await text('.gqa-question'), /保留 V06/)
  await fit()
  await page.keyboard.press('Escape')
  await page.goto(shell + '?showcase=voyage&surface=game')
  await click('查看玩法创造')
  await enter()
  await fit()
  assert.deepEqual(errors, [])
  console.log(engine.name(), 'producer request, rejected round, compact inspector OK')
} catch (e) {
  console.error(errors, page.url(), (await page.locator('body').innerText()).slice(0, 1250))
  throw e
} finally {
  await browser.close()
}
