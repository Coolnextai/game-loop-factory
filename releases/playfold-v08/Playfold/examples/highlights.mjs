// Capture real, seeded in-engine controls. Only the time source, inputs and
// audio scheduler are replaced. No added VFX or third-party footage.
import { chromium } from 'playwright'
import { createWriteStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { once } from 'node:events'
import { spawn, execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { trial } from '../fleet/src/duelPilot.ts'
import bank from '../fleet/assets/radio.json' with { type: 'json' }
import { runStats } from '../fleet/src/duelBench.ts'

const env = process.env,
  dir = resolve(env.TAKES || 'dist/highlights'),
  out = k => join(dir, k)
const ff = env.FFMPEG || 'ffmpeg'
mkdirSync(dir, { recursive: true })
const mode = process.argv[2] || 'stills',
  video = mode === 'render'
const fps = Number(env.FPS) || 60
const width = env.DRAFT ? 720 : 1080,
  height = width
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
    env.FILE
      ? pathToFileURL(resolve(env.FILE)).href
      : new URL('../fleet/dist/lab.html', import.meta.url).href,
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
    const alt = trial(spec, 'cut', 29).s
    const tapes = [intro.record, play.record, alt.record]
    await run(
      async ({ tapes, bank, fps }) => {
        const a = window.sim,
          w = a.watch
        await a.ready
        a.lock = true
        a.quality = '2'
        a.resize()
        if (a.map) throw Error('WebGL 2 required')
        const style = document.createElement('style')
        style.textContent =
          '*{transition:none!important;animation:none!important} #dView,#dTools,#dFilm button,#dPanel{visibility:hidden} #duel #dFilm{bottom:auto;top:5.5%;left:5.55%;font-size:clamp(12px,2.09vw,25px);font-weight:570;text-shadow:0 2px 4px #040510} #duel #dSub{font-size:2.43vw;font-weight:550;bottom:5.75%;max-width:92%;letter-spacing:.04em;line-height:1.4} #duel #dSub b{font-size:.76em}'
        document.head.append(style)
        const fade = document.createElement('div')
        fade.style.cssText =
          'position:fixed;inset:0;z-index:99999;pointer-events:none;background:#00040a;opacity:0'
        document.body.append(fade)
        let frame = 0,
          time = 0,
          shot = '归航号',
          i = 0,
          beat = -1
        const voices = ['通信席', '舰长', '通信席', '观测席', '通信席', '舰长']
        const mix = (window.mix = {
          fps,
          marks: [[0, shot]],
          cues: [],
          music: [],
          radio: [
            [0.19, 'h8back'],
            [3.25, 'h8window'],
            [8.11, 'h8range'],
            [10.31, 'h8eyes'],
            [13.44, 'h8all'],
            [17.31, 'h8alone'],
          ],
        })
        Object.assign(a.audio, {
          enabled: false,
          start() {},
          cue(k, g = -1, n = 0) {
            mix.cues.push([time, k, g, n])
          },
          speak() {},
          update(t, n) {
            const b = Math.floor(t / 0.48)
            if (beat !== b) mix.music.push([time, b, n])
            beat = b
          },
        })
        const n = w.nodes,
          dt = 1 / fps
        w.start()
        w.act('inspect')
        n.Film.hidden = false
        n.Film.children[0].textContent = '联合舰队　/　归航号'
        window.nextFrame = render => {
          time = frame / fps
          if (i === 0) {
            w.angle = -0.75 + time * 0.211
            w.pitch = 0.53 + 0.081 * Math.cos(time * 1.1)
            w.zoom = 0.847 + time * 0.079
          }
          w.tick(dt, dt)
          if (i === 0 ? time >= 3.4 : !w.replay) {
            if (i < tapes.length) {
              if (w.inspect) w.act('back')
              w.playTape(tapes[i++], true)
              if (!w.clip) throw Error('missing clip')
              shot = w.clip.label
              mix.marks.push([frame, shot])
              beat = -1
              n.Film.children[0].textContent = '0' + i + '　/　' + shot
            }
          }
          const z = mix.radio.findLastIndex(x => x[0] <= time)
          const idx = z >= 0 ? mix.radio[z][1] : null
          n.Sub.hidden = z < 0 || time - mix.radio[z][0] > bank[idx][2]
          if (!n.Sub.hidden) {
            n.Sub.children[0].textContent = voices[z]
            n.Sub.children[1].textContent = bank[idx][1]
          }
          fade.style.opacity = String(Math.max(0, 1 - time * 4, Math.min(1, (time - 19.45) / 0.78)))
          const fin = i === 3 && !w.replay
          if (render) a.render(0)
          frame++
          if (fin) {
            mix.frames = frame
            mix.seconds = frame / fps
            mix.tapeOK = mix.marks.length === 4
          }
          return { shot, time, fin }
        }
        await document.fonts.ready
      },
      { tapes, bank, fps },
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
    writeFileSync(out('edit.json'), JSON.stringify({ ...mix, tapes }, null, 2))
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
    'title=归航号 · 操舰高光　Playfold V08',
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
      s.chord(1, 0.04, 0.83, 6.3)
      s.cue('sweep', 0, 0, 0.07)
      s.bell(69, 0.05, 3.1)
      s.strings([40, 47, 52, 59], 11.4, 0.051, 7.8)
      s.bell(79, 0.048, 16.84)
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
