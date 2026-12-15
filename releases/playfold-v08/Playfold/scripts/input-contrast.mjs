// Exercises the offline workstation only, in a throwaway profile with external requests disabled.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const engine = process.env.PLAYFOLD_ENGINE === 'webkit' ? webkit : chromium
const dir = resolve('build/contrast-' + engine.name())
mkdirSync(dir, { recursive: true })
const base = pathToFileURL(resolve('build/Playfold.html')).href
const browser = await engine.launch({ headless: true })
const p = await browser.newPage({
  viewport: { width: 1440, height: 910 },
  locale: 'zh-CN',
  reducedMotion: 'reduce',
})
const issues = []
let count = 0
p.setDefaultTimeout(12000)
p.on('pageerror', e => issues.push(e.message))
await p.route(/^https?:/, r => {
  issues.push('unexpected request')
  return r.abort()
})
const get = s => p.locator(s).first()
const click = async s => get(s).click()
const see = async s => get(s).waitFor()
const results = async n => see('.ci-body [data-results="' + n + '"]')
const state = async () => get('.iv-playfield canvas').evaluate(a => ({ ...a.dataset }))
const save = async name => {
  await p.evaluate(() => document.fonts.ready)
  await p.mouse.move(1, 1)
  await p.waitForTimeout(170)
  await p.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' })
}
async function check(name) {
  await p.evaluate(() => document.fonts.ready)
  for (const width of [1440, 1240, 1031, 957, 899, 768, 620, 430, 390, 360, 320]) {
    await p.setViewportSize({ width, height: width < 700 ? 850 : 910 })
    await get('.ci-example').evaluate(el => el.scrollIntoView({ block: 'center' }))
    const faults = await p.evaluate(async () => {
      await new Promise(end =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(end))),
      )
      const errors = []
      const editor = document.querySelector('.iv-pitch') && document.querySelector('.pr-editor textarea')
      if (editor?.clientWidth && editor.clientHeight < 125 && editor.scrollHeight > editor.clientHeight + 1)
        errors.push(['composer clip', editor.scrollHeight, editor.clientHeight])
      for (const svg of document.querySelectorAll('.ci-flights svg')) {
        const rect = svg.getBoundingClientRect()
        if (rect.width < 100 || rect.height < 78) errors.push(['undersized plot', rect.width, rect.height])
      }
      if (document.documentElement.scrollWidth > window.innerWidth + 1) errors.push('document width')
      for (const x of document.querySelectorAll(
        '.ci-example,.ci-example *,.iv-choice,.iv-choice button,.iv-choice small',
      )) {
        if (x.matches('.iv-choice small') && getComputedStyle(x).display === 'none')
          errors.push('hidden rule')
        if (x.clientWidth < 1 || !x.getBoundingClientRect().height || x instanceof SVGElement) continue
        if (x.scrollWidth > x.clientWidth + 3 && getComputedStyle(x).overflowX === 'visible')
          errors.push([x.className || x.tagName, x.scrollWidth, x.clientWidth])
      }
      return errors
    })
    if (faults.length) issues.push([name, width, faults])
    if ([1440, 957, 390].includes(width)) await save(name + '-' + width)
    count++
  }
  await p.setViewportSize({ width: 1440, height: 910 })
}
try {
  for (const id of ['spire', 'wind']) {
    await p.goto(base + '?showcase=' + id + '&view=lab')
    await see('.ci-toggle')
    await see('.iv-playfield canvas')
    const original = await state()
    const label = await get('.ci-toggle').textContent()
    assert(label.includes(id === 'spire' ? '同按 J，出现 3 种结果' : '从第 101 帧出现差异'), label)
    assert.equal(new Set(await p.locator('.iv-choice small').allTextContents()).size, 3)
    await click('.ci-toggle')
    await results(3)
    await check(id)
    if (id === 'spire') {
      assert.deepEqual(
        await p.locator('.ci-stars strong').allTextContents(),
        [4, 7, 1].map(i => '点亮第 ' + i + ' 格'),
      )
      await click('.ci-row button:has-text("起点")')
      await results(1)
      await click('.ci-bottom button:has-text("K")')
      await see('.ci-stars[data-step="1"]')
      await click('.ci-bottom button:has-text("←")')
      await results(1)
      await click('.ci-bottom button:has-text("J")')
      await results(3)
      assert.deepEqual(
        await p.locator('.ci-stars strong').allTextContents(),
        [4, 7, 1].map(i => '点亮第 ' + i + ' 格'),
      )
    } else {
      await see('.ci-flights[data-frame="117"]')
      assert.deepEqual(
        await p
          .locator('.ci-flights svg circle:last-child')
          .evaluateAll(a => a.map(c => Number(c.getAttribute('cx')))),
        [620, 290, 581],
      )
      const slider = get('.ci-scrub input')
      assert(await slider.evaluate(e => getComputedStyle(e).backgroundImage !== 'none'))
      assert(await slider.evaluate(e => getComputedStyle(e).backgroundSize.includes('4px')))
      await slider.focus()
      await p.keyboard.press('Home')
      await see('.ci-flights[data-frame="0"]')
      await results(1)
      for (const [button, n] of [
        ['原时机', 101],
        ['推迟 6 帧', 107],
        ['提前 6 帧', 95],
      ]) {
        await click('.ci-row button:has-text("' + button + '")')
        await click('.ci-scrub button')
        await see('.ci-flights[data-frame="' + n + '"]')
        await slider.focus()
        await p.keyboard.press('ArrowLeft')
        await results(1)
        await p.keyboard.press('ArrowRight')
        assert(Number(await get('.ci-flights').getAttribute('data-results')) > 1)
      }
    }
    assert.deepEqual(await state(), original)
    await click('.iv-choice button:nth-child(2)')
    await see('.ci-body .ci-focus b:has-text("B")')
    await click('.ci-toggle')
    assert.equal(await get('.ci-body').count(), 0)
    console.log(id, 'passed, canvas unchanged')
  }
  await p.goto(base + '?showcase=tide&create=tide')
  const draft = '做《长风》。我想让玩家自己找到两种解法，走错一步也能补救。操作由你决定。'
  const field = get('.pr-editor textarea')
  await field.fill(draft)
  await see('.pm-design .pm-directions')
  for (const [direction, cmp] of [
    ['星台解谜', 'stars'],
    ['风环动作', 'flights'],
  ]) {
    await click('.pm-design .pm-directions button:has-text("' + direction + '")')
    await see(cmp === 'flights' ? '.pm-routes' : '.pm-lights')
    assert.equal(await p.locator('.pm-outcomes button').count(), 3)
    assert.equal(await p.locator('.iv-playfield').count(), 0)
    if (cmp === 'flights') {
      await p.setViewportSize({ width: 1740, height: 954 })
      await p.waitForTimeout(160)
      await get('.pf-board').evaluate(e => (e.scrollTop = 0))
      await save('directions')
      await p.setViewportSize({ width: 1440, height: 910 })
    }
    await click('.pm-trial .pf-mixbar button:first-child')
    await see('.ci-toggle[aria-expanded=true]')
    await see('.ci-' + cmp)
    await results(3)
    await check('pitch-' + cmp)
    assert.equal(await field.inputValue(), draft)
    await click('.ci-toggle')
    await see('.ci-toggle[aria-expanded=false]')
    await click('.pm-back')
    await see('.pf-board[data-stage=plan]')
  }
  assert.deepEqual(issues, [])
  console.log(
    'Verified both shared input controls, two generated directions, and',
    count,
    'viewport checks',
    engine.name(),
  )
} catch (e) {
  console.error('Issues', issues)
  await save('failed')
  throw e
} finally {
  await browser.close()
}
