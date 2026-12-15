// Capture real, seeded in-engine controls. Only the time source, inputs and
// audio scheduler are replaced. No added VFX or third-party footage.
import { chromium } from 'playwright'
import { createWriteStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { once } from 'node:events'
import { spawn, execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { trial } from '../src/duelPilot.ts'
import { runStats } from '../src/duelBench.ts'

const env = process.env,
  dir = resolve(env.TAKES || 'dist/helm'),
  out = k => join(dir, k)
const ff = env.FFMPEG || 'ffmpeg'
mkdirSync(dir, { recursive: true })
const mode = process.argv[2] || 'stills',
  video = mode === 'render'
const fps = Number(env.FPS) || 60
const width = env.DRAFT ? 1280 : 1920,
  height = (width * 9) / 16
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--enable-webgl', '--disable-background-timer-throttling'],
})
const errors = []
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  const run = (fn, arg) => page.evaluate(fn, arg)
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 200))
  })
  await page.goto(
    env.FILE ? pathToFileURL(resolve(env.FILE)).href : new URL('../dist/lab.html', import.meta.url).href,
  )
  await page.waitForFunction(() => window.sim?.good)
  const spec = await run(() => sim.spec)
  assert.ok(spec.duel)
  const intro = trial(spec, 'relay', 12).s
  const play = trial(spec, 'cut', Number(env.LAG) || 15).s
  assert.equal(play.state, 'won')
  console.log('Run', runStats(play))
  if (mode === 'audio') await sound(page, JSON.parse(readFileSync(out('edit.json'))))
  else {
    await run(
      async ({ lead, tape, fps }) => {
        const a = window.sim,
          w = a.watch,
          c = a.saga
        await a.ready
        a.lock = true
        a.quality = '2'
        a.resize()
        if (a.map) throw Error('WebGL 2 required')
        const style = document.createElement('style')
        style.textContent =
          '*{transition:none!important;animation:none!important;cursor:none!important} #duel #dTools{visibility:hidden}'
        document.head.append(style)
        const fade = document.createElement('div')
        fade.style.cssText =
          'position:fixed;inset:0;z-index:99999;pointer-events:none;background:#00040a;opacity:0'
        document.body.append(fade)
        let frame = 0,
          time = 0,
          shot = '',
          start = 0,
          dt = 1 / fps,
          fin = false
        let beat = -1
        const mix = (window.mix = { fps, marks: [], radio: [], cues: [], music: [] })
        Object.assign(a.audio, {
          enabled: false,
          start() {},
          cue(k, g = -1, n = 0) {
            mix.cues.push([time, k, g, n])
          },
          speak(k) {
            mix.radio.push([time, k])
          },
          update(t, n) {
            const b = Math.floor(t / 0.48)
            if (beat !== b) mix.music.push([time, b, n])
            beat = b
          },
        })
        const shotAt = k => {
          shot = k
          start = frame
          mix.marks.push([frame, k])
          beat = -1
        }
        const input = w.input.bind(w)
        w.input = () => {
          if (w.replay) return input()
          const u = tape.legs[w.s.stage].actions.findLast(k => k[0] <= w.s.tick)
          return {
            x: u[1] / 16,
            y: u[2] / 16,
            pulse: !!(u[3] & 1),
            dash: !!(u[3] & 2),
            guard: !!(u[3] & 4),
            relay: !!(u[3] & 8),
            aim: u[4],
          }
        }
        window.nextFrame = render => {
          time = frame / fps
          const passed = (frame - start) / fps
          if (frame === 0) {
            w.start(false)
            w.playTape(lead, true)
            shotAt('parry')
          }
          if (shot === 'approach' && passed >= 15.9) {
            shotAt('deck')
            c.endCut()
          } else if (shot === 'deck' && passed >= 2.28) {
            shotAt('leg1')
            w.act('begin')
          } else if (shot.startsWith('refit') && passed >= 2.47) {
            const i = w.s.stage
            shotAt('leg' + (i + 2))
            w.act('up' + tape.legs[i].refit)
          }
          if (shot === 'approach') {
            const t = Math.min(15.89, (frame - start) / fps)
            c.tick(t - c.cutTime)
            // Dialogue is triggered by drawing the same cut as the live player.
            a.lock = false
            c.render()
            a.lock = true
          } else {
            w.tick(dt, dt)
            if (shot.startsWith('leg') && w.mode === 'refit') shotAt('refit' + (w.s.stage + 1))
            if (shot.startsWith('leg') && w.mode === 'won') shotAt('end')
            if (w.mode === 'lost') throw Error('Unexpected loss')
            if (shot === 'end' && passed > 5 && !w.queue.length && !w.speaking) shotAt('fade')
            if (shot === 'fade' && (frame - start) / fps >= 1.4) fin = true
            if (shot === 'parry' && !w.replay) {
              shotAt('approach')
              a.lock = false
              c.test('incident')
              a.lock = true
            } else if (render) a.render(0)
          }
          const opacity =
            shot === 'fade'
              ? Math.max(0, Math.min(1, (frame - start) / fps - 0.15))
              : shot === 'parry'
                ? Math.max(0, 0.91 - passed * 4)
                : 0
          fade.style.opacity = String(opacity)
          frame++
          if (fin) {
            mix.frames = frame
            mix.seconds = frame / fps
            mix.tapeOK = JSON.stringify(w.s.record) === JSON.stringify(tape)
          }
          return { shot, time, fin }
        }
        await document.fonts.ready
      },
      { lead: intro.record, tape: play.record, fps },
    )
    let proc,
      closed,
      log = '',
      last = Date.now()
    if (video) {
      proc = spawn(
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
          '-preset',
          'fast',
          '-pix_fmt',
          'yuv420p',
          '-crf',
          '18.7',
          '-threads',
          '5',
          '-maxrate',
          '15200k',
          '-bufsize',
          '21000k',
          '-movflags',
          '+faststart',
          out('silent.mp4'),
        ],
        { stdio: ['pipe', 'inherit', 'inherit'] },
      )
      closed = once(proc, 'close')
    }
    try {
      for (let i = 0; i < fps * 145; i++) {
        const snap = video || i % Math.round(fps * 1.5) === 0
        const r = await run(snap => window.nextFrame(snap), snap)
        if (log !== r.shot || Date.now() - last > 30000) {
          console.log(i, r.time.toFixed(2), (log = r.shot))
          last = Date.now()
        }
        if (snap) {
          const b = await page.screenshot({ quality: video ? 94 : 89, type: 'jpeg', timeout: 15000 })
          if (video) {
            if (!proc.stdin.write(b)) await once(proc.stdin, 'drain')
          } else writeFileSync(out('f' + String(i).padStart(4, '0') + '-' + r.shot + '.jpg'), b)
        }
        if (r.fin) break
      }
    } finally {
      if (proc) {
        proc.stdin.end()
        const [status] = await closed
        assert.equal(status, 0)
      }
    }
    const mix = await run(() => window.mix)
    assert.equal(mix.tapeOK, true)
    console.log(
      'radio',
      mix.radio.map(([t, k]) => [t.toFixed(1), k]),
      mix.seconds,
    )
    writeFileSync(
      out('edit.json'),
      JSON.stringify({ ...mix, lead: intro.record, tape: play.record }, null, 2),
    )
    await sound(page, mix)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
if (video || mode === 'audio') {
  execFileSync(ff, [
    '-loglevel',
    'error',
    '-y',
    '-i',
    out('silent.mp4'),
    '-i',
    out('radio.m4a'),
    '-codec',
    'copy',
    '-movflags',
    '+faststart',
    '-metadata',
    'title=末日战役 · 近舰交锋　Playfold V08',
    out('helm.mp4'),
  ])
}
async function sound(page, mix) {
  const rate = 48000
  const info = await page.evaluate(
    async ({ mix, rate }) => {
      const a = window.sim,
        c = new OfflineAudioContext(2, Math.ceil(mix.seconds * rate), rate)
      const s = new a.audio.constructor(0.88, a.$('speechBank'))
      s.init(c)
      const t = k => mix.marks.find(x => x[1] === k)[0] / mix.fps
      for (const [at, key, g, n] of mix.cues) s.cue(key, g, n, at)
      for (const [at, k, n] of mix.music) s.beat(k, n, at)
      s.chord(1, t('approach') + 0.07, 0.83, 6.3)
      s.bell(69, 0.04, t('approach') + 3.9)
      s.chord(3, t('approach') + 7.91, 0.81, 6.4)
      s.chord(2, t('deck') + 0.3, 0.78)
      for (const [n, key] of ['refit1', 'refit2', 'end'].entries()) s.chord(n + 1, t(key) + 0.12, 0.97, 5.12)
      s.strings([40, 47, 52, 59], t('end') + 4, 0.073, 7.94)
      s.bell(74, 0.052, t('end') + 8.4)
      const fades = []
      for (const [i, [at, key]] of mix.radio.entries()) {
        const data = await s.speechData(key)
        if (!data) throw Error(key + ' is missing')
        const call = s.voiceTrack(data, at + 0.012, 0)
        const next = mix.radio[i + 1]?.[0] ?? mix.seconds
        if (call.end > next + 0.04) {
          fades.push([key, Number((call.end - next).toFixed(2))])
          call.a.gain.setTargetAtTime(0.0001, next - 0.064, 0.013)
          call.node.stop(next)
        }
      }
      s.out.gain.setValueAtTime(1, mix.seconds - 1.35)
      s.out.gain.linearRampToValueAtTime(0.00001, mix.seconds - 0.03)
      const result = await c.startRendering()
      const pcm = new Int16Array(result.length * 2)
      let max = 0
      for (let ch = 0; ch < 2; ch++) {
        const a = result.getChannelData(ch)
        for (let i = 0; i < a.length; i++) {
          max = Math.max(Math.abs(a[i]), max)
          pcm[i * 2 + ch] = Math.round(Math.max(-1, Math.min(1, a[i])) * 32766)
        }
      }
      window.blocks = new Uint8Array(pcm.buffer)
      return { size: pcm.byteLength, max, fades }
    },
    { mix, rate },
  )
  console.log('Audio', info)
  const raw = createWriteStream(out('sound.pcm'))
  for (let n = 0; n < info.size; n += 524288) {
    const part = await page.evaluate(n => {
      let str = ''
      for (let i = n; i < n + 524288 && i < blocks.length; i += 8192)
        str += String.fromCharCode(...blocks.subarray(i, i + 8192))
      return btoa(str)
    }, n)
    raw.write(Buffer.from(part, 'base64'))
  }
  raw.end()
  await once(raw, 'close')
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
}
