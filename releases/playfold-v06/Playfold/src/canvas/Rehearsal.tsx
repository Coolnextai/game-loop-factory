import { useEffect, useState, useMemo } from 'react'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Check,
  Columns2,
  GitFork,
  Hand,
  Maximize2,
  Split,
} from 'lucide-react'
import { IconBtn } from '../components/ui.tsx'
import { Still } from '../bell/Player.tsx'
import { type Route, signature, sameRules } from '../bell/rules.ts'
import { clock } from '../bell/game.ts'
import { verifyTake } from '../bell/session.ts'
import { type LabState } from './Lab.tsx'
import { useLine } from './context.tsx'
import { seconds } from './after.ts'
import { type Marker, cueSet, pairFor, parseMoment, proposalName } from './lens.ts'
import { projectReel, explain, type tape } from './reel.ts'
import type { Review } from '../bell/review.ts'
import { type Spec } from '../bell/rules.ts'
type CutList = ReturnType<typeof tape>

import { usePlayer, Scrub, type Timeline } from './Transport.tsx'
function Camera({
  s,
  reel,
  t,
  letter,
  name,
  note,
  info,
  show = true,
}: {
  s: Spec
  reel: CutList
  t: Timeline
  letter: string
  name: string
  note: string
  info: string
  show?: boolean
}) {
  const { b, play } = useLine()
  const current = reel.read(t.at)
  const enabled = !b.job && current.phase !== 'won'
  const n = Math.min(t.at, reel.inputs.length)
  const lost = current.phase === 'fallen'
  const title =
    '从 ' + letter + ' ' + name + (lost ? ' 失误前接管' : current.phase === 'won' ? ' 已通关' : ' 当前帧接管')
  return (
    <div className="lc-camera">
      <button
        className="lc-shot"
        disabled={!enabled}
        title={title}
        aria-label={title}
        data-frame={n}
        onClick={() => {
          const enter = lost ? Math.max(0, Math.min(n, current.t) - 90) : n
          t.move(t.at)
          play({ spec: s, from: { seed: reel.seed, trace: reel.inputs.slice(0, enter), hard: reel.hard } })
        }}
      >
        <Still spec={s} frame={current} label={letter + ' ' + name + ' 实机'} />
        <span className="lc-caption">
          <kbd>{letter}</kbd>
          {name}
        </span>
        <span className="lc-take">
          <Hand />
          {lost ? '失误前接管' : '接管'}
        </span>
        <span className="lc-time">{note}</span>
      </button>
      {show && (
        <div className="lc-frame-under">
          <span>{info}</span>
        </div>
      )}
    </div>
  )
}
function PairView({
  pair,
  row,
  lab,
}: {
  pair: NonNullable<ReturnType<typeof pairFor>>
  row: ReturnType<typeof cueSet>
  lab: LabState
}) {
  const { later, fork, at, finding } = pair
  const t = usePlayer(Math.min(fork.begin, pair.steps[0].frame), later.end, at, lab.frozen)
  useEffect(() => {
    const req = lab.signal
    if (req?.kind !== 'step') return
    const a = pair.steps[req.n]
    t.move(a.frame)
    lab.showCue(a)
    lab.dispatch()
  }, [lab.signal])
  useEffect(() => {
    if (lab.cue && (t.playing || t.at !== lab.cue.frame)) lab.showCue()
  }, [t.at, t.playing])
  const marker =
    lab.cue && !t.playing && lab.cue.frame === t.at
      ? ['冲刺留影', '拉弦中', '收弦之前', '收弦后'][lab.cue.index]
      : t.at === fork.chosen.at
        ? '收弦前'
        : t.at === later.end
          ? '已结束'
          : t.at === later.peak
            ? '最大间距'
            : (t.at < fork.chosen.at ? '−' : '+') + seconds(Math.abs(t.at - fork.chosen.at)) + 's'
  const target = fork.chosen.stage === 5 && [1, 3].includes(fork.chosen.line)
  return (
    <>
      <div className="lc-feeds">
        {later.lanes.map((l, i) => {
          const rule = target ? (i === 0 ? '固定两组铃' : '首波延后 1 秒') : i === 0 ? '回到分身' : '保持落点'
          return (
            <Camera
              s={row.spec}
              reel={l.reel}
              t={t}
              letter={l.letter}
              name={l.word}
              key={l.letter}
              note={l.arrived ? seconds(l.elapsed) + ' s  ·  +' + l.score : l.label}
              info={
                rule + '　' + (l.hits ? '受击 ' + l.hits + ' 次' : '无受击') + ' · 共鸣 ' + l.charge + '/4'
              }
            />
          )
        })}
      </div>
      <Scrub timeline={t} label={marker} point={fork.chosen.at}>
        {lab.zoom && (
          <>
            <button className="lc-mark" onClick={() => t.move(fork.chosen.at)}>
              收弦前
            </button>
            <button className="lc-mark" onClick={() => t.move(at)}>
              {later.peak ? '最大间距' : '收弦后'}
            </button>
          </>
        )}
      </Scrub>
      <div className="lc-insight" title={later.note}>
        <Split />
        <span>
          {lab.zoom ? <span className="lc-target">{later.target} · </span> : null}
          {finding}
        </span>
      </div>
    </>
  )
}
function Compare({ lab, r, driver }: { lab: LabState; r: Review; driver: string }) {
  const { b } = useLine()
  const reel = useMemo(
    () => projectReel(r, true, driver, b.sessions),
    [r.cycle, r.start, driver, b.sessions[0]?.hash],
  )
  const clue = Math.min(reel.total, reel.focus ?? reel.first?.at ?? 120)
  const t = usePlayer(0, reel.total, clue, lab.frozen)
  const next = reel.marks.find(m => m.at > t.at)
  return (
    <>
      <div className={'lc-feeds lc-shared count-' + reel.list.length}>
        {reel.list.map((l, i) => {
          const frame = l.read(t.at)
          return (
            <Camera
              key={i}
              s={l.candidate.spec}
              reel={l}
              t={t}
              letter={l.letter}
              name={proposalName(r, l.candidate, i)}
              info={explain(frame)}
              note={frame.completed + ' / 21 组'}
            />
          )
        })}
      </div>
      <Scrub timeline={t} label={clock(t.at)}>
        <button className="lc-mark" onClick={() => t.move(clue)}>
          {reel.focus !== undefined ? '卡点前' : '首处分歧'}
        </button>
        <button className="lc-mark" onClick={() => t.move(next?.at ?? 0)}>
          {next ? '下一处' : '回到开头'}
        </button>
      </Scrub>
      <div className="lc-insight" title={reel.note ?? reel.caption}>
        <Split />
        <span>{reel.note ?? (reel.first ? '首次分歧 · ' + reel.caption : '本次输入未出现分歧')}</span>
      </div>
    </>
  )
}
function shortQuery(cue: Marker, route: string) {
  try {
    const url = new URL(location.href)
    url.searchParams.set('cue', cue.stage + '-' + cue.line)
    if (route === 'canal') url.searchParams.set('lane', 'canal')
    else url.searchParams.delete('lane')
    history.replaceState(null, '', url)
  } catch {}
}
export function Rehearsal({ lab }: { lab: LabState }) {
  const { b, play, goto } = useLine()
  const { spec: s, zoom, focus, review: r } = lab
  const [moment, select] = useState(() => parseMoment(new URLSearchParams(location.search).get('cue')))
  const [source, travel] = useState(() =>
    new URLSearchParams(location.search).get('lane') === 'canal' ? 'canal' : 'garden',
  )
  const [show, choose] = useState(false)
  const [take, driver] = useState<string>()
  const [revision, rerun] = useState(0)
  const real = useMemo(
    () =>
      b.sessions.filter(x => sameRules(x.spec, s) && x.result.completed > 0 && !x.assisted && verifyTake(x)),
    [b.sessions.map(x => x.hash).join(), signature(s)],
  )
  const hand = real.find(x => (x.session || x.hash) === source)
  const route: Route = source === 'canal' ? 'canal' : 'garden'
  const set = useMemo(() => cueSet(s, route, hand), [signature(s), route, hand?.hash])
  const pair = useMemo(() => pairFor(set, moment), [set, moment])
  const twins = !!r && r.candidates.length > 1 && lab.playable
  const shared = show && twins && zoom && lab.signal?.kind !== 'step'
  const signal = take || (!r || r.lever === 'mechanic' ? 'noBack' : 'guide')
  const pos = pair?.pos ?? 0
  const scene = pair?.fork.chosen
  const mark = (i: number) => {
    const c = set.list[(i + set.list.length) % set.list.length]
    if (c) {
      select({ stage: c.stage, line: c.line })
      shortQuery(c, route)
    }
  }
  const key = [signature(s), hand?.hash || route, scene?.at].join('|')
  useEffect(() => {
    driver(undefined)
    choose(false)
  }, [r?.cycle])
  useEffect(() => {
    if (lab.signal?.kind === 'compare') {
      choose(true)
      driver(lab.signal.key)
      rerun(v => v + 1)
      lab.dispatch()
    } else if (lab.signal?.kind === 'step') {
      choose(false)
      if (!pair) {
        lab.dispatch()
        travel('garden')
      }
    }
  }, [lab.signal])
  useEffect(() => {
    if (lab.signal?.kind !== 'step') lab.showCue()
  }, [key])
  useEffect(() => {
    if (lab.editing) choose(false)
  }, [signature(s)])
  return (
    <>
      <div className="lc-title fl-node-top">
        <GitFork />
        <b>平行推演</b>
        {zoom && twins && (
          <div className="lc-kind">
            <button aria-pressed={!shared} onClick={() => choose(false)}>
              两种落点
            </button>
            <button
              aria-pressed={shared}
              onClick={() => {
                lab.showCue()
                choose(true)
              }}
            >
              同键比版
            </button>
          </div>
        )}
        <span className="fl-flex" />
        {lab.editing && !shared ? (
          <small className="lc-active">{lab.name}</small>
        ) : (
          <small className="lc-source">
            {shared ? '同一串按键' : hand ? '手动局' : (route === 'garden' ? '上行' : '下行') + ' · 脚本'}
          </small>
        )}
        {zoom ? (
          <IconBtn label="打开平行试玩" onClick={() => goto('parallel')}>
            <ArrowUpRight />
          </IconBtn>
        ) : (
          <IconBtn label="放大平行推演" onClick={() => focus(true)}>
            <Maximize2 />
          </IconBtn>
        )}
      </div>
      {shared && r ? (
        <div className="lc-selectline lc-control">
          <Columns2 />
          <select value={signal} aria-label="选择画布对照输入" onChange={e => driver(e.currentTarget.value)}>
            <option value="guide">上行路线</option>
            <option value="canal">下行路线</option>
            <option value="noBack">只拨弦</option>
            <option value="noCast">教学后只回身</option>
            <option value="novice">初次上手</option>
            {r.candidates.map(
              (x, i) =>
                x.hold.noBack > 0 && (
                  <option key={'back' + i} value={'backless-' + i}>
                    {'ABC'[i]} 案只拨弦通关
                  </option>
                ),
            )}
            {r.candidates.map(
              (x, i) =>
                x.hold.noCast > 0 && (
                  <option key={'cast' + i} value={'castless-' + i}>
                    {'ABC'[i]} 案教学后只回身
                  </option>
                ),
            )}
            {r.candidates.map(
              (x, i) =>
                x.hold.example && (
                  <option key={i} value={'hold-' + i}>
                    {'ABC'[i]} 案复验卡点
                  </option>
                ),
            )}
          </select>
          <span>
            第 {r.cycle} 轮 · {r.candidates.length} 版
          </span>
        </div>
      ) : (
        <div className="lc-selectline lc-control">
          {zoom && (
            <select
              aria-label="画布推演来源"
              value={hand ? source : route}
              onChange={e => {
                travel(e.currentTarget.value)
                shortQuery(moment, e.currentTarget.value)
              }}
            >
              <option value="garden">上行花庭</option>
              <option value="canal">下行夜航</option>
              {real.map((x, i) => (
                <option key={x.session || x.hash} value={x.session || x.hash}>
                  手动局 {i + 1}
                </option>
              ))}
            </select>
          )}
          {pair && (
            <>
              <IconBtn label="上一处抉择" onClick={() => mark(pos - 1)}>
                <ChevronLeft />
              </IconBtn>
              <select value={pos} aria-label="画布推演位置" onChange={e => mark(+e.currentTarget.value)}>
                {set.list.map((c, i) => (
                  <option key={c.at} value={i}>
                    {c.place} · 第 {c.line + 1} 组
                  </option>
                ))}
              </select>
              <IconBtn label="下一处抉择" onClick={() => mark(pos + 1)}>
                <ChevronRight />
              </IconBtn>
              {zoom && (
                <span className="lc-cue-count">
                  {pos + 1} / {set.list.length}
                </span>
              )}
            </>
          )}
        </div>
      )}
      {shared && r ? (
        <Compare lab={lab} key={r.cycle + '-' + signal + '-' + revision} r={r} driver={signal} />
      ) : pair ? (
        <PairView lab={lab} pair={pair} row={set} key={key} />
      ) : (
        <div className="lc-no-pair">
          <GitFork />
          <b>这段输入没有可比较的白铃</b>
          <button className="fl-link" onClick={() => play({ spec: s })}>
            试走当前设计
          </button>
        </div>
      )}
      {zoom && (
        <div className="lc-method">
          <Check />
          <span>
            {shared
              ? '用同一串按键同步回放，点画面可接管。'
              : !pair
                ? '请选择另一段输入再推演。'
                : !pair.exact
                  ? '此处不能任选落点，已跳到相邻白铃。点画面可接管。'
                  : '只改一次收弦，松手 24 帧后由脚本继续。显示终点数据，点画面可接管。'}
          </span>
        </div>
      )}
    </>
  )
}
