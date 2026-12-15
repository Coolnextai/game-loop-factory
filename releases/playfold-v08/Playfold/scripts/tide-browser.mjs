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
import { unzipSync, strFromU8 } from 'fflate'
import { createHash } from 'node:crypto'
import { replay, hash, take } from '../src/tide/pilot.ts'
import { checkLine, importLine } from '../src/pipeline/check.ts'
import { gate, complete, pending } from '../src/pipeline/line.ts'
import { playbooks, verbs, fingerprint } from '../src/tide/design.ts'
import { evaluate, verifyRecord } from '../src/pipeline/evidence.ts'
import { images } from '../src/tide/art.ts'
import sample from '../src/pipeline/example.json' with { type: 'json' }

const db = mkdtempSync(join(tmpdir(), 'playfold-tide-'))
const wk = process.env.PLAYFOLD_ENGINE === 'webkit'
const mode = wk ? 'webkit' : 'chrome'
const out = resolve('build/tide-' + mode)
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
const area = view
async function openStory() {
  await expandCanvas(p)
  await click('.pf-art-card [data-port=narrative]')
  await visible('.qe-panel[data-module=narrative]')
  await click('.qe-detail')
  await visible('.pf-controls')
}
const choice = (name, value) => el('select[aria-label="' + name + '"]').selectOption(value)
const filled = async (s, v) => el(s).fill(String(v))
const playerClosed = async () => el('.td-player').waitFor({ state: 'hidden' })
const stepLabel = label => visible('.pf-tools .pf-action:has-text("' + label + '")')
const first = async (title, mode, q, extra) => {
  await click('.fl-add')
  await click('.pr-advanced')
  await visible('.pf-template')
  await filled('.pf-field input', title)
  await filled('.pf-field textarea', q)
  if (extra) await extra()
  await click('.pf-modepick button:has-text("' + mode + '")')
  await click('.modal-foot .btn.primary')
  await visible('.fl-name:has-text("' + title + '")')
  await saved()
  return until(async () => {
    const x = await line()
    return x?.q.title === title && x
  }, title)
}
const finished = async (id, check = () => true) => {
  const b = await until(async () => {
    const z = await line(id)
    if (z && !z.job && z.issue) throw Error(z.issue)
    if (z && !z.job && check(z)) return z
  }, '交付条件 · ' + id)
  checkLine(b)
  return b
}
const download = async (name, file, pg = p) => {
  const waitFor = pg.waitForEvent('download', { timeout: 24000 })
  await click('.modal .pf-rows button:has-text("' + name + '")', pg)
  const dl = await waitFor
  const path = join(out, file)
  await dl.saveAs(path)
  assert(readFileSync(path).length > 120)
  return path
}
const fullBuild = async () => {
  await click('.pf-export')
  const playFile = await download('独立游戏 HTML', '归潮.html')
  const kitFile = await download('游戏工程 ZIP', '归潮-源码.zip')
  const projectFile = await download('制作项目 JSON', '归潮.playfold.json')
  const designFile = await download('设计文档', '归潮-设计文档.md')
  const proofFile = await download('进化证据', '归潮-进化证据.json')
  await esc()
  const html = readFileSync(playFile, 'utf8')
  assert(!html.includes('X-Playfold-Key'))
  const kit = unzipSync(readFileSync(kitFile))
  assert.equal(strFromU8(kit['index.html']) === html, true)
  const manifest = JSON.parse(strFromU8(kit['manifest.json']))
  assert.equal(manifest.htmlSHA256, createHash('sha256').update(html).digest('hex'))
  assert.equal(manifest.design, fingerprint(sample.d))
  for (const key of images) assert(kit['assets/' + key + '.webp']?.length > 2000)
  const replays = JSON.parse(strFromU8(kit['replays.json']))
  assert(replays.length >= 3)
  for (const r of replays) {
    const g = replay(sample.d, r.seed, r.trace, r.entry)
    assert.equal(g.screen, 'won')
    assert.equal(hash(g), r.hash)
  }
  assert(readFileSync(designFile, 'utf8').includes(sample.d.lines.sender))
  assert(readFileSync(designFile, 'utf8').includes('备选 → 渡口选路　·　第 4 轮合入 V05'))
  assert.deepEqual(JSON.parse(readFileSync(proofFile, 'utf8')).rounds, sample.rounds)
  const imp = importLine(JSON.parse(readFileSync(projectFile, 'utf8')))
  assert.notEqual(imp.id, sample.id)
  assert.deepEqual(imp.versions, sample.versions)
  const a = await open(pathToFileURL(playFile).href, { offline: true })
  await visible('.td-dialog button:has-text("开始试玩")', a)
  await press('看演示', a)
  await press('演示速度', a)
  await press('演示速度', a)
  await visible('.td-player[data-screen=end] .td-dialog:has-text("鲸鸣归海")', a, 48000)
  await shot('standalone-end', a)
  const double = await a.locator('.td-dialog button:has-text("双重加护")').count()
  await click(
    double ? '.td-dialog button:has-text("双重加护")' : '.td-dialog button:has-text("星砂与护幕")',
    a,
  )
  await visible('.td-player[data-mode=manual][data-screen=play]', a)
  await press('暂停试玩', a)
  await visible('.td-dialog:has-text("继承挑战 2")', a)
  await a.close()
  const off = await open(pathToFileURL(resolve('build/Playfold.html')).href + '?showcase=tide', {
    offline: true,
  })
  await visible('.pf-output canvas[data-frame]', off)
  await press('导出项目', off)
  const browserGame = await download('独立游戏 HTML', 'offline-game.html', off)
  assert.equal(readFileSync(browserGame, 'utf8') === html, true)
  await esc(off)
  await press('制作记录', off)
  await press('回看制作', off)
  await visible('.pf-rewind', off)
  await press('退出回看', off)
  await press('新建需求', off)
  await click('.pr-advanced', off)
  await el('.pf-field input', off).fill('离线制作')
  await el('.pf-field textarea', off).fill('用两套玩法做一个明亮的留影解谜。')
  await el('.pf-round-select select', off).selectOption('1')
  await click('.modal-foot .btn.primary', off)
  await visible('.fl-name:has-text("离线制作")', off)
  await visible('.gw-dashboard .gw-screen canvas[data-frame]', off)
  await expandCanvas(off)
  await visible('.pf-iteration .pf-title:has-text("1 轮")', off, 35000)
  await visible('.pf-iter-end .btn:has-text("再进化一轮")', off)
  const uri = off.url()
  assert(/showcase=tide-/.test(uri))
  await off.reload()
  await visible('.fl-name:has-text("离线制作")', off)
  await off.close()
  console.log(mode, 'standalone ending, inheritance, 5 exports, fresh offline creation, reload OK')
  return projectFile
}
try {
  await start()
  browser = await (wk ? webkit : chromium).launch({ headless: true })
  p = await open('/?showcase=tide')
  await visible('.pf-shot canvas[data-frame]')
  await saved()
  const before = await api('workspace')
  // Deep links reproduce a stage and a paired comparison without editing the project.
  const link = await open('/?showcase=tide&panel=order')
  await visible('.pf-out', link)
  assert((await link.locator('.pf-live-mix').innerText()).includes('渡口选路 拾星'))
  await visible('.pf-routing [data-verb=salvage]:has-text("备选 → 渡口选路")', link)
  await press('查看拾星撤离第 4 轮复验', link)
  await visible('.pf-result:has-text("星落港")', link)
  assert.equal(new URL(link.url()).searchParams.get('round'), '4')
  assert.equal(new URL(link.url()).searchParams.get('candidate'), '3')
  await link.goto(base + '/?showcase=tide&panel=order')
  await press('查看任务分派', link)
  assert.equal(await link.locator('.pf-task').count(), 18)
  assert.equal(new URL(link.url()).searchParams.get('panel'), 'tasks')
  await esc(link)
  assert.ok(!new URL(link.url()).searchParams.has('panel'))
  await link.goto(base + '/?showcase=tide&review=1&stage=2')
  const range = link.locator('input[aria-label="制作记录时间轴"]')
  await range.waitFor()
  assert.equal(await range.inputValue(), '1')
  await visible('[aria-label="继续回看"]', link)
  await range.fill('4')
  await link.waitForURL(s => s.searchParams.get('stage') === '5')
  await link.reload()
  assert.equal(await range.inputValue(), '4')
  await link.goto(
    base +
      '/?showcase=tide&view=parallel&v1=verb-salvage&v2=verb-guide&styleA=saver&styleB=artist&seed=40&at=91',
  )
  await visible('.pf-ab canvas[data-frame="91"]', link)
  const both = () => link.locator('.pf-ab canvas').evaluateAll(xs => xs.map(el => el.dataset.frame))
  assert.deepEqual(await both(), ['91', '91'])
  await link.locator('[aria-label="双屏时间轴"]').fill('137')
  await link.waitForURL(s => s.searchParams.get('at') === '137')
  await link.reload()
  await visible('.pf-ab canvas[data-frame="137"]', link)
  assert.deepEqual(await both(), ['137', '137'])
  for (const [name, value] of [
    ['A 版本或原型', 'verb-salvage'],
    ['B 版本或原型', 'verb-guide'],
    ['A 试玩策略', 'saver'],
    ['B 试玩策略', 'artist'],
  ])
    assert.equal(await el('select[aria-label="' + name + '"]', link).inputValue(), value)
  await link.goto(base + '/?showcase=tide&view=parallel&v1=r5-0&v2=r5-1&lap=2&at=117&axis=loop')
  await visible('.pf-next-lap button[aria-pressed=true]:has-text("继承再战")', link)
  await click('.pf-return', link)
  await visible('.pf-result', link)
  assert.equal(new URL(link.url()).searchParams.get('round'), '5')
  assert.equal(new URL(link.url()).searchParams.get('axis'), 'loop')
  assert.ok(!new URL(link.url()).searchParams.has('v1'))
  await link.close()
  assert.deepEqual(await api('workspace'), before)
  console.log(mode, 'producer, task, paused history, comparison and evidence deep links passed')
  await shot('canvas')
  assert.equal(await p.locator('.pf-solo').count(), 4)
  assert.equal(await p.locator('.pf-unit').count(), 7)
  assert.deepEqual(await p.locator('.pf-strip b').allTextContents(), [
    '14',
    '9',
    '7',
    evaluate(sample.d, 0, true).eye.film.percent + '%',
    '3',
  ])
  await press('对照再战')
  await visible('.pf-next-lap button[aria-pressed=true]:has-text("继承再战")')
  await view('创作台')
  await press('制作记录')
  await press('回看制作')
  await visible('.pf-rewind')
  const scrub = 'input[aria-label="制作记录时间轴"]'
  await filled(scrub, 1)
  await shot('dispatch')
  assert.equal(await p.locator('.pf-solo canvas').count(), 4)
  assert.equal(await p.locator('.pf-output canvas').count(), 0)
  const ordered = [...sample.events].reverse()
  for (let i = 0; i < ordered.length; i++) {
    await filled(scrub, i)
    const e = ordered[i]
    assert.equal((await p.locator('.pf-unit.active').count()) > 0, true, e.name)
    assert.equal(
      await p.locator('.pf-blockout canvas').count(),
      e.stage.ready.includes('map') ? e.stage.rank.length : 0,
    )
    assert.equal(await p.locator('.pf-shot canvas').count(), Number(e.stage.ready.includes('build')))
    if (e.name === '白模验收') await shot('whitebox')
  }
  await press('重新回看')
  await press('暂停回看')
  await press('下一步制作')
  await press('退出回看')
  await press('AI 制作人')
  await visible('.qe-panel[data-module=producer]')
  await click('.qe-panel .qe-detail')
  await visible('.pf-out')
  await shot('producer')
  await press('查看任务分派')
  assert.equal(await p.locator('.pf-task').count(), 18)
  await shot('deliveries')
  await esc()
  for (const v of verbs) {
    await press('试玩' + playbooks[v].name)
    await visible('.td-dialog button:has-text("开始试玩")')
    assert.equal(await el('.td-arena canvas').getAttribute('aria-label'), '踏浪长堤 · ' + playbooks[v].name)
    await press('看演示')
    await visible('.td-player[data-mode=demo]')
    await press('切换白模')
    await press('切换实机')
    await press('接管')
    await visible('.td-player[data-mode=manual]')
    await p.keyboard.down('d')
    await wait(230)
    await p.keyboard.up('d')
    await press('暂停试玩')
    assert.equal(await p.locator('.td-player button:has-text("反馈给 RSI")').count(), 0)
    await press('关闭试玩')
    await playerClosed()
  }
  await area('玩法设计')
  await visible('.pf-branch[data-branch=salvage]')
  await shot('mechanics')
  await press('从分岔试玩')
  await visible('.td-choice:has-text("星落港")')
  await shot('port-choice')
  await click('.td-road-choice:has-text("星落港")')
  await visible('.td-player canvas[aria-label="星落港 · 拾星撤离"]')
  await wait(310)
  await shot('port-run')
  await press('关闭试玩')
  await press('从分岔试玩')
  await click('.td-road-choice:has-text("回音栈道")')
  await visible('.td-player canvas[aria-label="回音栈道 · 借潮反击"]')
  await press('关闭试玩')
  await click('.pf-branch[data-branch=salvage] .pf-branch-copy>button')
  await visible('.pf-branch-detail:has-text("拾星撤离")')
  await click('.pf-branch-actions .btn:has-text("对照")')
  await visible('.pf-ab canvas[data-frame]')
  assert.equal(await el('select[aria-label="A 版本或原型"]').inputValue(), 'verb-salvage')
  assert.equal(await el('select[aria-label="B 版本或原型"]').inputValue(), 'verb-guide')
  await shot('prototypes')
  await view('创作台')
  assert.equal(await p.locator('.pf-split').count(), 0)
  assert.equal(await p.locator('.pf-blockout canvas').count(), 4)
  await visible('.pf-shot[data-choice=D]')
  await click('.pf-shot-select button:has-text("回到主线")')
  await choice('画布章节', '5')
  await visible('.pf-shot canvas[data-room="5"]')
  await shot('boss-composite')
  await click('.pf-pair-link')
  await visible('.pf-ab canvas[data-frame]')
  const at = async () =>
    Promise.all((await p.locator('.pf-ab canvas').all()).map(x => x.getAttribute('data-frame')))
  const a = await at()
  assert.equal(a[0], a[1])
  const rooms = await p.locator('.pf-ab canvas').evaluateAll(xs => xs.map(x => x.dataset.room))
  assert.notEqual(rooms[0], rooms[1])
  await shot('parallel')
  await press('下一帧')
  await wait(65)
  assert.equal(Number((await at())[0]), Number(a[0]) + 1)
  await press('上一帧')
  await press('白模')
  await press('共用按键')
  await filled('input[aria-label="双屏时间轴"]', 150)
  await wait(75)
  assert.deepEqual(await at(), ['150', '150'])
  await press('实机')
  await press('独立策略')
  await press('定位分歧')
  await press('播放双屏')
  await wait(380)
  await press('暂停双屏')
  assert(Number((await at())[0]) > Number(a[0]))
  await press('接管 B')
  await visible('.td-player[data-screen=pause]')
  await press('继续试玩')
  await wait(240)
  await press('关闭试玩')
  await view('创作台')
  await openStory()
  const content = title => click('.pf-world>nav button:has-text("' + title + '")')
  await shot('narrative')
  await content('主角与 NPC')
  await shot('cast')
  await content('小怪与首领')
  await shot('enemies')
  await content('工坊与成长')
  await visible('.pf-output-detail canvas[data-room="3"]')
  await shot('quest')
  await press('去做选择')
  await press('继续试玩')
  await visible('.td-choice:has-text("朱弦")')
  await shot('forge')
  await click('.td-choice button:has-text("带走星砂")')
  await visible('.td-choice:has-text("接下委托")')
  await click('.td-choice button:has-text("接下委托")')
  await click('.td-choice button:has-text("星落港")')
  await visible('.td-player canvas[data-stage="4"]')
  await press('关闭试玩')
  await playerClosed()
  await content('音乐与音效')
  await press('试听')
  await press('停止')
  await content('实机验收')
  await visible('.pf-lens .pf-readings')
  const rates = (await p.locator('.pf-readings b').allTextContents()).map(x => parseInt(x))
  assert(rates[2] > rates[0])
  await shot('audit')
  await click('.pf-lens button:has-text("定位最低")')
  await shot('contrast')
  await press('分界')
  await filled('input[aria-label="同帧白模与实机分界"]', 44)
  await content('关卡编排')
  await visible('.pf-output-detail canvas[aria-label="主线白模回放"]')
  assert.equal(await p.locator('.pf-split').count(), 0)
  await content('白模验收')
  await visible('.pf-level-room .pf-level-film canvas')
  await content('实机合成')
  await visible('.pf-output-detail canvas[aria-label="实机场景回放"]')
  assert.equal(await p.locator('.pf-split').count(), 0)
  await shot('rooms')
  await view('RSI 进化')
  await visible('.pf-result canvas[data-frame]')
  await shot('rsi')
  await visible('.pf-signals button[aria-pressed=true]:has-text("游戏循环")')
  await press('换岸接信')
  await press('同帧对照')
  await visible('.pf-next-lap button[aria-pressed=true]:has-text("继承再战")')
  await press('定位分歧')
  await shot('second-lap')
  await press('首局')
  await visible('.pf-next-lap button[aria-pressed=true]:has-text("首局")')
  assert.equal(await p.locator('.pf-keys button:has-text("双岸来信")').count(), 0)
  await press('继承再战')
  await click('.pf-keys button:has-text("双岸来信")')
  await press('接管 B')
  await visible('.td-postcard')
  await shot('postcard')
  await press('查看结算')
  await visible('.td-dialog h2:has-text("双岸来信")')
  await press('重看结局')
  await p.keyboard.press('Enter')
  await visible('.td-dialog h2:has-text("双岸来信")')
  await press('关闭试玩')
  await click('.pf-return')
  await visible('.pf-rounds button[aria-pressed=true]:has-text("第 5 轮")')
  await view('创作台')
  await openStory()
  await click('.pf-post-sample')
  await visible('.td-choice:has-text("接信")')
  await shot('letter')
  await click('.td-choice button:has-text("接信")')
  await visible('.td-arena canvas[data-stage="5"][aria-label*="拾星撤离"]')
  await press('关闭试玩')
  await view('RSI 进化')
  await click('.pf-rounds button:has-text("第 2 轮")')
  await shot('rsi-second')
  await press('复算本轮')
  await visible('.pf-recompute:has-text("次脚本测试与记录一致")')
  await press('初筛')
  await press('留出复验')
  await click('.pf-signals button:has-text("游戏循环")')
  await visible('.pf-evidence-desc:has-text("继承")')
  await visible('.pf-moment-preview .td-film[data-frame]')
  await press('双重加护再战')
  await press('播放证据片段')
  await visible('.td-player[data-mode=demo]')
  await press('接管')
  await press('关闭试玩')
  await view('创作台')
  await press('查看玩法深度证据')
  await visible('.pf-rounds button[aria-pressed=true]:has-text("第 4 轮")')
  await visible('.pf-signals button[aria-pressed=true]:has-text("玩法深度")')
  await press('中途点灯')
  await visible('.pf-moment-live>div b:has-text("风灯已亮")')
  await shot('clip')
  await press('从这里接管')
  await visible('.td-player[data-screen=pause]')
  await press('关闭试玩')
  await press('同帧对照')
  await visible('.pf-return')
  assert.equal(
    await el('[aria-label="B 试玩策略"]').inputValue(),
    await el('[aria-label="A 试玩策略"]').inputValue(),
  )
  await click('.pf-return')
  await visible('.pf-rounds button[aria-pressed=true]:has-text("第 4 轮")')
  await view('版本')
  await shot('versions')
  await view('创作台')
  await saved()
  assert.deepEqual(await api('workspace'), before)
  console.log(
    mode,
    '18 tasks, design history, 4 prototypes, synchronized frames, manual takeover, NPC decisions and rendered contrast',
    rates,
  )
  const projectFile = await fullBuild()

  // Opening a sample or any of its previews does not select or persist a project.
  assert.deepEqual(await api('workspace'), before)
  const imported = sample.q.title
  await click('.fl-name')
  await p.locator('.modal input[type=file]').setInputFiles(projectFile)
  await el('.modal').waitFor({ state: 'hidden' })
  await saved()
  const copy = await line()
  assert(copy && copy.id !== sample.id)
  assert.deepEqual(copy.versions, sample.versions)
  await view('版本')
  await press('恢复 V01')
  await press('复验并恢复')
  await saved()
  const restored = await line()
  assert.equal(restored.versions[0].from, 1)
  assert.equal(restored.versions.length, sample.versions.length + 1)
  assert.equal(restored.versions[0].source, '恢复')
  await click('.fl-name')
  await click('.modal button:has-text("内置样板")')
  await visible('.pf-board')
  await click('.fl-mode')
  await click('.pf-modes button:has-text("专业模式")')
  await press('使用此模式')
  await saved()
  const userSample = await line()
  assert.notEqual(userSample.id, copy.id)
  assert.equal(userSample.q.mode, 'pro')
  assert(p.url().includes(userSample.id))
  await view('版本')
  await click('.fl-name')
  await click('.modal button:has-text("内置样板")')
  await visible('.pf-board')
  assert(p.url().includes('showcase=tide') && !p.url().includes(userSample.id))
  await click('.pf-playrow .btn')
  await press('开始试玩')
  await p.keyboard.press('j')
  await p.keyboard.down('d')
  await wait(630)
  await p.keyboard.press('Space')
  await wait(520)
  await p.keyboard.up('d')
  await press('暂停试玩')
  await press('反馈给 RSI')
  await choice('反馈方向', 'art')
  await filled('.td-review textarea', '希望更早看到落潮的位置')
  await press('保存试玩')
  await visible('.td-player:has-text("操作已保存")')
  await press('关闭试玩')
  await saved()
  const play = await line()
  assert(play.observed.length === 1 && verifyRecord(play.observed[0]))
  assert(play.observed[0].keys.length >= 15)
  assert(p.url().includes(play.id))
  await view('版本')
  await click('.pf-record button:has-text("共用按键对照")')
  await visible('.pf-ab-choice:has-text("手动记录")')
  await visible('.pf-ab-choice:has-text("复用按键")')
  await press('下一个节点')
  await press('下一帧')
  await wait(50)
  const [left, right] = await at()
  assert.equal(left, right)
  console.log(mode, 'restored copies, fork then return, verified unassisted input and replay OK')
  const auto = await first(
    '浮岛委托',
    '全自动',
    '做一款夕阳下的冒险，用两套玩法，先采集，再反击。加一条无伤委托。',
    async () => {
      assert.equal(await p.locator('.pf-number button[aria-pressed=true]').first().innerText(), '2 套')
      await click('.pf-suggest>button')
      await visible('.pf-choose-verbs')
      await click('.pf-choose-verbs button:has-text("借潮反击")')
      await click('.pf-choose-verbs button:has-text("引灯护送")')
      await el('.pf-round-select select').selectOption('2')
      await shot('new')
    },
  )
  assert.deepEqual(auto.order.rank, ['salvage', 'guide'])
  assert.equal(auto.d.pact, 'clean')
  await expandCanvas(p)
  await visible('.pf-solo canvas')
  await shot('building')
  await click('.pf-tools .pf-action:has-text("暂停")')
  await stepLabel('继续制作')
  await saved()
  const partial = await line()
  assert(partial.paused && !partial.job)
  assert(partial.deliveries.producer && partial.deliveries.salvage)
  const n = Object.keys(partial.deliveries).length
  const time = partial.deliveries.producer.at
  await p.reload()
  await stepLabel('继续制作')
  await click('.pf-tools .pf-action')
  await saved()
  assert((await line()).job)
  await p.close()
  await stop()
  await start()
  const completeAuto = await finished(auto.id, z => z.rounds.length > 0)
  assert(complete(completeAuto))
  assert.equal(completeAuto.deliveries.producer.at, time)
  assert.equal(completeAuto.rounds.length, 2)
  assert.equal(completeAuto.q.title, '浮岛委托')
  p = await open('/')
  await visible('.fl-name:has-text("浮岛委托")')
  await visible('.gw-screen canvas[data-frame]')
  await shot('autonomous')
  assert.equal((await line()).deliveries.producer.at, time)
  await click('.pf-history')
  await visible('.pf-rows button:has-text("关卡编排")')
  await esc()
  console.log(
    mode,
    'paused after',
    n,
    'deliveries; restart with tab closed, service recovered',
    completeAuto.versions.length,
    'versions',
  )
  const direct = await first('渡口约定', '导演', '先反击，再拾星，试三套玩法。')
  await stepLabel('确认玩法组合')
  const firstGate = await finished(direct.id)
  assert.equal(gate(firstGate), 'mix')
  assert(!firstGate.deliveries.map)
  await shot('director')
  await area('玩法设计')
  await click('.pf-branch[data-branch=salvage] button:has-text("主玩法")')
  await visible('.pf-branch[data-branch=salvage] button[aria-pressed=true]:has-text("主玩法")')
  await click('.pf-commit .btn:has-text("应用并重建")')
  await stepLabel('确认玩法组合')
  assert.equal((await finished(direct.id)).d.main, 'salvage')
  await click('.pf-tools .pf-action')
  await stepLabel('确认白模')
  const secondGate = await finished(direct.id)
  assert.equal(gate(secondGate), 'box')
  assert(!secondGate.deliveries.build)
  await visible('.pf-unit-box.approval')
  assert.equal(await p.locator('.pf-unit-build canvas').count(), 0)
  await click('.pf-unit-box .pf-gate-white')
  await visible('.td-player[data-layer=blockout]')
  assert.equal(await p.locator('.td-player button[aria-label=切换实机]').count(), 0)
  await press('关闭试玩')
  await click('.pf-tools .pf-action')
  await stepLabel('审核候选')
  const candidate = await finished(direct.id)
  assert(pending(candidate))
  await click('.pf-tools .pf-action')
  await visible('.pf-result button:has-text("合入候选")')
  await press('候选更好')
  await press('合入候选')
  await saved()
  const decided = await line()
  assert.equal(decided.versions[0].source, '导演选择')
  assert.equal(decided.rounds[0].vote, 'candidate')
  await view('创作台')
  await openStory()
  await filled('.pf-controls input', '北辰')
  await filled('.pf-controls textarea', '阿璃在等你。')
  await press('先做对照')
  await visible('.pf-finish')
  const trial = await finished(direct.id, x => x.rounds.length === 2)
  assert.equal(trial.rounds[0].candidates[1].d.lines.ask, '阿璃在等你。')
  assert.equal(trial.rounds[0].accepted, 2)
  assert.notEqual(trial.d.lines.sender, '北辰')
  console.log(mode, 'two director gates, candidate approval and held manual experiment OK')
  const manual = await first('试作草图', '专业模式', '先试一种玩法，只做留影。')
  await stepLabel('执行下一步')
  const firstNode = await finished(manual.id)
  assert.equal(Object.keys(firstNode.deliveries).length, 1)
  await click('.pf-count')
  await click('.pf-task:has-text("留影解谜") button:has-text("执行")')
  await visible('.pf-task:has-text("留影解谜") span:has-text("已交付")')
  await shot('manual')
  await esc()
  await area('玩法设计')
  await press('再生成一套玩法')
  await click('.pf-extra-branch .btn:has-text("借潮反击")')
  await visible('.pf-unit-design:has-text("2 案")')
  await saved()
  const added = await line()
  assert.equal(added.order.rank.length, 2)
  await area('玩法设计')
  await press('锁定连印顺序')
  assert(await el('select[aria-label="连印顺序"]').isDisabled())
  await press('解锁连印顺序')
  await choice('连印顺序', 'turn')
  await press('应用改动')
  await saved()
  const branch = await line()
  assert.equal(branch.d.path, 'turn')
  assert(!branch.deliveries.echo)
  await click('.fl-mode')
  await click('.pf-modes button:has-text("全自动")')
  await press('使用此模式')
  await visible('.gw-dashboard')
  await saved()
  // Switching an unfinished project to auto now runs the remaining work by itself.
  const resumed = await finished(manual.id, x => !!x.deliveries.rsi)
  assert.equal(resumed.q.mode, 'auto')
  assert(complete(resumed))
  await expandCanvas(p)
  await visible('.pf-iter-end .btn:has-text("再进化一轮")')
  await openStory()
  await filled('.pf-controls input', '海岚')
  await filled('.pf-controls textarea', '堤岸还留着一盏小灯，要回去吗？')
  await press('应用并重建')
  await expandCanvas(p)
  await saved()
  const revised = await finished(manual.id, x => x.versions[0]?.d.lines.sender === '海岚')
  assert.equal(revised.d.lines.ask, '堤岸还留着一盏小灯，要回去吗？')
  assert.equal((await state()).list.length, before.space?.list.length ?? (await state()).list.length)
  assert.deepEqual(errs, [])
  console.log(mode, 'Tide end-to-end checks passed')
} catch (err) {
  if (p && !p.isClosed()) {
    console.error('at', p.url())
    console.error((await p.locator('body').innerText()).slice(-700))
    await shot('failed').catch(() => {})
  }
  throw err
} finally {
  await browser?.close()
  await stop()
  rmSync(db, { recursive: true, force: true })
}
