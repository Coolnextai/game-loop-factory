// Check the shipped HTML in isolation, including both extremes of the responsive breakpoints.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { writeFileSync, mkdirSync } from 'node:fs'
const wk = process.env.PLAYFOLD_ENGINE === 'webkit'
const engine = wk ? webkit : chromium
const folder = 'build/tide-sizes-' + engine.name()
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
const base = pathToFileURL(resolve('build/Playfold.html')).href + '?showcase=tide'
const demo = pathToFileURL(resolve('build/tide-study/归潮.html')).href
const shots = [
  'canvas',
  'new',
  'parallel',
  'mechanics',
  'art',
  'takeover',
  'ending',
  'quest',
  'rsi',
  'moment',
  'survey',
  'port',
  'letter',
  'postcard',
  'two-lap',
  'fork',
  'fork-stress',
  'fork-letter',
]
let checks = 0
const faults = []
p.on('pageerror', e => faults.push(e.message))
p.setDefaultTimeout(9200)
await p.route(/^https?:/, r => {
  faults.push('unexpected outbound request')
  return r.abort()
})
const go = (view = '', item = '') =>
  p.goto(base + (view ? '&view=' + view : '') + (item ? '&item=' + item : ''))
const click = s => p.locator(s).first().click()
const press = n => p.getByRole('button', { name: n, exact: true }).first().click()
const esc = () => p.keyboard.press('Escape')
async function check(name, element) {
  await p.locator(element).first().waitFor()
  await p.evaluate(() => document.fonts.ready)
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height })
    // WebKit can report the new outer size before the layout viewport updates.
    await p.waitForFunction(
      ([w, h]) => innerWidth === w && innerHeight === h && document.documentElement.clientWidth === w,
      [width, height],
    )
    const issues = await p.evaluate(async () => {
      await new Promise(f =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(f))),
      )
      const errors = []
      if (document.documentElement.scrollWidth > innerWidth + 1) errors.push('page width')
      if (document.body.querySelector('[role=alert],.pf-alert')) errors.push('alert')
      const layer = document.querySelector('.td-player,.modal') || document.body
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
            Array.from(el.children, e => [
              e.className.toString().slice(0, 28),
              e.clientWidth,
              e.scrollWidth,
              getComputedStyle(e).display,
            ]),
          ])
        }
      }
      for (const el of document.querySelectorAll(
        '.fl-top,.fl-footnav,.pf-main,.pf-toolbar,.pf-boardfoot,.pf-rewind,.modal,.td-tools,.td-arena,.td-dialog,.td-choice,.td-player-strip,.td-postcard,.td-pad,.pf-commit',
      )) {
        if (!el.offsetWidth || el.closest('[inert]')) continue
        const r = el.getBoundingClientRect()
        if (r.left < -2 || r.right > innerWidth + 2)
          errors.push(['left/right', el.className, Math.round(r.left), Math.round(r.right)])
        if (el.closest('.td-player') && (r.top < -2 || r.bottom > innerHeight + 2))
          errors.push(['top/bottom', el.className, r.y, r.bottom])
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
  await go()
  await check('canvas', '.pf-shot canvas[data-frame]')
  await press('制作记录')
  await press('回看制作')
  await check('rewind', '.pf-rewind')
  await press('退出回看')
  for (const [name, selector] of [
    ['tasks', '.pf-count'],
    ['logs', '.pf-history'],
    ['plan', '.pf-plantext'],
    ['books', '.fl-name'],
    ['options', '.pf-config'],
    ['modes', '.fl-mode'],
    ['export', '.pf-export'],
    ['storage', '.fl-saved'],
  ]) {
    await click(selector)
    if (name === 'plan') {
      await check('producer', '.qe-panel[data-module=producer]')
      await click('.qe-panel .qe-detail')
    }
    await check(name, '.modal')
    await esc()
  }
  await click('.fl-add')
  await click('.pr-advanced')
  await p.locator('.pf-field input').fill('长标题云海委托与星砂托付系列之新一章群山越过琉璃海')
  await p
    .locator('.pf-field textarea')
    .fill('请制作四个独立玩法，包含解谜、反击、拾星和护送、3D大世界、全新美术和配音。')
  await check('new', '.pf-template')
  await click('.pf-suggest>button')
  await check('chosen', '.pf-choose-verbs')
  await esc()
  await go('mechanics')
  await check('mechanics', '.pf-branch-detail')
  await press('从分岔试玩')
  await check('port', '.td-road-choice')
  await press('关闭试玩')
  await click('.pf-branch[data-branch="salvage"] button:has-text("备选")')
  await check('draft', '.pf-commit button:has-text("先做对照")')
  await click('.pf-branch-film')
  await check('solo', '.td-player')
  await press('关闭试玩')
  for (const [name, id] of [
    ['narrative', 'narrative'],
    ['cast', 'cast'],
    ['enemies', 'enemies'],
    ['art', 'visual'],
    ['sound', 'sound'],
    ['quest', 'quest'],
    ['map', 'map'],
    ['whitebox', 'box'],
    ['composite', 'build'],
    ['audit', 'audit'],
  ]) {
    await go('assets', id)
    await check(name, id === 'audit' ? '.pf-readings' : '.pf-controls')
    if (id === 'quest') {
      await press('去做选择')
      await check('takeover', '.td-player[data-screen=pause]')
      await press('继续试玩')
      await check('dialogue', '.td-choice')
      await press('关闭试玩')
    }
  }
  await go('parallel')
  await check('parallel', '.pf-ab canvas[data-frame]')
  await press('共用按键')
  await check('keys', '.pf-transport')
  await press('选择对照')
  await check('fork', '.pf-fork-tools')
  await press('首浪停手')
  await check('fork-stress', '.pf-ab-result:has-text("护幕挡潮")')
  await p.getByLabel('对照选择').selectOption('1-post')
  await check('fork-letter', '.pf-fork-summary:has-text("双岸来信")')
  await p.getByLabel('共用试玩策略').selectOption('spam')
  await check('fork-unavailable', 'p[role=status]:has-text("本次策略")')
  await p.goto(base + '&play=letter')
  await check('letter', '.td-choice:has-text("接信")')
  await p.goto(base + '&view=parallel&lap=2')
  await check('two-lap', '.pf-next-lap button[aria-pressed=true]:has-text("继承再战")')
  await click('.pf-keys button:has-text("双岸来信")')
  await press('接管 B')
  await check('postcard', '.td-postcard')
  await press('查看结算')
  await check('post-end', '.td-dialog')
  await go('rsi')
  await check('rsi', '.pf-report')
  await click('.pf-survey summary')
  await check('survey', '.pf-survey[open]')
  await go()
  await press('查看玩法深度证据')
  await check('moment', '.pf-moment-preview')
  await click('.pf-locks summary')
  await check('locks', '.pf-locks[open]')
  await go('versions')
  await check('versions', '.pf-record')
  await press('恢复 V01')
  await check('restore', '.modal')
  await esc()
  await go()
  await click('.pf-playrow .btn')
  await check('intro', '.td-dialog')
  await press('开始试玩')
  await check('touch', '.td-pad')
  await press('暂停试玩')
  await press('反馈给 RSI')
  await check('note', '.td-review')
  await p.goto(demo)
  await press('看演示')
  await press('演示速度')
  await press('演示速度')
  await p.waitForSelector('.td-player[data-screen=end]', { timeout: 55000 })
  await check('ending', '.td-dialog')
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
