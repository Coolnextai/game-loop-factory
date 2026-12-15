import { useEffect, useMemo, useRef, useState, useLayoutEffect } from 'react'
import {
  Play,
  Pause,
  Gamepad2,
  Columns2,
  Split,
  ArrowLeftRight,
  ArrowLeft,
  ArrowRight,
  ArrowDown,
  ArrowUp,
  ChevronRight,
  ChevronsRight,
  StepBack,
  StepForward,
  RotateCcw,
  MapPin,
  Waypoints,
  StopCircle,
  X,
  Users,
  Repeat2,
  Flag,
  Check,
  Film,
  Columns3,
  Route,
} from 'lucide-react'
import { ExploreDialog } from './Pipeline.tsx'
import { Montage } from './Montage.tsx'
import { useStudio, type CompareRequest } from '../studio.tsx'
import { cast, pairReels, demonstration } from '../core/footage.ts'
import { pitch } from '../core/branches.ts'
import { featuredVersions } from '../core/production.ts'
import { has, diff, clamp, goal } from '../core/spec.ts'
import { lookup, marker, refName, runRecord, act, type Run } from '../core/project.ts'
import { type Trace, binding } from '../runtime/runner.ts'
import { Graphics } from '../runtime/Graphics.tsx'
import { qualityEvent } from '../runtime/space/quality.ts'
import { SpacePad } from '../runtime/Stage.tsx'
import { LEFT, RIGHT, ACTION, EXTRA, BRAKE, tick, type Game, options } from '../core/play.ts'
import { pct } from '../core/evaluate.ts'
import {
  compare,
  firstChange,
  clock,
  describe,
  robotTrace,
  segmentSummary,
  indexTrace,
} from '../core/replay.ts'
import { loadArt, type Art } from '../runtime/art.ts'
import { draw } from '../runtime/draw.ts'
import { Btn, IconBtn, RevisionSelect, message, Note } from './ui.tsx'
type Drive = { games: Game[]; data: Trace; keys: number; pulse: number; recordedAt: number }
const tone = ['a', 'b', 'c']
const slots = ['A', 'B', 'C']
export function Compare({ options: request, close }: { options: CompareRequest; close: () => void }) {
  const ui = useStudio(),
    { p, w } = ui
  const [montage, plan] = useState(false)
  const [exploring, explore] = useState(false)
  const [left, setLeft] = useState(request.a)
  const [right, setRight] = useState(request.b)
  const a = lookup(p, left)!,
    b = lookup(p, right)!,
    s = a.spec,
    k = s.kind
  const reserve = featuredVersions(p).filter(v => v.id !== a.id && v.id !== b.id)
  const [third, addThird] = useState<string | undefined>(request.third)
  const c = third ? lookup(p, third) : undefined
  const revisions = c ? [a, b, c] : [a, b]
  const reels = useMemo(() => pairReels(a, b), [a, b])
  const defaultPick =
    request.style === 'dual' ? 'dual' : request.trace ? 'request' : a.mark?.trace.length ? 'anchor' : '0'
  const [source, setSource] = useState(defaultPick)
  const [mine, record] = useState<Trace | undefined>()
  const [sessionRun, offer] = useState<Run>()
  const [stored, remember] = useState('')
  const dual = source === 'dual'
  const [frame, seek] = useState(request.startAt ?? (dual ? reels.highlight : 0)),
    [watch, play] = useState(false),
    [live, drive] = useState(false),
    [pace, speed] = useState(1)
  const [ready, loaded] = useState(false),
    [failure, setFail] = useState(''),
    [overlay, wipe] = useState(false),
    [divide, slider] = useState(50)
  const [markSide, side] = useState(0)
  const holder = useRef<(HTMLCanvasElement | null)[]>([])
  const [session, setSession] = useState<string[]>([])
  const main = useRef<Drive | null>(null)
  const library = useRef<Art[]>([])
  const pilot = k === 'jump' && has(b.spec, 'double') && !has(s, 'double') && source === '0' ? b : a
  const trace = useMemo(() => {
    if (source === 'dual') return reels.left
    if (source === 'request' && request.trace) return request.trace
    if (source === 'anchor' && a.mark?.trace.length) return { inputs: a.mark.trace, seed: a.mark.seed }
    if (source === 'mine' && mine) return mine
    if (source.startsWith('run/')) return p.runs.find(r => r.id === source.slice(4))!.trace
    // Select one policy's input log, then send precisely those bits to both worlds.
    const n = Number(source) || 0
    return robotTrace(pilot.spec, 0, n)
  }, [a, b, mine, source])
  const index = useMemo(() => (dual ? reels : compare(a.spec, b.spec, trace)), [a, b, trace, dual])
  const [A, B] = [index.A, index.B]
  const ct = c && (dual ? demonstration(c.spec) : trace)
  const C = useMemo(() => (c && ct ? indexTrace(c.spec, ct) : undefined), [c, ct])
  const tracks = C ? [A, B, C] : [A, B]
  const compared = useMemo(() => {
    const pairs = [{ code: 'A/B', frame: index.frame, change: index.change }]
    if (c && !dual)
      pairs.push(
        { code: 'A/C', ...firstChange(a.spec, c.spec, trace) },
        { code: 'B/C', ...firstChange(b.spec, c.spec, trace) },
      )
    return pairs.filter(x => x.change).sort((a, b) => a.frame - b.frame)
  }, [index, c, a, b, dual, trace])
  const earliest = compared[0]
  const total = Math.max(index.total, C?.length || 0)
  const now = Math.min(frame, total)
  const states = useMemo(() => tracks.map(t => t.at(now)), [now, index, C])
  const delta = diff(a.spec, b.spec)
  const [renderer, indicate] = useState('')
  const [modeTick, refreshMode] = useState(0)
  useEffect(() => {
    const refresh = () => refreshMode(n => n + 1)
    window.addEventListener(qualityEvent, refresh)
    return () => window.removeEventListener(qualityEvent, refresh)
  }, [])
  function paint(games: Game[]) {
    if (library.current.length !== games.length) return
    for (const [i, g] of games.entries()) {
      const c = holder.current[i]?.getContext('2d')
      if (c) draw(c, g, library.current[i])
    }
    if (k === 'space') {
      const renderers = new Set(games.map((_, i) => holder.current[i]?.dataset.renderer))
      const value = renderers.size > 1 ? 'mixed' : Array.from(renderers)[0] || ''
      if (value !== renderer) indicate(value)
    }
  }
  useLayoutEffect(() => {
    if (!live && ready) paint(states)
  }, [ready, left, right, third, frame, trace, live, overlay, modeTick])
  useEffect(() => {
    let gone = false
    loaded(false)
    library.current = []
    setFail('')
    Promise.all(revisions.map(v => loadArt(v.spec, w.library)))
      .then(arts => {
        if (gone) return
        library.current = arts
        loaded(true)
        paint(states)
      })
      .catch(e => setFail(message(e)))
    return () => {
      gone = true
    }
  }, [a, b, c, w.library])
  useEffect(() => {
    if (request.autostart && ready && frame === (request.startAt ?? 0)) play(true)
  }, [ready])
  useEffect(() => {
    if (!watch || !ready || live) return
    let h = 0,
      pos = now,
      then = performance.now()
    const step = (t: number) => {
      pos += Math.min(120, t - then) * 0.06 * pace
      then = t
      seek(Math.min(Math.floor(pos), total))
      if (pos < total) h = requestAnimationFrame(step)
      else play(false)
    }
    h = requestAnimationFrame(step)
    return () => cancelAnimationFrame(h)
  }, [watch, live, pace, total, ready])
  function stop() {
    const m = main.current
    if (!m) return
    main.current = null
    record(m.data)
    // Never train a regression on bot input, on a mid-replay handoff, or on another lane.
    const primary = m.games.find((_, i) => revisions[i].id === p.head)
    offer(
      m.recordedAt === 0 && primary && primary.state.t > 0 && m.data.inputs.some(x => x !== 0)
        ? runRecord(p.head, primary, { seed: m.data.seed, inputs: m.data.inputs.slice(0, primary.state.t) })
        : undefined,
    )
    setSource('mine')
    seek(m.data.inputs.length)
    drive(false)
    play(false)
  }
  const showFrame = (n: number) => {
    play(false)
    seek(clamp(n, 0, total))
  }
  function take() {
    const t = dual || now === total ? 0 : now
    if (dual) {
      setSource('0')
      seek(0)
    }
    const m: Drive = {
      games: tracks.map(track => track.at(t)),
      data: { seed: trace.seed, inputs: trace.inputs.slice(0, t) },
      keys: 0,
      pulse: 0,
      recordedAt: t,
    }
    main.current = m
    play(false)
    seek(t)
    drive(true)
    paint(m.games)
    setSession(m.games.map(describe))
  }
  const action = (v: number, pressed = true) => {
    const m = main.current
    if (!m) return
    if (!pressed) {
      m.keys &= ~v
      return
    }
    if (k === 'grow') {
      if (
        !m.games.some(g => g.state.status === 'playing' && options(g).some(o => o.value === v && !o.disabled))
      )
        return
      for (let j = 0; j < 24; j++) {
        const n = j === 0 ? v : 0
        m.data.inputs.push(n)
        m.games.forEach(g => tick(g, n))
      }
      paint(m.games)
      seek(m.data.inputs.length)
      setSession(m.games.map(describe))
      if (m.games.every(g => g.state.status !== 'playing') || m.data.inputs.length >= 18000) stop()
    } else {
      m.keys |= v
      m.pulse |= v
    }
  }
  useEffect(() => {
    if (!live) return
    let h = 0,
      last = performance.now(),
      lag = 0,
      rendered = 0
    const cmds = (e: KeyboardEvent) => {
      if (e.code === 'KeyP') {
        stop()
        return
      }
      const input = binding(s, e.code)
      if (input) {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat) action(input, e.type === 'keydown')
      }
    }
    const step = (t: number) => {
      const m = main.current
      if (!m) return
      lag += Math.min(120, t - last)
      last = t
      let n = 0
      while (lag >= 1000 / 60) {
        lag -= 1000 / 60
        const input = m.keys | m.pulse
        m.pulse = 0
        m.data.inputs.push(input)
        m.games.forEach(g => tick(g, input))
        n++
        if (m.games.every(g => g.state.status !== 'playing') || m.data.inputs.length >= 18000) {
          stop()
          return
        }
      }
      if (n) paint(m.games)
      if (t - rendered > 110) {
        seek(m.data.inputs.length)
        setSession(m.games.map(describe))
        rendered = t
      }
      h = requestAnimationFrame(step)
    }
    if (k !== 'grow') h = requestAnimationFrame(step)
    window.addEventListener('blur', stop)
    window.addEventListener('keydown', cmds, true)
    window.addEventListener('keyup', cmds, true)
    return () => {
      cancelAnimationFrame(h)
      window.removeEventListener('blur', stop)
      window.removeEventListener('keydown', cmds, true)
      window.removeEventListener('keyup', cmds, true)
    }
  }, [live])
  function saveRun() {
    const run = sessionRun
    if (!run || stored === run.id || run.revision !== p.head) return
    ui.patch(current => {
      if (current.head !== run.revision || current.runs.some(x => x.id === run.id)) return current
      const event = act('加入平行试玩操作', run.summary, run.revision)
      return {
        ...current,
        runs: [run, ...current.runs].slice(0, 60),
        events: [event, ...current.events].slice(0, 5000),
      }
    })
    remember(run.id)
    ui.toast(
      p.auto?.enabled
        ? '主版本已收到真实操作，自动优化会检查进度退步。'
        : '这段操作将在主版本下次自动优化时复验。',
    )
  }
  function assign(i: number, id: string) {
    play(false)
    const next = revisions.map(x => x.id)
    const from = next.indexOf(id)
    if (from >= 0) next[from] = next[i]
    next[i] = id
    if (c) addThird(next[2])
    swap(next[0], next[1])
  }
  function swap(x: string, y: string) {
    setLeft(x)
    setRight(y)
    seek(dual ? pairReels(lookup(p, x)!, lookup(p, y)!).highlight : 0)
    play(false)
    if (source === 'anchor' && !lookup(p, x)?.mark?.frame) setSource('0')
  }
  function setTrace(x: string) {
    setSource(x)
    seek(x === 'dual' ? reels.highlight : 0)
    play(false)
  }
  const selected = revisions[markSide],
    state = states[markSide]
  function editHere() {
    const target = selected.id
    const selectedTrace = dual ? demonstration(selected.spec) : trace
    const tagged = marker(state, selectedTrace)
    close()
    ui.select(target, true)
    ui.tag(tagged)
    requestAnimationFrame(() => {
      const r = ui.runner.current
      if (r && r.s === selected.spec) {
        r.load(selectedTrace, state.state.t)
      }
      ui.promptRef.current?.focus({ preventScroll: true })
    })
  }
  function toggle() {
    if (live) stop()
    else {
      if (frame >= total) seek(0)
      play(!watch)
    }
  }
  function control(mask: number, name: string, icon: React.ReactNode) {
    return (
      <button
        key={mask}
        aria-label={name}
        onPointerDown={e => {
          e.preventDefault()
          e.currentTarget.setPointerCapture(e.pointerId)
          action(mask)
        }}
        onLostPointerCapture={() => action(mask, false)}
      >
        {icon}
      </button>
    )
  }
  useEffect(() => {
    if (ui.navOpen || ui.modal) {
      if (live) stop()
      play(false)
    }
  }, [ui.navOpen, ui.modal])
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (exploring || montage || ui.modal || ui.navOpen || e.isComposing || e.defaultPrevented) return
      if (e.code === 'Escape') {
        e.preventDefault()
        if (live) stop()
        else close()
      }
      if (
        live ||
        (e.target instanceof HTMLElement &&
          e.target.closest('input,textarea,select,button,[contenteditable]'))
      )
        return
      if (e.code === 'Space') {
        e.preventDefault()
        toggle()
      }
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        e.preventDefault()
        showFrame(now + (e.code === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 60 : 1))
      }
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  })
  const sim = source === '0' || source === '1' || source === '2'
  const timeline = tracks[markSide].events
  const picks = timeline.filter(
    e => e.tone === 'warn' || k !== 'jump' || e.title.startsWith('抵达') || e.title === '起跳',
  )
  const point = earliest && frame >= earliest.frame
  const changeLayout = (value: 'duo' | 'triple' | 'wipe') => {
    if (value === 'triple') {
      if (!c) addThird(reserve[0]?.id || p.versions.find(v => v.id !== a.id && v.id !== b.id)?.id)
    } else {
      addThird(undefined)
      if (markSide === 2) side(0)
    }
    play(false)
    wipe(value === 'wipe')
  }
  const header = (i: number) => (
    <div className={'track-title ' + tone[i]} key={i}>
      <b>{slots[i]}</b>
      <RevisionSelect
        disabled={live}
        versions={p.versions}
        value={revisions[i].id}
        label={'画面 ' + slots[i]}
        exclude={!c && i < 2 ? revisions[1 - i].id : undefined}
        onChange={x => assign(i, x)}
      />
      <button
        className={'pick-main' + (p.head === revisions[i].id ? ' current' : '')}
        disabled={live || p.head === revisions[i].id}
        title={p.auto?.enabled ? '设为主版本，自动优化将跟随该版本' : '设为主版本'}
        aria-label={(p.head === revisions[i].id ? '主版本 ' : '选为主版本 ') + slots[i]}
        onClick={() => {
          play(false)
          ui.main(revisions[i].id)
        }}
      >
        {p.head === revisions[i].id ? <Check /> : <Flag />}
        <span>{p.head === revisions[i].id ? '主版本' : '设为主版本'}</span>
      </button>
    </div>
  )
  return (
    <main className="parallel-page" aria-label="平行试玩">
      <div className={'duo' + (c ? ' triple' : '')}>
        <div className="duo-settings">
          <h1>
            <Columns2 />
            平行试玩
          </h1>
          <div className="segment demo-switch" aria-label="试玩方式">
            <button disabled={live} aria-pressed={dual} onClick={() => setTrace('dual')}>
              <Film />
              各自演示
            </button>
            <button
              disabled={live}
              aria-pressed={!dual}
              onClick={() => setTrace(request.trace ? 'request' : '0')}
            >
              <Gamepad2 />
              共享操作
            </button>
          </div>
          {!dual && (
            <div className="input-picker">
              <div className="select-wrap">
                <select
                  aria-label="共享操作序列"
                  value={source}
                  disabled={live}
                  onChange={e => setTrace(e.target.value)}
                >
                  {request.trace && <option value="request">{request.source || '选中的操作回放'}</option>}
                  {a.mark?.trace.length ? (
                    <option value="anchor">创作定格 · {clock(s, a.mark.frame, true)}</option>
                  ) : null}
                  {mine && <option value="mine">刚才的同步试玩</option>}
                  {cast(pilot.spec).map((label, i) => (
                    <option key={i} value={String(i)}>
                      {'脚本 · ' + label}
                    </option>
                  ))}
                  {p.runs.slice(0, 8).map(r => (
                    <option key={r.id} value={'run/' + r.id}>
                      作者 · {refName(lookup(p, r.revision)!)} · {r.summary}
                    </option>
                  ))}
                </select>
                <ChevronRight className="down" size={15} />
              </div>
              <span className="trace-seed">种子 {trace.seed}</span>
            </div>
          )}
          <div className="segment view-switch">
            <button disabled={live} aria-pressed={!overlay && !c} onClick={() => changeLayout('duo')}>
              <Columns2 />
              并排
            </button>
            {p.versions.length > 2 && (
              <button disabled={live} aria-pressed={!!c} onClick={() => changeLayout('triple')}>
                <Columns3 />
                三屏
              </button>
            )}
            <button disabled={live} aria-pressed={overlay} onClick={() => changeLayout('wipe')}>
              <Split />
              叠影
            </button>
          </div>
          {k === 'space' && <Graphics expanded disabled={live} status={renderer} />}
          <IconBtn label="关闭平行试玩" onClick={close}>
            <X />
          </IconBtn>
        </div>
        <div className={'duo-heads' + (live ? ' locked' : '')}>
          {header(0)}
          {!c && (
            <IconBtn label="交换版本" disabled={live} onClick={() => swap(right, left)}>
              <ArrowLeftRight />
            </IconBtn>
          )}
          {header(1)}
          {c && header(2)}
        </div>
        <div className="duo-objectives">
          {revisions.map((r, i) => (
            <div key={r.id} title={goal(r.spec)}>
              <strong>
                {r.source === '平行探索' && r.num > 3 && r.by !== '核心玩法' ? r.by : pitch(r.spec).verb}
              </strong>
              <span>
                {r.source === '平行探索' && r.num > 3 && r.by !== '核心玩法' ? r.note : pitch(r.spec).short}
              </span>
              {dual && (
                <small>
                  {demonstration(r.spec).meta.win ? '通关演示' : '探索演示'} ·{' '}
                  {clock(r.spec, tracks[i].length)}
                </small>
              )}
            </div>
          ))}
        </div>
        <div className={'duo-canvases' + (overlay ? ' overlap' : '')}>
          {revisions.map((_, i) => (
            <div
              key={i}
              className="duo-window"
              style={i && overlay ? { clipPath: 'inset(0 0 0 ' + divide + '%)' } : undefined}
            >
              <canvas
                ref={x => {
                  holder.current[i] = x
                }}
                width={960}
                height={540}
                role="img"
                aria-label={'同步画面 ' + slots[i]}
              />
              {ready && !live && states[i].state.status !== 'playing' && (
                <span className="end-chip">{states[i].state.status === 'won' ? '已达成' : '已结束'}</span>
              )}
            </div>
          ))}
          {overlay && (
            <>
              <div className="wipe-line" style={{ left: divide + '%' }}>
                <ArrowLeftRight />
              </div>
              <input
                className="wipe-input"
                type="range"
                min={1}
                max={99}
                aria-label="叠影分界线"
                value={divide}
                onChange={e => slider(+e.target.value)}
              />
            </>
          )}
          {failure && <Note warn>{failure}</Note>}
        </div>
        <div className="duo-readout">
          {revisions.map((_, i) => (
            <div key={i}>
              <span className={'ab-dot ' + tone[i]} />
              {live ? session[i] : describe(states[i])}
            </div>
          ))}
        </div>
        {!live && c && (
          <div className="take-tracks">
            {tracks.map((t, i) => {
              const events = t.events.filter(
                e => e.tone !== 'plain' || k === 'grow' || e.title.includes('充能'),
              )
              const points = events.length ? events : t.events
              return (
                <div key={i} className={'lane ' + tone[i]}>
                  <button className="lane-label" onClick={() => side(i)} aria-pressed={i === markSide}>
                    {slots[i]}　
                    {revisions[i].source === '平行探索' && revisions[i].num > 3
                      ? revisions[i].title
                      : pitch(revisions[i].spec).verb}
                  </button>
                  <div
                    className="lane-base"
                    onClick={e => {
                      if (e.target instanceof HTMLButtonElement) return
                      const r = e.currentTarget.getBoundingClientRect()
                      side(i)
                      showFrame(Math.round(((e.clientX - r.left) / r.width) * total))
                    }}
                  >
                    <span style={{ width: (100 * t.length) / Math.max(total, 1) + '%' }} />
                    <i style={{ left: (100 * now) / Math.max(total, 1) + '%' }} />
                    {points
                      .filter((e, i) => !i || e.frame - points[i - 1].frame > total * 0.019)
                      .slice(0, 32)
                      .map(e => (
                        <button
                          key={e.frame}
                          className={e.tone}
                          title={clock(revisions[i].spec, e.frame, true) + ' · ' + e.title}
                          aria-label={'定位 ' + slots[i] + ' ' + e.title}
                          style={{ left: (e.frame / Math.max(1, total)) * 100 + '%' }}
                          onClick={() => {
                            side(i)
                            showFrame(e.frame)
                          }}
                        />
                      ))}
                  </div>
                  <span>{clock(revisions[i].spec, t.length, true)}</span>
                </div>
              )
            })}
          </div>
        )}
        {live ? (
          <div className="duo-pad">
            {k === 'space' ? (
              <SpacePad
                s={{
                  ...s,
                  mission: revisions.every(v => v.spec.mission === s.mission) ? s.mission : undefined,
                  effects: [...new Set(revisions.flatMap(v => v.spec.effects))],
                }}
                interact={
                  revisions.some(r => r.spec.mission !== s.mission) &&
                  revisions.some(x => x.spec.mission === 'flight')
                    ? '减速 / 接通'
                    : undefined
                }
                control={action}
              />
            ) : k === 'grow' ? (
              ['播种', '收获', '出售', '改良 / 休息'].map((label, i) => (
                <Btn key={i} onClick={() => action(1 << i)}>
                  {label}
                </Btn>
              ))
            ) : (
              <>
                {control(LEFT, '向左', <ArrowLeft />)}
                {control(RIGHT, '向右', <ArrowRight />)}
                {k === 'rally' && control(BRAKE, '减速', <ArrowDown />)}
                {revisions.some(r => has(r.spec, 'dash')) && control(EXTRA, '冲刺', 'X')}
                {control(
                  ACTION,
                  k === 'jump' ? '跳跃' : '加速',
                  k === 'jump' ? <ArrowUp /> : <ChevronsRight />,
                )}
              </>
            )}
            <span>{clock(s, frame, true)}</span>
            <Btn kind="primary" icon={<StopCircle />} onClick={stop}>
              结束录制
            </Btn>
          </div>
        ) : (
          <div className="duo-transport">
            <IconBtn label="回到起点" onClick={() => showFrame(0)}>
              <RotateCcw />
            </IconBtn>
            <IconBtn label="上一帧" className="step-btn" onClick={() => showFrame(now - 1)}>
              <StepBack />
            </IconBtn>
            <IconBtn
              label={watch ? '暂停对照' : '播放对照'}
              disabled={!ready || !total}
              className="sync-play"
              onClick={toggle}
            >
              {watch ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            </IconBtn>
            <IconBtn label="下一帧" className="step-btn" onClick={() => showFrame(now + 1)}>
              <StepForward />
            </IconBtn>
            <div className="scrub-ruler">
              <span className="mono-time">{clock(s, now, true)}</span>
              <div className="duo-range">
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, total)}
                  value={now}
                  onChange={e => showFrame(+e.target.value)}
                  aria-label="同步时间轴"
                  style={{
                    background:
                      'linear-gradient(to right, var(--accent) ' +
                      pct(now / Math.max(1, total)) +
                      ',#dfe1eb 0)',
                  }}
                />
                {earliest && (
                  <button
                    style={{ left: (earliest.frame / Math.max(1, total)) * 100 + '%' }}
                    title="首处分歧"
                    aria-label="跳到首次分歧"
                    onClick={() => showFrame(earliest.frame)}
                  />
                )}
              </div>
              <span className="mono-time">{clock(s, total)}</span>
            </div>
            <button className="pace" onClick={() => speed(pace === 1 ? 2 : pace === 2 ? 0.5 : 1)}>
              {pace}×
            </button>
            <Btn
              kind="primary"
              icon={<Gamepad2 />}
              onClick={take}
              disabled={!ready}
              title={dual ? '从起点将你的操作发给所有版本' : '从当前时刻同时接管'}
            >
              {dual ? '从头同步操控' : frame > 0 && frame < total ? '从此接管' : '同步操控'}
            </Btn>
          </div>
        )}
        {!live && (
          <div className="duo-actions">
            <div className="quick-compare">
              {c ? (
                <span>三个版本共享时间轴 · 盲测使用 A 和 B</span>
              ) : (
                reserve.length > 0 && <span>换到 B 屏</span>
              )}
              {!c &&
                reserve.map(x => (
                  <button className="alternate" key={x.id} onClick={() => swap(a.id, x.id)}>
                    {refName(x)} · {x.source === '自动进化' ? pitch(x.spec).title : x.title}
                  </button>
                ))}
            </div>
            <button
              className="text-action accent explore-link"
              onClick={() => {
                play(false)
                explore(true)
              }}
              title="选中时间轨，从该版本生成两条新路线"
            >
              <Waypoints />从 {slots[markSide]} 再探索
            </button>
            {k === 'space' && (
              <button
                className="text-action accent montage-link"
                onClick={() => {
                  play(false)
                  plan(true)
                }}
              >
                <Route />
                串成远征
              </button>
            )}
            <button
              className="text-action"
              onClick={() => {
                play(false)
                ui.blind(a.id, b.id)
              }}
            >
              <Users />
              {c ? 'A/B 盲测' : '真人盲测'}
            </button>
            <button
              className="text-action accent"
              onClick={() => {
                play(false)
                ui.open('auto')
              }}
            >
              <Repeat2 />
              主版本 RSI
            </button>
          </div>
        )}
        {!live && source === 'mine' && mine && (
          <div className="screening-run">
            <div>
              <strong>刚才的同步试玩</strong>
              {sessionRun?.revision === p.head ? (
                <span>
                  {refName(lookup(p, p.head)!)} · {sessionRun.summary}。
                  {stored === sessionRun.id
                    ? '已加入主版本回归。'
                    : p.auto?.enabled
                      ? '加入后会启动新一批自动优化。'
                      : '可留给下次自动优化检查进度是否退步。'}
                </span>
              ) : (
                <span>本次仅作回放。从起点亲自操作主版本，才能加入 RSI 回归检查。</span>
              )}
            </div>
            {sessionRun?.revision === p.head && (
              <Btn
                kind="tint"
                className="slim"
                icon={stored === sessionRun.id ? <Check /> : <Repeat2 />}
                disabled={stored === sessionRun.id}
                onClick={saveRun}
              >
                {stored === sessionRun.id ? '已加入回归' : '加入主版本回归'}
              </Btn>
            )}
          </div>
        )}
        {source === 'request' && request.explanation && request.a === a.id && request.b === b.id && !live && (
          <div className="observed-diff">{request.explanation}</div>
        )}
        <div className="compare-insight">
          <div className="insight-main">
            <div className="muted-label">
              <Split size={15} />
              {dual ? '演示依据' : c ? '三屏首次分歧' : '首次分歧'}
            </div>
            {live ? (
              <div>
                <b>所有画面正在接收同一组输入</b>
                <p>完成后可逐帧检查。按 P 可结束录制。</p>
              </div>
            ) : dual ? (
              <div>
                <b>
                  {revisions
                    .map((v, i) => slots[i] + ' · ' + cast(v.spec)[demonstration(v.spec).policy])
                    .join('　')}
                </b>
                <p>各用自己的操作路线，同步播放。切到「共享操作」可定位首次分歧。</p>
              </div>
            ) : earliest ? (
              <div className="first-marks">
                {compared.map(item => (
                  <button key={item.code} onClick={() => showFrame(item.frame)}>
                    <b>
                      {c ? item.code + '　' : ''}
                      {clock(s, item.frame, true)} · {item.change}
                      <ChevronRight size={15} />
                    </b>
                    {!c && (
                      <p>
                        第 {item.frame} 帧。{point ? '可逐帧查看或从此处接管操作。' : '点击直接跳到这一刻。'}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            ) : (
              <div>
                <b>当前操作未造成状态差异</b>
                <p>各版使用了相同按键。可尝试另一种策略，或接管角色试用新机制。</p>
              </div>
            )}
          </div>
          <div className="compare-diff">
            <b>{c ? '各版取舍' : a.spec.mission !== b.spec.mission ? '关键取舍' : '从 A 到 B'}</b>
            {c ? (
              <div className="stakes-list">
                {revisions.map((r, i) => (
                  <p key={r.id}>
                    <strong>{slots[i]}　</strong>
                    {i > 0 && r.spec.mission === a.spec.mission
                      ? diff(a.spec, r.spec).slice(0, 4).join(' · ')
                      : pitch(r.spec).stakes}
                  </p>
                ))}
              </div>
            ) : a.spec.mission !== b.spec.mission ? (
              <>
                <p>{pitch(b.spec).stakes}</p>
                <details>
                  <summary>查看 {delta.length} 项变更</summary>
                  <p>{delta.join(' · ')}</p>
                </details>
              </>
            ) : (
              <p>{delta.join(' · ') || '两边规则相同'}</p>
            )}
          </div>
        </div>
        {!live && (
          <div className="events-row">
            <div className="segment ab-switch">
              {slots.slice(0, tracks.length).map((x, i) => (
                <button key={x} aria-pressed={i === markSide} onClick={() => side(i)}>
                  {x}
                </button>
              ))}
            </div>
            <div className="event-stream">
              {picks.slice(0, 30).map((e, i) => (
                <button
                  className={'event-jump ' + e.tone}
                  key={i}
                  onClick={() => showFrame(e.frame)}
                  title={e.detail}
                >
                  <time>{clock(s, e.frame)}</time>
                  {e.title}
                </button>
              ))}
              {!picks.length && <span>从当前画面创作</span>}
            </div>
            <Btn kind="ghost" icon={<MapPin />} onClick={editHere}>
              从 {slots[markSide]} 定格修改
            </Btn>
          </div>
        )}
        <p className="help">
          {k === 'rally' && !live ? segmentSummary(state) + ' ' : ''}
          {dual ? '各自演示使用不同的脚本输入，不能作为同操作对照。' : '所有版本回放同一组操作。'}
          {sim ? '脚本按 ' + (pilot.id === a.id ? 'A' : 'B') + ' 版的规则生成。' : ''}
          画面和声音的差异不计入首次分歧。{live ? '' : '单次回放无法判断哪版更好玩。'}
        </p>
      </div>
      {exploring && <ExploreDialog anchor={selected} close={() => explore(false)} />}
      {montage && (
        <Montage
          versions={revisions}
          close={() => plan(false)}
          back={{ a: a.id, b: b.id, third: c?.id, style: 'dual', startAt: dual ? now : undefined }}
        />
      )}
    </main>
  )
}
