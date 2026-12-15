import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  Activity,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  GitCompareArrows,
  Maximize2,
  Play,
  Pause,
  Repeat2,
  RotateCcw,
  Scale,
  Undo2,
} from 'lucide-react'
import { Btn, IconBtn } from '../components/ui.tsx'
import { useLine } from './context.tsx'
import { type LabState } from './Lab.tsx'
import { type Review, type Lever, aims, levers, diffText } from '../bell/review.ts'
import { changes, names, signature } from '../bell/rules.ts'
import {
  begin,
  halt,
  setMode,
  resume,
  reviewReady,
  directorGate,
  nextNode,
  nodeTitle,
  editBook,
  trialRun,
} from './flow.ts'
import {
  proposalName,
  letters,
  conclusion,
  reason,
  evidence,
  batchStory,
  gain,
  rejectedShortcut,
} from './lens.ts'

function EvidenceRows({ lab, r }: { lab: LabState; r: Review }) {
  const { b } = useLine()
  const { entry, index, spec, preview } = lab
  const editing = lab.editing && (!lab.archived || index !== lab.current)
  const unavailable = !lab.playable
  const note = editing ? diffText(lab.archived ? r.candidates[lab.current].spec : b.draft, spec) : ''
  const [tab, view] = useState<'score' | 'train' | 'pass' | 'switch'>('score')
  const clue = evidence(r, editing ? index : undefined)
  const shortcut = editing ? undefined : rejectedShortcut(r)
  const active =
    tab === 'train' ? '初筛分' : tab === 'score' ? '目标分' : tab === 'pass' ? '通关率' : '换招次数'
  return (
    <div className="lc-audit">
      <div className="lc-ranking" aria-label={tab === 'train' ? active : '独立复验' + active}>
        <div className="lc-legend">
          <span>{tab === 'train' ? '同组初筛' : '独立复验'}</span>
          <select
            className="lc-control"
            aria-label="画布复验指标"
            value={tab}
            onChange={e => view(e.currentTarget.value as typeof tab)}
          >
            <option value="score">目标分</option>
            <option value="train">初筛分</option>
            <option value="pass">通关率</option>
            <option value="switch">换招次数</option>
          </select>
        </div>
        {r.candidates.map((c, i) => {
          const n = proposalName(r, c, i),
            val =
              tab === 'train'
                ? c.train.score
                : tab === 'score'
                  ? c.hold.score
                  : tab === 'pass'
                    ? c.hold.rate
                    : c.hold.changes
          const percent = tab === 'switch' ? val * 5 : val
          const main = !unavailable && lab.current === i
          return (
            <button
              key={i}
              data-candidate={letters[i]}
              aria-label={'预览 ' + letters[i] + ' 案 · ' + n + ' · ' + active + ' ' + val}
              aria-pressed={!unavailable && index === i}
              disabled={!!b.job || !!b.paused || unavailable}
              className={'lc-option' + (main ? ' is-main' : '')}
              title={unavailable ? '原规则已变动，请对当前版重新复验' : c.note}
              onClick={() => preview(c.spec)}
            >
              <span className="lc-letter">{letters[i]}</span>
              <span className="lc-cname">{n}</span>
              <i>
                <i style={{ width: Math.min(100, Math.max(0, percent)) + '%' }} />
              </i>
              <b>{tab === 'pass' ? val + '%' : val.toFixed(1)}</b>
              {main ? <CircleCheck /> : <ChevronRight />}
            </button>
          )
        })}
      </div>
      <div className="lc-explain">
        <div className="lc-verdict">
          <button
            type="button"
            className="lc-how"
            title="查看本轮选版依据"
            aria-haspopup="dialog"
            onClick={lab.explain}
          >
            <b>
              {unavailable
                ? '上次复验 · 当前设计已变更'
                : editing
                  ? lab.name + ' · ' + (entry ? proposalName(r, entry, index) : '未复验')
                  : conclusion(r)}
            </b>
            <CircleHelp aria-label="查看本轮选版依据" />
          </button>
          {lab.playable && r.candidates.length > 1 && (!editing || entry) && (
            <button className="lc-evidence" onClick={() => lab.dispatch({ kind: 'compare', key: clue.key })}>
              {clue.label}
              <ArrowUpRight />
            </button>
          )}
        </div>
        <p title={editing ? note : r.reason}>
          {unavailable
            ? '完成合成后可以对新规则重新复验。'
            : editing
              ? note +
                (lab.clash && !lab.archived
                  ? '。' + names[lab.clash.key] + '已锁定。'
                  : entry?.gates.length
                    ? '。' + entry.gates[0] + '。'
                    : '。')
              : reason(r)}
        </p>
        {lab.zoom && !unavailable && (
          <small>
            {!editing && batchStory(b.reviews, r).stable && r === b.reviews[0]
              ? '连续两轮没有方案达标，本批已停止。'
              : shortcut
                ? shortcut.label +
                  ' · 常规通过 ' +
                  r.candidates[0].hold.completed +
                  ' → ' +
                  r.candidates[r.pick].hold.completed +
                  ' / ' +
                  r.candidates[0].hold.samples
                : entry
                  ? entry.hold.completed +
                    '/' +
                    entry.hold.samples +
                    ' 局常规通过 · ' +
                    (entry.forks
                      ? entry.forks.trade + '/' + entry.forks.paired + ' 处有取舍'
                      : entry.hold.risk)
                  : '只测试这次修改和当前设计。'}
          </small>
        )}
      </div>
    </div>
  )
}

function Pulse() {
  const { b, live } = useLine(),
    batch = live?.batch
  const running = !!b.job
  const n = batch?.rows.reduce((v, row) => v + (row.trained || 0), 0) ?? 0
  const ordinal = batch?.rows.filter(r => r.score !== undefined).length
  return (
    <div className="lc-audit lc-pulse">
      <div className="lc-ranking">
        {batch ? (
          batch.rows.map((row, i) => (
            <div className={'lc-option ' + (ordinal === i ? ' working' : '')} key={i}>
              <span className="lc-letter">{letters[i]}</span>
              <span className="lc-cname">{row.label}</span>
              <i>
                <i style={{ width: (row.score ?? 0) + '%' }} />
              </i>
              <b>{row.score?.toFixed(1) ?? (ordinal === i ? '检验中' : '等待')}</b>
              {row.score !== undefined ? <CircleCheck /> : <i />}
            </div>
          ))
        ) : (
          <div className="lc-empty-results">
            <Activity />
            <span>{running ? '读取规则与构建记录' : '已暂停 · 保留已保存版本'}</span>
          </div>
        )}
      </div>
      <div className="lc-explain" role="status">
        <b>
          {running
            ? batch
              ? '第 ' + live!.round + ' / ' + live!.total + ' 轮 · ' + n + ' / ' + batch.target + ' 局'
              : '制作中'
            : '本批已暂停'}
        </b>
        <p>
          {running
            ? batch?.stage === 'accepted'
              ? '通过复验，正在回写玩法设计。' + batch.reason
              : batch?.reason || live?.step || '正在准备本次任务。'
            : '继续时从最近一次保存的设计重新计算。'}
        </p>
      </div>
    </div>
  )
}

function RoundTrail({ lab }: { lab: LabState }) {
  const { b } = useLine()
  if (!lab.review) return null
  const { batch, summary, wins, tests } = batchStory(b.reviews, lab.review)
  if (batch.length < 2) return null
  return (
    <div className="lc-batch" role="group" title={summary} aria-label={summary}>
      <span>
        {tests} 局 · 采用 {wins.length} 次
      </span>
      {batch.map(r => {
        const accepted = r.applied && r.selectedBy === '自动优化'
        const text =
          '第 ' + r.cycle + ' 轮 · ' + (accepted ? '自动采用，复验提高 ' + gain(r) + ' 分' : '保留对照')
        return (
          <button
            type="button"
            key={r.cycle}
            aria-pressed={lab.review?.cycle === r.cycle}
            title={text}
            aria-label={text}
            className={accepted ? 'lc-adopted' : ''}
            onClick={() => lab.pickReview(r.cycle)}
          >
            {r.cycle}
            {accepted && <CircleCheck />}
          </button>
        )
      })}
    </div>
  )
}
function Next({ lab }: { lab: LabState }) {
  const { b, edit, step, inspect } = useLine()
  const [lever, setLever] = useState<Lever>(b.reviews.length ? 'adaptive' : 'mechanic')
  const [amount, set] = useState(b.mode === 'auto' ? b.rounds : 0)
  useEffect(() => set(b.mode === 'auto' ? b.rounds : 0), [b.mode, b.rounds])
  const ready = reviewReady(b)
  const pending = directorGate(b)
  const start = () => {
    if (amount === 0) {
      edit(p => begin(p, 'review', lever))
    } else {
      edit(p => begin({ ...setMode(p, 'auto'), rounds: amount }, 'review', lever))
    }
  }
  if (b.job || b.paused)
    return (
      <div className="lc-bottom-row">
        <span>{b.job ? '本批完成后写入结果' : '暂停期间不写入结果'}</span>
        {b.job ? (
          <Btn icon={<Pause />} onClick={() => edit(halt)}>
            暂停进化
          </Btn>
        ) : (
          <Btn icon={<Play />} kind="tint" onClick={() => edit(resume)}>
            继续进化
          </Btn>
        )}
      </div>
    )
  if (lab.archived)
    return (
      <div className="lc-bottom-row lc-archive">
        <RoundTrail lab={lab} />
        <span>回看第 {lab.review?.cycle} 轮 · 只读</span>
        <Btn kind="tint" onClick={lab.reset} icon={<Undo2 />}>
          返回{lab.origin}
        </Btn>
      </div>
    )
  if (lab.editing) {
    const alt = changes(b.draft, lab.spec)
    const write =
      !lab.auto &&
      !lab.clash &&
      alt.every(c => c.key === 'voice' || b.mode === 'pro') &&
      alt.every(c => c.key !== 'notes' && c.key !== 'layout')
    return (
      <div className="lc-bottom-row lc-vote">
        <button className="lc-clear" onClick={lab.reset}>
          <Undo2 />
          取消预览
        </button>
        <span>
          {lab.clash
            ? '已锁定' + names[lab.clash.key]
            : lab.auto
              ? '全自动模式只读预览'
              : lab.available
                ? '确认后存为新版本'
                : '当前版保持不变'}
        </span>
        {write && !ready && (
          <Btn
            kind="tint"
            onClick={() => {
              edit(p => editBook(p, { draft: lab.spec }, 'loop'))
              lab.reset()
            }}
          >
            写入草稿
          </Btn>
        )}
        {lab.canTest && (
          <Btn
            kind={lab.available ? 'normal' : 'tint'}
            icon={<GitCompareArrows />}
            onClick={() => edit(p => trialRun(p, lab.spec))}
          >
            对测这次修改
          </Btn>
        )}
        {lab.available && (
          <Btn icon={<CircleCheck />} kind="tint" onClick={lab.ask}>
            采用 {letters[lab.index]} 案
          </Btn>
        )}
      </div>
    )
  }
  if (!ready) {
    const node = pending ?? nextNode(b)
    return (
      <div className="lc-bottom-row">
        <span>完成合成后即可复验</span>
        <Btn kind="tint" onClick={() => (pending ? inspect(pending) : step())} icon={<ChevronRight />}>
          {pending ? '审核' + nodeTitle[node] : b.mode === 'pro' ? '构建' + nodeTitle[node] : '继续制作'}
        </Btn>
      </div>
    )
  }
  return (
    <div className="lc-bottom-row">
      {lab.review && batchStory(b.reviews, lab.review).batch.length > 1 && (amount === 0 || lab.auto) ? (
        <RoundTrail lab={lab} />
      ) : (
        <span className="lc-next-title">
          {amount > 0 ? (lab.auto ? '达标自动采用' : '切换至全自动，达标自动采用') : '下一轮由你选版'}
        </span>
      )}
      <select
        className="lc-control"
        aria-label="画布优化方向"
        value={lever}
        onChange={e => setLever(e.currentTarget.value as Lever)}
      >
        {Object.entries(levers).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
      <select
        className="lc-control"
        aria-label="画布进化方式"
        value={amount}
        onChange={e => set(+e.currentTarget.value)}
      >
        {!lab.auto && <option value={0}>手动选版</option>}
        {[1, 2, 3, 4, 5].map(n => (
          <option key={n} value={n}>
            全自动 · {n} 轮
          </option>
        ))}
      </select>
      <Btn icon={<Repeat2 />} kind="tint" onClick={start}>
        {amount ? (lab.auto ? '自动进化' : '切换并运行') : '复验一轮'}
      </Btn>
    </div>
  )
}

export function Evolution({ lab }: { lab: LabState }) {
  const { b, live, see, selected, inspect } = useLine()
  const { review: r, zoom, focus } = lab
  const occupied = b.job || b.paused
  const personal = b.sessions.filter(
    x => !x.assisted && signature(x.spec) === signature(b.draft) && x.frames >= 120,
  )
  return (
    <>
      <div className="fl-node-top lc-title">
        <Repeat2 />
        <b>自动进化</b>
        <em>RSI</em>
        {occupied ? (
          <small>{b.paused ? '已暂停' : (live?.tests || 0) + ' 局已完成'}</small>
        ) : r ? (
          <>
            {b.reviews.length > 1 ? (
              <select
                className="lc-control"
                aria-label="画布复验轮次"
                value={r.cycle}
                onChange={e => lab.pickReview(+e.currentTarget.value)}
              >
                {b.reviews.map(x => (
                  <option key={x.cycle} value={x.cycle}>
                    第 {x.cycle} 轮
                  </option>
                ))}
              </select>
            ) : (
              <small>第 {r.cycle} 轮</small>
            )}
            <small>· {r.tests} 局脚本</small>
          </>
        ) : (
          <small>待复验</small>
        )}
        <span className="fl-flex" />
        <small className="lc-goal">
          <Scale />
          {aims[r && !occupied ? r.goal : b.goal]}
        </small>
        {personal.length > 0 && !lab.archived && (
          <small className="lc-goal">· {personal.length} 段手动局</small>
        )}
        {zoom ? (
          <IconBtn label="展开复验记录" onClick={() => (r ? see(r, true) : inspect('test'))}>
            <ArrowUpRight />
          </IconBtn>
        ) : (
          <IconBtn
            label="放大自动进化"
            onClick={() => {
              if (selected) inspect()
              focus(true)
            }}
          >
            <Maximize2 />
          </IconBtn>
        )}
      </div>
      {occupied ? (
        <Pulse />
      ) : r ? (
        <EvidenceRows lab={lab} r={r} />
      ) : (
        <div className="lc-empty-results">
          <RotateCcw />
          <div>
            <b>{lab.editing ? '正在预览 · 尚未复验' : b.error ? '等待修正关卡' : '先验证两条可玩路线'}</b>
            <p>{b.error || '同一批脚本比较规则，再换一批种子复验。'}</p>
          </div>
        </div>
      )}
      <Next lab={lab} />
    </>
  )
}
