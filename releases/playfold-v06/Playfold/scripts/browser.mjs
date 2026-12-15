import { newSpace } from '../src/core/project.ts'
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
import { createHash, randomUUID } from 'node:crypto'

const db = mkdtempSync(join(tmpdir(), 'playfold-test-'))
const useWebKit = process.env.PLAYFOLD_ENGINE === 'webkit'
const out = resolve(useWebKit ? 'build/browser-webkit' : 'build/browser-test')
mkdirSync(out, { recursive: true })
const listener = createServer()
listener.listen(0, '127.0.0.1')
await once(listener, 'listening')
const port = listener.address().port
listener.close()
await once(listener, 'close')
const base = 'http://127.0.0.1:' + port
const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'build/serve.mjs'], {
  env: { ...process.env, PORT: String(port), OPENAI_API_KEY: '', PLAYFOLD_DATA: db },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const headers = { 'X-Playfold': 'studio', 'Content-Type': 'application/json' }
const api = (route, method = 'GET', body) =>
  fetch(base + '/api/' + route, { method, body: body && JSON.stringify(body), headers })
const space = async () => (await api('workspace')).json()
const current = async () => {
  const { space: s } = await space()
  return s.list.find(p => p.id === s.current)
}
const errors = []
let browser, p, active
const btn = (name, root = p) => root.getByRole('button', { name, exact: true })
const click = (name, root = p) => btn(name, root).click()
const saved = async () => {
  await p.getByText('已保存', { exact: true }).first().waitFor({ state: 'attached' })
  await wait(80)
}
const ready = async page => {
  await page.locator('.play-toggle:enabled').waitFor()
  await page.evaluate(() => document.fonts.ready)
}
const shot = async (name, page = p) => {
  await page.evaluate(() => document.fonts.ready)
  await wait(130)
  await page.screenshot({ animations: 'disabled', path: join(out, name + '.png') })
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'page overflows horizontally: ' + name,
  )
}
async function download(name, filename, page = p) {
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), click(name, page)])
  const dest = join(out, filename)
  await d.saveAs(dest)
  return dest
}
async function selectGame(name) {
  await p.locator('.project-title').click()
  await p.locator('.project-item').filter({ hasText: name }).first().click()
  await ready(p)
  await saved()
}
const send = async q => {
  if (!(await p.locator('.composer textarea').isVisible())) await click('AI 制作人')
  await p.locator('.composer textarea').fill(q)
  await click('发送')
}
async function deliver(index, title, target) {
  await click('导出')
  await p.locator('.delivery-choices button').nth(index).click()
  return download('下载' + title, target)
}
async function standalone(path, view = { width: 1160, height: 840 }) {
  const page = await browser.newPage({ viewport: view, locale: 'zh-CN', acceptDownloads: true })
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(10000)
  await page.route(/^https?:/, r => {
    errors.push('unexpected network: ' + r.request().url().slice(0, 90))
    return r.abort()
  })
  await page.goto(pathToFileURL(path).href + (path.endsWith('Playfold.html') ? '?view=studio' : ''))
  return page
}
async function gameTest(page) {
  await page.waitForSelector('.start:enabled')
  await page.keyboard.press('Space')
  await btn('暂停', page).waitFor()
  await click('暂停', page)
  await page.close()
}
const log = name => {
  active = name
  console.log('•', name)
}
try {
  await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(() => {
      throw new Error('isolation server exited')
    }),
    wait(10000, undefined, { ref: false }).then(() => {
      throw new Error('Startup timed out')
    }),
  ])
  assert.equal((await (await api('info')).json()).product, 'Playfold')
  assert.equal((await space()).seq, 0)
  assert.equal((await api('produce', 'POST', {})).status, 400)
  assert.equal((await fetch(base + '/api/workspace')).status, 403)
  browser = useWebKit
    ? await webkit.launch({ headless: true })
    : await chromium.launch({
        headless: true,
        args: ['--enable-unsafe-swiftshader'],
        executablePath: process.env.PLAYFOLD_CHROMIUM || undefined,
      })
  console.log(useWebKit ? 'WebKit' : 'Chromium', browser.version())
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN',
    acceptDownloads: true,
  })
  ctx.setDefaultTimeout(11000)
  ctx.on('page', page => {
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', m => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 160))
    })
  })
  p = await ctx.newPage()
  log('first launch, clean SQLite state and conflict protection')
  const start = Date.now()
  assert.equal((await api('workspace', 'PUT', { seq: 0, space: newSpace() })).status, 200)
  await p.goto(base + '/?view=studio')
  await ready(p)
  console.log('  studio ready in', Date.now() - start, 'ms')
  await saved()
  const initial = await space()
  assert.equal(initial.space.list.length, 4)
  assert(initial.space.list.every(x => x.versions.length === 3 && !x.votes.length && !x.runs.length))
  assert.equal((await api('workspace', 'PUT', { seq: 0, space: initial.space })).status, 409)
  await shot('studio')
  assert.equal((await current()).versions[0].spec.kind, 'space')
  await selectGame('云端邮差')
  const d = p.getByRole('dialog')
  await click('设置')
  await click('GPT-6.3 Astra', d)
  assert(await btn('应用设置', d).isDisabled())
  await click('取消', d)
  log('parallel replay, first divergence, wipe, input takeover and frame pin')
  await p.locator('.compare-btn').click()
  const parallel = p.locator('.parallel-page')
  await click('并排', parallel)
  await click('共享操作', parallel)
  await click('跳到首次分歧', parallel)
  await shot('divergence')
  await click('叠影', parallel)
  await parallel.locator('.wipe-input').focus()
  await p.keyboard.press('ArrowLeft')
  await click('从此接管', parallel)
  await p.keyboard.down('ArrowRight')
  await p.keyboard.press('Space')
  await wait(240)
  await p.keyboard.up('ArrowRight')
  await click('结束录制', parallel)
  await click('从 A 定格修改', parallel)
  await p.locator('.mark-bar').waitFor()
  await click('取消定格')
  log('simulation, counterfactual and RSI with explicit adoption')
  await click('RSI 进化')
  await click('模拟报告')
  await shot('lab')
  await click('看失败回放')
  await parallel.waitFor()
  await click('关闭平行试玩', parallel)
  await click('手动实验')
  await click('运行 3 轮以内的优化')
  await btn('生成实验分支').first().waitFor()
  await shot('rsi')
  await click('生成实验分支')
  await saved()
  let st = await current()
  assert(st.experiments[0].holdout.safe && st.head !== st.active)
  assert.equal(st.lab[st.head].samples.length, 60)
  await click('版本记录')
  await shot('history')
  log('main version promotion, explicit knowledge grant with a synthetic vote, and rollback')
  const original = st.head
  const promoted = st.active
  await click('设为主版本')
  await saved()
  assert.equal((await current()).head, promoted)
  await p.locator('.history-content .lab-tabs button').last().click()
  assert(await btn('授权保存').isDisabled())
  // Isolated test database only. The fixture is NOT player evidence and is never part of a shipped workspace.
  const fixture = await space()
  const before = fixture.space.list.find(r => r.id === st.id)
  before.votes.push({
    id: randomUUID(),
    at: Date.now(),
    pair: [original, promoted],
    pick: promoted,
    comment: 'synthetic browser fixture',
    stats: [0, 1].map(() => ({ frame: 220, progress: 0.1, status: 'playing' })),
  })
  assert.equal((await api('workspace', 'PUT', { space: fixture.space, seq: fixture.seq })).status, 200)
  await p.reload()
  await ready(p)
  await click('版本记录')
  await p.locator('.history-content .lab-tabs button').last().click()
  await click('授权保存')
  await saved()
  const memory = (await space()).space.memory
  assert.equal(memory.length, 1)
  assert(!JSON.stringify(memory).includes('synthetic browser fixture'))
  await click('版本脉络')
  await p.locator('.tree-line button').first().click()
  await click('恢复为主版本')
  await saved()
  assert.equal((await current()).head, original)
  await click('创作台')
  await p.locator('.version').first().click()
  log('drag a real platform endpoint and check the saved offset')
  await click('落点预演')
  const handle = p.locator('.island-drag')
  await handle.waitFor()
  const box = await handle.boundingBox()
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await p.mouse.down()
  await p.mouse.move(box.x + box.width / 2 - 31, box.y + box.height / 2 + 20, { steps: 6 })
  await p.mouse.up()
  await shot('route')
  await click('保存为新分支')
  await saved()
  assert((await current()).versions.at(-1).spec.offsets[1].x < 0)
  log('production brief, playable game, real keyboard input, rule, lock and art upload')
  await click('新建游戏')
  await d.locator('.game-title-control input').fill('跳跃实验')
  await click('由我选版', d)
  await d.locator('#game-query').fill('狐狸在暮色中二段跳，收集 8 枚金币再投递。')
  await d.locator('summary').click()
  await d.getByLabel('目标受众').fill('第一次玩的学生')
  await d.getByLabel('优先验证').selectOption('master')
  await d.getByRole('switch', { name: '单变量对照' }).click()
  await shot('new-game')
  await click('生成三个版本')
  await p.locator('.project-title').filter({ hasText: '跳跃实验' }).waitFor()
  await ready(p)
  await saved()
  st = await current()
  assert(st.controlled && st.priority === 'master' && st.audience === '第一次玩的学生')
  assert(st.versions.every(x => x.spec.theme === 'sunset'))
  const spec = st.versions[0].spec
  assert.equal(spec.hero, 'fox')
  assert.equal(spec.goal, 8)
  assert.equal(spec.theme, 'sunset')
  assert(spec.effects.includes('double'))
  log('cross-project memory only reorders candidate search, with a simultaneous baseline and opt-out')
  await click('RSI 进化')
  await click('手动实验')
  assert.equal(await btn('提高挑战').getAttribute('aria-pressed'), 'true')
  await click('降低挫败')
  const memorySwitch = p.getByRole('switch', { name: '参考跨项目经验' })
  assert(!(await memorySwitch.isChecked()))
  await memorySwitch.click()
  await click('运行 3 轮以内的优化')
  await p.locator('.memory-outcome').waitFor({ timeout: 30000 })
  await saved()
  const applied = (await current()).experiments[0]
  assert(applied.control?.startId === applied.startId && applied.control?.goal === applied.goal)
  await click('版本记录')
  await click('经验库')
  await click('移除', d)
  await saved()
  assert.equal((await space()).space.memory.length, 0)
  await click('关闭', d)
  await click('创作台')
  await click('AI 游戏设计师')
  await click('视听')
  await click('锁定场景')
  await click('AI 制作人')
  await send('换成星夜')
  await p.getByText(/场景已锁定。当前版本未改变/).waitFor()
  await click('AI 游戏设计师')
  await click('视听')
  await click('解锁场景')
  await click('AI 制作人')
  await p.locator('.gameframe').click()
  await p.keyboard.down('ArrowRight')
  await wait(300)
  await p.keyboard.press('Space')
  await wait(300)
  await p.keyboard.up('ArrowRight')
  await p.keyboard.press('p')
  await click('定格修改')
  await p.locator('.gameframe').click({ position: { x: 421, y: 225 } })
  await send('每收集 5 枚金币恢复一颗心')
  await p.locator('.version-drop').filter({ hasText: '联动奖励' }).waitFor()
  await saved()
  st = await current()
  assert.equal(st.versions.length, 4)
  assert.equal(st.versions.at(-1).spec.rules[0].give, 'heal')
  assert(st.versions.at(-1).mark.frame > 0)
  await click('上传背景图片')
  await d.locator('input[type=file]').setInputFiles('public/assets/sky.webp')
  await click('生成场景分支')
  await d.waitFor({ state: 'hidden' })
  await ready(p)
  await saved()
  assert((await current()).versions.at(-1).spec.art)
  log('snapshot, revocation, distinct exports and clean import')
  await click('发布')
  await click('生成本机试玩链接')
  const url = await p.locator('.link-line a').first().getAttribute('href')
  const play = await ctx.newPage()
  await play.goto(url)
  await gameTest(play)
  await click('撤回')
  await click('确认撤回')
  await p.locator('.link-line a').waitFor({ state: 'detached' })
  assert.match(await (await fetch(url)).text(), /已撤回/)
  const html = await download('下载可分享的 HTML', 'game.html')
  await gameTest(await standalone(html))
  await click('关闭', d)
  const prj = await deliver(1, '可编辑项目', 'game.playfold.json')
  const data = JSON.parse(readFileSync(prj, 'utf8'))
  assert.equal(data.project.versions.length, 5)
  assert(!data.project.versions.some(r => r.mark))
  assert(!data.project.runs.length)
  const md = await deliver(2, '游戏设计稿', 'game.md')
  assert(readFileSync(md, 'utf8').includes('恢复一颗心'))
  await p.locator('.project-box input').setInputFiles(prj)
  await p.locator('.project-title').filter({ hasText: '导入' }).waitFor()
  await saved()
  await p.reload()
  await ready(p)
  assert.equal((await current()).versions.length, 5)
  log('rally track map editing and strategy shift')
  await selectGame('风屿拉力赛')
  await click('RSI 进化')
  await click('决策对照')
  await shot('decision')
  const bars = await p.locator('.branch-bar').allInnerTexts()
  assert(bars[0].includes('20') && bars[1].includes('9') && bars[1].includes('11'))
  await click('创作台')
  await click('AI 游戏设计师')
  await click('数值与地图')
  await click('第 2 段')
  await p.getByLabel('近路节省').focus()
  await p.keyboard.press('Home')
  await shot('tuning')
  await click('保存为新分支')
  await saved()
  assert.equal((await current()).versions.at(-1).spec.layout[2].skip, 40)
  log('local blind test, no preference and early exit')
  await selectGame('浮岛果园')
  await click('RSI 进化')
  await click('真人反馈')
  await click('开始同机盲测')
  await click('开始试玩')
  const both = async page => {
    for (let i = 0; i < 2; i++) {
      await page.locator('.garden-bar button').first().waitFor()
      await page.keyboard.press('1')
      await page.keyboard.press('2')
      await click('受挫', page)
      await click(i ? '给出选择' : '体验版本 B', page)
    }
  }
  await both(p)
  await click('两版都不玩')
  await p.locator('textarea').fill('本地浏览器验收，测试弃选。')
  await click('提交选择')
  await click('返回实验室')
  await saved()
  assert.equal((await current()).votes[0].pick, 'none')
  await click('开始同机盲测')
  await click('开始试玩')
  await click('离开试玩')
  await click('确认退出')
  await saved()
  st = await current()
  assert.equal(st.votes[0].pick, 'exit')
  assert.equal(st.votes[0].pair[0], st.votes[1].pair[1])
  log('unplugged mobile blind pack, feedback import, duplicate rejection and marked input replay')
  const blind = await download('导出盲测包', 'blind.html')
  const contents = readFileSync(blind, 'utf8')
  assert(
    !contents.includes(st.brief) &&
      !contents.includes(st.votes[1].comment) &&
      !contents.includes(st.versions[1].title),
  )
  const guest = await standalone(blind, { width: 390, height: 844 })
  await click('开始试玩', guest)
  await shot('mobile-blind', guest)
  await both(guest)
  await click('版本 A', guest)
  await guest.locator('textarea').fill('离线回传验收')
  await click('确认选择', guest)
  const receipt = await download('下载反馈文件', 'test.feedback.json', guest)
  await guest.close()
  const upload = p.getByLabel('选择盲测反馈文件')
  await upload.setInputFiles(receipt)
  await p.getByText('离线回传验收', { exact: true }).waitFor()
  await upload.setInputFiles(receipt)
  await p.getByText(/已经导入过了/).waitFor()
  await saved()
  st = await current()
  assert.equal(st.votes.length, 3)
  assert(st.votes[0].external)
  assert.equal(st.votes[0].moments.length, 2)
  await p.locator('.feelings .author-list button').first().click()
  await parallel.waitFor()
  await click('关闭平行试玩', parallel)
  await click('用反馈优化')
  assert(await p.getByRole('switch', { name: '参考体验标记' }).isChecked())
  await click('运行 3 轮以内的优化')
  await p.locator('.experiment-card').waitFor()
  await saved()
  assert((await current()).experiments[0].feedback?.n >= 1)
  const report = JSON.parse(readFileSync(await deliver(4, '实验报告', 'summary.json'), 'utf8'))
  assert.equal(report.localBlindTests.sessions, 3)
  assert(!JSON.stringify(report).includes('离线回传验收'))
  log('mobile viewport navigation and level editor')
  await p.setViewportSize({ width: 390, height: 844 })
  await click('真人反馈')
  await shot('mobile-feedback')
  await click('创作台')
  await shot('mobile-studio')
  await click('AI 游戏设计师')
  await click('数值与地图')
  await click('第 3 天')
  await p.getByLabel('当天市价').focus()
  await p.keyboard.press('Home')
  await shot('calendar')
  await click('保存为新分支')
  await saved()
  assert.equal((await current()).versions.at(-1).spec.layout[3].price, 3)
  log('standalone studio, network disabled, local persistence and rebuildable source ZIP')
  p = await standalone(resolve('build/Playfold.html'), { width: 1280, height: 840 })
  await ready(p)
  await selectGame('云端邮差')
  await send('换成赤狐和星空，加入滑翔')
  await p.locator('.version-drop').filter({ hasText: 'V04' }).waitFor()
  await saved()
  assert((await p.locator('.saved-mark').getAttribute('title')).includes('IndexedDB'))
  await p.reload()
  await ready(p)
  await p.locator('.version-drop').filter({ hasText: 'V04' }).waitFor()
  const zip = await deliver(3, '完整游戏源码', 'source.zip')
  const gear = unzipSync(readFileSync(zip))
  for (const k of [
    'game.json',
    'src/core/logic.ts',
    'src/core/orbit.ts',
    'src/runtime/player.tsx',
    'scripts/rebuild.mjs',
    'design.md',
    'manifest.json',
    'licenses/NOTICE.txt',
    'replay.json',
    'index.html',
  ])
    assert(gear[k], k)
  const manifest = JSON.parse(strFromU8(gear['manifest.json']))
  assert.equal(JSON.parse(strFromU8(gear['game.json'])).spec.hero, 'fox')
  for (const [name, sha] of [
    ['index.html', manifest.htmlSHA256],
    ['game.json', manifest.gameSHA256],
    ['replay.json', manifest.replaySHA256[0]],
    ...manifest.assets.map(a => [a.path, a.sha256]),
  ]) {
    assert.equal(createHash('sha256').update(gear[name]).digest('hex'), sha)
  }
  const playable = await deliver(0, '可玩游戏', 'offline-game.html')
  await gameTest(await standalone(playable))
  await click('RSI 进化')
  await click('真人反馈')
  await download('导出盲测包', 'offline-blind.html')
  await shot('offline')
  log('study archive, two independent games, remote result and matched author project')
  const testPack = unzipSync(readFileSync('build/Playfold-study.zip'))
  const fileOf = suffix => {
    const key = Object.keys(testPack).find(k => k.endsWith(suffix))
    assert(key)
    const path = join(out, 'sample' + suffix)
    writeFileSync(path, testPack[key])
    return path
  }
  const sampleHtml = fileOf('.html'),
    originalProject = fileOf('.playfold.json')
  const studyData = JSON.parse(readFileSync(originalProject, 'utf8'))
  assert.equal(studyData.project.votes.length, 0)
  const person = await standalone(sampleHtml)
  await click('开始试玩', person)
  for (let i = 0; i < 2; i++) {
    await person.locator('.trial-game canvas').waitFor()
    await person.locator('.stage-cover').waitFor({ state: 'hidden' })
    await person.keyboard.down('ArrowRight')
    await person.keyboard.press('Space')
    await wait(490)
    await person.keyboard.up('ArrowRight')
    await click('有趣', person)
    await btn(i ? '给出选择' : '体验版本 B', person).click({ timeout: 15000 })
  }
  await click('版本 B', person)
  await person.locator('textarea').fill('仅供自动化流程验收')
  await click('确认选择', person)
  const received = await download('下载反馈文件', 'sample.feedback.json', person)
  await person.close()
  await p.locator('.project-box input').setInputFiles(originalProject)
  await p.locator('.project-title').filter({ hasText: '能量实验' }).waitFor()
  await ready(p)
  await click('RSI 进化')
  await click('真人反馈')
  await p.getByLabel('选择盲测反馈文件').setInputFiles(received)
  await p.getByText('仅供自动化流程验收', { exact: true }).waitFor()
  await p.locator('.feelings .author-list button').first().click()
  await p.locator('.parallel-page').waitFor()
  await click('关闭平行试玩')
  await saved()
  if (process.env.PLAYFOLD_REBUILT) await gameTest(await standalone(resolve(process.env.PLAYFOLD_REBUILT)))
  assert.deepEqual(errors, [])
  console.log('All browser checks passed. No model requests. Artifacts: ' + out)
} catch (e) {
  console.error('Failure during:', active, errors)
  if (p && !p.isClosed()) {
    console.error((await p.locator('body').innerText()).slice(-350))
    await p.screenshot({ path: join(out, 'failure.png') })
  }
  throw e
} finally {
  await browser?.close()
  if (child.exitCode === null && child.signalCode === null) {
    const ended = once(child, 'exit')
    child.kill('SIGTERM')
    await ended
  }
  rmSync(db, { recursive: true, force: true })
}
