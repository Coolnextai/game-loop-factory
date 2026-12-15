// Built HTML only. No user storage, remote assets or service credentials.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { openNode } from './canvas-actions.mjs'

const engine = process.env.PLAYFOLD_ENGINE === 'webkit' ? webkit : chromium
const browser = await engine.launch({ headless: true })
const p = await browser.newPage({
  locale: 'zh-CN',
  viewport: { width: 1680, height: 975 },
  reducedMotion: 'reduce',
})
const file = pathToFileURL(resolve('build/Playfold.html')).href
const out = resolve('build', 'workspace-' + engine.name())
mkdirSync(out, { recursive: true })
const errors = []
p.setDefaultTimeout(8000)
await p.route(/^https?:/, r => {
  errors.push('Unexpected connection')
  return r.abort()
})
p.on('pageerror', e => errors.push(e.message))
const get = s => p.locator(s).first()
const see = s => get(s).waitFor()
const click = s => get(s).click()
const press = name => p.getByRole('button', { name, exact: true }).first().click()
const settle = () =>
  p.evaluate(async () => {
    await document.fonts.ready
    await new Promise(f => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(f))))
  })
const snap = async name => {
  await p.mouse.move(0, 0)
  await settle()
  await p.screenshot({ path: out + '/' + name + '.png', animations: 'disabled' })
}
const goto = async q => {
  await p.goto(file + '?layout=free&surface=graph&' + q)
  await see('.pf-board')
  await settle()
  assert.equal(await p.locator('.pf-top nav,.fl-footnav,.pf-pages,.pf-canvasLab').count(), 0)
  assert.doesNotMatch(await get('.pf-top').innerText(), /玩法实验室|平行试玩|乐趣评审|RSI|版本/)
  assert.equal(await p.locator('.pf-unit').count(), 7)
}
const board = '.pf-board[data-stage=production]'
const basis = () => get('.pf-diagram').evaluate(el => [el.style.transform, el.parentElement.scrollTop])
const layer = async (view, node) => {
  await see('.pf-workbench[data-detail="' + view + '"] .pf-focus[data-node="' + node + '"]')
  assert.equal(await p.locator('.pf-maplayer[inert][aria-hidden=true] .pf-board').count(), 1)
  await settle()
  assert(
    await get('.pf-inspector .pf-scroll').evaluate(e => e.scrollWidth <= e.clientWidth + 1),
    'wide panel ' + view,
  )
}
const leave = async (how = 'button') => {
  if (how === 'esc') await p.keyboard.press('Escape')
  else if (how === 'scrim') await get('.pf-shade').click({ position: { x: 5, y: 5 } })
  else await press(how === 'close' ? '关闭节点详情' : '返回画布')
  await see('.pf-maplayer:not([inert]) ' + board)
  await settle()
  assert.equal(await p.locator('.pf-focus').count(), 0)
}
const B = '.pf-design-card .pm-options button:nth-child(2)'
const scrub = 'input[aria-label="画布平行时间轴"]'
try {
  await goto('showcase=spire')
  await see(board + '[data-layout=wide]')
  assert.equal(await p.locator('.pf-tools .pf-action,.pr-task').count(), 0)
  assert.equal(await p.getByRole('button', { name: '再进化一轮', exact: true }).count(), 1)
  await see('.pf-shot canvas[data-frame]')
  assert.equal(await p.locator('.pf-workbench[data-detail]').count(), 0)
  await click(B)
  await click('.pf-whiteboxes .pf-segments button:nth-child(3)')
  await see('.pf-shot[data-choice=B] canvas[data-room="5"]')
  await snap('canvas')
  const surface = await get('.pf-diagram').elementHandle()
  await press('缩小画布')
  await press('平移画布')
  const r = await get(board).boundingBox()
  await p.mouse.move(r.x + 19, r.y + 20)
  await p.mouse.down()
  await p.mouse.move(r.x + 45, r.y + 49, { steps: 5 })
  await p.mouse.up()
  await press('选择节点')
  await get(scrub).press('ArrowRight')
  const frame = await get(scrub).inputValue()
  const transform = await basis()
  const retained = async () => {
    assert(await surface.evaluate(el => el.isConnected), 'original canvas was discarded')
    assert.deepEqual(await basis(), transform)
    assert.equal(await get(B).getAttribute('aria-pressed'), 'true')
    assert.equal(await get('.pf-whiteboxes .pf-segments [aria-pressed=true]').innerText(), '终幕')
    assert.equal(await get(scrub).inputValue(), frame)
  }
  await openNode(p, '玩法实验室')
  await layer('lab', 'design')
  await see('.pf-unit-design[data-source]')
  await see('.iv-choice button:nth-child(2)[aria-pressed=true]')
  await snap('design')
  await press('放大节点窗口')
  await see('.pf-focus.is-wide')
  assert.equal(await p.locator('.pf-board[data-spot]').count(), 0)
  await press('还原节点窗口')
  await leave('esc')
  await retained()
  assert(await get('.pf-rule-open').evaluate(el => el === document.activeElement), 'focus restore')
  for (const target of ['.pf-trial-card .pf-title button:first-child', '.pf-pair-link']) {
    await click(target)
    if (target.includes('pf-title')) {
      await see('.qe-panel[data-module=trial]')
      await click('.qe-detail')
    }
    await layer('parallel', 'trial')
    for (const [key, value] of [
      ['B', 'sigil-1'],
      ['A', 'sigil-0'],
    ]) {
      assert.equal(await get('select[aria-label="' + key + ' 版本或原型"]').inputValue(), value)
    }
    assert.equal(await get('input[aria-label="双屏时间轴"]').inputValue(), frame)
    assert.deepEqual(await p.locator('.pf-ab-choice > b').allInnerTexts(), ['B', 'A'])
    assert.deepEqual(await p.locator('.pf-ab-result button').allInnerTexts(), ['接管 B', '接管 A'])
    assert((await get('.pf-keys b').innerText()).startsWith('B'))
    await snap('parallel')
    if (target === '.pf-pair-link') {
      await get('input[aria-label="双屏时间轴"]').press('ArrowRight')
      await leave('esc')
    } else await leave('close')
    await retained()
  }
  await openNode(p, '乐趣评审')
  await layer('fun', 'trial')
  await see('.iv-verdict')
  for (const [k, initial] of [
    ['左版', 'B'],
    ['右版', 'A'],
  ]) {
    assert((await get('select[aria-label="' + k + '"] option:checked').innerText()).startsWith(initial))
  }
  await snap('review')
  await leave('scrim')
  await retained()
  console.log(
    engine.name(),
    'selected branch, challenge, camera, focus, comparison frame and blind-test pair preserved',
  )
  for (const [name, view, node, marker] of [
    ['版本', 'versions', 'build', '.pf-version'],
    ['内容制作', 'assets', 'content', '.pf-world'],
    ['RSI 进化', 'rsi', 'rsi', '.pf-result'],
  ]) {
    await openNode(p, name)
    await layer(view, node)
    await see('.pf-inspector ' + marker)
    await snap(view)
    await leave()
    await retained()
  }
  await press('制作记录')
  await press('回看制作')
  await see('.pf-rewind')
  await press('退出回看')
  await see(board)
  await goto('showcase=tide')
  await snap('classic')
  await openNode(p, '玩法设计')
  await layer('mechanics', 'design')
  await see('.pf-branch-detail')
  await leave()
  await openNode(p, '玩法实验室')
  await layer('lab', 'design')
  await leave()
  await goto('showcase=wind&view=assets&item=box')
  await layer('assets', 'box')
  await see('.pf-level-room')
  await snap('box')
  await leave()
  await goto('showcase=wind&view=parallel&v1=wind-2&v2=wind-0&at=72')
  await layer('parallel', 'trial')
  assert.equal(await get('input[aria-label="双屏时间轴"]').inputValue(), '72')
  assert.deepEqual(await p.locator('.pf-ab-choice > b').allInnerTexts(), ['C', 'A'])
  await get('.pf-ab-choice select').selectOption('wind-0')
  assert.deepEqual(await p.locator('.pf-ab-choice > b').allInnerTexts(), ['左', '右'])
  await leave()
  console.log(
    engine.name(),
    'version history, art, evolution, replay, classic projects and deep links passed',
  )
  for (const width of [1366, 1024, 768, 390, 320]) {
    await p.setViewportSize({ width, height: width > 800 ? 836 : 844 })
    await goto('showcase=wind')
    await see(board)
    await snap('canvas-' + width)
    assert(await get('.pf-top').evaluate(e => e.scrollWidth <= e.clientWidth + 1), 'header width ' + width)
    assert(
      await get('.pf-toolbar').evaluate(e => e.scrollWidth <= e.clientWidth + 1),
      'toolbar width ' + width,
    )
    if (width <= 768) {
      await get('.pf-review-link').scrollIntoViewIfNeeded()
      await settle()
      const start = await basis()
      assert(start[1] > 0, 'scroll precondition')
      await openNode(p, '乐趣评审')
      await layer('fun', 'trial')
      await snap('review-' + width)
      await leave()
      assert.deepEqual(await basis(), start)
    }
    await click(B)
    await openNode(p, '玩法实验室')
    await layer('lab', 'design')
    await see('.iv-choice button:nth-child(2)[aria-pressed=true]')
    await snap('design-' + width)
    await leave()
    for (const [name, view, node] of [
      ['版本', 'versions', 'build'],
      ['平行试玩', 'parallel', 'trial'],
      ['RSI 进化', 'rsi', 'rsi'],
    ]) {
      await openNode(p, name)
      await layer(view, node)
      if (width === 390) await snap(view + '-' + width)
      await leave()
    }
    if (width === 390) {
      await press('展开制作人对话')
      await press('另起需求')
      await see('.pm-workspace')
      await p.keyboard.press('Escape')
      await see('.pm-maplayer')
      assert.equal(await p.locator('.pf-top nav,.fl-footnav,.pf-pages').count(), 0)
    }
    console.log(engine.name(), width, 'px')
  }
  assert.deepEqual(errors, [])
  console.log(engine.name(), 'workspace passed with no page errors or network requests.')
} catch (e) {
  await snap('failed')
  console.log('page errors', errors)
  throw e
} finally {
  await browser.close()
}
