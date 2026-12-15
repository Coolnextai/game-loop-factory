// Launch only the built offline studio. No user workspace, server or model.
import { openNode } from './canvas-actions.mjs'
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'

const engine = process.env.PLAYFOLD_ENGINE === 'webkit' ? webkit : chromium
const b = await engine.launch({ headless: true })
const p = await b.newPage({
  locale: 'zh-CN',
  viewport: { width: 1560, height: 925 },
  reducedMotion: 'reduce',
})
const file = pathToFileURL(resolve('build/Playfold.html')).href
const output = resolve('build', 'levels-' + engine.name())
mkdirSync(output, { recursive: true })
const errors = []
await p.route(/^https?:/, r => {
  errors.push('network access')
  return r.abort()
})
p.on('pageerror', e => errors.push(e.message))
p.setDefaultTimeout(8500)
const get = s => p.locator(s).first()
const see = s => get(s).waitFor()
const click = s => get(s).click()
const press = name => p.getByRole('button', { name, exact: true }).first().click()
const snap = async name => {
  await p.mouse.move(0, 0)
  await p.evaluate(async () => {
    await document.fonts.ready
    await new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f)))
  })
  await p.screenshot({ path: output + '/' + name + '.png', animations: 'disabled' })
}
const say = async text => {
  const f = get('.pr-editor textarea')
  await f.fill(text)
  await f.press('Enter')
}
const close = async () => {
  await press('关闭试玩')
  await get('.td-player').waitFor({ state: 'hidden' })
}
const inspect = async (id, tag) => {
  await p.goto(file + '?layout=free&surface=graph&' + id)
  await see('.pf-blockout canvas[data-frame]')
  await see('.pf-shot canvas[data-room="3"]')
  assert.equal(await p.locator('.pf-board .pf-split').count(), 0)
  assert.equal(await p.locator('.pf-blockout').count(), 3)
  await snap(tag + '-start')
  for (const [i, part] of ['入门', '进阶', '终幕'].entries()) {
    const room = [0, 3, 5][i]
    await click('.pf-whiteboxes .pf-segments button:has-text("' + part + '")')
    await p.waitForFunction(
      room => [...document.querySelectorAll('.pf-blockout canvas')].every(c => +c.dataset.room === room),
      room,
    )
    const prints = await p.locator('.pf-blockout canvas').evaluateAll(els => els.map(c => c.toDataURL()))
    assert.equal(new Set(prints).size, 3, 'visually distinct candidate whiteboxes')
    for (const [j, code] of [...'ABC'].entries()) {
      await click('.pf-blockout[data-choice=' + code + ']')
      await see('.pf-wires g[data-branch="' + j + '"][data-selected=true]')
      await see('.pm-options button[aria-pressed=true]:has-text("' + code + '")')
      await see('.pf-shot[data-choice=' + code + '] canvas[data-room="' + room + '"]')
      await p.waitForFunction(() => {
        const a = document.querySelector('.pf-blockout[aria-pressed=true] canvas')
        const b = document.querySelector('.pf-shot canvas')
        return (
          a.dataset.frame === b.dataset.frame &&
          a.dataset.x === b.dataset.x &&
          a.dataset.room === b.dataset.room
        )
      })
      const name = await get('.pm-options [aria-pressed=true] strong').innerText()
      assert((await get('.pf-game').innerText()).includes(name))
      if (i === 1 && j === 1) await snap(tag + '-B')
      for (const [button, layer] of [
        ['.pf-whiteboxes .pf-mixbar button:first-child', 'blockout'],
        ['.pf-shot', 'rendered'],
      ]) {
        await click(button)
        await see(
          '.td-player[data-layer=' +
            layer +
            '] canvas[data-stage="' +
            room +
            '"][data-' +
            tag +
            '="' +
            i +
            '"]',
        )
        assert((await get('.td-player').innerText()).includes(name))
        await close()
      }
    }
  }
  console.log(engine.name(), tag, '9 matching whitebox/render pairs, 18 playable entries')
}
try {
  await inspect('create=tide', 'wind')
  await click('.pm-box .pf-title button')
  await see('.qe-panel[data-module=box]')
  await click('.qe-detail')
  await see('.pf-level-detail canvas[data-room="5"]')
  await click('.pf-level-picker .pf-lane-picker button:nth-child(2)')
  await click('.pf-level-picker .pf-segments button:nth-child(2)')
  await see('.pf-level-detail canvas[data-room="3"]')
  await snap('plan-level')
  await press('此处接管')
  await see('.td-player[data-screen=pause][data-layer=blockout] canvas[data-wind="1"]')
  await close()
  await press('返回制作管线')
  await see('.pf-blockout[data-choice=B][aria-pressed=true]')
  await inspect('showcase=spire&view=canvas', 'station')
  await see('.pm-build .pf-title:has-text("候选预演")')
  await click('.pm-build .pf-shot-select button:has-text("回到主线")')
  await see('.pf-shot[data-choice=main]')
  await say('试玩 B 的进阶白模')
  await see('.td-player[data-layer=blockout] canvas[data-station="1"]')
  await close()
  await say('查看 C 的终幕实机')
  await see('.pf-level-room canvas[data-room="5"]')
  await see('.pf-level-picker button[aria-pressed=true]:has-text("C")')
  await snap('candidate')
  await press('回到白模')
  await see('.pf-level-room canvas[data-room="5"][aria-label*="白模"]')
  await see('.pf-level-count:has-text("脚本跑通 3 / 3")')
  await snap('whitebox')
  await click('.pf-level-checks button:nth-child(1)')
  await see('.pf-level-room canvas[data-room="0"]')
  await click('.pf-level-checks button:nth-child(3)')
  await see('.pf-level-room canvas[data-room="5"]')
  await press('试玩主线白模')
  await see('.td-player[data-layer=blockout] canvas[data-stage="0"]')
  await close()
  await see('.pf-level-room canvas[data-room="5"]')
  await press('查看对应实机')
  await see('.pf-level-room canvas[data-room="5"][aria-label*="实机"]')
  await press('回到主线')
  await see('.pf-output-detail canvas[aria-label="实机场景回放"]')
  assert.equal(await p.locator('.pf-split').count(), 0)
  await p.reload()
  await openNode(p, '创作台')
  await see('.pf-blockout[data-choice=A][aria-pressed=true] em:has-text("主线")')
  await click('.pm-box .pf-title button')
  await see('.qe-panel[data-module=box]')
  await click('.qe-detail')
  await click('.pf-level-checks button:nth-child(3)')
  await see('.pf-level-room canvas[data-room="5"]')
  await press('查看对应实机')
  await see('.pf-output-detail canvas[aria-label="实机场景回放"][data-room="5"]')
  await p.goto(file + '?layout=free&surface=graph&showcase=wind&view=canvas')
  await see('.pf-whiteboxes .pf-title:has-text("共用布局")')
  await say('每套玩法是不是对应不同的白模？')
  await see('.pr-log:has-text("这组共用进阶关布局")')
  await p.goto(file + '?layout=free&surface=graph&showcase=tide')
  await see('.pf-blockout[data-choice=D]')
  await click('.pf-blockout[data-choice=D]')
  await see('.pf-shot[data-choice=D]')
  await click('.pf-whiteboxes .pf-mixbar button:first-child')
  await see('.td-player[data-layer=blockout] canvas[aria-label*="拾星撤离"]')
  await close()
  await click('.pm-box .pf-title button')
  await see('.qe-panel[data-module=box]')
  await click('.qe-detail')
  await see('.pf-level-room .pf-level-film canvas')
  await see('.pf-level-count:has-text("脚本跑通 4 / 4")')
  const widths = [1440, 1024, 920, 815, 768, 390, 320]
  for (const w of widths) {
    await p.setViewportSize({ width: w, height: 870 })
    await p.waitForTimeout(100)
    const over = await p.evaluate(() =>
      [
        ...document.querySelectorAll(
          '.pf-level-film,.pf-level-picker,.pf-level-actions,.pf-level-result,.pf-level-film .pf-track,.pf-level-room',
        ),
      ]
        .filter(n => n.scrollWidth > n.clientWidth + 2)
        .map(n => [n.className, n.scrollWidth - n.clientWidth]),
    )
    assert.deepEqual(over, [], String(w) + ' ' + JSON.stringify(over))
    if (w === 390) {
      await get('.pf-level-room').scrollIntoViewIfNeeded()
      await snap('mobile')
    }
  }
  assert.deepEqual(errors, [])
  console.log(
    engine.name(),
    'candidate previews, mainline preservation, fixed layouts, producer commands, room details and takeover verified',
  )
} catch (e) {
  await snap('failure')
  console.error(errors)
  throw e
} finally {
  await b.close()
}
