// Exercise the built, offline studio in a disposable profile. No access to the user's workspace.
import { openNode } from './canvas-actions.mjs'
import { strict as assert } from 'node:assert'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import { chromium, webkit } from 'playwright'

const engine = process.env.PLAYFOLD_ENGINE === 'webkit' ? webkit : chromium
const folder = resolve('build', 'pipeline-' + engine.name())
mkdirSync(folder, { recursive: true })
const browser = await engine.launch({ headless: true })
const p = await browser.newPage({
  viewport: { width: 1560, height: 935 },
  locale: 'zh-CN',
  reducedMotion: 'reduce',
})
const file = pathToFileURL(resolve('build/Playfold.html')).href
const errors = []
await p.route(/^https?:/, r => {
  errors.push('unexpected request')
  return r.abort()
})
p.on('pageerror', e => errors.push(e.message))
p.setDefaultTimeout(11200)
const get = s => p.locator(s).first()
const see = s => get(s).waitFor()
const click = s => get(s).click()
const button = name => p.getByRole('button', { name, exact: true }).first().click()
const field = get('.pr-editor textarea')
const selected = '.pm-options button[aria-pressed=true]'
const stage = '.pf-board[data-stage=plan]'
const canvas = '.pf-board[data-stage=production]'
const view = name => openNode(p, name)
const escape = () => p.keyboard.press('Escape')
const settle = () =>
  p.evaluate(async () => {
    await document.fonts.ready
    await new Promise(g => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(g))))
  })
const shot = async name => {
  await settle()
  await p.mouse.move(0, 0)
  await p.screenshot({ path: resolve(folder, name + '.png'), animations: 'disabled' })
}

async function inspectWires(label) {
  await settle()
  const facts = await get('.pf-board').evaluate((el, zoomed) => {
    const svg = el.querySelector('.pf-wires')
    if (!svg) return { bad: ['missing svg'] }
    const bad = []
    if (zoomed) {
      if (!['hidden', 'clip'].includes(getComputedStyle(el).overflowX) || el.scrollWidth <= el.clientWidth)
        bad.push('zoom must crop inside the board')
    } else if (el.scrollWidth - el.clientWidth > 1) bad.push('horizontal overflow')
    if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('viewport overflow')
    const units = [...el.querySelectorAll('.pf-unit')]
    const rects = Object.fromEntries(
      units.map(n => [
        n.dataset.key,
        n.querySelector(':scope > .pf-box,:scope > .pf-producer').getBoundingClientRect(),
      ]),
    )
    const inspect = (circle, k) => {
      // Check the rendered port. Some engines omit ancestor CSS scale in SVG getScreenCTM.
      const port = circle.getBoundingClientRect(),
        x = port.left + port.width / 2,
        y = port.top + port.height / 2
      if (port.width < 2 || port.height < 2) bad.push([k, 'invisible port'])
      const { left, top, right, bottom } = rects[k]
      if (
        x < left - 1.5 ||
        x > right + 1.5 ||
        y < top - 1.5 ||
        y > bottom + 1.5 ||
        Math.min(Math.abs(x - left), Math.abs(x - right), Math.abs(y - top), Math.abs(y - bottom)) > 1.5
      )
        bad.push([k, x, y, left, top, right, bottom])
    }
    for (const g of svg.querySelectorAll('g')) {
      const [a, b] = g.querySelectorAll('circle')
      inspect(a, g.dataset.from)
      inspect(b, g.dataset.to)
      if (g.querySelector('path').getTotalLength() < 9)
        bad.push([g.dataset.from, g.dataset.to, 'short route'])
    }
    const paths = [...svg.querySelectorAll('g[data-branch]')]
    const choices = el.querySelectorAll('.pm-options > button, .pm-classic > button, .pf-solo')
    if (paths.length !== choices.length) bad.push(['missing branches', paths.length, choices.length])
    if (paths.filter(x => x.dataset.selected === 'true').length !== 1) bad.push('unmarked branch')
    const fixed = [...svg.querySelectorAll('g:not([data-branch])')].map(
      g => g.dataset.from + '-' + g.dataset.to,
    )
    for (const k of [
      'producer-design',
      'rsi-content',
      'box-content',
      'box-build',
      'content-build',
      'build-trial',
      'trial-rsi',
      'rsi-design',
    ])
      if (!fixed.includes(k)) bad.push(['missing connection', k])
    if (!zoomed) {
      const root = svg.getBoundingClientRect()
      const scale = root.width / svg.clientWidth
      for (const line of svg.querySelectorAll('g>path:first-child')) {
        const { from, to } = line.parentElement.dataset
        for (let i = 1; i < 40; i++) {
          const p = line.getPointAtLength((line.getTotalLength() * i) / 40)
          const x = root.left + p.x * scale,
            y = root.top + p.y * scale
          const crossed = Object.keys(rects).find(
            k =>
              ![from, to].includes(k) &&
              rects[k].left < x - 1 &&
              rects[k].right > x + 1 &&
              rects[k].top < y - 1 &&
              rects[k].bottom > y + 1,
          )
          if (crossed) {
            bad.push(['wire crossing card', from, to, crossed])
            break
          }
        }
      }
    }
    const plot = el.querySelector('.pm-routes')
    if (plot && plot.getBoundingClientRect().width < 110) bad.push('undersized air plot')
    for (const node of el.querySelectorAll(
      '.pf-box,.pf-title,.pm-steps,.pm-probe,.pm-options,.pm-loop-end,.pm-footer',
    )) {
      if (node.scrollWidth > node.clientWidth + 2 || node.scrollHeight > node.clientHeight + 2)
        bad.push([node.className, node.scrollWidth - node.clientWidth, node.scrollHeight - node.clientHeight])
    }
    return {
      bad,
      nodes: units.length,
      connections: svg.querySelectorAll('g:not([data-branch])').length,
      loops: svg.querySelectorAll('.is-back').length,
    }
  }, label === 'zoom')
  assert.deepEqual(
    facts,
    { bad: [], nodes: 7, connections: 8, loops: 2 },
    label + ' ' + JSON.stringify(facts),
  )
}
async function drag(locator, x, y) {
  const box = await get(locator).boundingBox()
  assert(box, locator)
  const a = box.x + box.width / 2,
    b = box.y + box.height / 2
  await p.mouse.move(a, b)
  await p.mouse.down()
  await p.mouse.move(a + x, b + y, { steps: 8 })
  await p.mouse.up()
  await settle()
}
const pos = () => get('.pf-unit-design').evaluate(el => [el.style.left, el.style.top])
const link = () => get('.pf-wires [data-from=design] path').getAttribute('d')

try {
  await p.goto(file + '?layout=free&surface=graph&showcase=tide&view=lab')
  await button('新建需求')
  await see(stage + ' .pm-open-lab')
  assert.equal(await p.locator('.pf-top nav, .fl-footnav, .pf-pages').count(), 0)
  assert.equal(await p.locator('.iv-playfield,.ci-example,.iv-choice').count(), 0)
  await inspectWires('sample')
  assert.equal(await p.locator('.pf-wires [data-from=design][data-to=box]').count(), 3)
  assert.equal(await p.locator('.pf-unit-box .pf-blueprint canvas').count(), 3)
  assert.equal(await p.locator('.pf-unit-build .pf-shot canvas').count(), 1)
  assert.equal(await p.locator('.pf-split').count(), 0)
  await click('.pf-blockout[data-choice=C]')
  await see('.pf-wires [data-branch="2"][data-selected=true]')
  await see('.pm-options button[aria-pressed=true]:has-text("C")')
  await click('.pf-segments button:nth-child(3)')
  await see('.pf-shot[data-choice=C] canvas[data-room="5"]')
  await see('.pf-blockout[data-choice=C] canvas[data-room="5"]')
  assert.equal(
    await get('.pf-shot canvas').getAttribute('data-frame'),
    await get('.pf-blockout[data-choice=C] canvas').getAttribute('data-frame'),
  )
  await click('.pf-segments button:nth-child(2)')
  await click('.pf-blockout[data-choice=A]')
  await shot('sample')
  await click('.pm-options button:nth-child(2)')
  // Select immediately, before the deferred focus used by the sample button.
  // Pasting a new brief must replace the sample even across that frame boundary.
  await p
    .getByRole('button', { name: '用这个想法', exact: true })
    .first()
    .evaluate(async el => {
      el.click()
      await Promise.resolve()
      const box = document.querySelector('.pr-editor textarea')
      box.focus()
      box.select()
    })
  await see('.pm-workspace[data-state=ready]')
  const initialBrief = await field.inputValue()
  assert(initialBrief.includes('追风信使'))
  await see('.pm-commit:has-text("B")')
  await settle()
  await p.keyboard.insertText('做个多人联机游戏')
  assert.equal(await field.inputValue(), '做个多人联机游戏')
  await see('.pm-workspace[data-state=ask] .pm-ask')
  assert.equal(await p.locator('.pm-options button,.pm-build canvas').count(), 0)
  await field.fill(initialBrief)
  await see('.pm-workspace[data-state=ready] .pm-options')
  await field.fill('只用经典玩法，四种主线玩法。导演模式。')
  await see('.pr-modes [aria-pressed=true]:has-text("导演")')
  await see('.pf-planner:has-text("导演模式")')
  await click('.pr-modes button:has-text("专业")')
  await see('.pf-planner:has-text("专业模式")')
  await field.fill('只用经典玩法，四种主线玩法。全自动。')
  await see('.pr-modes [aria-pressed=true]:has-text("全自动")')
  await see('.pf-planner:has-text("全自动模式")')
  await see('.pm-workspace[data-state=classic] .pm-classic button')
  assert.equal(await p.locator('.pm-options').count(), 0)
  await click('.pm-classic button')
  await see('.td-player canvas')
  await button('关闭试玩')
  const brief = '做《长风》。我想让玩家自己找到两种解法，走错一步也能补救。操作由你决定。'
  await field.fill(brief)
  await see('.pm-workspace[data-state=pending]')
  await see('.pm-design .pm-directions')
  await click('.pm-design .pm-directions button:has-text("星台解谜")')
  await see('.pm-lights')
  await click('.pm-outcomes button:nth-child(2)')
  await see(selected + ':has-text("B")')
  await click('.pm-trial .pf-link')
  await see('.pm-inspector .ci-stars')
  await click('.ci-toggle')
  await escape()
  await see('.pm-maplayer:not([inert])')
  await click('.pm-design .pm-directions button:has-text("风环动作")')
  await see('.pm-routes')
  await click('.pm-options button:nth-child(3)')
  const choice = await get(selected + ' strong').innerText()
  await see('.pf-game small:has-text("' + choice + '")')
  await see('.pf-plantext:has-text("' + choice + '")')
  await see('.pm-air button[aria-pressed=true]:has-text("C")')
  await view('乐趣评审')
  await see('.pm-inspector .iv-aim')
  await view('创作台')
  await view('平行试玩')
  await see('.pm-inspector .ci-flights')
  await button('试玩 C')
  await see('.pm-inspector .iv-air canvas')
  await click('.iv-air canvas')
  await p.keyboard.down('ArrowRight')
  await p.waitForFunction(() => Number(document.querySelector('.iv-air canvas')?.dataset.frame) > 18)
  await p.keyboard.up('ArrowRight')
  await button('返回制作管线')
  await view('RSI 进化')
  await see('.pm-task-name:has-text("内容与体验进化")')
  await click('.pm-needs button:has-text("核心玩法确认")')
  await see('.pm-task-name:has-text("核心玩法确认")')
  await click('.pm-veil')
  await click('.pf-art-visual')
  await see('.qe-panel[data-module=scene]')
  await click('.qe-detail')
  await see('.pm-task-art')
  await click('.pm-needs button:has-text("主角与 NPC")')
  await see('.pm-task-name:has-text("主角与 NPC")')
  assert.equal(await p.locator('.pm-index-row button').count(), 24)
  await shot('assignment')
  await escape()
  await click('.pm-box .pf-title button:first-child')
  await see('.qe-panel[data-module=box]')
  await click('.qe-detail')
  await see('.pf-level-detail canvas[aria-label*="白模"]')
  await button('试跑白模')
  await see('.td-player:has-text("白模试跑")')
  assert.equal(await p.locator('.td-player [aria-label="切换实机"]').count(), 0)
  await button('关闭试玩')
  await button('返回制作管线')
  await click('.pm-build .pf-title button:first-child')
  await see('.qe-panel[data-module=build]')
  await click('.qe-detail')
  await see('.pf-level-detail canvas[aria-label*="实机"]')
  assert.equal(await p.locator('.pm-task-actions button:has-text("试跑白模")').count(), 0)
  await button('返回制作管线')
  await click('.pm-build .pf-playrow .btn')
  await see('.td-player [aria-label="切换白模"]')
  await button('关闭试玩')
  await see(stage)
  assert.equal(await field.inputValue(), brief)
  await click('.pr-modes button:has-text("导演")')
  await see('.pm-footer:has-text("确认")')
  await see('.pm-steps:has-text("导演确认")')
  await click('.pr-modes button:has-text("专业")')
  await see('.pm-footer:has-text("逐项执行")')
  await see('.pm-steps:has-text("手动选版")')
  await click('.pr-modes button:has-text("全自动")')
  await see('.pm-footer:has-text("自动制作")')
  await inspectWires('ready')
  await shot('choices')
  const zoom = await get('.pf-zoom').innerText()
  await button('放大画布')
  assert.notEqual(await get('.pf-zoom').innerText(), zoom)
  await inspectWires('zoom')
  await button('全部可见')
  assert.equal(await get('.pf-zoom').innerText(), zoom)
  const before = await pos(),
    path = await link()
  const title = '.pm-design .pf-title>span'
  await drag(title, 18, 30)
  assert.notDeepEqual(await pos(), before)
  assert.notEqual(await link(), path)
  await inspectWires('drag')
  await button('恢复布局')
  assert.deepEqual(await pos(), before)
  await button('平移画布')
  const transform = () => get('.pf-diagram').evaluate(n => n.style.transform)
  const home = await transform()
  await drag(title, 22, 18)
  assert.notEqual(await transform(), home)
  assert.deepEqual(await pos(), before)
  await button('恢复布局')
  await button('收起对话')
  await inspectWires('expanded')
  await button('继续对话')
  assert.equal(await field.inputValue(), brief)
  const sizes = [
    [1880, 1120],
    [1580, 680],
    [1536, 960],
    [1440, 868],
    [1366, 768],
    [1280, 720],
    [1180, 760],
    [1050, 820],
    [957, 730],
    [900, 780],
    [899, 782],
    [844, 390],
    [787, 960],
    [786, 960],
    [768, 1024],
    [600, 810],
    [440, 865],
    [390, 844],
    [360, 710],
    [320, 660],
  ]
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height })
    await inspectWires('width ' + width)
    if (width === 390) {
      await shot('mobile')
      await button('继续对话')
      await see('.pf-rail[role=dialog]')
      assert.equal(await field.inputValue(), brief)
      await click('.pr-jump')
      await click('.pm-open-lab')
      await see('.pm-inspector .iv-air canvas')
      await button('返回制作管线')
    }
  }
  await p.setViewportSize({ width: 1560, height: 935 })
  await see(stage + '[data-layout=wide]')
  await see(selected + ':has-text("' + choice + '")')
  await drag(title, 9, 18)
  const layout = await pos()
  assert.notDeepEqual(layout, before)
  await click('.pr-modes button:has-text("专业")')
  await see('.pm-commit:has-text("用 C 立项")')
  await click('.pr-advanced')
  await see('.pf-template:has-text("沿用 C")')
  await see('.pf-modepick [aria-pressed=true]:has-text("专业")')
  await get('.pf-field textarea').fill('换一个完全不同的游戏')
  await see('.pf-template:has-text("不带入预演规则")')
  await button('取消')
  assert.equal(await field.inputValue(), brief)
  assert.equal(new URL(p.url()).searchParams.get('create'), 'tide')
  await see(selected + ':has-text("' + choice + '")')
  await click('.pm-commit')
  await see(canvas)
  assert.deepEqual(await pos(), layout)
  await inspectWires('production')
  await see('.fl-name:has-text("长风")')
  await shot('production')
  await p.locator('.fl-saved span:has-text("已保存")').first().waitFor({ state: 'attached' })
  await p.reload()
  await see(canvas)
  assert.deepEqual(await pos(), layout)
  await view('玩法实验室')
  await see('.iv-choice button:has-text("' + choice + '")')
  await button('另起需求')
  await see(stage + ' .pm-open-lab')
  assert.deepEqual(await pos(), before)
  await click('.pm-open-lab')
  await click('.pr-demos button')
  await see('.pm-maplayer:not([inert])')
  assert.equal(await p.locator('.pm-inspector').count(), 0)
  await field.fill('做《回声》，我慢走两步，灯灵跟着我，按 K 换位。导演模式。')
  await see('.pm-workspace[data-state=ready]')
  await click('.pm-options button:nth-child(2)')
  const picked = await get(selected + ' strong').innerText()
  await drag(title, 14, 16)
  const nextLayout = await pos()
  await click('.pr-advanced')
  await see('.pf-template:has-text("沿用 B")')
  await click('.modal-foot .btn.primary')
  await see(canvas)
  await see('.pf-top .fl-name:has-text("回声")')
  await see('.pf-design-card .pm-options [aria-pressed=true] strong:has-text("' + picked + '")')
  assert.deepEqual(await pos(), nextLayout)
  assert.deepEqual(errors, [])
  console.log(
    engine.name(),
    'verified planning, routing at',
    sizes.length,
    'sizes, task traversal, selection, preview, zoom, drag, submission, reload and new conversation',
  )
} catch (e) {
  console.error('Flow test failed', p.url(), errors.slice(0, 3))
  await shot('failure').catch(() => {})
  throw e
} finally {
  await browser.close()
}
