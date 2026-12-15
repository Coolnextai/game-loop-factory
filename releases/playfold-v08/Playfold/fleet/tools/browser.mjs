import { chromium, webkit } from 'playwright'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const attr = process.env
const fast = process.argv.includes('--quick')
const idle = process.argv.includes('--idle')
const web = attr.ENGINE === 'webkit'
const path = attr.FILE ? resolve(attr.FILE) : fileURLToPath(new URL('../dist/index.html', import.meta.url))
const [width, height] = (attr.VIEW || '1366x768').split('x').map(Number)
const b = web ? await webkit.launch() : await chromium.launch({ channel: attr.CHANNEL || 'chromium' })
try {
  const p = await b.newPage({ viewport: { width, height }, hasTouch: width < 960 })
  const errors = [],
    calls = []
  p.on('request', r => {
    if (/^https?:/.test(r.url())) calls.push(r.url())
  })
  p.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 340))
  })
  p.on('pageerror', e => errors.push(e.message))
  p.setDefaultTimeout(6900)
  const snap = async key => {
    if (attr.SHOTS) await p.screenshot({ path: attr.SHOTS + '-' + key + '.jpg', type: 'jpeg', quality: 94 })
  }
  await p.goto(attr.LINK || pathToFileURL(path).href)
  const $ = s => p.locator(s).first()
  const click = async q => (width < 960 ? $(q).tap() : $(q).click())
  await $('#sortie').waitFor({ state: 'visible' })
  await $('#loading').waitFor({ state: 'hidden' })
  if (!attr.LINK) assert.equal(calls.length, 0)
  console.log(
    'opened',
    width,
    height,
    web ? 'webkit' : 'chromium',
    (await $('#fallback').textContent()) || '3D',
  )
  await click('#how')
  await $('#dialogTitle').waitFor()
  await click('[data-action=dismiss]')
  await click('#gear')
  await click('[data-action="quality:1"]')
  await click('[data-action=dismiss]')
  await click('#cinema')
  await $('#theater').waitFor()
  await click('#toggleFilm')
  const scrub = async t =>
    $('#scrub').evaluate((el, t) => {
      el.value = t
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, t)
  await scrub(19)
  const val = await $('#filmCount').textContent()
  await click('#hide')
  assert(await $('#theater').evaluate(el => el.classList.contains('clean')))
  await p.mouse.click(width / 2, height * 0.42)
  assert(!(await $('#theater').evaluate(el => el.classList.contains('clean'))))
  await click('#take')
  await $('#command').waitFor()
  assert(val.includes(await $('#survival').textContent()))
  await click('#hold')
  await $('#dialogTitle').waitFor()
  await click('[data-action=home]')
  await click('#sortie')
  await p.waitForFunction(() => document.querySelector('.fleetTarget.hot'), null, { timeout: 11000 })
  await snap('alert')
  const hot = await $('.fleetTarget.hot').getAttribute('data-group')
  const startTarget = await $('.fleetTarget.hot').boundingBox()
  if (width < 960)
    await p.touchscreen.tap(startTarget.x + startTarget.width / 2, startTarget.y + startTarget.height / 2)
  else await p.mouse.click(startTarget.x + startTarget.width / 2, startTarget.y + startTarget.height / 2)
  await $('.fleetTarget.ready').waitFor()
  await p.keyboard.press(String(+hot + 1))
  await $('.fleetTarget.hot').waitFor()
  await p.keyboard.press('p')
  const paused = await $('#eta').textContent()
  await p.waitForTimeout(220)
  assert.equal(await $('#eta').textContent(), paused)
  await click('[data-action=dismiss]')
  if (!fast) {
    await p.evaluate(() => {
      const sched = (window.__bench = { dt: [], prev: performance.now() })
      const check = now => {
        const dt = now - sched.prev
        sched.prev = now
        if (dt > 0) sched.dt.push(dt)
        if (!document.querySelector('#overlay:not([hidden])')) requestAnimationFrame(check)
      }
      requestAnimationFrame(check)
    })
    let play = 0,
      last = '',
      sync = 0,
      echo = 0,
      moves = 0
    const phases = [],
      start = Date.now()
    while (Date.now() - start < 144000) {
      const state = await p.evaluate(() => {
        const first = document.querySelector('.fleetTarget.red')
        const text = id => document.getElementById(id).textContent
        return {
          wave: text('wave'),
          count: text('survival'),
          sync: document.getElementById('sync').classList.contains('ready'),
          echo: document.getElementById('echo').classList.contains('ready'),
          threats: document.querySelectorAll('.fleetTarget.hot,.fleetTarget.ghosted').length,
          next: first?.getAttribute('data-group'),
          eta: parseFloat(text('eta')),
          end: !!document.querySelector('.score'),
          status: text('status'),
        }
      })
      if (state.end) break
      if (last !== state.wave) {
        last = state.wave
        play++
        phases.push([last, state.count])
        if (play === 6 || play === 10) await snap('act' + play)
      }
      if (!idle) {
        if (state.echo && state.threats >= 3) {
          await p.keyboard.press('Space')
          echo++
        } else if (state.sync) {
          await p.keyboard.press('q')
          sync++
        } else if (state.next != null && state.eta < 1.07) {
          await p.keyboard.press(String(Number(state.next) + 1))
          moves++
        }
      }
      await p.waitForTimeout(57)
    }
    await $('.score').waitFor()
    await snap('summary')
    const report = await p.evaluate(() => {
      const dt = window.__bench.dt.sort((a, b) => a - b)
      return {
        frames: dt.length,
        fps: (1000 * dt.length) / dt.reduce((a, b) => a + b, 0),
        p95: dt[Math.floor(dt.length * 0.95)],
        slow: dt.filter(t => t >= 50).length,
        text: document.getElementById('panel').innerText,
        won: !!document.querySelector('.alive'),
      }
    })
    const result = {
      engine: web ? 'webkit' : 'chromium',
      width,
      height,
      phases,
      moves,
      sync,
      echo,
      errors,
      calls,
      elapsed: (Date.now() - start) / 1000,
      ...report,
    }
    if (attr.REPORT) writeFileSync(attr.REPORT, JSON.stringify(result, null, 2))
    console.log(JSON.stringify(result))
    assert.equal(report.won, !idle)
    assert.equal(phases.length, 12)
    if (!idle) {
      assert.ok(sync > 0)
      assert.ok(echo > 0)
    }
    await click('[data-action=replay]')
    await scrub(59.96)
    await p.waitForTimeout(420)
    const final = await $('#filmCount').textContent()
    assert(final.includes(phases.at(-1)[1]) || report.text.includes(final.split(' / ')[0]))
    await click('#leaveFilm')
    await $('.score').waitFor()
    await click('[data-action=other]')
    assert.equal(await $('#survival').textContent(), '2,000')
  }
  assert.deepEqual(errors, [])
  console.log('ok')
} finally {
  await b.close()
}
