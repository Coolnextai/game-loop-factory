import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  Check,
  ChevronDown,
  LockKeyhole,
  Maximize2,
  RotateCcw,
  Route,
  Settings2,
  Unlock,
} from 'lucide-react'
import { Still } from '../bell/Player.tsx'
import { Btn, IconBtn } from '../components/ui.tsx'
import { Board } from './Board.tsx'
import { useLine } from './context.tsx'
import { type Spec, type Voice, signature, limits, choices, names, playStyle } from '../bell/rules.ts'
import type { Review } from '../bell/review.ts'
import { type NodeId, statusOf, validReview, toggleLock } from './flow.ts'
import { canvasState, resultIndex, modeText, steps, type Action } from './lens.ts'
import { Rehearsal } from './Rehearsal.tsx'
import { Evolution } from './Evolution.tsx'
import { Selection } from './Selection.tsx'
import { Adopt } from './Review.tsx'

type Signal = { kind: 'step'; n: number } | { kind: 'compare'; key: string }
export type LabState = ReturnType<typeof canvasState> & {
  spec: Spec
  zoom: boolean
  focus: (mode: boolean) => void
  review?: Review
  preview: (spec?: Spec) => void
  reset: () => void
  pickReview: (round: number) => void
  ask: () => void
  explain: () => void
  frozen: boolean
  carry?: string
  signal?: Signal
  cue?: Action
  showCue: (a?: Action) => void
  dispatch: (action?: Signal) => void
}
import { moveTo, ZoomSwitch } from './Transport.tsx'
export function Lab({
  controls,
  foot,
  draw,
  visual,
  frozen,
}: {
  controls: (toggle: ReactNode, override?: ReactNode) => ReactNode
  foot: ReactNode
  draw: (id: NodeId, trial?: Spec) => ReactNode
  visual: (spec: Spec) => ReactNode
  frozen: boolean
}) {
  const { b, selected, inspect, live, edit, scope } = useLine()
  const { zoom } = scope
  const [signal, signalTo] = useState<Signal>()
  const [cue, showCue] = useState<Action>()
  const [round, pick] = useState(() => {
    const n = Number(new URLSearchParams(location.search).get('round'))
    return b.reviews.some(x => x.cycle === n) && !b.job && !b.paused ? n : 0
  })
  const [request, confirm] = useState<{ r: Review; i: number }>()
  const [evidenceFor, explain] = useState<string>()
  const [transition, animate] = useState(false)
  const [trial, show] = useState<{ owner: string; spec: Spec }>()
  const timer = useRef(0)
  const last = b.reviews[0]
  const review = b.reviews.find(r => r.cycle === round) ?? last
  const design = [b.id, b.head, b.goal, b.mode, b.locks.join('-'), last?.cycle, signature(b.draft)].join('|')
  const previously = useRef(design)
  const owner = design + '|' + review?.cycle
  const showing = !!review && evidenceFor === owner && !b.job && !b.paused
  const baseline = review && review !== last ? review.candidates[resultIndex(review)].spec : b.draft
  const activeSpec = !b.job && !b.paused && trial?.owner === owner ? trial.spec : baseline
  // Carry forward the rule chosen by the last completed round while the batch is still provisional.
  const base = b.job && b.mode === 'auto' ? live?.batch?.base : undefined
  const spec = base || activeSpec
  const carry = base && signature(base) !== signature(b.draft) ? '批内更新' : undefined
  const status = canvasState(b, activeSpec, review)
  useEffect(() => {
    scope.status(status.editing ? status.name : '')
  }, [status.editing, status.name])
  useEffect(() => () => scope.status(''), [])
  const pickReview = (n: number) => {
    pick(n)
    show(undefined)
    try {
      const url = new URL(location.href)
      if (n && n !== last?.cycle) url.searchParams.set('round', String(n))
      else url.searchParams.delete('round')
      history.replaceState(null, '', url)
    } catch {}
  }
  const reset = () => pickReview(0)
  const preview = (v?: Spec) =>
    !v || signature(v) === signature(baseline) ? show(undefined) : show({ owner, spec: v })
  const focus = (on: boolean) => {
    if (on === zoom) return
    inspect()
    animate(true)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => animate(false), 330)
    scope.change(on)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (b.job || previously.current !== design) {
      reset()
      confirm(undefined)
      explain(undefined)
    } else if (trial && trial.owner !== owner) reset()
    previously.current = design
  }, [owner, b.job?.token])
  useEffect(() => {
    if (selected && selected !== 'loop' && selected !== 'test' && zoom) {
      focus(false)
      inspect(selected)
    }
  }, [selected, zoom])
  useEffect(() => {
    if ((!zoom && !status.editing) || selected || request || showing || frozen) return
    function key(e: KeyboardEvent) {
      if ((e.target as Element)?.closest('input,select,textarea,[role="dialog"]')) return
      if (e.key === 'Escape') {
        if (status.editing) reset()
        else focus(false)
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  function dispatch(command?: Signal) {
    if (command) {
      if (command.kind === 'compare') {
        focus(true)
        showCue(undefined)
        window.setTimeout(() => moveTo('test'), 350)
      }
    }
    signalTo(command)
  }
  useEffect(() => {
    showCue(undefined)
  }, [signature(spec), owner])
  const state: LabState = {
    carry,
    signal,
    cue,
    showCue,
    dispatch,
    ...status,
    spec,
    zoom,
    focus,
    review,
    preview,
    pickReview,
    reset,
    ask: () => {
      if (review && status.available) confirm({ r: review, i: status.index })
    },
    explain: () => explain(owner),
    frozen: frozen || !!request || showing || !!selected || !!b.job,
  }
  const active = validReview(b, last)
  const running = !!b.job && !!live?.batch
  return (
    <>
      <Board
        positions={b.layout}
        compactPositions={b.compactLayout}
        change={(pos, compact) => edit(p => (compact ? { ...p, compactLayout: pos } : { ...p, layout: pos }))}
        select={inspect}
        close={() => inspect()}
        active={selected}
        live={live?.node}
        feedback={
          running ? '正在复验' : active ? (last.applied ? '已更新玩法' : '反馈至玩法设计') : '回到玩法设计'
        }
        openFeedback={() => {
          if (!zoom) focus(true)
          else inspect('loop')
        }}
        lab={{
          focus: zoom,
          content: <Evolution lab={state} />,
          open: () => (zoom ? inspect('test') : focus(true)),
          busy: running,
          change: transition,
        }}
        render={id =>
          id === 'loop' ? (
            <Design lab={state} diagram={visual(spec)} />
          ) : id === 'test' ? (
            <Rehearsal lab={state} />
          ) : (
            draw(id, status.editing || carry ? spec : undefined)
          )
        }
        controls={
          <>
            {controls(
              <ZoomSwitch zoom={zoom} focus={focus} />,
              status.editing ? (
                <Btn kind="tint" className="lc-cancel" onClick={reset} icon={<RotateCcw />}>
                  {status.archived ? '退出回看' : '退出预览'}
                </Btn>
              ) : undefined,
            )}
            <div className="lc-jump" role="group" aria-label="画布定位">
              <button onClick={() => moveTo('loop')}>玩法设计</button>
              <button onClick={() => moveTo('test')}>
                {status.editing && !status.archived ? '推演试案' : '平行推演'}
              </button>
              <button onClick={() => moveTo('evolve')}>
                {status.archived ? '复验记录' : status.editing ? '对测与选版' : '自动进化'}
              </button>
            </div>
          </>
        }
        foot={foot}
      />
      {showing && review && <Selection lab={state} review={review} close={() => explain(undefined)} />}
      {request && <Adopt inline review={request.r} index={request.i} close={() => confirm(undefined)} />}
    </>
  )
}

const voices: Voice[] = ['duet', 'tide', 'free']
function Values({ lab }: { lab: LabState }) {
  const { b, edit } = useLine()
  const { spec, preview } = lab
  const [draft, put] = useState<Partial<Spec>>({})
  useEffect(() => put({}), [signature(spec)])
  const fields = ['dash', 'stay', 'pulse'] as const
  return (
    <div className="lc-values">
      {fields.map(k => {
        const [min, max, step, name, unit] = limits[k],
          n = draft[k] ?? spec[k]
        const locked = b.locks.includes(k)
        const commit = (v: number) => {
          put({})
          if (v !== spec[k]) preview({ ...spec, [k]: v })
        }
        return (
          <div key={k}>
            <span>{name}</span>
            <input
              aria-label={'试调' + name}
              type="range"
              disabled={locked || !!b.job || !!b.paused || lab.archived}
              min={min}
              max={max}
              step={step}
              value={n}
              onChange={e => put({ [k]: +e.currentTarget.value })}
              onPointerUp={e => commit(+e.currentTarget.value)}
              onPointerCancel={() => put({})}
              onKeyUp={e => commit(+e.currentTarget.value)}
              onBlur={e => {
                if (draft[k] !== undefined) commit(+e.currentTarget.value)
              }}
            />
            <output>{unit === '帧' ? (n / 60).toFixed(2) + 's' : n + ' px'}</output>
            <IconBtn
              label={(locked ? '解锁' : '锁定') + name}
              disabled={!!b.job || !!b.paused || lab.editing}
              aria-pressed={locked}
              onClick={() => edit(p => toggleLock(p, k))}
            >
              {locked ? <LockKeyhole /> : <Unlock />}
            </IconBtn>
          </div>
        )
      })}
    </div>
  )
}

function Design({ lab, diagram }: { lab: LabState; diagram: ReactNode }) {
  const { b, inspect, live, play } = useLine()
  const { editing, spec: s, zoom, focus, preview } = lab
  const cannot = lab.archived || !!b.job || b.mode === 'auto' || !!b.paused || b.locks.includes('voice')
  const phase = statusOf(b, 'loop', live)
  const ready = phase === '已完成' || phase === '已通过'
  const rule = (v: Voice) => preview({ ...s, voice: v })
  const label = lab.archived
    ? '正在回看历史方案，退出回看后可编辑'
    : cannot
      ? b.locks.includes('voice')
        ? '收弦规则已锁定'
        : b.mode === 'auto'
          ? '全自动模式由系统选版'
          : '当前批次结束后可编辑'
      : '切换规则只预览效果，确认后才会写入'
  const jump = () => inspect('loop')
  return (
    <>
      <div className="fl-node-top lc-title">
        <Route />
        <b>玩法设计</b>
        <span className="fl-flex" />
        {editing || lab.carry ? (
          <small className="lc-active">{lab.carry || lab.name}</small>
        ) : !ready ? (
          <small className="lc-active">{phase}</small>
        ) : (
          <small className="fl-by">{zoom ? '主游戏设计师' : '主设计师'}</small>
        )}
        {zoom ? (
          <IconBtn label="编辑当前玩法" onClick={jump}>
            <Settings2 />
          </IconBtn>
        ) : (
          <IconBtn label="放大玩法设计" onClick={() => focus(true)}>
            <Maximize2 />
          </IconBtn>
        )}
      </div>
      <div className={'lc-diagram lc-' + s.voice}>
        {lab.cue ? (
          <div className="lc-demo">
            <Still spec={s} frame={lab.cue.take} box label={steps[lab.cue.index] + '白模'} />
            <button aria-label="返回玩法示意图" onClick={() => lab.showCue()}>
              <RotateCcw />
            </button>
            <span>{lab.cue.note}</span>
          </div>
        ) : (
          diagram
        )}
      </div>
      <div className="lc-chain" role="group" aria-label="定位核心循环">
        {steps.map((word, i) => (
          <div key={word}>
            <button
              onClick={() => lab.dispatch({ kind: 'step', n: i })}
              aria-pressed={lab.cue?.index === i}
              title={'跳到' + word + '这一帧'}
            >
              {word}
            </button>
            {i < 3 && <ArrowRight />}
          </div>
        ))}
      </div>
      <div className="lc-style lc-control" title={label}>
        <select
          value={s.voice}
          disabled={cannot}
          aria-label="预览收弦规则"
          onChange={e => rule(e.currentTarget.value as Voice)}
        >
          {voices.map(v => (
            <option key={v} value={v}>
              {choices.voice[v]}
            </option>
          ))}
        </select>
        <ChevronDown />
        <IconBtn label="编辑核心玩法" onClick={jump}>
          <Settings2 />
        </IconBtn>
      </div>
      <div className="lc-style-description">{modeText[s.voice]}</div>
      {zoom && (
        <div className="lc-extra">
          <div className="lc-rulebuttons" role="group" aria-label="预览收弦规则" title={label}>
            {voices.map(v => (
              <button key={v} disabled={cannot} aria-pressed={s.voice === v} onClick={() => rule(v)}>
                {choices.voice[v]}
              </button>
            ))}
          </div>
          <p>{playStyle[s.voice]}</p>
          {b.mode === 'pro' ? (
            <Values lab={lab} />
          ) : (
            <div className="lc-moves">
              <div>
                <kbd>J</kbd>
                <b>回身</b>
                <span>回到分身，下一跳从原位起步</span>
              </div>
              <div>
                <kbd>K</kbd>
                <b>拨弦</b>
                <span>留在前方，衔接下一组铃</span>
              </div>
              <div>
                <kbd>L</kbd>
                <b>静潮</b>
                <span>消耗两格共鸣，暂停潮声 1.5 秒</span>
              </div>
            </div>
          )}
          <div className="lc-rule-note">
            {lab.carry
              ? '前一轮通过复验，本批完成后才保存。'
              : lab.archived
                ? '回看第 ' + lab.review?.cycle + ' 轮，当前版本未改动。'
                : editing
                  ? '预览中，主版本未改动。'
                  : cannot
                    ? label
                    : '留影 ' +
                      (s.stay / 60).toFixed(1) +
                      ' 秒 · 冲刺 ' +
                      s.dash +
                      ' px · ' +
                      s.health +
                      ' 格心火'}
          </div>
          <div className="lc-design-end">
            {editing ? (
              <Btn kind="ghost" onClick={lab.reset} icon={<RotateCcw />}>
                返回{lab.origin}
              </Btn>
            ) : (
              <Btn kind="ghost" onClick={jump}>
                {b.locks.length ? <LockKeyhole /> : <Settings2 />}
                {b.locks.length ? names[b.locks[0]] + '已锁定' : '玩法细节'}
              </Btn>
            )}
            <Btn kind="tint" disabled={!!b.job} onClick={() => play({ spec: s })}>
              {editing ? '试玩预览' : '试玩这版'}
            </Btn>
          </div>
        </div>
      )}
      {ready && (
        <span className="lc-checked">
          <Check />
        </span>
      )}
    </>
  )
}
