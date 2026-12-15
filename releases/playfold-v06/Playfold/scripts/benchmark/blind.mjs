import { chromium, webkit } from 'playwright'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { fingerprint } from '../../src/tide/design.ts'
import { replay } from '../../src/tide/pilot.ts'
import { helmTrace } from '../../src/pipeline/bench/inventionProof.ts'
import { readSheet, testRun, surveySeed } from '../../src/tide/survey.ts'

const creation = process.argv.includes('--create')
const engine = process.env.PLAYFOLD_ENGINE === 'webkit' ? webkit : chromium
const top = resolve('build/Playfold.html'),
  blind = resolve('build/Playfold-blind-' + (creation ? 'rules-' : '') + engine.name() + '.html')
const p = JSON.parse(readFileSync(creation ? 'src/pipeline/voyage75.json' : 'src/pipeline/voyage74.json'))
const pair = { a: creation ? p.rounds[0].candidates[0].d : p.contrasts[0], b: p.d }
console.log(engine.name(), fingerprint(pair.a), fingerprint(pair.b))
const browser = await engine.launch()
const errors = []
const open = async name => {
  const page = await browser.newPage({
    acceptDownloads: true,
    viewport: { width: 1440, height: 960 },
    locale: 'zh-CN',
  })
  page.setDefaultTimeout(8500)
  page.on('pageerror', e => errors.push(e.message))
  await page.route(/^https?:/, r => {
    errors.push(r.request().url())
    return r.abort()
  })
  await page.goto(name)
  return page
}
const button = (t, name) => t.getByRole('button', { name, exact: true }).click()
const download = async (page, n) => {
  const [d] = await Promise.all([page.waitForEvent('download'), button(page, n)])
  const data = readFileSync(await d.path())
  await d.delete()
  return data
}
let stage, t
try {
  stage = await open(
    pathToFileURL(top).href +
      '?showcase=voyage&surface=graph&bench=' +
      (creation ? 'create' : 'study&sample=74'),
  )
  await stage.locator(creation ? '.gqa-human button' : '.gqc-study button:has-text("双版盲测")').click()
  await stage.locator('.iv-fun').waitFor()
  await stage.waitForFunction(
    ([l, r]) => [...document.querySelectorAll('.iv-pair select')].map(x => x.value).join(',') === l + ',' + r,
    [fingerprint(pair.a), fingerprint(pair.b)],
  )
  console.log('bench and paired selection ok')
  const doc = await download(stage, '导出双版盲测')
  for (const s of [p.q.brief, p.id, 'playfold-gqb-1']) assert(!doc.includes(s), 'metadata ' + s)
  writeFileSync(blind, doc)
  console.log('blind export OK', doc.length)
  t = await open(pathToFileURL(blind).href)
  await t.locator('.td-survey').waitFor()
  await t.setViewportSize({ width: 375, height: 780 })
  assert(await t.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await t.setViewportSize({ width: 1320, height: 900 })
  const pick = (group, label) =>
    t
      .getByRole('group', { name: group, exact: true })
      .getByRole('button', { name: label, exact: true })
      .click()
  for (const v of ['A', 'B']) {
    await button(t, '开始 ' + v + ' 版')
    await button(t, '开始试玩')
    const waitFrame = n =>
      t.waitForFunction(v => Number(document.querySelector('.td-arena canvas')?.dataset.frame) >= v, n, {
        timeout: 15000,
      })
    await waitFrame(18)
    const cast = creation && (await t.locator('.td-keyline').filter({ hasText: 'F 联动' }).count())
    for (const k of creation ? ['ArrowRight', cast ? 'f' : 'j', 'j'] : ['ArrowLeft', 'j', 'ArrowRight']) {
      await t.keyboard.press(k)
      await t.waitForTimeout(250)
    }
    await t.locator('.td-arena canvas:not([data-voyage])').waitFor()
    await t.keyboard.down('ArrowRight')
    for (let i = 0; i < 17; i++) {
      if ((await t.locator('.td-player[data-screen=play]').count()) === 0) break
      await t.keyboard.press(i === 5 ? 'Space' : 'j')
      await t.waitForTimeout(331)
    }
    await t.keyboard.up('ArrowRight')
    console.log(
      'QA fixture',
      v,
      await t
        .locator('canvas[data-frame]')
        .first()
        .evaluate(c => [c.dataset.frame, c.dataset.stage, c.dataset.scene]),
    )
    await waitFrame(305)
    if (await t.locator('.td-player[data-screen=play]').count()) await t.keyboard.press('p')
    await button(t, '完成这版试玩')
    await pick('单版感受', '可以停下')
  }
  await pick('影响选择的因素', '操作与反馈')
  await pick('再玩偏好', '差不多')
  await pick('实际乐趣', '差不多')
  await pick('视觉反馈', '差不多')
  await button(t, '确认选择')
  const data = await download(t, '不加玩，下载答卷')
  const result = readSheet(pair, JSON.parse(data))
  console.log(
    'replayed',
    result.first.exposed,
    result.second.exposed,
    result.first.rooms,
    result.second.rooms,
  )
  assert(result.first.exposed && result.second.exposed)
  assert.equal(result.choice, 'tie')
  if (creation)
    assert.deepEqual(
      JSON.parse(data)
        .runs.map(r => r.keys.includes('~'))
        .sort(),
      [false, true],
    )
  const file = { name: 'synthetic-test.json', mimeType: 'application/json', buffer: data }
  await stage
    .locator('input[aria-label=选择盲测答卷]')
    .setInputFiles([file, { ...file, name: 'same-fixture.json' }])
  await stage.locator('.iv-verdict[data-call=thin]').waitFor()
  await stage.getByText('1 份已核验', { exact: true }).first().waitFor()
  const votes = JSON.parse(await download(stage, '评审报告')).result
  assert.equal(votes.returned, 1)
  assert.equal(votes.all.preference.tie, 1)
  assert.equal(votes.all.again.skip, 1)
  assert.equal(votes.all.first, 1)
  assert.equal(votes.all.second, 1)
  if (creation) {
    // An honest player can finish the new version without discovering F.
    // Such an answer must remain visible in the full return count.
    const withoutCast = (d, pace) => {
      const keys = helmTrace('>JJ', pace, 310)
      return testRun(replay(d, surveySeed, keys), keys)
    }
    const missed = {
      format: 'playfold-tide-pair-1',
      runs: [withoutCast(pair.a, 29), withoutCast(pair.b, 31)],
      choice: 'a',
      enjoy: 'a',
      again: { side: 'skip' },
      ratings: {},
    }
    assert.equal(readSheet(pair, missed).second.exposed, false)
    await stage
      .locator('input[aria-label=选择盲测答卷]')
      .setInputFiles({ ...file, name: 'no-cast.json', buffer: Buffer.from(JSON.stringify(missed)) })
    await stage.getByText('核验了 2 份答卷').first().waitFor()
    const full = JSON.parse(await download(stage, '评审报告')).result
    assert.deepEqual([full.n, full.returned, full.direct.a, full.all.preference.a], [1, 2, 0, 1])
    const current = new URL(stage.url()).searchParams.get('showcase')
    assert(current && current !== 'voyage')
    const local =
      pathToFileURL(top).href + '?surface=graph&bench=create&showcase=' + encodeURIComponent(current)
    await stage.goto(local)
    await stage.locator('.gqa-ballots summary').click()
    assert.equal(await stage.locator('.gqa-ballots table').count(), 2)
    assert.match(await stage.locator('.gqa-ballots').innerText(), /候选有 1 份用出了变化/)
    await stage.setViewportSize({ width: 320, height: 800 })
    assert(await stage.locator('.gqa-ballots').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    console.log('all returned and eligible votes shown separately on the exact rule pair')
  }
  assert.deepEqual(errors, [])
  console.log('verified duplicate filter, thin sample gate, no network')
} catch (e) {
  console.log(errors)
  for (const pg of [stage, t])
    if (pg) console.log(pg.url(), (await pg.locator('body').innerText()).slice(-595))
  throw e
} finally {
  await browser.close()
}
