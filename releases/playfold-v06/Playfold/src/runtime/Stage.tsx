import { qualityEvent } from './space/quality.ts'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MutableRefObject,
  type PointerEvent as PE,
} from 'react'
import {
  Play,
  RotateCcw,
  MoveUpRight,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronsRight,
  ArrowDown,
  Flag,
  Pause,
  Volume2,
  VolumeX,
  Minimize2,
  MapPin,
} from 'lucide-react'
import { type Spec, has, goal } from '../core/spec.ts'
import { type Game, LEFT, RIGHT, ACTION, EXTRA, BRAKE, start } from '../core/play.ts'
import { type Library, loadArt } from './art.ts'
import { binding, emptySnap, Runner, type Snap } from './runner.ts'
import { draw } from './draw.ts'
import './game.css'

export function Picture({
  s,
  images,
  game,
  liveFrame,
  showHud = false,
  label = '游戏画面',
  width = 444,
  className = '',
  onPaint,
}: {
  s: Spec
  images: Library
  game?: Game
  liveFrame?: number
  showHud?: boolean
  label?: string
  width?: number
  className?: string
  onPaint?: (g: Game) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(false)
  useLayoutEffect(() => {
    let aborted = false
    const c = canvas.current?.getContext('2d')
    if (!c) return
    loadArt(s, images)
      .then(a => {
        if (!aborted) {
          const g = game || start(s)
          draw(c, g, a, liveFrame ?? g.state.t, showHud)
          onPaint?.(g)
          setFailed(false)
        }
      })
      .catch(() => {
        if (!aborted) setFailed(true)
      })
    return () => {
      aborted = true
    }
  }, [s, game, images, showHud, width, liveFrame])
  return failed ? (
    <div className="stage-error">素材载入失败</div>
  ) : (
    <canvas
      className={className}
      ref={canvas}
      width={width}
      height={Math.round((width * 9) / 16)}
      role="img"
      aria-label={label}
    />
  )
}
export function SpacePad({
  s,
  control,
  interact,
  aerial,
}: {
  s: Spec
  interact?: string
  aerial?: boolean
  control: (mask: number, down: boolean) => void
}) {
  const held = useRef(0)
  const update = (e: PE<HTMLDivElement>, end = false) => {
    const el = e.currentTarget
    if (!end && !el.hasPointerCapture(e.pointerId)) return
    const rect = el.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1,
      y = ((e.clientY - rect.top) / rect.height) * 2 - 1
    const length = Math.hypot(x, y),
      scale = Math.max(1, length)
    el.style.setProperty('--sx', end ? '0px' : (x / scale) * 19 + 'px')
    el.style.setProperty('--sy', end ? '0px' : (y / scale) * 19 + 'px')
    const mask =
      end || length < 0.16
        ? 0
        : (Math.abs(x) > 0.4 * length ? (x > 0 ? 2 : 1) : 0) |
          (Math.abs(y) > 0.4 * length ? (y > 0 ? 64 : 32) : 0)
    if (mask === held.current) return
    if (held.current) control(held.current, false)
    if (mask) control(mask, true)
    held.current = mask
  }
  const button = (cmd: number, title: string, key: string) => (
    <button
      type="button"
      className="flight-action"
      onContextMenu={e => e.preventDefault()}
      aria-label={title}
      title={title + ' · ' + key}
      onPointerDown={e => {
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        control(cmd, true)
      }}
      onLostPointerCapture={() => control(cmd, false)}
      onClick={e => {
        if (e.detail === 0) {
          control(cmd, true)
          control(cmd, false)
        }
      }}
    >
      {title}
    </button>
  )
  return (
    <div className="space-pad">
      <div
        className="stick"
        aria-label="拖动摇杆移动"
        role="group"
        onContextMenu={e => e.preventDefault()}
        onPointerDown={e => {
          e.preventDefault()
          e.currentTarget.setPointerCapture(e.pointerId)
          update(e)
        }}
        onPointerMove={e => update(e)}
        onLostPointerCapture={e => update(e, true)}
      >
        <ArrowUp />
        <ArrowRight />
        <ArrowDown />
        <ArrowLeft />
        <span />
      </div>
      <div className="space-actions">
        {has(s, 'compass') && button(128, '扫描', 'Q')}
        {has(s, 'service') && button(256, '维修', 'F')}
        {s.mission !== 'escape' && button(16, s.mission === 'flight' ? '减速' : interact || '接通', 'E')}
        {has(s, 'impulse') && button(8, '推进', 'X')}
        {button(4, s.mission === 'flight' ? '爬升' : aerial ? '充能' : '跳跃', '空格')}
      </div>
    </div>
  )
}
export type GamePointer = MutableRefObject<Runner | null>
export type StageProps = {
  s: Spec
  images: Library
  runner: GamePointer
  onChange?: (snap: Snap) => void
  done?: Runner['done']
  off?: boolean
  sound: boolean
  touch?: boolean
  pin?: (pos: { x: number; y: number }) => void
  mark?: { x: number; y: number }
  full?: boolean
  leaveFull?: () => void
  toggleSound?: () => void
  cinematic?: boolean
  onReady?: (r: Runner) => void
  title?: string
}
export function Stage(props: StageProps) {
  const { s, images, runner, onChange, sound, off, full, touch, pin, mark } = props
  const canvas = useRef<HTMLCanvasElement>(null),
    cur = useRef(props)
  const [snap, update] = useState(emptySnap)
  cur.current = props
  useEffect(() => {
    if (s.kind !== 'space') return
    const refresh = () => {
      const r = runner.current
      if (r?.art && !r.end) {
        r.paint()
        r.notify()
      }
    }
    window.addEventListener(qualityEvent, refresh)
    return () => window.removeEventListener(qualityEvent, refresh)
  }, [s.kind, runner])
  useLayoutEffect(() => {
    const node = canvas.current!
    const r = new Runner(
      node,
      s,
      images,
      state => {
        update(state)
        cur.current.onChange?.(state)
      },
      (...args) => cur.current.done?.(...args),
    )
    runner.current = r
    update(emptySnap())
    onChange?.(emptySnap())
    cur.current.onReady?.(r)
    return () => {
      r.dispose()
      if (runner.current === r) runner.current = null
    }
  }, [s, images])
  useEffect(() => {
    runner.current?.setSound(sound)
  }, [sound, s, images])
  useEffect(() => {
    if (off || pin) runner.current?.pause()
  }, [off, pin])
  useEffect(() => {
    const down = (ev: KeyboardEvent) => {
      if (
        cur.current.off ||
        cur.current.pin ||
        document.querySelector('[role="dialog"]') ||
        ev.metaKey ||
        ev.ctrlKey ||
        ev.altKey ||
        ev.isComposing ||
        ev.defaultPrevented
      )
        return
      const r = runner.current
      if (!r || !r.art) return
      const el = ev.target as HTMLElement | null
      if (el?.closest('input,textarea,select,[contenteditable],dialog,[role="dialog"]')) return
      if (ev.code === 'Escape' && cur.current.full) {
        ev.preventDefault()
        cur.current.leaveFull?.()
        r.pause()
        return
      }
      if (ev.code === 'Escape' && r.phase === 'live') {
        ev.preventDefault()
        r.pause()
        return
      }
      if (ev.code === 'KeyP') {
        ev.preventDefault()
        if (!ev.repeat) r.phase === 'live' || r.phase === 'replay' ? r.pause() : r.start()
        return
      }
      if (ev.code === 'KeyR') {
        ev.preventDefault()
        if (!ev.repeat) r.reset()
        return
      }
      if (ev.code === 'Space' && el?.closest('button,a') && r.phase !== 'live') return
      const action = binding(r.s, ev.code)
      if (!action) return
      ev.preventDefault()
      if (!ev.repeat) {
        canvas.current?.focus({ preventScroll: true })
        r.press(action)
      }
    }
    const up = (ev: KeyboardEvent) => {
      const r = runner.current
      if (r) r.lift(binding(r.s, ev.code))
    }
    const pause = () => runner.current?.pause()
    const hide = () => {
      if (document.hidden) pause()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', pause)
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', pause)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])
  const g = s.kind === 'grow',
    playing = snap.phase === 'live' || snap.phase === 'replay'
  function touchKey(value: number, name: string, icon: React.ReactNode) {
    const press = (e: PE<HTMLButtonElement>) => {
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      runner.current?.press(value)
    }
    return (
      <button
        type="button"
        className="touch-key"
        title={name}
        aria-label={name}
        disabled={off}
        onPointerDown={press}
        onLostPointerCapture={() => runner.current?.lift(value)}
        onContextMenu={e => e.preventDefault()}
      >
        {icon}
      </button>
    )
  }
  const toggle = () => {
    const r = runner.current
    if (!r) return
    if (playing) r.pause()
    else {
      r.start()
      canvas.current?.focus({ preventScroll: true })
    }
  }
  const tap = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (pin) {
      const rect = canvas.current!.getBoundingClientRect()
      pin({
        x: Math.round(((e.clientX - rect.x) / rect.width) * 960),
        y: Math.round(((e.clientY - rect.y) / rect.height) * 540),
      })
      return
    }
    if (!g && !off) toggle()
  }
  const buttons = snap.choices
  return (
    <div
      className={
        'pf-stage' +
        (full ? ' theater' : '') +
        (touch ? ' pad-visible' : '') +
        (g ? ' farm' : s.kind === 'space' ? ' eva' : '')
      }
      aria-label={props.title || '试玩画布'}
    >
      <div className="playbounds">
        <canvas
          className={'gameframe' + (pin ? ' aiming' : '')}
          ref={canvas}
          role="img"
          aria-label={goal(s)}
          data-controls={touch || matchMedia('(pointer:coarse),(max-width:740px)').matches ? 'touch' : 'keys'}
          onClick={tap}
          width={s.kind === 'space' ? 1440 : 960}
          height={s.kind === 'space' ? 810 : 540}
          tabIndex={0}
        />
        {!snap.ready && <div className="stage-cover">{snap.error || '正在载入场景…'}</div>}
        {pin && (
          <div className="pin-hint">
            <MapPin size={15} /> 选择画面中的位置
          </div>
        )}
        {mark && (
          <span className="gamepin" style={{ left: mark.x / 9.6 + '%', top: mark.y / 5.4 + '%' }}>
            <MapPin size={26} fill="currentColor" stroke="#fff" />
          </span>
        )}
        {snap.phase === 'hold' && !pin && !mark && (
          <button className="stage-resume" aria-label="继续试玩" onClick={toggle}>
            <Play fill="currentColor" size={19} />
          </button>
        )}
        {snap.phase === 'finished' && !pin && !props.cinematic && (
          <div className="stage-cover finish-card">
            <Flag size={28} strokeWidth={2.3} />
            <b>
              {snap.status === 'won'
                ? s.kind === 'space'
                  ? '任务完成'
                  : g
                    ? '丰收达标！'
                    : s.kind === 'jump'
                      ? '信件已送达！'
                      : '顺利冲线！'
                : g
                  ? '本季结束'
                  : runner.current?.game.state.event || '本局结束'}
            </b>
            <span>{snap.summary}</span>
            <button
              onClick={() => {
                runner.current?.reset()
                if (!g) toggle()
              }}
            >
              <RotateCcw size={15} />
              再玩一局
            </button>
          </div>
        )}
        {full && (
          <div className="stage-full-tools">
            <button aria-label={playing ? '暂停' : '开始'} onClick={toggle}>
              {playing ? <Pause size={16} /> : <Play size={16} />}
            </button>
            <button aria-label="重开" onClick={() => runner.current?.reset()}>
              <RotateCcw size={16} />
            </button>
            <button aria-label="声音" onClick={props.toggleSound}>
              {sound ? <Volume2 size={17} /> : <VolumeX size={17} />}
            </button>
            <button aria-label="退出全屏" onClick={props.leaveFull}>
              <Minimize2 size={16} />
            </button>
          </div>
        )}
      </div>
      {g ? (
        <div className="garden-bar">
          {buttons.map((choice, i) => (
            <button
              key={i}
              type="button"
              disabled={choice.disabled || off || snap.phase === 'finished' || snap.phase === 'replay'}
              onClick={() => runner.current?.press(choice.value)}
            >
              <b>
                <small>{i + 1}</small>
                {choice.label}
              </b>
              <span>{choice.desc}</span>
            </button>
          ))}
        </div>
      ) : (
        !pin &&
        (s.kind === 'space' ? (
          <div className="touchbar">
            <SpacePad
              s={s}
              interact={snap.interact}
              aerial={snap.aerial}
              control={(key, on) => (on ? runner.current?.press(key) : runner.current?.lift(key))}
            />
          </div>
        ) : (
          <div className="touchbar">
            {touchKey(LEFT, '向左', <ArrowLeft />)}
            {touchKey(RIGHT, '向右', <ArrowRight />)}
            <div style={{ flex: 1 }} />
            {s.kind === 'rally' && touchKey(BRAKE, '刹车', <ArrowDown />)}
            {has(s, 'dash') && touchKey(EXTRA, '冲刺', <MoveUpRight />)}
            {touchKey(
              ACTION,
              s.kind === 'jump' ? '跳跃' : '加速',
              s.kind === 'jump' ? <ArrowUp /> : <ChevronsRight />,
            )}
          </div>
        ))
      )}
    </div>
  )
}
