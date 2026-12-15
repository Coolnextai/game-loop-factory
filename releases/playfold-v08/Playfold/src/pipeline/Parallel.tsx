import { useMemo, useState, useEffect, useRef } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Columns2,
  Play,
  Pause,
  StepBack,
  StepForward,
  GitCompare,
  Hand,
  ChevronRight,
  RotateCcw,
} from 'lucide-react'
import { Btn, IconBtn } from '../components/ui.tsx'
import { ver } from '../canvas/flow.ts'
import { type Design, roomName, playbooks, alone, difference, fingerprint } from '../tide/design.ts'
import { type Entry, progressText } from '../tide/world.ts'
import { type Approach, type Take, take, nextTake, replay, approaches, splitMoment } from '../tide/pilot.ts'
import { Film, useFrame, useTransport } from '../tide/Film.tsx'
import { decode } from './evidence.ts'
import { pending } from './line.ts'
import { remember, writePair } from './links.ts'
import { useWorkshop, type Custom } from './context.tsx'
import { DecisionPair } from './DecisionPair.tsx'
import { Section } from './Studio.tsx'
type Choice = {
  id: string
  proposal?: string
  name: string
  d: Design
  entry?: Entry
  input?: number[]
  seed?: number
}
const frames = (reel: Take) =>
  reel.game.logs.filter(x => x.kind === 'begin' || x.kind === 'choice' || x.kind === 'won')
function build(x: Choice, seed: number, style: Approach, reuse?: number[]): Take {
  const entry = x.entry || {}
  const keys = reuse || x.input
  if (!keys) return take(x.d, style, seed, entry)
  const g = replay(x.d, seed, keys, entry)
  return { game: g, trace: keys.slice(0, g.t), style, seed, d: x.d, entry }
}
function Camera({
  which,
  c,
  set,
  options,
  reel,
  time,
  white,
  style,
  change,
  fixed,
}: {
  which: string
  c: Choice
  set: (v: string) => void
  options: Choice[]
  reel: Take
  time: number
  white: boolean
  style: Approach
  change: (v: Approach) => void
  fixed: boolean
}) {
  const { play } = useWorkshop()
  const g = useFrame(reel, time)
  const cue = g.logs.at(-1)
  return (
    <div className="pf-pane pf-ab">
      <div className="pf-ab-choice">
        <b>{which}</b>
        <select aria-label={which + ' 版本或原型'} value={c.id} onChange={e => set(e.target.value)}>
          {options.map(x => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        {fixed ? (
          <span>复用按键</span>
        ) : c.input ? (
          <span>手动记录</span>
        ) : (
          <select
            aria-label={which + ' 试玩策略'}
            value={style}
            onChange={e => change(e.target.value as Approach)}
          >
            {Object.entries(approaches).map(([k, v]) => (
              <option value={k} key={k}>
                {v}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="pf-cam-body">
        <Film
          reel={reel}
          frame={time}
          width={1088}
          options={{ box: white, hud: true }}
          label={which + ' ' + c.name}
        />
        <div className="pf-ab-caption">
          <span>{cue?.note || '出发'}</span>
          <small>{Math.min(time, reel.trace.length)} F</small>
        </div>
      </div>
      <div className="pf-ab-result">
        <div>
          <b>{g.screen === 'won' ? g.result : g.reason || progressText(g)}</b>
          <span>
            {g.damage} 次受击 · {g.dust} 星砂 · {g.special} 次连技
          </span>
        </div>
        <Btn
          icon={<Hand />}
          kind="tint"
          onClick={() =>
            play({
              d: c.d,
              title: c.name,
              entry: reel.entry,
              seed: reel.seed,
              prefix: reel.trace.slice(0, time),
              white,
            })
          }
        >
          接管 {which}
        </Btn>
      </div>
    </div>
  )
}
function describe(r: Take) {
  const g = r.game
  return (
    (g.screen === 'won' ? g.result : g.reason || '未通关') +
    ' · ' +
    (g.t / 60).toFixed(2) +
    ' 秒 · ' +
    g.dust +
    ' 星砂'
  )
}
import { offersOf, letter } from './concepts.ts'
export function Parallel() {
  const { p, custom, go, play, reviewRound, live, chooseTest } = useWorkshop()
  const versions = [...(live?.committed?.versions || []), ...p.versions]
  const order = p.order
  const opts: Choice[] = [
    ...versions.map(x => ({ id: ver(x.no), name: ver(x.no) + ' · ' + x.name, d: x.d })),
    ...order.rank.map(v => ({
      id: 'verb-' + v,
      name: playbooks[v].name + ' · 独立原型',
      d: alone(p.d, v),
      entry: { solo: true, room: 1 },
    })),
    ...offersOf(p).map((item, i) => ({
      ...item,
      proposal: letter(i),
      name: '方案 ' + letter(i) + ' · ' + item.name,
    })),
    ...p.rounds.flatMap(r =>
      r.candidates.map((c, k) => ({
        id: 'r' + r.no + '-' + k,
        name: '第 ' + r.no + ' 轮 · ' + c.name,
        d: c.d,
      })),
    ),
    ...p.observed.map((obs, i) => ({
      id: 'human-' + i,
      name: '手动记录 ' + (p.observed.length - i) + ' · ' + (obs.won ? '通关' : '片段'),
      d: obs.d,
      entry: obs.entry,
      seed: obs.seed,
      input: decode(obs.keys),
    })),
  ]
  const current = versions[0],
    r = pending(p)
  const from = current ? (r ? ver(current.no) : ver(versions.at(-1)!.no)) : opts[0].id
  const to = r ? 'r' + r.no + '-' + r.best : current ? ver(current.no) : opts[1]?.id || from
  const [left, setA] = useState(custom?.a || from),
    [right, setB] = useState(custom?.b || to)
  const a = opts.find(x => x.id === left) || opts[0],
    b = opts.find(x => x.id === right) || opts[1] || a
  // A proposal keeps its letter even if the selected one is on the left.
  // Positions only disambiguate a mixed comparison or two runs of one proposal.
  const labels =
    a.proposal && b.proposal && a.proposal !== b.proposal
      ? [a.proposal, b.proposal]
      : a.proposal || b.proposal
        ? ['左', '右']
        : ['A', 'B']
  const [first, one] = useState<Approach>(custom?.strategy || 'keeper'),
    [second, two] = useState<Approach>(
      custom?.second || custom?.strategy || (left === right ? 'sprinter' : 'keeper'),
    )
  const whole = opts.filter(
    x => !x.entry && !x.input && !x.id.startsWith('verb-') && !x.id.startsWith('human-'),
  )
  const [fork, setFork] = useState<Custom | undefined>(custom?.fork && whole.length ? custom : undefined)
  const [same, reuse] = useState(!!custom?.same)
  const [white, whitebox] = useState(!!custom?.white)
  const [seed, setSeed] = useState(custom?.seed || 17)
  const [speed, setSpeed] = useState(1)
  const [loop, setLoop] = useState(!!custom?.repeat)
  const opened = useRef(false)
  const A0 = useMemo(
    () => build(a, a.seed ?? seed, first),
    [a.id, fingerprint(a.d), first, seed, a.seed, a.input?.length],
  )
  const B0 = useMemo(
    () => build(b, (same ? A0.seed : b.seed) ?? seed, same ? first : second),
    [b.id, fingerprint(b.d), second, seed, A0, same, first, b.seed, b.input?.length],
  )
  const secondary = useMemo(
    () =>
      !a.input && !b.input && [a, b].every(x => x.d.cycle === 'return')
        ? ([nextTake(A0), nextTake(B0)] as const)
        : undefined,
    [A0, B0],
  )
  const possible = !!secondary?.[0] && !!secondary?.[1]
  const repeat = loop && possible
  const A = repeat ? secondary[0]! : A0
  const independent = repeat ? secondary[1]! : B0
  const B = useMemo(
    () => (same ? build({ ...b, entry: independent.entry }, A.seed, A.style, A.trace) : independent),
    [same, A, independent],
  )
  const total = Math.max(A.trace.length, B.trace.length)
  const forkAt = useMemo(() => splitMoment(A, B), [A, B])
  const clock = useTransport(total, custom?.frame ?? forkAt, speed)
  const { seek, t, toggle, play: running } = clock
  useEffect(() => {
    if (!possible && loop) setLoop(false)
    if (opened.current) seek(forkAt)
    opened.current = false
  }, [possible, loop])
  // Keep a resting comparison reproducible after reload. Never update history during playback.
  useEffect(() => {
    if (running || fork) return
    const timer = window.setTimeout(
      () =>
        remember(q => {
          if (q.get('view') !== 'parallel') return
          writePair(q, {
            ...custom,
            fork: undefined,
            hesitate: undefined,
            a: a.id,
            b: b.id,
            repeat,
            same,
            white,
            frame: t,
            seed,
            strategy: first,
            second,
          })
        }),
      140,
    )
    return () => window.clearTimeout(timer)
  }, [running, t, seed, repeat, same, white, a.id, b.id, first, second, custom, fork])
  const diff = difference(a.d, b.d)
  const inheritance = (r: Take) =>
    [
      r.game.port ? '星落港' : '回音栈道',
      r.game.inherit + ' 枚潮印',
      r.game.contract === 'complete' ? '双重加护' : r.style === 'keeper' ? '羽印' : '潮印',
    ]
      .slice(r.game.visited.includes('route') ? 0 : 1)
      .join(' · ')
  const markers = Array.from(new Set([...frames(A), ...frames(B)].map(e => e.at))).sort((a, b) => a - b)
  const choose = (fn: (s: string) => void) => (s: string) => {
    fn(s)
    seek(0)
  }
  const cue = (n: number) =>
    markers.filter(x => (n < 0 ? x < t : x > t)).at(n < 0 ? -1 : 0) ?? (n < 0 ? 0 : total)
  const endFork = (shared: boolean) => {
    setFork(undefined)
    reuse(shared)
    seek(0)
  }
  const startFork = () => {
    if (fork) return
    const source = whole.find(x => x.id === b.id) || whole.find(x => x.id === a.id) || whole[0]
    if (!source) return
    toggle(false)
    const keep = source.id === b.id && whole.some(x => x.id === a.id)
    setFork({
      ...(keep ? custom : {}),
      a: keep ? a.id : source.id,
      b: source.id,
      repeat,
      seed,
      strategy: source.id === b.id && !same ? second : first,
      white,
      frame: undefined,
      fork: undefined,
      hesitate: false,
    })
  }
  const tools = (
    <>
      <div className="pf-mini-pick">
        <button aria-pressed={!fork && !same} onClick={() => endFork(false)}>
          独立策略
        </button>
        <button aria-pressed={!fork && same} onClick={() => endFork(true)}>
          共用按键
        </button>
        {!!whole.length && (
          <button aria-pressed={!!fork} onClick={startFork}>
            选择对照
          </button>
        )}
      </div>
      <div className="pf-mini-pick">
        <button aria-pressed={!white} onClick={() => whitebox(false)}>
          实机
        </button>
        <button aria-pressed={white} onClick={() => whitebox(true)}>
          白模
        </button>
      </div>
      <Btn
        icon={<RotateCcw />}
        disabled={!fork && (!!a.input || !!b.input)}
        onClick={() => {
          setSeed(k => (k >= 99999976 ? 17 : k + 23))
          seek(0)
        }}
      >
        换场景种子
      </Btn>
    </>
  )
  if (fork && whole.length)
    return (
      <Section
        title="平行试玩"
        sub="同一版本，选择前的按键完全相同。改变一次决定，看后续玩法和结局。"
        extra={tools}
      >
        <DecisionPair initial={fork} versions={whole} white={white} seed={seed} />
      </Section>
    )
  return (
    <Section
      title="平行试玩"
      sub={
        same
          ? '两版逐帧接收 ' + labels[0] + ' 的按键。玩法或目标改变时，卡住也可能是原路线失效。'
          : '同一种子分别求解。可独立选择策略，按统一的模拟时间比较。'
      }
      extra={tools}
    >
      {(a.d.wind || b.d.wind || a.d.sigil || b.d.sigil) && (
        <div className="pf-lablink">
          <span>
            {a.d.wind || b.d.wind
              ? '风环按已验证的操作回放。打开同输入对照，或从任意一帧接管动作。'
              : '星台通过求解路径检验。独立策略从动作关开始，两版玩法差异可在星台或主线上接管。'}
          </span>
          <button
            className="pf-link"
            onClick={() => {
              seek(a.d.wind || b.d.wind ? 64 : 24)
              toggle(false)
            }}
          >
            {a.d.wind || b.d.wind ? '回到首个风环' : '回到首个星台'}
          </button>
          {fingerprint(a.d) !== fingerprint(b.d) && !a.entry?.solo && !b.entry?.solo && (
            <button
              className="pf-link"
              onClick={() => {
                chooseTest({ left: fingerprint(a.d), right: fingerprint(b.d) })
              }}
            >
              对这两版盲测
            </button>
          )}
        </div>
      )}
      <div
        className="pf-abgrid"
        onClickCapture={e => {
          if ((e.target as Element).closest('button')) toggle(false)
        }}
      >
        <Camera
          which={labels[0]}
          c={a}
          options={opts}
          set={choose(setA)}
          style={first}
          change={v => {
            one(v)
            seek(0)
          }}
          reel={A}
          fixed={false}
          time={t}
          white={white}
        />
        <Camera
          which={labels[1]}
          c={b}
          options={opts}
          set={choose(setB)}
          style={second}
          change={v => {
            two(v)
            seek(0)
          }}
          reel={B}
          fixed={same}
          time={t}
          white={white}
        />
      </div>
      <section className="pf-pane pf-transport">
        {!!custom?.round && (
          <button
            className="pf-link pf-return"
            onClick={() => reviewRound(custom.round!, custom.axis, custom.candidate)}
          >
            <ArrowLeft />
            返回第 {custom.round} 轮的验证依据
          </button>
        )}
        {secondary && (
          <div className="pf-next-lap">
            <div className="pf-mini-pick" aria-label="周目">
              <button
                aria-pressed={!repeat}
                onClick={() => {
                  opened.current = repeat
                  setLoop(false)
                }}
              >
                首局
              </button>
              <button
                aria-pressed={repeat}
                disabled={!possible}
                onClick={() => {
                  opened.current = !repeat
                  setLoop(true)
                }}
              >
                继承再战
              </button>
            </div>
            <span>
              {!possible
                ? '需要两边都在首局通关，换一种策略试试。'
                : repeat
                  ? '首局记录　' +
                    labels[0] +
                    ' ' +
                    inheritance(A0) +
                    '　 /　 ' +
                    labels[1] +
                    ' ' +
                    inheritance(B0)
                  : '两版首局均已通关，可比较继承后的操作与结局。'}
            </span>
          </div>
        )}
        <div className="pf-track">
          <button className="pf-link pf-locate" disabled={!total} onClick={() => seek(forkAt)}>
            定位分歧
          </button>
          <IconBtn label="上一个节点" onClick={() => seek(cue(-1))}>
            <StepBack />
          </IconBtn>
          <IconBtn label="上一帧" onClick={() => seek(t - 1)}>
            <ArrowLeft />
          </IconBtn>
          <IconBtn label={running ? '暂停双屏' : '播放双屏'} onClick={() => toggle(!running)}>
            {running ? <Pause /> : <Play fill="currentColor" />}
          </IconBtn>
          <IconBtn label="下一帧" onClick={() => seek(t + 1)}>
            <ArrowRight />
          </IconBtn>
          <IconBtn label="下一个节点" onClick={() => seek(cue(1))}>
            <StepForward />
          </IconBtn>
          <input
            aria-label="双屏时间轴"
            type="range"
            min={0}
            value={t}
            max={total}
            onChange={e => seek(+e.target.value)}
          />
          <span>
            {(t / 60).toFixed(2)} / {(total / 60).toFixed(2)} s
          </span>
          <select aria-label="回放倍速" value={speed} onChange={e => setSpeed(+e.target.value)}>
            {[0.25, 0.5, 1, 2, 4].map(m => (
              <option key={m} value={m}>
                {m}×
              </option>
            ))}
          </select>
        </div>
        {([A, B] as const).map((v, i) => (
          <div className="pf-keys" key={i}>
            <b>
              {labels[i]} · {v.seed}
            </b>
            {frames(v).map((e, k) => (
              <button key={k} onClick={() => seek(e.at)} aria-pressed={t === e.at}>
                {e.kind === 'begin'
                  ? e.note.startsWith('归潮')
                    ? '回程'
                    : roomName(e.i, v.game.port)
                  : e.note}
              </button>
            ))}
          </div>
        ))}
      </section>
      <div className="pf-abgrid pf-comparebottom">
        <section className="pf-pane">
          <div className="pf-subhead">
            <b>
              <GitCompare />
              规则差异
            </b>
            <span>{diff.length} 项</span>
          </div>
          <div className="pf-change-grid">
            {diff.slice(0, 12).map(x => (
              <div key={x.key}>
                <span>{x.label}</span>
                <b>{x.from}</b>
                <ArrowRight />
                <b>{x.to}</b>
              </div>
            ))}
          </div>
          {!diff.length && <p>规则相同。比较不同决策，或从上方选择另一套玩法。</p>}
        </section>
        <section className="pf-pane">
          <div className="pf-subhead">
            <b>
              <Columns2 />
              {repeat ? '两条再战轨迹' : '两条试玩轨迹'}
            </b>
            <button className="pf-link" onClick={() => go('rsi')}>
              查看进化证据
              <ChevronRight />
            </button>
          </div>
          <div className="pf-rows">
            {[A, B].map((v, i) => (
              <button
                key={i}
                onClick={() => play({ title: i ? b.name : a.name, d: v.d, entry: v.entry, seed: v.seed })}
              >
                <strong>{labels[i]}</strong>
                <div>
                  <b>{describe(v)}</b>
                  <small>
                    {v.game.closed.length} 段　{v.game.damage} 次受击　{v.game.special} 次连技
                  </small>
                </div>
                <span>从头试玩</span>
                <Play />
              </button>
            ))}
          </div>
          <p>
            {same
              ? '原输入只能证明能否复现，不能直接比较两个玩法的优劣。'
              : '脚本演示不代表真人偏好。接管后可在相同节点试试自己的操作。'}
          </p>
        </section>
      </div>
    </Section>
  )
}
