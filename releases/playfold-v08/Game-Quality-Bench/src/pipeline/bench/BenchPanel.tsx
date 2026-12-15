import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Boxes,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  Gamepad2,
  Heart,
  History,
  LoaderCircle,
  Play,
  Repeat2,
  ScanLine,
  Target,
  X,
} from 'lucide-react'
import { axes, chapterNames, options, type Design } from '../../tide/design.ts'
import { take, approaches } from '../../tide/pilot.ts'
import { Film, useAtlas } from '../../tide/Film.tsx'
import type { Start } from '../../tide/Player.tsx'
import { ver } from '../../canvas/flow.ts'
import { download } from '../../delivery.ts'
import { useWorkshop } from '../context.tsx'
import { focusOf } from './guidance.ts'
import { describeChange } from '../paired.ts'
import { pending, gate, type Line } from '../line.ts'
import { edition, type Dimension } from '../production.ts'
import { recheck } from '../evolve.ts'
import { sampleBrowser } from './screen.ts'
import { evolveFromBench, recordBench } from './actions.ts'
import {
  domains,
  labels,
  latestReading,
  verdicts,
  qualityBench,
  prototypeBench,
  historyRow,
  type Domain,
  type QualityReport,
} from './report.ts'
import { type Sight, type LocalReading, contrast, sightRead, signals, cameras } from './sight.ts'
import './bench.css'
import { remember } from '../links.ts'
import { CreatePanel } from './CreatePanel.tsx'
import { CoreLink, CorePanel, RoundChoices, type CoreView, type ViewCore } from './CorePanel.tsx'

export type BenchTab = 'prototype' | 'slice' | 'history' | 'create'
const buttons = { create: '玩法创造', prototype: '玩法原型', slice: '垂直切片', history: '进化记录' }
const icons = {
  fun: Heart,
  gameplay: Gamepad2,
  visual: Eye,
  audio: AudioLines,
  engineering: Activity,
  production: Boxes,
}
const topics = {
  fun: '真人盲测',
  gameplay: '记录独立试玩',
  visual: '验收画面',
  audio: '验收声音',
  engineering: '核对目标设备',
  production: '核算成本',
}
const pendingLabels = {
  fun: '待真人',
  gameplay: '待试玩',
  visual: '待验收',
  audio: '待试听',
  engineering: '待设备',
  production: '待核算',
}
const recordArea: Partial<Record<Domain, Dimension>> = {
  gameplay: 'play',
  visual: 'visual',
  audio: 'visual',
  engineering: 'engine',
}
type Props = {
  initial: BenchTab
  plan: boolean
  close: () => void
  open: (
    tab: 'quality' | 'targets' | 'repeat' | 'probe' | 'refine' | 'goal' | 'release',
    unit?: 'original',
    area?: Dimension,
  ) => void
  play: (s: Start) => void
}
function save(title: string, data: unknown) {
  download(
    title + '-Game-Quality-Bench.json',
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
  )
}
function Prototype({ open, plan, viewCore }: Props & { viewCore: ViewCore }) {
  const { p, d } = useWorkshop()
  const report = useMemo(() => prototypeBench(p, d), [p, d])
  if (!plan && !p.deliveries.box) return <p>完成白模后，会在这里逐条核对通路与探索结果。</p>
  return (
    <>
      <div className="gq-blurb">
        <b>{report.route ? '各套白模都有可复现的通路' : '部分白模尚需验证'}</b>
        <p>{report.goal.hypothesis}</p>
      </div>
      <div className="gq-lanes">
        <div>
          <small>方案</small>
          <small>通路</small>
          <small>{report.rows[0]?.kind}</small>
          <small>独立试玩</small>
        </div>
        {report.rows.map(r => (
          <div key={r.code}>
            <b>
              {r.code} · {r.name}
            </b>
            <span>
              {r.proven.filter(Boolean).length}/{r.proven.length}
            </span>
            <span>
              {r.passed}/{r.total}
            </span>
            <span>{r.human.sessions ? r.human.sessions + ' 次' : '待收集'}</span>
          </div>
        ))}
      </div>
      {!plan && <CoreLink d={d} open={viewCore} />}
      <p className="gq-caption">通路按参考输入复现。探索脚本与真人独立试玩分开统计。</p>
      {report.observed > 0 &&
        report.rows
          .filter(r => r.human.sessions > 0)
          .map(r => (
            <p className="gq-caption" key={r.code}>
              {r.code} 首次完成 {r.human.passed} 次，主动重试 {r.human.again} 次
              {p.d.voyage ? '，换奖励 ' + r.human.switched + ' 次' : ''}。
            </p>
          ))}
      {report.rule && (
        <div className="gq-blurb">
          <b>玩法 RSI</b>
          <p>{report.rule}</p>
        </div>
      )}
      <div className="pc-actions">
        <button onClick={() => save(p.q.title + '-原型', report)}>
          <Download />
          导出
        </button>
        <button onClick={() => open('refine')}>玩法进化</button>
        <button className="pc-primary" onClick={() => open('probe')}>
          平行试玩 <ArrowRight />
        </button>
      </div>
    </>
  )
}

function Replay({ d, sight }: { d: Design; sight: Sight }) {
  const [signal, set] = useState(d.signal)
  const [hold, toggle] = useState(false)
  const camera = cameras[Number(hold)]
  const reel = useMemo(() => take({ ...d, signal }, camera.actor, camera.seed), [d, signal, camera])
  const worst = contrast(sight, d, hold)!.worst
  return (
    <div className="gq-reel">
      <div className="gq-subline">
        <b>
          {chapterNames[worst.room]} · {(worst.time / 60).toFixed(2)} 秒
        </b>
        <button type="button" onClick={() => toggle(!hold)}>
          {hold ? '看初筛' : '看复验'} <ArrowRight />
        </button>
      </div>
      <div className="gq-film">
        <Film label="实机预警同帧对照" width={960} reel={reel} frame={worst.time} options={{ hud: true }} />
      </div>
      <div className="gq-pick" role="group" aria-label="同帧切换预警">
        {signals.map(x => (
          <button key={x} aria-pressed={x === signal} onClick={() => set(x)}>
            {options.signal[x]}
            <b>{sightRead(hold ? sight.test : sight.train, x).percent}%</b>
          </button>
        ))}
      </div>
      <small>
        {hold ? '复验' : '初筛'} · {approaches[camera.actor]}，种子 {camera.seed}
        。画面定位到当前版最弱帧，比例按整组画面计算。
      </small>
    </div>
  )
}

function HistoryTab({ close }: Props) {
  const w = useWorkshop(),
    { p } = w
  const [index, select] = useState(0)
  const r = p.rounds[index] || p.rounds[0]
  const [result, write] = useState(''),
    [busy, set] = useState(false)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  if (!r) return <p>第一轮评估完成后，这里会显示候选、复验和选版依据。</p>
  const data = historyRow(r)
  const b = data.bench
  const review = async () => {
    const ctrl = new AbortController()
    controller.current = ctrl
    write('')
    set(true)
    try {
      const n = await recheck(
        r,
        async () => {
          await new Promise(go => setTimeout(go, 16))
          ctrl.signal.throwIfAborted()
        },
        p.media,
      )
      write(
        n +
          ' 次脚本测试与记录一致。' +
          (b ? '已复核回放、声音与复做结果。' : '') +
          (b?.sight ? '像素沿用当时实测。' : ''),
      )
    } catch (e) {
      if (!ctrl.signal.aborted) write(e instanceof Error ? e.message : '复算失败')
    } finally {
      if (!ctrl.signal.aborted) set(false)
    }
  }
  const choice =
    r.accepted === undefined
      ? '待确认'
      : r.accepted === r.from
        ? '保留 ' + ver(r.from)
        : '合入 ' + ver(r.accepted)
  const before = data.before,
    after = data.after
  return (
    <>
      <div className="gq-select">
        <label>
          选择轮次
          <select
            value={index}
            onChange={e => {
              select(Number(e.target.value))
              write('')
            }}
            disabled={busy}
          >
            {p.rounds.map((t, i) => (
              <option key={t.no} value={i}>
                第 {t.no} 轮 · {axes[t.focus]} ·{' '}
                {t.accepted === undefined ? '待确认' : t.accepted === t.from ? '保留' : '采纳'}
              </option>
            ))}
          </select>
        </label>
        <span>{r.tests} 次脚本测试</span>
      </div>
      <div className="gq-blurb">
        <b>
          {choice}
          {r.best ? ' · ' + data.chosen : ''}
        </b>
        <p>{r.reason}</p>
        {r.discovery && (
          <p>
            玩法创造 · {r.discovery.plan.cycles.length} 代 {r.discovery.plan.tried} 条规则，
            {r.discovery.plan.distinct} 种不同结果。
            {r.discovery.audit
              ? '独立复验新增 ' +
                r.discovery.audit.gained +
                ' 处取舍，丢失 ' +
                r.discovery.audit.lost +
                ' 处。'
              : '没有提名到复验。'}
          </p>
        )}
        {b?.core && <RoundChoices receipt={b.core} />}
        {data.watched.length > 0 && <p className="gq-cost">代价 · {data.watched.join('，')}</p>}
      </div>
      {after && (
        <Comparison
          values={[
            ['复验通关', before.clears, after.clears],
            ['成功打法', before.distinct, after.distinct],
            ['受击次数', before.damage, after.damage],
          ]}
        />
      )}
      <div className="gq-context">
        <p>
          同组初筛 {data.train.length} 个场景，另取 {data.holdout.length} 个场景复验。
          {b ? '历史失败案例 ' + b.prior.length + ' 条。' : '旧版记录。'}
        </p>
        {b?.lost.map(x => (
          <p key={x.seed + x.actor} className="gq-cost">
            {approaches[x.actor]} · 种子 {x.seed}，从通关变为失败
          </p>
        ))}
        {b?.candidate && (
          <p>
            候选回放一致 {b.candidate.replay}/{b.candidate.attempts}，音效映射 {b.candidate.routed}/
            {b.candidate.events}，{b.candidate.replica ? '可复做。' : '未验证复做。'}
          </p>
        )}
        {b?.sight && r.best > 0 && r.candidates[r.best].d.signal !== r.candidates[0].d.signal && (
          <Replay key={r.no} d={r.candidates[0].d} sight={b.sight} />
        )}
      </div>
      {data.checks && (
        <details key={'tests' + r.no} className="gq-list">
          <summary>六项复验依据</summary>
          {domains.map(k => (
            <p key={k}>
              <b>{labels[k]}</b> · {data.checks![k]}
            </p>
          ))}
        </details>
      )}
      {data.proposals.length > 0 && (
        <details key={'proposals' + r.no} className="gq-list">
          <summary>查看 {data.proposals.length} 个候选</summary>
          {data.proposals.map(c => (
            <p key={c.id}>
              <b>{c.name}</b> · {c.nominated ? '进入复验' : c.blocked[0] || '通过初筛'}
            </p>
          ))}
        </details>
      )}
      {result && (
        <p className="gq-caption" role="status">
          {result}
        </p>
      )}
      <div className="pc-actions">
        <button onClick={() => save(p.q.title + '-第' + r.no + '轮', data)}>
          <Download />
          导出
        </button>
        <button onClick={review} disabled={busy}>
          {busy ? <LoaderCircle className="spin" /> : <History />}复算本轮
        </button>
        <button
          className="pc-primary"
          onClick={() => {
            close()
            w.reviewRound(r.no)
          }}
        >
          查看候选 <ArrowUpRight />
        </button>
      </div>
    </>
  )
}

function Comparison({ values }: { values: [string, number, number][] }) {
  return (
    <div className="gq-compare">
      {values.map(([name, from, to]) => {
        const dir = (name === '受击次数' ? -1 : 1) * Math.sign(to - from)
        return (
          <div key={name}>
            <small>{name}</small>
            <span>
              {from}
              <ArrowRight />
              <b data-delta={dir}>{to}</b>
            </span>
          </div>
        )
      })}
    </div>
  )
}

function TargetDetails({ p, report, open, close, play }: Props & { p: Line; report: QualityReport }) {
  const w = useWorkshop()
  const [active, set] = useState<Domain>()
  const inspect = (key: Domain) => {
    if (key === 'fun') {
      close()
      if (report.baseline.id === report.current.id) w.go('fun')
      else w.chooseTest({ left: report.baseline.id, right: report.current.id })
    } else if (key === 'production') open('repeat')
    else open('quality', 'original', recordArea[key])
  }
  return (
    <div className="gq-metrics">
      {domains.map(k => {
        const Icon = icons[k],
          row = report.findings[k]
        const top = report.pair.worse[0] ?? report.pair.better[0]
        return (
          <div className="gq-item" key={k} data-metric={k}>
            <button
              className="gq-toggle"
              aria-expanded={active === k}
              onClick={() => set(active === k ? undefined : k)}
            >
              <Icon />
              <b>{labels[k]}</b>
              <span>{row.summary}</span>
              <small data-state={row.state}>
                {row.state === 'pending'
                  ? k === 'visual' && !report.local?.sight
                    ? '待实测'
                    : pendingLabels[k]
                  : verdicts[row.state]}
              </small>
              <ChevronDown />
            </button>
            {active === k && (
              <div className="gq-more">
                <b>{row.source}</b>
                {row.facts.map((fact, i) => (
                  <p key={i}>{fact}</p>
                ))}
                {k === 'visual' && report.local?.sight && <Replay d={p.d} sight={report.local.sight} />}
                {k === 'gameplay' && top && (
                  <div className="gq-case">
                    <span>
                      {approaches[top.actor]} · 种子 {top.seed} · {describeChange(top)}
                    </span>
                    {[report.baseline, report.current].map(v => (
                      <button
                        key={v.version}
                        onClick={() => {
                          const d = p.versions.find(t => t.no === v.version)!.d
                          play({
                            d,
                            title: ver(v.version) + ' · ' + approaches[top.actor],
                            seed: top.seed,
                            demo: top.actor,
                            rehearsal: true,
                          })
                        }}
                      >
                        <Play />
                        {ver(v.version)}
                      </button>
                    ))}
                  </div>
                )}
                <button className="gq-link" onClick={() => inspect(k)}>
                  {topics[k]}
                  <ChevronRight />
                </button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function Slice({
  props,
  loading,
  busy,
  viewCore,
}: {
  props: Props
  viewCore: ViewCore
  loading: (s: string) => void
  busy: string
}) {
  const { open, close, plan } = props
  const w = useWorkshop(),
    { p } = w
  const stamp = edition(p)
  const [baseline, compare] = useState(p.versions.at(-1)?.no)
  const [latest, record] = useState<LocalReading>()
  const [notice, note] = useState('')
  const [saved, setSaved] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const token = useRef<AbortController | null>(null)
  const { a, error } = useAtlas()
  const from = p.versions.find(v => v.no === baseline) ?? p.versions.at(-1)
  const [report, show] = useState<QualityReport>()
  const output = report?.edition === stamp && report?.baseline.version === from?.no ? report : undefined
  useEffect(() => () => token.current?.abort(), [])
  useEffect(() => {
    if (!stamp || plan) return
    const timer = setTimeout(() => show(qualityBench(p, from, latest ?? latestReading(p))), 15)
    return () => clearTimeout(timer)
  }, [p, from, latest, stamp, plan])
  if (plan || !stamp)
    return (
      <>
        <div className="gq-blurb">
          <b>{plan ? '切片评估计划' : '等待切片复测'}</b>
          <p>
            实机合成后，先确定基准版，再用相同场景和策略测试每个候选。新版本要保留已有通路，并在另一组场景复现收益。
          </p>
        </div>
        <div className="gq-preview">
          {domains.map(k => (
            <div key={k}>
              <b>{labels[k]}</b>
              <span>
                {
                  {
                    fun: '独立试玩、主动加玩与盲测',
                    gameplay: '通关、策略取舍、受击与重试',
                    visual: '实机预警与画面一致性',
                    audio: '声音映射、波形与实际试听',
                    engineering: '输入回放、帧间隔、加载与内存',
                    production: '相同品质复做、工时和费用',
                  }[k]
                }
              </span>
            </div>
          ))}
        </div>
        <div className="pc-actions">
          <button className="pc-primary" onClick={() => open('targets')}>
            设置品质目标
            <ArrowRight />
          </button>
        </div>
      </>
    )
  if (!output)
    return (
      <div className="gq-busy" role="status">
        <LoaderCircle className="spin" /> 正在核对两版的固定回放…
      </div>
    )
  const launch = (result: QualityReport, save: boolean) => {
    if (result.intervention) {
      note(result.intervention.text)
      return
    }
    if (result.next.axis === 'art' && p.locks.includes('signal')) {
      note('预警已锁定，保留测量结果。')
      return
    }
    const ok = w.update(x =>
      evolveFromBench(save ? recordBench(x, result) : x, stamp, result.local, focusOf(result.next)),
    )
    if (ok) close()
  }
  const run = async (automatic = false) => {
    if (!a || !canvas.current || busy) return
    const monitor = canvas.current
    const abort = new AbortController()
    token.current = abort
    const signal = abort.signal
    note('')
    loading('复算同组脚本、回放与复做…')
    try {
      await new Promise(go => setTimeout(go, 40))
      signal.throwIfAborted()
      qualityBench(p, from, undefined, true)
      const { local, warning } = await sampleBrowser(p.d, a, monitor, signal, loading)
      const measured = qualityBench(p, from, local)
      show(measured)
      record(local)
      setSaved(false)
      note(warning || '复测完成。展开画面可查看三种预警的同帧对照。')
      if (automatic && !warning) launch(measured, true)
    } catch (e) {
      if (!signal.aborted) note(e instanceof Error ? e.message : '复测失败，请重试。')
    } finally {
      if (!signal.aborted) loading('')
    }
  }
  const needsMeasurement = !output.local?.sight && !latest
  const evolve = () => (needsMeasurement ? run(true) : launch(output, !!latest && !saved))
  const disabled = !!busy || !!p.job || !!p.paused
  const stalled = gate(p) || pending(p)
  const blocked = p.order.workflow !== 'staged'
  const { before, after } = output.pair
  const improve = output.next.axis === 'art'
  const intervention = output.intervention
  return (
    <>
      <div className="gq-select">
        {p.versions.length > 1 ? (
          <label>
            基准
            <select
              disabled={!!busy}
              aria-label="基准版本"
              value={from?.no}
              onChange={e => compare(Number(e.target.value))}
            >
              {p.versions.slice(1).map(v => (
                <option value={v.no} key={v.no}>
                  {ver(v.no)} · {v.name}
                </option>
              ))}
            </select>
            <ArrowRight />
            <b>{ver(output.current.version)}</b>
          </label>
        ) : (
          <b>{ver(output.current.version)} · 首版基线</b>
        )}
        <button className="gq-link" disabled={!!busy} onClick={() => save(p.q.title, output)}>
          <Download />
          导出报告
        </button>
      </div>
      <Comparison
        values={[
          ['通关 / ' + after.played + ' 局', before.clears, after.clears],
          ['成功打法', before.distinct, after.distinct],
          ['受击次数', before.damage, after.damage],
        ]}
      />
      <div className="gq-brief">
        <b>{output.stageDecision}</b>
        <span>{output.missing[0] || '已完成首作与复做的验收'}</span>
        <button onClick={() => open('release')} disabled={!!busy}>
          条件
          <ChevronRight />
        </button>
      </div>
      <CoreLink d={p.d} disabled={!!busy} open={viewCore} />
      <div hidden={!busy} className="gq-progress">
        <canvas width={960} height={540} ref={canvas} />
        <span role="status">
          <LoaderCircle className="spin" />
          {busy}
        </span>
        <button
          onClick={() => {
            token.current?.abort()
            loading('')
            note('本次复测已停止。')
          }}
        >
          <X />
          停止
        </button>
      </div>
      {notice && (
        <div className="gq-status" role="status">
          <span>{notice}</span>
          {!!latest && !saved && !disabled && (
            <button
              className="gq-link"
              onClick={() => {
                if (w.update(x => recordBench(x, output))) {
                  setSaved(true)
                  note('已将本机帧间隔和本版证据写入项目。')
                }
              }}
            >
              {w.sample ? '另存并记录' : '保存结果'}
            </button>
          )}
        </div>
      )}
      <fieldset className="gq-body" disabled={!!busy}>
        <TargetDetails {...props} p={p} report={output} />
      </fieldset>
      <div className="gq-next">
        <Target />
        <span>
          {blocked ? (
            '旧流程可查看报告，另存新管线后可用 Bench 进化。'
          ) : stalled ? (
            '请先确认当前候选或导演检查点。'
          ) : disabled ? (
            busy ? (
              '采样期间请保持窗口在前台。'
            ) : (
              '任务完成后可以复测。'
            )
          ) : intervention ? (
            intervention.text
          ) : (
            <>
              建议检查<b>{axes[output.next.axis]}</b>。{output.next.reason}。
            </>
          )}
        </span>
      </div>
      {error && <p role="alert">无法加载实机素材，请重新打开创作台。</p>}
      <div className="pc-actions gq-actions">
        <button disabled={disabled || !a} onClick={() => run()}>
          <ScanLine />
          复测本版
        </button>
        {blocked ? (
          <button onClick={() => open('goal')}>另存为新管线</button>
        ) : stalled ? (
          <button
            className="pc-primary"
            onClick={() => {
              close()
              w.step()
            }}
            disabled={disabled}
          >
            {pending(p) ? '去选版' : '导演确认'}
            <ArrowRight />
          </button>
        ) : intervention ? (
          <button
            className="pc-primary"
            disabled={disabled}
            onClick={() =>
              intervention.target === 'production'
                ? open('repeat')
                : open('quality', 'original', recordArea[intervention.target])
            }
          >
            {topics[intervention.target]}
            <ArrowRight />
          </button>
        ) : (
          <button
            className="pc-primary"
            onClick={evolve}
            disabled={disabled || !!(improve && p.locks.includes('signal')) || !!(needsMeasurement && !a)}
          >
            <Repeat2 />
            {improve && p.locks.includes('signal')
              ? '预警已锁定'
              : needsMeasurement
                ? w.sample
                  ? '另存、复测并进化'
                  : '复测并进化'
                : (w.sample ? '另存并' : '') + (improve ? '优化预警' : '进化一轮')}
          </button>
        )}
      </div>
    </>
  )
}
export function BenchPanel(props: Props) {
  const [tab, select] = useState<BenchTab>(props.initial)
  const [visited, visit] = useState(props.initial === 'slice')
  const [section, viewCore] = useState<CoreView | undefined>(() => {
    const k = new URLSearchParams(location.search).get('bench')
    return !props.plan && (k === 'proof' || k === 'review' || k === 'study') ? k : undefined
  })
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (panel.current?.parentElement) panel.current.parentElement.scrollTop = 0
  }, [section])
  const { p } = useWorkshop()
  const [busy, loading] = useState('')
  return (
    <div className="gq-panel" ref={panel}>
      {section && (
        <CorePanel
          key={edition(p) || p.id}
          initial={section}
          close={props.close}
          back={() => {
            viewCore(undefined)
            requestAnimationFrame(() =>
              panel.current?.querySelector<HTMLButtonElement>('.gqc-entry')?.focus({ preventScroll: true }),
            )
          }}
          prototype={tab === 'prototype'}
        />
      )}
      <div className="gqc-overview" hidden={!!section}>
        <div className="gq-nav" role="group" aria-label="评估范围">
          {(['prototype', 'create', 'slice', 'history'] as const)
            .filter(k => k !== 'create' || (!props.plan && !!p.d.voyage))
            .map(k => (
              <button
                disabled={!!busy}
                key={k}
                aria-pressed={tab === k}
                onClick={() => {
                  if (k === 'slice') visit(true)
                  if (!props.plan) remember(q => q.set('bench', k))
                  select(k)
                }}
              >
                {buttons[k]}
                {k === 'history' && p.rounds.length > 0 && <span>{p.rounds.length}</span>}
              </button>
            ))}
        </div>
        {tab === 'create' && (
          <CreatePanel close={props.close} play={props.play} refine={() => props.open('refine')} />
        )}
        {tab === 'prototype' ? (
          <Prototype {...props} viewCore={viewCore} />
        ) : tab === 'history' ? (
          <HistoryTab {...props} />
        ) : null}
        {visited && (
          <div className="gq-slice" hidden={tab !== 'slice'}>
            <Slice key={edition(p) || p.id} props={props} viewCore={viewCore} loading={loading} busy={busy} />
          </div>
        )}
      </div>
    </div>
  )
}
