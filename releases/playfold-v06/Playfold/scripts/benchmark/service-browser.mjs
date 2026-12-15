// Isolated local-service test. No network beyond a fresh loopback server.
// The browser submits one manual feedback trace and opens a clean session
// after a real process restart. Never reuse a developer's database.
import { spawn } from 'node:child_process'
import net from 'node:net'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { once } from 'node:events'
import { chromium, webkit } from 'playwright'
import { setTimeout as pause } from 'node:timers/promises'
import assert from 'node:assert/strict'
const engine = process.env.PLAYFOLD_ENGINE === 'webkit' ? webkit : chromium
async function main() {
  const sock = net.createServer().listen(0, '127.0.0.1')
  await once(sock, 'listening')
  const port = sock.address().port
  await new Promise(r => sock.close(r))
  assert(port !== 4387)
  const dir = mkdtempSync(resolve(tmpdir(), 'playfold-invention-'))
  const base = 'http://127.0.0.1:' + port
  const workspace = async () => {
    const res = await fetch(base + '/api/workspace', { headers: { 'X-Playfold': 'studio' } })
    assert(res.ok)
    return res.json()
  }
  let child, browser, page
  const errors = [],
    calls = []
  const launch = async () => {
    child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'build/serve.mjs'], {
      env: { HOME: dir, PATH: process.env.PATH, PLAYFOLD_DATA: dir + '/data', PORT: String(port) },
    })
    child.stderr.on('data', chunk => console.log(chunk.toString().slice(0, 300)))
    const text = await Promise.race([
      once(child.stdout, 'data').then(([x]) => String(x)),
      once(child, 'exit').then(() => {
        throw Error('Exited')
      }),
    ])
    assert(text.includes(base))
  }
  const stop = async () => {
    if (!child || child.exitCode !== null || child.signalCode !== null) return
    const done = once(child, 'exit')
    child.kill('SIGTERM')
    await done
  }
  try {
    await launch()
    assert.equal((await workspace()).seq, 0)
    browser = await engine.launch()
    const open = async url => {
      page = await browser.newPage({
        viewport: { width: 1496, height: 996 },
        locale: 'zh-CN',
        reducedMotion: 'reduce',
      })
      page.setDefaultTimeout(25000)
      page.on('pageerror', e => errors.push(e.message))
      page.on('response', r => {
        if (r.status() >= 400) errors.push(r.url() + ' ' + r.status())
      })
      await page.route(/^https?:/, route => {
        const req = route.request()
        if (req.url().startsWith(base + '/')) {
          if (!['GET', 'HEAD'].includes(req.method()))
            calls.push(req.method() + ' ' + req.url().slice(base.length))
          return route.continue()
        }
        errors.push('unexpected network ' + req.url().slice(0, 55))
        return route.abort()
      })
      await page.goto(url)
    }
    const saved = async predicate => {
      for (let i = 0; i < 220; i++) {
        const data = await workspace()
        const q = data.space?.pipeline,
          project = q?.projects?.find(x => x.id === q.selected)
        if (project?.issue) throw Error(project.issue)
        if (project && predicate(project)) return project
        await pause(200)
      }
      throw Error('Timed out waiting for isolated service')
    }
    const btn = name => page.getByRole('button', { name, exact: true }).first()
    const chat = async text => {
      const field = page.getByRole('textbox', { name: '与制作人对话' })
      await field.fill(text)
      await field.press('Enter')
    }
    await open(base + '/?showcase=voyage&surface=game&sample=74')
    await btn('开始试玩').click()
    await page.locator('.td-arena canvas[data-frame]').waitFor()
    if (await btn('开始试玩').isVisible()) await btn('开始试玩').click()
    await page.waitForFunction(() => Number(document.querySelector('.td-arena canvas')?.dataset.frame) > 12)
    await page.keyboard.press('ArrowRight')
    await page.locator('.td-arena canvas[data-helms=">"]').waitFor()
    await page.keyboard.press('p')
    await btn('反馈给 RSI').click()
    await page.getByLabel('反馈方向').selectOption('depth')
    await btn('保存试玩').click()
    const project = await saved(q => q.observed?.length === 1)
    assert.equal(project.observed[0].axis, 'depth')
    assert(!project.d.voyage.weave)
    console.log('replay persisted on server', project.id)
    const url = base + '/?showcase=' + project.id + '&surface=graph'
    await page.goto(url)
    await chat('根据试玩反馈和评测创造一个新机制')
    const admitted = await saved(q => !q.job && q.rounds[0]?.no === 5)
    const r = admitted.rounds[0]
    assert.equal(r.gate, 'ready')
    assert.equal(r.accepted, 5)
    assert.deepEqual(r.discovery.plan.target, { phase: 0, prefix: '>' })
    assert(r.discovery.plays[r.best - 1].addressed)
    console.log('generated', r.candidates[r.best].name, 'on verified player route, saved V05')
    await chat('这轮玩法深度真的有提升吗？')
    await page
      .getByText(/个只看一步的策略/)
      .first()
      .waitFor()
    const last = await saved(q => q.dialogue.at(-1).text.includes('个只看一步的策略'))
    assert.equal(last.rounds.length, 5)
    await page.close()
    const previous = await workspace()
    await stop()
    await launch()
    const restored = await workspace()
    assert.deepEqual(restored.space, previous.space)
    await open(url + '&bench=create')
    await page.locator('.gqa .gqa-note:has-text("能换一种奖励")').first().waitFor()
    assert.match(await page.locator('.gqa-result').innerText(), /已合入 V05/)
    assert.equal((await workspace()).seq, previous.seq)
    assert.deepEqual([...new Set(calls)].sort(), ['POST /api/tide', 'PUT /api/workspace'])
    assert.deepEqual(errors, [])
    console.log(
      engine.name(),
      'fresh server, manual feedback, synthesis, grounded answer, restart & new browser passed. saves',
      calls.filter(x => x === 'PUT /api/workspace').length,
    )
  } catch (e) {
    console.error(errors, calls.slice(-4), page?.url())
    if (page && !page.isClosed()) console.error((await page.locator('body').innerText()).slice(-1200))
    throw e
  } finally {
    await browser?.close()
    await stop()
    if (dir.startsWith(resolve(tmpdir(), 'playfold-invention-')))
      rmSync(dir, { recursive: true, force: true })
  }
}
main().catch(e => {
  console.error(e)
  process.exitCode = 1
})
