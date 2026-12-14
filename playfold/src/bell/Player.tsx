import {
  useEffect,
  useState,
  useRef,
  useReducer,
  useLayoutEffect,
  type ReactNode,
  type PointerEvent as PE,
} from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  AudioLines,
  Check,
  ChevronRight,
  Clapperboard,
  Compass,
  Expand,
  Minimize,
  Gamepad2,
  FastForward,
  Hand,
  Map as MapIcon,
  Volume2,
  VolumeX,
  Play,
  Pause,
  RotateCcw,
  Sparkles,
  Wind,
  Shield,
  Box,
  Image as ImageIcon,
  X,
  Keyboard,
  Music2,
  ChevronsRight,
  Waves,
  Feather,
} from 'lucide-react'
import { type Spec, signature, choices, playStyle, areaNames, area, birds } from './rules.ts'
import {
  type Game,
  start,
  practice,
  clock,
  tick,
  hp,
  birdCount,
  fullMelody,
  guidance,
  LEFT,
  RIGHT,
  JUMP,
  DOWN,
  DASH,
  CAST,
  ONE,
  TWO,
  STILL,
  RETRY,
} from './game.ts'
import { type Session, type Feedback, maxInputFrames, saveTake, verifyTake, unpack } from './session.ts'
import { pilot, replay, witness } from './pilot.ts'
import { type Art, asset, loadArt, portrait, sky } from './art.ts'
import { draw } from './paint.ts'
import { incident, beforeIssue, errors, placeName, type Incident, type StartingPoint } from './incident.ts'
import { type TaskKey, type Leg, recordLeg, finished, readyForFeedback, pairLimit } from './pair.ts'
import { Chimes } from './sound.ts'
import './player.css'

export function Still({
  spec,
  stage = 0,
  box = false,
  time = 0,
  guide = false,
  hud = false,
  live = false,
  seed = 7,
  frame,
  label = '实机画面',
  route = 'garden',
}: {
  spec: Spec
  stage?: number
  box?: boolean
  time?: number
  guide?: boolean
  hud?: boolean
  live?: boolean
  seed?: number
  frame?: Game
  label?: string
  route?: Game['route']
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [fault, setFault] = useState(false)
  useLayoutEffect(() => {
    let gone = false,
      id = 0
    const canvas = ref.current
    if (!canvas) return
    const c = canvas.getContext('2d', { alpha: false })
    if (!c) {
      setFault(true)
      return
    }
    if (fault) setFault(false)
    const w = Math.min(1280, Math.max(640, Math.round(canvas.clientWidth * (window.devicePixelRatio || 1))))
    if (canvas.width !== w) {
      canvas.width = w
      canvas.height = Math.round((w * 9) / 16)
    }
    void loadArt()
      .then(a => {
        if (gone) return
        const g = frame || practice(spec, stage, route, seed)
        const next = pilot()
        if (!frame) for (let i = 0; i < time; i++) tick(g, next(g))
        let last = 0
        function paint(now: number) {
          if (gone) return
          if (!last || now - last > 33) {
            draw(c!, g, a, { box, hud, guide, time: live ? g.t + now * 0.06 : g.t })
            last = now
          }
          if (live && !matchMedia('(prefers-reduced-motion: reduce)').matches)
            id = requestAnimationFrame(paint)
        }
        paint(0)
      })
      .catch((e: unknown) => {
        if (!gone) {
          console.error('实机画面加载失败', label, e)
          setFault(true)
        }
      })
    return () => {
      gone = true
      cancelAnimationFrame(id)
    }
  }, [signature(spec), box, time, live, hud, guide, stage, seed, frame, route])
  return (
    <>
      <canvas
        ref={ref}
        hidden={fault}
        role="img"
        className="be-still"
        aria-label={label}
        width={768}
        height={432}
      />
      {fault && <span className="be-fault">画面加载失败</span>}
    </>
  )
}
type Layer = 'title' | 'ready' | 'play' | 'pause' | 'map' | 'controls'
type Data = {
  spec: Spec
  title: string
  stage?: number
  seed?: number
  box?: boolean
  practice?: boolean
  route?: Game['route']
  onBack?: () => void
  onTake?: (value: Session) => void
  from?: { seed: number; trace: number[]; hard?: boolean; assisted?: boolean }
  demo?: boolean
  autoStart?: boolean
  onReview?: () => void
  study?: { scope: TaskKey; done: (leg?: Leg) => void }
}
const keys: Record<string, number> = {
  KeyA: LEFT,
  KeyD: RIGHT,
  ArrowLeft: LEFT,
  ArrowRight: RIGHT,
  ArrowUp: JUMP,
  Space: JUMP,
  KeyW: JUMP,
  ArrowDown: DOWN,
  KeyS: DOWN,
  KeyJ: DASH,
  ShiftLeft: DASH,
  ShiftRight: DASH,
  KeyK: CAST,
  KeyE: CAST,
  KeyL: STILL,
  Digit1: ONE,
  Digit2: TWO,
  KeyR: RETRY,
}
const touchSteer = [
  [LEFT, '左', ArrowLeft],
  [DOWN, '下落', ArrowDown],
  [RIGHT, '右', ArrowRight],
] as const
const touchActions = [
  [STILL, '静潮', Waves],
  [JUMP, '跳跃', ArrowUp],
  [DASH, '留影', ChevronsRight],
  [CAST, '拨弦', AudioLines],
] as const
const words: Record<Feedback, string> = { again: '还想再玩', stuck: '卡住了', flat: '太简单了' }
function readResume(s: Spec): Session | undefined {
  try {
    const a = JSON.parse(localStorage.getItem('bell.resume.' + signature(s)) || 'null') as Session | null
    if (!a || signature(a.spec) !== signature(s) || a.result.won || !verifyTake(a)) return
    return a
  } catch {
    return
  }
}
function readBest(s: Spec, hard: boolean) {
  try {
    return Math.max(0, Number(localStorage.getItem('bell.best.' + signature(s) + '.' + hard)) || 0)
  } catch {
    return 0
  }
}
function createRuntime(data: Data) {
  const spec = data.spec,
    trace = data.from?.trace.slice() || []
  const g = data.from
    ? replay(spec, data.from.seed, trace, trace.length, data.from.hard)
    : practice(spec, data.stage || 0, data.route || 'garden', data.seed ?? 7)
  const entry: StartingPoint = {
    spec,
    stage: data.from ? 0 : g.stage,
    route: data.from ? 'garden' : g.route,
    seed: g.seed,
    hard: g.hard,
  }
  return {
    g,
    trace,
    ended: false,
    startFrame: trace.length,
    entry,
    repeating: undefined as Incident | undefined,
    art: null as Art | null,
    box: !!data.box,
    guide: false,
    muted: true,
    auto: !!data.demo,
    birdsDemo: false,
    bot: pilot(),
    sound: new Chimes(),
    keys: new Map<string, number>(),
    taps: 0,
    assisted: !!(data.demo || data.stage || data.from || data.practice),
    fromPractice: !!(data.stage || data.practice),
    layer: (data.autoStart || data.demo ? 'play' : !data.onBack ? 'title' : 'ready') as Layer,
    priorHelp: 'play' as Layer,
    feedback: undefined as Feedback | undefined,
    session: crypto.randomUUID(),
    savedFrame: -1,
    checkpoint: -1,
    speed: 1,
    viewUpdate: 0,
    full: false,
    fullFake: false,
    forceTouch: false,
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    resume: data.onBack ? undefined : readResume(spec),
    best: readBest(spec, g.hard),
    alive: true,
    softError: '',
  }
}
function frameHints(g: Game) {
  return [
    g.phase,
    g.stage,
    g.step,
    g.still > 0,
    g.harmony >= 2,
    g.cool > 0,
    !!g.echo,
    g.fire,
    g.harmony,
  ].join('/')
}
export function Player(props: Data) {
  const [r] = useState(() => createRuntime(props))
  const [loading, load] = useState(true),
    [fault, error] = useState('')
  const [, update] = useReducer((n: number) => n + 1, 0)
  const shell = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    ctx = useRef<CanvasRenderingContext2D | null>(null)
  const latest = useRef(props)
  latest.current = props
  function redraw() {
    if (ctx.current && r.art) {
      draw(ctx.current, r.g, r.art, {
        box: r.box,
        guide: r.guide,
        hud: r.layer !== 'title',
        quiet: r.reduced,
      })
      const el = ctx.current.canvas
      el.dataset.frame = String(r.g.t)
      el.dataset.stage = String(r.g.stage)
      el.dataset.step = String(r.g.step)
      el.dataset.input = String(r.g.input)
      el.dataset.phase = r.g.phase
      el.dataset.box = String(r.box)
    }
  }
  function refresh() {
    redraw()
    update()
  }
  function clear() {
    r.keys.clear()
    r.taps = 0
  }
  function audio() {
    if (!r.muted && r.layer === 'play' && !document.hidden) {
      if (!r.sound.start()) r.muted = true
    } else r.sound.mute()
  }
  function screen(layer: Layer) {
    clear()
    r.layer = layer
    r.viewUpdate++
    audio()
    refresh()
  }
  function toggle() {
    if (r.g.phase !== 'play') return
    if (r.layer === 'play') {
      checkpoint()
      screen('pause')
    } else if (r.layer === 'ready' || r.layer === 'pause') screen('play')
    else if (r.layer === 'title') startMode()
  }
  function startMode(demo = false) {
    r.auto = demo
    r.assisted ||= demo
    if (!props.onBack || props.study) r.muted = false
    screen('play')
  }
  function help(which: 'controls' | 'map') {
    r.priorHelp = r.layer
    screen(which)
  }
  function submit(rating?: Feedback) {
    if (props.study) return
    if (rating) r.feedback = rating
    if (
      r.fromPractice ||
      r.auto ||
      r.trace.length <= r.startFrame ||
      r.g.t !== r.trace.length ||
      r.g.t > maxInputFrames
    )
      return
    if (r.savedFrame === r.g.t && !rating) return
    if (rating || r.g.t >= 90 || r.g.phase === 'won' || r.g.phase === 'fallen') {
      latest.current.onTake?.({ ...saveTake(r.g, r.trace, r.assisted, r.feedback), session: r.session })
      r.savedFrame = r.g.t
    }
  }
  function checkpoint() {
    if (
      props.onBack ||
      r.fromPractice ||
      r.auto ||
      r.g.t > maxInputFrames ||
      r.trace.length < 2 ||
      r.g.t !== r.trace.length
    )
      return
    try {
      const key = 'bell.resume.' + signature(props.spec)
      if (r.g.phase === 'won') {
        r.resume = undefined
        localStorage.removeItem(key)
      } else {
        const take = saveTake(r.g, r.trace, r.assisted)
        r.resume = take
        localStorage.setItem(key, JSON.stringify(take))
      }
      r.checkpoint = r.g.stage
    } catch {
      r.softError = '本机存储不可用，本次进度只保留在当前页面。'
    }
  }
  function completeLeg() {
    if (!props.study || r.ended) return
    r.ended = true
    clear()
    r.sound.mute()
    if (document.fullscreenElement === shell.current) void document.exitFullscreen().catch(() => {})
    props.study.done(recordLeg(r.g, props.study.scope, r.trace))
  }
  function leave(review = false) {
    if (props.study) {
      if (r.layer === 'play') {
        screen('pause')
        return
      }
      completeLeg()
      return
    }
    clear()
    submit()
    checkpoint()
    r.sound.mute()
    if (props.onBack) {
      if (document.fullscreenElement === shell.current) void document.exitFullscreen().catch(() => {})
      if (review && props.onReview) props.onReview()
      else props.onBack()
    } else {
      r.g = start(props.spec, 7)
      r.auto = false
      r.birdsDemo = false
      r.bot = pilot()
      r.fromPractice = false
      r.trace = []
      r.guide = false
      r.assisted = false
      r.entry = { spec: props.spec, stage: 0, route: 'garden', seed: 7, hard: false }
      r.repeating = undefined
      r.startFrame = 0
      r.feedback = undefined
      r.savedFrame = -1
      r.speed = 1
      screen('title')
    }
  }
  function restart(stage = 0, hard = false, seed = 7, training = false, route: Game['route'] = 'garden') {
    if (r.layer !== 'title') submit()
    r.g = practice(props.spec, stage, route, seed, hard)
    r.entry = { spec: props.spec, stage, route, seed, hard }
    r.repeating = undefined
    r.trace = []
    r.startFrame = 0
    r.bot = pilot()
    r.auto = false
    r.birdsDemo = false
    r.assisted = training || stage > 0
    r.fromPractice = training || stage > 0
    r.guide = false
    r.session = crypto.randomUUID()
    r.feedback = undefined
    r.savedFrame = -1
    r.checkpoint = -1
    r.speed = 1
    r.best = readBest(props.spec, hard)
    screen('play')
  }
  function birdDemo() {
    const proof = witness(props.spec, undefined, true)
    if (!proof) {
      r.softError = '这套规则还没有找到六只纸鸟的完整路线。'
      update()
      return
    }
    restart(0, false, proof.seed)
    r.birdsDemo = true
    r.bot = pilot('pilgrim')
    r.softError = ''
    startMode(true)
  }
  function resumeFile() {
    if (!r.resume) return
    r.trace = unpack(r.resume.inputs)
    r.startFrame = r.trace.length
    r.assisted = r.resume.assisted
    r.g = replay(props.spec, r.resume.seed, r.trace, r.trace.length, r.resume.hard)
    r.entry = { spec: props.spec, stage: 0, route: 'garden', seed: r.g.seed, hard: r.g.hard }
    r.repeating = undefined
    r.best = readBest(props.spec, r.g.hard)
    r.muted = false
    r.savedFrame = -1
    r.fromPractice = false
    screen('play')
  }
  function retryMoment(at: Incident) {
    try {
      const prior = beforeIssue(r.entry, r.trace, at)
      submit()
      r.trace = r.trace.slice(0, at.from)
      r.startFrame = r.trace.length
      r.g = prior
      r.auto = false
      r.guide = true
      r.assisted = true
      r.speed = 1
      r.session = crypto.randomUUID()
      r.feedback = undefined
      r.savedFrame = -1
      r.repeating = at
      r.sound.last = -1
      r.softError = ''
      screen('ready')
    } catch (err) {
      r.softError = err instanceof Error ? err.message : '请从本段起点重试。'
      update()
    }
  }
  function record(input: number) {
    const g = r.g,
      before = g.phase
    if (r.trace.length < maxInputFrames) r.trace.push(input)
    tick(g, input)
    if (r.repeating && (g.stage !== r.repeating.stage || g.step !== r.repeating.line)) {
      r.repeating = undefined
      r.guide = false
    }
    if (r.sound.active) r.sound.step(g)
    if (props.study && finished(g, props.study.scope)) {
      completeLeg()
      return
    }
    if (g.phase !== before) {
      clear()
      if (g.phase === 'won') {
        if (!r.fromPractice && !r.auto && !r.assisted && g.score > r.best) {
          r.best = g.score
          try {
            localStorage.setItem('bell.best.' + signature(props.spec) + '.' + g.hard, String(g.score))
          } catch {}
        }
        if (!r.auto) submit()
      }
      if (g.phase === 'fallen' && !r.auto) submit()
    }
    if (g.stage !== r.checkpoint || g.phase !== before) checkpoint()
  }
  function choose(value: number) {
    if (r.auto) takeControl()
    r.keys.clear()
    if (r.g.input & value) record(0)
    record(value)
    screen('play')
  }
  function takeControl() {
    r.startFrame = r.trace.length
    r.auto = false
    r.assisted = true
    r.speed = 1
    screen('play')
  }
  function press(id: string, value: number) {
    if (!r.art) return
    if (r.layer === 'title') {
      if (value === JUMP) startMode()
      return
    }
    if (r.layer === 'ready') startMode()
    if (r.layer !== 'play') return
    if (r.auto) takeControl()
    if (r.g.phase === 'fallen' && value === RETRY) {
      choose(RETRY)
      return
    }
    if ((r.g.phase === 'gift' || r.g.phase === 'route') && (value === ONE || value === TWO)) {
      choose(value)
      return
    }
    if (r.g.phase !== 'play') return
    r.keys.set(id, value)
    r.taps |= value
  }
  function guide() {
    r.guide = !r.guide
    r.assisted ||= r.guide
    refresh()
  }
  function toggleBox() {
    r.box = !r.box
    refresh()
  }
  function mute() {
    r.muted = !r.muted
    if (!r.muted && r.layer !== 'play') {
      r.sound.start()
      r.sound.cue('bird')
    } else audio()
    refresh()
  }
  function toggleFull() {
    const node = shell.current
    if (!node) return
    const fallback = () => {
      r.fullFake = !r.fullFake
      update()
    }
    if (r.fullFake) return fallback()
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    else if (node.requestFullscreen) void node.requestFullscreen().catch(fallback)
    else fallback()
  }
  function key(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing || !r.art) return
    if (e.code === 'Tab') return
    if (
      (e.code === 'Space' || e.code === 'Enter') &&
      e.target instanceof HTMLButtonElement &&
      e.target.matches(':focus-visible') &&
      r.layer !== 'play'
    )
      return
    if (e.repeat) {
      if (keys[e.code]) e.preventDefault()
      return
    }
    if (e.code === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (r.fullFake) {
        r.fullFake = false
        update()
      } else if (r.layer === 'controls' || r.layer === 'map') screen(r.priorHelp)
      else if (r.layer === 'ready' || r.layer === 'pause' || r.layer === 'title' || r.g.phase !== 'play')
        leave()
      else if (r.layer === 'play') toggle()
      return
    }
    const val = keys[e.code]
    if (val) {
      e.preventDefault()
      press(e.code, val)
      return
    }
    if (e.code === 'Enter' && r.g.phase === 'fallen' && r.layer === 'play') {
      choose(RETRY)
      return
    }
    if (['KeyP', 'Enter'].includes(e.code)) toggle()
    if (e.code === 'KeyG' && r.layer !== 'title' && !props.study) guide()
    if (e.code === 'KeyB' && !props.study) toggleBox()
    if (e.code === 'KeyM') mute()
  }

  useEffect(() => {
    const s = shell.current!,
      old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    r.alive = true
    s.focus({ preventScroll: true })
    const c = canvas.current!.getContext('2d', { alpha: false })
    ctx.current = c
    void loadArt()
      .then(a => {
        if (!r.alive) return
        if (!c) return error('设备无法初始化画布')
        r.art = a
        load(false)
        redraw()
      })
      .catch(e => {
        if (r.alive) error(e.message)
      })
    let last = 0,
      id = 0,
      carry = 0,
      view = r.viewUpdate
    function frame(now: number) {
      if (!r.alive) return
      const ms = last === 0 || view !== r.viewUpdate ? 0 : Math.min(120, now - last)
      last = now
      view = r.viewUpdate
      if (
        r.art &&
        !document.hidden &&
        r.layer === 'play' &&
        (r.g.phase === 'play' || (r.auto && r.g.phase !== 'won'))
      ) {
        carry += ms * r.speed
        const old = frameHints(r.g)
        let changed = false
        while (carry >= 1000 / 60) {
          carry -= 1000 / 60
          let input = r.taps
          r.taps = 0
          for (const v of r.keys.values()) input |= v
          if (r.auto) input = r.bot(r.g)
          record(input)
          if (r.ended) return
          changed = true
          if (r.g.phase !== 'play' && (!r.auto || String(r.g.phase) === 'won')) {
            carry = 0
            break
          }
          if (r.auto && (r.g.t > 11900 || (r.g.phase === 'fallen' && r.g.retries >= 2))) {
            r.auto = false
            r.assisted = true
            screen('pause')
            break
          }
        }
        if (changed) {
          redraw()
          if (old !== frameHints(r.g) || r.g.t % 12 === 0) update()
        }
      } else carry = 0
      id = requestAnimationFrame(frame)
    }
    const up = (e: KeyboardEvent) => r.keys.delete(e.code)
    const pause = () => {
      clear()
      checkpoint()
      if (r.layer === 'play' && r.g.phase === 'play') screen('pause')
      r.sound.mute()
    }
    const vis = () => {
      if (document.hidden) pause()
    }
    const fs = () => {
      r.full = !!document.fullscreenElement
      update()
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('keyup', up, true)
    window.addEventListener('blur', pause)
    window.addEventListener('pagehide', pause)
    document.addEventListener('visibilitychange', vis)
    document.addEventListener('fullscreenchange', fs)
    id = requestAnimationFrame(frame)
    return () => {
      r.alive = false
      cancelAnimationFrame(id)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('keyup', up, true)
      window.removeEventListener('blur', pause)
      window.removeEventListener('pagehide', pause)
      document.removeEventListener('visibilitychange', vis)
      document.removeEventListener('fullscreenchange', fs)
      r.sound.dispose()
      document.body.style.overflow = old
    }
  }, [])
  const { g } = r
  const touch = (e: PE<HTMLButtonElement>, key: number) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    press('p' + e.pointerId, key)
  }
  const release = (e: PE<HTMLButtonElement>) => {
    r.keys.delete('p' + e.pointerId)
  }
  const touchButton = ([val, n, Icon]: (typeof touchActions)[number] | (typeof touchSteer)[number]) => (
    <button
      key={val}
      type="button"
      className={'be-touch key-' + val}
      aria-label={n}
      data-key={val}
      onPointerDown={e => touch(e, val)}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onClick={e => {
        if (e.detail === 0) {
          press('click', val)
          r.keys.delete('click')
        }
      }}
      disabled={val === STILL && (g.harmony < 2 || g.still > 0)}
    >
      <Icon />
      {val > RIGHT && val !== DOWN ? <span>{val === DASH && g.echo ? '回身' : n}</span> : null}
    </button>
  )
  const icon = (label: string, child: ReactNode, action: () => void, on?: boolean, extra = '') => (
    <button title={label} aria-label={label} aria-pressed={on} onClick={action} className={'be-ico ' + extra}>
      {child}
    </button>
  )
  const showLesson = r.layer === 'controls'
  const showMap = r.layer === 'map'
  const result = g.phase === 'won' || g.phase === 'fallen'
  const viewer = r.auto || r.fromPractice || r.assisted
  const slip =
    (r.layer === 'pause' || (r.layer === 'play' && g.phase === 'fallen')) && !r.auto && g.t === r.trace.length
      ? incident(g)
      : undefined
  const repeat = slip && (
    <div className="be-repeat">
      <b>
        {placeName(g.spec, slip)} · {errors[slip.kind][0]}
      </b>
      <p>{errors[slip.kind][1]}</p>
      <button onClick={() => retryMoment(slip)}>
        <RotateCcw />
        从失误前重练 <small>辅助局 · {clock(slip.from)}</small>
      </button>
    </div>
  )
  const rate = props.onTake && !viewer && r.trace.length > 0 && r.trace.length === g.t && (
    <div className="be-rating">
      {(Object.keys(words) as Feedback[]).map(k => (
        <button
          key={k}
          aria-pressed={r.feedback === k}
          onClick={() => {
            submit(k)
            update()
          }}
        >
          {r.feedback === k && <Check size={14} />}
          {words[k]}
        </button>
      ))}
    </div>
  )
  const state = r.layer === 'play' && g.phase === 'play'
  const closeTitle = props.study ? '结束本轮' : props.onBack ? '回到创作台' : '回到标题'
  const touchHint = guidance(g)
    .replace(/按 J 回身/g, '点回身')
    .replace(/按 J 留影/g, '点留影')
    .replace(/按 J 向前/g, '点留影向前')
    .replace(/按 J/g, g.echo ? '点回身' : '点留影')
    .replace(/按空格/g, '点跳跃')
    .replace(/按 K 拨弦/g, '点拨弦')
    .replaceAll('K ', '拨弦')
    .replaceAll('J ', '回身')
  const enableStart = r.layer === 'ready' || state
  return (
    <div
      className={
        'be-player' +
        (r.full || r.fullFake ? ' be-full' : '') +
        (r.forceTouch ? ' be-soft' : '') +
        (r.layer === 'title' ? ' be-cover' : '')
      }
      ref={shell}
      tabIndex={-1}
      data-layer={r.layer}
      data-study={props.study?.scope}
      role={props.onBack ? 'dialog' : 'main'}
      aria-label={props.title + ' 试玩'}
      aria-modal={props.onBack ? true : undefined}
    >
      <header className="be-bar">
        <div>
          {icon(closeTitle, <ArrowLeft />, () => leave())}
          <strong>{props.title}</strong>
          {props.study ? (
            <span>{Math.max(0, Math.ceil((pairLimit - g.t) / 60))} 秒</span>
          ) : r.fromPractice ? (
            <span>练习</span>
          ) : r.auto ? (
            <span>{r.birdsDemo ? '寻鸟演示' : '脚本演示'}</span>
          ) : r.assisted ? (
            <span>辅助试玩</span>
          ) : g.hard ? (
            <span>逆潮</span>
          ) : null}
        </div>
        {props.onBack && !props.study && (
          <div className="be-mode">
            <button
              aria-pressed={r.box}
              onClick={() => {
                if (!r.box) toggleBox()
              }}
            >
              <Box size={15} />
              白模
            </button>
            <button
              aria-pressed={!r.box}
              onClick={() => {
                if (r.box) toggleBox()
              }}
            >
              <ImageIcon size={15} />
              实机
            </button>
          </div>
        )}
        <div>
          {!props.study && icon('显示路线提示 G', <Compass />, guide, r.guide, 'be-route-btn')}
          {!props.study && icon('旅途地图', <MapIcon />, () => help('map'), undefined, 'be-map-btn')}
          {icon('操作说明', <Keyboard />, () => help('controls'))}
          {icon(r.muted ? '打开声音' : '静音', r.muted ? <VolumeX /> : <Volume2 />, mute)}
          {icon(
            r.full || r.fullFake ? '退出全屏' : '全屏',
            r.full || r.fullFake ? <Minimize /> : <Expand />,
            toggleFull,
          )}
          {icon(state ? '暂停 P' : '继续 P', state ? <Pause /> : <Play />, toggle, undefined, 'be-pause-btn')}
        </div>
      </header>
      <div className="be-center">
        {enableStart && (
          <div className="be-portrait-story">
            <b>
              0{g.stage + 1}　{g.zone.name}
            </b>
            <span>{g.zone.story}</span>
          </div>
        )}
        <div className="be-frame">
          <canvas
            width={1280}
            height={720}
            ref={canvas}
            aria-label={'渡铃实机 · ' + g.zone.name}
            onClick={() => {
              if (r.layer === 'ready') startMode()
            }}
          />
          {enableStart && r.auto && (
            <div className="be-take">
              <button
                onClick={() => {
                  r.speed = r.speed === 1 ? 1.5 : r.speed === 1.5 ? 2 : 1
                  update()
                }}
              >
                <FastForward />
                {r.speed}×
              </button>
              <button onClick={takeControl}>
                <Hand />
                接管操作
              </button>
            </div>
          )}
          {r.layer === 'ready' && !loading && (
            <button className="be-go" onClick={() => startMode()}>
              <Play fill="currentColor" />{' '}
              {r.repeating ? '重练这一组' : props.from ? '从这里接管' : '开始试玩'} <small>或直接按键</small>
            </button>
          )}
        </div>
        {enableStart && <div className="be-compact-hint">{touchHint}</div>}
        {enableStart && !r.auto && (
          <div className="be-touchpad">
            <div>{touchSteer.map(touchButton)}</div>
            <div>{touchActions.map(touchButton)}</div>
          </div>
        )}
        {enableStart && !props.study && (
          <div className="be-portrait-tools">
            <button onClick={() => help('map')}>
              <MapIcon />
              地图
            </button>
            <button onClick={guide} aria-pressed={r.guide}>
              <Compass />
              {r.guide ? '关闭提示' : '路线提示'}
            </button>
            {r.layer === 'ready' && !props.from && !r.fromPractice ? (
              <button onClick={() => startMode(true)}>
                <Clapperboard />
                看演示
              </button>
            ) : (
              <button onClick={() => choose(RETRY)}>
                <RotateCcw />
                重试本段
              </button>
            )}
          </div>
        )}
      </div>
      <footer className="be-bottom">
        <div>
          <kbd>A</kbd>
          <kbd>D</kbd> 移动
        </div>
        <div>
          <kbd>空格</kbd> 跳跃
        </div>
        <div>
          <kbd>J</kbd> 留影 / 回身
        </div>
        <div>
          <kbd>K</kbd> 拨弦
        </div>
        <div>
          <kbd>L</kbd> 静潮
        </div>
        {!props.study && (
          <button className="be-text" onClick={guide} aria-pressed={r.guide}>
            <Compass />
            {r.guide ? '关闭路线' : '显示路线'}
          </button>
        )}
        {enableStart && !props.study && !r.auto && !r.assisted && !g.t && (
          <button className="be-text" onClick={() => startMode(true)}>
            <Clapperboard />
            看演示
          </button>
        )}
        <button
          className="be-text be-touch-toggle"
          onClick={() => {
            r.forceTouch = !r.forceTouch
            update()
          }}
        >
          <Gamepad2 />
          触屏
        </button>
      </footer>
      {fault || loading ? (
        <div className="be-veil">
          <section className="be-sheet">
            <h2>{fault || '正在载入群岛…'}</h2>
            {fault && (
              <button className="be-main" onClick={() => (props.onBack ? leave() : location.reload())}>
                返回
              </button>
            )}
          </section>
        </div>
      ) : null}
      {!loading && r.layer === 'title' && (
        <div className="be-title">
          <div
            className="be-title-art"
            style={{ backgroundImage: 'url("' + asset(portrait(props.spec.actor)) + '")' }}
          />
          <div className="be-title-text">
            <span className="be-over">
              <Music2 />
              云海篇　/　01
            </span>
            <h1>{props.title}</h1>
            <p>
              留下回声，拨响风铃。
              <br />
              赶在云海沉睡以前，把歌送还给鲸。
            </p>
            {r.resume && (
              <button className="be-main" onClick={resumeFile}>
                <Play />
                继续 · {area(props.spec, r.resume.result.stage, r.resume.result.route).name}
              </button>
            )}
            <button
              className={r.resume ? 'be-secondary' : 'be-main'}
              onClick={() => {
                r.muted = false
                restart()
              }}
            >
              <Play fill="currentColor" />
              {r.resume ? '重新出发' : '启程'}
            </button>
            <div className="be-actions">
              <button className="be-text" onClick={() => help('controls')}>
                <Keyboard />
                玩法
              </button>
              <button className="be-text" onClick={() => startMode(true)}>
                <Clapperboard />
                看演示
              </button>
              <button className="be-text" onClick={() => help('map')}>
                <MapIcon />
                选段
              </button>
            </div>
          </div>
        </div>
      )}
      {!loading && r.layer !== 'title' && !enableStart && (
        <div className="be-veil">
          {showLesson ? (
            <section className="be-sheet be-lesson">
              <div className="be-sheet-head">
                <span>操 作 手 册</span>
                {icon('关闭操作说明', <X />, () => screen(r.priorHelp))}
              </div>
              <h2>让琴弦穿过整组风铃</h2>
              <p>{playStyle[g.spec.voice]}</p>
              <div className="be-instructions">
                <div>
                  <kbd>J</kbd>
                  <strong>留影</strong>
                  <span>站在风铃一侧，朝另一侧冲刺。分身停在原地约 {(g.spec.stay / 60).toFixed(1)} 秒。</span>
                </div>
                <div>
                  <kbd>A D</kbd>
                  <strong>拉弦</strong>
                  <span>移动、长按空格跳起或按 S 下落，让分身与你之间的线点亮全部风铃。</span>
                </div>
                <div>
                  <kbd>K</kbd>
                  <strong>拨弦</strong>
                  <span>金铃用 K，留在当前落点。遇到白铃时，看「下组参考」标记规划下一跳。</span>
                </div>
                <div>
                  <kbd>J</kbd>
                  <strong>回身</strong>
                  <span>蓝铃再按 J，带着短暂无敌回到起点。白铃允许任选，交替能多攒一格共鸣。</span>
                </div>
                <div>
                  <kbd>L</kbd>
                  <strong>静潮</strong>
                  <span>
                    消耗两格共鸣，让潮声和留影计时停住 1.5
                    秒。留满四格会自动清潮、回复心火。每段最多带走两格。
                  </span>
                </div>
                {g.spec.counter > 0 && (
                  <div>
                    <kbd>J / K</kbd>
                    <strong>借潮</strong>
                    <span>
                      红色预警转金的 {(g.spec.counter / 60).toFixed(2)}{' '}
                      秒内，成功收弦可消去这波潮声。额外获得一格共鸣和 300 分。
                    </span>
                  </div>
                )}
                <div>
                  <kbd>J / K</kbd>
                  <strong>鲸鸣</strong>
                  <span>
                    终章第 2 和第 4 组白铃会改写下一乐章。J 回身能固定两组铃，K 拨弦能让下一波预警晚 1
                    秒出现，铃仍会移动。
                  </span>
                </div>
                {!props.study && (
                  <div>
                    <kbd>G</kbd>
                    <strong>提示</strong>
                    <span>显示一种可能的起点和落点。冲刺穿潮，终章等光环合拍。开启后按辅助局统计。</span>
                  </div>
                )}
              </div>
              <div className="be-actions">
                <button className="be-main" onClick={() => screen(r.priorHelp)}>
                  <Check />
                  明白了
                </button>
                {!props.study && r.priorHelp !== 'title' && (
                  <button
                    className="be-text"
                    onClick={() => {
                      guide()
                      screen(r.priorHelp)
                    }}
                  >
                    <Compass />
                    {r.guide ? '关闭' : '打开'}路线
                  </button>
                )}
              </div>
            </section>
          ) : showMap ? (
            <section className="be-sheet be-map">
              <div className="be-sheet-head">
                <span>旅 途 地 图</span>
                {icon('关闭地图', <X />, () => screen(r.priorHelp))}
              </div>
              <h2>六段旅途 · {birdCount(g.finds)} 只纸鸟</h2>
              <p>
                触碰纸鸟，读回群岛的记忆。收集四只以上会听见另一段终曲。选段练习会离开当前试玩，不改动独立版的旅途存档。
              </p>
              {areaNames.map((_, i) => {
                const a = area(props.spec, i, g.route)
                const has = !!(g.finds & (1 << i))
                return (
                  <button
                    className="be-row"
                    key={i}
                    onClick={() => restart(i, false, g.seed, true, g.route)}
                    aria-current={g.stage === i ? 'step' : undefined}
                  >
                    <span>0{i + 1}</span>
                    <b>{a.name}</b>
                    <em>{has ? birds[i] : a.story}</em>
                    {has ? <Feather /> : <ChevronRight />}
                  </button>
                )
              })}
              <div className="be-actions">
                <button className="be-secondary" onClick={birdDemo}>
                  <Feather />
                  看六只纸鸟的路线
                </button>
                <button
                  className="be-text"
                  onClick={() => restart(2, false, 12, true, g.route === 'garden' ? 'canal' : 'garden')}
                >
                  <Compass />
                  练习{g.route === 'garden' ? '下行夜航' : '上行花庭'}
                </button>
              </div>
              {r.softError && <p>{r.softError}</p>}
            </section>
          ) : r.layer === 'pause' && props.study ? (
            <section className="be-sheet">
              <div className="be-sheet-head">
                <span>{props.title}</span>
                <span>{clock(g.t)} / 01:30</span>
              </div>
              <h2>{g.zone.name}</h2>
              <p>
                {readyForFeedback(g, props.study.scope, r.trace)
                  ? '可以继续游玩，也可以现在结束这一轮，保留刚才的操作。'
                  : '请至少试玩 3 秒，尝试留影和收弦。' +
                    (props.study.scope === 'intro' ? '进入浮光栈桥后再结束。' : '') +
                    '提前返回会重新开始本轮。'}
              </p>
              <div className="be-actions">
                <button className="be-main" onClick={toggle}>
                  <Play />
                  继续
                </button>
                <button className="be-secondary" onClick={completeLeg}>
                  {readyForFeedback(g, props.study.scope, r.trace) ? '结束本轮' : '放弃本轮'}
                </button>
                <button className="be-text" onClick={() => help('controls')}>
                  <Keyboard />
                  操作说明
                </button>
              </div>
            </section>
          ) : r.layer === 'pause' ? (
            <section className="be-sheet">
              <div className="be-sheet-head">
                <span>旅 途 暂 停　/　0{g.stage + 1}</span>
                <span>
                  {clock(g.t)}　{g.score} 分
                </span>
              </div>
              <h2>{g.zone.name}</h2>
              <p>{g.zone.story}</p>
              <p>
                {r.fromPractice
                  ? '选段练习'
                  : r.auto
                    ? '跟随演示的脚本输入'
                    : r.assisted
                      ? '辅助试玩'
                      : '自由试玩'}
                　·　{choices.voice[g.spec.voice]}　·　心火 {g.fire} / {hp(g)}
              </p>
              {repeat}
              {rate}
              <div className="be-actions">
                <button className="be-main" onClick={toggle}>
                  <Play />
                  继续
                </button>
                <button
                  className="be-secondary"
                  onClick={() => {
                    if (r.auto) takeControl()
                    choose(RETRY)
                  }}
                >
                  <RotateCcw />
                  重试本段
                </button>
                <button className="be-text" onClick={() => help('map')}>
                  <MapIcon />
                  选段
                </button>
                <button className="be-text" onClick={() => help('controls')}>
                  <Keyboard />
                  操作说明
                </button>
              </div>
              <div className="be-actions">
                <button className="be-text" onClick={() => leave()}>
                  <ArrowLeft />
                  {closeTitle}
                </button>
                {props.onReview && (
                  <button className="be-text" onClick={() => leave(true)}>
                    <Sparkles />
                    体验评审
                  </button>
                )}
                <button
                  className="be-text"
                  onClick={() => {
                    restart(0, g.hard, g.seed)
                    startMode(true)
                  }}
                >
                  <Clapperboard />
                  看完整演示
                </button>
              </div>
              {r.softError && <p>{r.softError}</p>}
            </section>
          ) : result ? (
            <section className="be-sheet be-result">
              <div className="be-sheet-head">
                <span>
                  {g.phase === 'won'
                    ? r.auto
                      ? '演示结束'
                      : r.fromPractice
                        ? '练习结束'
                        : fullMelody(g)
                          ? '终曲　/　共鸣'
                          : '终曲　/　回响'
                    : '失律　/　' + g.zone.name}
                </span>
                <span>
                  {clock(g.t)}　{g.score} 分
                </span>
              </div>
              <h2>{g.phase === 'won' ? (fullMelody(g) ? '鲸群唱出了你的名字' : '鲸已归海') : '再听一遍'}</h2>
              <p>
                {g.phase === 'won'
                  ? fullMelody(g)
                    ? '原来那慢了半拍的声音，是远方的人在应和。纸鸟掠过水面，渡船终于靠岸。'
                    : '那首歌重新浮了上来。集齐至少四只纸鸟，可以听到另一个结局。'
                  : '本段的心火耗尽了。' +
                    (g.falls
                      ? '从平台靠近边缘的地方起跳，按住空格跳得更高。'
                      : '红色预警会提前出现。冲刺穿过，或在两格共鸣时按 L 静潮。')}
              </p>
              <div className="be-stats">
                <span>
                  最长连奏 <b>{g.maxChain}</b>
                </span>
                <span>
                  穿潮 <b>{g.perfects}</b>
                </span>
                {g.spec.counter > 0 && (
                  <span>
                    借潮 <b>{g.borrowed}</b>
                  </span>
                )}
                <span>
                  纸鸟 <b>{birdCount(g.finds)} / 6</b>
                </span>
                <span>
                  重试 <b>{g.retries}</b>
                </span>
              </div>
              {r.best > 0 && <p>本机最高分　{r.best}</p>}
              {repeat}
              {rate}
              <div className="be-actions">
                {g.phase === 'fallen' ? (
                  <button className="be-main" onClick={() => choose(RETRY)}>
                    <RotateCcw />
                    重试本段 R
                  </button>
                ) : (
                  <button className="be-main" onClick={() => restart(0, false, g.seed === 7 ? 18 : 7)}>
                    <RotateCcw />
                    再走一条路
                  </button>
                )}
                {g.phase === 'won' ? (
                  <button className="be-secondary" onClick={() => restart(0, true, 41)}>
                    <Waves />
                    逆潮挑战
                  </button>
                ) : (
                  <button
                    className="be-secondary"
                    onClick={() => {
                      if (!r.guide) guide()
                      choose(RETRY)
                    }}
                  >
                    <Compass />
                    带提示重试
                  </button>
                )}
                <button className="be-text" onClick={() => leave()}>
                  <ArrowLeft />
                  {closeTitle}
                </button>
                {props.onReview && (
                  <button className="be-text" onClick={() => leave(true)}>
                    <Sparkles />
                    看评审
                  </button>
                )}
              </div>
            </section>
          ) : (
            <section className="be-sheet be-choose">
              <div className="be-sheet-head">
                <span>{g.phase === 'route' ? '分 岔　/　择 路' : '共 鸣　/　择 一'}</span>
                <span>{r.auto ? '演示自动选择' : '按 1 或 2 选择'}</span>
              </div>
              <h2>{g.phase === 'route' ? '下一声铃，从哪里传来？' : '把回声留给谁？'}</h2>
              <p>
                {g.phase === 'route'
                  ? '路线将改变下一段的地形与终章的潮声顺序。'
                  : '选择一种能力，一直陪你到鲸落天门。'}
              </p>
              <div className="be-branches">
                {g.phase === 'route' ? (
                  <>
                    <button onClick={() => choose(ONE)}>
                      <img alt="" src={asset(sky(area(props.spec, 2, 'garden').sky))} />
                      <strong>
                        <kbd>1</kbd>上行 · 落花庭
                      </strong>
                      <span>从低处跃上花庭，练习斜弦。终章从双向潮开始。</span>
                    </button>
                    <button onClick={() => choose(TWO)}>
                      <img alt="" src={asset('bellnight')} />
                      <strong>
                        <kbd>2</kbd>下行 · 夜航渠
                      </strong>
                      <span>沿水面连续应对横向潮声。终章从落潮开始。</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button onClick={() => choose(ONE)}>
                      <strong>
                        <Wind /> 1　风羽
                      </strong>
                      <span>空中可以再跳一次。改变琴弦角度，追逐高处的纸鸟。</span>
                    </button>
                    <button onClick={() => choose(TWO)}>
                      <strong>
                        <Shield /> 2　守潮
                      </strong>
                      <span>回身获得更久保护。受击时有两格共鸣就会自动抵挡，消耗已攒的共鸣。</span>
                    </button>
                  </>
                )}
              </div>
              <button className="be-text" onClick={() => leave()}>
                <ArrowLeft />
                {closeTitle}
              </button>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
