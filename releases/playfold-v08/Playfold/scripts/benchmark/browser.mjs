// Offline workspace only. Review entries are explicit fixtures. No upload or live user data.
import { chromium, webkit } from 'playwright'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { checkLine } from '../../src/pipeline/check.ts'
import { grade, expert } from '../../src/pipeline/bench/review.ts'
import { qualityBench } from '../../src/pipeline/bench/report.ts'
import { recheck } from '../../src/pipeline/evolve.ts'
const engine = process.env.PLAYFOLD_ENGINE === 'webkit' ? webkit : chromium
const browser = await engine.launch()
const root = resolve('build/bench-core-' + engine.name())
await mkdir(root, { recursive: true })
const desk = { width: 1440, height: 900 }
const page = await browser.newPage({ viewport: desk, locale: 'zh-CN', reducedMotion: 'reduce' })
const errors = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 210))
})
page.setDefaultTimeout(12000)
await page.route(/^https?:/, r => {
  errors.push(r.request().url())
  return r.abort()
})
const shell = pathToFileURL(resolve('build/Playfold.html')).href
const sample = (name, tab) => shell + '?showcase=' + name + '&surface=graph&bench=' + tab
const one = s => page.locator(s).first()
const click = s => one(s).click()
const text = s => one(s).innerText()
const wait = s => one(s).waitFor()
const pick = (s, v) => one(s).selectOption(String(v))
const save = async s => {
  const [file] = await Promise.all([page.waitForEvent('download'), click(s)])
  const data = JSON.parse(await readFile(await file.path(), 'utf8'))
  await file.delete()
  return data
}
async function snap(name) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(160)
  const failures = await page.evaluate(() =>
    Array.from(
      document.querySelectorAll('.pc-sheet,.gq-panel,.gqc,.gqc *:not(select),.gqc-entry,.gqc-disclosure'),
    )
      .filter(x => x.clientWidth > 0 && x.scrollWidth > x.clientWidth + 2 && x.tagName !== 'INPUT')
      .map(x => [x.className, x.clientWidth, x.scrollWidth]),
  )
  assert.deepEqual(failures, [], name + ' at ' + page.viewportSize().width + ' ' + JSON.stringify(failures))
  if (name) await page.screenshot({ path: root + '/' + name + '.png', animations: 'disabled' })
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
async function inspect() {
  await page.goto(sample('voyage', 'proof'))
  await wait('.gqc-frame canvas[data-frame="549"]')
  await snap('proof')
  const actual = () =>
    page.locator('.gqc-shots [data-good]').evaluateAll(es => es.map(x => x.dataset.good === 'true'))
  assert.deepEqual(await actual(), [false, true])
  assert.match(await text('.gqc-disclosure summary'), /7 \/ 7/)
  await click('.gqc-switch')
  assert.deepEqual(await actual(), [false, false])
  assert.match(await text('.gqc-disclosure summary'), /6 \/ 7/)
  await snap('ablated')
  await click('.gqc-switch')
  await click('.gqc-params button:first-child')
  assert.deepEqual(await actual(), [true, true])
  await click('.gqc-params .gqc-segment button:nth-child(3)')
  assert.deepEqual(await actual(), [false, false])
  await click('.gqc-params button:nth-child(2)')
  await click('.gqc-scrub button')
  await wait('.gqc-scrub [aria-label="暂停回放"]')
  await page.waitForFunction(() => Number(document.querySelector('.gqc-frame canvas')?.dataset.frame) < 500)
  await click('.gqc-scrub button')
  await page.locator('.gqc-scrub input').press('Home')
  await wait('.gqc-frame canvas[data-frame="0"]')
  await page.locator('.gqc-scrub input').press('End')
  await wait('.gqc-frame canvas[data-frame="549"]')
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: width < 375 ? 648 : 844 })
    await snap(width === 390 ? 'mobile' : null)
    await click('.gqc-head button:has-text("新旧对照")')
    assert.match(await text('.gqc-study'), /504/)
    await snap(width === 390 ? 'mobile-study' : width === 1280 ? 'comparison' : null)
    await click('.gqc-method button')
    assert.match(await text('.gqc-study'), /2016/)
    assert.match(await text('.gqc-study'), /48 轮选版完全一致/)
    await snap(width === 390 ? 'mobile-selection' : width === 1280 ? 'selection' : null)
    if (width === 1280) {
      assert.equal((await save('.gqc-study .gq-link')).fresh.rounds, 48)
      await click('.gqc-study button:has-text("全部")')
      assert.match(await text('.gqc-study'), /120 轮中有 1 轮选版不同/)
      await click('.gqc-study button:has-text("新项目")')
    }
    await click('.gqc-method button')
    await click('.gqc-study button:has-text("全部")')
    assert.match(await text('.gqc-study'), /1260/)
    if (width === 1280) assert.equal((await save('.gqc-study .gq-link')).fresh.after.clears, 504)
    await click('.gqc-head button:has-text("人工评审")')
    await snap(width === 390 ? 'mobile-review' : null)
    await click('.gqc-head button:has-text("取舍验证")')
  }
  await click('.gqc-head>button')
  await wait('.gq-toggle')
  await snap('overview')
  const out = await save('.gq-select .gq-link')
  assert.equal(out.review.result.Q, null)
  assert.equal(out.mechanisms.switch.changed, true)
  assert.equal(out.mechanisms.candidate.length, 7)
  await click('.gq-nav button:last-child')
  await wait('.gqc-disclosure')
  await pick('.gq-select select', 2)
  await click('.gqc-disclosure summary')
  assert.match(await text('.gqc-disclosure'), /跨局来信/)
  await snap('history')
  await click('.gq-nav button:first-child')
  await click('.gqc-entry')
  await wait('.gqc-shots')
  await click('.gqc-head>button')
  await wait('.gq-lanes')
  await page.keyboard.press('Escape')
  await one('.gq-panel').waitFor({ state: 'detached' })
  assert.equal(await current(), null)
  for (const name of ['wind', 'spire', 'voyage&sample=73']) {
    await page.goto(sample(name, 'proof'))
    await wait('.gqc-frame canvas[data-frame]')
    await snap(name.split('&')[0])
    if (name === 'wind' || name === 'spire') assert.deepEqual(await actual(), [true, false])
  }
}
async function manual() {
  await page.setViewportSize(desk)
  await page.goto(sample('voyage', 'review'))
  await wait('.gqc-review')
  await pick('.gqc-gates select', 0)
  await one('input[aria-label="证据索引"]').fill('FIXTURE · no player')
  assert.match(await text('.gqc-meta'), /门槛失败/)
  await pick('.gqc-gates select', 1)
  const packet = await save('.gqc-foot button:has-text("导出")')
  assert.equal(packet.ratings.g1, 1)
  const load = async data =>
    page.locator('.gqc-foot input[type=file]').setInputFiles({
      name: 'fixture.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    })
  await load({ ...packet, edition: 'not-this-build' })
  await wait('.gqc-review [role=status]')
  assert.match(await text('.gqc-review [role=status]'), /不匹配/)
  const row = { evidence: 'SYNTHETIC • TEST ONLY', g1: 1, g2: 1, g3: 1, p1: 3, p2: 3, p3: 3 }
  for (const k of expert) row['r1_' + k] = row['r2_' + k] = 3
  row.r1_D01 = 0
  row.r2_D01 = 4
  await load({ version: '1.0', data: { 'A-P01-1': { g1: 0 }, 'F-P10-3': row } })
  await wait('.gqc-import select')
  await pick('.gqc-import select', 1)
  await click('.gqc-import button:has-text("确认载入")')
  assert.match(await text('.gqc-meta'), /待复核/)
  await pick('.gqc-step select', 1)
  await pick('select[aria-label="复核人"]', 3)
  assert.match(await text('.gqc-meta'), /优先复测/)
  await snap('review')
  await pick('.gqc-step select', 10)
  await pick('select[aria-label="玩家 2"]', '')
  assert.match(await text('.gqc-meta'), /缺玩家分/)
  await pick('select[aria-label="玩家 2"]', 3)
  const before = await save('.gqc-foot button:has-text("导出")')
  assert.equal(grade(before.ratings).Q, 75)
  assert.equal(await current(), null)
  await click('.gqc-save')
  let p
  for (let i = 0; i < 50; i++) {
    p = await current()
    if (p?.book?.review) break
    await page.waitForTimeout(100)
  }
  assert(p?.book?.review)
  checkLine(p, true)
  for (const r of p.rounds) assert.equal(await recheck(r, undefined, p.media), r.tests)
  const report = qualityBench(p)
  assert.equal(report.review.result.Q, 75)
  assert.equal(report.review.record.slot, 'F-P10-3')
  assert(!report.productionReady && !report.blind.returned)
  await page.reload()
  if (!(await one('.gqc-review').isVisible())) {
    await page.goto(shell + '?project=' + p.id + '&surface=graph&bench=review')
  }
  await wait('.gqc-review')
  assert.match(await text('.gqc-meta'), /75/)
}
try {
  await inspect()
  await manual()
  assert.deepEqual(errors, [])
  const log = {
    engine: engine.name(),
    version: browser.version(),
    widths: [320, 390, 768, 1280, 1440],
    offline: true,
    syntheticReview: true,
    players: 0,
    errors,
  }
  await writeFile(root + '/summary.json', JSON.stringify(log, null, 2) + '\n')
  console.log(log)
} catch (e) {
  console.error(errors, (await text('body')).slice(-415))
  await page.screenshot({ path: root + '/error.png' })
  throw e
} finally {
  await browser.close()
}
