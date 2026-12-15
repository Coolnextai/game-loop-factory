// External smoke test. This drives a release export with the same keyboard,
// pointer and touch events a player can send. No internal simulation access.
import { chromium, webkit } from 'playwright'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const attr = process.env
const web = attr.ENGINE === 'webkit',
  touch = !!attr.TOUCH,
  level = attr.LEVEL || '1'
const dest = attr.FILE ? resolve(attr.FILE) : fileURLToPath(new URL('../dist/index.html', import.meta.url))
const [width, height] = (attr.VIEW || '1366x768').split('x').map(Number)
const b = web
  ? await webkit.launch()
  : await chromium.launch({ channel: attr.CHANNEL || 'chromium', args: attr.FLAT ? ['--disable-webgl'] : [] })
const report = {
  web,
  width,
  height,
  level,
  touch,
  events: [],
  errors: [],
  requests: [],
  start: new Date().toISOString(),
}
try {
  const p = await b.newPage({ viewport: { width, height }, hasTouch: touch })
  p.setDefaultTimeout(11000)
  p.on('request', r => {
    if (/^https?:/.test(r.url())) report.requests.push(r.url())
  })
  p.on('console', m => {
    if (m.type() === 'error') report.errors.push(m.text().slice(0, 380))
  })
  p.on('pageerror', e => {
    console.error('exception', e.message)
    report.errors.push(e.message)
  })
  const $ = q => p.locator(q).first()
  const click = async q => (touch ? $(q).tap() : $(q).click())
  const act = async q => click('[data-action="saga:' + q + '"]')
  const shot = async q => {
    if (attr.SHOTS) await p.screenshot({ path: attr.SHOTS + '-' + q + '.jpg', quality: 91, type: 'jpeg' })
  }
  const note = (...args) => {
    console.log(...args)
    report.events.push(args)
  }
  await p.goto(attr.LINK || pathToFileURL(dest).href)
  await $('#loading').waitFor({ state: 'hidden' })
  note('loaded', (await $('#fallback').isVisible()) ? 'chart' : '3D')
  await click('#gear')
  if (!(await $('#fallback').isVisible()) && (await $('[data-action="quality:' + level + '"]').count()))
    await click('[data-action="quality:' + level + '"]')
  await click('[data-action=dismiss]')
  if (attr.HARD) await click('[data-level="1"]')
  await shot('menu')
  const trackFrames = () => {
    let prev = performance.now()
    const data = (window._counts = {})
    const tick = t => {
      const elapsed = t - prev
      prev = t
      const phase = document.querySelector('section.screen:not([hidden])')?.id
      if (elapsed > 0 && phase && phase !== 'overlay' && !document.querySelector('#overlay:not([hidden])'))
        (data[phase] ??= []).push(elapsed)
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }
  await p.evaluate(trackFrames)
  await click('#campaign')
  await $('#flight').waitFor()
  const held = new Set()
  const controls = async keys => {
    for (const key of [...held])
      if (!keys.includes(key)) {
        await p.keyboard.up(key)
        held.delete(key)
      }
    for (const key of keys)
      if (!held.has(key)) {
        await p.keyboard.down(key)
        held.add(key)
      }
  }
  const multi = touch && !web ? await p.context().newCDPSession(p) : null
  let pressed = false,
    throttle = false,
    holdPoint,
    steeringPoint
  const fingers = (type, touchPoints) => multi.send('Input.dispatchTouchEvent', { type, touchPoints })
  report.input = multi ? 'Chromium dual touch' : touch ? 'pointer with keyboard boost' : 'keyboard'
  const touchPad = async (x, y, on) => {
    // Native pointer path; a separate held button remains keyboard-driven unless
    // the browser exposes a CDP touch session.
    const px = width * 0.23,
      py = height * 0.63
    if (multi) {
      if (pressed && on !== throttle) {
        await fingers('touchEnd', [])
        pressed = false
      }
      const point = { x: px, y: py, id: 7 }
      if (!pressed) {
        await fingers('touchStart', [point])
        pressed = true
        if (on) await fingers('touchStart', [point, holdPoint])
      }
      throttle = on
      const next = { ...point, x: px + 43 * x, y: py - 43 * y }
      steeringPoint = next
      await fingers('touchMove', on ? [next, holdPoint] : [next])
      return
    }
    if (!pressed) {
      await p.mouse.move(px, py)
      await p.mouse.down()
      pressed = true
    }
    await p.mouse.move(px + 43 * x, py - 43 * y)
    await controls(on ? ['Space'] : [])
  }
  const log = async id => note(id, await $('#panel').innerText())
  const launch = async (id, cruise = false) => {
    await $('#flight').waitFor()
    if (id === 'contact') {
      await p.waitForTimeout(850)
      await click('#flyHold')
      await shot('pause')
      await act('manual')
      await click('[data-action=dismiss]')
      await act('resume')
    }
    await p.waitForFunction(() => document.querySelector('#flight').dataset.pilot === 'flying')
    if (multi) {
      const { x, y, width: w, height: h } = await $('#burn').boundingBox()
      holdPoint = { id: 8, x: x + w / 2, y: y + h / 2 }
    }
    const seen = new Set()
    let before = -1,
      dist = 1,
      vx = 0,
      vy = 0,
      boosting = false,
      last = 0
    const start = Date.now()
    while (Date.now() - start < 65000) {
      const data = await p.evaluate(() => {
        const f = document.querySelector('#flight'),
          d = f.dataset
        return {
          pilot: d.pilot,
          track: +d.track,
          evade: +d.evade,
          cross: d.cross,
          ghosts: +d.ghosts,
          misses: +d.misses,
          x: +d.deflectionX,
          y: +d.deflectionY,
          s: +d.toGate,
          v: +d.speed,
          i: +d.target,
          fuel: +d.fuel,
          done: f.hidden || !document.querySelector('#overlay').hidden,
          hp: document.querySelector('#hp').innerText,
          mode: d.mode,
          sample: +d.sample,
          links: +d.links,
          hit: document.querySelector('#signals').innerText,
        }
      })
      if (data.done || data.pilot !== 'flying') {
        note('flight', id, data)
        if (attr.CHASE && id !== 'contact') {
          assert.ok(seen.has(1) && seen.has(2), 'Expected both flybys')
          assert.equal(data.misses, 0, 'Skiff was caught in a wake')
          if (attr.PHASE && attr.CHASE !== 'dodge') assert.ok(seen.has('decoy'), 'No successful decoy')
        }
        break
      }
      let { x, y, s, v, i, fuel } = data
      if (before !== i) {
        if (i !== 0 || id !== 'contact') note('waypoint', id, i, data.hit, data.hp)
        dist = s
        vx = x
        vy = y
        before = i
        if (!i || i === 2) await shot(id + i)
      }
      const instantaneous = attr.DIRECT
      const dx = x - (instantaneous ? 0 : (vx * Math.max(0, s - v * 0.31)) / dist)
      let dy = y - (instantaneous ? 0 : (vy * Math.max(0, s - v * 0.31)) / dist)
      if (attr.CHASE && data.cross) {
        const n = data.track
        if (!seen.has(n)) {
          seen.add(n)
          note('crossing', id, n, data.cross, data.ghosts)
          await shot(id + '-warning' + n)
        }
        const spend = n === (attr.CHASE === 'later' ? 2 : 1) && attr.CHASE !== 'dodge'
        if (spend && data.ghosts && data.cross !== 'decoy' && !seen.has('sent')) {
          if (multi && pressed) {
            // Keep the steering finger down, even when the thrust button is
            // held. Touching with a second or third finger need not emit click.
            const r = await $('#ghost').boundingBox()
            assert.ok(r, 'Missing decoy button')
            const extra = { id: 9, x: r.x + r.width / 2, y: r.y + r.height / 2 }
            const held = throttle ? [steeringPoint, holdPoint] : [steeringPoint]
            await fingers('touchStart', [...held, extra])
            await p.waitForTimeout(64)
            note('concurrent touch', id, held.length + 1)
            await fingers('touchEnd', [])
            pressed = false
          } else if (touch) await click('#ghost')
          else await p.keyboard.press('q')
          seen.add('sent')
        } else if (data.cross === 'decoy') {
          if (!seen.has('decoy')) {
            seen.add('decoy')
            note('decoy', id, n, data.ghosts)
          }
        } else if (!spend || !data.ghosts) dy = data.evade
        if (!seen.has('d' + n) && data.cross !== 'danger' && data.cross === 'clear') {
          seen.add('d' + n)
          note('dodging', id, n, data.hp)
        }
      }
      if (!cruise) boosting = boosting ? fuel > 24 : fuel > 78
      if (!cruise && !attr.FIXED) {
        if (data.mode === 'scan') boosting = false
        if (id === 'return' && i < 5) boosting = s > 25 && fuel > 18
        if (id === 'carry' && i < 4) boosting = s < 62 || (fuel > 65 && s > 148)
      }
      if (touch)
        await touchPad(Math.min(1, Math.max(-1, dx * 0.4)), Math.min(1, Math.max(-1, dy * 0.4)), boosting)
      else
        await controls(
          [
            dx > 1 ? 'd' : dx < -1 ? 'a' : null,
            dy > 1 ? 'w' : dy < -1 ? 's' : null,
            boosting ? 'Space' : null,
          ].filter(Boolean),
        )
      await p.waitForTimeout(45)
    }
    await controls([])
    if (pressed) {
      if (multi) await fingers('touchEnd', [])
      else await p.mouse.up()
      pressed = false
    }
    if (await $('#flight').isVisible())
      await p.waitForFunction(
        () => !document.querySelector('#overlay').hidden || document.querySelector('#flight').hidden,
      )
    if (await $('#cut').isVisible()) {
      if (!attr.SKIP) {
        for (let j = 0; j < 3; j++) {
          await p.waitForTimeout(2210)
          await shot(id + '-shot' + j)
        }
        if (id === 'contact') {
          await p.waitForTimeout(3100)
          await shot('strike')
        }
      } else await click('#skip')
    }
    // Old releases proceed straight to command. In V08 the optional close
    // encounter has its own browser test, skip it here to cover the old path.
    if (id === 'contact') {
      await $('#dialogTitle, #duel:not([hidden]) [data-close="skip"]').first().waitFor({ timeout: 22000 })
      if (await $('#duel [data-close="skip"]').isVisible()) await click('#duel [data-close="skip"]')
    }
    await $('#dialogTitle').waitFor({ timeout: 22000 })
    await shot('result-' + id)
    await log(id)
  }
  await launch('contact')
  await act('battle')
  let waves = [],
    last = '',
    moves = 0,
    sync = 0,
    echo = 0,
    fork = false
  const counters = new Set()
  const start = Date.now()
  while (Date.now() - start < 136000) {
    const v = await p.evaluate(() => {
      const first = document.querySelector('.fleetTarget.red')
      const text = id => document.getElementById(id).textContent
      const meter = document.getElementById('counter')
      return {
        phase: meter && !meter.hidden ? meter.dataset.tone : '',
        counter: text('status').includes('反制成功'),
        wave: text('wave'),
        left: text('survival'),
        sync: document.getElementById('sync').classList.contains('ready'),
        echo: document.getElementById('echo').classList.contains('ready'),
        targets: document.querySelectorAll('.fleetTarget.hot,.fleetTarget.ghosted').length,
        early: !!document.querySelector('#command.departure'),
        next: first?.getAttribute('data-group'),
        eta: parseFloat(text('eta')),
        dialog: document.getElementById('dialogTitle')?.textContent,
        paused: !document.getElementById('overlay').hidden,
      }
    })
    if (v.early) {
      await shot('pre')
      note('early', await $('#forecast').textContent())
      if (attr.CHECKPOINT) {
        // The window opens before its first rendered frame. Wait for the buttons
        // and compare what the player can actually see, including the remaining
        // orders and calibration charges. Do not assume that a visible wrapper has ready controls.
        const readWindow = async () => {
          await $('#command.departure .fleetTarget:is(.eligible,.prior)').waitFor()
          return p.evaluate(() => ({
            visible: ['forecast', 'survival', 'stock', 'syncs', 'energy'].map(
              id => document.getElementById(id).textContent,
            ),
            squads: Array.from(document.querySelectorAll('.fleetTarget'), el => [
              el.dataset.group,
              el.textContent,
              el.classList.contains('prior'),
            ]),
          }))
        }
        const before = await readWindow()
        await p.reload()
        await p.evaluate(trackFrames)
        await $('#loading').waitFor({ state: 'hidden' })
        if (attr.HARD) await click('[data-level="1"]')
        await click('#campaign')
        const restored = await readWindow()
        assert.deepEqual(restored, before, 'The mid-battle checkpoint lost part of the command state')
        note('checkpoint', restored)
        await shot('restored')
      }
      if (attr.HOLD) await click('#retain')
      else {
        const recommended = await p.evaluate(
          () =>
            document.querySelector('.fleetTarget.prior')?.dataset.group ??
            document.querySelector('.fleetTarget.eligible')?.dataset.group,
        )
        assert.match(recommended ?? '', /^[0-4]$/, 'Expected an eligible squadron in the departure window')
        await click('.fleetTarget[data-group="' + recommended + '"]')
      }
      await p.waitForTimeout(570)
      await shot('after')
      continue
    }
    if (v.paused) {
      if (fork) break
      await log('protocol')
      await shot('protocol')
      await act(attr.LINKED ? 'link' : 'keep')
      fork = true
      continue
    }
    if (v.wave !== last && v.wave) {
      last = v.wave
      waves.push([last, v.left])
      if (waves.length === 8 || waves.length === 11) await shot('tactic' + waves.length)
    }
    if (v.counter && !counters.has(v.wave)) {
      counters.add(v.wave)
      if (counters.size === 1) await shot('counter')
    }
    if (!attr.IDLE) {
      if (v.echo && v.targets >= 3) {
        if (multi) await click('#echo')
        else await p.keyboard.press('Space')
        echo++
      } else if (v.sync && (!attr.PHASE || v.phase !== 'wait')) {
        if (touch && attr.PHASE && v.phase === 'hit') {
          await $('#counter').tap({ force: true })
        } else if (touch) await click('#sync')
        else await p.keyboard.press('q')
        sync++
      } else if (
        v.next != null &&
        v.eta < (attr.HARD ? 0.96 : 1.06) &&
        !(attr.LOSS && [2, 6, 9].includes(waves.length))
      ) {
        if (multi) await $('.fleetTarget[data-group="' + v.next + '"]').tap({ force: true })
        else await p.keyboard.press(String(+v.next + 1))
        moves++
      }
    }
    await p.waitForTimeout(51)
  }
  report.battle = { waves, moves, sync, echo, counters: [...counters] }
  note('tactics', report.battle)
  assert.equal(waves.length, 12)
  if (attr.PHASE && !attr.IDLE) assert.ok(counters.size > 0, 'No live counter observed')
  await $('#dialogTitle').waitFor()
  await shot('evac')
  await log('evac')
  await act('replay')
  await $('#theater').waitFor()
  await $('#scrub').evaluate(el => {
    el.value = '59.9'
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await p.waitForTimeout(300)
  note('replay', await $('#filmCount').textContent())
  await click('#leaveFilm')
  const routes = attr.BOTH ? ['return', 'carry'] : [attr.ROUTE || 'return']
  for (const route of routes) {
    await act(route)
    await launch(route)
    assert(await $('.score').isVisible())
    await act('evac')
  }
  const data = await p.evaluate(() => {
    const c = {}
    for (const [key, list] of Object.entries(window._counts || {})) {
      const dt = list.sort((a, b) => a - b)
      c[key] = {
        frames: dt.length,
        fps: (1000 * dt.length) / dt.reduce((a, b) => a + b, 0),
        p95: dt[Math.floor(dt.length * 0.95)],
        slow: dt.filter(t => t > 50).length,
      }
    }
    return c
  })
  report.frames = data
  note('frames', data)
  await act('home')
  await shot('resume')
  await p.reload()
  await $('#loading').waitFor({ state: 'hidden' })
  if (attr.HARD) await click('[data-level="1"]')
  await click('#campaign')
  await $('#dialogTitle').waitFor()
  note('resume', await $('#dialogTitle').innerText())
  await act('battle')
  await $('#command').waitFor()
  assert.equal(await $('#survival').textContent(), '2,000')
  assert.deepEqual(report.errors, [])
  if (!attr.LINK) assert.deepEqual(report.requests, [])
  report.ok = true
  console.log('ok')
} finally {
  report.finish = new Date().toISOString()
  if (attr.REPORT) writeFileSync(attr.REPORT, JSON.stringify(report, null, 2))
  await b.close()
}
