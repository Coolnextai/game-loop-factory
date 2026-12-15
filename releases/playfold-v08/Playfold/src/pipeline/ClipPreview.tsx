import { useEffect, useMemo, useRef, useState } from 'react'
import { Mic, AudioLines, Music2, Pause, Play, Sparkles, PersonStanding, Box, Image } from 'lucide-react'
import { type Design } from '../tide/design.ts'
import { type FileAsset, bytesOf, sourceOf, isAudio, slots } from '../tide/media.ts'
import { readClip, sailPose, type MotionClip, type ParticleClip } from '../tide/clips.ts'
import { fetchArt, type Atlas } from '../tide/art.ts'
import { drawActor, wakeTrail } from '../tide/animate.ts'
import { ship } from '../tide/voyagePaint.ts'
import { waveform } from '../tide/wave.ts'
import { sky } from '../bell/art.ts'
import './clipPreview.css'
export const mediaIcons = {
  scene: Image,
  prop: Box,
  motion: PersonStanding,
  fx: Sparkles,
  music: Music2,
  sfx: AudioLines,
  voice: Mic,
}

function subject(
  c: CanvasRenderingContext2D,
  a: Atlas,
  d: Design,
  t: number,
  m?: MotionClip,
  fx?: ParticleClip,
  boat = false,
) {
  const w = c.canvas.width,
    h = c.canvas.height
  const img = boat ? a.bellnight : a[sky(d.sky)]
  c.drawImage(img, 0, 0, w, h)
  c.fillStyle = boat ? '#0718357f' : '#06132e34'
  c.fillRect(0, 0, w, h)
  if (boat) {
    const step = 45,
      turn = Math.floor(t / step)
    const route = [1, 0, 1, 2, 1, 2, 1, 0]
    for (let side = 0; side < 2; side++) {
      const hue = side ? '#64ffe9' : '#ffdb83'
      const center = side ? 450 : 150
      for (let i = -1; i <= 1; i++) {
        c.strokeStyle = hue + '43'
        c.lineWidth = 2
        c.beginPath()
        c.moveTo(center + 88 * i, 0)
        c.lineTo(center + 88 * i, h)
        c.stroke()
      }
      const offset = side && d.voyage?.motion === 'delay' ? 7 : 0
      const lane = (i: number) =>
        route[(i + offset) % route.length] * (d.voyage?.motion === 'mirror' && side ? -1 : 1) +
        (d.voyage?.motion === 'mirror' && side ? 2 : 0)
      const from = lane(turn) - 1,
        delta = lane(turn + 1) - 1 - from
      const sample = sailPose(m, t, t % step, delta)
      const x = center + (from + sample.progress * delta) * 88
      const y = 125 + sample.bob + Math.cos((t / step) * Math.PI * 2) * 8
      if (fx) wakeTrail(c, fx, x, y, sample.tilt, t, sample.progress < 1)
      ship(c, x, y, hue, false, sample.tilt)
    }
    return
  }
  const f = t % 150
  const u = Math.min(1, Math.max(0, (f - 35) / 49))
  const air = u > 0 && u < 1
  const lift = air ? 4 * 94 * u * (1 - u) : 0
  const vy = (u - 0.5) * 26
  const running = f <= 35 || (f >= 84 && f < 112)
  const cast = f >= 112 && f < 126 ? 126 - f : 0
  const frame = cast ? 5 : running ? Math.floor(t / 4) % 6 : air ? (vy < 1 ? 2 : 3) : 0
  const floor = h - 33
  c.save()
  c.translate(w * 0.525, floor)
  c.fillStyle = '#0d1c3e55'
  c.beginPath()
  c.ellipse(0, 4, 43 - lift * 0.21, 7, 0, 0, 6.3)
  c.fill()
  c.translate(0, -lift)
  c.scale(1.23, 1.23)
  drawActor(
    c,
    a,
    d.hero,
    false,
    { t, frame, running, cast, face: 1, vy: air ? vy : undefined, landed: f >= 84 ? f - 84 : Infinity },
    m,
    fx,
  )
  c.restore()
}
export function AnimationClip({
  d,
  motion,
  effect,
  kind,
  stop = false,
}: {
  d: Design
  motion?: FileAsset
  effect?: FileAsset
  kind: 'motion' | 'fx'
  stop?: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [boat, showBoat] = useState(!!d.voyage)
  const clock = useRef(0)
  const [run, toggle] = useState(() => !matchMedia('(prefers-reduced-motion:reduce)').matches)
  const [fault, fail] = useState(false)
  const m = useMemo(() => motion && readClip('motion', bytesOf(motion.data)), [motion])
  const fx = useMemo(() => effect && readClip('fx', bytesOf(effect.data)), [effect])
  useEffect(() => {
    let off = false,
      id = 0
    fetchArt()
      .then(a => {
        const c = ref.current?.getContext('2d')
        if (off || !c) return
        let before = performance.now()
        function render(now: number) {
          if (off) return
          if (!stop && run) clock.current += Math.min(60, now - before) * 0.06
          before = now
          subject(c!, a, d, Math.floor(clock.current), m, fx, boat)
          if (!stop && run) id = requestAnimationFrame(render)
        }
        render(before)
      })
      .catch(() => {
        if (!off) fail(true)
      })
    return () => {
      off = true
      cancelAnimationFrame(id)
    }
  }, [run, boat, d.hero, d.sky, d.voyage?.motion, m, fx, stop])
  if (fault) return <span role="alert">预览资源未就绪，请重新载入。</span>
  return (
    <div className="qc-sample">
      <canvas
        ref={ref}
        width={600}
        height={320}
        aria-label={(boat ? '双船' : '角色') + slots[kind] + '预览'}
      />
      <button
        className="qc-play"
        aria-label={(run ? '暂停' : '播放') + slots[kind] + '预览'}
        onClick={() => toggle(!run)}
      >
        {run ? <Pause /> : <Play />}
      </button>
      <button
        className="qc-actor"
        title="切换预览主体"
        aria-label={'改看' + (boat ? '角色' : '双船') + '预览'}
        onClick={() => showBoat(!boat)}
      >
        {boat ? '看角色' : '看双船'}
      </button>
    </div>
  )
}
const stamp = (n: number) => Math.floor(n / 60) + ':' + String(Math.floor(n) % 60).padStart(2, '0')
export function AudioClip({ file, stop = false }: { file: FileAsset; stop?: boolean }) {
  const ref = useRef<HTMLAudioElement>(null)
  const [at, set] = useState(0),
    [playing, toggle] = useState(false),
    [issue, fail] = useState(false)
  const data = useMemo(
    () => (isAudio(file.kind) ? waveform(bytesOf(file.data), file.kind, 62) : null),
    [file],
  )
  const src = useMemo(() => sourceOf(file), [file])
  useEffect(() => {
    const audio = ref.current
    set(0)
    toggle(false)
    fail(false)
    const sleep = () => {
      if (document.hidden) audio?.pause()
    }
    document.addEventListener('visibilitychange', sleep)
    return () => {
      document.removeEventListener('visibilitychange', sleep)
      audio?.pause()
    }
  }, [src])
  useEffect(() => {
    if (stop) ref.current?.pause()
  }, [stop])
  if (!data) return null
  const { bins, duration } = data
  const name = slots[file.kind]
  return (
    <div className="qc-audio">
      <audio
        ref={ref}
        src={src}
        loop={file.kind === 'music'}
        preload="auto"
        onTimeUpdate={e => set(e.currentTarget.currentTime)}
        onPause={() => toggle(false)}
        onPlay={() => toggle(true)}
        onEnded={() => set(0)}
      />
      <button
        type="button"
        aria-label={playing ? '暂停' + name : '试听' + name}
        disabled={stop}
        onClick={() => {
          const audio = ref.current
          if (!audio) return
          if (!audio.paused) audio.pause()
          else void audio.play().catch(() => fail(true))
        }}
      >
        {playing ? <Pause /> : <Play />}
      </button>
      <div className="qc-track">
        <div aria-hidden className="qc-wave">
          {bins.map((n, i) => (
            <i
              key={i}
              style={{ height: Math.max(n * 100, 4) + '%' }}
              data-on={i / bins.length < at / duration || undefined}
            />
          ))}
        </div>
        <input
          type="range"
          aria-label={name + '进度'}
          min={0}
          max={duration}
          step=".01"
          value={at}
          onChange={e => {
            if (ref.current) ref.current.currentTime = +e.target.value
            set(+e.target.value)
          }}
        />
        <span>{issue ? '暂时无法播放' : duration < 2 ? at.toFixed(2) + ' s' : stamp(at)}</span>
        <span>{duration < 2 ? duration.toFixed(2) + ' s' : stamp(duration)}</span>
      </div>
    </div>
  )
}
