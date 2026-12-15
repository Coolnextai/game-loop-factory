// Check the shipped HTML in isolation, including both extremes of the responsive breakpoints.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { writeFileSync, mkdirSync } from 'node:fs'
const wk = process.env.PLAYFOLD_ENGINE === 'webkit'
const engine = wk ? webkit : chromium
const folder = 'build/invent-sizes-' + engine.name()
mkdirSync(folder, { recursive: true })
const b = await engine.launch({ headless: true })
const p = await b.newPage({
  locale: 'zh-CN',
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
  hasTouch: true,
})
const sizes = [
  [1440, 900],
  [1366, 768],
  [1536, 960],
  [1211, 740],
  [905, 768],
  [899, 768],
  [1920, 1080],
  [1280, 720],
  [1160, 736],
  [1031, 720],
  [1024, 768],
  [900, 720],
  [844, 390],
  [812, 375],
  [768, 1024],
  [731, 720],
  [715, 890],
  [643, 768],
  [430, 932],
  [390, 844],
  [360, 770],
  [320, 682],
]
const base = pathToFileURL(resolve('build/Playfold.html')).href + '?showcase='
const shots = ['wind', 'spire', 'pitch', 'fun-wind', 'aim-spire', 'draft']
let checks = 0
const faults = []
p.on('pageerror', e => faults.push(e.message))
p.setDefaultTimeout(9200)
await p.route(/^https?:/, r => {
  faults.push('unexpected outbound request')
  return r.abort()
})
const click = s => p.locator(s).first().click()
const press = n => p.getByRole('button', { name: n, exact: true }).first().click()
const esc = () => p.keyboard.press('Escape')
async function check(name, element) {
  await p.locator(element).first().waitFor()
  await p.evaluate(() => document.fonts.ready)
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height })
    const issues = await p.evaluate(async () => {
      await new Promise(f =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(f))),
      )
      const errors = []
      if (document.documentElement.scrollWidth > innerWidth + 1) errors.push('page width')
      if (document.body.querySelector('[role=alert],.pf-alert')) errors.push('alert')
      const layer = document.querySelector('.iv-overlay,.td-player,.modal') || document.body
      for (const el of layer.querySelectorAll('div,section,nav,label,header,small,h2,p,button')) {
        if (el.clientWidth < 1 || !el.offsetHeight || el.closest('[inert]')) continue
        const cs = getComputedStyle(el)
        if (
          el.scrollWidth > el.clientWidth + 3 &&
          cs.overflowX === 'visible' &&
          !el.matches(
            '.pf-title,.pf-iter-path,.pf-iter-main,.pf-unit,.pf-diagram,.pf-cut,.pf-section>header>div>p,.pf-ab-caption,.pf-main,.pf-art-pic',
          )
        ) {
          errors.push([
            el.className || el.tagName,
            el.scrollWidth - el.clientWidth,
            el.textContent.slice(0, 14),
          ])
        }
      }
      for (const el of document.querySelectorAll(
        '.iv-draft-list>div,.iv-spec,.iv-playfield,.iv-keys,.iv-actions,.pf-rail,.pr-editor,.iv-overlay .td-survey,.fl-top,.fl-footnav,.pf-main,.pf-toolbar,.pf-boardfoot,.pf-rewind,.modal,.td-tools,.td-arena,.td-dialog,.td-choice,.td-player-strip,.td-postcard,.td-pad,.pf-commit',
      )) {
        if (!el.offsetWidth || el.closest('[inert]')) continue
        const r = el.getBoundingClientRect()
        if (r.left < -2 || r.right > innerWidth + 2)
          errors.push(['left/right', el.className, Math.round(r.left), Math.round(r.right)])
        if (el.closest('.td-player') && (r.top < -2 || r.bottom > innerHeight + 2))
          errors.push(['top/bottom', el.className, r.y, r.bottom])
      }
      for (const node of document.querySelectorAll(
        '.pf-rail,.pr-bottom,.iv-title,.iv-keys,.iv-tabs,.iv-traits,.pr-editor,.iv-bench[open]',
      )) {
        if (!node.offsetWidth || node.closest('[inert]')) continue
        const r = node.getBoundingClientRect()
        if (node.scrollWidth > node.clientWidth + 5)
          errors.push(['overflow', node.className, node.scrollWidth - node.clientWidth])
        if (node.matches('.pr-editor') && (r.top < 0 || r.bottom > innerHeight + 2))
          errors.push(['composer', r.top, r.bottom])
      }
      const q = document.querySelector('.pf-board[data-layout=wide]')
      if (q && !q.closest('[inert]')) {
        const y = q.getBoundingClientRect()
        const bound = q.querySelector('.pf-boardfoot')?.getBoundingClientRect().top ?? innerHeight
        for (const e of q.querySelectorAll('.pf-unit')) {
          const r = e.getBoundingClientRect()
          if (r.left < -1 || r.right > innerWidth + 1 || r.bottom > bound + 2 || r.top < y.top - 2)
            errors.push(['outside', e.dataset.key, r.top - y.top, r.bottom - bound])
        }
      }
      return errors
    })
    if ((width === 390 && shots.includes(name)) || (issues.length && faults.length < 32))
      await p.screenshot({ path: folder + '/' + name + '-' + width + '.png', animations: 'disabled' })
    if (issues.length) faults.push({ name, width, height, issues })
    checks++
  }
  await p.setViewportSize({ width: 1440, height: 900 })
}
try {
  for (const id of ['wind', 'spire']) {
    await p.goto(base + id + '&view=lab')
    await check(id, '.iv-playfield canvas')
    await press('体验目标')
    await click('.iv-aim-readings summary')
    await check('aim-' + id, '.iv-aim')
    await press('验证记录')
    await check('proof-' + id, '.iv-testnumbers')
    await click('.iv-audit summary')
    await click('.iv-bench summary')
    await check('editor-' + id, '.iv-bench[open]')
    await p.goto(base + id + '&view=fun')
    await check('fun-' + id, '.iv-verdict')
    await press('以左版生成单项对照')
    await p.locator('.iv-hypothesis:has-text("单项对照")').first().waitFor()
    await click('.iv-practice summary')
    await click('.iv-learn:has(.iv-protocols) summary')
    await click('.iv-learn:last-child summary')
    await check('trial-' + id, '.iv-protocols')
    await press('本机盲测')
    await check('survey-' + id, '.iv-overlay')
    await press('退出整场盲测')
    await p.goto(
      base +
        id +
        '&view=parallel&v1=' +
        (id === 'wind' ? 'wind' : 'sigil') +
        '-0&v2=' +
        (id === 'wind' ? 'wind' : 'sigil') +
        '-2',
    )
    await check('pair-' + id, '.pf-inspector .pf-main canvas')
    await p.goto(base + id + '&view=canvas')
    await check('board-' + id, '.pf-board')
  }
  await p.goto(base + 'wind&create=tide')
  await check('pitch', '.pf-board[data-stage=plan] .pm-build canvas')
  await p
    .locator('.pr-editor textarea')
    .fill(
      '一款叫《日落时藏在世界最远的群山和海洋里的信使》的云海解谜，脚印点灯，失误可以补救，我还想要很多种解法。',
    )
  await check('plan-long', '.pm-workspace[data-state=ready] .pm-options')
  await click('.pm-open-lab')
  await check('draft', '.iv-pitch .iv-aim-open')
  await click('.pm-back')
  await p
    .locator('.pr-editor textarea')
    .fill('不用我指定操作。想让玩家能自己找到两种解法，走错一步也能补救。')
  await check('directions', '.pm-design .pm-directions button')
  await click('.pm-count')
  await check('task-list', '.pm-inspector .pm-index')
  await click('.pm-back')
  await p.goto(base + 'wind&view=lab')
  await press('按动作排关')
  await click('.iv-draft-list>button')
  await check('history', '.iv-draft-list section')
  for (const [width, height] of sizes.filter(x => x[0] < 900)) {
    await p.setViewportSize({ width, height })
    await p.goto(base + 'spire&create=tide')
    await p.waitForSelector('.pf-rail[role=dialog]')
    await p
      .locator('.pr-editor textarea')
      .fill(
        '设计一款星台解谜。灯灵慢我两步，点亮金环，按 K 换位，走错了能救回来。我想让玩家靠观察发现更多解法。',
      )
    await p.waitForSelector('.pr-bottom>.pr-jump')
    const views = await p.locator('.pr-editor').boundingBox()
    if (
      !views ||
      views.y < 0 ||
      views.y + views.height > height + 1 ||
      views.x < 0 ||
      views.x + views.width > width + 1
    )
      faults.push({ name: 'drawer', width, height, views })
    checks++
    await esc()
  }
} finally {
  await b.close()
  writeFileSync(
    folder + '/result.json',
    JSON.stringify({ engine: engine.name(), checks, sizes, faults }, null, 2),
  )
  console.log(engine.name(), checks, 'viewport checks,', faults.length, 'potential issues')
  if (faults.length) console.log(faults.slice(0, 3))
}
assert.equal(faults.length, 0)
