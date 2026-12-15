import { useState } from 'react'
import {
  Repeat2,
  Columns2,
  Users,
  ChevronsRight,
  ShieldCheck,
  Activity,
  Flag,
  ArrowRight,
  GitCompare,
  Pause,
  Play,
  RotateCcw,
  ChevronRight,
  CheckCircle2,
  LoaderCircle,
  Settings2,
} from 'lucide-react'
import { evidenceScene } from '../core/footage.ts'
import { Evidence } from './Pipeline.tsx'
import { ExperimentCard } from './Evolution.tsx'
import { questionFor } from '../core/choice.ts'
import { pitch } from '../core/branches.ts'
import { goals, pct, type Goal } from '../core/evaluate.ts'
import { refName, lookup } from '../core/project.ts'
import { configureAuto, restoreAuto, defaults, ticket, type Config } from '../core/autopilot.ts'
import { diff, lockNames } from '../core/spec.ts'
import { useStudio } from '../studio.tsx'
import { Btn, Modal, Badge, Note, Switch, fmtTime } from './ui.tsx'

const goalText = {
  balance: '目标达成率 72%，兼顾进度与失误。',
  master: '目标达成率 53%，保留可复现的通关路线。',
  ease: '目标达成率至少 94%，控制平均失误。',
  depth: '增加两种策略各有优势的场景，保留多种通关方式。',
}
function useStatus() {
  const { p, job } = useStudio()
  const a = p.auto,
    r = a?.last
  const enabled = !!a?.enabled,
    work = !!ticket(p),
    pending = enabled && work
  const entry = lookup(p, p.head)!
  return {
    entry,
    a,
    r,
    enabled,
    pending,
    label: pending
      ? job?.status === 'failed'
        ? '状态异常'
        : '优化中'
      : enabled
        ? '等待新反馈'
        : r
          ? '已暂停'
          : '已关闭',
  }
}
export function AutoButton() {
  const { open } = useStudio(),
    { enabled, pending, label } = useStatus()
  return (
    <button
      type="button"
      className={'auto-key' + (enabled ? ' enabled' : '')}
      onClick={() => open('auto')}
      title={'全自动 RSI · ' + label}
      aria-label="全自动 RSI"
      aria-pressed={enabled}
    >
      {pending ? <LoaderCircle className="spin" /> : <Repeat2 />}
      <span>{pending ? '优化中' : enabled ? '自动中' : '全自动'}</span>
      {enabled && <i />}
    </button>
  )
}
export function AutoStrip() {
  const { open, p, job, patch, compare, busy, draft, go, blind, boot } = useStudio()
  const { entry, enabled, pending, label, r } = useStatus()
  const goal = defaults(p).goal
  const reports = p.experiments.filter(e => e.auto)
  const [selected, set] = useState('')
  const report = reports.find(x => x.id === selected) || reports[0]
  const base = report && lookup(p, report.startId)
  const end = report?.revision ? lookup(p, report.revision) : undefined
  const h = report?.holdout,
    second = report?.auto?.second
  const left = h?.base.choices,
    right = h?.final.choices
  const count = report?.rounds.reduce((n, row) => n + row.examined, 0) || 0
  const accepted = report?.verdict === 'accepted'
  const canRestore = !!r && r.mode === 'adopted' && r.target === p.head && end?.id === r.target
  const blocked = !!busy || !!draft
  const n = defaults(p).rounds
  const pctDone = pending && job ? Math.min(97, Math.round((100 * job.index) / Math.max(1, job.total))) : 0
  const stage = report?.rounds.filter(x => x.adopted).length || 0
  const question = base && questionFor(base.spec)
  return (
    <div className="rsi-console">
      <section className="autopilot-desk">
        <div className="cycle-title">
          <div>
            <h2>
              <Repeat2 />
              全自动 RSI <Badge tone={enabled ? 'purple' : 'grey'}>{label}</Badge>
            </h2>
            <p>
              主版本 {refName(entry)} · {pitch(entry.spec).title}　 /　{goals[goal]} · {goalText[goal]}
            </p>
          </div>
          <div className="auto-tools">
            <Btn icon={<Settings2 />} onClick={() => open('auto')}>
              优化设置
            </Btn>
            <Btn
              kind={enabled ? 'tint' : 'primary'}
              disabled={!enabled && blocked}
              icon={enabled ? <Pause /> : <Play />}
              onClick={() => {
                set('')
                patch(x => configureAuto(x, !enabled))
              }}
            >
              {enabled ? '暂停自动优化' : r ? '继续自动优化' : '启动全自动'}
            </Btn>
          </div>
        </div>
        {pending && (
          <div className="auto-progress" role="status">
            <b>{job?.detail || '等待工作区保存'}</b>
            <div>
              <i style={{ width: Math.max(4, pctDone) + '%' }} />
            </div>
          </div>
        )}
        {r && !pending && ['error', 'rollback', 'restored'].includes(r.mode) && (
          <Note warn={r.mode === 'error'}>{r.message}</Note>
        )}
        <div className="cycle-track">
          <div>
            <Activity />
            <b>提出改动</b>
            <span>每轮最多 9 个候选 · {n} 轮以内</span>
          </div>
          <ChevronsRight />
          <div>
            <Columns2 />
            <b>平行试玩</b>
            <span>10 个场景初筛 · 20 个场景验证</span>
          </div>
          <ChevronsRight />
          <div>
            <ShieldCheck />
            <b>双重复验</b>
            <span>两组新场景 · 检查真人回放</span>
          </div>
          <ChevronsRight />
          <div>
            <Flag />
            <b>采纳或保留</b>
            <span>收到新反馈后自动重测</span>
          </div>
        </div>
        <p className="cycle-help">
          {boot.mode === 'SQLite'
            ? '本机服务运行时，关闭网页后仍可完成本批。'
            : '此版本由网页计算，关闭暂停，重新打开继续。'}
          {defaults(p).continuous ? '每批最多 3 组。' : '每批 1 组。'}
          {enabled ? '主版本、锁定项或真人数据发生变化会触发下一批。' : '启动后立即优化，支持随时暂停。'}
          不调用付费模型，不自动发布。
        </p>
      </section>
      {report && base ? (
        <section className="cycle-results">
          <div className="cycle-title">
            <div>
              <h2>
                {refName(base)}{' '}
                {end ? (
                  <>
                    <ArrowRight />
                    {refName(end)}
                  </>
                ) : (
                  ' · 保留原版'
                )}
                <Badge tone={accepted ? 'green' : 'grey'}>{accepted ? '当批已采纳' : '当批未替换'}</Badge>
              </h2>
              <p>
                {goals[report.goal]} · {count} 个候选 · {report.rounds.length} 轮筛选 · {stage} 轮通过 · 检查{' '}
                {report.auto!.traces} 段真人操作
              </p>
            </div>
            {reports.length > 1 ? (
              <select aria-label="自动优化批次" value={report.id} onChange={e => set(e.target.value)}>
                {reports.map((x, i) => (
                  <option key={x.id} value={x.id}>
                    {i === 0 ? '最近 · ' : ''}
                    {refName(lookup(p, x.startId)!)} · {fmtTime(x.at)}
                  </option>
                ))}
              </select>
            ) : (
              <small>
                {p.production?.sample ? '示例记录 · ' : ''}
                {fmtTime(report.at)}
              </small>
            )}
          </div>
          <div className="cycle-data">
            <div className="cycle-measure">
              <h3>独立复验 · 目标分</h3>
              <Evidence record={report} />
              <p>{report.auto!.message}</p>
              {!second && <small>前置条件未通过，未进入第二组复验。</small>}
            </div>
            <div className="cycle-outcome">
              <h3>{diff(base.spec, report.winner).join('　·　') || '本批没有通过筛选的改动'}</h3>
              {h && report.goal === 'depth' && left && right ? (
                <p>
                  第一组复验中，「{question!.a}」占优的场景从 {left.first} 个变为 {right.first} 个， 「
                  {question!.b}」从 {left.second} 个变为 {right.second} 个。
                  {left.tie + right.tie + left.invalid + right.invalid > 0 ? '未到达与平局另计。' : ''}
                </p>
              ) : h ? (
                <p>
                  第一组达成率 {pct(h.base.rate)} → {pct(h.final.rate)}，平均进度 {pct(h.base.progress)} →{' '}
                  {pct(h.final.progress)}。
                </p>
              ) : null}
              <small>评分反映模拟目标。哪版更想再玩一次，交给真人盲测。</small>
            </div>
          </div>
          <div className="cycle-actions">
            {end && (
              <Btn kind="tint" icon={<Columns2 />} onClick={() => compare(evidenceScene(p, report))}>
                回看首次分歧
              </Btn>
            )}
            {end ? (
              <Btn icon={<Users />} onClick={() => blind(base.id, end.id)}>
                盲测这两版
              </Btn>
            ) : (
              <Btn icon={<Users />} onClick={() => go('players')}>
                查看真人反馈
              </Btn>
            )}
            {canRestore && (
              <button
                className="text-action"
                disabled={blocked || pending}
                onClick={() => patch(restoreAuto)}
              >
                <RotateCcw />
                撤回并暂停
              </button>
            )}
          </div>
          <details className="round-details" key={report.id}>
            <summary>查看每轮保留的提案与复验明细</summary>
            <ExperimentCard e={report} />
          </details>
        </section>
      ) : (
        !pending && (
          <section className="cycle-first">
            <h3>本轮从 {refName(entry)} 开始</h3>
            <p>
              {p.production ? '已完成 ' + p.production.tested + ' 局初筛。' : '保留当前项目和已有分支。'}
              通过复验的版本会成为新主版本，可在这里回放分歧和撤回。
              {p.locks.length ? '已锁定 ' + p.locks.map(x => lockNames[x]).join('、') + '。' : ''}
            </p>
            <button className="text-action accent" onClick={() => open('production')}>
              查看现有版本与试玩依据
              <ChevronRight />
            </button>
          </section>
        )
      )}
    </div>
  )
}
export function AutoDialog() {
  const { open, p, patch, boot, job, compare, setTab, select, go, draft, busy } = useStudio()
  const { label, enabled, entry, a, pending, r } = useStatus()
  const [cfg, set] = useState<Config>(defaults(p))
  const update = (v: Partial<Config>) => set(prev => ({ ...prev, ...v }))
  const current = defaults(p),
    dirty =
      cfg.goal !== current.goal ||
      cfg.rounds !== current.rounds ||
      cfg.scope !== current.scope ||
      cfg.continuous !== current.continuous
  const start = () => patch(x => configureAuto(x, true, cfg))
  const stop = () => patch(x => configureAuto(x, false))
  const report = p.experiments.find(x => x.auto && x.startId === r?.entry && x.at <= r.at)
  const back = r && lookup(p, r.entry)
  const canRestore = r?.mode === 'adopted' && p.head === r.target
  const here = back && r?.mode === 'adopted' ? lookup(p, r.target) : undefined
  const expanded = back && here ? diff(back.spec, here.spec) : []
  const percent = pending && job ? Math.min(96, Math.round((100 * job.index) / job.total)) : 0
  return (
    <Modal
      title="全自动 RSI"
      icon={<Repeat2 />}
      width={566}
      dismiss={() => open()}
      footer={
        <>
          {enabled && (
            <Btn onClick={stop} icon={<Pause />}>
              暂停自动优化
            </Btn>
          )}
          {!enabled || dirty ? (
            <Btn kind="primary" icon={<Play />} onClick={start} disabled={!!busy || !!draft}>
              {enabled ? '应用并重新优化' : '开启全自动'}
            </Btn>
          ) : (
            <Btn kind="primary" onClick={() => open()}>
              完成
            </Btn>
          )}
        </>
      }
    >
      <div className="automatic">
        <div className="auto-heading">
          <b>
            {p.name} · 主版本 {refName(entry)}
          </b>
          <Badge tone={enabled ? 'purple' : 'grey'}>{label}</Badge>
        </div>
        <p className="help">
          开启后立即运行。更新主版本、完成真人试玩、收到盲测反馈或修改锁定项时会自动开始下一批。没有稳定提升时保留原版。
        </p>
        {pending && (
          <div className="auto-progress" role="status">
            <b>{job?.detail || '等待工作区保存'}</b>
            <div>
              <i style={{ width: Math.max(5, percent) + '%' }} />
            </div>
          </div>
        )}
        {r && !pending && (
          <div className="auto-receipt">
            <div className="auto-heading">
              <b>
                <CheckCircle2 size={15} /> 第 {a?.cycles} 批 ·{' '}
                {r.mode === 'adopted'
                  ? '已采纳'
                  : r.mode === 'kept'
                    ? '未改动'
                    : r.mode === 'error'
                      ? '已中止'
                      : '已回退'}
              </b>
              {report && (
                <button
                  className="text-action accent"
                  disabled={!!busy || !!draft}
                  onClick={() => {
                    open()
                    select(report.revision || report.startId)
                    setTab('lab')
                    go('evolve')
                  }}
                >
                  实验详情
                  <ChevronRight size={14} />
                </button>
              )}
            </div>
            <p>{r.message}</p>
            {expanded.length > 0 && <p>{expanded.join(' · ')}</p>}
            <small>
              测试 {r.examined} 个候选　参考 {r.traces} 段操作、{r.feedback} 场盲测
            </small>
            <div className="auto-tools">
              {here && back && (
                <Btn
                  kind="ghost"
                  className="slim"
                  icon={<GitCompare />}
                  onClick={() =>
                    compare(report?.revision ? evidenceScene(p, report) : { a: back.id, b: here.id })
                  }
                >
                  同屏对比
                </Btn>
              )}
              {canRestore && (
                <Btn
                  icon={<RotateCcw />}
                  className="slim"
                  disabled={!!busy || !!draft}
                  onClick={() => patch(restoreAuto)}
                >
                  撤回并暂停
                </Btn>
              )}
              {enabled && !dirty && (
                <Btn className="slim" disabled={!!busy || !!draft} onClick={start}>
                  换场景再验
                </Btn>
              )}
            </div>
          </div>
        )}
        <h4>优先目标</h4>
        <div className="goal-picks">
          {(Object.keys(goals) as Goal[]).map(k => (
            <button key={k} aria-pressed={cfg.goal === k} onClick={() => update({ goal: k })}>
              {goals[k]}
            </button>
          ))}
        </div>
        <p className="help">
          {goalText[cfg.goal]}
          {cfg.goal === 'depth' && entry.spec.kind === 'space'
            ? '每组复验中，平均每局受损次数增加超过 0.10 就不采纳。'
            : ''}
          脚本分数只反映这个目标。
        </p>
        <div className="auto-field">
          <b>改动范围</b>
          <div className="segment">
            <button aria-pressed={cfg.scope === 'full'} onClick={() => update({ scope: 'full' })}>
              玩法、数值与关卡
            </button>
            <button aria-pressed={cfg.scope === 'tuning'} onClick={() => update({ scope: 'tuning' })}>
              仅调数值
            </button>
          </div>
        </div>
        <div className="auto-field">
          <b>每组轮次上限</b>
          <div className="segment">
            {[1, 2, 3, 4].map(n => (
              <button key={n} aria-pressed={n === cfg.rounds} onClick={() => update({ rounds: n })}>
                {n}
              </button>
            ))}
          </div>
        </div>
        <div className="auto-field">
          <b>连续探索</b>
          <Switch label="连续探索" on={!!cfg.continuous} toggle={continuous => update({ continuous })} />
        </div>
        <p className="help">
          {cfg.continuous
            ? '每批自动更换地图，最多探索 3 组。连续 2 组没有改善时提前停止。'
            : '每批只探索 1 组地图。'}
          完成后等待新数据，自动开始下一批。
        </p>
        {p.locks.length > 0 && <p className="help">始终锁定 {p.locks.map(x => lockNames[x]).join('、')}</p>}
        <details>
          <summary>自动采纳与回退条件</summary>
          <p>
            每轮最多试 9 个候选，依次用 10 张地图筛选、20 张地图复验。只有两组各 20
            张未参与筛选的地图都提高目标分，且通过达成率、进度和当前地图通关检查，才会创建分支并自动设为主版本。
          </p>
          <p>
            回放最近 6 段未接管的作者操作，原先的胜局不能变成失败。与上一版至少有 5 次明确盲选，且至少 75%
            更偏好上一版时，自动回退并排除该候选。盲测按场次统计。
          </p>
        </details>
        <p className="help">
          {boot.mode === 'SQLite'
            ? '由本机服务执行，关闭网页后仍可完成。'
            : '由当前网页执行，关闭页面后暂停，重新打开可继续。'}
          只在本地演算，不调用付费模型，不自动发布。
        </p>
        {entry.id !== p.active && <Note>当前预览与主版本不同。本次只优化主版本 {refName(entry)}。</Note>}
        {draft && <Note>当前有未保存的设计，请先保存或放弃预览。</Note>}
      </div>
    </Modal>
  )
}
