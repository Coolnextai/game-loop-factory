// Chromium / WebKit end-to-end checks with a disposable SQLite database and public UI only.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { mkdtempSync, readFileSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { createHash } from 'node:crypto'
import { replay } from '../src/bell/pilot.ts'
import { hashGame } from '../src/bell/game.ts'
import { verifyTake } from '../src/bell/session.ts'
import { checkBook } from '../src/canvas/check.ts'

const db = mkdtempSync(join(tmpdir(), 'playfold-bell-'))
const wk = process.env.PLAYFOLD_ENGINE === 'webkit'
const mode = wk ? 'webkit' : 'chrome'
const out = resolve('build/bell-' + mode)
mkdirSync(out, { recursive: true })
const l = createServer()
l.listen(0, '127.0.0.1')
await once(l, 'listening')
const port = l.address().port
l.close()
await once(l, 'close')
const base = 'http://127.0.0.1:' + port
const headers = { 'X-Playfold': 'studio', 'Content-Type': 'application/json' }
const api = async path => {
  const r = await fetch(base + '/api/' + path, { headers })
  assert.equal(r.status, 200, path)
  return await r.json()
}
const state = async () => (await api('workspace')).space
const book = async id => {
  const s = (await state()).desk
  return s?.books.find(b => b.id === (id || s.selected))
}
async function until(f, name = '状态', ms = 45000) {
  const stop = Date.now() + ms
  do {
    const item = await f()
    if (item) return item
    await wait(90)
  } while (Date.now() < stop)
  throw new Error('超时 · ' + name)
}
let browser, p, child
async function start() {
  child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'build/serve.mjs'], {
    env: { ...process.env, PORT: String(port), OPENAI_API_KEY: '', PLAYFOLD_DATA: db },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await once(child.stdout, 'data')
}
async function stop() {
  if (!child || child.exitCode != null) return
  const end = once(child, 'exit')
  child.kill('SIGTERM')
  await end
}
const errs = []
function watch(page) {
  page.setDefaultTimeout(9800)
  page.on('pageerror', e => {
    errs.push(e.message)
    console.error(e.stack)
  })
  page.on('console', m => {
    if (m.type() === 'error' && !/favicon/i.test(m.text())) console.warn(m.text().slice(0, 210))
  })
  return page
}
const open = async (path = '/', cfg = {}) => {
  const t = watch(
    await browser.newPage({
      viewport: { width: 1440, height: 900 },
      locale: 'zh-CN',
      acceptDownloads: true,
      ...cfg,
      offline: !!cfg.offline && !wk,
    }),
  )
  if (cfg.offline)
    await t.route(/^https?:/, route => {
      errs.push('离线游戏请求网络 ' + route.request().url().slice(0, 80))
      return route.abort()
    })
  await t.goto(path.startsWith('/') ? base + path : path)
  return t
}
const el = (s, pg = p) => pg.locator(s).first()
const click = (s, pg = p) => el(s, pg).click()
const visible = (s, pg = p, timeout = 12000) => el(s, pg).waitFor({ state: 'visible', timeout })
const esc = (pg = p) => pg.keyboard.press('Escape')
const shot = async (name, pg = p) => {
  await pg.evaluate(() => document.fonts.ready)
  await wait(120)
  await pg.screenshot({ path: join(out, name + '.png'), animations: 'disabled' })
  assert(
    await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    '页面宽度溢出 · ' + name,
  )
}
const saved = async () => {
  await el('.fl-saved span:has-text("已保存")').waitFor({ state: 'attached' })
  await wait(80)
}
const view = async name => click('.fl-top .fl-nav button:has-text("' + name + '")')
const tap = async id => click('.fn-' + id + ' .fl-open')
const inspect = async id => {
  await tap(id)
  await visible('.fl-inspect')
}
const endJob = async (id, condition = () => true) =>
  until(async () => {
    const b = await book(id)
    if (b && !b.job && condition(b)) {
      assert(!b.error, b.error)
      checkBook(b)
      return b
    }
  }, '等待制作结果')
const selectMode = async mode => {
  await click('.fl-mode')
  await click('.fl-modes button:has-text("' + mode + '")')
  await saved()
  assert((await el('.fl-mode').innerText()).includes(mode))
}
async function create(title, mode, prompt) {
  await click('.fl-add')
  await visible('.fl-template')
  await el('.fl-modal input').fill(title)
  await el('.fl-modal textarea').fill(prompt)
  await click('.fl-modal .fl-options button:has-text("' + mode + '")')
  await click('[role="dialog"] .btn.primary')
  await visible('.fl-name:has-text("' + title + '")')
  await saved()
  const a = await book()
  assert.equal(a.title, title)
  return a.id
}
async function download(label, name, pg = p) {
  const [task] = await Promise.all([
    pg.waitForEvent('download', { timeout: 32000 }),
    click('.fl-exportroom>button:has-text("' + label + '")', pg),
  ])
  const path = join(out, name)
  await task.saveAs(path)
  return path
}
async function move(s, dx, dy) {
  const box = await el(s).boundingBox()
  const x = box.x + box.width * 0.54,
    y = box.y + box.height * 0.38
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(x + dx, y + dy, { steps: 12 })
  await p.mouse.up()
  await wait(100)
  await saved()
}
try {
  await start()
  browser = await (wk ? webkit : chromium).launch({
    headless: true,
    ...(wk ? {} : { args: ['--enable-unsafe-swiftshader'] }),
  })
  p = await open('/?showcase=bell')
  await visible('.fl-board')
  await saved()
  await shot('canvas')
  assert.equal(await p.locator('.fl-node').count(), 8)
  await visible('.fn-evolve:has-text("270")')
  await visible('.fn-test:has-text("1.32 秒")')
  const originals = (await state()).list
  await click('.fl-process')
  await click('button[aria-label="暂停回放"]')
  const scrub = el('.fl-scrub input')
  await scrub.press('Home')
  await visible('.fn-build .fl-unbuilt')
  await click('.fn-map .fl-open')
  await visible('.fn-map .be-still')
  await shot('process')
  await scrub.press('End')
  await visible('.fn-test:has-text("270")')
  await click('.fl-making .fn-build .primary')
  await visible('.be-go')
  await esc()
  await visible('.fl-making')
  await click('.fl-making button:has-text("退出回放")')
  await visible('.fl-board.regular')
  assert(!(await state()).desk)
  await click('.fl-mode')
  await shot('modes')
  await click('.fl-mode')
  await inspect('loop')
  await shot('loop')
  await esc()
  await visible('.fl-board.regular')
  await wait(120)
  await move('.fn-loop .fl-open', 23, 18)
  const a = await book()
  assert(a.layout.loop)
  await p.reload()
  await visible('.fl-board')
  await click('button[aria-label="自动排列"]')
  await saved()
  assert.equal((await book()).layout.loop, undefined)
  await click('.fn-build .btn.primary')
  await visible('.be-go')
  await p.keyboard.press('j')
  await wait(380)
  await p.keyboard.press('k')
  await visible('.be-frame canvas[data-step="1"]')
  await p.keyboard.press('b')
  await visible('.be-frame canvas[data-step="1"][data-box="true"]')
  await wait(1580)
  await p.keyboard.press('p')
  await click('.be-rating button:has-text("还想再玩")')
  await click('.be-actions button:has-text("体验评审")')
  await visible('.fl-human')
  await saved()
  await click('.fl-human button:has-text("回放到各版本")')
  await visible('.fl-clue:has-text("本机手动输入")')
  await view('RSI')
  await click('.fl-problem button')
  await visible('.fl-clue:has-text("独立复验")')
  await shot('incident-reel')
  await click('.fl-camera:first-child .fl-camera-ops button:first-child')
  await visible('.be-go')
  assert.equal(await el('.be-frame canvas').getAttribute('data-stage'), '4')
  await esc()
  await view('RSI')
  const takes = (await book()).sessions
  assert.equal(takes.length, 1)
  assert(verifyTake(takes[0]))
  assert.equal(takes[0].rated, 'again')
  await view('平行试玩')
  await shot('parallel')
  assert.equal(await p.locator('.fl-camera').count(), 3)
  await click('.fl-camera:nth-child(3) .fl-camera-ops button:first-child')
  await visible('.be-go')
  assert.equal(await el('.be-frame canvas').getAttribute('data-step'), '1')
  await esc()
  await visible('.fl-theater')
  await click('.fl-settings-line button:has-text("两种落点")')
  await visible('.fl-forks')
  await shot('decision')
  await click('.fl-ruler button:has-text("看终章")')
  await visible('.fl-conclusion b:has-text("鲸落天门")')
  await visible('.fl-forks small:has-text("下段定铃")')
  await visible('.fl-forks small:has-text("下段缓潮")')
  await shot('boss-decision')
  await click('.fl-horizon button:has-text("后续推演")')
  await visible('.fl-conclusion p:has-text("1.32 秒")')
  await visible('.fl-conclusion p:has-text("300 分")')
  await visible('.fl-pair-report:has-text("2540")')
  await visible('.fl-transport button[aria-pressed="true"]:has-text("633 px")')
  await shot('after')
  await click('.fl-ruler button:has-text("播放推演")')
  await wait(460)
  await click('.fl-ruler button:has-text("暂停")')
  const at = +(await el('.fl-track input').inputValue())
  await wait(130)
  assert.equal(+(await el('.fl-track input').inputValue()), at)
  await click('.fl-forks article:first-child .btn')
  await visible('.be-go')
  assert.equal(+(await el('.be-frame canvas').getAttribute('data-frame')), at)
  await esc()
  await click('.fl-ruler button:has-text("看结果")')
  await click('.fl-horizon button:has-text("即时结果")')
  await click('.fl-ruler button:has-text("回到推荐抉择")')
  await click('.fl-ruler button:has-text("停在收弦前")')
  await click('.fl-forks article:last-child .btn')
  await visible('.be-go')
  await esc()
  await click('.fl-settings-line button:has-text("对比版本")')
  await click('.fl-settings-line button:has-text("各自演示")')
  await click('.fl-transport-play')
  await wait(450)
  await click('.fl-transport-play')
  await click('.fl-jumps button:last-child')
  await shot('separate')
  await view('RSI')
  await shot('rsi')
  await visible('.fl-lookahead:has-text("回身更快 3 处")')
  await click('.fl-lookahead .fl-link')
  await visible('.fl-conclusion p:has-text("1.32 秒")')
  await click('.fl-ruler button:has-text("看下一次鲸鸣")')
  await visible('.fl-conclusion p:has-text("回身快 1.40 秒")')
  await shot('encore')
  await p.locator('.fl-settings-line select').selectOption('canal')
  await visible('.fl-forks')
  await p.locator('.fl-settings-line select').selectOption('fork-2')
  await visible('.fl-conclusion')
  assert.equal(await p.locator('.fl-conclusion option').count(), 20)
  await view('创作台')
  await click('.fn-build .btn.primary')
  await visible('.be-go')
  await p.keyboard.press('j')
  await wait(430)
  await p.keyboard.press('j')
  await wait(180)
  await p.keyboard.press('p')
  await visible('.be-repeat')
  await shot('retry')
  await click('.be-repeat button')
  await visible('.be-go:has-text("重练")')
  assert.equal(await el('.be-frame canvas').getAttribute('data-frame'), '0')
  await p.keyboard.press('j')
  await wait(420)
  await p.keyboard.press('k')
  await visible('.be-frame canvas[data-step="1"]')
  await p.keyboard.press('p')
  await esc()
  await saved()
  await visible('.fl-board')
  console.log(mode, 'starter, repositioning, keyboard, telemetry, replay, takeover OK')
  const director = await create('导演试制', '导演模式', '黑发男主走过月下长桥，用双铃回应鲸群。')
  const gate = async (id, select) => {
    await visible('.fl-inspect[aria-label="' + id + '检查器"] footer .primary')
    if (select) await click('.fl-options button:has-text("' + select + '")')
    await shot('review-' + id)
    if (
      select &&
      !(await el('.fl-inspect footer .primary')
        .innerText()
        .then(s => s.includes('通过')))
    ) {
      await click('.fl-inspect footer .primary')
      await visible('.fl-inspect[aria-label="' + id + '检查器"] footer .primary:has-text("通过")')
    }
    await click('.fl-inspect footer .primary:has-text("通过")')
  }
  await gate('核心玩法', '自由双奏')
  await gate('美术风格')
  await gate('关卡白模')
  const decided = await endJob(director, b => !!b.reviews.length)
  assert.equal(decided.head, 1)
  assert.equal(decided.draft.voice, 'free')
  assert.equal(decided.draft.actor, 'warden')
  assert.equal(decided.draft.layout, 'arch')
  assert.equal(decided.draft.landscape, 'lunar')
  assert(!decided.reviews[0].applied)
  await visible('.fn-build .fl-v')
  await visible('.fn-evolve:has-text("270")')
  await view('平行试玩')
  await click('.fl-camera:nth-child(2) .fl-camera-ops button:has-text("选用")')
  await click('[role="dialog"] button:has-text("确认采用")')
  await visible('.fl-history-view')
  await saved()
  assert.equal((await book()).head, 2)
  await click('.fl-history-view button:has-text("恢复为新版")')
  await click('[role="dialog"] .btn.primary')
  await saved()
  assert.equal((await book()).head, 3)
  await view('创作台')
  await selectMode('专业模式')
  await inspect('map')
  const gate0 = (await book()).draft
  await move('.fl-map-canvas', 6, 2)
  const moved = await book()
  assert.notDeepEqual(moved.draft.notes, gate0.notes)
  await click('.fl-inspect button[aria-label="锁定铃位编排"]')
  await saved()
  assert((await book()).locks.includes('notes'))
  await shot('pro-map')
  await click('.fl-inspect button[aria-label="解锁铃位编排"]')
  await click('.fl-inspect button:has-text("复位这组")')
  await saved()
  await esc()
  await inspect('loop')
  const slide = el('.fl-slider input')
  await slide.press('ArrowRight')
  await saved()
  assert((await book()).draft.stay > gate0.stay)
  await click('.fl-inspect button[aria-label="锁定留影时间"]')
  await saved()
  await shot('pro-loop')
  await click('.fl-inspect footer .primary')
  await endJob(director, b => b.stamps.loop.includes(String(b.draft.stay)))
  await visible('.fl-inspect footer .primary')
  assert.equal((await book()).head, 3)
  await esc()
  await inspect('map')
  await click('.fl-inspect footer .primary')
  await endJob(director, b => b.stamps.map.includes(String(b.draft.stay)))
  await visible('.fl-inspect footer .primary')
  await esc()
  await inspect('build')
  await click('.fl-inspect footer .primary')
  await endJob(director, b => b.head === 4)
  await esc()
  await visible('.fn-build .fl-v:has-text("V04")')
  console.log(mode, 'director approvals and manual adoption, revert, pro per-node rebuild and locks OK')
  const id = await create('自动试制', '全自动模式', '白发女主穿过晴空群岛，增加落点选择，自由收弦。')
  await visible('.fl-run:has-text("暂停")')
  await click('.fl-run')
  await saved()
  assert((await book()).paused)
  await shot('paused')
  await click('.fl-run')
  await saved()
  await p.close()
  const auto = await endJob(id, b => !!b.reviews.length)
  assert(auto.reviews.length >= 2 && auto.reviews.length <= 3)
  assert(auto.reviews.some(r => r.applied))
  assert(auto.head >= 2)
  console.log(
    mode,
    'auto completed after tab closed',
    auto.head,
    auto.reviews.map(r => [r.cycle, r.tests, r.reason, r.applied]),
  )
  p = await open()
  await visible('.fl-name:has-text("自动试制")')
  await shot('auto-result')
  await click('.fl-export')
  await visible('.fl-exportroom')
  await click('.fl-local .btn')
  await visible('.fl-local a')
  const share = await el('.fl-local a').getAttribute('href')
  const snapshot = await open(share)
  await visible('.be-title .be-main', snapshot)
  await shot('game-title', snapshot)
  await snapshot.close()
  await click('.fl-local button:has-text("撤回")')
  await click('.fl-local button:has-text("确定撤回")')
  await el('.fl-local a').waitFor({ state: 'detached' })
  const revoked = await (await fetch(base + share)).text()
  assert.match(revoked, /版本已撤回/)
  assert(!revoked.includes('<script'))
  await esc()
  await click('.fl-name')
  await click('.fl-books button:has-text("渡铃")')
  await visible('.fn-build')
  await click('.fl-export')
  const game = await download('独立游戏', '渡铃.html')
  const kit = await download('游戏源码', '渡铃-源码.zip')
  const project = await download('创作项目', '渡铃.playfold.json')
  await download('游戏设计文档', '渡铃-设计稿.md')
  await download('复验记录', '渡铃-复验.json')
  const files = unzipSync(readFileSync(kit))
  assert.equal(strFromU8(files['index.html']), readFileSync(game, 'utf8'))
  const unpack = name => JSON.parse(strFromU8(files[name]))
  assert.equal(
    unpack('manifest.json').htmlSHA256,
    createHash('sha256').update(readFileSync(game)).digest('hex'),
  )
  const recorded = unpack('replay.json')
  const end = replay(unpack('game.json').spec, recorded.seed, recorded.trace)
  assert.equal(hashGame(end), recorded.hash)
  assert(end.phase === 'won')
  const alternate = unpack('replay-canal.json')
  const other = replay(unpack('game.json').spec, alternate.seed, alternate.trace)
  assert.equal(hashGame(other), alternate.hash)
  assert.equal(other.phase, 'won')
  assert.equal(other.route, 'canal')
  const d = JSON.parse(readFileSync(project, 'utf8')).project
  assert.deepEqual(d.sessions, [])
  assert.deepEqual(d.reviews[0].tests, 270)
  const localGame = await open(pathToFileURL(game).href, { offline: true })
  await visible('.be-title', localGame)
  await localGame.close()
  await esc()
  await p.locator('.fl-brand input[type=file]').setInputFiles(project)
  await saved()
  const imported = await book()
  assert.notEqual(imported.id, d.id)
  assert.deepEqual(imported.sessions, [])
  assert.deepEqual((await state()).list, originals)
  await click('.fl-process')
  await click('.fl-making button:has-text("用此稿新建")')
  await visible('.fl-name:has-text("分支")')
  await saved()
  const branch = await book()
  assert.notEqual(branch.id, imported.id)
  assert.equal(branch.head, 0)
  assert.equal((await book(imported.id)).head, imported.head)
  console.log(
    mode,
    'local link / revoke, offline game, replay fingerprint, project import and existing projects OK',
  )
  await click('.fl-name')
  await click('.fl-books button:has(b:text-is("渡铃"))')
  await visible('.fn-build .fl-v')
  await view('RSI')
  await visible('.fl-blind')
  await click('.fl-blind button:has-text("本机盲玩")')
  await visible('.be-pair')
  await shot('blind-local')
  await click('.be-pair button:has-text("退出盲测")')
  await visible('.fl-blind')
  const grab = async (page, selector, name) => {
    const [job] = await Promise.all([
      page.waitForEvent('download', { timeout: 35000 }),
      click(selector, page),
    ])
    const file = join(out, name)
    await job.saveAs(file)
    return file
  }
  const filePair = await grab(p, '.fl-blind button:has-text("导出盲测")', '渡铃-双版盲测.html')
  const blind = await open(pathToFileURL(filePair).href, { offline: true })
  await visible('.be-pair', blind)
  await shot('blind-intro', blind)
  const task = async () => {
    await click('.be-pair-go', blind)
    await visible('.be-go', blind)
    assert.equal(await el('.be-frame canvas', blind).getAttribute('data-stage'), '4')
    await blind.keyboard.press('g')
    await blind.keyboard.press('b')
    assert.equal(await el('.be-frame canvas', blind).getAttribute('data-box'), 'false')
    await blind.keyboard.press('j')
    await wait(460)
    await blind.keyboard.press('k')
    await blind.waitForFunction(() => Number(document.querySelector('.be-frame canvas')?.dataset.frame) > 186)
    await blind.keyboard.press('p')
    await click('.be-sheet button:has-text("结束本轮")', blind)
    await visible('.be-pair', blind)
  }
  await task()
  await task()
  await visible('.be-pair-grid', blind)
  await click('.be-pair button:has-text("都一样")', blind)
  await click('.be-pair button:has-text("没有明显区别")', blind)
  await blind.setViewportSize({ width: 390, height: 844 })
  await shot('blind-choices', blind)
  const answer = await grab(blind, '.be-pair-go', 'fixture-response.json')
  await blind.close()
  const putAnswer = async () => p.locator('.fl-blind input[type=file]').setInputFiles(answer)
  await putAnswer()
  await visible('.fl-blind-info:has-text("新增 1")')
  await saved()
  await putAnswer()
  await visible('.fl-blind-info:has-text("未重复计入")')
  await visible('.fl-votes:has-text("都一样")')
  await click('.fl-blind button:has-text("本机盲玩")')
  await click('.be-pair-go')
  await visible('.be-go')
  await p.keyboard.press('Escape')
  await visible('.be-pair')
  await click('.be-pair button:has-text("退出盲测")')
  assert.equal(await el('.fl-shell').getAttribute('inert'), null)
  assert.deepEqual((await state()).list, originals)
  console.log(mode, 'isolated two-round study, offline scoring, verification and duplicate protection OK')
  const off = await open(pathToFileURL(resolve('build/Playfold.html')).href + '?showcase=bell', {
    offline: true,
  })
  await visible('.fl-board', off)
  await click('.fl-export', off)
  const offGame = await download('独立游戏', 'offline.html', off)
  assert.deepEqual(readFileSync(offGame), readFileSync(game))
  await off.close()
  assert.deepEqual(errs, [])
  writeFileSync(
    join(out, 'passed.json'),
    JSON.stringify(
      {
        mode,
        views: 'canvas, process, parallel, decision, rsi, history',
        auto: auto.reviews.map(r => ({ cycle: r.cycle, tests: r.tests, reason: r.reason })),
        proof: recorded.hash,
      },
      null,
      2,
    ),
  )
  console.log('All bell browser tests passed in', mode)
} catch (e) {
  if (p && !p.isClosed()) {
    await shot('failure').catch(() => {})
    console.error(
      (
        await p
          .locator('body')
          .innerText()
          .catch(() => '')
      ).slice(-750),
    )
  }
  throw e
} finally {
  await browser?.close()
  await stop()
  rmSync(db, { recursive: true, force: true })
}
