import { useState, useMemo, useEffect, useRef } from 'react'
import { ArrowLeft, Hand, RotateCcw, Pause, CornerUpLeft, MoveRight, ArrowRight } from 'lucide-react'
import { Btn } from '../components/ui.tsx'
import { Still } from '../bell/Player.tsx'
import { signature, sameRules, areaNames, choices } from '../bell/rules.ts'
import { clock } from '../bell/game.ts'
import { getMain, isDraft } from './flow.ts'
import { useLine } from './context.tsx'
import { explore, split, drift } from './decisions.ts'
import { follow, seconds } from './after.ts'
import { proofOf } from '../bell/review.ts'

export function Decision() {
  const { b, goto, inspect, play, review, input } = useLine()
  const [source, choose] = useState(input?.startsWith('fork-') ? input : '')
  const fork = source.startsWith('fork-') ? review?.candidates[Number(source.slice(5))] : undefined
  const design = fork?.spec ?? b.draft
  const candidates = b.sessions.filter(
    s => sameRules(s.spec, b.draft) && !s.assisted && s.result.completed > 0,
  )
  const session = candidates.find(s => (s.session || s.hash) === source)
  const row = useMemo(() => {
    const proof = fork?.hold.proof ?? (!isDraft(b) ? getMain(b)?.proof : proofOf(design))
    const seed = session?.seed ?? (source === 'canal' ? (proof?.canal.seed ?? 12) : (proof?.seed ?? 7))
    return explore(design, seed, session)
  }, [signature(design), session, source])
  const [item, pick] = useState<number | undefined>(() => {
    const moment = new URLSearchParams(location.search).get('moment')
    if (moment !== 'whale' && moment !== 'encore' && !fork) return
    const i = row.list.findIndex(d => d.stage === 5 && d.line === (moment === 'encore' ? 3 : 1))
    return i < 0 ? undefined : i
  })
  const index = item !== undefined && row.list[item] ? item : row.best
  const terminal = row.list.findIndex(v => v.stage === 5 && v.line === 1)
  const encore = row.list.findIndex(v => v.stage === 5 && v.line === 3)
  const scene = useMemo(() => split(row, index), [row, index])
  const [future, setFuture] = useState(
    () => !!fork || new URLSearchParams(location.search).get('after') === '1',
  )
  const later = useMemo(() => (future && scene ? follow(scene) : undefined), [future, scene])
  const end = later?.end ?? scene?.end ?? 0
  const highlight = later?.peak ?? end
  const [at, seek] = useState(highlight)
  const [running, set] = useState(false)
  const startTime = useRef(0)
  useEffect(() => {
    set(false)
    seek(highlight)
    startTime.current = 0
  }, [scene, end, future, highlight])
  function focusMoment(n?: number) {
    pick(n)
    try {
      const url = new URL(location.href)
      if (n === terminal || n === encore) url.searchParams.set('moment', n === terminal ? 'whale' : 'encore')
      else url.searchParams.delete('moment')
      history.replaceState(null, '', url)
    } catch {}
  }
  function horizon(next: boolean) {
    setFuture(next)
    try {
      const url = new URL(location.href)
      if (next) url.searchParams.set('after', '1')
      else url.searchParams.delete('after')
      history.replaceState(null, '', url)
    } catch {}
  }
  useEffect(() => {
    if (!scene || !running) return
    const frame = scene
    const from = at >= end || at === later?.peak ? frame.begin : Math.max(frame.begin, at)
    startTime.current = 0
    let id = 0
    function next(time: number) {
      if (!startTime.current) startTime.current = time
      const n = Math.min(end, from + Math.floor((time - startTime.current) * (later ? 0.06 : 0.04)))
      seek(n)
      if (n < end) id = requestAnimationFrame(next)
      else set(false)
    }
    id = requestAnimationFrame(next)
    return () => cancelAnimationFrame(id)
  }, [running, scene, later])
  const change = (n: number) => {
    set(false)
    seek(n)
  }
  return (
    <section className="fl-decisions">
      <div className="fl-settings-line">
        <div className="fl-seg">
          {review && (
            <button onClick={() => goto('parallel')}>
              <ArrowLeft />
              对比版本
            </button>
          )}
          <button aria-pressed="true">两种落点</button>
        </div>
        <select
          aria-label="按键来源"
          value={source}
          onChange={e => {
            focusMoment()
            choose(e.target.value)
          }}
        >
          <option value="">上行 · 当前设计</option>
          <option value="canal">下行 · 当前设计</option>
          {review?.candidates.map(
            (c, i) =>
              c.hold.proof && (
                <option value={'fork-' + i} key={i}>
                  {'ABC'[i]} 案 · {i ? c.label : choices.voice[c.spec.voice]}（上行）
                </option>
              ),
          )}
          {candidates.map((s, i) => (
            <option key={s.session || s.hash} value={s.session || s.hash}>
              手动局 {i + 1} · {clock(s.frames)}
              {s.hard ? ' · 逆潮' : ''}
            </option>
          ))}
        </select>
        {scene && (
          <div className="fl-seg fl-horizon" role="group" aria-label="观察时长">
            <button aria-pressed={!future} onClick={() => horizon(false)}>
              即时结果
            </button>
            <button aria-pressed={future} onClick={() => horizon(true)}>
              后续推演
            </button>
          </div>
        )}
        <span className="fl-flex" />
        <button className="fl-link" onClick={() => inspect('loop')}>
          回到核心玩法 <ArrowRight />
        </button>
      </div>
      {scene ? (
        <div className="fl-pair">
          <div className="fl-conclusion">
            <div>
              <b>
                {scene.chosen.place} · 第 {scene.chosen.line + 1} 组白铃
              </b>
              <p>{later?.note || scene.chosen.note}</p>
            </div>
            <select value={index} aria-label="选择白铃" onChange={e => focusMoment(+e.target.value)}>
              {row.list.map((d, i) => (
                <option key={d.at} value={i}>
                  {clock(d.at)}　{d.place} · 第 {d.line + 1} 组
                  {d.stage === 5 && (d.line === 1 || d.line === 3) ? ' · 鲸鸣' : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="fl-forks">
            {scene.lanes.map((immediate, i) => {
              const result = later?.lanes[i],
                l = result || immediate
              const frame = l.reel.read(at)
              const from = result ? Math.min(at, l.reel.inputs.length) : l.game.t
              const show = at > scene.chosen.at
              return (
                <article key={l.key}>
                  <header className="fl-camera-title">
                    <em>{l.letter}</em>
                    <b>{l.word}</b>
                    {i === 0 ? <CornerUpLeft /> : <MoveRight />}
                    <small>
                      {show
                        ? result && at >= result.game.t
                          ? result.label
                          : result && at > scene.end
                            ? running
                              ? '推演中'
                              : at === later?.peak
                                ? '间距最大'
                                : '已暂停'
                            : scene.before.zone.boss && (scene.before.step === 1 || scene.before.step === 3)
                              ? i === 0
                                ? '下段定铃'
                                : '下段缓潮'
                              : l.full
                                ? '触发满奏'
                                : l.hits
                                  ? '受击'
                                  : l.charge >= 2
                                    ? '可静潮'
                                    : '鸣铃成功'
                        : '收弦前'}
                    </small>
                  </header>
                  <div className="fl-feed">
                    <Still spec={design} frame={frame} hud label={l.word + '实机对比'} />
                  </div>
                  <div className="fl-pair-report">
                    {result ? (
                      <span>
                        {result.arrived ? '达成用时' : '推演时间'}
                        <b>
                          {seconds(result.elapsed)} <small>秒</small>
                        </b>
                      </span>
                    ) : (
                      <span>
                        距{scene.chosen.what}
                        <b>
                          {l.next} <small>px</small>
                        </b>
                      </span>
                    )}
                    <span>
                      {later ? '结束共鸣' : '共鸣'}
                      <b>
                        {l.charge} <small>/ 4</small>
                      </b>
                    </span>
                    <span>
                      {later ? '推演得分' : '期间得分'}
                      <b>+{l.score}</b>
                    </span>
                    <Btn
                      icon={<Hand />}
                      disabled={!!b.job || (result ? frame : l.game).phase === 'won'}
                      onClick={() => {
                        set(false)
                        play({
                          spec: design,
                          from: { seed: row.seed, hard: row.hard, trace: l.reel.inputs.slice(0, from) },
                        })
                      }}
                    >
                      {result ? '从此处接管' : '从' + l.word + '后接管'}
                    </Btn>
                  </div>
                </article>
              )
            })}
          </div>
          <div className="fl-ruler">
            <div className="fl-transport">
              <Btn
                icon={running ? <Pause /> : <RotateCcw />}
                onClick={() => {
                  startTime.current = 0
                  set(!running)
                }}
              >
                {running
                  ? '暂停'
                  : at > scene.begin && at < end && at !== later?.peak
                    ? '继续播放'
                    : later
                      ? '播放推演'
                      : '慢放这次选择'}
              </Btn>
              <button className="fl-link" onClick={() => change(scene.chosen.at)}>
                停在收弦前
              </button>
              {later?.peak !== undefined && (
                <button
                  className="fl-link"
                  aria-pressed={at === later.peak}
                  onClick={() => change(later.peak!)}
                >
                  最大间距 {later.distance} px
                </button>
              )}
              <i className="fl-flex" />
              <span>
                {at === scene.chosen.at
                  ? '等待按键'
                  : at === scene.chosen.at + 1
                    ? '收弦当帧'
                    : (at > scene.chosen.at ? '收弦后 ' : '收弦前 ') +
                      Math.abs(at - scene.chosen.at - (at > scene.chosen.at ? 1 : 0)) +
                      ' 帧'}
              </span>
              <button className="fl-link" onClick={() => change(end)}>
                看结果
              </button>
            </div>
            <div className="fl-track">
              <input
                type="range"
                aria-label="抉择时间轴"
                min={scene.begin}
                max={end}
                value={at}
                onChange={e => change(+e.target.value)}
                style={{
                  background:
                    'linear-gradient(90deg,var(--accent) ' +
                    ((at - scene.begin) * 100) / (end - scene.begin) +
                    '%,#e8e7ef 0%)',
                }}
              />
              {later?.peak !== undefined && (
                <i
                  className="fl-distance"
                  style={{ left: ((later.peak - scene.begin) * 100) / (end - scene.begin) + '%' }}
                />
              )}
              <i style={{ left: ((scene.chosen.at - scene.begin) * 100) / (end - scene.begin) + '%' }} />
            </div>
            <p>
              {session ? '复用本机手动输入。' : '复用路线演示。'}
              {later ? (
                <>
                  收弦后松手 {drift} 帧，再按各自的位置行动，最多推演 8
                  秒。先完成的一侧会停住。用时从按下收弦键算起，结果只代表这条脚本路线。
                </>
              ) : (
                <>
                  只把收弦键换成 J 或 K，随后松开所有按键。对比值取自松手 {drift} 帧后，距离按直线计算。
                  {scene.chosen.what === '风门'
                    ? '得分含过门奖励，过门最多保留两格共鸣。'
                    : '参考起点只是其中一种走法。'}
                </>
              )}
              {terminal >= 0 && terminal !== index && (
                <button className="fl-link" onClick={() => focusMoment(terminal)}>
                  看终章的定铃与缓潮 <ArrowRight />
                </button>
              )}
              {terminal === index && encore >= 0 && (
                <button className="fl-link" onClick={() => focusMoment(encore)}>
                  看下一次鲸鸣 <ArrowRight />
                </button>
              )}
              {(terminal === index || encore === index) && index !== row.best && (
                <button className="fl-link" onClick={() => focusMoment(row.best)}>
                  回到推荐抉择 <ArrowRight />
                </button>
              )}
            </p>
          </div>
        </div>
      ) : (
        <div className="fl-empty">
          <h2>这段输入还没遇到能自由收弦的白铃</h2>
          <p>可以在{areaNames[0]}的第二组铃试一次，按 J 留影后将弦穿过两枚铃，再按 K 或 J。</p>
          <Btn onClick={() => play({ spec: design, seed: row.seed })}>试玩这版设计</Btn>
        </div>
      )}
    </section>
  )
}
