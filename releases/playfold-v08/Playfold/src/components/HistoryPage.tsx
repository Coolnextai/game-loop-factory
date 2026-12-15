import { useState, useMemo } from 'react'
import {
  GitBranch,
  GitFork,
  Flag,
  ArrowUpRight,
  ArrowRight,
  History,
  Columns2,
  Repeat2,
  Check,
  Lightbulb,
  Play,
  MapPin,
  Pencil,
  CheckCircle2,
} from 'lucide-react'
import { useStudio } from '../studio.tsx'
import { lookup, parent, refName, act, type Revision, type Project } from '../core/project.ts'
import { diff, goal, soundtrack, environment, labels } from '../core/spec.ts'
import { pct } from '../core/evaluate.ts'
import { preference } from '../core/feedback.ts'
import { clock } from '../core/replay.ts'
import { Picture } from '../runtime/Stage.tsx'
import { Btn, IconBtn, Badge, fmtTime } from './ui.tsx'
import { ExperimentCard } from './Evolution.tsx'

function family(p: Project) {
  const tree: Record<string, Revision[]> = {}
  for (const v of p.versions) (tree[v.parent || 'root'] ??= []).push(v)
  const rows: { v: Revision; depth: number }[] = []
  function walk(id: string, depth: number) {
    for (const v of tree[id] || []) {
      rows.push({ v, depth })
      walk(v.id, depth + 1)
    }
  }
  walk('root', 0)
  return rows
}
function Detail({ r, jump }: { r: Revision; jump: (id: string) => void }) {
  const ui = useStudio(),
    { p, w, compare, select, setTab, main, go, setPeer, patch } = ui
  const [title, input] = useState(r.title),
    [editing, set] = useState(false)
  const prev = parent(p, r),
    s = r.spec,
    d = prev ? diff(prev.spec, s) : [],
    peer = prev || p.versions.find(x => x.id !== r.id)!
  const report = p.lab[r.id],
    feedback = preference(p, r.id, peer.id)
  const test = () => {
    select(r.id)
    setPeer(peer.id)
    go('summary')
    setTab('lab')
  }
  const duel = () => {
    const m = r.mark
    const trace = m?.frame ? { seed: m.seed, inputs: m.trace } : undefined
    compare({ a: r.id, b: peer.id, trace, source: trace ? '分支定格' : undefined })
  }
  const rename = () => {
    if (title.trim())
      patch(x => ({
        ...x,
        versions: x.versions.map(v => (v.id === r.id ? { ...v, title: title.trim() } : v)),
        events: [act('重命名分支', refName(r) + ' · ' + title.trim(), r.id), ...x.events],
      }))
    set(false)
  }
  return (
    <section className="detail-pane quality-panel">
      <div className="detail-head">
        <div>
          <div className="detail-label">
            <Badge tone="purple">{refName(r)}</Badge>
            <span>{r.source}</span>
            <span>·</span>
            <span>{fmtTime(r.created)}</span>
          </div>
          {editing ? (
            <div className="rename-field">
              <input
                className="field-input"
                aria-label="版本名"
                value={title}
                maxLength={32}
                onChange={e => input(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) rename()
                }}
              />
              <IconBtn label="确认版本名" onClick={rename}>
                <Check />
              </IconBtn>
            </div>
          ) : (
            <h2>
              {r.title}
              <IconBtn label="重命名分支" onClick={() => set(true)}>
                <Pencil />
              </IconBtn>
            </h2>
          )}
        </div>
        <div className="row-actions">
          <Btn icon={<Columns2 />} onClick={duel}>
            对比 {refName(peer)}
          </Btn>
          <Btn kind="primary" icon={<Play />} onClick={() => select(r.id, true)}>
            进入创作台
          </Btn>
        </div>
      </div>
      <div className="detail-hero">
        <Picture s={s} images={w.library} width={840} showHud />
        <div>
          <h3>{goal(s)}</h3>
          <p>{r.note}</p>
          <div className="pill-row">
            <Badge>{labels[s.kind]}</Badge>
            <Badge>{s.art ? '自定义远景' : environment(s)}</Badge>
            <Badge>{soundtrack(s)}</Badge>
          </div>
          {p.head === r.id ? (
            <div className="primary-check">
              <CheckCircle2 size={15} />
              当前主版本
            </div>
          ) : (
            <Btn kind="tint" icon={<Flag />} onClick={() => main(r.id)}>
              {r.num < lookup(p, p.head)!.num ? '恢复为主版本' : '设为主版本'}
            </Btn>
          )}
        </div>
      </div>
      <div className="detail-wrap">
        <div className="detail-section">
          <div className="module-title">
            <h3>版本变动</h3>
            {prev && (
              <button className="text-action" onClick={() => jump(prev.id)}>
                来自 {refName(prev)}
                <ArrowUpRight />
              </button>
            )}
          </div>
          {r.by && <p className="quote">{r.by}</p>}
          <div className="pill-row">
            {d.length ? (
              d.map(x => (
                <Badge key={x} tone="purple">
                  {x}
                </Badge>
              ))
            ) : (
              <p className="help">{prev ? '完整复制了父版本规则。' : '项目的第一个版本。'}</p>
            )}
          </div>
          {r.mark && (
            <button className="mark-revisit text-action" disabled={!r.mark.frame} onClick={duel}>
              <MapPin />
              {clock(s, r.mark.frame, true)} · {r.mark.location}
            </button>
          )}
        </div>
        <div className="detail-section">
          <h3>设计依据</h3>
          <p>{r.hypothesis}</p>
          <p className="help">风险 · {r.risk}</p>
          {r.unmet.length > 0 && <p>待设计 · {r.unmet.join('。')}</p>}
        </div>
      </div>
      <div className="detail-section evidence">
        <div className="module-title">
          <h3>试玩证据</h3>
          <button className="text-action accent" onClick={test}>
            到实验室验证
            <ArrowRight />
          </button>
        </div>
        <div className="decision-evidence">
          <div>
            <small>脚本达成率</small>
            <b>{report ? pct(report.rate) : '—'}</b>
            <p>{report ? report.n + ' 局' : '待模拟'}</p>
          </div>
          <div>
            <small>作者结算</small>
            <b>{p.runs.filter(x => x.revision === r.id).length}</b>
            <p>场次</p>
          </div>
          <div>
            <small>对 {refName(peer)} 的偏好票</small>
            <b>
              {feedback.av} / {feedback.valid}
            </b>
            <p>不含退出</p>
          </div>
        </div>
      </div>
    </section>
  )
}
function VersionTree() {
  const { p, w, v } = useStudio()
  const [id, jump] = useState(v.id)
  const list = useMemo(() => family(p), [p.versions])
  const r = lookup(p, id) || v
  return (
    <div className="history-grid">
      <section className="quality-panel lineage">
        <div className="module-title">
          <h3>
            <GitBranch size={16} />
            版本树
          </h3>
          <Badge>{p.versions.length}</Badge>
        </div>
        <div className="branch-tree">
          {list.map(({ v, depth }) => (
            <div
              className={'tree-line depth-' + depth}
              style={{ paddingLeft: Math.min(3, depth) * 15 }}
              key={v.id}
            >
              <button aria-pressed={v.id === r.id} onClick={() => jump(v.id)}>
                <Picture s={v.spec} images={w.library} width={164} />
                <div>
                  <b>{v.title}</b>
                  <span>
                    {refName(v)} {v.parent && ' · ← ' + refName(lookup(p, v.parent)!)}
                    {depth > 3 ? ' · ' + depth + ' 层' : ''}
                  </span>
                </div>
                {v.id === p.head && <Flag size={15} className="accent" fill="currentColor" />}
              </button>
            </div>
          ))}
        </div>
        <p className="help">旗帜代表主版本。切换查看不会改变创作台，旧版随时可以恢复。</p>
      </section>
      <Detail key={r.id} r={r} jump={jump} />
    </div>
  )
}
export function HistoryPage() {
  const { p, open, setTab, go } = useStudio()
  const [tab, set] = useState(0)
  return (
    <main className="page-scroll">
      <div className="lab-content history-content">
        <div className="page-heading">
          <div>
            <h1>版本记录</h1>
            <p>沿着版本树回看每次设计决策、对照结果与保留理由。</p>
          </div>
          <div className="row-actions">
            <Btn icon={<Lightbulb />} onClick={() => open('memory')}>
              经验库
            </Btn>
            <Btn icon={<History />} onClick={() => open('history')}>
              创作记录
            </Btn>
          </div>
        </div>
        <div className="lab-navbar">
          <nav className="lab-tabs" aria-label="版本记录视图">
            <button aria-pressed={!tab} onClick={() => set(0)}>
              <GitFork />
              版本脉络
            </button>
            <button aria-pressed={!!tab} onClick={() => set(1)}>
              <Repeat2 />
              优化实验 <Badge>{p.experiments.length}</Badge>
            </button>
          </nav>
        </div>
        {!tab ? (
          <VersionTree />
        ) : p.experiments.length ? (
          <div className="experiment-list">
            {p.experiments.map((e, i) => (
              <ExperimentCard key={e.id} e={e} compact={i > 0} />
            ))}
          </div>
        ) : (
          <div className="empty-page quality-panel">
            <Repeat2 />
            <h2>还没有优化实验</h2>
            <p>为当前版本选一个目标，比较规则改动前后的模拟结果。</p>
            <Btn
              kind="primary"
              onClick={() => {
                go('evolve')
                setTab('lab')
              }}
            >
              去实验室
              <ArrowRight />
            </Btn>
          </div>
        )}
      </div>
    </main>
  )
}
