// All generated answers live in this temporary test context. Never load the user's saved library.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { surveySeed, testRun, readSheet } from '../src/tide/survey.ts'
import { replay } from '../src/tide/pilot.ts'
import { RIGHT, LEFT, J, K } from '../src/tide/world.ts'
import { judge } from '../src/pipeline/enjoy.ts'
import { fingerprint } from '../src/tide/design.ts'
import { designControl } from '../src/pipeline/hypothesis.ts'
import { offersOf } from '../src/pipeline/concepts.ts'
import sample from '../src/pipeline/spire.json' with { type: 'json' }
const left = offersOf(sample)[1].d
const right = designControl(sample, left)
const pair = { a: left, b: right }
function play(d, n, extra = false) {
  const keys = Array(347).fill(0)
  ;[RIGHT, J, K, LEFT, J, K, RIGHT].forEach((k, i) => {
    keys[4 + i * 38 + (i === 1 ? n % 31 : i === 2 ? Math.floor(n / 31) : 0)] = k
  })
  return testRun(replay(d, surveySeed + (extra ? 313 : 0), keys), keys)
}
function fixture(i) {
  const reversed = i % 2
  const both = [play(left, i), play(right, i + 100)]
  const choice = reversed ? 'a' : 'b'
  const answer = {
    format: 'playfold-tide-pair-1',
    runs: reversed ? both.reverse() : both,
    choice,
    enjoy: i < 24 ? choice : reversed ? 'b' : 'a',
    again: { side: choice, run: play(right, i + 217, true) },
    ratings: { depth: choice },
  }
  return answer
}
const rows = Array.from({ length: 32 }, (_, i) => fixture(i))
const summary = rows.map(answer => readSheet(pair, answer))
assert.equal(judge(summary).call, 'b')
assert.equal(judge(summary.slice(16)).call, 'mixed')
if (process.argv.includes('--data')) {
  console.log('Fixtures validated', fingerprint(left), fingerprint(right))
  process.exit(0)
}
const base = pathToFileURL(resolve('build/Playfold.html')).href
const ported = '?showcase=spire&view=fun&control=2&batches=1'
const engine = process.env.PLAYFOLD_ENGINE === 'webkit' ? webkit : chromium
const extended = process.argv.includes('--sizes')
const output = resolve('build/replication-' + engine.name())
mkdirSync(output, { recursive: true })
const b = await engine.launch({ headless: true })
const p = await b.newPage({
  locale: 'zh-CN',
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
  acceptDownloads: true,
})
const faults = []
let count = 0
p.setDefaultTimeout(7200)
p.on('pageerror', e => {
  faults.push(e.message)
  console.warn(e.stack)
})
await p.route(/^https?:/, r => {
  faults.push('unexpected network access')
  r.abort()
})
const btn = name => p.getByRole('button', { name, exact: true }).first()
const click = name => btn(name).click()
async function say(text) {
  const t = p.locator('.pr-editor textarea').first()
  await t.fill(text)
  await t.press('Enter')
}
async function phase(s) {
  await p.locator('.iv-replica[data-phase=' + s + ']').waitFor()
}
async function snap(name) {
  await p.evaluate(() => document.fonts.ready)
  await p.waitForTimeout(170)
  await p.screenshot({ path: output + '/' + name + '.png', animations: 'disabled' })
}
const allSizes = [
  [1440, 900],
  [1100, 705],
  [900, 768],
  [731, 704],
  [844, 390],
  [643, 768],
  [430, 912],
  [390, 844],
  [360, 810],
  [320, 684],
]
async function sizes(stage) {
  const sizes = extended ? allSizes : [allSizes[0], allSizes[7]]
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height })
    await p.waitForFunction(w => innerWidth === w, width)
    await p.evaluate(
      () =>
        new Promise(resolve =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve(1)))),
        ),
    )
    const issue = await p.evaluate(() => {
      const nodes = document.querySelectorAll(
        '.iv-replica,.iv-replica button,.iv-replica span,.iv-replica p,.iv-replica .rp-grid > div,.iv-replica .rp-picker,.iv-verdict,.iv-replica .rp-outcomes>div,.iv-replica summary',
      )
      return [...nodes].flatMap(n => {
        const box = n.getBoundingClientRect()
        if (!n.offsetWidth || !box.height) return []
        return (n.scrollWidth > n.clientWidth + 2 && n.clientWidth) ||
          box.x < -1 ||
          box.right > innerWidth + 1
          ? [[n.className, n.clientWidth, n.scrollWidth, n.textContent.slice(0, 18)]]
          : []
      })
    })
    if (issue.length) faults.push({ stage, width, issue })
    count++
    if (width === 1440 || width === 390) {
      await p.locator('.rp-toggle').evaluate(n => n.scrollIntoView({ block: 'start' }))
      await snap(stage + '-' + width)
    }
  }
  await p.setViewportSize({ width: 1440, height: 900 })
}
async function assign(n, answers) {
  await p.getByLabel(n + '原始答卷').setInputFiles(
    answers.map((data, i) => ({
      name: 'test-' + i + '.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    })),
  )
}
try {
  await p.goto(base + ported)
  await phase('plan')
  assert.equal(await p.locator('.iv-pair select').first().inputValue(), fingerprint(left))
  assert.equal(await p.locator('.iv-pair select').last().inputValue(), fingerprint(right))
  await p.locator('.rp-study summary').click()
  await p.locator('.rp-grid:has-text("0.12%")').waitFor()
  await sizes('plan')
  await click('16 份')
  await p.locator('.rp-grid:has-text("0.16%")').waitFor()
  await click('锁定两批 · 共 32 份')
  await phase('sealed')
  assert(await btn('本机盲测').isDisabled())
  await sizes('sealed')
  await click('取消计划')
  await click('确认取消')
  await phase('plan')
  await say('如何进行分批复验，每批 16 份吗？')
  await p.locator('.pr-log:has-text("事先约定数量")').waitFor()
  await phase('plan')
  await say('开启分批复验，每批 16 份')
  await phase('sealed')
  await p.locator('.pr-log:has-text("已约定分批复验")').waitFor()
  await p.waitForTimeout(630)
  await p.reload()
  await phase('sealed')
  await assign('首批', rows.slice(0, 14))
  await p.locator('.rp-error:has-text("14 份")').waitFor()
  await assign('首批', rows.slice(0, 16))
  assert(await btn('同时核验并揭晓').isDisabled())
  assert.equal(await p.locator('.rp-outcomes').count(), 0)
  await assign('复测', rows.slice(0, 16))
  await click('同时核验并揭晓')
  await p.locator('.rp-error:has-text("重复")').waitFor()
  await phase('sealed')
  await assign('复测', rows.slice(16))
  await click('同时核验并揭晓')
  await phase('done')
  await p.locator('.iv-verdict[data-call=mixed]').waitFor()
  const words = await p.locator('.rp-outcomes').innerText()
  assert.match(words, /首批.*支持右版.*复测.*暂不选版.*两批合并.*支持右版/s)
  assert.equal(await btn('交给 RSI 复验').count(), 0)
  await sizes('done')
  await p.waitForTimeout(470)
  await p.reload()
  await phase('done')
  const [download] = await Promise.all([p.waitForEvent('download'), click('评审报告')])
  const json = JSON.parse(readFileSync(await download.path(), 'utf8'))
  assert(json.replicationPlan.phase === 'complete' && json.replicationPlan.perGroup === 16)
  assert.equal(json.result.call, 'mixed')
  assert.equal(json.result.replication.first.call, 'b')
  assert.equal(json.result.replication.second.call, 'mixed')
  assert.equal(json.result.replication.pooled.call, 'b')
  assert.equal(json.result.replication.winner, null)
  assert(!JSON.stringify(json).includes(rows[0].runs[0].keys))
  await p.locator('.iv-pair>button').click()
  await p.locator('.rp-outcomes:has-text("支持左版")').waitFor()
  await p.locator('.iv-verdict[data-call=mixed]').waitFor()
  await say('这两批结果一致吗？')
  await p.locator('.pr-log:has-text("暂不选版")').waitFor()
  assert.deepEqual(faults, [])
  console.log(
    'Local only. Fixed cohorts, no early peek, language, reversal, validation, persistence, rejection, ' +
      count +
      ' viewport checks passed on ' +
      engine.name() +
      '.',
  )
} catch (e) {
  await snap('fault')
  console.error('Last state', p.url().split('?').pop(), (await p.locator('body').innerText()).slice(0, 760))
  throw e
} finally {
  await b.close()
  writeFileSync(output + '/result.json', JSON.stringify({ count, faults }, null, 2))
}
