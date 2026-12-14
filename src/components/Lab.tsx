import { useState, useMemo, useEffect, useRef } from 'react'
import {
  Users,
  SlidersHorizontal,
  ArrowRight,
  Play,
  Columns2,
  ChartColumn,
  ChevronRight,
  ChevronDown,
  ScanSearch,
  RefreshCw,
  Split,
  Repeat2,
  EyeOff,
  Download,
  Upload,
} from 'lucide-react'
import { useStudio } from '../studio.tsx'
import { tags, type ExperienceMark, type Revision, lookup, refName } from '../core/project.ts'
import { type Report, type Sample, evaluate, pct, ENGINE, diagnosis } from '../core/evaluate.ts'
import { key, diff, clamp } from '../core/spec.ts'
import { cast } from '../core/planner.ts'
import { shot } from '../core/footage.ts'
import { probe, questionFor, choiceTrace } from '../core/choice.ts'
import { robotTrace, clock } from '../core/replay.ts'
import { experience, preference, verdict } from '../core/feedback.ts'
import { Picture } from '../runtime/Stage.tsx'
import { Btn, Badge, Note, RevisionSelect, fmtTime } from './ui.tsx'
import { acceptReceipt } from '../core/study.ts'
import { blindPackage } from '../delivery.ts'
import { Evolution } from './Evolution.tsx'
export type Study = { a: Revision; b: Revision; ra: Report; rb: Report }
type Focus = 'summary' | 'strategy' | 'players' | 'evolve' | 'manual'
function Pair({ a, b, other }: { a: Revision; b: Revision; other: (id: string) => void }) {
  const { p, select, w } = useStudio()
  const versions = [a, b],
    delta = diff(a.spec, b.spec)
  return (
    <div className="pair-line">
      {versions.map((v, i) => (
        <div key={v.id} className={'pair-side ' + (i ? 'b' : 'a')}>
          <div className="pair-visual">
            <Picture s={v.spec} images={w.library} game={shot(v.spec)} width={240} />
            <span>{i === 0 ? 'A' : 'B'}</span>
          </div>
          <div>
            <div className="pair-label">
              {i === 0 ? '当前预览' : '对照版本'}
              {v.id === p.head && <Badge tone="purple">主版本</Badge>}
            </div>
            <RevisionSelect
              versions={p.versions}
              value={v.id}
              onChange={id => {
                if (i === 0) select(id)
                else other(id)
              }}
              label={i ? '对照版本' : '当前版本'}
              exclude={i ? a.id : b.id}
            />
          </div>
        </div>
      ))}
      <div className="pair-delta">
        <b>从 A 到 B</b>
        <p>{delta.join(' · ') || '两版玩法完全一致'}</p>
      </div>
    </div>
  )
}
const tone = (i: number) => (i ? 'b' : 'a')
function Rates({ rates, names, description }: { rates: number[][]; names: string[]; description: string }) {
  return (
    <div className="quality-panel rate-box">
      <div className="module-title">
        <h3>按策略看达成率</h3>
        <div className="legend">
          <span>
            <i className="ab-dot a" />A
          </span>
          <span>
            <i className="ab-dot b" />B
          </span>
        </div>
      </div>
      <p className="help">{description}</p>
      <div className="rate-groups">
        {names.map((label, i) => (
          <div className="rate-group" key={label}>
            <b>{label}</b>
            <div>
              {rates.map((data, j) => (
                <div className={'meter ' + tone(j)} key={j}>
                  <div>
                    <span style={{ width: pct(data[i]) }} />
                  </div>
                  <small>{pct(data[i])}</small>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
export function SampleTable({ study }: { study: Study }) {
  const { a, b, ra, rb } = study
  const { compare } = useStudio()
  const [side, select] = useState(0),
    [filter, setFilter] = useState<'all' | 'fail' | 'ok'>('all'),
    [page, setPage] = useState(0)
  const report = side ? rb : ra,
    v = side ? b : a,
    kind = v.spec.kind
  const list = report.samples
    .filter(x => filter === 'all' || x.win === (filter === 'ok'))
    .sort((x, y) => Number(x.win) - Number(y.win) || x.seed - y.seed)
  const pages = Math.max(1, Math.ceil(list.length / 6)),
    n = clamp(page, 0, pages - 1),
    visible = list.slice(n * 6, n * 6 + 6)
  function play(sample: Sample) {
    const trace = robotTrace(v.spec, sample.seed, sample.policy)
    compare({
      a: v.id,
      b: side ? a.id : b.id,
      trace,
      source: refName(v) + ' · ' + trace.name,
      autostart: true,
    })
  }
  return (
    <section className="quality-panel samples">
      <div className="module-title">
        <h3>
          逐局回放 <Badge>{list.length}</Badge>
        </h3>
        <div className="row-actions">
          <div className="segment ab-switch">
            {['A', 'B'].map((name, i) => (
              <button
                key={name}
                aria-pressed={side === i}
                onClick={() => {
                  select(i)
                  setPage(0)
                }}
              >
                版本 {name}
              </button>
            ))}
          </div>
          <div className="select-wrap">
            <select
              aria-label="筛选结果"
              value={filter}
              onChange={e => {
                setFilter(e.target.value as typeof filter)
                setPage(0)
              }}
            >
              <option value="all">全部</option>
              <option value="fail">未达成</option>
              <option value="ok">已达成</option>
            </select>
            <ChevronDown size={14} />
          </div>
        </div>
      </div>
      <p className="help">
        用所选场次的真实脚本输入重放两版。表内每局的另一侧使用自己的判断，对照回放会统一按键。
      </p>
      <div className="data-table">
        <table>
          <thead>
            <tr>
              <th>种子</th>
              <th>策略</th>
              <th>结果</th>
              <th>进度</th>
              <th>
                {kind === 'space' ? '日志' : kind === 'grow' ? '余额' : kind === 'rally' ? '近路' : '金币'}
              </th>
              <th>{kind === 'grow' ? '经营天数' : '用时'}</th>
              <th>首次失误</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {visible.map(r => (
              <tr key={r.seed + '-' + r.policy}>
                <td>#{r.seed}</td>
                <td>{cast(v.spec)[r.policy]}</td>
                <td>{r.win ? <Badge tone="green">达成</Badge> : <Badge tone="amber">未达成</Badge>}</td>
                <td>{pct(r.progress)}</td>
                <td>{kind === 'rally' ? r.bypass : r.score}</td>
                <td>{clock(v.spec, r.frames, true)}</td>
                <td>
                  {r.point <= 0
                    ? '—'
                    : '第 ' + r.point + (kind === 'jump' ? ' 座岛后' : kind === 'space' ? ' 区' : ' 段')}
                </td>
                <td>
                  <button className="text-action accent" onClick={() => play(r)}>
                    <Play />
                    回放
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!visible.length && <p className="empty-line">该筛选条件下没有记录</p>}
      {pages > 1 && (
        <div className="pagination">
          <span>
            {n + 1} / {pages}
          </span>
          <Btn className="slim" disabled={n === 0} onClick={() => setPage(n - 1)}>
            上一页
          </Btn>
          <Btn className="slim" disabled={n === pages - 1} onClick={() => setPage(n + 1)}>
            下一页
          </Btn>
        </div>
      )}
    </section>
  )
}
function Overview({ study, go }: { study: Study; go: (f: Focus) => void }) {
  const { a, b, ra, rb } = study
  const { p, compare } = useStudio()
  const k = a.spec.kind,
    stats = preference(p, a.id, b.id)
  const measure = (r: Report) =>
    k === 'rally' || k === 'space' ? r.duration.toFixed(1) + ' s' : r.avg.toFixed(1)
  const pairs = [
    ['目标达成率', pct(ra.rate), pct(rb.rate), '每版 60 局'],
    ['平均完成进度', pct(ra.progress), pct(rb.progress), '含中途失败'],
    [
      k === 'grow' ? '平均余额' : k === 'jump' ? '平均金币' : '平均用时',
      measure(ra),
      measure(rb),
      k === 'rally' ? '包含未完赛' : '包含未达标',
    ],
    [
      k === 'grow' ? '达标局数' : '平均失误',
      ...[ra, rb].map(r => (k === 'grow' ? String(Math.round(r.rate * r.n)) : r.errors.toFixed(2))),
      k === 'grow' ? '全部策略' : k === 'jump' ? '跌落次数' : k === 'space' ? '坠落与受损' : '碰撞及偏离',
    ],
  ]
  const bad = ra.samples.find(x => !x.win)
  const act = () => {
    if (!bad) return
    const trace = robotTrace(a.spec, bad.seed, bad.policy)
    compare({ a: a.id, b: b.id, trace, source: trace.name, autostart: true })
  }
  return (
    <>
      <section className="score-line">
        {pairs.map(([label, x, y, desc]) => (
          <div key={label}>
            <span>{label}</span>
            <div>
              <b>{x}</b>
              <ArrowRight size={17} />
              <b>{y}</b>
            </div>
            <small>{desc}</small>
          </div>
        ))}
      </section>
      <div className="overview-grid">
        <Rates
          rates={[ra.split, rb.split]}
          names={cast(a.spec).map((s, i) => (s === cast(b.spec)[i] ? s : s + ' / ' + cast(b.spec)[i]))}
          description="每种脚本各跑 20 个场景，编号 1–20。名称不同按 A / B 顺序列出。"
        />
        <section className="quality-panel diagnostics">
          <div className="module-title">
            <h3>
              <ScanSearch size={18} />
              制作人诊断
            </h3>
            <Badge>脚本模拟</Badge>
          </div>
          <div className="diagnose-text">
            <i className="ab-dot a" />
            <p>{diagnosis(k, ra, a.spec)}</p>
          </div>
          <div className="diagnose-text">
            <i className="ab-dot b" />
            <p>{diagnosis(k, rb, b.spec)}</p>
          </div>
          <div className="panel-bottom">
            {bad && (
              <Btn className="slim" icon={<Play />} onClick={act}>
                看失败回放
              </Btn>
            )}
            <Btn kind="tint" className="slim" onClick={() => go('manual')}>
              开始优化
              <ArrowRight />
            </Btn>
          </div>
        </section>
      </div>
      <div className="evidence-prompt">
        <button onClick={() => go('strategy')}>
          <Split />
          <div>
            <b>{questionFor(a.spec).title}</b>
            <p>固定情境，对照两种操作，检查是否存在决策空间。</p>
          </div>
          <ChevronRight />
        </button>
        <button onClick={() => go('players')}>
          <Users />
          <div>
            <b>玩家还想再玩哪一版？</b>
            <p>
              {stats.n
                ? stats.valid + ' 次完整选择 · ' + stats.exit + ' 次提前退出'
                : '暂无偏好票，脚本通过率无法回答这个问题。'}
            </p>
          </div>
          <ChevronRight />
        </button>
      </div>
      <SampleTable study={study} />
    </>
  )
}
function Strategy({ study }: { study: Study }) {
  const { a, b } = study
  const { compare } = useStudio()
  const runs = useMemo(() => [probe(a.spec), probe(b.spec)], [a, b])
  const mixed = questionFor(a.spec).title !== questionFor(b.spec).title
  const [side, pick] = useState(0),
    [all, expand] = useState(false)
  const info = runs[side],
    rev = side ? b : a
  const text = questionFor(rev.spec)
  const cases = info.rows.filter(row => row.outcome !== null)
  const selection = [
    cases.find(x => x.outcome === 1),
    cases.find(x => x.outcome === -1),
    cases.find(x => x.outcome === 0),
    ...cases,
  ].filter((x, i, all): x is (typeof cases)[number] => !!x && all.indexOf(x) === i)
  function see(alt: boolean, seed: number) {
    compare({
      a: rev.id,
      b: side ? a.id : b.id,
      trace: choiceTrace(rev.spec, seed, alt),
      source: (alt ? text.b : text.a) + ' · 种子 ' + seed,
      autostart: true,
    })
  }
  return (
    <>
      <section className="quality-panel">
        <div className="module-title">
          <h3>{text.title}</h3>
          <Badge tone="purple">决策实验</Badge>
        </div>
        <p className="body-copy">{text.test}</p>
        <div className="strategy-legend">
          <div>
            <i />
            {text.a}占优
          </div>
          <div>
            <i />
            相同
          </div>
          <div>
            <i />
            {text.b}占优
          </div>
        </div>
        <div className="branch-bars">
          {mixed && <p className="help">两版的决策场景不同。下方切换 A / B，分别查看对应版本的选择。</p>}
          {runs.map((m, i) =>
            mixed && i !== side ? null : (
              <div className="branch-bar-row" key={i}>
                <b>
                  {i ? 'B' : 'A'} · {refName(i ? b : a)}
                </b>
                <div className="branch-bar">
                  {[m.first, m.tie, m.second].map((value, j) => (
                    <span key={j} style={{ flexGrow: value }}>
                      {value > 0 ? value : ''}
                    </span>
                  ))}
                </div>
                <span>{m.valid} 个有效场景</span>
              </div>
            ),
          )}
        </div>
        <Note>
          当两种选择都在部分情境下占优，值得进一步验证玩家能否看懂当时的线索。测试只覆盖这一处决策，不能代表整体乐趣。无法到达决策点、缺少动作的场景会排除。
        </Note>
      </section>
      <section className="quality-panel">
        <div className="module-title">
          <h3>选择的代价</h3>
          <div className="segment ab-switch">
            {['A', 'B'].map((x, i) => (
              <button key={i} aria-pressed={side === i} onClick={() => pick(i)}>
                版本 {x}
              </button>
            ))}
          </div>
        </div>
        <div className="hypothesis">
          <div>
            <b>设计假设</b>
            <p>{rev.hypothesis}</p>
          </div>
          <div>
            <b>失败信号</b>
            <p>{rev.risk}</p>
          </div>
        </div>
        {info.valid > 0 ? (
          <>
            <div className="data-table">
              <table>
                <thead>
                  <tr>
                    <th>种子</th>
                    <th>决策情境</th>
                    <th>{text.a}</th>
                    <th>{text.b}</th>
                    <th>本次占优</th>
                  </tr>
                </thead>
                <tbody>
                  {selection.slice(0, all ? 20 : 5).map(row => (
                    <tr key={row.seed}>
                      <td>#{row.seed}</td>
                      <td>{row.a.context}</td>
                      <td>
                        <button className="text-action accent" onClick={() => see(false, row.seed)}>
                          <Play />
                          {row.a.label}
                        </button>
                      </td>
                      <td>
                        <button className="text-action accent" onClick={() => see(true, row.seed)}>
                          <Play />
                          {row.b.label}
                        </button>
                      </td>
                      <td>
                        {row.outcome ? (
                          <Badge tone={row.outcome === 1 ? 'purple' : 'green'}>
                            {row.outcome === 1 ? text.a : text.b}
                          </Badge>
                        ) : (
                          <Badge>相同</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="split">
              <p className="help">点击任意结果，把当时的操作放进两个版本里重放。</p>
              {selection.length > 5 && (
                <Btn kind="ghost" className="slim" onClick={() => expand(!all)}>
                  {all ? '收起' : '查看全部'}
                </Btn>
              )}
            </div>
          </>
        ) : (
          <p className="empty-line">当前版本未能到达决策点或没有启用所需机制。请更换版本或在设计稿中调整。</p>
        )}
      </section>
    </>
  )
}
function Feelings({ study }: { study: Study }) {
  const { a, b } = study,
    { p, compare, select, go, setPeer } = useStudio()
  const [side, pick] = useState(0),
    [point, filter] = useState(0)
  const r = side ? b : a,
    other = side ? a : b
  const { bins, marks, peak, prefix } = experience(preference(p, a.id, b.id).votes, r)
  const max = Math.max(1, ...bins.map(x => x.items.length))
  function play(m: ExperienceMark) {
    compare({
      a: r.id,
      b: other.id,
      trace: m.trace,
      source: tags[m.beat] + ' · ' + clock(r.spec, m.frame, true),
      startAt: Math.max(0, m.frame - (r.spec.kind === 'grow' ? 72 : 120)),
      autostart: true,
    })
  }
  return (
    <section className="quality-panel feelings">
      <div className="module-title">
        <h3>
          体验标记 <Badge>{marks.length}</Badge>
        </h3>
        <div className="segment ab-switch">
          {['A', 'B'].map((x, i) => (
            <button
              key={i}
              aria-pressed={side === i}
              onClick={() => {
                filter(0)
                pick(i)
              }}
            >
              版本 {x}
            </button>
          ))}
        </div>
      </div>
      <p className="help">
        {marks.length
          ? '每次盲测保留每种感受最后一个标记。选择下方位置可筛选记录，点击回放从标记前约两秒开始。'
          : '玩家可在盲测中标出有趣、受挫和困惑的瞬间。只有主动标记并提交的片段会出现在这里。'}
      </p>
      {marks.length > 0 && (
        <>
          <div className="feeling-legend">
            {Object.entries(tags).map(([k, v]) => (
              <span key={k}>
                <i className={k} />
                {v}
              </span>
            ))}
            <button onClick={() => filter(0)}>全部位置</button>
          </div>
          <div className="feeling-chart">
            {bins.map(x => (
              <button
                key={x.index}
                aria-pressed={x.index === point}
                title={'第 ' + x.index + ' ' + prefix + ' · ' + x.items.length + ' 个标记'}
                onClick={() => filter(x.index === point ? 0 : x.index)}
              >
                <div>
                  {(['spark', 'puzzle', 'stuck'] as const).map(k => (
                    <i key={k} className={k} style={{ height: (x[k] / max) * 100 + '%' }} />
                  ))}
                </div>
                <span>{x.index}</span>
              </button>
            ))}
          </div>
          {peak && (
            <div className="attention-line">
              <span>
                第 {peak.index} {prefix}有 {peak.stuck} 个受挫标记、{peak.puzzle} 个困惑标记。
              </span>
              <Btn
                className="slim"
                kind="tint"
                onClick={() => {
                  select(r.id)
                  setPeer(other.id)
                  go('manual')
                }}
              >
                用反馈优化
              </Btn>
            </div>
          )}
          <div className="author-list">
            {marks
              .filter(x => !point || x.point === point)
              .map((m, i) => (
                <button key={i} onClick={() => play(m)}>
                  <Badge tone={m.beat === 'spark' ? 'green' : 'amber'}>{tags[m.beat]}</Badge>
                  <span>
                    {clock(r.spec, m.frame, true)} · {m.position}
                  </span>
                  <span className="flex-gap" />
                  <Play size={14} />
                </button>
              ))}
          </div>
          {!!point && !bins[point - 1]?.items.length && <p className="empty-line">这里暂无标记</p>}
        </>
      )}
    </section>
  )
}
function Handoff({ study }: { study: Study }) {
  const { p, w, toast, patch } = useStudio()
  const { a, b } = study
  const picker = useRef<HTMLInputElement>(null)
  const [pending, busy] = useState(false)
  async function pack() {
    busy(true)
    try {
      await blindPackage(a, b, w.library)
      toast('盲测包已生成，可发给试玩者离线打开。')
    } catch (e) {
      toast(e instanceof Error ? e.message : '无法生成盲测包。')
    } finally {
      busy(false)
    }
  }
  async function receive(files: File[]) {
    if (!files.length) return
    if (files.length > 30) {
      toast('一次最多导入 30 份反馈。')
      return
    }
    busy(true)
    try {
      const seen = new Set(p.votes.map(v => v.id))
      const results: ReturnType<typeof acceptReceipt>[] = []
      let reason = ''
      for (const file of files) {
        try {
          if (file.size > 1024 * 1024) throw new Error('单份反馈不能超过 1 MB。')
          const v = acceptReceipt(JSON.parse(await file.text()), [a, b], seen)
          seen.add(v.id)
          results.push(v)
        } catch (e) {
          reason =
            e instanceof SyntaxError ? '文件不是有效的 JSON。' : e instanceof Error ? e.message : '格式错误。'
        }
      }
      if (results.length)
        patch(current => ({ ...current, votes: [...results, ...current.votes].sort((a, b) => b.at - a.at) }))
      toast(
        '已导入 ' +
          results.length +
          ' 份反馈' +
          (reason ? '，跳过 ' + (files.length - results.length) + ' 份。' + reason : ''),
      )
    } catch (e) {
      toast(e instanceof Error ? e.message : '反馈未保存。')
    } finally {
      busy(false)
    }
  }
  return (
    <div className="handoff">
      <div>
        <b>邀请其他设备试玩</b>
        <p className="help">
          把单文件 HTML 发给玩家。玩家在浏览器中试玩后，下载反馈文件并发回。导入时请选中相同的两个版本。
        </p>
      </div>
      <div className="row-actions">
        <input
          type="file"
          ref={picker}
          hidden
          multiple
          accept=".json"
          aria-label="选择盲测反馈文件"
          onChange={e => {
            void receive(Array.from(e.target.files || []))
            e.target.value = ''
          }}
        />
        <Btn className="slim" onClick={pack} disabled={pending} icon={<Download />}>
          导出盲测包
        </Btn>
        <Btn className="slim" onClick={() => picker.current?.click()} disabled={pending} icon={<Upload />}>
          导入反馈
        </Btn>
      </div>
    </div>
  )
}
function People({ study }: { study: Study }) {
  const { a, b } = study,
    { p, blind, compare } = useStudio(),
    r = preference(p, a.id, b.id)
  const own = p.runs.filter(x => [a.id, b.id].includes(x.revision))
  return (
    <>
      <section className="quality-panel">
        <div className="module-title">
          <h3>
            <Users size={18} />
            真人盲测
          </h3>
          <Btn kind="primary" icon={<EyeOff />} onClick={() => blind(a.id, b.id)}>
            开始同机盲测
          </Btn>
        </div>
        <p className="body-copy">
          同机试玩会平衡两版出场次序，离线包首次随机排序。玩家体验后回答“如果再玩一局，会选哪一版？”
        </p>
        <div className="score-line votes-line">
          {[
            ['选择 A', r.av],
            ['选择 B', r.bv],
            ['两版都不选', r.none],
            ['中途退出', r.exit],
          ].map(([t, x]) => (
            <div key={t}>
              <span>{t}</span>
              <div>
                <b>{x}</b>
              </div>
            </div>
          ))}
        </div>
        <Note>{verdict(r)} 测试者的选择和脚本、作者记录分开统计，退出不计入有效偏好。</Note>
        <Handoff study={study} />
        {r.votes.length > 0 && (
          <div className="comments">
            {r.votes.map(v => {
              const first = v.pair[0] === a.id
              return (
                <div key={v.id}>
                  <div className="vote-meta">
                    <Badge tone={v.pick === a.id ? 'purple' : v.pick === b.id ? 'green' : 'grey'}>
                      {v.pick === a.id
                        ? '选 A'
                        : v.pick === b.id
                          ? '选 B'
                          : v.pick === 'none'
                            ? '都不选'
                            : '退出'}
                    </Badge>
                    <span>
                      {v.external ? '离线导入' : '同机'} · 顺序 {first ? 'A → B' : 'B → A'}
                    </span>
                    {v.stats.map((g, i) => (
                      <span key={i}>
                        {v.pair[i] === a.id ? 'A' : 'B'} 进度 {pct(g.progress)}
                      </span>
                    ))}
                    <time>{fmtTime(v.at)}</time>
                  </div>
                  <p>{v.comment || '没有留言'}</p>
                </div>
              )
            })}
          </div>
        )}
      </section>
      <Feelings study={study} />
      <section className="quality-panel">
        <div className="module-title">
          <h3>
            作者试玩 <Badge>{own.length}</Badge>
          </h3>
          <span className="help">保留最近的 60 局结算记录</span>
        </div>
        {!own.length ? (
          <p className="empty-line">完成一次游戏后，可以在这里回看自己的操作。</p>
        ) : (
          <div className="author-list">
            {own.map(r => (
              <button
                key={r.id}
                onClick={() =>
                  compare({
                    a: r.revision,
                    b: r.revision === a.id ? b.id : a.id,
                    trace: r.trace,
                    source: '作者试玩',
                    autostart: true,
                  })
                }
              >
                <b>{r.revision === a.id ? 'A' : 'B'}</b>
                <span>{r.summary}</span>
                <Badge>{r.assisted ? '接管' : r.status === 'won' ? '完成' : '未达成'}</Badge>
                <time>{fmtTime(r.at)}</time>
                <Play size={14} />
              </button>
            ))}
          </div>
        )}
      </section>
    </>
  )
}
import { AutoStrip } from './Automatic.tsx'
export function Lab() {
  const ui = useStudio(),
    { p, v: a, compare, patch, toast } = ui
  const { focus, go, peer, setPeer: set } = ui
  const [refresh, bump] = useState(0)
  const other =
    peer && peer !== a.id && lookup(p, peer)
      ? peer
      : a.parent || p.versions.find(r => r.id !== a.id)?.id || a.id
  const b = lookup(p, other)!
  const study = useMemo<Study>(() => {
    const run = (r: Revision) => {
      const report = p.lab[r.id]
      return !refresh &&
        report &&
        report.engine === ENGINE &&
        report.offset === 1 &&
        report.n === 60 &&
        report.id === key(r.spec)
        ? report
        : evaluate(r.spec)
    }
    return { a, b, ra: run(a), rb: run(b) }
  }, [a, b, refresh])
  useEffect(() => {
    if (focus !== 'evolve' && (p.lab[a.id] !== study.ra || p.lab[b.id] !== study.rb))
      patch(p => ({ ...p, lab: { ...p.lab, [a.id]: study.ra, [b.id]: study.rb } }))
  }, [study, focus])
  const nav: [Focus, string, React.ReactNode][] = [
    ['evolve', '自动优化', <Repeat2 />],
    ['summary', '模拟报告', <ChartColumn />],
    ['strategy', '决策对照', <Split />],
    ['players', '真人反馈', <Users />],
    ['manual', '手动实验', <SlidersHorizontal />],
  ]
  return (
    <main className="page-scroll">
      <div className="lab-content">
        <div className="page-heading">
          <div>
            <h1>RSI 进化</h1>
            <p>
              {focus === 'evolve'
                ? '自动改动规则，检查对局结果，在两组新场景里复验。'
                : '从脚本模拟、策略选择和真人反馈检验设计。'}
            </p>
          </div>
          <div className="row-actions">
            <Btn
              icon={<Columns2 />}
              onClick={() => (focus === 'evolve' ? ui.openParallel() : compare({ a: a.id, b: b.id }))}
            >
              平行试玩
            </Btn>
            {focus !== 'evolve' && focus !== 'manual' && (
              <Btn kind="primary" icon={<Repeat2 />} onClick={() => go('manual')}>
                优化当前版本
              </Btn>
            )}
          </div>
        </div>

        <div className="lab-navbar">
          <nav className="lab-tabs" aria-label="实验室视图">
            {nav.map(([id, name, icon]) => (
              <button key={id} aria-pressed={focus === id} onClick={() => go(id)}>
                {icon}
                {name}
              </button>
            ))}
          </nav>
          {focus === 'summary' && (
            <button
              className="text-action refresh-report"
              onClick={() => {
                bump(x => x + 1)
                toast('已按相同种子重新模拟 120 局')
              }}
            >
              <RefreshCw />
              重新模拟
            </button>
          )}
        </div>
        <div className="lab-stack">
          {focus !== 'evolve' && <Pair a={a} b={b} other={set} />}
          {focus === 'summary' ? (
            <Overview study={study} go={go} />
          ) : focus === 'strategy' ? (
            <Strategy study={study} />
          ) : focus === 'players' ? (
            <People study={study} />
          ) : focus === 'manual' ? (
            <Evolution key={a.id} v={a} />
          ) : (
            <AutoStrip />
          )}
        </div>
      </div>
    </main>
  )
}
