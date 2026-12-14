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
import { upgrades } from '../src/runtime/campaign.ts'
import { newSpace } from '../src/core/project.ts'
import { demonstration } from '../src/core/footage.ts'
import { compileCampaign } from '../src/core/campaign.ts'
import { ENGINE } from '../src/core/evaluate.ts'

const db = mkdtempSync(join(tmpdir(), 'playfold-test-'))
const useWebKit = process.env.PLAYFOLD_ENGINE === 'webkit'
const out = resolve(useWebKit ? 'build/production-webkit' : 'build/production-chrome')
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
  await page.locator('.flight-view button[aria-label=暂停],.player .start:has-text("暂停")').waitFor()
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

  const nav = async name => click(name, p.locator('.topbar nav'))
  const startGame = async (name, brief, auto, direction) => {
    await click('新建游戏')
    await p.locator('#game-query').fill(brief)
    await p.locator('.game-title-control input').fill(name)
    if (direction) {
      await click(direction, p.locator('.mission-choices'))
      assert.equal(await p.locator('#game-query').inputValue(), brief)
      assert.equal(await p.locator('.mission-choices [aria-pressed=true]').textContent(), direction)
      await shot('create')
    }
    if (!auto) await click('由我选版')
    await click(auto ? '开始全自动制作' : '生成三个版本')
    await p.locator('.project-title').filter({ hasText: name }).waitFor()
    await ready(p)
    return await until(x => x.name === name)
  }
  const downloadable = async (label, filename) => {
    await click('导出')
    await p.locator('.delivery-choices button').filter({ hasText: label }).first().click()
    return download('下载' + label, filename)
  }
  const menu = async (count = 3) => {
    await p
      .locator('.duo-window')
      .nth(count - 1)
      .locator('canvas[data-renderer]')
      .waitFor({ timeout: 15000 })
    assert.equal(await p.locator('.duo-window').count(), count)
    assert(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)))
  }
  const populated = async () =>
    p.locator('.duo-window canvas').evaluateAll(canvases =>
      canvases.map(c => {
        const t = document.createElement('canvas')
        t.width = 64
        t.height = 36
        const g = t.getContext('2d')
        g.drawImage(c, 0, 0, 64, 36)
        return t.toDataURL().slice(0, 2800)
      }),
    )
  const links = async project => {
    assert.deepEqual(await (await api('releases?project=' + project.id)).json(), [])
  }
  const defaults = await api('workspace', 'PUT', { seq: 0, space: newSpace() })
  assert.equal(defaults.status, 200)
  const prior = await space()
  log('unchanged legacy library when opening a deep link')
  await p.goto(base + '/?showcase=orbit&view=parallel&screens=3')
  await menu()
  await wait(460)
  assert.equal(new Set(await populated()).size, 3)
  assert.deepEqual(await space(), prior)
  await shot('parallel')
  const modes = p.locator('.duo').getByRole('combobox', { name: '画质' })
  const initialTime = await p.getByLabel('同步时间轴').inputValue()
  await modes.selectOption('compatible')
  await p.waitForFunction(
    () => document.querySelectorAll('.duo canvas[data-renderer=compatible]').length === 3,
  )
  assert.equal(await p.locator('.duo .pf-graphics span').innerText(), '兼容画面')
  await modes.selectOption('adaptive')
  assert.equal(await p.getByLabel('同步时间轴').inputValue(), initialTime)
  await nav('创作台')
  await ready(p)
  await shot('studio')
  const kind = await p.locator('.gallery .version-line strong').allTextContents()
  assert.deepEqual(kind, ['失联搜救', '断桥撤离', '失重穿环'])
  await nav('RSI 进化')
  await p.locator('.cycle-results').waitFor()
  await shot('rsi')
  await click('回看首次分歧')
  await menu(2)
  assert.match(await p.locator('.observed-diff').innerText(), /场景.*占优/)
  const seek = p.locator('input[aria-label=同步时间轴]')
  const frame = Number(await seek.inputValue())
  assert(frame > 0)
  await click('上一帧')
  assert.equal(Number(await seek.inputValue()), frame - 1)
  await click('跳到首次分歧')
  assert.equal(Number(await seek.inputValue()), frame)
  await shot('evidence')
  await click('叠影')
  assert(await p.locator('.wipe-input').isVisible())
  await click('关闭平行试玩')
  await nav('创作台')
  await ready(p)
  assert.deepEqual(await space(), prior)
  log('three live canvases, switches, shared trace and takeover')
  await nav('平行试玩')
  await menu()
  const marks = p.locator('.lane-base button')
  assert((await marks.count()) >= 3)
  await marks.last().click()
  assert.equal(await p.locator('.ab-switch button').last().getAttribute('aria-pressed'), 'true')
  await click('回到起点')
  await click('播放对照')
  await wait(320)
  await click('暂停对照')
  assert(+(await seek.inputValue()) > 0)
  await click('共享操作')
  await click('跳到首次分歧')
  await click('回到起点')
  await click('同步操控')
  await p.keyboard.down('w')
  await wait(380)
  await p.keyboard.up('w')
  await p.keyboard.press('Space')
  await wait(380)
  await click('结束录制')
  assert.equal(await p.getByLabel('共享操作序列').inputValue(), 'mine')
  assert(+(await seek.inputValue()) > 1)
  assert.deepEqual(await space(), prior)
  await click('加入主版本回归')
  const reg = await until(x => x.runs.length === 1)
  assert(!reg.runs[0].assisted && reg.runs[0].revision === reg.head)
  assert.equal(
    reg.runs[0].stateHash,
    stateHash(
      replay(reg.versions[3].spec, reg.runs[0].trace.inputs, reg.runs[0].frame, reg.runs[0].trace.seed).state,
    ),
  )
  await click('回到起点')
  await click('下一帧')
  await click('从此接管')
  await wait(170)
  await click('结束录制')
  assert.equal(await btn('加入主版本回归').count(), 0)
  assert.equal((await current()).runs.length, 1)
  await click('并排')
  await menu(2)
  await click('交换版本')
  assert(await btn('主版本 B').isVisible())
  await click('交换版本')
  await click('三屏')
  await menu()
  await click('各自演示')
  await click('选为主版本 B')
  const sample = await until(x => x.production?.sample && x.versions[1].id === x.head)
  assert.equal(sample.versions.length, 4)
  await click('选为主版本 A')
  await until(x => x.head === sample.versions[3].id)
  log('reorder and preview the three selected missions without overwriting the author plan')
  const previous = await current()
  await click('串成远征')
  await p.locator('.assembly').waitFor()
  await shot('montage')
  await click('第3章前移')
  assert.match(await p.locator('.arrange-row').nth(1).innerText(), /三维飞行/)
  await click('连贯试玩')
  await p.locator('.mission-go').waitFor()
  await p.locator('.leave-voyage').click()
  await menu()
  assert.deepEqual((await current()).plan, previous.plan)
  await click('关闭平行试玩')
  await ready(p)
  await until(x => x.head === sample.versions[3].id)
  assert.deepEqual((await space()).space.list.slice(1), prior.space.list)
  log('three different playable offline exports and an editable campaign kit')
  for (const [i, mission] of [undefined, 'escape', 'flight'].entries()) {
    await p.locator('.gallery .version').nth(i).click()
    await ready(p)
    const x = await until(x => x.active === x.versions[i === 0 ? 3 : i].id)
    const s = x.versions.find(v => v.id === x.active).spec
    assert.equal(s.mission, mission)
    await shot('workspace-' + (mission || 'rescue'))
    const output = await downloadable('可玩游戏', (mission || 'rescue') + '.html')
    const html = readFileSync(output, 'utf8')
    assert(!html.includes(x.id))
    const game = await offline(output, true)
    await game.locator('.start:enabled').waitFor()
    await game.locator('.start').dispatchEvent('click')
    const trace = demonstration(s)
    assert(trace.meta.win)
    await playTrace(game, trace)
    await game.locator('.finish-card b').waitFor({ timeout: 6000 })
    assert.equal(await game.locator('.finish-card b').innerText(), '任务完成')
    await game.close()
  }
  await p.locator('.gallery .version').first().click()
  await ready(p)
  const kit = await downloadable('多章冒险源码', 'voyage.zip')
  const files = unzipSync(readFileSync(kit))
  const info = JSON.parse(strFromU8(files['game.json']))
  const manifest = JSON.parse(strFromU8(files['manifest.json']))
  assert.equal(manifest.engine, ENGINE)
  assert.equal(createHash('sha256').update(files['index.html']).digest('hex'), manifest.htmlSHA256)
  assert.deepEqual(info.campaign, JSON.parse(JSON.stringify(compileCampaign(await current()))))
  assert.deepEqual(
    info.campaign.episodes.map(x => x.spec.mission),
    [undefined, 'escape', 'flight'],
  )
  const dest = join(out, 'voyage.html')
  writeFileSync(dest, files['index.html'])
  const voyage = await offline(dest, true)
  await voyage.locator('.mission-go').dispatchEvent('click')
  for (const [i, ep] of info.campaign.episodes.entries()) {
    const trace = JSON.parse(strFromU8(files[manifest.chapters[i].path]))
    assert(trace.meta.win)
    const proof = replay(ep.spec, trace.inputs, trace.inputs.length, trace.seed)
    assert.equal(stateHash(proof.state), trace.finalStateHash)
    let spec = ep.spec
    if (i) {
      await voyage.locator('.loadout').waitFor({ timeout: 5400 })
      const choice = upgrades(ep.spec).findIndex(x => demonstration(x.spec).meta.win)
      assert(choice >= 0)
      spec = upgrades(ep.spec)[choice].spec
      await voyage.locator('.loadout button').nth(choice).dispatchEvent('click')
    }
    await playTrace(voyage, demonstration(spec))
  }
  await voyage.locator('.voyage-tally').waitFor({ timeout: 6400 })
  await shot('voyage-end', voyage)
  await voyage.close()
  await links(sample)
  log('alternate exploration and branch ownership')
  for (const dir of ['策略取舍', '关卡节奏', '单变量', '核心玩法']) {
    const before = await current()
    await p.locator('.gallery .explore').click()
    await click(dir, p.locator('.axis-preview'))
    if ((await p.locator('.reframe-options').count()) !== 1)
      throw Error(await p.getByRole('dialog').innerText())
    if (dir === '策略取舍') await shot('alternatives')
    await click('生成并平行试玩')
    await menu()
    const after = await until(x => x.versions.length === before.versions.length + 2)
    assert.equal(after.head, before.head)
    const [left, right] = after.versions.slice(-2)
    assert.equal(left.parent, before.active)
    assert.equal(right.parent, before.active)
    assert.notDeepEqual(left.spec, right.spec)
    await click('关闭平行试玩')
    await ready(p)
    assert.equal(await p.locator('.gallery .version-line strong').last().innerText(), right.title)
  }
  log('create two branches from a non-active screen and return unchanged on cancel')
  const group = await current()
  await nav('平行试玩')
  await menu()
  const pickThird = p.locator('.lane-label').nth(2)
  await pickThird.click()
  await click('从 C 再探索')
  await p.locator('.reframe-options').waitFor()
  await p.keyboard.press('Escape')
  await p.getByRole('dialog').waitFor({ state: 'detached' })
  await menu()
  assert.deepEqual(await current(), group)
  await click('从 C 再探索')
  await click('生成并平行试玩')
  await menu()
  const more = await until(x => x.versions.length === group.versions.length + 2)
  assert.equal(more.head, group.head)
  assert.equal(more.active, group.versions.at(-1).id)
  assert(more.versions.slice(-2).every(x => x.parent === more.active))
  await click('关闭平行试玩')
  await ready(p)
  log('new project fully automatic, close tab, wait for service, reload once, pause')
  const auto = await startGame(
    '极轨信标',
    '做一款太空冒险。修复三座中继站，找回航行日志。让玩家在直穿和绕行之间做选择。',
    true,
  )
  assert(auto.production.automated && auto.auto?.enabled)
  assert.equal(auto.production.tested, 180)
  assert.equal(auto.production.options.filter(x => !x.reason).length, 1)
  assert.equal(auto.production.selected, auto.versions[0].id)
  assert(!p.url().includes('showcase='))
  const pendingAtClose = !auto.auto.last
  await p.close()
  const done = await until(x => x.auto?.cycles === 1 && x.auto.last)
  assert.notEqual(done.auto.last.mode, 'error')
  assert(done.auto.last.examined > 0)
  assert(!done.auto.last.traces)
  assert.equal(done.votes.length, 0)
  await links(done)
  console.log(
    '  pending at close:',
    pendingAtClose,
    'verdict:',
    done.auto.last.mode,
    'candidates:',
    done.auto.last.examined,
  )
  p = await ctx.newPage()
  p.setDefaultTimeout(14500)
  await p.goto(base + '/?view=rsi')
  await p.locator('.cycle-results').waitFor()
  assert.equal((await current()).id, done.id)
  await wait(880)
  assert.equal((await current()).auto.cycles, 1)
  await click('暂停自动优化', p.locator('.autopilot-desk'))
  await until(x => x.auto?.enabled === false)
  await shot('generated-rsi')
  await nav('创作台')
  await ready(p)
  log('manual opt-out, user brief, edit and save a different mission with unchanged art')
  const manual = await startGame('星河信使', '跨越四座引力环，初始氧气 85 秒。', false, '失重穿环')
  assert(!manual.auto?.enabled && !manual.production.automated)
  assert.equal(manual.versions[0].spec.mission, 'flight')
  assert.equal(manual.versions[0].spec.length, 4)
  assert.equal(manual.versions[0].spec.goal, 85)
  assert.equal(manual.head, manual.versions[0].id)
  await click('AI 游戏设计师')
  await click('玩法')
  await click('断桥撤离', p.locator('.mission-pick'))
  await click('保存为新分支')
  const changed = await until(x => x.versions.length === 4)
  assert.equal(changed.versions[3].spec.mission, 'escape')
  assert.equal(changed.versions[3].spec.theme, manual.versions[0].spec.theme)
  await links(changed)
  await nav('平行试玩')
  for (const [width, height] of [
    [320, 688],
    [390, 844],
    [768, 1024],
    [820, 882],
    [1024, 768],
    [1280, 800],
    [1440, 900],
  ]) {
    await p.setViewportSize({ width, height })
    await menu()
    const overflow = await p.evaluate(() =>
      Array.from(document.querySelectorAll('.parallel-page,.duo-settings,.duo-transport,.duo-actions'))
        .filter(x => x.scrollWidth > x.clientWidth + 1)
        .map(x => x.className),
    )
    assert.deepEqual(overflow, [], 'overflow at ' + width + ' px')
  }
  assert.deepEqual(errors, [])
  console.log('Production workflow verified')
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
