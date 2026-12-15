// Render a deterministic playthrough edit. No gameplay footage, game art, music or
// dialogue is read from another title. Requires an explicit local FFmpeg executable.
import { chromium } from 'playwright'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { mkdirSync, writeFileSync, createWriteStream, existsSync } from 'node:fs'
import { once } from 'node:events'
import { resolve, join } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

const env = process.env
const folder = resolve(env.TAKES || 'dist/recording')
mkdirSync(folder, { recursive: true })
const out = name => join(folder, name)
const ff = env.FFMPEG || 'ffmpeg'
const mode = process.argv[2] || 'stills'
const low = mode === 'stills' || env.DRAFT
const width = low ? 1280 : 1920,
  height = low ? 720 : 1080
const fps = 30
const harbor = env.HARBOR === '1'
const reel = harbor
  ? [
      ['establish', 'film', 2.5, 0.03],
      ['contact', 'fly', 4, 10.9],
      ['collision', 'cut', 15.9, 0],
      ['deploy', 'command', 4.4, 4.84],
      ['dispatch', 'meet', 3, 0],
      ['counter', 'command', 3.3, 27.77],
      ['return', 'fly', 4.4, 0.4],
      ['shadow', 'fly', 4.3, 7.1],
      ['lights', 'cut', 10.8, 0],
      ['approach', 'cruise', 5.6, 0],
      ['port', 'port', 9.55, 0],
      ['dock', 'port', 11, 44.6],
    ]
  : [
      ['establish', 'film', 3.2, 0.02],
      ['contact', 'fly', 7.7, -3.14],
      ['scan', 'fly', 5.5, 20.57],
      ['collision', 'cut', 15.9, 0],
      ['handover', 'decision', 2.8, 0],
      ['deploy', 'command', 4.6, 4.84],
      ['strike', 'film', 5.0, 9.8],
      ['counter', 'command', 8.37, 27.77, [1.69, 3.14, 0.43]],
      ['false', 'command', 5.32, 34.72],
      ['window', 'window', 3.3, 0],
      ['echo', 'command', 5.03, 61.74],
      ['escape', 'film', 2.63, 83.48],
      ['evac', 'decision', 3.73, 0],
      ['carry', 'fly', 5.04, 0.27],
      ['return', 'fly', 6.82, 0.27],
      ['shadow', 'fly', 5.06, 7.09, [2.03, 1.84, 0.41]],
      ['evade', 'fly', 5.7, 17.64, [1.86, 2.44, 0.36]],
      ['lights', 'cut', 10.8, 0],
      ['final', 'decision', 2.7, 0],
      ['home', 'home', 3.65, 0],
    ]
let frames = 0
const index = reel.map(([key, kind, duration, from, ramp]) => {
  const count = Math.round(duration * fps)
  const d = { key, kind, from, ramp, start: frames / fps, frames: count, seconds: count / fps }
  frames += count
  return d
})
const total = frames / fps
const source = env.PLAYER ? resolve(env.PLAYER) : fileURLToPath(new URL('../dist/lab.html', import.meta.url))
const buildPlan = { fps, frames, total, index }
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--enable-webgl', '--disable-background-timer-throttling'],
})
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  const errors = []
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 280))
  })
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(pathToFileURL(source).href)
  await page.waitForSelector('#campaign', { timeout: 9000 })
  await page.evaluate(async () => {
    const a = window.sim
    await a.ready
    a.lock = true
    a.audio.enabled = false
    a.quality = '2'
    a.resize()
    if (a.map || !a.spec.deep || !a.spec.counter || !a.spec.pursuit)
      throw Error('Use the pursuit campaign with WebGL 2')
    const s = a.saga
    const fade = document.createElement('div')
    fade.style.cssText =
      'position:fixed;inset:0;z-index:99999;pointer-events:none;background:#01050c;opacity:0'
    document.body.append(fade)
    const style = document.createElement('style')
    style.textContent = '*{transition:none!important;animation:none!important;cursor:none!important}'
    document.head.append(style)
    window.frameAt = ({ key, kind, from, ramp, seconds, t, first }) => {
      const [delay, span, rate] = ramp ?? [0, 0, 1]
      const at = t + from - Math.min(span, Math.max(0, t - delay)) * (1 - rate)
      a.u.probe.lastCapture = -100
      a.time = t
      a.follow = true
      if (first) {
        s.window = 0
        if (kind === 'film' || kind === 'command' || kind === 'window') {
          s.test('return')
          a.film(s.m.battle, true)
          if (kind === 'film') a.clean(true)
          else a.show('command')
          if (kind === 'window') {
            a.seek(((a.f.schedule.waves[8].start - 0.085) / a.f.schedule.duration) * 60)
            s.openWindow()
          }
        }
        if (kind === 'decision') {
          if (key === 'handover') s.test('handover')
          if (key === 'evac') {
            s.test('return')
            s.m.memory.stage = 'evac'
            s.resume()
          }
          if (key === 'final') {
            if (!s.cutOpt?.success) throw Error('The filmed rescue did not reach its objective')
            s.m.memory.stage = 'final'
            s.resume()
          }
        }
        if (kind === 'cut') {
          if (key === 'collision') {
            s.test('handover')
            s.roll('contact')
          } else {
            a.sampleFlight('return', 45, 'decoy', true)
            s.m.outbound = s.f
            s.roll('return')
          }
        }
        if (kind === 'meet') {
          s.test('return')
          a.film(s.m.battle, true)
          a.show('command')
          a.seek((60 * (a.f.schedule.waves[1].start + 0.15)) / a.f.schedule.duration)
          a.$('dispatch').click()
          if (a.modal !== 'dispatch') throw Error('Dispatch not opened')
        }
        if (kind === 'cruise' || kind === 'port') {
          if (
            !a.spec.harbor ||
            a.spec.grid !== 'standard' ||
            a.spec.tempo !== 1 ||
            a.spec.seed !== 2050117 ||
            a.spec.hard
          )
            throw Error('Select the V07 project snapshot')
          a.harbor.start(undefined, true)
          if (kind === 'cruise') {
            a.harbor.explore()
            a.harbor.free.distance = 51
            a.harbor.action('quiet')
          } else a.harbor.play()
          window.reelTick = 0
        }
        if (kind === 'home') a.home()
      }
      if (kind === 'cruise') {
        const h = a.harbor
        h.free.distance = 51 + at * 33
        h.free.altitude = 12 + 6 * Math.sin(at * 0.48)
        h.free.tilt = 0.095 + 0.11 * Math.sin(at * 0.57)
        h.free.pan = 0.14 * Math.sin(at * 0.56)
        h.now = at
      }
      if (kind === 'port') {
        const h = a.harbor
        while (window.reelTick <= Math.round(at * 60)) {
          const ship = h.t,
            n = ship.history.length
          if (n < 8 && ship.tick % ship.span === 8) {
            h.move([0, 0, 1, 1, 2, 1, 0, 1][n])
            if (n === 7) h.move(3)
          }
          h.tick(1 / 60, 1 / 60)
          window.reelTick++
        }
        if (key === 'dock' && at > 51.5 && a.$('portSheet').querySelector('h2')?.textContent !== '两岸灯火')
          throw Error('Landing failed')
      }
      if (kind === 'fly') {
        const leg = key === 'scan' ? 'contact' : ['shadow', 'evade'].includes(key) ? 'return' : key
        a.sampleFlight(leg, at, leg === 'return' ? 'decoy' : 'adaptive', true)
        const e = s.f.events.filter(e => ['gate', 'scan', 'escaped'].includes(e.k)).at(-1)
        if (e && (s.f.step - e.step) / 90 < 1.5) s.event(e)
      }
      if (kind === 'cut') s.cutTime = at
      if (kind === 'command' || kind === 'film') {
        a.seek((at * 60) / a.timeline.f.schedule.duration)
      }
      if (kind === 'window') s.window = 11 - t
      a.render(0)
      const darkIn =
        key === 'establish'
          ? 0.48
          : key === 'home' || key === 'approach'
            ? 0.36
            : key === 'carry' || key === 'return'
              ? 0.2
              : 0
      const darkOut =
        key === 'home' || key === 'dock'
          ? 1.02
          : key === 'lights' && a.spec.harbor
            ? 0.42
            : key === 'final'
              ? 0.52
              : key === 'evac' || key === 'carry'
                ? 0.19
                : 0
      fade.style.opacity = String(
        Math.min(1, Math.max(darkIn ? 1 - t / darkIn : 0, darkOut ? 1 - (seconds - t) / darkOut : 0, 0)),
      )
      if (first)
        return { screen: a.screen, modal: a.modal, skiff: s.f?.course?.id, run: a.f?.left, spec: a.spec }
    }
    await document.fonts.ready
  })
  if (mode === 'audio') {
    await score(page)
  } else {
    let writer
    let done
    if (mode === 'render') {
      const job = spawn(
        ff,
        [
          '-loglevel',
          'error',
          '-y',
          '-f',
          'image2pipe',
          '-vcodec',
          'mjpeg',
          '-framerate',
          String(fps),
          '-i',
          'pipe:0',
          '-an',
          '-vf',
          'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709',
          '-color_primaries',
          'bt709',
          '-color_trc',
          'bt709',
          '-colorspace',
          'bt709',
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          '-preset',
          'fast',
          '-threads',
          '5',
          '-crf',
          low ? '21' : '20.2',
          '-maxrate',
          '11200k',
          '-bufsize',
          '17500k',
          '-movflags',
          '+faststart',
          out('silent.mp4'),
        ],
        { stdio: ['pipe', 'inherit', 'inherit'] },
      )
      writer = job.stdin
      done = once(job, 'close')
    }
    const begin = performance.now()
    let seq = 0
    try {
      for (const track of index) {
        for (let i = 0; i < track.frames; i++) {
          if (
            !writer &&
            !new Set(
              (track.ramp ? [0, 0.18, 0.39, 0.56, 0.665, 0.71, 0.85] : [0, 0.43, 0.84]).map(m =>
                Math.floor(m * track.frames),
              ),
            ).has(i)
          )
            continue
          const state = await page.evaluate(x => window.frameAt(x), { ...track, t: i / fps, first: i === 0 })
          if (i === 0)
            console.log(
              track.key,
              'start',
              track.start.toFixed(1),
              'frame',
              seq,
              'screen',
              state.screen,
              state.modal,
              state.run,
              'elapsed',
              Math.round((performance.now() - begin) / 1000),
              's',
            )
          assert.deepEqual(errors, [])
          const jpg = await page.screenshot({ type: 'jpeg', quality: 94, timeout: 10000 })
          if (writer) {
            if (!writer.write(jpg)) await once(writer, 'drain')
          } else writeFileSync(out('frame' + seq + '.jpg'), jpg)
          seq++
        }
      }
    } finally {
      if (writer) {
        writer.end()
        const [status] = await done
        assert.equal(status, 0)
      }
    }
    assert.deepEqual(errors, [])
    if (mode === 'render') {
      assert.equal(seq, frames)
      if (existsSync(out('radio.m4a')))
        execFileSync(ff, [
          '-loglevel',
          'error',
          '-y',
          '-i',
          out('silent.mp4'),
          '-i',
          out('radio.m4a'),
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
          '-c',
          'copy',
          '-movflags',
          '+faststart',
          '-metadata',
          'title=末日战役 · Playfold 实机演示',
          '-metadata',
          harbor
            ? 'comment=V07 游戏引擎分镜回放，含舰桥决策、进港与结局画面。'
            : 'comment=实时三维游戏引擎分镜回放，包含两条路线与结局画面。',
          out('gameplay.mp4'),
        ])
    }
    console.log('Done', seq, frames, total)
    writeFileSync(out('edit.json'), JSON.stringify(buildPlan, null, 2))
  }
} finally {
  await browser.close()
}

// Use the same synthesizer, panning, dialogue bank and bus compressor as the game.
// Animation is sampled by frame number. Audio is scheduled by simulation time.
async function score(page) {
  const sampleRate = 48000
  const size = await page.evaluate(
    async ({ rate, index, total, harbor }) => {
      const c = new OfflineAudioContext(2, Math.round(total * rate), rate)
      const f = window.sim
      const s = new f.audio.constructor(0.88, f.$('speechBank'))
      s.init(c)
      const radio = [],
        mark = Object.fromEntries(index.map(x => [x.key, x.start]))
      const cue = (key, t, n = 0, g = 2) => s.cue(key, g, n, t)
      const speak = (id, t) => radio.push([id, t])
      const ticks = (from, to, gap, action) => {
        for (let k = 0; from + k * gap < to; k++) action(k, from + k * gap)
      }
      cue('launch', 0.036)
      s.chord(0, 0.14, 1.44, 6.8)
      s.strings([38, 45, 53, 64], 0.14, 0.082, 6.7)
      s.bell(74, 0.057, 0.26)
      s.bell(81, 0.042, 1.86)
      cue('sweep', mark.contact - 0.59)
      speak('approach', mark.contact + 0.25)
      cue('flight-boost', mark.contact + 3.34)
      ticks(mark.contact + 0.12, mark.collision, 0.525, (k, t) =>
        s.flightBeat(k, k > 8 ? 0.96 : 0.37, 'contact', t),
      )
      if (!harbor) {
        cue('flight-gate', mark.contact + 6.68)
        cue('flight-gate', mark.scan - 0.25, 2)
        speak('lock', mark.scan + 0.05)
        cue('flight-scan', mark.scan + 4.19)
        speak('sample', mark.scan + 4.19)
      }
      const collision = mark.collision
      for (const [at, key] of [
        [0, 'sight'],
        [3.92, 'reverse'],
        [6.18, 'clock'],
        [8.92, 'silent'],
        [11.05, 'rush'],
        [13.73, 'relay'],
      ]) {
        cue('radio', collision + at)
        speak(f.spec.harbor ? 'h' + key : key, collision + at + 0.035)
      }
      for (const [at, key] of [
        [0, 'flyby'],
        [4.8, 'rising'],
        [6.24, 'sync'],
        [7.09, 'flyby'],
        [9.25, 'impact'],
        [9.65, 'rupture'],
        [10.93, 'sweep'],
        [13.61, 'sweep'],
      ])
        cue(key, collision + at)
      cue('mirror', collision)
      s.chord(1, collision + 10.8, 1.34, 5.21)
      if (!harbor) cue('opening', mark.handover + 0.12)
      cue('launch', mark.deploy)
      ticks(mark.deploy, harbor ? mark.return : mark.escape, 0.48, (k, t) =>
        s.beat(k, k < 18 ? 2 : k < 32 ? 5 : 10, t),
      )
      // The director replay has real order, strike, loss and echo timings.
      f.saga.test('return')
      const b = f.saga.m.battle
      for (const clip of index.filter(x => x.kind === 'command' || x.kind === 'film')) {
        const [delay, span, rate] = clip.ramp ?? [0, 0, 1]
        const edit = t =>
          clip.start +
          t -
          clip.from +
          Math.min(span * rate, Math.max(0, t - clip.from - delay)) * (1 / rate - 1)
        const within = t => t >= clip.from && edit(t) < clip.start + clip.seconds
        for (const e of b.events)
          if (within(e.t)) {
            cue(e.type, edit(e.t), e.n, e.group)
            if (e.type === 'counter') {
              cue('crossing', edit(e.t) - 0.34)
              speak('captured', edit(e.t) + 0.09)
            }
          }
        for (const hit of b.results)
          if (within(hit.at - 0.61) && hit.method !== 'echo') cue('sweep', edit(hit.at - 0.61), 0, hit.group)
      }
      speak('phase', mark.counter + 0.11)
      if (!harbor) {
        speak('warning', mark.false + 0.12)
        cue('opening', mark.window)
        speak('exit', mark.window + 0.22)
        cue('exit', mark.escape)
        s.chord(1, mark.evac + 0.18, 0.97, 6.66)
        s.bell(69, 0.047, mark.evac + 0.24)
        s.bell(65, 0.047, mark.evac + 1.31)
        speak('carry', mark.carry + 0.02)
      } else {
        cue('opening', mark.dispatch)
        ticks(mark.return, mark.lights, 0.405, (k, t) => s.flightBeat(k, 1, 'return', t))
      }
      speak('return', mark.return + 0.02)
      if (!harbor) {
        ticks(mark.carry, mark.lights, 0.405, (k, t) =>
          s.flightBeat(k, 1, t >= mark.return ? 'return' : 'carry', t),
        )
        cue('flight-boost', mark.carry + 0.4)
        cue('flight-gate', mark.carry + 3.89, 0)
      }
      cue('flight-gate', mark.return + 2.65, 0)
      cue('flight-boost', mark.return + 2.8)
      cue('sweep', mark.return + 4.68)
      f.sampleFlight('return', 45, 'decoy')
      const evac = f.saga.f
      if (!evac.passes[0].spent || !evac.passes[1].clear) throw Error('Unexpected flight performance')
      for (const clip of index.filter(x => x.key === 'shadow' || x.key === 'evade')) {
        const [delay, span, rate] = clip.ramp ?? [0, 0, 1]
        for (const e of evac.events) {
          const t = e.step / 90 - clip.from
          const instant = t + Math.min(span * rate, Math.max(0, t - delay)) * (1 / rate - 1)
          if (instant < 0 || instant >= clip.seconds) continue
          const wall = clip.start + instant
          if (e.k === 'lockon') speak(e.index ? 'wake' : 'dive', wall + 0.023)
          if (e.k === 'escaped') cue('sweep', wall - 0.58)
          cue('flight-' + e.k, wall, e.index, e.index ? 0 : 2)
        }
      }
      const end = mark.lights
      for (const [at, key] of [
        [0, 'call'],
        [3.62, 'lights'],
        [7.26, 'home'],
      ]) {
        cue('radio', end + at)
        speak(f.spec.harbor ? 'h' + key : key, end + at + 0.03)
      }
      for (const [at, key] of [
        [0.1, 'rupture'],
        [2.43, 'flyby'],
        [4.21, 'horizon'],
        [7.73, 'end'],
      ])
        cue(key, end + at, 1)
      if (harbor) {
        ticks(mark.approach, total - 3.1, 0.62, (k, t) => {
          const c = [
            [38, 45, 52, 57],
            [43, 50, 57, 59],
            [40, 47, 55, 62],
            [36, 43, 50, 59],
          ][Math.floor(k / 8) % 4]
          if (k % 8 === 0) {
            s.strings(c, t, 0.058, 5.8, 1.5)
            s.tone(230, 550, 5.5, 0.14, 'noise', t, 1.8, -0.22)
          }
          if (k % 4 === 0) s.bell(c[3] + 12, 0.034, t, 0.165)
          if (k % 4 === 2) s.bell(c[2] + 12, 0.023, t)
        })
        cue('launch', mark.port)
        speak('hport', mark.port + 0.02)
        cue('port-pass', mark.port + 6.4)
        speak('hpilot', mark.port + 6.4)
        cue('port-pass', mark.dock + 0.2)
        speak('hfinal', mark.dock + 0.21)
        cue('port-dock', mark.dock + 6.6, 1)
        speak('hboth', mark.dock + 6.6)
      } else {
        s.chord(0, mark.final + 0.15, 1.23, 5.8)
        s.strings([38, 45, 57, 65], mark.final + 0.06, 0.09, 6.51)
        s.bell(74, 0.063, mark.final + 0.35)
        s.bell(69, 0.039, mark.home)
        s.bell(81, 0.041, mark.home + 0.55)
      }
      let next = 0
      for (const [key, t] of radio.sort((a, b) => a[1] - b[1])) {
        const data = await s.speechData(key)
        if (!data || t + 0.02 < next) throw Error('Check speech ' + key + ' at ' + t + ' after ' + next)
        s.voiceTrack(data, t)
        next = t + data.duration
      }
      s.out.gain.setValueAtTime(1, total - 1.68)
      s.out.gain.linearRampToValueAtTime(0.00001, total - 0.04)
      const result = await c.startRendering()
      const pcm = new Int16Array(result.length * 2)
      for (let ch = 0; ch < 2; ch++) {
        const a = result.getChannelData(ch)
        for (let i = 0; i < a.length; i++)
          pcm[i * 2 + ch] = Math.round(Math.max(-1, Math.min(1, a[i])) * 32766)
      }
      window.pcm = new Uint8Array(pcm.buffer)
      return pcm.byteLength
    },
    { index, total, rate: sampleRate, harbor },
  )
  const writer = createWriteStream(out('sound.pcm'))
  for (let n = 0; n < size; n += 524288) {
    const data = await page.evaluate(n => {
      let str = ''
      for (let i = n; i < n + 524288 && i < pcm.length; i += 8192)
        str += String.fromCharCode(...pcm.subarray(i, i + 8192))
      return btoa(str)
    }, n)
    writer.write(Buffer.from(data, 'base64'))
  }
  writer.end()
  await once(writer, 'close')
  execFileSync(ff, [
    '-loglevel',
    'error',
    '-y',
    '-f',
    's16le',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-i',
    out('sound.pcm'),
    '-af',
    'loudnorm=I=-16:TP=-1.4:LRA=9',
    '-ar',
    '48000',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    out('radio.m4a'),
  ])
  console.log('Mixed', total.toFixed(2), 'seconds, input', size, 'bytes')
}
