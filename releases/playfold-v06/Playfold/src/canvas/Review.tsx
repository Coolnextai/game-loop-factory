import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronRight,
  ArrowRight,
  Play,
  Hand,
  Repeat2,
  Route,
  Activity,
  History,
  GitCompareArrows,
  Columns2,
  ArrowUpRight,
  RotateCcw,
  Undo2,
  Pause,
  SkipForward,
} from 'lucide-react'
import { Btn, IconBtn, Modal, fmtTime } from '../components/ui.tsx'
import { signature, areaNames, choices, changes } from '../bell/rules.ts'
import { friction, placeName, errors } from '../bell/incident.ts'
import { clock } from '../bell/game.ts'
import { type Lever, levers, aims, diffText, type Reading, type Review, goalDetail } from '../bell/review.ts'
import { unpack } from '../bell/session.ts'
import { Still } from '../bell/Player.tsx'
import {
  adoptReading,
  ver,
  nodeOrder,
  restoreBook,
  resolved,
  validReview,
  needsVote,
  nextNode,
  isDraft,
  halt,
  resume,
} from './flow.ts'
import { useLine } from './context.tsx'
import { projectReel, explain, keyLabels, compatible } from './reel.ts'
import { Blind } from './Blind.tsx'
import { Decision } from './Decision.tsx'
import './review.css'

function PageTitle({ page }: { page: 'rsi' | 'parallel' | 'history' }) {
  const { b, goto, review: r, see, dialog, page: currentPage } = useLine()
  return (
    <header className="fl-page-title">
      <div>
        <h1>{page === 'rsi' ? 'RSI 进化' : page === 'parallel' ? '平行试玩' : '版本记录'}</h1>
        {page === 'history' ? (
          <span>{b.versions.length} 个构建</span>
        ) : currentPage === 'decision' ? (
          <span>单次选择</span>
        ) : (
          r && (
            <select
              aria-label="切换复验轮次"
              value={r.cycle}
              onChange={e => {
                const rec = b.reviews.find(x => x.cycle === +e.currentTarget.value)
                if (rec) see(rec, page === 'rsi')
              }}
            >
              {b.reviews.map(v => (
                <option key={v.cycle} value={v.cycle}>
                  第 {v.cycle} 轮 · {levers[v.lever]}
                </option>
              ))}
            </select>
          )
        )}
      </div>
      <div>
        {page === 'history' ? (
          <Btn onClick={() => dialog('process')} icon={<History />}>
            制作记录
          </Btn>
        ) : page === 'rsi' ? (
          <Btn icon={<Columns2 />} onClick={() => goto('parallel')}>
            平行试玩
          </Btn>
        ) : (
          <Btn icon={<Repeat2 />} onClick={() => goto('rsi')}>
            查看复验
          </Btn>
        )}
      </div>
    </header>
  )
}
function RunPanel() {
  const { b, run, inspect, live, review, edit } = useLine()
  const [lever, set] = useState<Lever>(b.reviews.length ? 'adaptive' : 'mechanic')
  const need = nodeOrder.filter(k => k !== 'test').some(k => !resolved(b, k) || needsVote(b, k)) || isDraft(b)
  return (
    <div className="fl-runbar">
      {b.job ? (
        <>
          <div>
            <Activity />
            <b>{live?.step || '任务已提交'}</b>
            <span>{live?.tests || 0} 局完成</span>
          </div>
          <Btn icon={<Pause />} onClick={() => edit(halt)}>
            暂停
          </Btn>
        </>
      ) : b.paused ? (
        <>
          <div>当前批次已暂停</div>
          <Btn icon={<Play />} onClick={() => edit(resume)}>
            继续制作
          </Btn>
        </>
      ) : need ? (
        <>
          <div>{review ? '正在查看上次复验。' : ''}当前草稿还未合成。</div>
          <Btn icon={<ArrowRight />} onClick={() => inspect(nextNode(b))}>
            继续制作
          </Btn>
        </>
      ) : (
        <>
          <div className="fl-run-text">
            <Activity />
            <b>下一轮</b>
            <span>
              {aims[b.goal]} ·{' '}
              {b.mode === 'auto' ? '自动选优，最多 ' + b.rounds + ' 轮' : '只生成候选，由你选版'}
            </span>
          </div>
          <div>
            <select value={lever} aria-label="试验方向" onChange={e => set(e.target.value as Lever)}>
              {Object.entries(levers).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <Btn kind="primary" icon={<Repeat2 />} onClick={() => run('review', lever)}>
              {b.mode === 'auto' ? '自动优化' : '开始复验'}
            </Btn>
          </div>
        </>
      )}
    </div>
  )
}
function Empty() {
  const { b, inspect } = useLine()
  return (
    <div className="fl-empty">
      <Route />
      <h2>{b.job ? '正在构建对照版本' : '从可玩的设计开始'}</h2>
      <p>先合成白模、场景与角色。随后可在同一时间轴上比较不同规则。</p>
      <Btn kind="primary" onClick={() => inspect(nextNode(b))}>
        回到创作画布
      </Btn>
    </div>
  )
}
function candidateName(r: Review, c: Reading, i: number) {
  return i === 0 ? (r.lever === 'mechanic' ? choices.voice[c.spec.voice] : '本轮对照') : c.label
}
export function Adopt({
  review: r,
  index,
  close,
  inline = false,
}: {
  review: Review
  index: number
  close: () => void
  inline?: boolean
}) {
  const { b, edit, goto } = useLine()
  const c = r.candidates[index]
  const canAdopt = c.hold.proof && !b.job && !changes(b.draft, c.spec).some(t => b.locks.includes(t.key))
  return (
    <Modal
      title="采用这版设计？"
      icon={<GitCompareArrows />}
      dismiss={close}
      footer={
        <>
          <Btn onClick={close}>取消</Btn>
          <Btn
            kind="primary"
            disabled={!canAdopt}
            onClick={() => {
              edit(prev => adoptReading(prev, c, b.mode === 'pro' ? '专业' : '导演', r.cycle))
              close()
              if (!inline) goto('history')
            }}
          >
            确认采用并合成
          </Btn>
        </>
      }
    >
      <div className="fl-modal fl-column">
        <h3>
          {'ABC'[index]} · {candidateName(r, c, index)}
        </h3>
        <p>{diffText(b.draft, c.spec)}</p>
        <p>
          将完整规则保存为新版本，原构建可在版本记录里恢复。{isDraft(b) ? '未合成的草稿会被该方案取代。' : ''}
        </p>
        {c.gates.length > 0 && (
          <div className="fl-warn">自动复验未通过。{c.gates.join('，')}。此操作由你手动决定。</div>
        )}
        {!canAdopt && <p>请先结束制作任务，检查通关回放与参数锁。</p>}
      </div>
    </Modal>
  )
}
function Theater({ r }: { r: Review }) {
  const { play, b, goto, input } = useLine()
  const [shared, sync] = useState(true),
    [driver, drive] = useState(input || (r.lever === 'mechanic' ? 'noBack' : 'guide'))
  const personal = useMemo(
    () => b.sessions.map((s, i) => ({ s, i })).filter(x => compatible(r, x.s)),
    [b.sessions, r],
  )
  const reel = useMemo(() => projectReel(r, shared, driver, b.sessions), [r, shared, driver, b.sessions])
  const initial = Math.min(reel.total, reel.focus ?? reel.first?.at ?? 135)
  const [t, seek] = useState(initial),
    [going, toggle] = useState(false),
    [speed, rate] = useState(1)
  const [choice, adopt] = useState<number>()
  const [phone, setPhone] = useState(0)
  const step = useRef(t)
  useEffect(() => {
    toggle(false)
    seek(initial)
    step.current = initial
  }, [reel])
  useEffect(() => {
    if (!going) return
    let id = 0,
      last = 0,
      cursor = step.current
    function frame(at: number) {
      if (last) cursor += Math.min(at - last, 110) * speed * 0.06
      last = at
      const to = Math.min(reel.total, Math.floor(cursor))
      if (step.current !== to) {
        step.current = to
        seek(to)
      }
      if (cursor >= reel.total) {
        toggle(false)
        return
      }
      id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(id)
  }, [reel, going, speed])
  const go = (n: number) => {
    toggle(false)
    step.current = Math.max(0, Math.min(n, reel.total))
    seek(step.current)
  }
  const frames = reel.list.map(l => l.read(t))
  const first = reel.first
  const row = reel.marks.find(m => m.at > t)
  const take = (i: number) => {
    const a = reel.list[i]
    toggle(false)
    play({ spec: a.candidate.spec, from: { seed: a.seed, trace: a.inputs.slice(0, t), hard: a.hard } })
  }
  return (
    <section className="fl-theater">
      <div className="fl-settings-line">
        <div className="fl-seg">
          <button aria-pressed={shared} onClick={() => sync(true)}>
            同一串按键
          </button>
          <button aria-pressed={!shared} onClick={() => sync(false)}>
            各自演示
          </button>
          <button aria-pressed={false} onClick={() => goto('decision')}>
            两种落点
          </button>
        </div>
        {shared ? (
          <select aria-label="对照输入" value={driver} onChange={e => drive(e.target.value as typeof driver)}>
            <optgroup label="固定对照">
              <option value="guide">上行路线输入</option>
              <option value="canal">下行路线输入</option>
              <option value="noBack">只拨弦，不回身</option>
              <option value="noCast">教学后只回身</option>
              <option value="novice">模拟新手</option>
            </optgroup>
            {(['hold', 'train'] as const).map(
              phase =>
                r.candidates.some(c => c[phase].example) && (
                  <optgroup key={phase} label={phase === 'hold' ? '独立复验卡点' : '初筛卡点'}>
                    {r.candidates.map(
                      (c, i) =>
                        c[phase].example && (
                          <option key={i} value={phase + '-' + i}>
                            {'ABC'[i]} 案 · {areaNames[c[phase].example!.stage]} ·{' '}
                            {phase === 'hold' ? '复验' : '初筛'}
                          </option>
                        ),
                    )}
                  </optgroup>
                ),
            )}
            {personal.length > 0 && (
              <optgroup label="本机手动输入">
                {personal.map(({ s, i }) => (
                  <option key={i} value={'local-' + s.hash}>
                    手动局 {i + 1} · {clock(s.frames)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        ) : (
          <span>各版本使用自己的脚本玩家</span>
        )}
        <span className="fl-flex" />
        {shared && (
          <span className="fl-label">按键来自版本 {reel.list[reel.source]?.letter} · 所有版本同种子</span>
        )}
      </div>
      {shared && reel.note && (
        <div className="fl-clue">
          <span>{reel.note}</span>
          {reel.focus !== undefined && (
            <button className="fl-link" onClick={() => go(reel.focus!)}>
              <RotateCcw />
              回到卡点前
            </button>
          )}
        </div>
      )}
      <div className="fl-tabs-small">
        {reel.list.map((l, i) => (
          <button key={i} aria-pressed={phone === i} onClick={() => setPhone(i)}>
            {l.letter} · {candidateName(r, l.candidate, i)}
          </button>
        ))}
      </div>
      <div className={'fl-cameras count-' + reel.list.length}>
        {reel.list.map((lane, i) => {
          const c = lane.candidate,
            g = frames[i],
            live = signature(b.draft) === signature(c.spec)
          return (
            <article className={'fl-camera' + (phone === i ? ' shown' : '')} key={i}>
              <div className="fl-camera-title">
                <em>{lane.letter}</em>
                <b>{candidateName(r, c, i)}</b>
                {live && <small>当前设计</small>}
              </div>
              <div className="fl-feed">
                <Still spec={c.spec} frame={g} hud label={lane.letter + ' 版实机'} />
                {t > 0 && !!lane.inputs[t - 1] && (
                  <div>
                    <kbd>{keyLabels(lane.inputs[t - 1])}</kbd>
                  </div>
                )}
              </div>
              <div className="fl-scene-copy">
                <b>
                  {g.zone.name} · {g.step}/{g.zone.phrases.length}
                </b>
                <span>{explain(g)}</span>
              </div>
              <p>
                {i === 0
                  ? '当前轮开始时的规则。' +
                    choices.voice[c.spec.voice] +
                    '，' +
                    choices.layout[c.spec.layout] +
                    '。'
                  : diffText(r.candidates[0].spec, c.spec)}
              </p>
              <div className="fl-camera-ops">
                <button onClick={() => take(i)} disabled={!!b.job || g.phase === 'won'}>
                  <Hand />
                  从这里接管
                </button>
                <button
                  disabled={!!b.job}
                  onClick={() => {
                    toggle(false)
                    play({ spec: c.spec, seed: c.hold.proof?.seed })
                  }}
                >
                  <Play />
                  试玩
                </button>
                {!live && b.mode !== 'auto' && (
                  <button
                    onClick={() => {
                      toggle(false)
                      adopt(i)
                    }}
                  >
                    选用
                  </button>
                )}
              </div>
            </article>
          )
        })}
      </div>
      <div className="fl-ruler">
        <div className="fl-transport">
          <button
            className="fl-transport-play"
            title={going ? '暂停' : '同步播放'}
            onClick={() => {
              if (step.current >= reel.total) go(0)
              toggle(!going)
            }}
          >
            {going ? <Pause /> : <Play fill="currentColor" />}
          </button>
          <IconBtn label="回到开头" onClick={() => go(0)}>
            <RotateCcw />
          </IconBtn>
          <span>
            {clock(t)} <em>/ {clock(reel.total)}</em>
          </span>
          <button onClick={() => rate(speed === 1 ? 2 : speed === 2 ? 0.5 : 1)}>{speed}×</button>
          <i className="fl-flex" />
          {shared && first && (
            <>
              <button className="fl-link" onClick={() => go(first.at)}>
                首处分歧 · {first.label}
              </button>
              <IconBtn label="下一处分歧" onClick={() => go(row?.at || first.at)}>
                <SkipForward />
              </IconBtn>
            </>
          )}
        </div>
        <div className="fl-track">
          <input
            type="range"
            min={0}
            max={reel.total}
            value={t}
            aria-label="同步试玩时间轴"
            onChange={e => go(+e.target.value)}
            style={{
              background: 'linear-gradient(90deg,var(--accent) ' + (100 * t) / reel.total + '%,#e8e7ef 0%)',
            }}
          />
          {shared &&
            reel.marks
              .slice(0, 32)
              .map(m => <i key={m.at} style={{ left: (100 * m.at) / reel.total + '%' }} />)}
        </div>
        <div className="fl-jumps">
          {reel.list[reel.source].chapters.map((n, i) => (
            <button onClick={() => go(n + 12)} key={i}>
              <span>0{i + 1}</span>
              {areaNames[i]}
            </button>
          ))}
        </div>
        <p>
          {shared
            ? reel.caption + '。共享输入只解释这串操作的结果。'
            : '每个版本按自己的规则操作，无法用同一时刻的进度判断优劣。'}
          　
          <button className="fl-link" onClick={() => goto('rsi')}>
            查看独立脚本评审 <ArrowRight />
          </button>
        </p>
      </div>
      {choice !== undefined && <Adopt review={r} index={choice} close={() => adopt(undefined)} />}
    </section>
  )
}
export function Parallel() {
  const { review, page } = useLine()
  return (
    <div className="fl-scroll-page">
      <div className="fl-panel">
        <PageTitle page="parallel" />
        {page === 'decision' ? <Decision /> : review ? <Theater key={review.cycle} r={review} /> : <Empty />}
        {page !== 'decision' && <RunPanel />}
      </div>
    </div>
  )
}
function Evidence({ r }: { r: Review }) {
  const { b, see, goto, play, trace } = useLine()
  const [choice, select] = useState(r.selected ?? r.pick)
  const [ask, show] = useState(false)
  const [hold, test] = useState(true)
  const item = r.candidates[choice] || r.candidates[0],
    current = hold ? item.hold : item.train,
    spot = current.example
  const base = hold ? r.candidates[0].hold : r.candidates[0].train
  const matches = signature(item.spec) === signature(b.draft)
  return (
    <>
      <section className="fl-finding">
        <div>
          <Repeat2 />
          <b>第 {r.cycle} 轮</b>
          <span>{r.tests} 局脚本测试</span>
          <span>{aims[r.goal]}</span>
        </div>
        <h2>
          {r.applied
            ? (r.selectedBy === '自动优化'
                ? '自动采用 '
                : r.selectedBy === '导演'
                  ? '导演选用 '
                  : '手动选用 ') + (r.candidates[r.selected ?? r.pick]?.label || '提案')
            : r.pick
              ? '建议采用 ' + r.candidates[r.pick].label
              : '保留对照版本'}
        </h2>
        <p>
          {r.applied && r.selectedBy !== '自动优化' ? '脚本评审意见　' : ''}
          {r.reason}
        </p>
        <button onClick={() => see(r)} className="fl-link">
          检查平行试玩 <ArrowUpRight />
        </button>
      </section>
      <div className="fl-evidence">
        <div className="fl-evidence-main">
          <header>
            <h3>方案对比</h3>
            <div className="fl-seg">
              <button aria-pressed={!hold} onClick={() => test(false)}>
                初筛
              </button>
              <button aria-pressed={hold} onClick={() => test(true)}>
                独立复验
              </button>
            </div>
          </header>
          <div className="fl-evidence-table">
            <table>
              <thead>
                <tr>
                  <th>每版 {base.trained} 局</th>
                  {r.candidates.map((c, i) => (
                    <th key={i} className={i === choice ? 'on' : ''}>
                      <button onClick={() => select(i)}>
                        {'ABC'[i]}　{candidateName(r, c, i)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[
                  ['目标得分', 'score', ''],
                  ['常规通关', 'rate', '%'],
                  ['模拟新手', 'novice', '%'],
                  ['逆潮通关', 'hard', '%'],
                  ['每局交替收弦', 'changes', ' 次'],
                  ['每局借潮', 'borrowed', ' 次'],
                  ['每局静潮', 'stills', ' 次'],
                  ['每局受击', 'damage', ' 次'],
                  ['每局坠落', 'falls', ' 次'],
                  ['连续卡关 ≥ 10 秒', 'stalled', ' 局'],
                  ['单键连按通关', 'single', ' / ' + base.controlCount],
                  ['交替乱按通关', 'mashed', ' / ' + base.controlCount],
                  ['只用拨弦通关', 'noBack', ' / ' + base.controlCount],
                  ['教学后只回身通关', 'noCast', ' / ' + base.controlCount],
                  ['通关平均时长', 'pace', ' 秒'],
                ].map(([name, key, unit]) => (
                  <tr key={key}>
                    <td>{name}</td>
                    {r.candidates.map((c, i) => {
                      const stats = hold ? c.hold : c.train
                      return (
                        <td className={i === choice ? 'on' : ''} key={i}>
                          <button onClick={() => select(i)}>
                            {key === 'pace' && !stats.completed
                              ? '—'
                              : String(stats[key as keyof typeof stats]) + unit}
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            每版 {base.samples}{' '}
            局常规脚本均分给新手、稳健和快速三类玩家。另含逆潮与四组删减操作。通过率分母只含对应组。首枚教学铃要求拨弦，“只回身”从第二组开始。
          </p>
          <details>
            <summary>评分与数据边界</summary>
            <p>
              {goalDetail[r.goal]}
              得分按完成情况、受击、两种收弦的使用、卡关与脚本删减结果计算。每次仅从初筛提名一项，换种子复验。两批都至少增加
              1
              分，且通关、卡关、单招与输入回归均达标才能自动采用。选择「决策深度」时，还要求上行路线至少能对照四处白铃，两招各有更快的场合，至少一处需要在用时与得分间取舍。
            </p>
            <p>脚本玩家能读取关卡参考位置。分数衡量既定目标的达成程度，玩家是否觉得好玩需要真人反馈。</p>
          </details>
        </div>
        <aside>
          <div className="fl-seg">
            {r.candidates.map((_, i) => (
              <button key={i} aria-pressed={choice === i} onClick={() => select(i)}>
                {'ABC'[i]} 案
              </button>
            ))}
          </div>
          <h3>{candidateName(r, item, choice)}</h3>
          <p>{item.note}</p>
          <div className="fl-evidence-img">
            <Still stage={current.stopCount ? current.stage : 1} spec={item.spec} time={99} />
          </div>
          <b>{current.risk}</b>
          {spot && (
            <div className="fl-problem">
              <p>
                {spot.count} 局常规脚本停在
                {spot.error ? placeName(item.spec, spot.error) : areaNames[spot.stage]}。
                {spot.error ? '抽取的一局出现了「' + errors[spot.error.kind][0] + '」。' : ''}
              </p>
              <button className="fl-link" onClick={() => trace(r, (hold ? 'hold-' : 'train-') + choice)}>
                用这局输入做平行回放 <ArrowUpRight />
              </button>
            </div>
          )}
          {item.forks && (
            <div className="fl-lookahead">
              <b>白铃抉择 · 上行</b>
              <p>
                共 {item.forks.points} 处，两边都能走完 {item.forks.paired} 处。回身更快 {item.forks.back}{' '}
                处，拨弦更快 {item.forks.forward} 处。{item.forks.trade} 处需在速度和得分间取舍。
              </p>
              <button className="fl-link" onClick={() => trace(r, 'fork-' + choice)}>
                看后续推演 <ArrowUpRight />
              </button>
              <details>
                <summary>如何判定</summary>
                <p>
                  同一拍分别回身和拨弦。松手 24 帧后，由相同脚本根据各自位置继续，最多 8 秒。用时差至少 0.2
                  秒才算更快。较慢的一侧多得至少 100 分算一次取舍。单独推演，不计入 {r.tests} 局。
                </p>
              </details>
            </div>
          )}
          <p>{choice ? diffText(r.candidates[0].spec, item.spec) : '本轮按键均在同一版关卡规则上执行。'}</p>
          {current.proof ? (
            <>
              <p>
                上行花庭 {clock(current.proof.frames)} · {current.proof.hash}
                <br />
                下行夜航 {clock(current.proof.canal.frames)} · {current.proof.canal.hash}
              </p>
            </>
          ) : (
            <p>暂未验证两条完整路线</p>
          )}
          {item.gates.length > 0 && <div className="fl-warn">{item.gates.join('。')}。</div>}
          <p>
            {item.regressionCount
              ? '回放了 ' +
                item.regressionCount +
                ' 段真人输入，' +
                (item.improved ?? 0) +
                ' 段改善，' +
                item.regressed +
                ' 段出现进度或受击退步。'
              : '本次没有可比的真人输入。'}
          </p>
          <Btn
            icon={<Play />}
            disabled={!!b.job}
            onClick={() => play({ spec: item.spec, demo: !!current.proof, seed: current.proof?.seed })}
          >
            {current.proof ? '演示上行 · 落花庭' : '试走此方案'}
          </Btn>
          {current.proof && (
            <Btn
              icon={<Play />}
              disabled={!!b.job}
              onClick={() => play({ spec: item.spec, demo: true, seed: current.proof!.canal.seed })}
            >
              演示下行 · 夜航渠
            </Btn>
          )}
          {b.mode !== 'auto' && !matches && (
            <Btn kind="primary" onClick={() => show(true)}>
              采用这版设计
            </Btn>
          )}
          {!validReview(b, r) && (
            <button className="fl-link" onClick={() => goto('canvas')}>
              方案来自历史设计
              <ArrowUpRight />
            </button>
          )}
        </aside>
      </div>
      {ask && <Adopt review={r} index={choice} close={() => show(false)} />}
    </>
  )
}
export function ReviewPage() {
  const { b, review, play, trace } = useLine()
  const evidence = useMemo(
    () => b.sessions.map(s => ({ where: friction(s), matches: !!review && compatible(review, s) })),
    [b.sessions, review],
  )
  return (
    <div className="fl-scroll-page">
      <div className="fl-panel">
        <PageTitle page="rsi" />
        <RunPanel />
        {review ? <Evidence key={review.cycle} r={review} /> : <Empty />}
        {review && <Blind key={'pair' + review.cycle} review={review} />}
        <section className="fl-human">
          <h3>本机真人试玩 · {b.sessions.length} 段</h3>
          <p>
            从头手动试玩后，可在暂停或结算时反馈。打开路线、接管演示的记录标为辅助局，选段练习不写入。最多使用最近
            6 段同规则、至少 2
            秒的无辅助输入阻止退步。标记“卡住了”后，下一轮选择“按证据优化”，主游戏设计师会优先检查最近的失误。
          </p>
          {b.sessions.map((s, i) => (
            <div key={s.hash + i}>
              <b>
                {s.assisted ? '辅助局' : '手动局'}　{clock(s.frames)}
              </b>
              <span>
                {areaNames[s.result.stage]} · {s.result.completed} 组 · {s.result.hits} 次受击
              </span>
              <span>
                {s.rated === 'again'
                  ? '还想再玩'
                  : s.rated === 'flat'
                    ? '太简单了'
                    : s.rated === 'stuck'
                      ? '卡住了'
                      : '未评价'}
              </span>
              {evidence[i].where && (
                <span>
                  {placeName(s.spec, evidence[i].where!)} · {errors[evidence[i].where!.kind][0]}
                </span>
              )}
              {review && evidence[i].matches && (
                <button className="fl-link" onClick={() => trace(review, 'local-' + s.hash)}>
                  <Columns2 />
                  回放到各版本
                </button>
              )}
              <button
                className="fl-link"
                onClick={() =>
                  play({
                    spec: s.spec,
                    from: {
                      seed: s.seed,
                      hard: s.hard,
                      trace: unpack(s.inputs).slice(0, Math.max(0, s.frames - 180)),
                    },
                  })
                }
              >
                从末尾前 3 秒接管 <Hand />
              </button>
            </div>
          ))}
        </section>
      </div>
    </div>
  )
}
export function Archive() {
  const { b, edit, play, goto, see } = useLine()
  const [choice, ask] = useState<number>()
  const v = b.versions.find(x => x.num === choice)
  return (
    <div className="fl-scroll-page">
      <div className="fl-panel">
        <PageTitle page="history" />
        {!b.versions.length && <Empty />}
        <div className="fl-history-view">
          <section>
            {b.versions.map((v, i) => {
              const parent = b.versions[i + 1]
              const diff = parent ? diffText(parent.spec, v.spec) : '首个构建'
              return (
                <article key={v.num}>
                  <div className="fl-history-image">
                    <Still spec={v.spec} time={129} />
                  </div>
                  <div>
                    <div>
                      <b>
                        {ver(v.num)} · {v.title}
                      </b>
                      {v.num === b.head && <small>已合成</small>}
                    </div>
                    <p>{diff || v.reason}</p>
                    <span>
                      {v.source}　{v.source === '样板' ? '内置' : fmtTime(v.at)}　·　{aims[v.goal]}　·　
                      {v.proof?.hash}
                    </span>
                    <div className="fl-camera-ops">
                      <button disabled={!!b.job} onClick={() => play({ spec: v.spec, seed: v.proof?.seed })}>
                        <Play />
                        试玩
                      </button>
                      {v.num !== b.head || isDraft(b) ? (
                        <button disabled={!!b.job} onClick={() => ask(v.num)}>
                          <Undo2 />
                          恢复为新版
                        </button>
                      ) : (
                        <button onClick={() => goto('canvas')}>
                          <ArrowUpRight />
                          回到画布
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              )
            })}
          </section>
          <aside>
            <h3>迭代轨迹</h3>
            {b.reviews.map(r => (
              <button key={r.cycle} onClick={() => see(r, true)}>
                <div>
                  <b>
                    第 {r.cycle} 轮 · {levers[r.lever]}
                  </b>
                  <p>{r.reason}</p>
                </div>
                <ChevronRight />
              </button>
            ))}
          </aside>
        </div>
        {v && (
          <Modal
            title={'从 ' + ver(v.num) + ' 恢复'}
            dismiss={() => ask(undefined)}
            footer={
              <>
                <Btn onClick={() => ask(undefined)}>取消</Btn>
                <Btn
                  kind="primary"
                  disabled={changes(b.draft, v.spec).some(k => b.locks.includes(k.key))}
                  onClick={() => {
                    edit(f => restoreBook(f, v))
                    ask(undefined)
                  }}
                >
                  恢复并保存为新版
                </Btn>
              </>
            }
          >
            <p>保留原构建。未合成的草稿将被替换，锁定项须先解锁。</p>
            <p>{diffText(b.draft, v.spec)}</p>
          </Modal>
        )}
      </div>
    </div>
  )
}
