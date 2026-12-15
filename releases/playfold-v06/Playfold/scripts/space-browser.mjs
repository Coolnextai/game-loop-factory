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
import { replay, stateHash } from '../src/core/play.ts'
import { robotTrace } from '../src/core/replay.ts'
import { upgrades } from '../src/runtime/campaign.ts'
import { newSpace } from '../src/core/project.ts'
import { has } from '../src/core/spec.ts'

const db = mkdtempSync(join(tmpdir(), 'playfold-test-'))
const useWebKit = process.env.PLAYFOLD_ENGINE === 'webkit'
const out = resolve(useWebKit ? 'build/space-webkit' : 'build/space-chrome')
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

// Drive the public keyboard controls with the recorded masks. Virtualise only presentation time.
// No access to the game state, React tree, runner or bundled functions is needed in the page.
async function offline(path, virtual = false, touch = false) {
  const page = await browser.newPage({
    viewport: touch ? { width: 844, height: 390 } : { width: 1440, height: 900 },
    locale: 'zh-CN',
    hasTouch: touch,
    acceptDownloads: true,
  })
  page.setDefaultTimeout(22000)
  page.on('pageerror', e => errors.push(e.message))
  await page.route(/^https?:/, route => {
    errors.push('External request in offline game')
    return route.abort()
  })
  if (!virtual && !touch && !useWebKit) {
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        const ctx = get.call(this, type, ...args)
        if (type === 'webgl2' && ctx) window.cycleGL = ctx.getExtension('WEBGL_lose_context')
        return ctx
      }
    })
  }
  if (virtual)
    await page.addInitScript(() => {
      const old = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (k, ...args) {
        return k === 'webgl2' ? null : old.call(this, k, ...args)
      }
      let next = 0,
        clock = 1
      const frames = new Map()
      window.requestAnimationFrame = cb => {
        frames.set(++next, cb)
        return next
      }
      window.cancelAnimationFrame = id => frames.delete(id)
      window.advanceClock = count => {
        clock += count * (1000 / 60 + 0.00005)
        const jobs = [...frames.values()]
        frames.clear()
        for (const cb of jobs) cb(clock)
      }
    })
  await page.goto(pathToFileURL(path).href)
  return page
}
async function playTrace(page, trace) {
  await page.locator('.flight-view button[aria-label=暂停]').waitFor()
  assert.equal(await page.locator('canvas').getAttribute('data-renderer'), 'compatible')
  await page.evaluate(inputs => {
    const keys = ['KeyA', 'KeyD', 'Space', 'ShiftLeft', 'KeyE', 'KeyW', 'KeyS', 'KeyQ', 'KeyF']
    const target = document.querySelector('.gameframe')
    const send = (code, down) =>
      target.dispatchEvent(
        new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true, cancelable: true }),
      )
    window.advanceClock(0)
    let prior = 0
    for (let i = 0; i < inputs.length; ) {
      const v = inputs[i]
      for (let n = 0; n < keys.length; n++) if ((prior ^ v) & (1 << n)) send(keys[n], !!(v & (1 << n)))
      let count = 1
      while (count < 7 && inputs[i + count] === v) count++
      window.advanceClock(count)
      prior = v
      i += count
    }
    for (let n = 0; n < keys.length; n++) if (prior & (1 << n)) send(keys[n], false)
  }, trace.inputs)
}
async function completedVoyage(path, campaign, style) {
  const page = await offline(path, true)
  try {
    await page.locator('.mission-go').dispatchEvent('click')
    for (const [i, ep] of campaign.episodes.entries()) {
      let s = ep.spec
      if (i) {
        await page.locator('.loadout').waitFor()
        if (i === 1 && style === 1) {
          await shot('loadout', page)
          await page.reload()
          await page.locator('.mission-back').dispatchEvent('click')
          assert.equal(await page.locator('.voyage-body h1').innerText(), ep.title)
        }
        const kits = upgrades(s)
        const which = style === 1 ? 0 : Math.min(1, kits.length - 1)
        s = kits[which].spec
        await page.locator('.loadout button').nth(which).dispatchEvent('click')
      }
      const trace = robotTrace(s, 0, style === 0 && i === 2 ? 2 : style)
      if (i === 2 && style === 0) assert(trace.inputs[0] & 16, 'magnetic departure at third chapter')
      assert(trace.meta.win, 'the recorded walkthrough must reach the star gate')
      await playTrace(page, trace)
      if (i < campaign.episodes.length - 1) await page.locator('.loadout').waitFor({ timeout: 5000 })
    }
    await page.locator('.voyage-tally').waitFor({ timeout: 5000 })
    const name = await page.locator('.voyage-body h1').innerText()
    assert.equal(name, style ? '全员归航' : '重返信号圈')
    const text = await page.locator('.voyage-body p').first().innerText()
    assert.equal(text, style ? campaign.secret : campaign.ending)
    await shot(style ? 'hidden-ending' : 'regular-ending', page)
    await page.reload()
    assert.equal(await page.locator('.mission-back').count(), 0)
    console.log('  completed', name, 'by replaying input events')
  } catch (e) {
    if (!page.isClosed()) {
      console.log('  game screen:', (await page.locator('body').innerText()).slice(0, 180))
      await page.screenshot({ path: join(out, 'failed-voyage.png') })
    }
    throw e
  } finally {
    await page.close()
  }
}
async function until(fn) {
  for (let i = 0; i < 170; i++) {
    const before = await current()
    if (fn(before)) return before
    await wait(100)
  }
  throw new Error('No expected change in the isolated workspace')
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
      if (m.type() === 'error') {
        console.error('Browser error at', active, m.text().slice(0, 160))
        errors.push(m.text().slice(0, 160))
      }
    })
  })
  p = await ctx.newPage()

  p.setDefaultTimeout(24000)
  log('real-time preview, previous edition workspace, 3D studio and designer entry')
  assert.equal((await api('workspace', 'PUT', { seq: 0, space: newSpace() })).status, 200)
  await p.goto(base + '/?project=space&role=designer')
  await ready(p)
  await saved()
  const primary = await current()
  assert.equal(primary.versions[0].spec.kind, 'space')
  assert.equal(primary.votes.length, 0)
  const stage = p.locator('.gameframe').first()
  if (!useWebKit) assert.equal(await stage.getAttribute('data-renderer'), 'webgl2')
  await shot('designer')
  const quality = p.getByRole('combobox', { name: '画质' })
  await quality.selectOption('compatible')
  await p.locator('.gameframe[data-renderer="compatible"]').first().waitFor()
  await quality.selectOption('smooth')
  if (!useWebKit) await p.locator('.gameframe[data-resolution="816"]').first().waitFor()
  await quality.selectOption('fidelity')
  await p.locator('.gameframe[data-resolution="1440"]').first().waitFor()
  await quality.selectOption('adaptive')
  log('scripted demonstration, in-preview takeover and author session protection')
  await click('演示侧翼绕行')
  await p.getByText('正在回放', { exact: true }).waitFor()
  await p.keyboard.down('w')
  await p.getByText('试玩中', { exact: true }).waitFor()
  await p.keyboard.up('w')
  await click('重新开始 (R)')
  await p.getByText('实时预览', { exact: true }).waitFor()
  assert.equal((await current()).runs.length, 0)
  await p.keyboard.down('w')
  await p.getByText('试玩中', { exact: true }).waitFor()
  await wait(200)
  await p.keyboard.up('w')
  await click('演示直穿断桥')
  await click('保留试玩')
  await click('重新开始 (R)')
  await click('玩法库')
  await click('闪避储能')
  await click('失联电台')
  await shot('library')
  await click('组合检索')
  const count = p.locator('.catalog-found')
  await p.getByText('889 个结果', { exact: true }).waitFor()
  await click('下一页组合')
  await p.getByText('2 / 89', { exact: true }).waitFor()
  await click('上一页组合')
  const query = p.getByLabel('搜索玩法')
  await query.fill('磁轨 护盾')
  await p.getByRole('combobox', { name: '组合数量' }).selectOption('3')
  assert.equal(await count.innerText(), '159 个结果')
  await shot('catalog')
  await p.setViewportSize({ width: 390, height: 844 })
  await shot('catalog-phone')
  await p.setViewportSize({ width: 320, height: 640 })
  await shot('catalog-small')
  await query.fill('不存在的方案')
  await p.getByText(/没有符合条件的搭配/).waitFor()
  await p.setViewportSize({ width: 1440, height: 900 })
  await query.fill('闪避储能 失联电台')
  await p.getByRole('combobox', { name: '组合数量' }).selectOption('2')
  const matched = btn('失联电台 × 闪避储能')
  assert.equal(await count.innerText(), '1 个结果')
  assert.equal(await matched.getAttribute('aria-pressed'), 'true')
  await matched.click()
  assert(await btn('试跑并预览').isDisabled())
  await matched.click()
  await click('试跑并预览')
  await p.locator('.pitch-option[aria-pressed=true]').waitFor()
  await click('联动')
  assert.equal(await p.locator('.rule-proof').count(), 3)
  await shot('logic')
  await click('放弃')
  await click('提案')
  await p.getByLabel('设计要求').fill('第 2 区断口 3.8 米，补氧 9 秒')
  await click('推演玩法')
  await p.locator('.pitch-option[aria-pressed=true]').waitFor()
  assert.equal(await p.locator('.pitch-option').count(), 3)
  await shot('candidate')
  await click('放弃')
  log('multi-chapter HTML, ZIP, all assets, per-chapter replay hashes and frozen local snapshot')
  await click('章节')
  await shot('chapters')
  const playable = await download('导出远征 HTML', 'voyage.html')
  await click('导出')
  await p.locator('.delivery-choices button').filter({ hasText: '多章冒险源码' }).click()
  const src = await download('下载多章冒险源码', 'voyage.zip')
  const files = unzipSync(readFileSync(src))
  const info = JSON.parse(strFromU8(files['game.json']))
  const manifest = JSON.parse(strFromU8(files['manifest.json']))
  assert.equal(info.campaign.episodes.length, 3)
  assert(has(info.campaign.episodes[2].spec, 'rail'))
  assert(files['tsconfig.json'])
  assert(has(info.campaign.episodes[1].spec, 'flare'))
  assert(has(info.campaign.episodes[2].spec, 'sync'))
  assert.equal(manifest.chapters.length, 3)
  assert.equal(manifest.assets.length, 8)
  for (const a of manifest.assets)
    assert.equal(createHash('sha256').update(files[a.path]).digest('hex'), a.sha256)
  assert.equal(createHash('sha256').update(readFileSync(playable)).digest('hex'), manifest.htmlSHA256)
  for (const [i, c] of manifest.chapters.entries()) {
    const trace = JSON.parse(strFromU8(files[c.path]))
    assert.equal(createHash('sha256').update(files[c.path]).digest('hex'), manifest.replaySHA256[i])
    const end = replay(info.campaign.episodes[i].spec, trace.inputs, trace.inputs.length, trace.seed).state
    assert.equal(stateHash(end), trace.finalStateHash)
    assert.equal(trace.finalStateHash, c.terminal)
    assert.equal(end.status, 'won')
    assert(trace.meta.win)
    assert.equal(trace.meta.score, info.campaign.episodes[i].spec.length)
  }
  const html = readFileSync(playable, 'utf8')
  assert(!html.includes(primary.id) && !html.includes(primary.versions[0].id))
  await click('发布')
  await p.getByRole('switch', { name: '发布完整多章远征' }).click()
  await p.getByText(/3 章均有脚本/).waitFor()
  await click('生成本机试玩链接')
  const href = await p.locator('.link-line a').first().getAttribute('href')
  const snapshot = await fetch(href)
  assert.equal(snapshot.status, 200)
  const data = await snapshot.text()
  assert(data.includes(info.campaign.secret))
  await click('关闭', p.getByRole('dialog'))
  await click('添加章节')
  await p.getByLabel('章节名称').fill('插入的测试章节')
  await p.locator('.chapter-body').getByLabel('地图种子').fill('819')
  await p.getByRole('switch', { name: '跟随主版本' }).click()
  await click('章节前移')
  const stored = await until(x => x.plan?.stages[2]?.title === '插入的测试章节')
  assert(stored.plan.stages[2].follow)
  assert.equal(stored.plan.stages[2].seed, 819)
  assert(!(await (await fetch(href)).text()).includes('插入的测试章节'))
  await click('移除章节')
  await until(x => x.plan?.stages.length === 3)
  await click('试玩远征')
  await p.locator('.mission-go').waitFor()
  await click('返回创作台')
  await p.locator('.chapter-body').waitFor()
  await click('发布')
  await click('撤回')
  await click('确认撤回')
  await p.locator('.link-line').waitFor({ state: 'hidden' })
  await click('关闭', p.getByRole('dialog'))
  log('designer branch creation and persistence')
  await click('提案')
  await click('玩法库')
  await click('临界逃生')
  await click('试跑并预览')
  await click('保存为新分支')
  const edited = await until(x => x.versions.length === 4)
  assert.equal(edited.versions[3].source, 'AI 游戏设计师')
  assert(has(edited.versions[3].spec, 'jets'))
  assert.equal(edited.head, primary.head)
  log('automatic RSI with the tab closed, independent checks, restore and pause')
  await click('全自动 RSI')
  assert.equal(await p.getByRole('switch', { name: '连续探索' }).getAttribute('aria-checked'), 'true')
  await shot('automatic')
  await click('开启全自动')
  await until(x => x.auto?.enabled)
  await p.close()
  const promoted = await until(x => x.auto?.last)
  assert.equal(promoted.auto.last.mode, 'adopted')
  assert.equal(promoted.active, edited.active)
  assert.equal(promoted.versions.length, 5)
  assert(promoted.experiments[0].auto.second.safe)
  p = await ctx.newPage()
  p.setDefaultTimeout(23000)
  await p.goto(base + '/?view=studio')
  await ready(p)
  await click('全自动 RSI')
  await shot('auto-accepted')
  await click('实验详情')
  await p.locator('.round-details summary').first().click()
  await p.locator('.experiment-card .holdout').first().waitFor()
  assert.equal(await p.locator('.experiment-card .holdout').count(), 2)
  await p.locator('.holdout').first().scrollIntoViewIfNeeded()
  await shot('evidence')
  await click('全自动 RSI')
  await click('撤回并暂停', p.getByRole('dialog'))
  const restored = await until(x => x.auto && !x.auto.enabled)
  assert.equal(restored.head, primary.head)
  await p.keyboard.press('Escape')
  await click('创作台')
  await ready(p)
  await p.setViewportSize({ width: 390, height: 844 })
  await shot('mobile')
  await p.setViewportSize({ width: 1440, height: 900 })
  log(
    'real keyboard input, touch, sound, restart, loss and both complete campaign endings outside the studio',
  )
  const game = await offline(playable)
  await game.locator('.voyage-bg').waitFor()
  await shot('cover', game)
  await click('开始远征', game)
  await game.locator('.flight-tools button[aria-label=暂停]').waitFor()
  await shot('live', game)
  await click('声音', game)
  await game.keyboard.down('w')
  await game.keyboard.press('q')
  await wait(510)
  await game.keyboard.press('Space')
  await wait(150)
  await game.keyboard.up('w')
  await game.keyboard.press('p')
  await game.locator('.flight-tools button[aria-label=继续]').waitFor()
  const pausedFrame = await game.locator('.gameframe').getAttribute('data-frame')
  assert(Number(pausedFrame) > 0)
  const settings = game.getByRole('combobox', { name: '画质' })
  await settings.selectOption('compatible')
  await game.locator('.gameframe[data-renderer="compatible"]').waitFor()
  await settings.selectOption('adaptive')
  if (!useWebKit) {
    await game.locator('.gameframe[data-renderer="webgl2"]').waitFor()
    await game.evaluate(() => window.cycleGL.loseContext())
    await game.locator('.gameframe[data-renderer="compatible"]').waitFor()
    await game.evaluate(() => window.cycleGL.restoreContext())
    await game.locator('.gameframe[data-renderer="webgl2"]').waitFor()
    await shot('restored-context', game)
    console.log('  forced WebGL loss, fallback, restoration on the same paused frame')
  }
  assert.equal(await game.locator('.gameframe').getAttribute('data-frame'), pausedFrame)
  await click('重新挑战本章', game)
  await click('全屏', game)
  await game.locator('.pf-stage.theater').waitFor()
  await game.keyboard.press('Escape')
  await click('返回标题画面', game)
  await game.locator('.mission-go').waitFor()
  await game.close()
  const mobile = await offline(playable, false, true)
  await mobile.setViewportSize({ width: 390, height: 844 })
  await shot('mobile-title', mobile)
  await mobile.locator('.mission-go').tap()
  await mobile.locator('.flight-tools button[aria-label=暂停]').waitFor()
  await mobile.locator('.stick').waitFor()
  await mobile.locator('.flight-action').last().tap()
  await shot('mobile-play', mobile)
  await mobile.setViewportSize({ width: 844, height: 390 })
  await shot('landscape-play', mobile)
  await mobile.locator('.mission-keys').waitFor({ state: 'hidden' })
  for (const [width, height] of [
    [844, 390],
    [667, 375],
    [568, 320],
    [390, 844],
    [320, 640],
  ]) {
    await mobile.setViewportSize({ width, height })
    await wait(145)
    const clean = await mobile.evaluate(() => {
      const game = document.querySelector('canvas').getBoundingClientRect()
      return [...document.querySelectorAll('.space-actions button,.space-pad .stick')].every(n => {
        const b = n.getBoundingClientRect()
        return (
          b.width > 32 &&
          b.height > 32 &&
          b.left >= 0 &&
          b.right <= innerWidth + 1 &&
          b.top >= 0 &&
          b.bottom <= innerHeight + 1 &&
          (b.left >= game.right - 1 || b.right <= game.left + 1 || b.top >= game.bottom - 1)
        )
      })
    })
    assert(clean, 'Touch layout ' + width + 'x' + height)
  }
  await mobile.close()
  await completedVoyage(playable, info.campaign, 1)
  await completedVoyage(playable, info.campaign, 0)

  const loss = await offline(playable, true)
  await loss.locator('.mission-go').dispatchEvent('click')
  await playTrace(loss, { inputs: Array(2700).fill(32) })
  await loss.getByText('偏离航线', { exact: true }).waitFor({ timeout: 7000 })
  await loss.locator('.mission-go').dispatchEvent('click')
  await loss.locator('.flight-view').waitFor()
  await loss.close()
  log(
    'offline comparison and paired feedback import, using synthetic evidence only in the isolated test database',
  )
  const external = await offline(resolve('build/space-study/01-仅发给玩家/星环回声-盲测.html'))
  await click('开始试玩', external)
  for (let i = 0; i < 2; i++) {
    await external.locator('.trial-game canvas[data-renderer]').waitFor()
    await external.keyboard.down('w')
    await wait(550)
    await external.keyboard.up('w')
    await click('有趣', external)
    await click(i ? '给出选择' : '体验版本 B', external)
  }
  await click('版本 A', external)
  await external.locator('textarea').fill('自动验收样本，非真人反馈')
  await click('确认选择', external)
  const receipt = await download('下载反馈文件', 'campaign.feedback.json', external)
  await external.close()
  await p
    .locator('.project-box input')
    .setInputFiles(resolve('build/space-study/02-创作者保留/路线实验.playfold.json'))
  await p.locator('.project-title').filter({ hasText: '路线实验' }).waitFor()
  await ready(p)
  await click('RSI 进化')
  await click('真人反馈')
  await p.getByLabel('选择盲测反馈文件').setInputFiles(receipt)
  await p.getByText('自动验收样本，非真人反馈', { exact: true }).waitFor()
  const lab = await until(x => x.votes.length === 1)
  assert(!lab.auto)
  assert.equal(lab.votes[0].moments.length, 2)
  log('v1 to v2 migration, preserved projects, one new sample, no opt-in or synthetic records')
  await saved()
  const prior = await space()
  const legacy = { ...prior.space }
  delete legacy.era
  legacy.list = legacy.list.filter(x => x.versions[0].spec.kind !== 'space')
  assert.equal(legacy.list.length, 3)
  legacy.current = legacy.list[1].id
  const put = await api('workspace', 'PUT', { space: legacy, seq: prior.seq })
  assert(put.ok)
  await p.goto(base + '/?view=studio')
  await ready(p)
  await saved()
  const after = (await space()).space
  assert.equal(after.era, 2)
  assert.equal(after.current, legacy.current)
  assert.deepEqual(after.list.slice(0, 3), legacy.list)
  assert.equal(after.list.length, 4)
  assert(!after.list[3].auto)
  await p.goto(base + '/?project=space&play=journey')
  await p.locator('.mission-go').waitFor()
  assert.equal((await space()).space.list.length, 4)
  assert.deepEqual(errors, [])
  console.log('Space adventure, playtest import, designer and automatic checks passed.')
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
