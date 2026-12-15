import { useState, useMemo, useEffect } from 'react'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  GitFork,
  Maximize2,
  Pause,
  Play,
  Repeat2,
  Route,
  Scale,
  Settings2,
  Split,
} from 'lucide-react'
import { useStudio } from '../studio.tsx'
import { Btn, IconBtn } from '../components/ui.tsx'
import { Picture } from '../runtime/Stage.tsx'
import { type Revision, lookup, refName, shortName } from '../core/project.ts'
import { type Goal, goals, pct, utility } from '../core/evaluate.ts'
import { playLoop, has, diff } from '../core/spec.ts'
import { pitch } from '../core/branches.ts'
import { progress } from '../core/play.ts'
import { questionFor } from '../core/choice.ts'
import { clock, describe } from '../core/replay.ts'
import { defaults, configureAuto, ticket } from '../core/autopilot.ts'
import { type Mode } from './flow.ts'
import { usePlayer, Scrub } from './Transport.tsx'
import {
  choiceReels,
  editionReels,
  quickReport,
  maps,
  startMap,
  scenarios,
  choicesBySeed,
} from './projectLens.ts'

export type Scope = {
  zoom: boolean
  focus: (n: boolean) => void
  show: (v: boolean) => void
  shared: boolean
  scene: number
  change: (n: number) => void
  frames: Revision[]
  mode: Mode
  frozen: boolean
  edit: () => void
}
export function ProjectRules({ scope: l }: { scope: Scope }) {
  const { p, s, v, select, diagram } = useStudio()
  const { q, design } = { q: questionFor(s), design: pitch(s) }
  const loop = playLoop(s),
    disabled = s.kind === 'grow' && !has(s, 'improve')
  const aside = () => (l.zoom ? l.edit() : l.focus(true))
  const groups = useMemo(() => (l.zoom && !disabled ? choicesBySeed(s) : []), [s, l.zoom, disabled])
  return (
    <>
      <div className="fl-node-top lc-title">
        <Route />
        <b>玩法设计</b>
        <span className="fl-flex" />
        <small className="fl-by">{refName(v)}</small>
        <IconBtn label={l.zoom ? '编辑当前设计' : '放大玩法设计'} onClick={aside}>
          {l.zoom ? <Settings2 /> : <Maximize2 />}
        </IconBtn>
      </div>
      <div className="pg-steps">
        {loop.map((step, i) => (
          <span key={i}>
            <i>{'0' + (i + 1)}</i>
            {step}
          </span>
        ))}
      </div>
      <div className="pg-verb" title={design.short}>
        {design.verb}
      </div>
      <div className="pg-candidate lc-control">
        <select aria-label="画布设计版本" value={v.id} onChange={e => select(e.currentTarget.value)}>
          {p.versions.map(x => (
            <option value={x.id} key={x.id}>
              {shortName(x)}
            </option>
          ))}
        </select>
        <IconBtn label="玩法设定" onClick={l.edit}>
          <Settings2 />
        </IconBtn>
      </div>
      {l.zoom && (
        <div className="lc-extra pg-cycle">
          <p>{design.short}</p>
          <div className="pg-question">
            <b>{disabled ? '当前没有改良规则' : q.title}</b>
            <p>{disabled ? '可以切换版本，或在编辑器中开启改良。' : q.test}</p>
            {disabled ? (
              <button className="lc-evidence" onClick={() => l.show(true)}>
                按键对照
                <ArrowUpRight />
              </button>
            ) : (
              <div className="pg-groups lc-control" role="group" aria-label="十八个场景的策略结果">
                <small>18 场景</small>
                {groups.map(g => (
                  <button
                    key={g.name}
                    aria-pressed={!l.shared && g.indexes.includes(l.scene)}
                    title={'切换到' + g.name + '的场景 · ' + g.indexes.join('、')}
                    onClick={() => {
                      const i = g.indexes.indexOf(l.scene)
                      l.show(false)
                      l.change(g.indexes[(i + 1) % g.number])
                    }}
                  >
                    {g.name} {g.number}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="lc-rule-note">
            {p.head === v.id ? '当前主版本' : '正在查看 ' + refName(v) + '，主版本未改动'}
          </div>
          <div className="lc-design-end">
            <Btn kind="ghost" onClick={l.edit}>
              <Settings2 />
              玩法细节
            </Btn>
            <Btn kind="tint" onClick={() => diagram(false, 'build')}>
              <Play />
              试玩这版
            </Btn>
          </div>
        </div>
      )}
    </>
  )
}
const num = (s: string) => s.replace(/\.0+$/, '')
export function ProjectPair({ scope: l }: { scope: Scope }) {
  const { v, p, s, openParallel } = useStudio()
  const [other, pick] = useState('')
  const others = l.frames.filter(x => x.id !== v.id)
  const peer = others.find(x => x.id === other) ?? others[0]
  const { scene: seed, change: set } = l
  const [source, follow] = useState('')
  const take = p.runs.find(x => x.revision === v.id && x.id === source)
  const disabled = s.kind === 'grow' && !has(s, 'improve')
  const shared = !!(l.shared || disabled) && !!peer
  const move = (n: number) => set((n + scenarios + 1) % (scenarios + 1))
  const options = p.runs.filter(x => x.revision === v.id && x.trace.inputs.length > 0)
  return (
    <>
      <div className="fl-node-top lc-title">
        <GitFork />
        <b>平行推演</b>
        {peer && (
          <div className="lc-kind">
            <button aria-pressed={!shared} disabled={disabled} onClick={() => l.show(false)}>
              两种策略
            </button>
            <button aria-pressed={shared} onClick={() => l.show(true)}>
              同键比版
            </button>
          </div>
        )}
        <span className="fl-flex" />
        {l.zoom && (
          <small className="lc-source">{shared ? (take ? '操作记录' : '同一串按键') : '同场景 · 脚本'}</small>
        )}
        <IconBtn
          label={l.zoom ? '进入平行试玩' : '放大平行推演'}
          onClick={l.zoom ? openParallel : () => l.focus(true)}
        >
          {l.zoom ? <ArrowUpRight /> : <Maximize2 />}
        </IconBtn>
      </div>
      <div className="lc-selectline lc-control">
        {shared ? (
          <>
            {l.zoom && (
              <select
                aria-label="旧项目按键来源"
                value={take?.id || ''}
                onChange={e => follow(e.currentTarget.value)}
              >
                <option value="">脚本输入</option>
                {options.map((x, i) => (
                  <option key={x.id} value={x.id}>
                    {x.assisted ? '辅助' : '手动'}局 {i + 1}
                  </option>
                ))}
              </select>
            )}
            <span>{refName(v)} 对照</span>
            <select aria-label="画布对照版本" value={peer.id} onChange={e => pick(e.currentTarget.value)}>
              {others.map(x => (
                <option key={x.id} value={x.id}>
                  {shortName(x)}
                </option>
              ))}
            </select>
          </>
        ) : (
          <>
            <IconBtn label="上一个测试场景" onClick={() => move(seed - 1)}>
              <ChevronLeft />
            </IconBtn>
            <select aria-label="画布决策场景" value={seed} onChange={e => move(+e.currentTarget.value)}>
              <option value={0}>当前关卡</option>
              {Array.from({ length: scenarios }, (_, i) => (
                <option key={i} value={i + 1}>
                  测试场景 {i + 1}
                </option>
              ))}
            </select>
            <IconBtn label="下一个测试场景" onClick={() => move(seed + 1)}>
              <ChevronRight />
            </IconBtn>
          </>
        )}
      </div>
      {shared ? (
        <VersionView key={v.id + peer.id + (take?.id || '')} l={l} peer={peer} trace={take?.trace} />
      ) : disabled ? (
        <div className="lc-no-pair">当前版本尚未开启改良，请先在玩法中配置。</div>
      ) : (
        <StrategyView key={v.id + seed} l={l} seed={seed ? startMap + seed - 1 : 0} />
      )}
    </>
  )
}
function StrategyView({ l, seed }: { l: Scope; seed: number }) {
  const { s, w } = useStudio()
  const plan = useMemo(() => choiceReels(s, seed), [s, seed])
  const t = usePlayer(plan.first, plan.last, plan.highlight, l.frozen)
  const unit =
    s.kind === 'space'
      ? s.mission === 'escape'
        ? '离冰裂'
        : '余氧'
      : s.kind === 'rally'
        ? '用时'
        : s.kind === 'grow'
          ? '结余'
          : ''
  return (
    <>
      <div className="lc-feeds">
        {plan.lanes.map(({ name, result, film }, i) => {
          const frame = film.at(t.at)
          return (
            <div className="lc-camera" key={i}>
              <button
                className="lc-shot"
                title="跳到这一侧的终点"
                aria-label={name + '的终点'}
                data-frame={frame.state.t}
                onClick={() => t.move(film.length)}
              >
                <Picture
                  s={s}
                  game={frame}
                  images={w.library}
                  width={680}
                  label={name}
                  className="be-still"
                />
                <span className="lc-caption">
                  <kbd>{i ? 'B' : 'A'}</kbd>
                  {name}
                </span>
                <span className="lc-time">
                  {result.valid ? unit + ' ' + result.label : result.label === '—' ? '未启用' : '未达成'}
                </span>
              </button>
              <div className="lc-frame-under">{describe(frame)}</div>
            </div>
          )
        })}
      </div>
      <Scrub timeline={t} point={Math.max(plan.first, plan.next)} label={clock(s, t.at)}>
        {l.zoom && (
          <>
            <button className="lc-mark" onClick={() => t.move(plan.first)}>
              起点
            </button>
            <button className="lc-mark" onClick={() => t.move(plan.highlight)}>
              看差别
            </button>
          </>
        )}
      </Scrub>
      <div className="lc-insight">
        <Split />
        <span>
          {plan.outcomes}
          {l.zoom ? ' · ' + plan.lanes[0].result.context : ''}
        </span>
      </div>
      {l.zoom && <div className="lc-method">相同场景，两种策略。图中显示各自终点值，点画面定位。</div>}
    </>
  )
}
function VersionView({
  l,
  peer,
  trace,
}: {
  l: Scope
  peer: Revision
  trace?: { inputs: number[]; seed: number }
}) {
  const { v, w, compare } = useStudio()
  const plan = useMemo(() => editionReels(v, peer, trace), [v, peer, trace])
  const t = usePlayer(plan.first, plan.last, plan.highlight, l.frozen)
  const expand = () =>
    compare({ style: 'shared', a: v.id, b: peer.id, startAt: t.at, trace: plan.trace, source: '画布推演' })
  return (
    <>
      <div className="lc-feeds">
        {plan.lanes.map(({ rev, film }, i) => {
          const g = film.at(t.at)
          return (
            <div className="lc-camera" key={i}>
              <button
                className="lc-shot"
                data-frame={g.state.t}
                aria-label={'展开' + refName(rev) + '输入对照'}
                title="展开同帧对照"
                onClick={expand}
              >
                <Picture
                  s={rev.spec}
                  images={w.library}
                  game={g}
                  width={680}
                  className="be-still"
                  label={rev.title}
                />
                <span className="lc-caption">
                  <kbd>{i ? 'B' : 'A'}</kbd>
                  {shortName(rev)}
                </span>
                <span className="lc-time">进度 {pct(progress(g))}</span>
              </button>
              <div className="lc-frame-under">{describe(g)}</div>
            </div>
          )
        })}
      </div>
      <Scrub timeline={t} point={plan.next} label={clock(v.spec, t.at)}>
        {l.zoom && (
          <button className="lc-mark" onClick={() => t.move(plan.next)}>
            {plan.next ? '首处分歧' : '起点'}
          </button>
        )}
      </Scrub>
      <div className="lc-insight">
        <Split />
        <span>{plan.outcomes}</span>
      </div>
      {l.zoom && <div className="lc-method">同一串按键输入两版，点画面可展开对照。</div>}
    </>
  )
}

function AutoLaunch({ scope: l }: { scope: Scope }) {
  const { p, patch, main } = useStudio()
  const config = defaults(p)
  const [goal, pick] = useState(config.goal)
  const [rounds, set] = useState(config.rounds)
  useEffect(() => {
    pick(config.goal)
    set(config.rounds)
  }, [config.goal, config.rounds])
  const on = !!p.auto?.enabled
  const preview = p.active !== p.head
  const start = () => patch(x => configureAuto(x, true, { ...defaults(x), goal, rounds, continuous: false }))
  const pause = () => patch(x => configureAuto(x, false))
  return (
    <div className="lc-bottom-row pg-next">
      <span>
        {preview
          ? '主版本 ' + refName(lookup(p, p.head)!) + ' · 预览未写入'
          : on
            ? '自动优化已开启'
            : '开启后按目标复验，达标更新主版'}
      </span>
      {on && (
        <Btn onClick={pause}>
          <Pause />
          关闭自动
        </Btn>
      )}
      {preview && l.mode !== 'auto' ? (
        <Btn kind="tint" onClick={() => main(p.active)}>
          <CircleCheck />
          设为主版本
        </Btn>
      ) : !ticket(p) && !preview ? (
        <>
          <select
            className="lc-control"
            value={goal}
            aria-label="画布优化目标"
            onChange={e => pick(e.currentTarget.value as Goal)}
          >
            {Object.entries(goals).map(([k, n]) => (
              <option value={k} key={k}>
                {n}
              </option>
            ))}
          </select>
          <select
            className="lc-control"
            value={rounds}
            aria-label="每批优化轮数"
            onChange={e => set(+e.currentTarget.value)}
          >
            {[1, 2, 3, 4].map(n => (
              <option key={n} value={n}>
                {n} 轮
              </option>
            ))}
          </select>
          <Btn kind="tint" onClick={start}>
            <Repeat2 />
            {on ? '再跑一批' : '开启全自动'}
          </Btn>
        </>
      ) : null}
    </div>
  )
}
export function ProjectEvolution({ scope: l }: { scope: Scope }) {
  const { p, v, open, job, select } = useStudio()
  const [metric, set] = useState('pass')
  const config = defaults(p)
  const last = p.auto?.last
  const running = !!ticket(p)
  const rows = useMemo(() => l.frames.map(x => quickReport(x.spec)), [l.frames.map(f => f.id).join('|')])
  const h = lookup(p, p.head)!
  const current = v.id === p.head
  const note = !current
    ? diff(h.spec, v.spec).slice(0, 3).join('，') || v.note
    : last?.message || questionFor(v.spec).title
  const expand = () => (l.zoom ? open('auto') : l.focus(true))
  return (
    <>
      <div className="fl-node-top lc-title">
        <Repeat2 />
        <b>自动进化</b>
        <em>RSI</em>
        <small>{running ? '正在运行' : last ? '已完成 ' + p.auto?.cycles + ' 组' : '待启动'}</small>
        <span className="fl-flex" />
        <small className="lc-goal">
          <Scale />
          {goals[config.goal]}
        </small>
        <IconBtn label={l.zoom ? '自动优化设置' : '放大自动进化'} onClick={expand}>
          {l.zoom ? <Settings2 /> : <Maximize2 />}
        </IconBtn>
      </div>
      <div className="lc-audit">
        <div className="lc-ranking">
          <div className="lc-legend">
            <span>试跑 · 每版 {rows[0]?.n || 18} 局</span>
            <select
              aria-label="画布试跑指标"
              className="lc-control"
              value={metric}
              onChange={e => set(e.currentTarget.value)}
            >
              <option value="pass">通关率</option>
              <option value="progress">平均进度</option>
              <option value="score">目标分</option>
            </select>
          </div>
          {l.frames.map((r, i) => {
            const x = rows[i]
            const val =
              metric === 'pass'
                ? x.rate * 100
                : metric === 'score'
                  ? utility(x, config.goal)
                  : x.progress * 100
            return (
              <button
                className={'lc-option' + (r.id === p.head ? ' is-main' : '')}
                key={r.id}
                onClick={() => select(r.id)}
                aria-pressed={r.id === v.id}
                title={r.note}
              >
                <span className="lc-letter">{'ABC'[i]}</span>
                <span className="lc-cname">{r.title}</span>
                <i>
                  <i style={{ width: Math.max(0, Math.min(val, 100)) + '%' }} />
                </i>
                <b>
                  {num(val.toFixed(1))}
                  {metric === 'score' ? '' : '%'}
                </b>
                {r.id === p.head ? <CircleCheck /> : <ChevronRight />}
              </button>
            )
          })}
        </div>
        <div className="lc-explain">
          <div className="lc-verdict">
            <b>
              {running
                ? '复验主版本'
                : !current
                  ? '预览 · ' + v.title
                  : last
                    ? {
                        adopted: '已自动采用',
                        kept: '保留主版本',
                        rollback: '已回退',
                        restored: '已恢复',
                        error: '复验中断',
                      }[last.mode]
                    : '选一个版本看决策差别'}
            </b>
            <button className="lc-evidence" onClick={() => open('auto')}>
              设置
              <ArrowUpRight />
            </button>
          </div>
          <p title={note}>{running ? job?.detail || '核对主版本、锁定项与手动局。' : note}</p>
          {l.zoom && (
            <small>
              {current && last
                ? '上批检验 ' + last.examined + ' 案 · ' + last.traces + ' 段输入回归'
                : '快速试跑用 ' + maps + ' 个场景和 3 种脚本。自动采用另做复验。'}
            </small>
          )}
        </div>
      </div>
      <AutoLaunch scope={l} />
    </>
  )
}
