import assert from 'node:assert/strict'
import { stagedBrowser } from './stages-browser.mjs'
import { chromium, webkit } from 'playwright'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFileSync, mkdirSync } from 'node:fs'
import { unzipSync, strFromU8 } from 'fflate'
const engine = process.env.PLAYFOLD_ENGINE === 'webkit' ? webkit : chromium
const files = unzipSync(readFileSync('build/Playfold-web.zip'))
const errors = []
const out = 'build/web-' + engine.name()
mkdirSync(out, { recursive: true })
const prefix = '/studio/playfold/'
const mime = {
  html: 'text/html;charset=utf-8',
  svg: 'image/svg+xml',
  js: 'text/javascript',
  css: 'text/css',
  webp: 'image/webp',
  glb: 'model/gltf-binary',
  zip: 'application/zip',
}
const headers = strFromU8(files._headers)
  .trim()
  .split('\n')
  .slice(1)
  .map(s => {
    const i = s.indexOf(': ')
    return [s.slice(0, i).trim(), s.slice(i + 2)]
  })
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  const name = path.slice(prefix.length) || 'index.html'
  if (!path.startsWith(prefix) || !Object.hasOwn(files, name)) {
    errors.push('unexpected URL ' + path)
    res.writeHead(404)
    res.end()
    return
  }
  for (const [k, v] of headers) res.setHeader(k, v)
  res.setHeader('Content-Type', mime[name.split('.').at(-1)] || 'application/octet-stream')
  res.end(files[name])
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port + prefix
const browser = await engine.launch({ headless: true })
async function open(url = '') {
  const p = await browser.newPage({
    locale: 'zh-CN',
    viewport: { width: 1540, height: 944 },
    reducedMotion: 'reduce',
  })
  p.setDefaultTimeout(15500)
  p.on('pageerror', e => errors.push(e.message))
  p.on('request', r => {
    const u = r.url()
    if (/^https?:/.test(u) && !u.startsWith(base)) errors.push(u.slice(0, 90))
  })
  p.on('console', e => {
    if (e.type() === 'error') errors.push(e.text().slice(0, 120))
  })
  await p.goto(base + url)
  return p
}
const p = await open()
const el = s => p.locator(s).first()
const show = async s => el(s).waitFor()
const click = s => el(s).click()
const snap = async name => {
  await p.evaluate(() => document.fonts.ready)
  await p.waitForTimeout(200)
  await p.screenshot({ path: out + '/' + name + '.png', animations: 'disabled' })
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page overflow ' + name)
}
async function say(s) {
  await el('.pr-editor textarea').fill(s)
  await click('.pr-send')
}
const current = () =>
  p.evaluate(
    () =>
      new Promise((ok, fail) => {
        const r = indexedDB.open('playfold-studio')
        r.onsuccess = () => {
          const db = r.result
          const it = db.transaction('work').objectStore('work').get('workspace')
          it.onsuccess = () => {
            const a = it.result?.space?.pipeline
            db.close()
            ok(a?.projects?.find(p => p.id === a.selected) || null)
          }
          it.onerror = () => fail('read error')
        }
        r.onerror = () => fail('no indexedDB')
      }),
  )
try {
  const previous = await open('?showcase=voyage&surface=game&sample=73')
  await previous.locator('.gw-report:has-text("已合入")').first().waitFor()
  await previous.locator('.gw-foot:has-text("独立场景复验")').first().waitFor()
  await previous.close()
  const prior = await open('?showcase=voyage&surface=game&sample=74')
  await prior.locator('.gw-report:has-text("第 4 轮 · 保留原版")').first().waitFor()
  await prior.locator('.gw-foot:has-text("初筛已有通关案例失效")').first().waitFor()
  await prior.close()
  await stagedBrowser(await open('?showcase=voyage&surface=graph'), out)
  await p.bringToFront()
  await show('.pr-editor textarea')
  await snap('intake')
  await click('[aria-label=试玩双船样例]')
  await show('.gw-screen canvas[data-frame]')
  await show('.gw-iterate')
  await click('.pc-tabs button:nth-of-type(2)')
  await p.locator('.pc-art img[src^="data:image/jpeg"]').first().waitFor({ state: 'attached' })
  await p.waitForFunction(() => document.querySelector('.pc-art img')?.naturalWidth === 1280)
  await show('.gw-report:has-text("第 5 轮 · 已合入")')
  await show('.gw-foot:has-text("金灯折光")')
  await snap('voyage')
  await click('.pf-export')
  for (const [start, file] of [
    ['独立游戏 HTML', 'voyage.html'],
    ['游戏工程 ZIP', 'voyage.zip'],
    ['设计文档 Markdown', 'voyage.md'],
    ['进化证据 JSON', 'voyage-evidence.json'],
  ]) {
    const [d] = await Promise.all([
      p.waitForEvent('download'),
      p
        .getByRole('button', { name: new RegExp('^' + start) })
        .first()
        .click(),
    ])
    await d.saveAs(out + '/' + file)
  }
  await p.keyboard.press('Escape')
  const demo = unzipSync(readFileSync(out + '/voyage.zip'))
  const actual = strFromU8(demo['index.html'])
  assert.equal(actual, readFileSync(out + '/voyage.html', 'utf8'))
  assert(actual.includes('星海来信') && actual.includes('window.__TIDE__='))
  assert.equal(JSON.parse(strFromU8(demo['game.json'])).custom.length, 2)
  assert(!actual.includes('127.0.0.1:'))
  assert(readFileSync(out + '/voyage.md', 'utf8').includes('两岸一张图'))
  const study = JSON.parse(readFileSync(out + '/voyage-evidence.json'))
  assert.equal(study.routes.length, 3)
  assert.equal(study.rounds[0].discovery.audit.gained, 20)
  assert.equal(study.rounds[0].discovery.audit.planning.after.requiresPlanning, 26)
  assert.equal(study.voyage.weave.tide, 'prism')
  assert(study.routes.every(x => x.checks.divisions === 3))
  assert.equal(study.preference.call, 'waiting')
  assert.equal(await current(), null)
  assert(p.url().includes('showcase=voyage'))
  await click('.pc-tabs button:nth-of-type(1)')
  await click('[data-lane=A]')
  await click('.pc-sheet button:has-text("编辑玩法")')
  await show('.qe-panel[data-module=mix]')
  await click('.qe-detail')
  await show('.pv-voyage')
  await snap('law')
  await click('.pf-canvas-back')
  await click('.gw-checks button:last-child')
  await show('.iv-hypothesis')
  await click('.iv-hypothesis button')
  await show('.iv-hypothesis:has-text("变轨技能")')
  await snap('control')
  await click('.pf-canvas-back')
  await click('.fl-add')
  await say(
    '做一个《银色潮汐》双船冒险，重复左船上一步，NPC 剧情支线。生成 2D 星轨背景和 3D 棱晶道具。优化两轮。',
  )
  await show('.gw-screen canvas[data-frame]')
  await say('把难度改成简单点')
  await show('.pr-queued')
  await snap('pending')
  await show('.pr-log:has-text("节奏改为舒缓")')
  await show('.gw-iterate')
  await show('.pr-done')
  await show('.fl-saved:has-text("已保存")')
  await p.waitForTimeout(480)
  const q = await current()
  assert.equal(q.d.difficulty, 'gentle')
  assert(q.d.episode && q.d.voyage && q.media.length === 2)
  assert.equal(q.q.title, '银色潮汐')
  assert(q.rounds.length >= 3)
  const shots = q.versions.length
  await p.reload()
  await show('.gw-screen canvas[data-frame]')
  await show('.gw-iterate')
  assert.equal((await current()).versions.length, shots)
  await say('生成 3D 引航灯道具，只看预览，不改主线')
  await show('.qe-panel[data-module=prop]')
  await show('.qe-panel .mb-model canvas')
  await show('.qe-panel:has-text("未应用")')
  assert((await el('.qe-input textarea').inputValue()).includes('引航灯'))
  assert.equal((await current()).versions.length, shots)
  await say('采用预览素材')
  await show('.gw-iterate')
  await show('.pr-log:has-text("已采用预览的")')
  await show('.fl-saved:has-text("已保存")')
  await p.waitForTimeout(390)
  assert.notEqual((await current()).d.materials.prop, q.d.materials.prop)
  await say('去掉 3D 道具')
  await show('.gw-iterate')
  await show('.pr-log:has-text("生成素材改为2D 场景")')
  await show('.fl-saved:has-text("已保存")')
  await p.waitForTimeout(380)
  const next = await current()
  assert(!next.d.materials.prop && next.d.materials.scene)
  assert(next.versions.length > shots)
  await snap('studio')
  await click('.pf-export')
  const [f] = await Promise.all([
    p.waitForEvent('download'),
    p.getByRole('button', { name: /^独立游戏 HTML/ }).click(),
  ])
  assert(readFileSync(await f.path(), 'utf-8').includes('window.__TIDE__='))
  await p.keyboard.press('Escape')
  await say('专业模式')
  await click('[aria-label=编辑连线]')
  await click('.pw-picker .pw-primary')
  await show('.pw-editor [data-custom=true]')
  await snap('wiring')
  const fresh = await open()
  await fresh.locator('.pr-editor textarea[aria-label=描述游戏需求]').waitFor()
  assert.equal(await fresh.locator('.gw-dashboard').count(), 0)
  await fresh.close()
  await p.goto(base + '?showcase=voyage&surface=game')
  await show('.gw-screen canvas[data-frame]')
  for (const [width, height] of [
    [1280, 720],
    [1024, 760],
    [768, 1024],
    [390, 844],
    [320, 650],
  ]) {
    await p.setViewportSize({ width, height })
    await snap('monitor-' + width)
    const result = await p.evaluate(() =>
      [
        ...document.querySelectorAll(
          '.gw-view,.gw-top,.gw-playbar,.pc-flow,.pc-grid,.gw-log,.pc-card,.gw-dashboard,.pf-top',
        ),
      ]
        .filter(n => n.scrollWidth > n.clientWidth + 2)
        .map(n => n.className),
    )
    assert.deepEqual(result, [], 'horizontal overflow ' + width + ' ' + result)
  }
  assert.deepEqual(errors, [])
  console.log(
    engine.name(),
    'ZIP mounted in subfolder with no API, 2 separate visitors, actor queue, 2D/3D, isolated controls, downloads and layout checks passed.',
  )
} catch (e) {
  console.error(errors.slice(0, 6), (await p.locator('body').innerText()).slice(-700))
  await snap('failure').catch(() => {})
  throw e
} finally {
  await browser.close()
  server.close()
}
