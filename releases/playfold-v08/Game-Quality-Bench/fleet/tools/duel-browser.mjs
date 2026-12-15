// Browser integration for the V08 chapter. Requires the --debug build.
// Real keyboard and pointer checks precede deterministic time stepping in the test-only harness.
import { chromium, webkit } from 'playwright'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { trial } from '../src/duelPilot.ts'
import { runStats } from '../src/duelBench.ts'

const { ENGINE, MAP, TOUCH, SHOTS, FILE } = process.env
const wk = ENGINE === 'webkit',
  size = TOUCH ? { width: 390, height: 844 } : { width: 1440, height: 862 }
const b = await (wk ? webkit : chromium).launch(
  wk ? { headless: true } : { headless: true, channel: 'chromium' },
)
const p = await b.newPage({ viewport: size, hasTouch: !!TOUCH, isMobile: !!TOUCH })
const errors = []
p.setDefaultTimeout(23000)
p.on('pageerror', e => {
  console.log(e)
  errors.push(e.message)
})
p.on('console', m => {
  if (m.type() === 'error') errors.push(m.text().slice(-500))
})
p.on('request', r => {
  if (/^https?:/.test(r.url())) errors.push('unexpected network request')
})
const shot = async id => {
  if (SHOTS) await p.screenshot({ path: SHOTS + '-' + id + '.jpg', type: 'jpeg', quality: 92 })
}
const hit = async q => (TOUCH ? p.locator(q).first().tap() : p.locator(q).first().click())
const key = async id => hit('[data-close="' + id + '"]:visible')
const run = async (fn, data) => p.evaluate(fn, data)
try {
  if (MAP)
    await p.addInitScript(() => {
      const old = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (k, ...rest) {
        return k === 'webgl2' ? null : old.call(this, k, ...rest)
      }
    })
  await p.goto(FILE ? pathToFileURL(resolve(FILE)).href : new URL('../dist/lab.html', import.meta.url).href)
  await p.waitForFunction(() => window.sim?.good)
  const spec = await run(() => sim.spec)
  assert.ok(spec.duel)
  const t = trial(spec, 'relay', 12).s
  assert.equal(t.state, 'won')
  const tape = t.record,
    score = runStats(t)
  console.log('pilot', score)
  await hit('#toDuel')
  await shot('ready')
  await run(() => {
    sim.lock = true
  })
  await key('train')
  for (let i = 0; i < 3; i++) {
    assert.equal(await run(() => sim.watch.lesson.index), i)
    const ready = await run(() => {
      const w = sim.watch
      for (let j = 0; j < 540 && !w.nodes.Lead.textContent.includes('现在'); j++) {
        w.tick(1 / 60, 1 / 60)
        if (!w.lesson || j % 4 === 0) sim.render(0)
      }
      return w.nodes.Lead.textContent
    })
    assert.ok(ready.includes('现在'), ready)
    await shot('drill' + i)
    if (TOUCH) await key(['guard', 'dash', 'relay'][i])
    else await p.keyboard.press(['q', 'Space', 'e'][i])
    const stage = await run(i => {
      const w = sim.watch
      for (let j = 0; j < 480 && w.lesson?.index === i; j++) w.tick(1 / 60, 1 / 60)
      sim.render(0)
      return w.lesson?.index ?? w.mode
    }, i)
    assert.equal(stage, i === 2 ? 'trained' : i + 1)
  }
  await shot('trained')
  await key('untrain')
  assert.deepEqual(
    await run(() => [
      sim.watch.mode,
      sim.watch.s.done,
      sim.watch.s.charge,
      sim.watch.frames.length,
      sim.watch.loadLast(),
    ]),
    ['ready', 0, 0, 0, null],
  )
  await run(() => {
    sim.last = performance.now() * 0.001
    sim.lock = false
  })
  if (!(await run(() => sim.map))) {
    await key('inspect')
    await p.mouse.move(160, 260)
    await p.mouse.down()
    await p.mouse.move(290, 210, { steps: 11 })
    await p.mouse.up()
    await p.waitForTimeout(660)
    await shot('inspect')
    await key('back')
  }
  await key('begin')
  await p.waitForFunction(() => sim.watch.s.tick >= 7)
  if (TOUCH) {
    await key('guard')
    await key('dash')
    await key('pulse')
  } else {
    await p.keyboard.press('q')
    await p.keyboard.press('Space')
    await p.keyboard.down('f')
    await p.keyboard.down('d')
  }
  await p.waitForTimeout(233)
  if (!TOUCH) {
    await p.keyboard.up('f')
    await p.keyboard.up('d')
  }
  await p.waitForFunction(() => sim.watch.s.defences > 0 && sim.watch.s.fired > 0 && sim.watch.s.dodges > 0)
  await shot('controls')
  await p.keyboard.press('h')
  await p.waitForFunction(want => sim.watch.simple && sim.watch.nodes.Console.hidden === want, !TOUCH, {
    timeout: 3000,
  })
  assert.equal(await run(() => sim.watch.nodes.Console.hidden), !TOUCH)
  await p.keyboard.press('h')
  await p.waitForFunction(() => !sim.watch.simple && !sim.watch.nodes.Console.hidden)
  await p.keyboard.press('p')
  const tt = await run(() => sim.watch.s.tick)
  await p.waitForTimeout(210)
  assert.equal(tt, await run(() => sim.watch.s.tick))
  await key('resume')
  await p.waitForFunction(t => sim.watch.s.tick > t, tt)
  await run(() => {
    sim.lock = true
    sim.home()
    sim.saga.test('incident')
    // Use the real simulated inbound leg, isolate saves in this empty browser context.
    sim.saga.preview = false
    sim.saga.snapshot()
    sim.saga.endCut()
    window.sessions = []
    sim.settings.onDuel = x => window.sessions.push(x)
  })
  assert.equal(await run(() => sim.screen), 'duel')
  const advance = async (index, tick = 9999) => {
    return await run(
      ({ leg, tick }) => {
        const w = sim.watch
        const take = w.input
        w.input = () => {
          const u = leg.actions.findLast(v => v[0] <= w.s.tick)
          return {
            x: u[1] / 16,
            y: u[2] / 16,
            pulse: !!(u[3] & 1),
            guard: !!(u[3] & 4),
            dash: !!(u[3] & 2),
            relay: !!(u[3] & 8),
            aim: u[4],
          }
        }
        for (let i = 0; i < 3500 && w.s.tick < tick && w.mode === 'playing'; i++) w.tick(1 / 60, 1 / 60)
        w.input = take
        if (w.mode !== 'playing') w.tick(1, 1)
        sim.render(0)
        return [w.mode, w.s.done, w.s.boxes, w.s.hull, w.s.tick, sim.saga.saved()?.crossing?.state]
      },
      { leg: tape.legs[index], tick },
    )
  }
  await key('begin')
  await advance(0, 104)
  await shot('break')
  await advance(0, 276)
  await shot('path')
  const first = await advance(0)
  console.log('first', first)
  assert.equal(first[0], 'refit')
  assert.equal(first[5], 'refit')
  await shot('refit')
  await p.reload()
  await p.waitForFunction(() => window.sim?.good)
  await run(() => {
    sim.lock = true
    window.sessions = []
    sim.settings.onDuel = x => window.sessions.push(x)
  })
  await hit('#campaign')
  assert.equal(await run(() => sim.watch.mode), 'refit')
  for (let i = 1; i < 3; i++) {
    await key('up' + tape.legs[i - 1].refit)
    await advance(i, 167)
    await shot('route' + i)
    const info = await advance(i)
    console.log('sector', i, info)
    assert.equal(info[0], i === 1 ? 'refit' : 'won')
    await shot('result' + i)
  }
  assert.equal(await run(() => window.sessions.length), 1)
  assert.deepEqual(await run(() => window.sessions[0].tape), tape)
  await key('log')
  assert.ok((await p.locator('.d-take').count()) >= 3)
  await p.locator('.d-take').first().click()
  await shot('log')
  await key('logback')
  assert.equal(await run(() => sim.watch.mode), 'won')
  await key('highlight')
  const clip = await run(() => {
    const w = sim.watch
    const m = w.clip
    for (let j = 0; j < 1200 && w.s.tick < m.at; j++) w.tick(1 / 60, 1 / 60)
    sim.render(0)
    return [w.mode, m.label, w.s.stage, w.s.tick, w.nodes.Film.innerText]
  })
  console.log('highlight', clip)
  assert.equal(clip[0], 'replay')
  assert.ok(clip[4].includes(clip[1]))
  await shot('moment')
  assert.deepEqual(
    await run(() => {
      const w = sim.watch
      for (let j = 0; j < 1400 && w.replay; j++) w.tick(1 / 60, 1 / 60)
      sim.render(0)
      return [w.mode, w.s.done, w.s.boxes, !!w.clip, window.sessions.length]
    }),
    ['won', score.crew, score.records, false, 1],
  )
  await key('watch')
  const replay = await run(() => {
    const w = sim.watch
    for (let i = 0; i < 9900 && w.replay; i++) w.tick(1 / 60, 1 / 60)
    sim.render(0)
    return [w.mode, window.sessions.length, !!w.replay, w.s.done, w.s.boxes]
  })
  assert.deepEqual(replay, ['won', 1, false, score.crew, score.records])
  await key('skip')
  await p.waitForSelector('[data-action="saga:battle"]')
  await shot('handover')
  const expected = await run(() => {
    const m = sim.saga.m
    return [Number(m.inbound.signals >= 3), 1 + Number(m.inbound.signals >= 2)]
  })
  await hit('[data-action="saga:battle"]')
  const verify = async () => {
    const got = await run(() => [sim.f.power, sim.f.sync])
    console.log('awards', got)
    assert.deepEqual(got, [expected[0] + score.rescue, expected[1] + score.track])
  }
  await verify()
  await p.reload()
  await p.waitForFunction(() => window.sim?.good)
  await run(() => {
    sim.lock = true
  })
  await hit('#campaign')
  await hit('[data-action="saga:battle"]')
  await verify()
  await run(() => {
    sim.home()
  })
  await hit('#toDuel')
  await key('last')
  assert.equal(await run(() => sim.watch.mode), 'replay')
  await key('stop')
  assert.equal(await run(() => sim.watch.mode), 'ready')
  assert.deepEqual(errors, [])
  console.log('ok', wk ? 'WebKit' : 'Chromium', await run(() => (sim.map ? '2D' : '3D')), size.width)
} finally {
  await b.close()
}
