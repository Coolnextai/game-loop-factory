import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, FileInput, Users } from 'lucide-react'
import { Btn, message } from '../components/ui.tsx'
import { useStudio } from '../studio.tsx'
import { type TestPair } from '../tide/survey.ts'
import { useWorkshop } from './context.tsx'
import { beginReplication, cancelReplication, finishReplication } from './line.ts'
import { batchSizes, planOf } from './replication.ts'
import { type judge } from './enjoy.ts'
import measurements from './replication-study.json' with { type: 'json' }
type Result = ReturnType<typeof judge>
type Cohort = NonNullable<Result['replication']>['first']
const status = (r: Cohort) =>
  r.call === 'a' ? '支持左版' : r.call === 'b' ? '支持右版' : r.call === 'thin' ? '证据不足' : '暂不选版'
const groupTitle = ['首批', '复测']
const number = (n: number) => ((n * 100) / measurements.runs).toFixed(2).replace(/\.?0+$/, '') + '%'
function Calibration({ size }: { size: number }) {
  const cells = measurements.checks.filter(m => m.size === size)
  return (
    <details className="rp-study">
      <summary>
        为什么要分批？
        <ChevronDown />
      </summary>
      <p>
        用相同的评审程序做了 {measurements.runs.toLocaleString('zh-CN')} 次模拟，每次共 {size * 2}{' '}
        份。表里是合成数据，不会加入项目。
      </p>
      <div className="rp-grid" role="table" aria-label="合成数据的判断结果">
        <div role="row">
          <span role="columnheader">判断方式</span>
          <span role="columnheader">平手时误选</span>
          <span role="columnheader">有差距时选对</span>
        </div>
        {(['early', 'fixed', 'repeated'] as const).map((key, i) => (
          <div role="row" key={key}>
            <span role="cell">{['边看边停', '收齐再判', '两批复验'][i]}</span>
            {cells.map(m => (
              <span role="cell" key={m.probability} title={m[key] + ' / ' + m.runs}>
                {number(m[key])}
              </span>
            ))}
          </div>
        ))}
      </div>
      <p>
        模拟一是两版各有 50% 的偏好，模拟二是右版占
        75%。每人独立随机出场顺序，均能感到差异，明确表态且加玩自己喜欢的一版，没有卡关。边看边停从 16
        份开始，每增加 8 份判断一次，选出一版就停。
      </p>
      <p>
        分批能减少偶然领先，也更容易错过真实提升。实际回收常有持平、缺席和未加玩。表中百分比仅用于理解取舍。
      </p>
    </details>
  )
}
function Results({ data }: { data: NonNullable<Result['replication']> }) {
  return (
    <>
      <div className="rp-outcomes">
        {[data.first, data.second, data.pooled].map((r, i) => (
          <div key={i}>
            <div>
              <span>
                {groupTitle[i] || '两批合并'} · {r.returned} 份
              </span>
              <strong>{status(r)}</strong>
            </div>
            <p>
              更有趣　左 {r.direct.a}　右 {r.direct.b}
            </p>
            <p>
              想再玩　左 {r.intent.a}　右 {r.intent.b}
            </p>
            <p>
              真加玩　左 {r.again.a}　右 {r.again.b}
            </p>
            <small>{r.reasons[0] || '出场顺序一致，复玩支持。'}</small>
          </div>
        ))}
      </div>
      <p>
        未觉察、未触发、持平与跳过都占回收名额。两批各自过关，合并和全部历史回传也支持同一版，才会推荐给
        RSI。评审报告包含每批明细。
      </p>
    </>
  )
}
function Pick({
  i,
  n,
  files,
  receive,
  disabled,
}: {
  i: number
  n: number
  files: File[]
  receive: (files: File[]) => void
  disabled: boolean
}) {
  const ref = useRef<HTMLInputElement>(null)
  const label = groupTitle[i]
  return (
    <div className="rp-picker">
      <input
        ref={ref}
        type="file"
        accept=".json"
        multiple
        hidden
        disabled={disabled}
        aria-label={label + '原始答卷'}
        onChange={e => {
          const xs = Array.from(e.currentTarget.files || [])
          e.currentTarget.value = ''
          if (xs.length) receive(xs)
        }}
      />
      <Btn
        disabled={disabled}
        icon={files.length === n ? <Check /> : <FileInput />}
        onClick={() => ref.current?.click()}
      >
        {label}答卷　{files.length} / {n}
      </Btn>
    </div>
  )
}

export function ReplicationPanel({
  pair,
  result,
  busy,
  refocus,
}: {
  pair: TestPair
  result: Result
  busy: boolean
  refocus: () => void
}) {
  const w = useWorkshop(),
    { toast } = useStudio()
  const plan = planOf(w.p, pair)
  const [show, expand] = useState(() => !!plan || new URLSearchParams(location.search).get('batches') === '1')
  const [target, select] = useState(24)
  const n = plan?.size || target
  const incomplete = !!plan?.groups && !result.replication
  const [groups, setFiles] = useState<File[][]>([[], []])
  const [reading, read] = useState(false)
  const [error, fail] = useState('')
  const [cancel, confirm] = useState(false)
  const live = useRef(true)
  const latest = useRef(w)
  latest.current = w
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])
  const disabled = busy || reading || !!w.p.job
  const heading = plan?.groups
    ? incomplete
      ? '正在等待原始答卷'
      : '两批各 ' +
        n +
        ' 份 · ' +
        (result.replication?.winner && result.call === result.replication.winner ? '结论一致' : '未确认优势')
    : plan
      ? '已约定两批各 ' + n + ' 份'
      : '用第二批玩家复核第一次的结论'
  function start() {
    if (w.update(p => beginReplication(p, pair, n))) {
      refocus()
      toast('计划已保存。请使用同一份双版盲测，分别回收两批答卷。')
    }
  }
  const ready = groups.every(xs => xs.length === n)
  function choose(i: number, files: File[]) {
    const issue =
      files.length !== n
        ? '请一次选择' + groupTitle[i] + '的 ' + n + ' 份答卷。当前选择了 ' + files.length + ' 份。'
        : files.some(f => !f.size || f.size > 92000)
          ? '每份需为非空的原始 JSON 答卷，大小不超过 92 KB。'
          : ''
    fail(issue)
    setFiles(previous => previous.map((xs, j) => (j === i ? (issue ? [] : files) : xs)))
  }
  async function finish() {
    if (!ready || disabled || !plan) return
    read(true)
    fail('')
    try {
      const xs = await Promise.all(
        groups.map((batch, index) =>
          Promise.all(
            batch.map(async (f, i) => {
              try {
                return JSON.parse(await f.text())
              } catch {
                throw Error(groupTitle[index] + '第 ' + (i + 1) + ' 份无法读取，请选择原始 JSON 文件。')
              }
            }),
          ),
        ),
      )
      if (!live.current) return
      // Recheck against the current project before committing. Avoid exposing
      // one cohort, including when the second import fails.
      const current = latest.current
      const next = finishReplication(current.p, pair, xs[0], xs[1])
      if (
        current.update(p => {
          if (p !== current.p) throw Error('项目已更新，请重新选择。')
          return next
        })
      ) {
        setFiles([[], []])
        toast('两批均已核验，原始按键不会保存到项目。')
      }
    } catch (e) {
      if (live.current) fail(message(e))
    } finally {
      if (live.current) read(false)
    }
  }
  return (
    <section
      className="iv-replica"
      data-phase={!plan ? 'plan' : !plan.groups ? 'sealed' : incomplete ? 'restore' : 'done'}
    >
      <button type="button" className="rp-toggle" onClick={() => expand(!show)} aria-expanded={show}>
        <Users />
        <b>分批复验</b>
        <span>{heading}</span>
        <ChevronDown />
      </button>
      {show && (
        <div className="rp-body">
          {result.replication ? (
            <Results data={result.replication} />
          ) : incomplete ? (
            <p>
              导入的项目仅有摘要。请用上方「导入答卷」逐批重放原始文件。整组核验完之前，两批都不计票，也不参与学习。
            </p>
          ) : !plan ? (
            <>
              <p>
                先约定两个互不重叠的试玩组。两组使用同一份盲测，每人只参与一次。收齐后一次揭晓，两组都独立支持同一版才考虑采用。平时探索仍可直接导入答卷。
              </p>
              <div className="rp-controls">
                <div className="rp-count">
                  <span>每批回收</span>
                  <div role="group" aria-label="每批回收数量">
                    {batchSizes.map(s => (
                      <button key={s} aria-pressed={n === s} disabled={disabled} onClick={() => select(s)}>
                        {s} 份
                      </button>
                    ))}
                  </div>
                </div>
                <Btn disabled={disabled} kind="tint" onClick={start}>
                  锁定两批 · 共 {n * 2} 份
                </Btn>
              </div>
              <p className="rp-notice">
                锁定后此版本对改用分批收卷。{w.sample ? '示例会另存成项目。' : ''}未收卷时可以取消。
              </p>
            </>
          ) : (
            <>
              <p>
                将同一份「双版盲测」发给两组不同的试玩者，按约定顺序收回各组最先提交的 {n}{' '}
                份原始答卷。请保留平票和没有触发变化的记录，勿按结果补人或重分组。
              </p>
              <div className="rp-controls">
                <div className="rp-picks">
                  {groups.map((files, i) => (
                    <Pick
                      key={i}
                      i={i}
                      n={n}
                      disabled={disabled}
                      files={files}
                      receive={files => choose(i, files)}
                    />
                  ))}
                </div>
                <Btn disabled={disabled || !ready} kind="primary" loading={reading} onClick={finish}>
                  同时核验并揭晓
                </Btn>
              </div>
              {error && (
                <p role="alert" className="rp-error">
                  {error}
                </p>
              )}
              <div className="rp-actions">
                <p>计划保存在项目里。文件仅本次读取，离开后需重选。能核对重复操作，无法验证玩家身份。</p>
                {!cancel ? (
                  <button className="iv-text" disabled={disabled} onClick={() => confirm(true)}>
                    取消计划
                  </button>
                ) : (
                  <span>
                    <button className="iv-text" onClick={() => confirm(false)}>
                      保留
                    </button>
                    <button
                      className="iv-text"
                      disabled={disabled}
                      onClick={() => w.update(p => cancelReplication(p, pair))}
                    >
                      确认取消
                    </button>
                  </span>
                )}
              </div>
            </>
          )}
          {!incomplete && <Calibration size={n} />}
        </div>
      )}
    </section>
  )
}
