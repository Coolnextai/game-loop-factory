// Chromium / WebKit end-to-end checks with a disposable SQLite database and public UI only.
import { expandCanvas, openNode } from './canvas-actions.mjs'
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
import { checkLine, importLine } from '../src/pipeline/check.ts'
import { fingerprint } from '../src/tide/design.ts'
import sample from '../src/pipeline/spire.json' with { type: 'json' }
import airSample from '../src/pipeline/wind.json' with { type: 'json' }
import { checkAirLab } from '../src/pipeline/flightLab.ts'
import { flightStudy } from '../src/tide/aerobatics.ts'
const pitchOnly = process.argv.includes('--pitch')
const flightOnly = process.argv.includes('--wind')

const db = mkdtempSync(join(tmpdir(), 'playfold-invent-'))
const wk = process.env.PLAYFOLD_ENGINE === 'webkit'
const mode = wk ? 'webkit' : 'chrome'
const out = resolve((pitchOnly ? 'build/pitch-' : flightOnly ? 'build/flight-' : 'build/invent-') + mode)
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
const line = async id => {
  const s = (await state())?.pipeline
  return s?.projects.find(b => b.id === (id || s.selected))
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

const view = name => openNode(p, name)
const named = (name, target = p) => target.getByRole('button', { name, exact: true }).first()
const press = (name, target = p) => named(name, target).click()

import { readSheet } from '../src/tide/survey.ts'
import { labPair } from '../src/pipeline/producer.ts'
import { judge, pairReviews } from '../src/pipeline/enjoy.ts'
import { signature } from '../src/tide/sigil.ts'
import { checkLab } from '../src/pipeline/synthesize.ts'
const file = async (pg, label, name) => {
  const [f] = await Promise.all([
    pg.waitForEvent('download', { timeout: 22000 }),
    pg
      .getByRole('button', { name: new RegExp('^' + label + '(\\s|$)') })
      .first()
      .click(),
  ])
  const path = join(out, name)
  await f.saveAs(path)
  return path
}
const say = async (text, pg = p) => {
  const area = el('.pr-editor textarea', pg)
  await area.fill(text)
  await area.press('Enter')
}
const actions = { '<': 'ArrowLeft', '>': 'ArrowRight', J: 'j', K: 'k' }
// Navigation can finish before the new workspace has been persisted.
const finished = (matches = () => true) =>
  until(async () => {
    const v = await line()
    if (v && !v.job && v.versions.length && matches(v)) {
      assert(!v.issue, v.issue)
      checkLine(v, true)
      return v
    }
  }, '工程落盘')
const run = async (t, code, n) => {
  await press(code, t)
  await press('开始试玩', t)
  const box = t.locator('.td-arena canvas')
  await t.waitForFunction(() => Number(document.querySelector('.td-arena canvas')?.dataset.progress) > 7)
  for (const key of [
    'ArrowLeft',
    'ArrowRight',
    'ArrowLeft',
    'j',
    'k',
    'ArrowRight',
    'j',
    'ArrowLeft',
    'k',
    'j',
  ]) {
    await t.keyboard.press(key)
    await wait(82 + n * 24)
  }
  await t.waitForFunction(() => Number(document.querySelector('.td-arena canvas')?.dataset.progress) > 316)
  console.log('input', await box.getAttribute('data-actions'))
  await t.keyboard.press('p')
  await press('完成这版试玩', t)
  await visible('.td-survey', t)
}
try {
  await start()
  browser = await (wk ? webkit : chromium).launch({ headless: true })
  if (pitchOnly) {
    await pitchTest()
  } else if (flightOnly) {
    await windTest()
  } else {
    p = await open('/?showcase=spire')
    await visible('.pf-board[data-stage=production]')
    await view('玩法实验室')
    await visible('.iv-playfield canvas')
    await visible('.pr-editor')
    await shot('desk')
    const initial = await state()
    assert.equal(initial.pipeline?.projects?.length || 0, 0)
    for (const [i, sigil] of sample.lab.options.entries()) {
      await click('.iv-choice button:nth-child(' + (i + 1) + ')')
      for (const [j, r] of sigil.rooms.entries()) {
        await click('.iv-scenes button:nth-child(' + (j + 1) + ')')
        for (const letter of r.witness) await p.keyboard.press(actions[letter])
        assert.equal(
          await el('.iv-playfield canvas').getAttribute('data-solved'),
          'true',
          '真实键盘第 ' + (i + 1) + ' 组第 ' + (j + 1) + ' 关',
        )
        await press('撤回')
        assert.equal(await el('.iv-playfield canvas').getAttribute('data-solved'), 'false')
        await press('重置')
        await press('提示')
        await visible('.iv-hint')
      }
    }
    await press('验证记录')
    await click('.iv-cuts button')
    await visible('.iv-spec:has-text("条原解失效")')
    await shot('proof')
    await press('演示')
    await visible('.iv-playfield canvas[data-solved=true]')
    await press('平行试玩')
    await visible('.pf-abgrid')
    await p.waitForURL(u => u.searchParams.get('v1') === 'sigil-2')
    await p.reload()
    await visible('.pf-abgrid')
    assert.equal(await p.locator('.pf-abgrid select').first().inputValue(), 'sigil-2')
    await press('对这两版盲测')
    await visible('.iv-fun')
    assert(
      (await el('.iv-fun .iv-pair select').inputValue()) ===
        fingerprint({ ...sample.d, sigil: sample.lab.options[2] }),
    )
    await view('创作台')
    await visible('.pf-rule-open')
    await shot('canvas')
    await click('.pf-rule-open')
    await visible('.iv-choice')
    await view('乐趣评审')
    await visible('.iv-verdict[data-call=waiting]')
    assert.equal((await state()).pipeline?.projects?.length || 0, 0)
    console.log(
      'Verified all 9 witnessed routes, hint, undo, reset, ablation, path animation and paired pages',
    )
    await p.goto(base + '/?showcase=spire&view=fun')
    await visible('.iv-fun')
    await shot('report')
    await file(p, '评审报告', 'example-report.json')
    const survey = await file(p, '导出双版盲测', 'challenge.html')
    const html = readFileSync(survey, 'utf8')
    assert(!html.includes(sample.id) && !html.includes(sample.q.brief))
    const t = await open(pathToFileURL(survey).href, { offline: true })
    for (const [n, k] of ['开始 A 版', '开始 B 版'].entries()) {
      await run(t, k, n)
      await t
        .getByRole('group', { name: '单版感受' })
        .getByRole('button', { name: n ? '还想继续' : '可以停下' })
        .click()
    }
    await t.getByRole('group', { name: '影响选择的因素' }).getByRole('button', { name: '掌握技巧' }).click()
    await t.getByRole('group', { name: '再玩偏好' }).getByRole('button', { name: 'A 版' }).click()
    await t.getByRole('group', { name: '实际乐趣' }).getByRole('button', { name: 'B 版' }).click()
    await press('确认选择', t)
    await shot('optional', t)
    await run(t, '再玩 B 版', 2)
    const raw = await file(t, '下载答卷', 'only-for-validation.json')
    const result = readSheet(labPair(sample), JSON.parse(readFileSync(raw)))
    assert(result.again.side === result.enjoy && result.choice !== result.enjoy)
    assert.equal(result.motive, 'craft')
    assert.equal(result.reversed ? result.first.impression : result.second.impression, 'want')
    await t.close()
    await p.locator('input[aria-label=选择盲测答卷]').setInputFiles([raw, raw])
    await visible('.iv-verdict[data-call=thin]')
    await saved()
    const received = await line()
    assert.equal(received.reviews.length, 1)
    assert.equal(judge(pairReviews(received, labPair(received))).call, 'thin')
    assert(!JSON.stringify(received).includes('"runs":['))
    checkLine(received, true)
    await p.reload()
    await visible('.iv-verdict[data-call=thin]')
    await shot('data-synthetic')
    console.log(
      'Check only: synthetic reversed/forward response, opt-in extra play, exact replay, dedup and thin data gate OK',
    )
    await click('.fl-add')
    await el('.pr-editor textarea').fill(
      '做一个《星光测试》的云海冒险，慢两步跟随，按 K 换位，点亮所有金环。制作两套玩法，复验一轮。',
    )
    await el('.pr-editor textarea').press('Shift+Enter')
    await el('.pr-editor textarea').press('End')
    await el('.pr-editor textarea').press('Enter')
    await visible('.fl-name:has-text("星光测试")')
    const created = await finished(v => v.id !== received.id && v.q.title === '星光测试')
    assert(created.lab.options.length >= 2)
    assert.equal(created.q.rounds, 1)
    assert.equal(created.q.count, 2)
    assert(created.d.sigil)
    assert.equal(created.lab.intent.delay, 2)
    const id = created.id
    const original = fingerprint(created.d)
    await saved()
    await view('玩法实验室')
    await say('只看草稿，把灯灵改成慢三步，不要换位')
    await visible('.iv-title:has-text("第 2 轮")')
    await saved()
    const changed = await line(id)
    checkLab(changed.lab)
    assert.equal(changed.lab.generation, 2)
    assert.equal(fingerprint(changed.d), original)
    assert.equal(changed.lab.intent.delay, 3)
    assert(changed.lab.intent.avoid.includes('exchange'))
    assert(changed.lab.options.every(z => z.logic.rules.every(c => c[2] !== 'exchange')))
    assert(changed.lab.options.every(z => z.logic.delay === 3))
    await p.reload()
    await visible('.iv-title:has-text("第 2 轮")')
    await visible('.pr-log:has-text("不要换位")')
    await shot('revision')
    await press('体验目标')
    await visible('.iv-aim')
    await click('.iv-trait:has-text("多种解法")')
    await click('.iv-aim-readings summary')
    await shot('aim')
    await press('玩法规则')
    await say('把延迟改成八步')
    await visible('.pr-log:has-text("前 1 到 3 步")')
    await saved()
    await say('哪版更好玩？')
    await visible('.pr-log:has-text("没有玩家证据")')
    await saved()
    console.log('Created an original game, stored and restored chat, revised grammar. Verify adoption')
    await press('接入主线')
    await expandCanvas(p)
    const newLine = await until(async () => {
      const v = await line(id)
      return !v.job && fingerprint(v.d) !== original && v
    }, '重新合成')
    checkLine(newLine, true)
    assert(
      newLine.versions.some(v => v.d.sigil && signature(v.d.sigil) === signature(changed.lab.options[0])),
      '所选规则应成为可恢复版本',
    )
    assert(
      newLine.d.sigil.logic.delay === 3 && newLine.d.sigil.logic.rules.every(c => c[2] !== 'exchange'),
      '自动改稿必须遵守对话约束',
    )
    await press('导出项目')
    const snapshot = await file(p, '制作项目 JSON', 'revised.playfold.json')
    const restored = importLine(JSON.parse(readFileSync(snapshot)))
    assert.equal(restored.id === newLine.id, false)
    assert.equal(restored.dialogue.length, newLine.dialogue.length)
    const single = await file(p, '独立游戏 HTML', 'revised-game.html')
    const kit = await file(p, '游戏工程 ZIP', 'revised-kit.zip')
    assert(readFileSync(kit).length > 800000)
    await esc()
    const g = await open(pathToFileURL(single).href, { offline: true })
    await press('开始试玩', g)
    const r = newLine.d.sigil.rooms[0]
    for (const k of r.witness) {
      await g.keyboard.press(actions[k])
      await wait(100)
    }
    await g.waitForSelector('.td-arena canvas:not([data-station])')
    await g.close()
    console.log('Standalone export and keyboard solved. Check mobile and offline.')
    await p.setViewportSize({ width: 390, height: 844 })
    await click('.pf-rail-switch')
    await visible('aside[role=dialog]')
    await press('另起需求')
    await shot('new-mobile')
    await esc()
    await p.locator('.pf-rail').waitFor({ state: 'hidden' })
    await view('玩法实验室')
    await visible('.iv-choice')
    await shot('mobile')
    const off = await open(
      pathToFileURL(resolve('build/Playfold.html')).href + '?showcase=spire&create=tide',
      { offline: true },
    )
    await say('做一款叫《慢慢来》的冒险，按 K 换位，影子慢两步，点亮金环，导演模式。', off)
    await visible('.fl-name:has-text("慢慢来")', off)
    await visible('.pf-action:has-text("确认")', off, 38000)
    await savedFor(off)
    await off.reload()
    await visible('.pf-action:has-text("确认")', off)
    await off.close()
    assert.deepEqual(errs, [])
    console.log('All creative and evaluation paths passed', mode)
  }
} catch (err) {
  if (p) {
    console.error(
      'Active page',
      p.url(),
      (
        await p
          .locator('body')
          .innerText()
          .catch(() => '')
      ).slice(-750),
    )
    await shot('error', p).catch(() => {})
  }
  throw err
} finally {
  if (browser) await browser.close()
  await stop()
  rmSync(db, { recursive: true, force: true })
}
async function savedFor(pg) {
  await el('.fl-saved span:has-text("已保存")', pg).waitFor({ state: 'attached' })
  await wait(150)
}

async function windTest() {
  p = await open('/?showcase=wind&view=lab')
  await visible('.iv-air canvas')
  await shot('wind')
  for (const [i, w] of airSample.air.options.entries()) {
    await click('.iv-choice button:nth-child(' + (i + 1) + ')')
    for (let j = 0; j < 3; j++) {
      await click('.iv-scenes button:nth-child(' + (j + 1) + ')')
      await press('演示')
      await visible('.iv-playfield canvas[data-solved=true]')
      await press('亲自试试')
    }
    const issue = flightStudy(w).rooms.findIndex(o => o.needed)
    assert(issue >= 0)
    await click('.iv-scenes button:nth-child(' + (issue + 1) + ')')
    await press('验证记录')
    await click('.iv-spec button:has-text("暂时去掉")')
    await visible('canvas[data-failed=true]')
    await press('重置')
    if (!i) await shot('ablation')
  }
  console.log('All nine physical inputs replayed, no-link replays diverged.')
  await press('平行试玩')
  await visible('.pf-abgrid')
  await p.waitForURL(u => u.searchParams.get('v1') === 'wind-2')
  await p.reload()
  assert.equal(await el('.pf-abgrid select').inputValue(), 'wind-2')
  await press('对这两版盲测')
  await visible('.iv-verdict[data-call=waiting]')
  assert.equal(
    await el('.iv-pair select').inputValue(),
    fingerprint({ ...airSample.d, wind: airSample.air.options[2] }),
  )
  await visible('.iv-metrics:has-text("观察位置再发力")')
  await shot('comparison')
  await press('以左版生成单项对照')
  await visible('.iv-hypothesis:has-text("单项对照")')
  await saved()
  const control = await line()
  checkLine(control)
  assert.equal(control.protocols.length, 1)
  assert.equal(control.protocols[0].left, fingerprint({ ...airSample.d, wind: airSample.air.options[2] }))
  await p.reload()
  await visible('.iv-hypothesis:has-text("单项对照")')
  assert.equal(await el('.iv-pair label:last-child select').inputValue(), control.protocols[0].right)
  await shot('single')
  await say('这两版哪版更好玩？')
  await visible('.pr-log:has-text("没有玩家证据")')
  await saved()
  const chat = await line()
  assert.equal(chat.dialogue.at(-1).review.right, control.protocols[0].right)
  assert.equal(chat.dialogue.at(-1).review.left, control.protocols[0].left)
  await say('帮我发起 B 和 C 的盲测')
  await p.waitForFunction(
    k => document.querySelector('.iv-pair select').value === k,
    fingerprint({ ...airSample.d, wind: airSample.air.options[1] }),
  )
  assert.equal(await el('.iv-pair label:last-child select').inputValue(), control.protocols[0].left)
  await say('以 B 做一组单项对照')
  await visible('.iv-hypothesis:has-text("单项对照")')
  await saved()
  const nextTest = await line()
  assert.equal(nextTest.protocols.length, 2)
  assert.equal(nextTest.protocols[0].left, fingerprint({ ...airSample.d, wind: airSample.air.options[1] }))
  assert.equal(fingerprint(nextTest.d), fingerprint(control.d))
  assert.equal(await el('.iv-pair label:last-child select').inputValue(), nextTest.protocols[0].right)
  await shot('chat-control')
  await view('玩法实验室')
  await press('体验目标')
  await visible('.iv-aim')
  await click('.iv-trait:has-text("观察有回报")')
  await click('.iv-aim-readings summary')
  await shot('aim')
  await press('按这项目标再发明')
  await visible('.iv-title:has-text("第 2 轮")')
  await saved()
  const targeted = await line()
  assert.deepEqual(targeted.air.aim, ['craft'])
  assert.equal(fingerprint(targeted.d), fingerprint(control.d))
  checkLine(targeted, true)
  await shot('new-aim')
  await click('.iv-draft-list > button')
  await visible('.iv-draft-list section')
  await shot('shelf')
  await click('.iv-draft-list section button:nth-child(2)')
  await visible('.iv-choice button[aria-pressed="true"]:has-text("逆羽回旋")')
  await saved()
  const back = await line()
  assert.equal(back.air.generation, 1)
  assert.equal(back.drafts[0].generation, 2)
  assert.deepEqual(back.contract, control.contract)
  await p.reload()
  await visible('.iv-title:has-text("第 1 轮")')
  await visible('.iv-choice button[aria-pressed="true"]:has-text("逆羽回旋")')
  await press('按动作排关')
  await visible('.iv-title:has-text("第 3 轮")', p, 13500)
  await saved()
  const derived = await line()
  assert(derived.air.derived)
  assert.deepEqual(derived.air.options[0].law, back.air.options[1].law)
  assert.notDeepEqual(derived.air.options[0].routes, back.air.options[1].routes)
  assert.deepEqual(derived.d, back.d)
  console.log(
    'Focused pair, fixed controls, inverse design and goal-driven generation retained the mainline.',
  )
  await p.goto(base + '/?showcase=wind&view=fun')
  await view('玩法实验室')
  await press('试试星台解谜')
  await visible('.fl-name:has-text("迟影渡口")')
  await press('试试实时动作')
  await visible('.fl-name:has-text("追风信使")')
  await visible('.iv-air')
  await press('参考航线')
  await shot('guide')
  await click('.iv-playfield canvas')
  await p.keyboard.press('Space')
  await p.waitForFunction(() => Number(document.querySelector('.iv-air canvas').dataset.frame) > 48)
  await p.keyboard.down('ArrowRight')
  await wait(116)
  await p.keyboard.press('Space')
  await wait(170)
  await p.keyboard.press('Space')
  await wait(100)
  await p.keyboard.up('ArrowRight')
  await p.waitForFunction(() => Number(document.querySelector('.iv-air canvas').dataset.casts) > 0)
  await press('重置')
  await press('试玩主线')
  await press('开始试玩')
  const g = el('.td-arena canvas[data-wind="0"]')
  await g.waitFor()
  await p.keyboard.down('ArrowLeft')
  await p.keyboard.press('j')
  await p.keyboard.press('Space')
  await wait(920)
  await p.keyboard.press('Space')
  await wait(260)
  await p.keyboard.press('Space')
  await wait(1100)
  await p.keyboard.press('Space')
  await wait(240)
  await p.keyboard.press('Space')
  await wait(1400)
  await p.keyboard.up('ArrowLeft')
  assert(Number(await g.getAttribute('data-casts')) >= 2)
  await shot('attempts')
  await p.keyboard.press('k')
  await visible('.td-arena canvas:not([data-wind])')
  await p.keyboard.press('Space')
  await wait(226)
  await p.keyboard.press('Space')
  await wait(138)
  await shot('main')
  await p.keyboard.press('p')
  await click('button[aria-label="关闭试玩"]')
  await visible('.iv-air')
  await say('只看草稿，在方案 A 上，固定风环，蓄能改成助跑，空中用二段跳')
  await visible('.iv-title:has-text("第 2 轮")', p, 12500)
  await saved()
  const edit = await line()
  checkAirLab(edit.air)
  assert(edit.air.options.every(s => s.law.source === 'run' && s.law.impulse === 'rise'))
  assert.equal(fingerprint(airSample.d), fingerprint(edit.d))
  await say('采用方案 B')
  await expandCanvas(p)
  const done = await finished(v => v.id === edit.id && v.versions.length > edit.versions.length)
  assert(done.d.wind && done.d.wind.law.source === 'run' && done.d.wind.law.impulse === 'rise')
  assert(done.versions.some(v => v.d.wind && v.d.wind.name === edit.air.options[1].name))
  await view('玩法实验室')
  await say('只看草稿，换成星台解谜，灯灵慢我三步，K 换位，点亮金环')
  await visible('.iv-lab:not(.iv-air) .iv-playfield')
  await saved()
  const swapped = await line()
  assert(swapped.lab && !swapped.air && !swapped.d.sigil && swapped.d.wind)
  checkLine(swapped, true)
  await press('接入主线')
  await expandCanvas(p)
  const reborn = await finished(v => v.id === swapped.id && v.versions.length > swapped.versions.length)
  assert(reborn.d.sigil && !reborn.d.wind)
  await click('.fl-add')
  await say('做一款《空中来信》。我想要落地蓄能和空中冲刺，不要解谜，制作一轮。')
  await visible('.fl-name:has-text("空中来信")')
  const created = await finished(v => v.id !== reborn.id && v.q.title === '空中来信')
  assert(created.d.wind && !created.d.sigil)
  assert(created.air.options.every(w => w.law.source === 'land' && w.law.impulse === 'rush'))
  await view('玩法实验室')
  await shot('created')
  console.log('Flight unlock, action commission, dialogue adjustment, adoption and switch to board OK.')
  const mobile = await open('/?showcase=wind&view=lab', {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  await visible('.iv-air', mobile)
  await shot('mobile', mobile)
  const jump = mobile.getByRole('button', { name: '起跳或发力' })
  await jump.tap()
  await mobile.waitForFunction(() => Number(document.querySelector('.iv-air canvas').dataset.frame) > 48)
  if (!wk) {
    const session = await mobile.context().newCDPSession(mobile)
    const spot = async (lbl, id) => {
      const a = await mobile.getByRole('button', { name: lbl }).boundingBox()
      return { x: a.x + a.width / 2, y: a.y + a.height / 2, id }
    }
    const dir = await spot('向右跑', 0),
      air = await spot('起跳或发力', 1)
    const touch = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints })
    await touch('touchStart', [dir])
    await wait(117)
    await touch('touchStart', [dir, air])
    await wait(68)
    await touch('touchEnd', [air])
    await wait(125)
    await touch('touchStart', [dir, air])
    await wait(60)
    await touch('touchEnd', [])
  } else {
    await jump.tap()
    await wait(212)
    await jump.tap()
  }
  await mobile.waitForFunction(() => Number(document.querySelector('.iv-air canvas').dataset.casts) > 0)
  await shot('mobile-cast', mobile)
  await mobile.close()
  assert.deepEqual(errs, [])
  console.log('Touch controls and air cast passed', mode)
}

async function pitchTest() {
  p = await open('/?create=tide')
  await visible('.pf-board[data-stage=plan] .pm-build canvas')
  assert.equal(await p.locator('.iv-playfield').count(), 0)
  assert.equal(await p.locator('.pf-board[data-stage=plan] .pf-wires g').count(), 11)
  await shot('welcome')
  const start = (await state())?.pipeline?.projects.length || 0
  for (const id of ['wind', 'spire']) {
    const t = await open('/?showcase=' + id + '&view=fun&control=2')
    await visible('.iv-hypothesis:has-text("单项对照")', t)
    const factor = await t.locator('.iv-hypothesis').innerText()
    assert(factor.includes(id === 'wind' ? '松开方向' : '灯灵的镜面'))
    await say('A 和 B 练习有没有用？', t)
    await visible('.pr-log:has-text("机器迁移测试")', t)
    await t.reload()
    await visible('.iv-hypothesis:has-text("单项对照")', t)
    await t.close()
  }
  assert.equal((await state())?.pipeline?.projects.length || 0, start)
  await click('.pm-options button:nth-child(2)')
  await visible('.pm-options button[aria-pressed=true]:has-text("回影破云")')
  await visible('.pf-blockout[data-choice="B"][aria-pressed=true]')
  await press('用这个想法')
  await visible('.iv-pitch:has-text("用 B 立项")')
  await shot('example')
  await say('我想做一款游戏')
  await visible('.pr-log:has-text("停下来琢磨")')
  await shot('intake')
  const input = p.locator('.pr-editor textarea')
  await input.fill('落地蓄风，每次空中冲刺。')
  await input.fill('做个多人联机游戏')
  await visible('.iv-pitch .pm-ask:has-text("运行环境")')
  const text = '做个《问灯》星台解谜，靠观察而非乱按，走错也能补救。先做一轮。'
  await input.fill(text)
  await visible('.pm-options button:nth-child(2)')
  await click('.pm-options button:nth-child(2)')
  await click('.pm-open-lab')
  await visible('.pm-inspector .iv-choice button:nth-child(2)[aria-pressed=true]')
  const name = await el('.iv-pitch .iv-choice button[aria-pressed=true] strong').innerText()
  await click('.pm-inspector .iv-playfield canvas')
  await p.keyboard.press('j')
  await p.waitForFunction(
    () => document.querySelector('.pm-inspector .iv-playfield canvas')?.dataset.actions?.length > 0,
  )
  await press('体验目标')
  await visible('.iv-pitch .iv-aim:has-text("失误能补救")')
  await shot('draft')
  assert.equal((await state())?.pipeline?.projects.length || 0, start)
  await press('用 B 立项')
  await visible('.fl-name:has-text("问灯")')
  const made = await finished(v => v.q.title === '问灯')
  checkLine(made, true)
  assert.equal(made.order.design.sigil.name, name)
  assert.deepEqual(made.contract.aim, ['craft', 'rescue'])
  assert.equal(made.versions.at(-1).d.sigil.name, name)
  assert(made.dialogue.length === 4)
  assert(made.dialogue[3].text.includes('主线先用 B'))
  assert(made.q.brief.includes('做一款游戏'))
  await shot('canvas')
  await press('新建需求')
  await visible('.pr-advanced')
  await el('.pr-editor textarea').fill('我想做《风起》动作冒险。助跑蓄能，空中冲刺。全自动做一轮。')
  await visible('.pm-routes')
  await click('.pm-open-lab')
  await visible('.pm-inspector .iv-air canvas')
  await shot('wind')
  await click('.pm-back')
  await p.setViewportSize({ width: 390, height: 844 })
  await visible('.iv-pitch canvas')
  await visible('.pm-head .pm-talk')
  await shot('mobile')
  await click('.pm-talk')
  await visible('.pf-rail[role=dialog]')
  await visible('.pr-bottom:has-text("查看制作管线")')
  await shot('drawer')
  await click('.pr-bottom .pr-jump')
  await visible('.iv-pitch canvas')
  await click('.pm-options button')
  await press('用 A 立项')
  const newLine = await until(async () => {
    const v = await line()
    return v && v.id !== made.id && !v.job && v.versions.length && v
  }, '新项目就绪')
  assert(newLine.q.title === '风起')
  assert(newLine.contract.sky.set.source === 'run' && newLine.contract.sky.set.impulse === 'rush')
  assert.equal(newLine.versions.at(-1).d.wind.name, newLine.air.options[0].name)
  assert.equal((await state()).pipeline.projects.length, start + 2)
  await p.setViewportSize({ width: 1440, height: 910 })
  await press('新建需求')
  await visible('.pr-editor textarea')
  await el('.pr-editor textarea').fill(
    '做《长风》。不用我指定操作。想让玩家能自己找到两种解法，走错一步也能补救。做一轮。',
  )
  await visible('.pm-directions')
  await click('.pm-design .pm-directions button:has-text("星台解谜")')
  await visible('.pm-trial .pm-lights')
  await click('.pm-open-lab')
  await visible('.pm-inspector .iv-lab:not(.iv-air) canvas')
  await click('.pm-inspector .pm-directions button:has-text("风环动作")')
  await visible('.pm-inspector .iv-air canvas')
  await click('.pm-back')
  await visible('.pm-trial .pm-routes')
  await shot('directions')
  const expected = await el('.pm-options button[aria-pressed=true] strong').innerText()
  await press('用 A 立项')
  const fork = await until(async () => {
    const v = await line()
    return v && v.id !== newLine.id && !v.job && v.versions.length && v
  }, '两组提案')
  checkLine(fork, true)
  assert(fork.q.title === '长风')
  assert.equal(fork.versions.at(-1).d.wind.name, expected)
  assert(fork.drafts[0].stats && fork.air)
  assert.equal((await state()).pipeline.projects.length, start + 3)
  await view('玩法实验室')
  await click('.iv-draft-list>button')
  await click('.iv-draft-list section button')
  await visible('.iv-lab:not(.iv-air) canvas')
  await saved()
  const alternate = await line()
  assert(alternate.lab && alternate.d.wind && alternate.drafts[0].passed)
  await say('换回之前的风环方案 A')
  await visible('.iv-air canvas')
  await saved()
  const recalled = await line()
  assert.deepEqual(recalled.air.options, fork.air.options)
  assert.deepEqual(recalled.d, fork.d)
  console.log('Two creative directions on an abstract brief and recall of the other group verified', mode)
  assert.deepEqual(errs, [])
  console.log(
    'Natural two-turn intake, real draft keyboard play, selection, stale cancellation, mobile drawer and B/A adoption passed',
    mode,
  )
}
