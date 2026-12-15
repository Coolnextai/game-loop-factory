import {
  type Game,
  start,
  tick,
  replay,
  LEFT,
  RIGHT,
  ACTION,
  EXTRA,
  BRAKE,
  options,
  progress,
  result,
} from '../core/play.ts'
import { clamp, type Spec } from '../core/spec.ts'
import { railPad, riding, relay, tune } from '../core/orbit.ts'
import { AudioBus } from './sound.ts'
import { type Library, loadArt, type Art } from './art.ts'
import { draw } from './draw.ts'

export type Phase = 'ready' | 'live' | 'hold' | 'replay' | 'finished'
export type Snap = {
  renderer?: string
  interact?: string
  aerial?: boolean
  phase: Phase
  progress: number
  frame: number
  total: number
  ready: boolean
  status: string
  summary: string
  error: string
  choices: ReturnType<typeof options>
  day: number
}
export type Trace = { inputs: number[]; seed: number }
export const emptySnap = (): Snap => ({
  phase: 'ready',
  progress: 0,
  frame: 0,
  total: 0,
  ready: false,
  status: 'playing',
  summary: '',
  error: '',
  choices: [],
  day: 1,
})
export function binding(s: Spec, code: string) {
  if (s.kind === 'space')
    return (
      (
        {
          KeyA: 1,
          ArrowLeft: 1,
          KeyD: 2,
          ArrowRight: 2,
          KeyW: 32,
          ArrowUp: 32,
          KeyS: 64,
          ArrowDown: 64,
          ShiftLeft: 8,
          ShiftRight: 8,
          KeyX: 8,
          KeyQ: 128,
          KeyF: 256,
          Space: 4,
          KeyE: 16,
        } as Record<string, number>
      )[code] || 0
    )
  if (s.kind === 'grow')
    return (
      ({ Digit1: LEFT, Digit2: RIGHT, Digit3: ACTION, Digit4: EXTRA } as Record<string, number>)[code] || 0
    )
  return (
    (
      {
        ArrowLeft: LEFT,
        KeyA: LEFT,
        ArrowRight: RIGHT,
        KeyD: RIGHT,
        Space: ACTION,
        KeyX: EXTRA,
        ArrowUp: ACTION,
        KeyW: ACTION,
        ArrowDown: BRAKE,
        KeyS: BRAKE,
      } as Record<string, number>
    )[code] || 0
  )
}
const step = 1000 / 60
export class Runner {
  s: Spec
  game: Game
  all: number[] = []
  seed = 0
  frame = 0
  lastTime = 0
  lag = 0
  idle = 0
  end = false
  rendered = 0
  input = 0
  pulse = 0
  phase: Phase = 'ready'
  art?: Art
  error = ''
  sound = new AudioBus()
  c: CanvasRenderingContext2D
  changed: (data: Snap) => void
  done: (g: Game, trace: Trace, assisted: boolean) => void
  assisted = false
  lowMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  constructor(
    canvas: HTMLCanvasElement,
    s: Spec,
    library: Library,
    changed: Runner['changed'],
    done: Runner['done'],
  ) {
    this.c = canvas.getContext('2d', { alpha: false })!
    this.s = s
    this.game = start(s)
    this.changed = changed
    this.done = done
    loadArt(s, library)
      .then(a => {
        if (this.end) return
        this.art = a
        this.paint()
        this.notify()
        this.frame = requestAnimationFrame(this.loop)
      })
      .catch(e => {
        this.error = e.message
        this.notify()
      })
  }
  trace = (): Trace => ({ inputs: this.all.slice(), seed: this.seed })
  notify = () => {
    const z = this.game.state
    this.changed({
      renderer: this.c.canvas.dataset.renderer,
      interact:
        this.s.kind !== 'space'
          ? undefined
          : railPad(this.game)
            ? '磁轨'
            : relay(this.game).exit
              ? '启动'
              : tune(this.game).needs
                ? '校准'
                : '接通',
      aerial: this.s.kind === 'space' && riding(this.game),
      phase: this.phase,
      frame: z.t,
      total: this.all.length,
      status: z.status,
      summary: result(this.game),
      progress: progress(this.game),
      ready: !!this.art,
      error: this.error,
      choices: this.s.kind === 'grow' ? options(this.game) : [],
      day: z.day,
    })
  }
  paint = () => {
    if (this.art)
      draw(this.c, this.game, this.art, this.game.state.t + (this.phase === 'ready' ? this.idle : 0))
  }
  private advance = (motion: number) => {
    const z = this.game.state,
      live = this.phase === 'live',
      s = this.s
    const before = { score: z.score, hearts: z.hearts, vy: z.vy, day: z.day, fast: z.fast }
    if (live) this.all.push(motion)
    tick(this.game, motion)
    this.sound.event(z, before, s)
    if (z.status !== 'playing') {
      if (live) this.done(this.game, this.trace(), this.assisted)
      this.phase = 'finished'
      this.sound.stop()
      this.release()
    } else if (!live && z.t >= this.all.length) this.pause()
  }
  loop = (time: number) => {
    if (this.end) return
    this.frame = requestAnimationFrame(this.loop)
    if (document.hidden) return
    const elapsed = clamp(time - (this.lastTime || time), 0, 120)
    this.lastTime = time
    if (this.phase === 'ready' && !this.lowMotion) {
      if (this.c.canvas.closest('.app-shell') && document.querySelector('.scrim')) return
      if (
        this.s.kind === 'space' &&
        (!document.hasFocus() ||
          this.idle >= 720 ||
          !this.c.canvas.getClientRects().length ||
          (!this.c.canvas.closest('.theater') && document.querySelector('.scrim')))
      )
        return
      if (time - this.rendered > (this.s.kind === 'space' ? 174 : 68)) {
        this.rendered = time
        this.idle += this.s.kind === 'space' ? 10 : 4
        this.paint()
      }
      return
    }
    if (this.phase === 'replay' || (this.phase === 'live' && this.s.kind !== 'grow')) {
      this.lag += elapsed
      let n = 0
      while (this.lag >= step && ['live', 'replay'].includes(this.phase)) {
        this.lag -= step
        this.advance(this.phase === 'live' ? this.input | this.pulse : (this.all[this.game.state.t] ?? 0))
        this.pulse = 0
        n++
      }
      if (n) this.paint()
      if ((this.phase !== 'live' && this.phase !== 'replay') || time - this.rendered > 96) {
        this.rendered = time
        this.notify()
      }
    }
  }
  release = () => {
    this.input = 0
    this.pulse = 0
  }
  setSound = (on: boolean) => {
    this.sound.enable(on)
    if (on && (this.phase === 'live' || this.phase === 'replay'))
      this.sound.play(this.s.music, this.s.kind === 'space')
    else if (on) this.sound.tone(79, 0.2)
  }
  start = () => {
    if (!this.art) return
    if (this.phase === 'finished') this.reset()
    if (this.game.state.t < this.all.length) {
      this.all = this.all.slice(0, this.game.state.t)
      this.assisted = true
    }
    this.phase = 'live'
    this.lastTime = this.lag = 0
    this.sound.play(this.s.music, this.s.kind === 'space')
    this.notify()
  }
  press = (mask: number) => {
    if (!this.art || !mask) return
    if (this.phase !== 'live') this.start()
    if (this.s.kind === 'grow') {
      if (!options(this.game).some(o => !o.disabled && o.value === mask)) return
      this.advance(mask)
      // A day occupies 24 recorded frames. It advances only on a legal action.
      for (let i = 1; i < 24 && this.phase === 'live'; i++) this.advance(0)
      this.paint()
      this.notify()
    } else {
      this.pulse |= mask
      this.input |= mask
    }
  }
  lift = (mask: number) => {
    this.input &= ~mask
  }
  pause = () => {
    this.release()
    if (this.phase !== 'live' && this.phase !== 'replay') return
    this.phase = 'hold'
    this.sound.stop()
    this.notify()
  }
  reset = () => {
    this.sound.stop()
    this.game = start(this.s)
    this.phase = 'ready'
    this.release()
    this.seed = 0
    this.all = []
    this.idle = 0
    this.assisted = false
    this.paint()
    this.notify()
  }
  seek = (frame: number) => {
    this.pause()
    this.game = replay(this.s, this.all, clamp(Math.round(frame), 0, this.all.length), this.seed)
    this.phase = this.game.state.status === 'playing' ? 'hold' : 'finished'
    this.paint()
    this.notify()
  }
  load = (trace: Trace, at = 0) => {
    this.assisted = true
    this.seed = trace.seed
    this.all = trace.inputs.slice()
    this.seek(at)
  }
  watch = () => {
    if (!this.all.length) return
    if (this.game.state.t >= this.all.length || this.phase === 'finished') this.seek(0)
    this.release()
    this.phase = 'replay'
    this.lastTime = this.lag = 0
    this.sound.play(this.s.music, this.s.kind === 'space')
    this.notify()
  }
  dispose = () => {
    this.end = true
    cancelAnimationFrame(this.frame)
    this.sound.dispose()
  }
}
