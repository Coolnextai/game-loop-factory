// Black-box test for the V07 release export. No simulation hooks, injected grades or
// synthetic receipts. It expects the bundled V07 example's chart and standard grid.
import { chromium, webkit } from 'playwright'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const env = process.env
const web = env.ENGINE === 'webkit',
  phone = !!env.PHONE,
  flat = !!env.FLAT
const width = phone ? 390 : 1440,
  height = phone ? 844 : 864
const testURL =
  env.LINK ||
  pathToFileURL(env.FILE ? resolve(env.FILE) : fileURLToPath(new URL('../dist/index.html', import.meta.url)))
    .href
const b = await (web ? webkit : chromium).launch(web ? {} : { channel: env.CHANNEL || 'chromium' })
const errors = [],
  requests = []
const p = await b.newPage({ viewport: { width, height }, hasTouch: phone })
const shot = async name => {
  if (!env.SHOTS) return
  mkdirSync(env.SHOTS, { recursive: true })
  await p.screenshot({ path: resolve(env.SHOTS, name + '.jpg'), quality: 91 })
}
try {
  p.setDefaultTimeout(18000)
  p.on('pageerror', e => errors.push(e.message))
  p.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 130))
  })
  p.on('request', r => {
    if (/^https?:/.test(r.url())) requests.push(r.url())
  })
  if (flat)
    await p.addInitScript(() => {
      const fn = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === 'webgl2' ? null : fn.call(this, type, ...args)
      }
    })
  const hit = async s => (phone ? p.locator(s).first().tap() : p.locator(s).first().click())
  const button = k => '[data-port="' + k + '"]'
  const step = k => hit(button(k))
  const mode = k => p.waitForSelector('#port[data-mode="' + k + '"]')
  const open = async () => {
    await p.goto(testURL)
    if (!env.LINK || !testURL.includes('chapter=port')) await hit('#enterPort')
    await mode('brief')
    assert.equal(await p.evaluate(() => typeof window.sim), 'undefined')
  }
  await open()
  await shot('brief')
  if (!env.LINK) {
    for (const [name, ask] of [
      ['convoy', '接回 6'],
      ['archive', '接回 4'],
      ['joint', '接回 5'],
    ]) {
      await step(name)
      assert((await p.locator('.pRequirement').textContent()).includes(ask))
    }
    if (await p.locator(button('cruise')).isVisible()) {
      await step('cruise')
      await step('raise')
      await step('stop')
      await step('lower')
      await step('camera')
      await step('look')
      await step('quiet')
      await p.mouse.click(width * 0.45, height * 0.55)
      await step('back')
      await mode('brief')
    }
  }
  await step('begin')
  await mode('flying')
  await step('0')
  await p.waitForTimeout(480)
  await step('pause')
  await mode('paused')
  await open()
  await step('resume')
  await mode('flying')
  if (!env.NORMAL) await step('speed')
  const route = [0, 0, 1, 1, 2, 1, 0, 1]
  for (const [i, x] of route.entries()) {
    await p
      .locator('#pStep')
      .filter({ hasText: '0' + (i + 1) + ' / 08' })
      .waitFor()
    if (phone) await step(x)
    else await p.keyboard.press(String(1 + x))
    if (i === 7) {
      if (phone) await step('pair')
      else await p.keyboard.press('Space')
      assert.equal(await p.locator(button('pair')).getAttribute('aria-pressed'), 'true')
    }
    if ((i === 3 || i === 4) && (await p.locator(button('camera')).isVisible())) await step('camera')
    if (i === 2 || i === 3 || i === 7) {
      await p.waitForTimeout(650)
      await shot('gate-' + (i + 1))
    }
  }
  await mode('end')
  const title = await p.locator('#portSheet h2').textContent()
  assert.equal(title, '两岸灯火')
  await shot('finish')
  await step('retry')
  await mode('flying')
  assert((await p.locator('#pStep').textContent()).includes('01 / 08'))
  await step('leave')
  await p.waitForSelector('#home')
  if (!env.LINK) assert.deepEqual(requests, [])
  assert.deepEqual(errors, [])
  const record = {
    engine: web ? 'webkit' : 'chromium',
    view: [width, height],
    phone,
    flat,
    offline: !env.LINK,
    errors,
    route: route.map(x => x + 1),
    dual: 8,
    title,
    checkpoint: true,
    retry: true,
  }
  if (env.REPORT) writeFileSync(env.REPORT, JSON.stringify(record, null, 2))
  console.log(record)
} catch (e) {
  await shot('error')
  console.error(errors)
  throw e
} finally {
  await b.close()
}
