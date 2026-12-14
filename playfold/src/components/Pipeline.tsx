import { useMemo, useState } from 'react'
import {
  Sparkles,
  Workflow,
  PenTool,
  Columns2,
  Repeat2,
  ArrowUpRight,
  ChevronRight,
  Check,
  Cpu,
  Pause,
  Play,
  Download,
  Activity,
  GitFork,
  LoaderCircle,
  Orbit,
  Users,
  SlidersHorizontal,
} from 'lucide-react'
import { useStudio } from '../studio.tsx'
import { Btn, Modal, Note, message } from './ui.tsx'
import { witness } from '../core/route.ts'
import { pitch } from '../core/branches.ts'
import { diverge, axes, type Axis } from '../core/production.ts'
import { lookup, refName, shortName, type ExperimentLog, type Revision } from '../core/project.ts'
import { pct, goals, utility } from '../core/evaluate.ts'
import { diff, labels, styleOf, goal, lockNames, effects } from '../core/spec.ts'
import { configureAuto, ticket } from '../core/autopilot.ts'
import { deliver } from '../delivery.ts'
import { SceneStill } from './Workbench.tsx'
import { cast, evidenceScene } from '../core/footage.ts'
import { clock } from '../core/replay.ts'

export function Evidence({ record, compact = false }: { record: ExperimentLog; compact?: boolean }) {
  const a = record.holdout,
    b = record.auto?.second
  if (!a) return null
  return (
    <div className={'proof-bars' + (compact ? ' compact' : '')}>
      {[a, b].map((r, i) => {
        if (!r) return null
        const start = utility(r.base, record.goal),
          end = utility(r.final, record.goal)
        return (
          <div key={i} className="proof-row" title={r.base.n + ' 局脚本对照，起始地图 ' + r.base.offset}>
            <span>复验 {i + 1}</span>
            <div className="proof-scale">
              <i style={{ width: start + '%' }} />
              <b style={{ width: end + '%' }} />
            </div>
            <span>
              {start} → <strong>{end}</strong>
            </span>
          </div>
        )
      })}
    </div>
  )
}
const verdict = {
  adopted: '已采纳',
  kept: '保留原版',
  rollback: '已回退',
  error: '已停止',
  restored: '已撤回',
}
export function Pipeline() {
  const ui = useStudio(),
    { p, w, s, job, open, patch, toast, setPanel, busy, select } = ui
  const a = p.auto,
    top = lookup(p, p.head)!,
    r = a?.last,
    pending = !!ticket(p)
  const made = p.production
  const [saving, save] = useState(false)
  const record = p.experiments.find(x => x.auto)
  const approved = record?.verdict === 'accepted' && record.revision === p.head
  const proof = useMemo(() => witness(top.spec).proof, [top])
  const shipped = !!proof && !pending
  const current = made?.options.map(o => lookup(p, o.id)!) ?? p.versions.slice(0, 3)
  const testCount = current.reduce((sum, x) => sum + (p.lab[x.id]?.n || 0), 0)
  const download = async () => {
    save(true)
    try {
      await deliver('game', p, top, w.library)
      toast('已导出主版本 ' + refName(top) + ' 的独立游戏')
    } catch (e) {
      toast(message(e))
    } finally {
      save(false)
    }
  }
  const state = pending
    ? job?.status === 'failed'
      ? '等待重连'
      : '自动优化中'
    : a?.enabled
      ? '等待反馈'
      : made?.sample
        ? '制作示例'
        : made?.automated
          ? !a
            ? '等待调整'
            : '自动已暂停'
          : '手动制作'
  const progress = pending
    ? Math.min(99, Math.floor(((job?.index || 0) / Math.max(1, job?.total || 1)) * 100))
    : 100
  const score = record?.goal || a?.goal || p.priority || 'balance'
  return (
    <>
      <div className="pipeline">
        <div className="flow-top">
          <h2>AI 全流程制作</h2>
          <button className="fl-graph-link" type="button" onClick={() => ui.diagram(true)}>
            <Workflow />
            连线画布
          </button>
          <button
            type="button"
            className={'flow-status' + (a?.enabled ? ' active' : '')}
            onClick={() => open('auto')}
          >
            <i />
            {state}
          </button>
        </div>
        <button className="brief-read" onClick={() => open('info')} title="查看制作人简报">
          <span>{p.brief}</span>
        </button>
        <div className="flow-track">
          <button className="flow-step" onClick={() => setPanel('producer')}>
            <i>
              <Sparkles />
            </i>
            <div>
              <strong>AI 制作人</strong>
              <span>
                {labels[s.kind]} · {styleOf(s.kind)}
              </span>
            </div>
            <ChevronRight />
          </button>
          <button className="flow-step" onClick={() => setPanel('design')}>
            <i>
              <PenTool />
            </i>
            <div>
              <strong>AI 游戏设计师</strong>
              <span>{p.controlled ? '单变量对照' : current.map(x => pitch(x.spec).verb).join(' / ')}</span>
            </div>
            <ChevronRight />
          </button>
          <button className="flow-step" onClick={() => open('production')}>
            <i>
              <Columns2 />
            </i>
            <div>
              <strong>平行试玩</strong>
              <span>
                {made
                  ? made.tested +
                    ' 局模拟 · ' +
                    (made.automated && !made.options.find(o => o.id === made.selected)?.reason
                      ? '选中 '
                      : '初稿 ') +
                    refName(lookup(p, made.selected)!)
                  : testCount
                    ? testCount + ' 局脚本模拟'
                    : '并排观察 · 同步接管'}
              </span>
            </div>
            <ChevronRight />
          </button>
          <button className={'flow-step rsi-step' + (pending ? ' working' : '')} onClick={() => open('auto')}>
            <i>{pending ? <LoaderCircle className="spin" /> : <Repeat2 />}</i>
            <div>
              <strong>RSI 自动优化</strong>
              <span>
                {pending
                  ? goals[a!.goal] + ' · ' + refName(top)
                  : r
                    ? '筛选 ' + r.examined + ' 个候选 · ' + verdict[r.mode]
                    : '自动试跑、复验、采纳与回退'}
              </span>
            </div>
            {r?.mode === 'adopted' && approved && !pending ? (
              <b className="gain" title="两组独立复验中较小的目标分提升">
                +{r.gain} 分
              </b>
            ) : (
              <ChevronRight />
            )}
          </button>
        </div>
        <div className="flow-review">
          {pending ? (
            <div aria-live="polite" className="working-detail">
              <p>{job?.detail || '正在排队，开始后将自动测试候选。'}</p>
              <div>
                <b style={{ width: progress + '%' }} />
              </div>
              <button className="text-action" onClick={() => patch(p => configureAuto(p, false))}>
                <Pause /> 暂停优化
              </button>
            </div>
          ) : record ? (
            <>
              <div className="review-label">
                <span>{goals[score]} · 目标分</span>
                <button onClick={() => open('production')}>
                  查看依据
                  <ArrowUpRight />
                </button>
              </div>
              <Evidence record={record} compact />
              {approved && record.revision && (
                <button className="compare-proof" onClick={() => ui.compare(evidenceScene(p, record))}>
                  <Columns2 />
                  对照优化前后{' '}
                  <span>
                    {refName(lookup(p, record.startId)!)} → {refName(top)}
                  </span>
                </button>
              )}
              {!approved && r && <p className="flow-note">{r.message}</p>}
            </>
          ) : !made ? (
            <button className="compare-proof" onClick={ui.showcase}>
              <Orbit />
              打开三路线制作示例
              <ChevronRight />
            </button>
          ) : (
            <button className="compare-proof" onClick={() => open('auto')}>
              <Repeat2 />
              设置自动优化
              <ChevronRight />
            </button>
          )}
        </div>
        <div className="flow-deliver">
          <button onClick={() => select(p.head)} title={shortName(top)}>
            <i>
              <Play fill="currentColor" />
            </i>
            <div>
              <strong>主版本 {refName(top)}</strong>
              <span>
                {shipped
                  ? '已验证通关 · ' + pitch(top.spec).title
                  : pending
                    ? '正在复验，可先试玩'
                    : '尚无通关证明'}
              </span>
            </div>
          </button>
          <Btn
            className="slim"
            disabled={!!busy || !proof}
            loading={saving}
            onClick={download}
            icon={<Download />}
          >
            导出游戏
          </Btn>
        </div>
        {p.versions[0].unmet.length > 0 && (
          <button className="remaining" onClick={() => open('production')}>
            有 {p.versions[0].unmet.length} 项需求待设计 <ChevronRight />
          </button>
        )}
        <div className="engine-tag">
          <Cpu />
          {made?.source === 'astra' ? 'Astra 简报 · 本地复验' : '本地规则引擎'}
          <span>模拟数据</span>
        </div>
      </div>
      <div className="flow-footer">
        <Btn kind="primary" icon={<Sparkles />} onClick={() => open('new')} disabled={!!busy}>
          AI 制作新游戏
        </Btn>
      </div>
    </>
  )
}
export function ProductionDialog() {
  const { p, open, compare, select, setTab, go, blind } = useStudio()
  const d = p.production
  const top = lookup(p, p.head)!
  const record = p.experiments.find(x => x.auto)
  const previous = record && lookup(p, record.startId)
  const peer =
    p.versions.find(x => x.id !== top.id && x.spec.mission !== top.spec.mission) ||
    p.versions.find(x => x.id !== top.id)!
  const options = d?.options.map(o => lookup(p, o.id)!) || p.versions.slice(0, 3)
  const visit = (r: Revision) => {
    open()
    select(r.id)
  }
  return (
    <Modal
      title="制作与选版依据"
      icon={<Activity />}
      width={720}
      dismiss={() => open()}
      footer={
        <>
          <Btn
            onClick={() => {
              open()
              go('players')
              setTab('lab')
            }}
            icon={<Users />}
          >
            真人反馈
          </Btn>
          <Btn
            onClick={() => {
              open()
              go('evolve')
              setTab('lab')
            }}
            icon={<Repeat2 />}
          >
            RSI 详情
          </Btn>
          <Btn
            kind="primary"
            icon={<Columns2 />}
            onClick={() => compare({ a: top.id, b: peer.id, style: 'dual' })}
          >
            平行试玩
          </Btn>
        </>
      }
    >
      <div className="ledger">
        <h3>制作人简报</h3>
        <p>{p.brief}</p>
        {p.versions[0].unmet.length > 0 && <Note warn>{'仍待设计 · ' + p.versions[0].unmet.join('。')}</Note>}
        {d && (
          <small>
            {d.source === 'local' ? '本地规则引擎' : 'Astra 首稿与本地规则引擎'} · {goals[d.goal]}
            {d.sample ? ' · 内置示例' : ''}
          </small>
        )}
        {d && [...d.constraints, ...d.required, ...d.excluded].length > 0 && (
          <small>
            初次筛选保留了{' '}
            {[
              ...d.constraints.map(f => lockNames[f]),
              ...d.required.map(f => effects[f][0]),
              ...d.excluded.map(f => '不使用' + effects[f][0]),
            ].join('、')}
          </small>
        )}
        <h3>平行筛选{d ? ' · ' + d.tested + ' 局脚本试玩' : ''}</h3>
        <p>{d ? d.reason : '此项目没有初始筛选记录。可在平行试玩中直接对照已有版本。'}</p>
        {options.map(v => {
          const o = d?.options.find(x => x.id === v.id)
          return (
            <div className="review-item" key={v.id}>
              <button onClick={() => visit(v)}>
                <SceneStill s={v.spec} width={294} />
              </button>
              <div>
                <button onClick={() => visit(v)}>
                  <b>{shortName(v)}</b>
                  <ChevronRight size={14} />
                </button>
                <p>{goal(v.spec)}</p>
                <small>
                  {o
                    ? o.tested +
                      ' 局 · 达成率 ' +
                      pct(o.rate) +
                      ' · ' +
                      (o.proof
                        ? '实图 ' + cast(v.spec)[o.proof.policy] + ' ' + clock(v.spec, o.proof.frames, true)
                        : '无通关记录')
                    : v.note}
                </small>
                {o?.reason && <small>仅供探索 · {o.reason}</small>}
                {!!o?.adjusted.length && (
                  <details>
                    <summary>设计师改动</summary>
                    <small>{o.adjusted.join(' · ')}</small>
                  </details>
                )}
              </div>
              {o && <b>{o.goalScore} 分</b>}
            </div>
          )
        })}
        {d && (
          <small>
            每版采用 20 组场景参数和 3 种脚本策略。按同一体验目标评分，不同胜利条件的分数只用于初筛。
          </small>
        )}
        {record && (
          <>
            <h3>RSI 复验 · {goals[record.goal]}</h3>
            <p>
              {record.auto?.message} 共试过 {record.rounds.reduce((n, x) => n + x.examined, 0)} 个候选。
            </p>
            <Evidence record={record} />
            {previous && <p>{diff(previous.spec, record.winner).join(' · ') || '未找到更合适的改动。'}</p>}
            {record.revision && (
              <div className="evidence-actions">
                <Btn kind="tint" icon={<Columns2 />} onClick={() => compare(evidenceScene(p, record))}>
                  对照优化前后
                </Btn>
                <Btn
                  onClick={() => {
                    open()
                    blind(record.startId, record.revision!)
                  }}
                  icon={<Users />}
                >
                  盲测这两版
                </Btn>
              </div>
            )}
          </>
        )}
        <Note>目标分来自脚本推演。真人盲测能验证玩家偏好。本项目已收到 {p.votes.length} 份盲测反馈。</Note>
      </div>
    </Modal>
  )
}

export function ExploreDialog({ anchor, close }: { anchor?: Revision; close?: () => void } = {}) {
  const { p, v: currentVersion, open, patch, compare, toast } = useStudio()
  const v = anchor || currentVersion
  const dismiss = close || (() => open())
  const [axis, setAxis] = useState<Axis>(
    p.controlled
      ? 'isolate'
      : p.locks.some(f => ['effects', 'goal', 'seed'].includes(f))
        ? 'choice'
        : 'mission',
  )
  const { next, issue } = useMemo(() => {
    try {
      return { next: diverge({ ...p, active: v.id }, axis), issue: '' }
    } catch (error) {
      return { issue: message(error) }
    }
  }, [p, axis, v.id])
  const alts = next?.versions.slice(-2)
  function add() {
    if (!next || !alts) return
    try {
      patch(current => {
        if (current !== p) throw Error('项目已变更，请重新预览。')
        return next
      })
      dismiss()
      const full = matchMedia('(min-width:960px)').matches
      compare({
        a: full ? v.id : alts[0].id,
        b: full ? alts[0].id : alts[1].id,
        third: full ? alts[1].id : undefined,
        style: axis === 'isolate' ? 'shared' : 'dual',
      })
    } catch (e) {
      toast(message(e))
    }
  }
  return (
    <Modal
      title="探索不同玩法"
      icon={<GitFork />}
      width={660}
      dismiss={dismiss}
      description={'从 ' + shortName(v) + ' 出发。保留角色、音乐与美术，另开两个分支。'}
      footer={
        <>
          <Btn onClick={dismiss}>取消</Btn>
          <Btn kind="primary" icon={<Columns2 />} disabled={!next} onClick={add}>
            生成并平行试玩
          </Btn>
        </>
      }
    >
      {!p.controlled && (
        <div className="axis-preview">
          <div className="segment" role="group" aria-label="平行探索方向">
            {(Object.keys(axes) as Axis[]).map(id => (
              <button key={id} aria-pressed={axis === id} onClick={() => setAxis(id)}>
                {axes[id][0]}
              </button>
            ))}
          </div>
          <p>{axes[axis][1]}</p>
        </div>
      )}
      {issue ? (
        <Note warn>
          {issue} {p.locks.length > 0 ? '可在「AI 游戏设计师」中检查锁定项。' : '可切换探索方向。'}
        </Note>
      ) : (
        <>
          <div className="reframe-options">
            {alts?.map(x => (
              <div key={x.id}>
                <SceneStill s={x.spec} />
                <h3>{x.title}</h3>
                <p>{axis === 'isolate' ? goal(x.spec) : x.note}</p>
                <small>
                  {axis === 'mission'
                    ? pitch(x.spec).stakes
                    : axis === 'choice'
                      ? x.hypothesis
                      : axis === 'tempo'
                        ? goal(x.spec)
                        : '其余参数、地图与美术保持一致。'}
                </small>
                <details>
                  <summary>
                    <SlidersHorizontal size={13} /> 规则变化
                  </summary>
                  {diff(v.spec, x.spec).join(' · ')}
                </details>
              </div>
            ))}
          </div>
          <div className="branch-assurance">
            <Check />
            两条路线均已通过实图脚本试玩。主版本保持不变。
          </div>
        </>
      )}
    </Modal>
  )
}
