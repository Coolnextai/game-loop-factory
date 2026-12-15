import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronRight,
  CircleDashed,
  Download,
  LoaderCircle,
  MonitorPlay,
  Play,
  ScanLine,
} from 'lucide-react'
import { useWorkshop } from './context.tsx'
import {
  type Book,
  type Receipt,
  type Spec,
  type UnitKind,
  type Dimension,
  checks,
  representative,
  edition,
  issueProduction,
  productionReport,
  saveBook,
  standard,
  inspectReceipt,
} from './production.ts'
import { unitsFor } from './units.ts'
import { head, writeEvent, gate, pending } from './line.ts'
import { roomsFor } from './plan.ts'
import { exportBatch, exportSlice } from './release.ts'
import { type Start } from '../tide/Player.tsx'
import { useAtlas } from '../tide/Film.tsx'
import { approaches } from '../tide/pilot.ts'
import { compareDesigns, describeChange } from './paired.ts'
import { sampleBrowser } from './bench/screen.ts'
import { cueReceipt } from './bench/sight.ts'
import { type ModuleKey } from './modulePlan.ts'
import type { PlanningProps } from './ProductionMap.tsx'

type Screen = 'targets' | 'quality' | 'repeat' | 'release'
type Props = {
  bench: () => void
  tab: Screen
  initial?: UnitKind
  dimension?: Dimension
  plan?: PlanningProps
  play: (s: Start) => void
  close: () => void
  open: (s: Screen, u?: UnitKind, k?: Dimension) => void
  edit: (k: ModuleKey) => void
}
function PairedCheck({
  compare,
  play,
  disabled,
}: {
  compare: boolean
  play: Props['play']
  disabled: boolean
}) {
  const { p } = useWorkshop()
  const first = p.versions.at(-1)
  const a = compare ? p.d : first?.d
  const b = compare ? productionReport(p).unit?.d : p.d
  if (!a || !b || (!compare && p.versions.length < 2)) return null
  const result = compareDesigns(a, b)
  const { before, after, notices } = result,
    caseToReview = result.worse[0] ?? result.better[0]
  const labels = compare ? ['首作', '复做'] : ['V' + first!.no, 'V' + head(p).no]
  const watch = (i: number) => {
    if (!caseToReview) return
    play({
      d: i === 0 ? a : b,
      seed: caseToReview.seed,
      demo: caseToReview.actor,
      rehearsal: true,
      title: labels[i] + ' · ' + approaches[caseToReview.actor],
    })
  }
  return (
    <details className="pc-delta">
      <summary>
        {labels.join(' → ')} · {notices[0] || '查看同条件复测'}
      </summary>
      <p>
        相同场景与策略，共 {before.played} 局。通关 {before.clears} → {after.clears}，成功打法{' '}
        {before.distinct} → {after.distinct} 种，受击 {before.damage} → {after.damage} 次。
      </p>
      <p>
        {result.lost} 局由通关变为失败，{result.gained} 局由失败变为通关。
        {before.falls !== after.falls ? '坠落 ' + before.falls + ' → ' + after.falls + ' 次。' : ''}
        结合关卡目标判断难度是否合适。
      </p>
      {caseToReview && (
        <div className="pc-tryrow">
          <span>
            {approaches[caseToReview.actor]} · {describeChange(caseToReview)}
          </span>
          {labels.map((s, i) => (
            <button key={s} disabled={disabled} className="pc-link" onClick={() => watch(i)}>
              <Play />
              回放 {s}
            </button>
          ))}
        </div>
      )}
      {disabled && caseToReview && <small>请先保存修改再回放。</small>}
    </details>
  )
}
function Numeric({
  title,
  value,
  placeholder,
  change,
  unit,
}: {
  title: string
  value?: number
  placeholder?: string
  change: (x: number | undefined) => void
  unit?: string
}) {
  const [entry, setEntry] = useState<string>()
  return (
    <label className="pc-number">
      <span>{title}</span>
      <span>
        <input
          type="number"
          min="0"
          step="any"
          aria-label={title}
          placeholder={placeholder || '待填'}
          value={entry ?? value ?? ''}
          onBlur={() => setEntry(undefined)}
          onChange={e => {
            const { value, valueAsNumber } = e.currentTarget
            setEntry(value)
            change(value === '' ? undefined : valueAsNumber)
          }}
        />
        {unit && <i>{unit}</i>}
      </span>
    </label>
  )
}
function Verdict({
  text,
  value,
  change,
}: {
  text: string
  value?: 'pass' | 'fail'
  change: (x?: 'pass' | 'fail') => void
}) {
  return (
    <div className="pc-verdict">
      <span>{text}</span>
      <div>
        {(['pass', 'fail'] as const).map(x => (
          <button aria-pressed={value === x} key={x} onClick={() => change(value === x ? undefined : x)}>
            {x === 'pass' ? '通过' : '返工'}
          </button>
        ))}
      </div>
    </div>
  )
}
const currency = (n?: number) =>
  n === undefined ? '待核算' : '¥ ' + n.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
export function ProductionReview({ bench, tab, initial, dimension, plan, play, close, open, edit }: Props) {
  const w = useWorkshop(),
    { p } = w
  const report = productionReport(p)
  const [target, select] = useState<UnitKind>(
    initial || (tab === 'repeat' && report.unit ? 'repeat' : 'original'),
  )
  const [area, focus] = useState<Dimension>(dimension || 'play')
  const [draft, change] = useState<Book>(() => ({ ...report.book, edition: edition(p) }))
  const [message, note] = useState('')
  const [progress, working] = useState('')
  const monitor = useRef<HTMLCanvasElement>(null),
    controller = useRef<AbortController | undefined>(undefined)
  const { a } = useAtlas()
  useEffect(() => () => controller.current?.abort(), [])
  const original = target === 'original',
    unit = report.unit
  const d = original ? p.d : unit?.d
  const raw = draft[target] || {},
    spec = standard(draft)
  const changed = JSON.stringify({ ...report.book, edition: edition(p) }) !== JSON.stringify(draft)
  const canWrite = !plan?.working && !p.job && !progress
  const featured = representative(p.d, draft)
  const setSpec = (value: Partial<Spec>) => {
    const spec = { ...draft.spec, ...value }
    for (const k of Object.keys(spec) as (keyof Spec)[]) if (spec[k] === undefined) delete spec[k]
    change({ ...draft, spec })
  }
  function setRecord(value: Partial<Receipt>) {
    change(last => ({ ...last, [target]: { ...last[target], ...value } }))
  }
  function save() {
    try {
      const next = saveBook(p, draft)
      if (plan) {
        plan.configure(next.book)
        close()
        return
      }
      if (
        w.update(() =>
          writeEvent(
            next,
            [tab === 'targets' ? 'producer' : 'trial'],
            tab === 'targets' ? '更新切片标准' : tab === 'repeat' ? '记录制作成本' : '记录三项复测',
            head(p) ? '第 ' + head(p).no + ' 版 · 同版核对首作与复做' : '制作人指定切片规格',
          ),
        )
      )
        close()
    } catch (err) {
      note(err instanceof Error ? err.message : '无法保存。')
    }
  }
  async function measure() {
    if (!a || !monitor.current || !d || !canWrite) return
    const abort = new AbortController()
    controller.current = abort
    const { signal } = abort
    try {
      note('')
      working('采样 120 个实机帧间隔…')
      const { local, warning } = await sampleBrowser(d, a, monitor.current, signal, working)
      if (signal.aborted) return
      const cues = cueReceipt(local.sight, d)
      change(last => ({
        ...last,
        ...(original ? { local } : {}),
        [target]: { ...last[target], ...local.warm, ...(cues ?? { pixels: undefined, shots: undefined }) },
      }))
      note('已填入本机帧间隔。请确认当前设备符合目标后再保存。' + warning)
    } catch (e) {
      if (!signal.aborted) note(e instanceof Error ? e.message : '采样失败，请重试。')
    } finally {
      if (!signal.aborted) working('')
    }
  }
  function submit() {
    if (
      w.update(x =>
        writeEvent(
          issueProduction(x),
          ['rsi', 'scope'],
          '进入正式生产',
          '已按当前切片标准验收首作与复做，开放本地批次。',
        ),
      )
    )
      close()
  }
  const row = (k: keyof Receipt, label: string, unit?: string) => (
    <Numeric
      key={k}
      title={label}
      value={raw[k] as number | undefined}
      change={x => setRecord({ [k]: x, ...(k === 'frame' ? { frames: undefined } : {}) })}
      unit={unit}
    />
  )
  const config = (k: keyof Omit<Spec, 'device'>, title: string, unit?: string) => (
    <Numeric key={k} title={title} value={spec[k]} change={x => setSpec({ [k]: x })} unit={unit} />
  )
  const baseCost = inspectReceipt(draft, 'original'),
    repeatCost = inspectReceipt(draft, 'repeat')
  const summary = original ? report.base : unit?.test
  const playUnit = () => {
    if (d)
      play({ d, title: p.q.title + (original ? ' · 首作' : ' · 复做'), hands: true, rehearsal: !original })
  }
  const units = report.issued ? unitsFor(p.d, 3).units.slice(1) : []
  const ready = !!report.base && !plan && (tab !== 'repeat' || !!unit)
  const jump = (section: Screen, k?: Dimension) => open(section, unit ? target : 'original', k)
  return (
    <>
      {tab !== 'targets' && !plan && (
        <button className="pc-link gq-back" onClick={bench} disabled={changed || !!progress}>
          Game Quality Bench <ChevronRight />
        </button>
      )}
      {tab === 'targets' ? (
        <>
          <div className="pc-prose">
            <b>选择重点验收的关卡</b>
            <div className="pc-choices">
              {roomsFor(p.d)
                .filter(x => [0, 3, 5].includes(x.i))
                .map(x => (
                  <button
                    key={x.i}
                    aria-pressed={x.i === featured.i}
                    onClick={() => setSpec({ focusRoom: x.i })}
                  >
                    {x.name}
                  </button>
                ))}
            </div>
            <small>{featured.goal}。同时复测整段流程。</small>
          </div>
          <label className="pc-field">
            目标设备
            <input
              placeholder="设备、系统与浏览器"
              value={draft.spec?.device || ''}
              maxLength={80}
              onChange={e => setSpec({ device: e.target.value })}
            />
          </label>
          <div className="pc-fields">
            {config('fps', '最低帧率', 'fps')}
            {config('load', '加载上限', '秒')}
            {config('memory', '内存上限', 'MB')}
          </div>
          <div className="pc-fields">
            {config('sample', '每份试玩', '人')}
            {config('independent', '独立完成', '%')}
            {config('again', '愿意续玩', '%')}
          </div>
          <div className="pc-fields">
            {config('cue', '预警达标率（可选）', '%')}
            {config('budget', '单件预算', '元')}
            {config('rate', '综合工时单价', '元 / 时')}
          </div>
          <label className="pc-field">
            视听与交互标准
            <textarea
              maxLength={320}
              rows={2}
              value={draft.note || ''}
              placeholder="例如，转向有辨识音，特效不遮挡危险提示"
              onChange={e => change({ ...draft, note: e.target.value })}
            />
          </label>
          <small className="pc-muted">
            预填值是可改的项目目标。首作与复做使用同一标准。
            {report.book.original || report.book.repeat
              ? '更换设备需重测性能，修改视听标准需重评表现力，换关需重新试玩。'
              : ''}
          </small>
        </>
      ) : tab === 'release' ? (
        <>
          <div className="pc-prose pc-focus">
            <b>{report.issued ? '已开放本地生产批次' : report.ready ? '切片与复做已验收' : '暂缓正式生产'}</b>
            <p>
              {report.issued
                ? '首作、复做及通过脚本复验的新单元可以打包。新单元仍需逐项验收。'
                : report.misses[0] || '验收结果只对当前版本有效。'}
            </p>
          </div>
          {(
            [
              ['quality', '可玩性', report.play],
              ['quality', '表现力', report.visual],
              ['quality', '工程质量', report.engine],
              ['repeat', '复做脚本验证', report.matched ? !!unit : undefined],
              ['repeat', '单位成本', report.book.setup === undefined ? undefined : report.cost],
            ] as const
          ).map(([key, title, result]) => (
            <button
              className="pc-check"
              key={title}
              onClick={() =>
                jump(
                  key,
                  key === 'quality'
                    ? title === '可玩性'
                      ? 'play'
                      : title === '表现力'
                        ? 'visual'
                        : 'engine'
                    : undefined,
                )
              }
            >
              {result ? <Check /> : <CircleDashed />}
              <b>{title}</b>
              <span>{result ? '已通过' : result === false ? '待返工' : '待验证'}</span>
              <ChevronRight />
            </button>
          ))}
          {report.misses.length > 1 && (
            <details>
              <summary>全部待办 · {report.misses.length}</summary>
              <ol>
                {report.misses.map(x => (
                  <li key={x}>{x}</li>
                ))}
              </ol>
            </details>
          )}
          {report.issued &&
            units.map((u, i) => (
              <button
                className="pc-check"
                key={u.index}
                onClick={() => play({ d: u.d, title: '生产单元 ' + (i + 1), rehearsal: true })}
              >
                <Play />
                <b>新单元 {i + 1}</b>
                <span>
                  脚本 {u.test.wins}/{u.test.attempts}
                </span>
              </button>
            ))}
          {!plan && (
            <div className="pc-actions">
              <button onClick={() => exportSlice(p)}>
                <Download />
                验收报告
              </button>
              {report.issued ? (
                <button
                  className="pc-primary"
                  disabled={!!progress}
                  onClick={async () => {
                    working('打包中')
                    try {
                      await exportBatch(p)
                    } catch (e) {
                      note(e instanceof Error ? e.message : '打包失败。')
                    } finally {
                      working('')
                    }
                  }}
                >
                  <Download />
                  下载生产批次
                </button>
              ) : report.ready ? (
                <button className="pc-primary" onClick={submit}>
                  进入正式生产 <ArrowRight />
                </button>
              ) : (
                <button
                  className="pc-primary"
                  onClick={() =>
                    jump(
                      !spec.device || !spec.budget || spec.rate === undefined
                        ? 'targets'
                        : report.play && report.visual && report.engine
                          ? 'repeat'
                          : 'quality',
                    )
                  }
                >
                  继续验收 <ArrowRight />
                </button>
              )}
            </div>
          )}
        </>
      ) : !ready ? (
        <div className="pc-prose">
          <b>
            {plan
              ? '切片交付计划'
              : report.matched && !unit
                ? '当前布局还没有通过复做检查'
                : tab === 'repeat' && report.base
                  ? '完成内容与体验进化后再复做'
                  : '等待当前版本完成合成与复测'}
          </b>
          <p>
            {tab === 'quality'
              ? '使用同一版本检查独立完成和继续意愿、视听反馈、帧间隔、加载与内存。'
              : '保留核心规则和美术资源，复做一份新布局，再比较体验、工时、返工和模型成本。'}
          </p>
        </div>
      ) : (
        <>
          <div className="pc-choices">
            <button
              aria-pressed={original}
              disabled={!!progress}
              onClick={() => {
                select('original')
                note('')
              }}
            >
              首作
            </button>
            <button
              aria-pressed={!original}
              disabled={!unit || !!progress}
              onClick={() => {
                select('repeat')
                note('')
              }}
            >
              复做
            </button>
          </div>
          <div className="pc-prose pc-focus">
            <b>
              {tab === 'quality'
                ? spec.device || '目标设备待指定'
                : unit
                  ? '已筛选 ' + report.checked + ' 个布局 · 复做 1 份'
                  : '暂未找到符合要求的新布局'}
            </b>
            {summary && (
              <p>
                脚本通过 {summary.wins}/{summary.attempts} · 回放一致 {summary.consistent}/{summary.attempts}{' '}
                · {summary.reachable} 段可达
              </p>
            )}
            {tab === 'repeat' && unit && (
              <small>{original ? '基准布局 · 与复做版使用相同规则和资源' : unit.difference}</small>
            )}
            {d && (
              <div className="pc-tryrow">
                <button className="pc-link" disabled={!!progress} onClick={playUnit}>
                  <Play />
                  试玩{original ? '首作' : '复做版'}
                </button>
                <button
                  className="pc-link"
                  disabled={!!progress}
                  onClick={() =>
                    play({
                      title: p.q.title + ' · ' + featured.name,
                      d,
                      entry: { room: featured.i },
                      rehearsal: true,
                    })
                  }
                >
                  从{featured.name}开始 <ChevronRight />
                </button>
              </div>
            )}
          </div>
          {tab === 'quality' ? (
            <>
              <div className="pc-areas" role="group" aria-label="验收项目">
                {(Object.keys(checks) as Dimension[]).map(k => {
                  const verdict = (original ? baseCost : repeatCost)[k]
                  return (
                    <button
                      key={k}
                      aria-pressed={area === k}
                      disabled={!!progress}
                      onClick={() => {
                        note('')
                        focus(k)
                      }}
                    >
                      {checks[k]}
                      {verdict === true ? <Check /> : verdict === false ? <span>!</span> : null}
                    </button>
                  )
                })}
              </div>
              {area === 'play' ? (
                <>
                  <div className="pc-row">
                    <b>试玩目标</b>
                    <small>
                      独立完成 ≥ {spec.independent}% · 续玩 ≥ {spec.again}%
                    </small>
                  </div>
                  <div className="pc-fields">
                    {row('people', '独立试玩', '人')}
                    {row('understood', '独立完成', '人')}
                    {row('retry', '愿意继续', '人')}
                  </div>
                  <small className="pc-muted">
                    按目标玩家人数录入，含中途退出者。另有 {report.human} 份经核验的首作盲测与 {report.notes}{' '}
                    次手动反馈，不重复折算。
                  </small>
                  <PairedCheck compare={!original} play={play} disabled={changed || !!progress} />
                </>
              ) : area === 'visual' ? (
                <>
                  <div className="pc-row">
                    <b>视听验收</b>
                    <small>
                      {raw.shots ? raw.shots + ' 帧 · 预警轮廓达标率 ' + raw.pixels + '%' : '实机画面与声音'}
                    </small>
                  </div>
                  {draft.note && <small className="pc-muted">{draft.note}</small>}
                  <Verdict text="目标和反馈清晰" value={raw.read} change={read => setRecord({ read })} />
                  <Verdict
                    text="画面与动作风格一致"
                    value={raw.style ?? raw.quality}
                    change={style =>
                      setRecord({ style, sound: raw.sound ?? raw.quality, quality: undefined })
                    }
                  />
                  <Verdict
                    text="声音清晰、节奏与画面同步"
                    value={raw.sound ?? raw.quality}
                    change={sound =>
                      setRecord({ sound, style: raw.style ?? raw.quality, quality: undefined })
                    }
                  />
                  {spec.cue !== undefined && (
                    <small className="pc-muted">
                      两条回放均需 ≥ {spec.cue}%，记录较低值。请在工程质量中采样本机。
                    </small>
                  )}
                  {report.audioTest.problems.length > 0 && (
                    <small role="alert">{report.audioTest.problems.join('，')}</small>
                  )}
                </>
              ) : (
                <>
                  <div className="pc-row">
                    <b>{raw.frames ? '本机采样 · ' + raw.frames + ' 帧' : '设备表现'}</b>
                    <button disabled={!a || !canWrite} onClick={measure}>
                      <ScanLine />
                      采样本机
                    </button>
                  </div>
                  <canvas aria-label="实机采样" hidden={!progress} ref={monitor} width={1280} height={720} />
                  <div className="pc-fields">
                    {row('frame', 'P95 帧间隔', 'ms')}
                    {row('load', '加载耗时', '秒')}
                    {row('memory', '内存峰值', 'MB')}
                  </div>
                  <Verdict
                    text="可重开，无卡死或中断"
                    value={raw.stable}
                    change={stable => setRecord({ stable })}
                  />
                  <small className="pc-muted">
                    采样覆盖当前浏览器的 120 个帧间隔与预警镜头。加载和峰值内存需从目标设备填入。
                  </small>
                </>
              )}
            </>
          ) : (
            <>
              <div className="pc-row">
                <b>{original ? '首作成本' : '复做成本'}</b>
                <button disabled={changed} onClick={() => jump('targets')}>
                  预算与单价 <ChevronRight />
                </button>
              </div>
              <div className="pc-fields">
                {row('hours', '制作工时', '时')}
                {row('rework', '返工', '时')}
                {row('fees', '模型等费用', '元')}
              </div>
              <Numeric
                title="一次性投入，单独列支"
                value={draft.setup}
                change={setup => change({ ...draft, setup })}
                unit="元"
              />
              <div className="pc-pairline">
                <span>
                  首作 <b>{currency(baseCost.amount)}</b>
                </span>
                <span>
                  复做 <b>{currency(repeatCost.amount)}</b>
                </span>
                <span>
                  单件上限 <b>{currency(spec.budget)}</b>
                </span>
              </div>
              <small className="pc-muted">
                单件成本 = （制作工时 + 返工）× 综合工时单价 + 模型等费用。没有发生的费用请填 0。
              </small>
              <details>
                <summary>复做筛选规则</summary>
                <p>
                  同一组 3 个种子、6 种脚本，完整回放。通关数与可达关卡不减少，平均通过用时变化不超过
                  25%。有探索测试时，通过数最多降低 2 次。最终结论结合两份独立试玩和实机验收。
                </p>
              </details>
            </>
          )}
        </>
      )}
      {progress && (
        <span className="pc-progress">
          <LoaderCircle className="spin" />
          {progress}
        </span>
      )}
      {message && (
        <p className="pc-muted" role="status">
          {message}
        </p>
      )}
      {plan && tab !== 'targets' ? (
        <div className="pc-actions">
          <button onClick={() => edit('map')}>调整关卡目标</button>
          <button
            className="pc-primary"
            disabled={plan.working}
            onClick={() => {
              close()
              plan.primary()
            }}
          >
            {plan.label}
          </button>
        </div>
      ) : (
        tab !== 'release' && (
          <div className="pc-actions">
            {tab === 'targets' ? (
              <button onClick={() => edit('map')}>关卡编排</button>
            ) : (
              <button disabled={changed || !!progress} onClick={() => jump('targets')}>
                品质目标
              </button>
            )}
            {tab === 'quality' && (
              <button disabled={changed || !!progress} onClick={() => jump('repeat')}>
                成本验证
              </button>
            )}
            {(ready || tab === 'targets') && (
              <button disabled={!canWrite || !changed} onClick={save} className="pc-primary">
                {plan ? '保存到立项计划' : w.sample ? '另存并保存' : '保存记录'}
              </button>
            )}
            {!ready && tab !== 'targets' && (
              <button
                className="pc-primary"
                disabled={!!p.job}
                onClick={() => {
                  close()
                  w.step()
                }}
              >
                <MonitorPlay />
                {gate(p) || pending(p) ? w.label : '继续制作'}
              </button>
            )}
          </div>
        )
      )}
    </>
  )
}
