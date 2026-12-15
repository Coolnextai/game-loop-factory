import { cueDelta } from './bench/sight.ts'
import { useState, useEffect, useMemo, useRef } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  Columns2,
  ShieldCheck,
  Lock,
  Play,
  Repeat2,
  History,
  RotateCcw,
  Info,
  MessageSquareText,
  Activity,
} from 'lucide-react'
import { Btn, IconBtn, Modal, Note } from '../components/ui.tsx'
import { ver } from '../canvas/flow.ts'
import {
  type Axis,
  type Design,
  axisList,
  axes,
  axisFields,
  labels,
  difference,
  playbooks,
  doubleShore,
} from '../tide/design.ts'
import { Film } from '../tide/Film.tsx'
import { take, nextTake, splitMoment, approaches, type Approach } from '../tide/pilot.ts'
import { head, num, pending, decide, restore, complete, block, vote, start } from './line.ts'
import { type Metrics, meaning, scripts, measured, unit, decode, freshClear } from './evidence.ts'
import { type Round, diagnostic, locked, tradeoffs, recheck } from './evolve.ts'
import { graph } from './plan.ts'
import { useWorkshop } from './context.tsx'
import { Action, Section } from './Studio.tsx'
import { highlights } from './witness.ts'
import { Survey, Signal } from './Survey.tsx'
import { MetricStrip } from './Board.tsx'
import { decisions, pickPoint } from './forks.ts'
export const verdict = (r: Round) =>
  r.accepted === r.from
    ? '保留 ' + ver(r.from)
    : r.accepted
      ? '采纳 ' + ver(r.accepted)
      : r.gate === 'human'
        ? '需要复玩'
        : r.gate === 'ready'
          ? '待选版'
          : '保留当前版'
function Proof({
  liveCue,
  a,
  b,
  d,
  active,
  set,
  show,
}: {
  liveCue?: ReturnType<typeof cueDelta>
  a: Metrics
  b: Metrics
  d: Design
  active: Axis
  set: (k: Axis) => void
  show: (seed: number, strategy: Approach, frame: number, repeat?: boolean) => void
}) {
  const { play } = useWorkshop()
  const [picked, choose] = useState(0)
  const cues = useMemo(() => highlights(d, b.seeds, active), [active, b, d])
  useEffect(() => choose(0), [cues])
  const event = cues[picked] || cues[0]
  const reel = event?.reel
  const costs = tradeoffs(a, b)
  const rows: [string, string | number, string | number][] = [
    ['通关', a.clears + ' / ' + a.played, b.clears + ' / ' + b.played],
    ['慢反应通关', a.novice + ' / ' + a.seeds.length, b.novice + ' / ' + b.seeds.length],
    ['单键通关', a.spam, b.spam],
    ['可达结局', a.endings.join('、') || '无', b.endings.join('、') || '无'],
    ['成功打法组合', a.distinct, b.distinct],
    ['通关中位时长', (a.median / 60).toFixed(1) + ' 秒', (b.median / 60).toFixed(1) + ' 秒'],
    ['受击总数', a.damage, b.damage],
    ['使用连技通关', a.spend, b.spend],
    ['铸铃通关', a.forge, b.forge],
    ['接取并完成委托', a.fulfilled + ' / ' + a.signed, b.fulfilled + ' / ' + b.signed],
    ['继承再战通关', a.returned + ' / ' + a.starts, b.returned + ' / ' + b.starts],
    ['双重加护通关', a.joint, b.joint],
    ['接信 / 遇到来信', a.accepts + ' / ' + a.letters, b.accepts + ' / ' + b.letters],
    ['跨局送达', a.delivered, b.delivered],
    ['最短提示时长', a.eye.lead + ' 帧', b.eye.lead + ' 帧'],
    [
      '预警截面达标数',
      a.eye.film.hits + ' / ' + a.eye.film.total,
      b.eye.film.hits + ' / ' + b.eye.film.total,
    ],
    ['背景分离样本', a.eye.readable + ' / ' + a.eye.patches, b.eye.readable + ' / ' + b.eye.patches],
  ]
  return (
    <>
      {costs.length > 0 && (
        <div className="pf-costs">
          <strong>需要权衡</strong>
          <p>{costs.join('，')}。</p>
        </div>
      )}
      <div className="pf-mini-pick pf-signals">
        {axisList.map(k => (
          <button aria-pressed={active === k} key={k} onClick={() => set(k)}>
            {axes[k]}
          </button>
        ))}
      </div>
      <div className="pf-evidence-desc">
        <small>
          {active === 'art' && liveCue
            ? '质量 Bench · 当前素材的同帧预警对照。截图截面亮度对比达到 3 倍记为达标。'
            : active === 'art' && (a.eye.referenceOnly || b.eye.referenceOnly)
              ? '自定义画面的固定镜头读数仅供参考，不参与自动选版。实机验收可检查当前轨迹。'
              : meaning[active]}
        </small>
        {[a, b].map((x, i) => (
          <div key={i}>
            <b>
              {i ? '候选' : '原版'}　
              {active === 'art' && liveCue
                ? (i ? liveCue.after : liveCue.before) + '%'
                : active === 'art' && x.eye.referenceOnly
                  ? '待复检'
                  : measured(x, active) + unit(active)}
            </b>
            <p>
              {active === 'art'
                ? x.eye.referenceOnly
                  ? '自定义画面 · 最短提示 ' + x.eye.lead + ' 帧'
                  : x.eye.film.count +
                    ' 张镜头，' +
                    x.eye.film.hits +
                    ' / ' +
                    x.eye.film.total +
                    ' 个截面达标。最短提示 ' +
                    x.eye.lead +
                    ' 帧。'
                : x.proof[active].join('、') || '未发现这类证据'}
            </p>
          </div>
        ))}
      </div>
      {event && reel && (
        <div className="pf-evidence-films">
          <div className="pf-subhead">
            <b>实机片段 · {event.where}</b>
            <span>
              {reel.entry.lap ? '再战 · ' : ''}
              {approaches[reel.style]}　种子 {reel.seed}
            </span>
          </div>
          <div className="pf-moment-actions">
            {cues.map((cue, i) => (
              <button key={cue.label} aria-pressed={event === cue} onClick={() => choose(i)}>
                {cue.label}
              </button>
            ))}
          </div>
          <div className="pf-moment-live">
            <button
              className="pf-moment-preview"
              aria-label="播放证据片段"
              onClick={() =>
                play({
                  d,
                  title: event.label,
                  seed: reel.seed,
                  entry: reel.entry,
                  demo: reel.style,
                  prefix: reel.trace.slice(0, Math.max(0, event.frame - 54)),
                })
              }
            >
              <Film reel={reel} frame={event.frame} width={760} options={{ hud: true }} />
              <i>
                <Play fill="currentColor" />
                播放片段
              </i>
            </button>
            <div>
              <b>{event.event.note}</b>
              <p>
                {(event.frame / 60).toFixed(2)} 秒 · {reel.game.result}
              </p>
              <Btn
                onClick={() =>
                  play({
                    d,
                    title: event.label,
                    seed: reel.seed,
                    entry: reel.entry,
                    prefix: reel.trace.slice(0, Math.max(0, event.frame - 12)),
                  })
                }
                icon={<Play />}
              >
                从这里接管
              </Btn>
              {(!reel.entry.lap || a.starts > 0) && (
                <button
                  className="pf-link"
                  onClick={() =>
                    show(reel.seed - (reel.entry.lap ? 97 : 0), reel.style, event.frame, !!reel.entry.lap)
                  }
                >
                  <Columns2 />
                  同帧对照
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      <div className="pf-measure">
        <div>
          <span>实测结果</span>
          <b>原版</b>
          <b>候选</b>
        </div>
        {rows.map(([k, x, y]) => (
          <div key={k}>
            <span>{k}</span>
            <div>{x}</div>
            <div>{y}</div>
          </div>
        ))}
      </div>
      <details>
        <summary>样本与判定方式</summary>
        <p>
          场景种子　{a.seeds.join('、')}
          。每个种子比较七种策略，另跑一条原地单键脚本。初筛用三组，只有初选胜者与基准进入另外六组复验。
        </p>
        <p>
          脚本总次数包含继承后的完整再战和白模检查。成功打法组合按实际用过的机制、结局及铸铃状态去重。跨局结局必须通过继承再战验证。证据项数不能代表好玩程度。
        </p>
        <p>
          按主角、场景和敌人匹配固定实机镜头。比较显示和隐藏预警时的轮廓亮度，另以固定背景色块核对目标与预警。画风喜好和手感需要真人验证。
        </p>
        <p>
          若稳健路线中断、明显增加受击、通关率下降超过 7
          个百分点、已验证玩法或结局减少、单键能通关，自动合入会被拦截。
        </p>
      </details>
    </>
  )
}
function Candidate({ r, index }: { r: Round; index: number }) {
  const { p, play, compare, update } = useWorkshop()
  const query = new URLSearchParams(location.search)
  const incoming = query.get('axis') as Axis
  const target = Number(query.get('round')) === r.no && axisList.includes(incoming)
  const [active, set] = useState<Axis>(target ? incoming : r.focus)
  const probe = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!target || index !== (Number(query.get('candidate')) || r.best || 1)) return
    const id = requestAnimationFrame(() => probe.current?.scrollIntoView({ block: 'start' }))
    return () => cancelAnimationFrame(id)
  }, [])
  const c = r.candidates[index],
    a = r.candidates[0]
  const qualified = r.best === index && !!r.best && !!r.check[1]
  const [training, test] = useState(false)
  const before = qualified && !training ? r.check[0] : a.sample
  const after = qualified && !training ? r.check[1]! : c.sample
  const seed = after.seeds[0]
  const repeat = doubleShore(a.d) !== doubleShore(c.d) && a.d.cycle === 'return' && c.d.cycle === 'return'
  const scene = (d: Design) => {
    const first = take(d, 'keeper', seed)
    return repeat ? nextTake(first) || first : first
  }
  const A = useMemo(() => scene(a.d), [a, seed, repeat]),
    B = useMemo(() => scene(c.d), [c, seed, repeat])
  const at = useMemo(() => splitMoment(A, B), [A, B])
  const show = (seed: number, strategy: Approach, frame: number, repeat = false) =>
    compare({
      repeat,
      a: 'r' + r.no + '-0',
      b: 'r' + r.no + '-' + index,
      seed,
      frame,
      strategy,
      round: r.no,
      axis: active,
      candidate: index,
    })
  const open = () => show(seed, 'keeper', at, repeat)
  const choice = useMemo(() => pickPoint(decisions(B)), [B])
  const inspect = () =>
    choice &&
    compare({
      a: 'r' + r.no + '-0',
      b: 'r' + r.no + '-' + index,
      round: r.no,
      candidate: index,
      axis: active,
      seed,
      strategy: 'keeper',
      repeat: !!B.entry.lap,
      fork: choice.id,
    })
  const delta = difference(a.d, c.d)
  const voteReady = !!pending(p) && pending(p)?.no === r.no && qualified
  const seen = p.observed.some(x => freshClear(x, c.d))
  const isLocked = locked(p.d, c.d, p.locks)
  const protectedVote = r.gate === 'human'
  return (
    <section className="pf-pane pf-result">
      <div className="pf-subhead">
        <b>{c.name}</b>
        {qualified ? (
          <div className="pf-mini-pick">
            <button aria-pressed={training} onClick={() => test(true)}>
              初筛
            </button>
            <button aria-pressed={!training} onClick={() => test(false)}>
              留出复验
            </button>
          </div>
        ) : (
          <span>仅初筛</span>
        )}
      </div>
      <div className="pf-screenpair">
        {[A, B].map((u, i) => (
          <button
            key={i}
            onClick={() => play({ title: i ? c.name : ver(r.from), d: u.d, seed: u.seed, entry: u.entry })}
          >
            <Film reel={u} frame={at} options={{ compact: true }} width={704} />
            <b>
              {i ? '候选' : ver(r.from)}
              {u.entry.lap ? ' · 再战' : ''}
            </b>
            <i>
              <Play />
              {i ? '试玩候选' : '试玩原版'}
            </i>
          </button>
        ))}
      </div>
      <div className="pf-changes">
        {delta.map(x => (
          <div key={x.key}>
            <span>{x.label}</span>
            <div>
              {x.from}
              <ArrowRight />
              <b>{x.to}</b>
            </div>
          </div>
        ))}
      </div>
      <p>{c.why}</p>
      <div className="pf-pair-tools">
        <Btn kind="tint" onClick={open} icon={<Columns2 />}>
          平行试玩
        </Btn>
        {choice && <Btn onClick={inspect}>选择对照</Btn>}
        {qualified && (
          <div className="pf-mini-pick" aria-label="偏好记录">
            {(['original', 'candidate', 'equal'] as const).map((k, i) => (
              <button
                disabled={!!p.job}
                key={k}
                aria-pressed={r.vote === k}
                onClick={() => update(x => vote(x, r.no, k))}
              >
                {['原版更好', '候选更好', '差不多'][i]}
              </button>
            ))}
          </div>
        )}
      </div>
      {voteReady && (
        <>
          {protectedVote && <Note warn>需要从头手动通关候选首周目并保存反馈，再选择「候选更好」。</Note>}
          {isLocked && <Note warn>候选与当前锁定项冲突。</Note>}
          <div className="pf-pair-tools">
            <Btn onClick={() => update(x => decide(x, false))}>保留当前版</Btn>
            <Btn
              disabled={isLocked || (protectedVote && (!seen || r.vote !== 'candidate'))}
              onClick={() => update(x => decide(x, true))}
              icon={<Check />}
              kind="primary"
            >
              合入候选
            </Btn>
          </div>
        </>
      )}
      <Survey
        pair={{ a: a.d, b: c.d }}
        base={ver(r.from)}
        other="候选"
        name={p.q.title + '-R' + r.no + '-' + String.fromCharCode(64 + index)}
      />
      {c.blocked.length > 0 && <Note warn>{c.blocked.join('。')}</Note>}
      <div className="pf-subhead pf-probe" ref={probe}>
        <b>原版与候选的验证结果</b>
        <span>本组 {scripts(before) + scripts(after)} 次测试</span>
      </div>
      <MetricStrip a={before} b={after} open={set} />
      <Proof
        liveCue={cueDelta(r.bench?.sight, a.d, c.d, qualified && !training)}
        a={before}
        b={after}
        d={c.d}
        active={active}
        set={set}
        show={show}
      />
    </section>
  )
}
function Locks() {
  const { p, update } = useWorkshop()
  return (
    <details className="pf-locks">
      <summary>
        <Lock />
        保护设计　{p.locks.length} 项锁定
      </summary>
      <p>自动进化和改稿都会跳过锁定项。</p>
      {axisList.map(k => (
        <div key={k}>
          <span>{axes[k]}</span>
          <div>
            {axisFields[k].map(x => (
              <button
                key={x}
                disabled={!!p.job}
                aria-pressed={p.locks.includes(x)}
                onClick={() => update(y => block(y, x))}
              >
                {p.locks.includes(x) && <Lock />}
                {labels[x]}
              </button>
            ))}
          </div>
        </div>
      ))}
    </details>
  )
}
function Repeat({ r }: { r: Round }) {
  const { p } = useWorkshop()
  const [busy, work] = useState(false)
  const [result, show] = useState('')
  const check = async () => {
    if (busy) return
    show('')
    work(true)
    try {
      const n = await recheck(r, () => new Promise(resolve => window.setTimeout(resolve, 12)), p.media)
      show(n + ' 次脚本测试与记录一致。')
    } catch (e) {
      show(e instanceof Error ? e.message : '复算失败。')
    } finally {
      work(false)
    }
  }
  return (
    <div className="pf-recompute">
      <Btn disabled={!!p.job || busy} onClick={check} loading={busy} icon={<RotateCcw />}>
        复算本轮
      </Btn>
      <small aria-live="polite">{busy ? '按原种子重跑' : result || '只核对脚本，不更改版本。'}</small>
    </div>
  )
}
function Report({ r }: { r: Round }) {
  const { p, inspect } = useWorkshop()
  const query = new URLSearchParams(location.search)
  const k = Number(query.get('candidate'))
  const [index, select] = useState(
    Number(query.get('round')) === r.no && k > 0 && r.candidates[k] ? k : r.best || 1,
  )
  const c = r.candidates[index]
  const nodes = graph(p.order)
  const action = r.accepted && r.accepted !== r.from
  return (
    <div className="pf-review-grid">
      <div className="pf-pane pf-report">
        <div className="pf-subhead">
          <b>
            第 {r.no} 轮 · {axes[r.focus]}
          </b>
          <span>{r.tests} 次测试</span>
        </div>
        <p>
          <strong>{r.origin}</strong>　{r.diagnosis}
        </p>
        <p>{r.origin === '手动实验' ? '手动候选与当前版使用同一套验收规则。' : diagnostic[r.focus]}</p>
        <div className={'pf-verdict ' + (action ? 'is-pass' : '')}>
          {action ? <ShieldCheck /> : <Info />}
          <div>
            <b>{verdict(r)}</b>
            <p>{r.reason}</p>
            {r.sessions > 0 && (
              <p>
                {r.sessions} 条手动输入复放，{r.broken} 条未通关。
              </p>
            )}
          </div>
        </div>
        <div className="pf-subhead">
          <b>候选与取舍</b>
          <span>共用初筛场景</span>
        </div>
        <div className="pf-rows">
          {r.candidates.slice(1).map((x, i) => (
            <button key={i} aria-pressed={i + 1 === index} onClick={() => select(i + 1)}>
              <b>{String.fromCharCode(65 + i)}</b>
              <div>
                <strong>{x.name}</strong>
                <small>
                  {x.sample.passes}% 通关 ·{' '}
                  {x.blocked.length ? x.blocked.join('、') : r.best === i + 1 ? '进入留出复验' : '保留作比较'}
                </small>
              </div>
              {r.best === i + 1 && <Check />}
              <ChevronRight />
            </button>
          ))}
        </div>
        {r.candidates.length === 1 && <p>这轮只复算了原版。</p>}
        {!!r.targets.length && (
          <>
            <div className="pf-subhead">
              <b>反馈到上游</b>
              <span>打开当前节点</span>
            </div>
            <div className="pf-relayed">
              {r.targets.map(x => (
                <button onClick={() => inspect(x)} key={x}>
                  {nodes.find(k => k.id === x)?.name}
                  <ArrowUpRight />
                </button>
              ))}
            </div>
          </>
        )}
        <Repeat r={r} />
        <Locks />
      </div>
      {c ? (
        <Candidate r={r} index={index} key={index} />
      ) : (
        <div className="pf-pane">
          <Note>可选其他目标，或编辑玩法和内容后点「先做对照」。</Note>
        </div>
      )}
    </div>
  )
}
export function Evolution() {
  const { p, live, go, update, step, dialog } = useWorkshop()
  const query = Number(new URLSearchParams(location.search).get('round'))
  const [no, pick] = useState(query || 0),
    [focus, prefer] = useState<Axis | 'auto'>('auto')
  const [times, count] = useState(p.q.rounds)
  const rows = p.rounds
  const r = rows.find(x => x.no === no) || rows[0]
  const active = !!p.job
  const can = !!complete(p)
  const waiting = pending(p)
  const last = live?.latest
  useEffect(() => {
    if (active) pick(0)
  }, [active])
  return (
    <Section
      title="自动进化"
      sub="先验证游戏发生了什么变化，再决定要不要合入。指标来自脚本与素材采样。"
      extra={
        <>
          <button className="pf-link" onClick={() => go('versions')}>
            <History />
            版本与手动反馈
          </button>
          {active || !can || p.paused ? (
            <Action />
          ) : waiting ? (
            <Btn onClick={() => pick(waiting.no)} kind="primary">
              查看待选候选
            </Btn>
          ) : (
            <>
              <select
                className="pf-select"
                aria-label="下轮优先维度"
                value={focus}
                onChange={e => prefer(e.target.value as Axis | 'auto')}
              >
                <option value="auto">按证据诊断</option>
                {axisList.map(k => (
                  <option key={k} value={k}>
                    {axes[k]}
                  </option>
                ))}
              </select>
              {p.q.mode === 'auto' && (
                <select
                  className="pf-select"
                  aria-label="进化轮数"
                  value={times}
                  onChange={e => count(+e.target.value)}
                >
                  {[1, 2, 3, 4, 5, 6].map(n => (
                    <option key={n} value={n}>
                      至多 {n} 轮
                    </option>
                  ))}
                </select>
              )}
              <Btn
                kind="primary"
                onClick={() =>
                  update(x =>
                    start(x, { kind: 'study', limit: times, pin: focus === 'auto' ? undefined : focus }),
                  )
                }
                icon={<Repeat2 />}
              >
                开始进化
              </Btn>
            </>
          )}
        </>
      }
    >
      {active && (
        <section className="pf-pane pf-pulse" aria-live="polite">
          <Activity />
          <div>
            <b>{live?.status || '执行队列'}</b>
            <p>
              已完成 {live?.tests || 0} 次测试　{last && '最新结果 · ' + last.reason}
            </p>
          </div>
          <Btn onClick={step}>暂停</Btn>
        </section>
      )}
      {!active && can && <Signal />}
      {p.d.sigil && (
        <div className="pf-lablink">
          <span>星台会用原布局复验改写，再搜索独立新布局。自动合入仅代表设计证据改善。</span>
          <button className="pf-link" onClick={() => go('fun')}>
            验证玩家偏好
          </button>
        </div>
      )}
      {!active && p.stopped && (
        <div className="pf-finish">
          <Check />
          {p.stopped}
        </div>
      )}
      {r ? (
        <>
          <div className="pf-rounds">
            {rows.map(k => (
              <button key={k.no} aria-pressed={k.no === r.no} onClick={() => pick(k.no)}>
                第 {k.no} 轮 · {axes[k.focus]}
                <small>{verdict(k)}</small>
              </button>
            ))}
          </div>
          <Report r={r} key={r.no} />
        </>
      ) : (
        <div className="pf-empty pf-pane">
          <Repeat2 />
          <b>{can ? '主版已就绪' : '等待实机与脚本交付'}</b>
          <p>自动进化会同时验证可达性、玩法差异、资源循环、剧情后果与信号辨识。</p>
          <Btn onClick={() => dialog('tasks')}>查看制作计划</Btn>
          <Locks />
        </div>
      )}
    </Section>
  )
}
export function RecordRoom() {
  const { p, update, play, compare, dialog, go } = useWorkshop()
  const [confirm, ask] = useState(0)
  return (
    <Section
      title="版本与反馈"
      sub="每次合入都会留下可玩的版本。恢复旧版会新增一条记录。"
      extra={
        <>
          <Btn icon={<History />} onClick={() => dialog('logs')}>
            制作记录
          </Btn>
          <Btn kind="primary" icon={<Repeat2 />} onClick={() => go('rsi')}>
            自动进化
          </Btn>
        </>
      }
    >
      <div className="pf-grid pf-record">
        <section className="pf-pane">
          <div className="pf-subhead">
            <b>实机版本</b>
            <span>{p.versions.length} 版</span>
          </div>
          {p.versions.map(x => (
            <div key={x.no} className="pf-version">
              <b>
                {ver(x.no)}
                <small>{x.no === num(p) ? '当前版' : x.from ? '从 ' + ver(x.from) : '首版'}</small>
              </b>
              <div>
                <strong>{x.name}</strong>
                <p>
                  {x.source} · {[x.d.main, ...x.d.side].map(k => playbooks[k].short).join(' + ')} ·{' '}
                  {x.results.endings.length} 个结局
                </p>
              </div>
              <div>
                <Btn icon={<Play />} onClick={() => play({ d: x.d, title: ver(x.no) + ' ' + x.name })}>
                  试玩
                </Btn>
                {x.no !== num(p) && (
                  <>
                    <Btn onClick={() => compare({ a: ver(x.no), b: ver(num(p)) })}>对照</Btn>
                    <IconBtn label={'恢复 ' + ver(x.no)} disabled={!!p.job} onClick={() => ask(x.no)}>
                      <RotateCcw />
                    </IconBtn>
                  </>
                )}
              </div>
            </div>
          ))}
          {!head(p) && <p>首次实机合成后会出现在这里。</p>}
        </section>
        <section className="pf-pane">
          <div className="pf-subhead">
            <b>
              <MessageSquareText />
              手动试玩
            </b>
            <span>{p.observed.length} 条</span>
          </div>
          <p>
            在正式版从头操作，暂停或结算时点「反馈给
            RSI」。能在当前版通关的首周目按键会用于后续回归检查。演示接管和独立原型不会混入。
          </p>
          <div className="pf-rows">
            {p.observed.map((x, i) => (
              <button key={x.at} onClick={() => compare({ a: 'human-' + i, b: ver(num(p)), same: true })}>
                <div>
                  <strong>
                    {x.axis === 'like' ? '保留当前设计' : axes[x.axis]} · {x.won ? '通关' : '片段'}
                  </strong>
                  <small>{x.note || '无附加说明'}</small>
                  <small>{(decode(x.keys).length / 60).toFixed(1)} 秒　共用按键对照</small>
                </div>
                <Columns2 />
              </button>
            ))}
          </div>
          {head(p) && (
            <Btn kind="tint" icon={<Play />} onClick={() => play({ d: head(p).d })}>
              试玩当前版
            </Btn>
          )}
        </section>
      </div>
      {confirm > 0 && (
        <Modal
          title={'恢复 ' + ver(confirm)}
          dismiss={() => ask(0)}
          footer={
            <>
              <Btn onClick={() => ask(0)}>取消</Btn>
              <Btn
                kind="primary"
                onClick={() => {
                  if (update(x => restore(x, confirm))) ask(0)
                }}
              >
                复验并恢复
              </Btn>
            </>
          }
        >
          恢复为新版本，旧版本和复验记录都会保留。未合成的改动将被替换。
        </Modal>
      )}
    </Section>
  )
}
