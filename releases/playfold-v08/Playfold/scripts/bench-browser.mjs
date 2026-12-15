// Exercise the actual offline studio with an isolated workspace. No requests to
// the running service, remote models, production projects, or third-party media.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { resolve } from 'node:path'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { sightRead, signals } from '../src/pipeline/bench/sight.ts'
import { recheck } from '../src/pipeline/evolve.ts'
import { checkLine, portable, importLine } from '../src/pipeline/check.ts'
import { qualityBench } from '../src/pipeline/bench/report.ts'
const engine = process.env.PLAYFOLD_ENGINE === 'webkit' ? webkit : chromium
const browser = await engine.launch()
const dir = resolve('build/bench-' + engine.name())
await mkdir(dir, { recursive: true })
const errors = []
const graph = pathToFileURL(resolve('build/Playfold.html')).href + '?showcase=voyage&surface=graph&sample=73'
const desk = { width: 1512, height: 932 }
const page = await browser.newPage({ locale: 'zh-CN', viewport: desk, reducedMotion: 'reduce' })
page.setDefaultTimeout(17000)
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 170))
})
await page.route(/^https?:/, r => {
  errors.push(r.request().url())
  return r.abort()
})
const one = s => page.locator(s).first()
const show = s => one(s).waitFor()
const click = s => one(s).click()
const snap = async name => {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(155)
  await page.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' })
}
const dump = async (key, payload) =>
  writeFile(dir + '/' + key + '.json', JSON.stringify(payload, null, 2) + '\n')
const download = async button => {
  const [d] = await Promise.all([page.waitForEvent('download'), click(button)])
  const data = JSON.parse(await readFile(await d.path(), 'utf8'))
  await d.delete()
  return data
}
const close = async () => {
  await page.keyboard.press('Escape')
  await one('.gq-panel').waitFor({ state: 'detached' })
}
const say = async text => {
  await one('.pr-editor textarea').fill(text)
  await click('.pr-send')
}
const overflow = async () => {
  const problems = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '.gq-panel, .pc-sheet, .gq-node, .gq-node button, .gq-slice:not([hidden]) .gq-select,.gq-nav, .gq-lanes>div, .gq-toggle, .gq-actions, .gq-pick,.gq-case,.gq-entry,.gq-progress,.gq-entry strong,.gq-compare,.pc-flow,.pc-phase,.pc-roles',
      ),
    ]
      .filter(x => x.offsetWidth && x.scrollWidth > x.clientWidth + 2)
      .map(e => [e.className, e.clientWidth, e.scrollWidth]),
  )
  assert.deepEqual(problems, [], 'overflow at ' + page.viewportSize().width + ': ' + JSON.stringify(problems))
}
const project = () =>
  page.evaluate(
    () =>
      new Promise((ok, fail) => {
        const req = indexedDB.open('playfold-studio')
        req.onsuccess = () => {
          const db = req.result
          if (!db.objectStoreNames.contains('work')) {
            db.close()
            ok(null)
            return
          }
          const row = db.transaction('work').objectStore('work').get('workspace')
          row.onsuccess = () => {
            const a = row.result?.space?.pipeline
            db.close()
            ok(a?.projects?.find(p => p.id === a.selected) || null)
          }
          row.onerror = () => fail(row.error)
        }
        req.onerror = () => fail(req.error)
      }),
  )
const waitForVersion = async (n, round) => {
  for (let i = 0; i < 100; i++) {
    const p = await project()
    if (p && !p.job && p.versions[0]?.no === n && p.rounds[0]?.no === round) return p
    await page.waitForTimeout(180)
  }
  const p = await project()
  throw Error(
    'did not finish ' + JSON.stringify([p?.versions[0]?.no, p?.rounds[0]?.no, p?.issue, p?.stopped]),
  )
}
try {
  await page.goto(graph + '&bench=slice')
  await show('.gq-toggle')
  assert.equal(await page.locator('.gq-toggle').count(), 6)
  assert.match(await one('.gq-brief').innerText(), /暂缓正式生产/)
  await snap('overview')
  await one('.gq-select select').selectOption('2')
  await show('.gq-toggle')
  const comparison = await download('.gq-select .gq-link')
  assert.equal(comparison.baseline.version, 2)
  assert.equal(comparison.current.version, 4)
  await one('.gq-select select').selectOption('1')
  await show('.gq-toggle')
  await close()
  assert(!new URL(page.url()).searchParams.has('bench'))
  await snap('graph')
  await say('查看质量 Bench')
  await show('.pr-log:has-text("固定回归"),.pr-log:has-text("尚无同组盲测")')
  assert.equal(await project(), null)
  await click('.gq-phase:has-text("原型 Bench")')
  await show('.gq-lanes')
  await snap('prototype')
  assert.equal(await page.locator('.gq-lanes>div').count(), 4)
  for (const [width, height] of [
    [320, 684],
    [390, 844],
    [768, 1024],
    [950, 816],
    [1092, 766],
    [1280, 720],
    [1400, 828],
    [1512, 932],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(125)
    await overflow()
    await click('.gq-nav button:has-text("垂直切片")')
    await show('.gq-toggle')
    await overflow()
    await click('[data-metric=gameplay] .gq-toggle')
    await show('.gq-case')
    await overflow()
    await click('[data-metric=gameplay] .gq-toggle')
    if (width === 390) await snap('mobile')
    await click('.gq-nav button:has-text("玩法原型")')
  }
  await click('.gq-nav button:has-text("进化记录")')
  await one('.gq-select select').selectOption('2')
  assert.match(await one('.gq-context').innerText(), /从通关变为失败/)
  await snap('blocked')
  await click('.gq-list summary')
  assert.equal(await page.locator('.gq-list[open] p').count(), 6)
  await click('.gq-panel .pc-actions button:nth-child(2)')
  await show('.gq-caption:has-text("脚本测试与记录一致")')
  await click('.gq-nav button:has-text("垂直切片")')
  await click('.gq-actions button')
  await click('.gq-progress button')
  await show('.gq-status:has-text("停止")')
  await click('.gq-actions button')
  await show('.gq-status:has-text("复测完成")')
  await click('[data-metric=visual] .gq-toggle')
  await show('.gq-pick')
  await click('.gq-pick button:last-child')
  await one('.gq-pick').scrollIntoViewIfNeeded()
  await snap('sight')
  const before = await download('.gq-select .gq-link')
  assert.equal(before.local.warm.frames, 120)
  assert(!before.productionReady)
  assert(before.local.warm.frame > 0)
  await dump('before', before)
  const { train, test } = before.local.sight
  const views = [train, test].map(rows => signals.map(signal => sightRead(rows, signal).percent))
  assert(views.every(([a, b, c]) => c > a + 3 && c > b))
  await click('.gq-subline button')
  assert((await one('.gq-reel small').innerText()).includes('71'))
  await page.setViewportSize({ width: 320, height: 735 })
  // Wait for the responsive sidebar effect as we do in the viewport loop.
  await page.waitForFunction(() => document.querySelector('.pc-flow')?.clientWidth > 200)
  await overflow()
  await page.setViewportSize(desk)
  await click('.gq-nav button:has-text("进化记录")')
  await click('.gq-nav button:has-text("垂直切片")')
  await show('.gq-status:has-text("复测完成")')
  await click('.gq-actions .pc-primary')
  const upgraded = await waitForVersion(5, 5)
  checkLine(upgraded, true)
  const candidate = upgraded.rounds[0]
  assert.equal(candidate.from, 4)
  assert.equal(candidate.accepted, 5)
  assert.equal(upgraded.d.signal, 'stage')
  assert.equal(candidate.bench.prior.length, 1)
  assert.equal(candidate.bench.veto.length, 0)
  assert.equal(await recheck(candidate, undefined, upgraded.media), candidate.tests)
  const next = qualityBench(importLine(portable(upgraded)))
  assert(!next.local.warm)
  assert.deepEqual(next.local.sight, before.local.sight)
  assert.equal(next.receipts.original, undefined)
  await show('.gq-result:has-text("预警")')
  await snap('adopted')
  await click('.gq-entry')
  await show('.gq-toggle')
  const after = await download('.gq-select .gq-link')
  await dump('after', after)
  await dump('V05.playfold', portable(upgraded))
  assert.equal(after.current.version, 5)
  assert.deepEqual(after.pair.after, before.pair.after)
  assert.deepEqual(after.local.sight, before.local.sight)
  assert(!after.productionReady)
  await click('.gq-nav button:has-text("进化记录")')
  await show('.gq-reel')
  await click('.gq-subline button')
  await click('.gq-pick button:last-child')
  await snap('retest')
  await close()
  await click('.pf-export')
  const [game] = await Promise.all([
    page.waitForEvent('download'),
    page
      .getByRole('button', { name: /^独立游戏 HTML/ })
      .first()
      .click(),
  ])
  const gameFile = dir + '/V05.html'
  await game.saveAs(gameFile)
  await game.delete()
  const [evidence] = await Promise.all([
    page.waitForEvent('download'),
    page
      .getByRole('button', { name: /^进化证据 JSON/ })
      .first()
      .click(),
  ])
  const data = JSON.parse(await readFile(await evidence.path(), 'utf8'))
  await evidence.delete()
  assert.deepEqual(data.slice.bench.current, after.current)
  assert.equal(data.slice.bench.history.length, 5)
  await page.keyboard.press('Escape')
  const offline = await browser.newPage({ locale: 'zh-CN' })
  try {
    await offline.route(/^https?:/, r => {
      errors.push(r.request().url())
      return r.abort()
    })
    offline.on('pageerror', e => errors.push(e.message))
    await offline.goto(pathToFileURL(gameFile).href)
    await offline.getByRole('button', { name: '开始试玩', exact: true }).click()
    await offline.locator('canvas[data-frame]').first().waitFor()
    assert.deepEqual(await offline.evaluate(() => window.__TIDE__.d), upgraded.d)
  } finally {
    await offline.close()
  }
  await page.reload()
  await show('.pr-editor textarea')
  await say('运行 Bench')
  await show('.pr-log:has-text("本机采样单独记录")')
  const updated = await waitForVersion(5, 5)
  assert.equal(updated.book?.local?.warm.frames, 120)
  assert.equal(updated.book?.original?.frame, undefined)
  await say('按 Bench 进化一轮')
  await show('.pr-log:has-text("本轮优先检查")')
  await page.waitForFunction(() => document.querySelector('.pr-done')?.textContent.includes('6 轮'))
  const final = await project()
  checkLine(final, true)
  assert.equal(final.rounds[0].no, 6)
  assert.equal(final.rounds[0].bench.protocol, 'playfold-gqb-1')
  await page.goto(graph + '&bench=slice')
  await show('.gq-toggle')
  await click('.gq-actions .pc-primary')
  await show('.gq-progress:not([hidden])')
  await one('.gq-panel').waitFor({ state: 'detached' })
  await show('.gq-result:has-text("预警")')
  const auto = await waitForVersion(5, 5)
  assert.equal(auto.d.signal, 'stage')
  assert.equal(auto.rounds[0].bench.sight.test.length, test.length)
  await click('.gq-entry')
  await show('.gq-toggle')
  await click('[data-metric=fun] .gq-toggle')
  await click('[data-metric=fun] .gq-link')
  await one('.gq-panel').waitFor({ state: 'detached' })
  await page.waitForFunction(
    ([left, right]) => location.search.includes(left) && location.search.includes(right),
    [after.baseline.id, after.current.id],
  )
  assert.deepEqual(errors, [])
  const summary = {
    browser: engine.name(),
    version: browser.version(),
    protocol: after.protocol,
    views,
    baseline: before.current,
    current: after.current,
    script: after.pair.after,
    history: after.history[0].reason,
    chat: final.rounds[0].gate,
    ready: after.productionReady,
  }
  await dump('summary', summary)
  console.log(summary)
} catch (e) {
  console.error(errors, (await one('body').innerText()).slice(-530))
  await snap('failure')
  throw e
} finally {
  await browser.close()
}
