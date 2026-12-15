// End-to-end contract for the studio. Only loopback test doubles are contacted.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as later } from 'node:timers/promises'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { unzipSync, strFromU8 } from 'fflate'
import { exerciseModules, fixtureFile } from './modules-browser.mjs'
import { localMesh, readMesh } from '../src/tide/mesh.ts'
import { checkLine, importLine } from '../src/pipeline/check.ts'
import { fingerprint } from '../src/tide/design.ts'
import { replay, hash } from '../src/tide/pilot.ts'
const engine = process.env.PLAYFOLD_ENGINE === 'webkit' ? webkit : chromium
const dir = mkdtempSync(join(tmpdir(), 'playfold7-browser-'))
const out = resolve('build/beta-' + engine.name())
mkdirSync(out, { recursive: true })
const calls = [],
  errs = []
const mockKey = 'fixture-' + randomUUID()
const mock = createServer(async (req, res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const data = JSON.parse(Buffer.concat(chunks))
  calls.push({ path: req.url, ...data, key: req.headers.authorization })
  if (req.url === '/fail') {
    res.writeHead(429)
    return res.end('unavailable')
  }
  const bytes =
    data.kind === 'prop'
      ? localMesh('prism', 6)
      : data.kind === 'scene'
        ? readFileSync('public/assets/belldusk.webp')
        : fixtureFile(data.kind, data.prompt)
  if (data.prompt.includes('cancel-test')) await later(1300)
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ base64: Buffer.from(bytes).toString('base64') }))
})
const loop = async s => {
  s.listen(0, '127.0.0.1')
  await once(s, 'listening')
  return s.address().port
}
const mockPort = await loop(mock)
const temp = createServer()
const port = await loop(temp)
temp.close()
await once(temp, 'close')
const base = 'http://127.0.0.1:' + port
const models = ['scene', 'prop', 'fail', 'motion', 'music', 'fx', 'sfx', 'voice'].map(id => ({
  id: 'custom-' + id,
  label: 'Test ' + id,
  model: id + '-1',
  kind: id === 'fail' ? 'scene' : id,
  protocol: 'gateway',
  url: 'http://127.0.0.1:' + mockPort + '/' + id,
  keyEnv: 'PLAYFOLD_TEST_KEY',
}))
const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'build/serve.mjs'], {
  env: {
    PATH: process.env.PATH,
    HOME: dir,
    PLAYFOLD_DATA: dir,
    PORT: String(port),
    PLAYFOLD_TEST_KEY: mockKey,
    PLAYFOLD_CONTENT_MODELS: JSON.stringify(models),
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser, page
const l = s => page.locator(s).first()
const click = async s => l(s).click()
const show = async s => l(s).waitFor()
const shot = async (name, p = page) => {
  await p.evaluate(() => document.fonts.ready)
  await p.waitForTimeout(240)
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow ' + name)
  await p.screenshot({ path: join(out, name + '.png'), animations: 'disabled' })
}
const get = async (path = 'workspace') => {
  const r = await fetch(base + '/api/' + path, { headers: { 'X-Playfold': 'studio' } })
  assert(r.ok)
  return r.json()
}
const latest = async () => {
  const w = await get()
  return w.space?.pipeline?.projects?.find(x => x.id === w.space.pipeline.selected)
}
async function waitFor(pred, label) {
  for (let n = 0; n < 290; n++) {
    const row = await latest()
    if (row?.issue) throw Error(row.issue)
    if (row && pred(row)) return row
    await later(120)
  }
  throw Error('state did not arrive: ' + label)
}
const done = async pred => {
  const p = await waitFor(x => !x.job && pred(x), 'completed job')
  checkLine(p, true)
  await show('.gw-iterate')
  return p
}
const send = async text => {
  await l('.pr-editor textarea').fill(text)
  await click('.pr-send')
}
const file = async (label, name) => {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page
      .getByRole('button', { name: new RegExp('^' + label) })
      .first()
      .click(),
  ])
  const path = join(out, name)
  await download.saveAs(path)
  return path
}
try {
  await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(() => {
      throw Error('test server exited')
    }),
  ])
  const publicList = await get('content-models')
  assert.equal(publicList.filter(m => m.remote).length, models.length)
  for (const model of publicList)
    assert.deepEqual(Object.keys(model).sort(), ['id', 'kind', 'label', 'remote'])
  assert(!JSON.stringify(publicList).includes(mockKey))
  browser = await engine.launch({ headless: true })
  page = await browser.newPage({
    viewport: { width: 1512, height: 930 },
    locale: 'zh-CN',
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(13000)
  page.on('pageerror', e => errs.push(String(e)))
  page.on('request', r => {
    if (/^https?:/.test(r.url()) && !r.url().startsWith(base + '/'))
      errs.push('remote: ' + r.url().slice(0, 80))
  })
  if (!process.argv.includes('--modules')) {
    await page.goto(base)
    await show('.pr-editor')
    await show('.pc-flow[data-plan]')
    await shot('intake')
    await click('.pr-config')
    await show('.mb-settings')
    await l('[aria-label="2D 场景默认来源"]').selectOption('custom-scene')
    await l('[aria-label="3D 道具默认来源"]').selectOption('custom-prop')
    await show('.mb-settings .pf-warning')
    await click('.modal-foot .primary')
    assert.equal(calls.length, 0)
    const prompt =
      '做一个《星海来信》双船冒险，右船重复左船上一步，生成 2D 黄昏背景和 3D 水晶道具。优化三轮。'
    await l('.pr-editor textarea').fill(prompt)
    await show('.pr-hint:has-text("可能计费")')
    await show('.pc-lanes')
    await shot('conversation')
    await click('[data-pin=scope]')
    await click('.pc-sheet .pc-choices button:first-child')
    await l('[aria-label="单件预算"]').fill('550')
    await click('.pc-sheet button:has-text("保存到立项计划")')
    await show('[data-pin=scope]:has-text("550")')
    await click('.pr-send')
    await show('.gw-screen canvas[data-frame]')
    await shot('progress')
    const original = await done(x => x.versions.length > 0)
    assert.equal(calls.length, 2)
    assert(calls.every(x => x.prompt === prompt && x.key === 'Bearer ' + mockKey))
    assert.equal(original.media.length, 2)
    assert.equal(original.book.spec.focusRoom, 0)
    assert.equal(original.book.spec.budget, 550)
    assert(!original.book.issued)
    assert.equal(original.d.voyage.motion, 'delay')
    assert.equal(original.q.mode, 'auto')
    assert(original.rounds.some(r => r.focus === 'content'))
    assert(original.versions.every(v => v.d.materials.prop === original.d.materials.prop))
    assert(!JSON.stringify(original).includes(mockKey))
    assert.equal(original.versions[0].results.eye.referenceOnly, true)
    assert(original.rounds.length && original.rounds.every(r => r.bench?.protocol === 'playfold-gqb-1'))
    assert(
      original.rounds.some(r => r.bench.sight?.train.length && r.bench.sight.test.length),
      'new custom artwork should be sampled before automatic RSI',
    )
    assert(original.rounds.every(r => r.accepted === r.from || !r.bench.veto.length))
    await shot('studio')
    await send('生成 3D 引航灯道具，只看预览')
    await show('.qe-panel[data-module=prop]')
    assert((await l('.qe-input textarea').inputValue()).includes('引航灯'))
    await click('.qe-detail')
    await show('.mb-panel')
    await show('.mb-tabs button:nth-child(2)[aria-pressed=true]')
    assert((await l('.mb-panel textarea').inputValue()).includes('引航灯'))
    assert.equal(calls.length, 2, 'preview must wait for an explicit remote request')
    await click('.pf-canvas-back')
    await click('.gw-playbar .btn')
    await show('.td-inline')
    await page.keyboard.press('j')
    await shot('inline')
    await click('.td-inline [aria-label="关闭试玩"]')
    await l('[aria-label="窗口显示版本"]').selectOption('white')
    await show('.gw-top:has-text("关卡白模")')
    await shot('blockout')
    await l('[aria-label="窗口显示版本"]').selectOption('latest')
    await page.reload()
    await show('.gw-iterate')
    await click('.pc-tabs button:nth-of-type(2)')
    await click('.pc-roles [data-port=scene]')
    await show('.qe-panel[data-module=scene]')
    await click('.qe-detail')
    await show('.mb-panel')
    await show('.mb-preview img')
    await l('.mb-panel select').selectOption('custom-fail')
    await click('.mb-actions .btn')
    await show('.mb-panel [role=alert]')
    assert((await l('.mb-panel [role=alert]').innerText()).includes('上限'))
    assert.deepEqual((await latest()).d, original.d)
    await click('.mb-tabs button:nth-child(2)')
    await show('.mb-model canvas')
    await l('.mb-model input').fill('133')
    await l('.mb-model canvas').scrollIntoViewIfNeeded()
    await shot('mesh')
    await l('.mb-panel select').selectOption('beacon')
    await click('.mb-actions .btn')
    await show('.mb-preview .primary')
    await click('.mb-preview .primary')
    await click('.pf-canvas-back')
    const replacement = await done(x => x.d.materials?.prop !== original.d.materials.prop)
    assert.equal(replacement.media.length, 3)
    assert.equal(replacement.d.materials.scene, original.d.materials.scene)
    assert.equal(calls.length, 3)
    await send('回到版本 1')
    await waitFor(x => x.versions[0].from === 1 && x.versions[0].source === '恢复', 'restored')
    await click('.pf-canvas-back')
    await show('.gw-screen canvas[data-frame]')
    const restored = await latest()
    assert.deepEqual(restored.d.materials, original.d.materials)
    await send('生成 2D 星空背景')
    const local = await done(x => x.d.materials?.scene !== restored.d.materials.scene)
    assert.equal(calls.length, 3, 'reloading must forget all provider choices')
    await click('.pf-export')
    const gameFile = await file('独立游戏 HTML', 'game.html')
    const kitFile = await file('游戏工程 ZIP', 'source.zip')
    const projectFile = await file('制作项目 JSON', 'studio.playfold.json')
    await page.keyboard.press('Escape')
    const html = readFileSync(gameFile, 'utf8'),
      kit = unzipSync(readFileSync(kitFile))
    assert(!html.includes(mockKey) && !html.includes(prompt) && !html.includes('127.0.0.1:'))
    assert(html === strFromU8(kit['index.html']))
    const project = importLine(JSON.parse(readFileSync(projectFile)))
    assert.deepEqual(project.media, local.media)
    assert.equal(fingerprint(project.d), fingerprint(local.d))
    const game = JSON.parse(strFromU8(kit['game.json']))
    assert.equal(game.custom.length, 2)
    for (const file of local.media) {
      const used = Object.values(local.d.materials).includes(file.id)
      const data = kit['assets/' + file.id + (file.kind === 'scene' ? '.jpg' : '.glb')]
      assert.equal(!!data, used)
      assert.equal(html.includes(file.data), used)
      if (used && file.kind === 'prop') assert(readMesh(data).indices.length > 0)
    }
    for (const r of JSON.parse(strFromU8(kit['replays.json']))) {
      const g = replay(game.d, r.seed, r.trace, r.entry)
      assert.equal(g.screen, 'won')
      assert.equal(hash(g), r.hash)
    }
    for (const [name, bytes] of Object.entries(kit)) {
      const path = resolve(out, 'kit', name)
      assert(
        path.startsWith(resolve(out, 'kit') + '/') ||
          (process.platform === 'win32' && path.startsWith(resolve(out, 'kit') + '\\')),
      )
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, bytes)
    }
    const offline = await browser.newPage({ locale: 'zh-CN' })
    offline.on('pageerror', e => errs.push(String(e)))
    await offline.route(/^https?:/, r => {
      errs.push('offline: ' + r.request().url())
      return r.abort()
    })
    await offline.goto(pathToFileURL(gameFile).href)
    await offline.getByRole('button', { name: '开始试玩', exact: true }).click()
    await offline.locator('.td-player[data-screen=play]').waitFor()
    await shot('standalone', offline)
    await offline.close()
    console.log(
      'API adapters via loopback, rollback, local fallbacks, exclusive media, replay and standalone game validated',
    )
    await send('专业模式')
    await click('.gw-switch[aria-label=编辑连线]')
    await show('.pw-editor')
    await l('[aria-label=连线上游]').selectOption('sound')
    await l('[aria-label=连线下游]').selectOption('narrative')
    await click('.pw-picker .pw-primary')
    await show('[data-edge=sound-narrative]')
    const linked = await waitFor(x => x.order.links?.length === 1, 'link')
    assert(!linked.deliveries.narrative && !linked.deliveries.build && linked.deliveries.sound)
    assert(linked.versions.length)
    const handle = l('[data-work=visual] .pw-grip')
    await handle.press('ArrowRight')
    const moved = await waitFor(x => x.wiring?.visual, 'moved node')
    await shot('connections')
    await page.reload()
    await show('[data-edge=sound-narrative]')
    assert.deepEqual((await latest()).wiring, moved.wiring)
    await l('[aria-label=连线上游]').selectOption('narrative')
    await l('[aria-label=连线下游]').selectOption('sound')
    assert(await l('.pw-picker .pw-primary').isDisabled(), 'cycle')
    await l('[aria-label=连线上游]').selectOption('sound')
    await l('[aria-label=连线下游]').selectOption('narrative')
    await click('.pw-picker .pw-primary')
    await click('.pw-picker .pw-primary')
    await waitFor(x => x.order.links?.length === 0, 'disconnect')
    await send('全自动')
    await waitFor(x => x.q.mode === 'auto' && !x.job && x.deliveries.trial, 'automatic handoff')
    if (await l('.gw-switch[aria-label=游戏窗口]').count()) await click('.gw-switch[aria-label=游戏窗口]')
    await show('.gw-iterate')
    await send('换成月夜，难度简单点')
    await waitFor(x => x.d.difficulty === 'gentle' && !x.job, 'local tuning')
    await send('换个核心玩法，双船改成轮流操舵')
    const changed = await done(x => x.d.voyage?.motion === 'relay')
    assert.equal(changed.d.voyage.motion, 'relay')
    assert.equal(calls.length, 3)
    await send('哪版更好玩？')
    await show('.pr-log:has-text("玩家")')
    await shot('feedback')
    await send('换个核心玩法')
    const reworked = await done(x => x.d.wind && !x.d.voyage)
    assert(reworked.versions.some(v => v.d.voyage?.motion === 'relay'))
    assert(!reworked.d.voyage && !reworked.d.sigil)
    assert(reworked.deliveries.box.proof.ok && reworked.deliveries.trial)
    assert.equal(calls.length, 3)
    await shot('reinvented')
    assert.deepEqual(errs, [])
    console.log(
      engine.name(),
      'game window, automation, professional links, mode handoff, creator feedback passed',
    )
  }
  await exerciseModules({
    page,
    browser,
    engine,
    base,
    latest,
    waitFor,
    done,
    calls,
    mockKey,
    shot,
    file,
    send,
    out,
  })
  assert.deepEqual(errs, [])
} catch (e) {
  if (page && !page.isClosed()) {
    console.error((await page.locator('body').innerText()).slice(-600))
    await shot('error').catch(() => {})
  }
  throw e
} finally {
  await browser?.close()
  if (child.exitCode === null) {
    child.kill('SIGTERM')
    await once(child, 'exit').catch(() => {})
  }
  mock.close()
  rmSync(dir, { recursive: true, force: true })
}
