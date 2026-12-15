import { InputContrast } from './InputContrast.tsx'
import { hints } from './commonInput.ts'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ArrowLeftRight,
  Check,
  ChevronDown,
  Columns2,
  FlaskConical,
  Gamepad2,
  HeartPulse,
  Lightbulb,
  Lock,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Unlock,
} from 'lucide-react'
import { useWorkshop } from './context.tsx'
import { useStudio } from '../studio.tsx'
import { useAtlas } from '../tide/Film.tsx'
import { Btn, message } from '../components/ui.tsx'
import {
  type Wind as Move,
  type Law,
  type Flight,
  windID,
  windText,
  windStatus,
  flightHint,
  shiftChoices,
  replayFlight,
  setupFrames,
  links,
  structure,
  startFlight,
  flightTick,
  planInput,
  goalRing,
} from '../tide/wind.ts'
import { flightStudy, flightDiff, solveCourse } from '../tide/aerobatics.ts'
import { drawFlight } from '../tide/windPaint.ts'
import { withWind } from '../tide/design.ts'
import { type AirLab, slots, branchNames, airReport, airLabel, generateAir } from './flightLab.ts'
import { labCompare, installLab, oldWings, nextGeneration, familiar } from './concepts.ts'
import { letter, dialogue } from './producer.ts'
import { block, writeEvent, complete, pending } from './line.ts'
import { remember } from './links.ts'

import { LabHistory } from './LabHistory.tsx'
import { AimPanel, AimHint, type Explorer } from './AimPanel.tsx'
import { type Trait, challenges } from './experience.ts'
export function LabSwitch() {
  const { p, talk, sample } = useWorkshop()
  const { pipeline } = useStudio()
  const sky = !!p.air
  const kind = sky ? '星台解谜' : '实时动作'
  const target = sky ? 'spire' : 'wind'
  return (
    <button
      className="iv-text iv-switch"
      onClick={() =>
        sample
          ? pipeline(target, undefined, 'lab')
          : talk(
              sky
                ? '换成星台解谜，灯灵慢两步，按 K 换位，点亮金环。'
                : '换成实时动作，落地蓄风，空中再按空格发力，想试三套招式。',
            )
      }
      title={sample ? '打开另一款样板' : '向制作人提出新的实验方向'}
    >
      <ArrowLeftRight />
      {sample ? '试试' : '改做'}
      {kind}
    </button>
  )
}

export function AirRoomView({ lab }: { lab: AirLab }) {
  const w = useWorkshop(),
    { p, go, compare, pick, update } = w
  const { toast } = useStudio()
  const [busy, run] = useState(false)
  const [error, fault] = useState('')
  const cancel = useRef<AbortController | null>(null)
  useEffect(() => () => cancel.current?.abort(), [])
  const list = lab.options,
    index = Math.max(0, Math.min(w.index, list.length - 1))
  const descriptions = hints(list)
  const chosen = list[index],
    pair = labCompare(p, index)
  const current = list.findIndex(o => p.d.wind && windID(o) === windID(p.d.wind))
  const lockKey =
    p.d.sigil && p.locks.includes('sigil')
      ? 'sigil'
      : p.locks.includes('wind')
        ? 'wind'
        : p.d.sigil
          ? 'sigil'
          : 'wind'
  const locked = p.locks.includes(lockKey)
  async function next(trait?: Trait, derive = false) {
    if (p.job || busy) return
    fault('')
    run(true)
    const signal = (cancel.current = new AbortController()).signal
    try {
      const brief = derive
        ? '保留这套动作，重新编排风环。'
        : trait
          ? '换目标。' + challenges[trait]
          : '换一批空中动作'
      const air = await generateAir(
        {
          derive,
          aim: trait ? [trait] : lab.aim,
          seed: crypto.getRandomValues(new Uint32Array(1))[0],
          generation: nextGeneration(p),
          brief,
          intent: lab.intent,
          exclude: oldWings(p),
          parent: chosen,
        },
        signal,
      )
      if (signal.aborted) return
      if (
        update(x =>
          dialogue(
            writeEvent(installLab(x, air), ['mix'], '重新发明动作', airLabel(lab.intent)),
            brief,
            airReport(air),
            'lab',
          ),
        )
      ) {
        pick(0)
        remember(q => q.delete('idea'))
        toast('保留主线，已生成另一组空中动作。')
      }
    } catch (e) {
      if (!signal.aborted) fault(message(e))
    } finally {
      if (!signal.aborted) run(false)
    }
  }
  return (
    <div className="iv-page iv-lab iv-air">
      <div className="iv-title">
        <div>
          <h1>玩法实验室</h1>
          <LabHistory busy={busy} />
          <LabSwitch />
        </div>
        <div className="iv-actions">
          <Btn
            icon={<RefreshCw className={busy ? 'spin' : ''} />}
            onClick={() => next()}
            disabled={busy || !!p.job}
            title="保持约束，在本机搜索另一组动作"
          >
            {busy ? '推演中' : '换一批'}
          </Btn>
          {pair && (
            <Btn icon={<Columns2 />} kind="tint" onClick={() => compare(pair)}>
              平行试玩
            </Btn>
          )}
        </div>
      </div>
      {error && (
        <p className="iv-error" role="alert">
          {error}
        </p>
      )}
      <div className="iv-choice" role="group" aria-label="原创动作提案">
        {list.map((item, i) => (
          <button
            key={i}
            aria-pressed={i === index}
            aria-label={'方案 ' + letter(i) + ' ' + item.name}
            onClick={() => {
              pick(i)
              fault('')
            }}
          >
            <b>{letter(i)}</b>
            <span>
              <strong>{item.name}</strong>
              <small title={descriptions[i]}>{descriptions[i]}</small>
            </span>
            {current === i && <em>主线</em>}
          </button>
        ))}
      </div>
      <InputContrast list={list} selected={index} />
      {current === -1 && (p.d.sigil || p.d.wind) && (
        <div className="iv-different">
          主线保留「{p.d.wind?.name || p.d.sigil?.name}」，与本轮提案不同。
          <button className="iv-text" onClick={() => w.play({ d: p.d })}>
            试玩当前主线 <ArrowUpRight />
          </button>
        </div>
      )}
      {!lab.derived && familiar(p, index) && (
        <p className="iv-different">这套动作曾在历史方案中出现。本轮变更了风环布局，请按关卡变体体验。</p>
      )}
      <Trial
        explore={{ aim: lab.aim, run: next, busy }}
        key={windID(chosen)}
        move={chosen}
        other={lab.parent || list[index ? 0 : 1]}
        locked={locked}
        active={current === index}
        id={index}
      />
      <div className="iv-tools">
        <span>
          {lab.derived ? '由动作反推风环　·　' : ''}本轮比较 {lab.examined} 组　·　{lab.passed}{' '}
          组通过验证　·　保留 {list.length} 套
        </span>
        <button
          className="iv-text"
          disabled={busy || !!p.job}
          title="先试飞，再把风环放在能到达的位置"
          onClick={() => next(undefined, true)}
        >
          按动作排关 <ArrowUpRight />
        </button>
        <button className="iv-text" disabled={!!p.job} onClick={() => update(x => block(x, lockKey))}>
          {locked ? <Lock /> : <Unlock />}
          {locked ? '解锁主线规则' : '锁定主线规则'}
        </button>
        <button className="iv-text" onClick={() => go('canvas')}>
          返回画布 <ArrowUpRight />
        </button>
      </div>
      <AirBench key={windID(chosen) + lab.generation} move={chosen} lab={lab} />
    </div>
  )
}
const clock = (t: number) => (t / 60).toFixed(2) + ' 秒'
const stages = ['试飞', '连环', '乘风']
const keyMap: Record<string, number> = {
  KeyA: 1,
  ArrowLeft: 1,
  KeyD: 2,
  ArrowRight: 2,
  ArrowUp: 4,
  KeyW: 4,
  Space: 4,
  KeyJ: 8,
  KeyL: 32,
}
type Run = {
  f: Flight
  demo: boolean
  shift: number
  cut: boolean
  failed: boolean
  paused: boolean
  slow: boolean
}
const open = (m: Move, index = 0): Run => ({
  f: startFlight(m, index),
  demo: false,
  cut: false,
  shift: 0,
  failed: false,
  paused: false,
  slow: false,
})
const snapshot = (s: Run) => ({
  done: s.f.done,
  hud: windStatus(s.f),
  hint: flightHint(s.f),
  index: s.f.index,
  guide: s.f.guide,
  demo: s.demo,
  shift: s.shift,
  cut: s.cut,
  failed: s.failed,
  paused: s.paused,
  slow: s.slow,
  attempts: s.f.wing.casts,
})
export function Trial({
  move,
  other,
  active,
  locked,
  id,
  explore,
}: {
  explore: Explorer
  move: Move
  other?: Move
  active: boolean
  locked: boolean
  id: number
}) {
  const { p, go, talk, play, stage, pausedUI } = useWorkshop()
  const { a, error } = useAtlas()
  const [checks, proof] = useState<'rule' | 'proof' | 'aim'>(explore.draft?.tab || 'rule')
  const [passed, earn] = useState<number[]>([])
  const [compare, see] = useState<null | number>(null)
  const state = useRef<Run>(open(move))
  const [status, report] = useState(() => snapshot(state.current))
  const recent = useRef('')
  const el = useRef<HTMLCanvasElement>(null)
  const down = useRef(new Map<string, number>()),
    tap = useRef(0)
  const m = flightStudy(move),
    l = move.law
  const i = status.index,
    r = move.routes[i]
  const law = windText(l),
    design = withWind(p.d, move)
  const sample = useMemo(() => shiftChoices.map(n => replayFlight(move, i, r.plan, n).done), [move, r, i])
  const delta = useMemo(() => (other ? flightDiff(l, other.law) : 0), [other, l])
  function sync() {
    const next = snapshot(state.current)
    const key = JSON.stringify(next)
    if (key !== recent.current) {
      report(next)
      recent.current = key
    }
    if (el.current) {
      const f = state.current.f
      el.current.dataset.frame = String(f.frame)
      el.current.dataset.casts = String(f.wing.casts)
    }
  }
  function clear() {
    down.current.clear()
    tap.current = 0
  }
  function reset(n: number, demo = false, shift = 0, cut = false) {
    clear()
    state.current = { ...open(move, n), demo, slow: state.current.slow, cut, shift }
    report(snapshot(state.current))
    recent.current = ''
    see(null)
    el.current?.focus({ preventScroll: true })
  }
  function act(bit: number, key: string) {
    const s = state.current
    if (bit === 8) {
      s.f.guide = !s.f.guide
      sync()
      return
    }
    if (bit === 32) {
      reset(s.f.index)
      return
    }
    if (s.f.done || s.failed) reset(s.f.index)
    const run = state.current
    if (run.demo) {
      run.demo = false
      run.cut = false
      run.shift = 0
    }
    if (run.paused) run.paused = false
    down.current.set(key, bit)
    tap.current |= bit
    sync()
  }
  function press(bit: number) {
    return {
      onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        el.current?.focus({ preventScroll: true })
        act(bit, 'p' + e.pointerId)
      },
      onLostPointerCapture: (e: React.PointerEvent<HTMLButtonElement>) => {
        down.current.delete('p' + e.pointerId)
      },
      onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
        down.current.delete('p' + e.pointerId)
      },
      onClick: (e: React.MouseEvent) => {
        if (e.detail === 0) {
          act(bit, 'keyboard')
          down.current.delete('keyboard')
        }
      },
    }
  }
  useEffect(() => {
    if (pausedUI || !a) {
      clear()
      return
    }
    function key(e: KeyboardEvent) {
      if (
        e.isComposing ||
        e.defaultPrevented ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        (e.target as Element)?.closest('textarea,input,select,[contenteditable],[role="dialog"]')
      )
        return
      if (!keyMap[e.code] || (e.code === 'Space' && (e.target as Element)?.closest('button,summary'))) return
      e.preventDefault()
      if (!e.repeat) act(keyMap[e.code], e.code)
    }
    function up(e: KeyboardEvent) {
      down.current.delete(e.code)
    }
    function blur() {
      clear()
      const s = state.current
      if (!s.f.floor || s.demo) {
        s.paused = true
        sync()
      }
    }
    window.addEventListener('keydown', key)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    const c = el.current?.getContext('2d')
    const quiet = matchMedia('(prefers-reduced-motion:reduce)').matches
    let last = performance.now(),
      id = 0,
      budget = 0,
      drawn = 0
    function frame(t: number) {
      const s = state.current,
        f = s.f
      budget += Math.min(80, Math.max(0, t - last)) * 0.06 * (s.slow ? 0.5 : 1)
      last = t
      let changed = false
      while (budget >= 1) {
        budget--
        if (s.paused || s.failed || f.done || document.hidden) continue
        let mask = tap.current
        for (const n of down.current.values()) mask |= n
        tap.current = 0
        if (s.demo) mask = planInput(l, goalRing(f).plan, f.frame, s.shift)
        if (!s.demo && !mask && f.frame === 0) continue
        flightTick(f, mask, s.cut ? 'link' : 'none')
        changed = true
        if (f.done && !s.demo) earn(xs => (xs.includes(f.index) ? xs : [...xs, f.index]))
        if (s.demo && (f.retry || f.frame > setupFrames(l) + goalRing(f).plan.fire + 102) && !f.done)
          s.failed = true
      }
      if (changed) sync()
      if (c && a && (changed || t - drawn > 39)) {
        drawFlight(c, f, a, p.d.hero, t * 0.06, { quiet, guide: s.demo || !!f.guide })
        drawn = t
      }
      id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(id)
      clear()
      window.removeEventListener('keydown', key)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [a, pausedUI, move, p.d.hero])
  const switchState = (k: 'slow' | 'paused') => {
    const s = state.current
    s[k] = !s[k]
    sync()
    el.current?.focus({ preventScroll: true })
  }
  const caption = status.failed
    ? '错过风环'
    : status.done
      ? status.demo
        ? '航线已复现'
        : '完成穿环'
      : status.paused
        ? '已暂停'
        : status.hint
  const ready = status.done || status.failed
  const interrupt = status.demo && !ready && !status.paused
  return (
    <>
      <div className="iv-lab-body">
        <div className="iv-stage">
          <div className="iv-scenes" role="group" aria-label="选择风环">
            {move.routes.map((r, j) => (
              <button key={j} aria-pressed={i === j} onClick={() => reset(j)}>
                {passed.includes(j) ? <Check /> : '0' + (j + 1)}　{stages[j]}
                <small>{r.gates.length} 环</small>
              </button>
            ))}
          </div>
          <div className="iv-playfield">
            <canvas
              width="1280"
              height="720"
              tabIndex={0}
              ref={el}
              data-solved={status.done}
              data-level={i + 1}
              data-failed={status.failed}
              aria-label={move.name + '，' + caption + '。方向键跑动，空格起跳或发力。'}
            />
            {!a && <b>{error ? '美术载入失败，请重试。' : '正在加载云海…'}</b>}
          </div>
          <div className="iv-keys iv-flightkeys">
            <button className="is-arrow" aria-label="向左跑" {...press(1)}>
              <kbd>
                <ArrowLeft />
              </kbd>
            </button>
            <button className="is-arrow" aria-label="向右跑" {...press(2)}>
              <kbd>
                <ArrowRight />
              </kbd>
            </button>
            <button className="is-power" aria-label="起跳或发力" {...press(4)}>
              <kbd>空格</kbd>
              <span>起跳 / 发力</span>
            </button>
            <button onClick={() => act(8, 'hint')} aria-pressed={status.guide} aria-label="参考航线">
              <Lightbulb />
              航线
            </button>
          </div>
          <div className="iv-history">
            <div aria-live="polite">
              {ready || status.paused
                ? caption
                : status.demo
                  ? status.cut
                    ? '删去连招 · 按方向键接管'
                    : status.shift
                      ? '发力' + (status.shift < 0 ? '提前' : '延后') + Math.abs(status.shift) + ' 帧'
                      : '演示中 · 按方向键接管'
                  : status.attempts
                    ? '已发力 ' + status.attempts + ' 次　L 重置'
                    : '按住方向跑动　空格跳跃'}
            </div>
            <button aria-pressed={status.slow} onClick={() => switchState('slow')}>
              {status.slow ? '恢复原速' : '半速练习'}
            </button>
            <button onClick={() => reset(i)}>
              <RotateCcw />
              重置
            </button>
            <button
              onClick={() =>
                interrupt || (status.paused && !ready) ? switchState('paused') : reset(i, true)
              }
            >
              {interrupt ? <Pause /> : <Play />}
              {interrupt ? '暂停' : status.paused && !ready ? '继续' : '演示'}
            </button>
          </div>
          {ready && (
            <div className="iv-windresult">
              <span>
                {status.failed ? '这组输入没有通过。' : '按键已穿过所有风环。'}
                {status.demo ? '试试自己操作。' : ''}
              </span>
              <button
                className="iv-text"
                onClick={() =>
                  status.demo || status.failed
                    ? reset(i)
                    : i < 2
                      ? reset(i + 1)
                      : explore.draft
                        ? explore.draft.submit()
                        : play({ d: design })
                }
              >
                {status.demo || status.failed
                  ? '亲自试试'
                  : i < 2
                    ? '下一关'
                    : explore.draft?.label || '试玩主线'}{' '}
                <ArrowRight />
              </button>
            </div>
          )}
        </div>
        <div className="iv-spec">
          <div className="iv-tabs">
            <button onClick={() => proof('rule')} aria-pressed={checks === 'rule'}>
              玩法规则
            </button>
            <button onClick={() => proof('aim')} aria-pressed={checks === 'aim'}>
              体验目标
            </button>
            <button onClick={() => proof('proof')} aria-pressed={checks === 'proof'}>
              验证记录
            </button>
          </div>
          {checks === 'aim' ? (
            <AimPanel current={move} explore={explore} />
          ) : checks === 'rule' ? (
            <>
              <AimHint aim={explore.aim} open={() => proof('aim')} />
              <div className="iv-list">
                {law.map((t, i) => (
                  <div key={i}>
                    <small>{['01　储备', '02　发力', '03　连招'][i]}</small>
                    <b>{t}</b>
                  </div>
                ))}
              </div>
              <p>
                从绿色标记附近起跳，在空中发力。
                {r.gates.length === 2 ? '按顺序穿过两个金环，中途不能落地。' : '穿过金环后即可完成试飞。'}
              </p>
              <p className="iv-guide">
                按住方向跑动，空格跳跃。按 J 看参考航线，L 回到起点。这套动作也能在后续冒险中使用。
              </p>
              <button
                className="iv-text"
                onClick={() =>
                  explore.draft ? explore.draft.write() : talk('在方案 ' + letter(id) + ' 上，')
                }
              >
                {explore.draft ? '继续描述想法' : '让制作人修改'} <ArrowUpRight />
              </button>
            </>
          ) : (
            <>
              <div className="iv-testnumbers">
                <span>
                  航线复现 <strong>3 / 3</strong>
                </span>
                <span>
                  这关操作时间 <strong>{clock(m.times[i])}</strong>
                </span>
                <span>
                  发力时机偏移后通过 <strong>{m.risk} / 18</strong>
                </span>
                {other && (
                  <span>
                    相同按键位置不同 <strong>{delta}%</strong>
                  </span>
                )}
              </div>
              <b>去掉连招会怎样？</b>
              <p>
                照原样操作，{m.link} 条航线失效。第 {i + 1} 关{m.rooms[i].needed ? '过不了。' : '仍可通过。'}
                可能有别的解法。
              </p>
              <button className="iv-text" onClick={() => reset(i, true, 0, true)}>
                <Play />
                暂时去掉「{links[l.link]}」并复放
              </button>
            </>
          )}
          <div className="iv-ctas">
            {explore.draft ? (
              <Btn
                kind="primary"
                icon={<ArrowRight />}
                disabled={explore.busy}
                onClick={explore.draft.submit}
              >
                {explore.draft.label}
              </Btn>
            ) : active ? (
              <Btn icon={<Gamepad2 />} kind="primary" onClick={() => play({ d: design })}>
                试玩主线
              </Btn>
            ) : (
              <Btn kind="primary" disabled={!!p.job || locked} onClick={() => stage(design)} icon={<Check />}>
                {locked ? '主线已锁定' : '接入主线'}
              </Btn>
            )}
            {!active && !explore.draft && (
              <Btn onClick={() => play({ d: design })} icon={<Gamepad2 />}>
                试玩
              </Btn>
            )}
            {!active && !explore.draft && complete(p) && !p.job && !pending(p) && !locked && (
              <button className="iv-text iv-wide" onClick={() => stage(design, true)}>
                先交给 RSI 复验 <ArrowRight />
              </button>
            )}
          </div>
        </div>
      </div>
      {!explore.draft && (
        <div className="iv-audit iv-windaudit">
          <div>
            <span>
              <FlaskConical />
              设计师实验
            </span>
            <button className="iv-text" onClick={() => go('fun')}>
              <HeartPulse />
              玩家更喜欢哪版？
              <ArrowRight />
            </button>
          </div>
          <details>
            <summary>
              如果发力早一点或晚一点，结果会变吗？
              <ChevronDown />
            </summary>
            <p>
              以同一套动作和路线为基准，仅改变第二次按空格的时机。每帧约 16.7
              毫秒。点选一个偏移量可以直接复放。
            </p>
            <div className="iv-paths">
              {shiftChoices.map((shift, j) => (
                <button
                  key={shift}
                  aria-pressed={compare === shift}
                  onClick={() => {
                    reset(i, true, shift)
                    see(shift)
                  }}
                >
                  <Play />
                  {shift < 0 ? '早' : '晚'} {Math.abs(shift)} 帧　<b>{sample[j] ? '通过' : '错过'}</b>
                </button>
              ))}
            </div>
          </details>
          <details>
            <summary>
              没有看过答案的策略表现如何？
              <ChevronDown />
            </summary>
            <p>
              固定三段风环，每关给每种策略六次机会，每次最多五秒。观察位置再发力通过 {m.adapt} /
              18，连续起跳通过 {m.hasty} / 18，随机按键通过 {m.noise} /
              18。命中率差异可提示容错与操作问题，无法替代玩家评价。
            </p>
          </details>
        </div>
      )}
    </>
  )
}
function AirBench({ lab, move }: { lab: AirLab; move: Move }) {
  const { p, update, pick, talk } = useWorkshop()
  const [law, edit] = useState<Law>(move.law)
  const [error, fault] = useState('')
  function revise() {
    try {
      if (structure(law) === structure(move.law)) throw Error('先改变一个动作条件。')
      const candidate = solveCourse(law, move.routes)
      if (!candidate || flightDiff(law, move.law) < 2)
        throw Error('目前无法证明新动作能通过三段风环，或在相同操作下轨迹差异过小。已保留原版。')
      candidate.name = candidate.name + ' · 改'
      const intent = {
        ...lab.intent,
        set: { ...lab.intent.set },
        avoid: lab.intent.avoid.filter(x => !slots.some(k => k + '.' + law[k] === x)),
      }
      for (const k of slots) if (law[k] !== move.law[k]) delete intent.set[k]
      const { courses: _layout, ...fixed } = lab
      const air: AirLab = {
        ...fixed,
        intent,
        parent: move,
        brief: windText(law).join('，'),
        options: [move, candidate],
        generation: nextGeneration(p),
        source: 'manual',
        examined: 2,
        passed: 2,
        twins: 0,
      }
      if (update(x => writeEvent(installLab(x, air), ['mix'], '固定风环改写动作', air.brief))) {
        pick(1)
        document.querySelector('.pf-lab .pf-scroll')?.scrollTo(0, 0)
      }
    } catch (e) {
      fault(message(e))
    }
  }
  return (
    <details className="iv-bench">
      <summary>
        手动改写动作　<small>固定风环对照</small>
        <ChevronDown />
      </summary>
      <p>保持三个关卡的风环和判定范围，重新求解每段飞行。通过后原版为 A，改版为 B。</p>
      <div className="iv-windfields">
        {slots.map((k, i) => (
          <label key={k}>
            {['蓄能方式', '空中发力', '连招时机', '连招效果'][i]}
            <select
              aria-label={['蓄能方式', '空中发力', '连招时机', '连招效果'][i]}
              value={law[k]}
              onChange={e => {
                edit({ ...law, [k]: e.target.value })
                fault('')
              }}
            >
              {Object.entries(branchNames[k]).map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="iv-bench-buttons">
        <button className="iv-text" onClick={() => edit(move.law)}>
          <RotateCcw />
          还原
        </button>
        <Btn kind="tint" disabled={!!p.job} onClick={revise}>
          复验并对照
        </Btn>
      </div>
      {error && (
        <p role="alert" className="iv-error">
          {error}
          <button className="iv-text" onClick={() => talk('重新设计风环，' + windText(law).join('，'))}>
            让制作人重排风环
          </button>
        </p>
      )}
    </details>
  )
}
