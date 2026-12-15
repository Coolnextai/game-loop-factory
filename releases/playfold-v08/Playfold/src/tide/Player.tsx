import { useEffect, useRef, useState, useReducer, type PointerEvent as PE } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Box,
  Check,
  Clapperboard,
  FastForward,
  Gamepad2,
  Image,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import {
  type Axis,
  type Design,
  chapterAct,
  roomName,
  axes,
  playbooks,
  partner,
  variant,
  challenge,
  twist,
  cast,
  species,
  doubleShore,
} from './design.ts'
import { weaveText, weaveName } from './weave.ts'
import { bow, weaveHint, voyageTip, currents, maneuvers, voyageText } from './voyage.ts'
import { graphic } from './art.ts'
import { portrait } from '../bell/art.ts'
import { Song } from './sound.ts'
import {
  tick,
  F,
  LEFT,
  RIGHT,
  JUMP,
  J,
  K,
  L,
  dialogue,
  inheritedEntry,
  instructions,
  suggestion,
  progressText,
  linked,
  canSkill,
  skillCost,
  type Game,
  type Entry,
} from './world.ts'
import { input, control, replay, type Approach } from './pilot.ts'
import { paint } from './paint.ts'
import { useAtlas } from './Film.tsx'
import { eligibility, targetedTrial, type Run, testRun, summarize, type Summary } from './survey.ts'
import './player.css'

export type Start = {
  d: Design
  title: string
  entry?: Entry
  seed?: number
  white?: boolean
  demo?: Approach
  prefix?: number[]
  hands?: boolean
  rehearsal?: boolean
  independent?: boolean
  blockoutOnly?: boolean
}
type Submit = (g: Game, trace: number[], entry: Entry, axis: Axis | 'like', note: string) => boolean
type Status = 'intro' | 'play' | 'pause' | 'end'
const key: Record<string, number> = {
  KeyA: LEFT,
  ArrowLeft: LEFT,
  KeyD: RIGHT,
  ArrowRight: RIGHT,
  KeyW: JUMP,
  ArrowUp: JUMP,
  Space: JUMP,
  KeyJ: J,
  KeyK: K,
  KeyF: F,
  KeyL: L,
}
const restart = (s: Start) => {
  const entry = s.entry || {},
    seed = s.seed ?? 17,
    history = s.prefix?.slice() || []
  const g = replay(s.d, seed, history, entry)
  return {
    g,
    entry,
    seed,
    history,
    auto: s.demo,
    assisted: !!s.demo || history.length > 0,
    bot: control(s.demo || 'keeper', seed),
    saved: false,
  }
}
export const seconds = (t: number) => {
  const n = Math.floor(t / 60)
  return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
}
import { windText, impulses } from './wind.ts'
import { actionText, describe, goalText } from './sigil.ts'
function controlLabel(g: Game) {
  if (g.voyage) return '直行'
  if (g.flight) return '航线'
  if (g.board) return '星术'
  switch (g.stage.verb) {
    case 'echo':
      return g.step ? '连印' : '留影'
    case 'counter':
      return '反震'
    case 'guide':
      return g.follow ? '停灯' : g.lock ? '接应' : '唤灯'
    case 'salvage':
      return '拾取 / 存'
  }
}
export function Player({
  start,
  onBack,
  onSubmit,
  blind,
  extra = false,
  inline = false,
  suspended = false,
}: {
  inline?: boolean
  suspended?: boolean
  extra?: boolean
  start: Start
  onBack?: () => void
  onSubmit?: Submit
  blind?: (run: Run, s: Summary) => void
}) {
  const { a, error } = useAtlas()
  const [state] = useState(() => ({
    run: restart(start),
    tune: new Song(),
    pressed: new Map<string, number>(),
    tap: 0,
    skip: 0,
    updated: 0,
  }))
  const [screen, show] = useState<Status>(
    state.run.g.screen === 'won' || state.run.g.screen === 'lost'
      ? 'end'
      : start.demo || start.hands
        ? 'play'
        : start.prefix?.length
          ? 'pause'
          : 'intro',
  )
  const [, rerender] = useReducer(v => v + 1, 0)
  const [sound, audio] = useState(false),
    [box, change] = useState(!!start.white),
    [speed, pace] = useState(1)
  const [read, openBook] = useState(false)
  const [comment, review] = useState(false),
    [tag, mark] = useState<Axis | 'like'>('like'),
    [note, type] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null),
    root = useRef<HTMLDivElement>(null)
  const { g, auto, assisted } = state.run
  // In a matched rule test, both sides explain controls and immediate
  // consequences but neither gives away a winning move after a pause.
  const instructionsHere = () =>
    g.voyage && start.independent ? voyageTip(g.voyage, g.t, true) : instructions(g)
  const active = screen === 'play',
    intro = screen === 'intro',
    over = screen === 'end',
    paused = screen === 'pause'
  const post = over && g.result === '双岸来信'
  const reveal = post && !read && !box
  const event = g.screen !== 'play' && g.screen !== 'won' && g.screen !== 'lost' && !auto
  const page = dialogue(g)
  const v = g.stage.verb,
    s = playbooks[v],
    long = !!g.voyage || linked(g) || !!g.board || !!g.flight,
    spoken = g.d.lines.sender
  const [touch, pad] = useState(() => matchMedia('(pointer:coarse),(max-width:950px)').matches)
  function clear() {
    state.pressed.clear()
    state.tap = 0
  }
  function update(n: Status) {
    clear()
    review(false)
    show(n)
    root.current?.focus({ preventScroll: true })
  }
  function reboot(opts?: Entry, previous = false) {
    openBook(false)
    if (previous) {
      const time =
        state.run.g.logs
          .slice()
          .reverse()
          .find(x => x.kind === 'begin')?.at || 0
      const trace = state.run.history.slice(0, time)
      state.run = {
        ...state.run,
        g: replay(start.d, state.run.seed, trace, state.run.entry),
        history: trace,
        saved: false,
        auto: undefined,
      }
    } else {
      const seed = opts?.lap ? state.run.seed + 97 : (start.seed ?? 17)
      state.run = restart({ ...start, prefix: [], demo: undefined, entry: opts || start.entry, seed })
    }
    pace(1)
    state.skip = 0
    update('play')
    rerender()
  }
  function toggleDemo(k?: Approach) {
    if (k) state.run = restart({ ...start, demo: k, prefix: [] })
    else state.run.auto = undefined
    pace(1)
    state.skip = 0
    update('play')
    rerender()
  }
  function move(bit: number, id: string) {
    if (!active || auto) return
    state.pressed.set(id, bit)
    state.tap |= bit
  }
  function touchButton(bit: number) {
    return {
      onPointerDown: (e: PE<HTMLButtonElement>) => {
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        move(bit, 'p' + e.pointerId)
      },
      onLostPointerCapture: (e: PE<HTMLButtonElement>) => state.pressed.delete('p' + e.pointerId),
      onClick: (e: { detail: number }) => {
        if (e.detail === 0) state.tap |= bit
      },
    }
  }
  function toggleAudio() {
    if (sound) {
      state.tune.mute()
      audio(false)
    } else if (state.tune.start()) {
      state.tune.cue('good')
      audio(true)
    }
  }
  function submit() {
    if (!onSubmit || !state.run.history.length || assisted) return
    if (onSubmit(g, state.run.history.slice(), state.run.entry, tag, note.trim())) {
      state.run.saved = true
      review(false)
      type('')
      rerender()
    }
  }
  useEffect(() => {
    const old = document.activeElement
    root.current?.focus({ preventScroll: true })
    return () => {
      state.tune.dispose()
      if (old instanceof HTMLElement) old.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    if (active && sound && !suspended && g.screen !== 'play') state.tune.speak(g)
    return () => state.tune.hush()
  }, [active, sound, suspended, g, g.screen, state])
  useEffect(() => {
    if (!active || suspended || !sound) state.tune.silence()
    return () => state.tune.silence()
  }, [active, suspended, sound, state, g])
  useEffect(() => {
    if (inline && suspended) {
      clear()
      if (active) show('pause')
    }
  }, [suspended, inline, active])
  useEffect(() => {
    function down(e: KeyboardEvent) {
      if (inline && (suspended || !root.current?.contains(e.target as Node))) return
      if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.code === 'Escape' && !e.repeat) {
        e.stopImmediatePropagation()
        e.preventDefault()
        if (comment) review(false)
        else if (active) update('pause')
        else if (onBack) onBack()
        else if (paused) update('play')
        return
      }
      if ((e.target as Element)?.closest('input,textarea,select') || comment) return
      if (reveal && !e.repeat && (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyJ')) {
        e.preventDefault()
        openBook(true)
        return
      }
      if (e.code === 'KeyP' && !e.repeat && !intro && !over) {
        e.preventDefault()
        update(active ? 'pause' : 'play')
        return
      }
      if (e.code === 'KeyR' && !e.repeat) {
        e.preventDefault()
        reboot()
        return
      }
      if (e.code === 'Enter' && !active && !over && e.target === root.current) {
        e.preventDefault()
        update('play')
        return
      }
      const bit = key[e.code]
      if (!bit || !active || (bit === F && !g.voyage?.sea.config.weave)) return
      if (
        bit === JUMP &&
        (e.target as Element)?.closest('button') &&
        e.code === 'Space' &&
        (e.target as Element).matches(':focus-visible')
      )
        return
      e.preventDefault()
      if (e.repeat) return
      if (auto) toggleDemo()
      state.pressed.set(e.code, bit)
      state.tap |= bit
    }
    const up = (e: KeyboardEvent) => {
      state.pressed.delete(e.code)
    }
    const sleep = () => {
      if (document.hidden && active) update('pause')
      clear()
    }
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    document.addEventListener('visibilitychange', sleep)
    return () => {
      window.removeEventListener('keydown', down, true)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
      document.removeEventListener('visibilitychange', sleep)
    }
  })
  useEffect(() => {
    if (!a || !canvas.current) return
    const c = canvas.current.getContext('2d')
    if (!c) return
    const quiet = matchMedia('(prefers-reduced-motion:reduce)').matches
    const render = () => {
      paint(c, state.run.g, a, { box, hud: true, quiet, independent: start.independent })
      c.canvas.dataset.frame = String(state.run.g.t)
    }
    render()
    if (!active) return
    let id = 0,
      last = performance.now(),
      buffer = 0
    function frame(now: number) {
      const r = state.run,
        g = r.g
      buffer += Math.min(120, now - last) * 0.06 * (r.auto ? speed : 1)
      last = now
      if (buffer >= 1) {
        let refresh = false
        for (; buffer >= 1; buffer--) {
          const before = g.screen,
            room = g.stage.i,
            atBoard = !!(g.board || g.flight || g.voyage)
          if (g.screen === 'won' || g.screen === 'lost') break
          let mask = state.tap
          for (const m of state.pressed.values()) mask |= m
          if (mask & F) mask = g.voyage?.sea.config.weave ? F : mask & ~F
          if (r.auto) mask = input(g, r.bot)
          state.tap = 0
          if (before !== 'play') {
            if (r.auto && (state.skip > 0 || state.tune.speaking)) {
              state.skip = Math.max(0, state.skip - 1)
              continue
            }
            if (!r.auto && !(mask & (J | K)) && g.prior === 0) continue
          }
          r.history.push(mask)
          const events = g.logs.length
          tick(g, mask)
          if (sound) state.tune.pulse(g)
          if (before !== g.screen || room !== g.stage.i || atBoard !== !!(g.board || g.flight || g.voyage)) {
            clear()
            refresh = true
            if (g.screen !== 'play') state.skip = 76
          }
          if (events !== g.logs.length) refresh = true
        }
        if (g.screen === 'won' || g.screen === 'lost') {
          render()
          show('end')
          rerender()
          return
        }
        if (refresh || now - state.updated > 90) {
          state.updated = now
          rerender()
        }
        render()
      }
      id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(id)
  }, [active, a, box, sound, speed, start.independent])
  const back = () => (onBack ? onBack() : reboot())
  const work = linked(g) && g.stage.verb === 'counter' ? '反震后立刻按 K，可追加一击' : s.why
  const voteOk =
    onSubmit &&
    !state.run.assisted &&
    state.run.history.length > 0 &&
    !state.run.saved &&
    !state.run.entry.solo
  const why = blind && !active && !intro ? eligibility(g, state.run.history, extra) : ''
  const finishTest = () => {
    if (!blind || why || assisted) return
    const run = testRun(g, state.run.history)
    blind(run, summarize(g, run))
  }
  const gift = (k: 'feather' | 'tide' | 'double') => inheritedEntry(g, k)
  const title = over ? g.result || g.reason : intro ? start.title : comment ? '反馈到下一轮' : '已暂停'
  return (
    <div
      className={inline ? 'td-player td-inline' : 'td-player'}
      onPointerDown={e => {
        if (inline && !(e.target as Element).closest('textarea,input,select,button'))
          root.current?.focus({ preventScroll: true })
      }}
      onBlur={e => {
        if (inline && !root.current?.contains(e.relatedTarget as Node | null)) {
          clear()
          if (active) show('pause')
        }
      }}
      data-screen={screen}
      data-layer={box ? 'blockout' : 'rendered'}
      data-mode={auto ? 'demo' : 'manual'}
      role={inline ? 'region' : 'dialog'}
      aria-modal={inline ? undefined : true}
      aria-label="试玩窗口"
      ref={root}
      tabIndex={-1}
    >
      <div className="td-tools">
        {onBack && (
          <button aria-label="关闭试玩" onClick={onBack}>
            <X />
            <span>{blind ? '返回盲测' : inline ? '结束试玩' : '返回画布'}</span>
          </button>
        )}
        <b>{start.title}</b>
        <span className="td-info">
          {state.run.entry.solo ? '独立原型' : g.duet ? '归潮回程' : chapterAct[g.stage.i]}　{seconds(g.t)}
        </span>
        <div />
        {start.blockoutOnly && <span>白模试跑</span>}
        {!blind && !start.blockoutOnly && (
          <button aria-label={box ? '切换实机' : '切换白模'} aria-pressed={box} onClick={() => change(!box)}>
            {box ? <Image /> : <Box />}
            <span>{box ? '看实机' : '看白模'}</span>
          </button>
        )}
        <button aria-label={sound ? '关闭声音' : '开启声音'} aria-pressed={sound} onClick={toggleAudio}>
          {sound ? <Volume2 /> : <VolumeX />}
        </button>
        <button aria-label="触控按键" aria-pressed={touch} onClick={() => pad(!touch)}>
          <Gamepad2 />
        </button>
        {auto && !over && (
          <button aria-label="演示速度" onClick={() => pace(speed === 1 ? 2 : speed === 2 ? 4 : 1)}>
            <FastForward />
            {speed}×
          </button>
        )}
        {auto && !over && (
          <button className="td-star" onClick={() => toggleDemo()}>
            接管
          </button>
        )}
        {active ? (
          <button aria-label="暂停试玩" onClick={() => update('pause')}>
            <Pause />
          </button>
        ) : paused && !comment ? (
          <button aria-label="继续试玩" onClick={() => update('play')}>
            <Play />
          </button>
        ) : (
          over && (
            <button aria-label="从头再来" onClick={() => reboot()}>
              <RotateCcw />
            </button>
          )
        )}
      </div>
      <div className="td-arena">
        <canvas
          width="1280"
          height="720"
          ref={canvas}
          data-progress={g.t}
          data-stage={g.stage.i}
          data-scene={g.screen}
          data-voyage={g.voyage?.sea.phase}
          data-helms={g.voyage && bow(g.voyage).keys}
          data-wind={g.flight?.index}
          data-casts={g.flight?.wing.casts}
          data-station={g.board?.index}
          data-actions={g.board?.path}
          aria-label={
            g.board || g.flight || g.voyage
              ? instructionsHere()
              : roomName(g.stage.i, g.port) + ' · ' + s.name
          }
        />
        {active && !event && !auto && !g.board && !g.flight && !g.voyage && (
          <div className="td-hint">
            <span>{instructions(g)}</span>
            {canSkill(g) && <b>K　{s.skill}</b>}
          </div>
        )}
        {active && !event && auto && (
          <div className="td-demo">
            <Clapperboard />
            脚本演示 · 按方向键接管
          </div>
        )}
        {active && (event || (auto && g.screen !== 'play')) && (
          <div className="td-choice">
            <div>
              <img
                src={graphic(
                  g.screen === 'vow' || g.screen === 'post'
                    ? 'tidelight'
                    : g.screen === 'forge' || g.screen === 'contract'
                      ? 'tidesmith'
                      : portrait(partner(g.d)),
                )}
                alt=""
              />
              <div>
                <strong>{page.name}</strong>
                <p>{page.text}</p>
              </div>
            </div>
            <div className="td-choice-buttons">
              <button
                className={g.screen === 'route' ? 'td-road-choice' : ''}
                disabled={!!auto || g.dust < page.cost}
                onClick={() => {
                  state.tap |= J
                }}
              >
                {g.screen === 'route' && <img alt="星落港" src={graphic('tideport')} />}
                <b>J　{page.yes}</b>
                <span>
                  {g.dust < page.cost ? '星砂不足　' : ''}
                  {page.a}
                </span>
              </button>
              <button
                className={g.screen === 'route' ? 'td-road-choice' : ''}
                disabled={!!auto}
                onClick={() => {
                  state.tap |= K
                }}
              >
                {g.screen === 'route' && (
                  <img alt="回音栈道" src={graphic(g.d.sky === 'dusk' ? 'bellnight' : 'belldusk')} />
                )}
                <b>K　{page.no}</b>
                <span>{page.b}</span>
              </button>
            </div>
          </div>
        )}
        {reveal && (
          <div className="td-postcard">
            <div>
              <strong>双岸来信</strong>
              <p>{suggestion(g)}</p>
            </div>
            <button className="td-star" onClick={() => openBook(true)}>
              查看结算
              <ArrowRight />
            </button>
          </div>
        )}
        {!active && !reveal && (
          <div className="td-curtain">
            <div className="td-dialog">
              <div className="td-art">
                <img
                  src={graphic(post ? 'tideletter' : portrait(over && g.saved ? partner(g.d) : g.d.hero))}
                  alt=""
                />
                <span>{post ? '阿璃的回信' : over && g.saved ? spoken : cast[g.d.hero]}</span>
              </div>
              <div className="td-dialog-body">
                <small>
                  {g.solo
                    ? '独立试玩'
                    : g.lap
                      ? '继承挑战 ' + (g.lap + 1)
                      : over
                        ? '此行记录'
                        : roomName(g.stage.i, g.port)}
                  　/　
                  {g.voyage
                    ? currents[g.voyage.sea.config.motion]
                    : g.flight
                      ? '风环试炼'
                      : g.board
                        ? '星台解谜'
                        : s.name}
                </small>
                <h2>{comment ? '反馈到下一轮' : title}</h2>
                {error ? (
                  <p role="alert">资源无法加载，请重新打开游戏。</p>
                ) : comment ? (
                  <div className="td-review">
                    <p>选择本次最值得改的地方。只保存在本项目，附上按键序列供复现。</p>
                    <select
                      value={tag}
                      aria-label="反馈方向"
                      onChange={e => mark(e.target.value as typeof tag)}
                    >
                      <option value="like">喜欢当前玩法</option>
                      {Object.entries(axes).map(([k, name]) => (
                        <option value={k} key={k}>
                          {name}
                        </option>
                      ))}
                    </select>
                    <textarea
                      value={note}
                      onChange={e => type(e.target.value)}
                      rows={2}
                      maxLength={240}
                      placeholder="补充感受，可留空"
                    />
                    <div className="td-actions">
                      <button onClick={() => review(false)}>返回</button>
                      <button className="td-star" onClick={submit}>
                        保存试玩
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p>
                      {over
                        ? suggestion(g)
                        : g.voyage
                          ? '同时引导双船避开暗礁，集齐两岸灯火。金灯多能带去星砂，青灯多或相等会获得护幕。'
                          : g.flight
                            ? '沿途蓄风，跳起来再按一次空格。在落地前按顺序穿过金环。'
                            : g.board
                              ? goalText(g.board.s.logic, g.board.s.rooms[g.board.index]) +
                                '。金环标出目标，亮起的星台会出现对勾。'
                              : intro
                                ? s.rule
                                : instructions(g)}
                    </p>
                    {!over && g.voyage && (
                      <div className="td-tips">
                        <div>
                          <b>← →</b> 操舵　<b>J</b> 直行　<b>L</b> 撤回　<b>空格</b> 重置
                        </div>
                        <div>{voyageText(g.voyage.sea.config)}。每次操作两船都前进一行。</div>
                        {g.voyage.sea.config.weave && (
                          <div>
                            <b>F 联动</b> {weaveText(g.voyage.sea.config.weave)}
                          </div>
                        )}
                        <div>金色菱形和青色圆珠都能点灯。红叉为暗礁，虚线指向可行航道。</div>
                      </div>
                    )}
                    {!over && g.board && (
                      <div className="td-tips">
                        <div>
                          <b>← →</b> 移动　 <b>L</b> 撤回　 <b>空格</b> 重置本段
                        </div>
                        {describe(g.board.s.logic).map((rule, i) => (
                          <div key={i}>{rule}</div>
                        ))}
                        <p>
                          每次按键算一步。少走几步可以多得一份星砂。
                          {g.board.s.logic.rules.some(c => c[2] === 'repeat')
                            ? '台下菱形预告灯灵下一步的位置。'
                            : ''}
                        </p>
                      </div>
                    )}
                    {!over && g.flight && (
                      <div className="td-tips">
                        <div>
                          <b>A / D</b> 跑动　<b>空格</b> 起跳 / 发力　<b>L</b> 回到起点
                        </div>
                        {windText(g.flight.wind.law).map((s, i) => (
                          <div key={i}>{s}</div>
                        ))}
                        <p>
                          按 J 显示航线。失误两次后可按 K
                          引航通过，但没有星砂奖励。学会的动作能沿用到整场冒险。
                        </p>
                      </div>
                    )}
                    {!over && !g.board && !g.flight && !g.voyage && (
                      <div className="td-tips">
                        <div>
                          <b>A / D</b>移动　　 <b>空格</b> 跳跃　　 <b>L</b> 护幕
                        </div>
                        <div>
                          <b>J</b> {s.loop.join(' → ')}
                        </div>
                        {long && (
                          <div>
                            <b>K</b> {s.skill} · {skillCost(g)} 星砂
                          </div>
                        )}
                        {g.d.wind && (
                          <p>
                            空中再按空格　{impulses[g.d.wind.law.impulse]}。{windText(g.d.wind.law)[0]}。
                          </p>
                        )}
                        {g.d[twist[v]] === variant[twist[v]] && g.stage.i !== 0 && <p>{challenge[v]}</p>}
                        {!intro && <p>{long ? work : species[g.stage.enemy].reply}</p>}
                      </div>
                    )}
                    {over && (
                      <div className="td-tips">
                        <div>
                          {seconds(g.t)}　完成 {g.closed.length} 段　{g.damage} 次受击
                        </div>
                        <div>
                          {g.dust} 星砂　{g.special} 次连技　{g.assists} 次同伴守护
                        </div>
                        {g.contract === 'complete' && (
                          <p>朱弦的委托已完成。{gift('double') ? '下一程可同时带两种加护。' : ''}</p>
                        )}
                        {g.contract === 'failed' && <p>朱弦的委托没能达成，押下的星砂留在了工坊。</p>}
                        {gift('tide') && doubleShore(g.d) && (
                          <p>
                            这次走过{roomName(4, g.port)}。继承再战，救下阿璃，再走{roomName(4, !g.port)}
                            可接信。
                          </p>
                        )}
                        {gift('tide') && (
                          <p>留下 {g.inherit} 枚潮印。每枚为再战增加 1 星砂，最多携带 6 份。</p>
                        )}
                      </div>
                    )}
                    <div className="td-actions">
                      {intro && (
                        <button className="td-star" disabled={!a} onClick={() => update('play')}>
                          <Play />
                          {a ? '开始试玩' : '加载中'}
                        </button>
                      )}
                      {paused && (
                        <button className="td-star" onClick={() => update('play')}>
                          <Play />
                          继续
                        </button>
                      )}
                      {intro && !blind && (
                        <button onClick={() => toggleDemo('keeper')} disabled={!a}>
                          <Clapperboard />
                          看演示
                        </button>
                      )}
                      {paused && auto && <button onClick={() => toggleDemo()}>从此处接管</button>}
                      {paused && !auto && (
                        <button onClick={() => reboot()}>
                          <RotateCcw />
                          重开
                        </button>
                      )}
                      {over && g.screen === 'lost' && (
                        <button className="td-star" onClick={() => reboot(undefined, true)}>
                          重试本段
                        </button>
                      )}
                      {over && !blind && gift('double') && (
                        <button className="td-star" onClick={() => reboot(gift('double'))}>
                          工坊回礼 · 双重加护
                        </button>
                      )}
                      {over && !blind && gift('tide') && (
                        <>
                          <button
                            className={gift('double') ? '' : 'td-star'}
                            onClick={() => reboot(gift('tide'))}
                          >
                            潮印 · {Math.min(6, 3 + g.inherit)} 星砂与护幕
                          </button>
                          <button onClick={() => reboot(gift('feather'))}>羽印 · 心火 +2</button>
                        </>
                      )}
                      {post && !box && <button onClick={() => openBook(false)}>重看结局</button>}
                      {over && (
                        <button onClick={() => reboot()}>
                          <RotateCcw />
                          再来一局
                        </button>
                      )}
                      {!!voteOk && (
                        <button onClick={() => review(true)}>
                          <ArrowUpRight />
                          反馈给 RSI
                        </button>
                      )}
                      {over && onBack && !blind && <button onClick={back}>回画布</button>}
                      {blind && !intro && (
                        <button className="td-star" disabled={!!why} onClick={finishTest}>
                          完成这版试玩
                          <ArrowRight />
                        </button>
                      )}
                    </div>
                    {blind && (
                      <p>
                        {intro
                          ? targetedTrial(g)
                            ? '从这段双船航线开始，自由选择路线。按 P 暂停可提前结束。'
                            : g.lap
                              ? '上局从星落港归来。这次请救下阿璃，走回音栈道，在鲸眠之门开始后交卷。'
                              : '建议通过前两段。按 P 暂停，可以提前结束本版。'
                          : why || '可以继续玩，也可以结束这版试玩。'}
                      </p>
                    )}
                    {state.run.saved && (
                      <p>
                        <Check size={15} /> 操作已保存
                      </p>
                    )}
                    {assisted && !intro && <p>含脚本输入，不计入手动反馈。</p>}
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="td-player-strip">
        <b>{progressText(g)}</b>
        <span>
          {g.solo ? '单段' : roomName(g.stage.i, g.port)}　·　
          {g.voyage
            ? '双航 ' + (g.voyage.sea.phase + 1)
            : g.flight
              ? '风环 ' + (g.flight.index + 1)
              : g.board
                ? '星台 ' + (g.board.index + 1)
                : s.name}
        </span>
        <div />
        <span>
          {g.contract === 'complete' ? '委托达成　' : g.contract === 'failed' ? '委托失败　' : ''}
          {g.health} 心火　{g.dust} 星砂
        </span>
        <span>
          {g.flight
            ? '空格 起跳 / 发力　L 重置'
            : g.board || g.voyage
              ? 'L 撤回　空格 重置'
              : (long ? 'K ' + s.skill + '　' : '') +
                'L ' +
                (g.cool ? Math.ceil(g.cool / 60) + ' 秒' : '护幕')}
        </span>
      </div>
      {active && !auto && !event && touch && (
        <div className="td-pad">
          <button aria-label="向左" {...touchButton(LEFT)}>
            <ArrowLeft />
          </button>
          <button aria-label="向右" {...touchButton(RIGHT)}>
            <ArrowRight />
          </button>
          {g.voyage?.sea.config.weave ? (
            <button
              aria-label={'F ' + weaveName(g.voyage.sea.config.weave)}
              {...touchButton(F)}
              className="td-weave"
            >
              F<span> 联动</span>
            </button>
          ) : (
            <div />
          )}
          <button
            aria-label={g.flight ? '跳跃或发力' : g.voyage ? '重置双航' : g.board ? '重置星台' : '跳跃'}
            {...touchButton(JUMP)}
          >
            {g.board || g.voyage ? '重置' : <ArrowUp />}
          </button>
          <button
            aria-label={g.flight ? '回到起点' : g.board || g.voyage ? '撤回一步' : '护幕'}
            {...touchButton(L)}
          >
            {g.flight ? '重置' : g.board || g.voyage ? '撤回' : <Shield />}
          </button>
          {long && (
            <button
              aria-label={
                g.voyage
                  ? maneuvers[g.voyage.sea.config.special]
                  : g.flight
                    ? '引航'
                    : g.board
                      ? actionText(g.board.s.logic, 'K')
                      : s.skill
              }
              {...touchButton(K)}
            >
              {g.voyage ? 'K 变轨' : 'K'}
            </button>
          )}
          <button className="td-star" aria-label="主动作" {...touchButton(J)}>
            J <span>{controlLabel(g)}</span>
          </button>
        </div>
      )}
      {touch && active && !event && g.voyage && (
        <div className="td-sea-line">
          {g.voyage.sea.config.weave ? weaveHint(g.voyage) + ' · ' : ''}
          {voyageText(g.voyage.sea.config)} · {instructionsHere()}
        </div>
      )}
      {!touch && active && !event && g.voyage && (
        <div className="td-keyline">
          ← → 操舵　 J 直行　 K 变轨　 {g.voyage.sea.config.weave ? 'F 联动　' : ''}L 撤回　 空格 重置　 P
          暂停
        </div>
      )}
      {!touch && active && !event && g.board && (
        <div className="td-keyline">
          A / D　移动　　 J / K　星术　　 L　撤回　　 空格　重置星台　　 P　暂停
        </div>
      )}
      {!touch && active && !event && g.flight && (
        <div className="td-keyline">
          A / D　跑动　　 空格　起跳 / 发力　　 J　航线　　 L　回到起点　　 P　暂停
        </div>
      )}
      {!touch && active && !event && !g.board && !g.flight && !g.voyage && (
        <div className="td-keyline">
          A / D　移动　　 空格　{g.d.wind ? '跳跃 / 发力' : '跳跃'}　　 J　{controlLabel(g)}　　{' '}
          {long ? 'K　连技　　 ' : ''}L　护幕　　 P　暂停　　 R　重开
        </div>
      )}
    </div>
  )
}
