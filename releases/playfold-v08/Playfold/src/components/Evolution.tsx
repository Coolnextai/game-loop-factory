import { useState, useRef, useEffect } from 'react'
import {
  Repeat2,
  ArrowRight,
  Check,
  ChevronRight,
  ChevronDown,
  GitFork,
  LockKeyhole,
  ShieldCheck,
  CircleStop,
  ArrowUpRight,
  Columns2,
  Target,
  CheckCircle2,
  XCircle,
} from 'lucide-react'
import { useStudio } from '../studio.tsx'
import {
  type Locked,
  type Effect,
  diff,
  effects,
  controls,
  sameField,
  verifyChange,
  lockNames,
} from '../core/spec.ts'
import {
  type ExperimentLog,
  type Revision,
  addRevision,
  idea,
  lookup,
  shortName,
  changedEffects,
  uid,
  say,
  refName,
  act,
} from '../core/project.ts'
import { experiment, goals, type Goal, type Report, type Experiment, pct, utility } from '../core/evaluate.ts'
import { preference, experience } from '../core/feedback.ts'
import { Btn, Switch, Note, Badge, message, fmtTime } from './ui.tsx'

export const desc: Record<Goal, string> = {
  balance: '尽量接近 72% 脚本达成率，兼顾进度与集中失误。',
  ease: '以至少 94% 为脚本达成目标，保留更多新手过关的机会。',
  master: '以 53% 为脚本达成目标，保留必要的过关路线。',
  depth: '寻找两种选择各有优势的情境，同时保留完成进度。',
}
const delta = (n: number) => (n > 0 ? '+' + n : '' + n)
function score(r: Report, g: Goal) {
  if (g === 'depth' && r.choices) return r.choices.first + ' / ' + r.choices.second + ' 次占优'
  return pct(r.rate) + ' 达成'
}
function processReport(x: Experiment) {
  const h = x.holdout
  if (!h) return '无独立复验数据'
  return delta(h.gain) + ' 分 · ' + (h.safe ? '未触发回退' : '触发回退')
}
export function ExperimentCard({ e, compact = false }: { e: ExperimentLog; compact?: boolean }) {
  const { p, w, workspace, patch, select, compare, toast, open, setPeer, go } = useStudio()
  const base = lookup(p, e.startId)!,
    branch = e.revision && lookup(p, e.revision)
  const h = e.holdout
  const changes = diff(base.spec, e.winner)
  const [error, warning] = useState('')
  const success = !!changes.length && (!h || h.safe)
  const all = e.rounds.reduce((n, x) => n + x.examined, 0)
  const count = e.rounds.filter(r => r.adopted).length
  const tag = e.auto
    ? e.auto.outcome === 'adopted'
      ? '自动采纳'
      : '自动保留'
    : branch
      ? '已建分支'
      : e.verdict === 'declined'
        ? '已拒绝'
        : success
          ? '待确认'
          : '保留原版'
  function accept() {
    try {
      verifyChange(base.spec, e.winner, p.locks)
      patch(current => {
        if (current.active !== base.id) throw new Error('请先切回实验的起始版本，再生成分支。')
        const next = addRevision(
          current,
          e.startId,
          idea(e.winner, goals[e.goal] + ' · ' + String(current.versions.length + 1), changes.join('，')),
          '进化实验',
        )
        const id = next.active
        const reply = say(
          'producer',
          '已把实验结果保存为新分支。' + changes.join('，') + '。可用同机盲测确认玩家是否更愿意继续。',
          { link: id },
        )
        return {
          ...next,
          chat: [...next.chat, reply],
          experiments: next.experiments.map(x =>
            x.id === e.id ? { ...x, verdict: 'accepted', revision: id } : x,
          ),
        }
      })
      setPeer(e.startId)
      go('players')
      toast('实验已保存成平行分支，可比较后再设置主版本。')
    } catch (err) {
      warning(message(err))
    }
  }
  function decline() {
    patch(x => ({
      ...x,
      experiments: x.experiments.map(y => (e.id === y.id ? { ...y, verdict: 'declined' } : y)),
      events: [act('拒绝实验提案', goals[e.goal], base.id), ...x.events],
    }))
  }
  const support = branch ? preference(p, base.id, branch.id) : undefined
  const canKeep =
    branch && branch.id === p.head && support && support.bv > support.av && support.bv > support.none
  const kept = w.memory.some(x => x.from === p.id && x.revision === e.revision)
  function remember() {
    if (!branch || !canKeep || kept) return
    const fields = ([...controls(base.spec.kind).map(x => x[0]), 'seed'] as Locked[]).filter(
      f => !sameField(base.spec, e.winner, f),
    )
    const fx = changedEffects(base.spec, e.winner)
    workspace(w => ({
      ...w,
      memory: [
        {
          id: uid(),
          from: p.id,
          revision: branch.id,
          kind: base.spec.kind,
          goal: e.goal,
          effects: fx,
          fields,
          note:
            [...fields.map(x => lockNames[x]), ...fx.map(f => effects[f][0])].join('、') +
            ' · ' +
            goals[e.goal],
          at: Date.now(),
        },
        ...w.memory,
      ],
    }))
    toast('已保存不含留言和项目名称的经验。可在设置里移除。')
  }
  const [expanded, set] = useState(!compact)
  return (
    <article className="experiment-card quality-panel">
      <div className="module-title">
        <h3>
          <Repeat2 size={17} />
          {goals[e.goal]}{' '}
          <Badge tone={branch ? 'purple' : success && e.verdict !== 'declined' ? 'green' : 'grey'}>
            {tag}
          </Badge>
        </h3>
        <button className="text-action" onClick={() => set(!expanded)}>
          {fmtTime(e.at)}
          {expanded ? <ChevronDown /> : <ChevronRight />}
        </button>
      </div>
      <p className="help">
        {e.auto ? '全自动 · ' : ''}
        {shortName(base)} · 考察 {all} 个候选 · 通过 {count} 轮
        {e.locks.length ? ' · 保护 ' + e.locks.map(x => lockNames[x]).join('、') : ''}
      </p>
      {expanded && (
        <>
          {e.feedback && (
            <p className="help">
              已参考位置 {e.feedback.point} 的 {e.feedback.n} 个受挫或困惑标记，只影响候选搜索，仍需真人复测。
            </p>
          )}
          <div className="evolution-steps">
            {e.rounds.map((r, i) => (
              <div key={i} className={'round-line ' + (r.adopted ? 'pass' : 'fail')}>
                <div>{r.adopted ? <CheckCircle2 size={18} /> : <XCircle size={18} />}</div>
                <div>
                  <b>
                    {r.group ? '第 ' + r.group + ' 组 · ' : ''}第{' '}
                    {r.group ? e.rounds.slice(0, i + 1).filter(item => item.group === r.group).length : i + 1}{' '}
                    轮 · {r.changes.join('、')}
                  </b>
                  <p>
                    筛选 {r.examined} 个候选 · 复验 {score(r.test, e.goal)} · 目标分 {delta(r.gain)}
                  </p>
                </div>
                <Badge tone={r.adopted ? 'green' : 'grey'}>{r.adopted ? '通过' : '未通过'}</Badge>
              </div>
            ))}
          </div>
          <p className="help">{e.reason.replace(/。$/, '')}。</p>
          {[h, e.auto?.second].map(
            (h, index) =>
              h && (
                <div className="holdout" key={index}>
                  <span>
                    <ShieldCheck size={16} />
                    独立复验{e.auto?.second ? ' ' + (index + 1) : ''}
                  </span>
                  <div>
                    <b>{utility(h.base, e.goal)}</b>
                    <ArrowRight size={15} />
                    <b>{utility(h.final, e.goal)}</b>
                    <small>目标分</small>
                  </div>
                  <div>
                    <span>{score(h.base, e.goal)}</span>
                    <ArrowRight size={13} />
                    <span>{score(h.final, e.goal)}</span>
                  </div>
                  <p className="help">
                    {base.spec.kind !== 'grow' && (
                      <>
                        平均每局{base.spec.kind === 'space' ? '受损' : '失误'} {h.base.errors.toFixed(2)} →{' '}
                        {h.final.errors.toFixed(2)} 次。达成率 {pct(h.base.rate)} → {pct(h.final.rate)}。
                        <br />
                      </>
                    )}
                    场景 {h.base.offset}–{h.base.offset + 19}，每组 20 张地图 × 3 种策略。
                    {h.safe ? '通过该组检查。' : '未通过增益或退步检查。'}
                  </p>
                </div>
              ),
          )}
          {e.auto && (
            <p className="help">
              对照作者操作 {e.auto.traces} 段。目标分来自脚本模拟，玩家偏好请用盲测确认。
            </p>
          )}
          {e.control && (
            <div className="memory-outcome">
              <b>设计流程对照</b>
              <p>
                同样的搜索上限。原顺序 {processReport(e.control)}，经验优先 {processReport(e)}。{e.history}{' '}
                这仅比较本次提案，无法据此证明流程持续领先。
              </p>
            </div>
          )}
        </>
      )}
      <p className="change-list">{changes.length ? changes.join(' · ') : '没有找到能通过验证的规则改动。'}</p>
      {error && <Note warn>{error}</Note>}
      <div className="experiment-actions">
        {branch ? (
          <>
            <Btn kind="ghost" icon={<Columns2 />} onClick={() => compare({ a: base.id, b: branch.id })}>
              平行试玩
            </Btn>
            <Btn kind="tint" onClick={() => select(branch.id, true)}>
              查看 {refName(branch)}
              <ArrowUpRight />
            </Btn>
          </>
        ) : !e.verdict && success ? (
          <>
            <Btn kind="ghost" onClick={decline}>
              拒绝提案
            </Btn>
            {p.active !== base.id ? (
              <Btn kind="tint" onClick={() => select(base.id)}>
                切回 {refName(base)}
              </Btn>
            ) : (
              <Btn kind="primary" icon={<GitFork />} onClick={accept}>
                生成实验分支
              </Btn>
            )}
          </>
        ) : null}
      </div>
      {expanded && branch && (
        <div className="memory-action">
          <p className="help">
            {kept
              ? '已授权在同类新项目中优先尝试这些改动。'
              : canKeep
                ? '主版本已采用这次改动，当前盲测偏好领先。可以将改动类型保存为下一次实验的参考。'
                : '设为主版本且盲测偏好票领先后，可授权保存改动类型。'}
          </p>
          {kept ? (
            <Btn kind="ghost" className="slim" onClick={() => open('memory')}>
              经验库
            </Btn>
          ) : (
            <Btn className="slim" disabled={!canKeep} onClick={remember}>
              授权保存
            </Btn>
          )}
        </div>
      )}
    </article>
  )
}
export function Evolution({ v }: { v: Revision }) {
  const { p, w, patch, toast } = useStudio()
  const { peak, prefix } = experience(p.votes, v)
  const [guided, guide] = useState(!!peak)
  const [goal, choose] = useState<Goal>(
    peak
      ? 'ease'
      : p.priority ||
          (v.spec.kind === 'rally' || v.spec.kind === 'space'
            ? 'depth'
            : v.spec.kind === 'jump'
              ? 'ease'
              : 'balance'),
  )
  const [rounds, limit] = useState(3),
    [fields, setFields] = useState(['mechanics', 'tuning', 'level'])
  const [busy, stage] = useState(''),
    [used, steps] = useState(0),
    [error, warn] = useState('')
  const [learning, enable] = useState(false)
  const abort = useRef<AbortController | null>(null)
  const history = w.memory.filter(x => x.goal === goal && x.kind === v.spec.kind && x.from !== p.id)
  const latest = p.experiments.find(e => e.startId === v.id || (e.auto && e.revision === v.id))
  const locks = [
    ...new Set<Locked>([
      ...p.locks,
      ...(!fields.includes('mechanics') ? ['effects' as Locked, 'rules' as Locked] : []),
      ...(!fields.includes('tuning') ? controls(v.spec.kind).map(x => x[0]) : []),
      ...(!fields.includes('level') ? ['seed' as Locked] : []),
    ]),
  ]
  const canEdit =
    !locks.includes('effects') ||
    controls(v.spec.kind).some(x => !locks.includes(x[0])) ||
    ((v.spec.kind === 'jump' || v.spec.kind === 'space') && !locks.includes('seed'))
  const method = learning && !!history.length
  useEffect(() => () => abort.current?.abort(), [])
  async function run() {
    if (abort.current) return
    const signal = new AbortController()
    abort.current = signal
    warn('')
    steps(0)
    let runningControl = false
    const update = async (msg: string) => {
      signal.signal.throwIfAborted()
      stage((runningControl ? '原流程 · ' : '') + msg)
      steps(n => n + 1)
      await new Promise(ok => setTimeout(ok, 12))
      signal.signal.throwIfAborted()
    }
    try {
      const prior: (Effect | Locked)[] = method
        ? [...new Set(history.flatMap(x => [...x.effects, ...(x.fields || [])]))]
        : []
      const focus = guided && peak && goal === 'ease' ? peak.index : undefined
      const result = await experiment(v.id, v.spec, locks, goal, rounds, update, prior, focus)
      const log: ExperimentLog = {
        ...result,
        locks,
        feedback: focus && peak ? { point: focus, n: peak.stuck + peak.puzzle } : undefined,
      }
      if (prior.length) {
        runningControl = true
        log.control = await experiment(v.id, v.spec, locks, goal, rounds, update, [], focus)
        log.history = '参考了 ' + history.length + ' 条已授权经验。'
      }
      signal.signal.throwIfAborted()
      patch(x => ({
        ...x,
        experiments: [log, ...x.experiments].slice(0, 100),
        events: [act('完成优化实验', goals[goal] + ' · ' + log.rounds.length + ' 轮', v.id), ...x.events],
      }))
    } catch (e) {
      if (signal.signal.aborted) toast('已停止实验，现有版本保持不变')
      else warn(message(e))
    } finally {
      abort.current = null
      stage('')
    }
  }
  const scope = [
    ['mechanics', '玩法机制'],
    ['tuning', '数值参数'],
    ...(v.spec.kind === 'jump'
      ? [['level', '岛屿位置']]
      : v.spec.kind === 'space'
        ? [
            [
              'level',
              v.spec.mission === 'flight'
                ? '航道布局'
                : v.spec.mission === 'escape'
                  ? '安全门布局'
                  : '中继区布局',
            ],
          ]
        : []),
  ]
  return (
    <div className="experiment-grid">
      <section className="quality-panel optimize-form">
        <div className="module-title">
          <h3>
            <Target size={18} />
            手动实验 · 优化目标
          </h3>
          <Badge>{refName(v)}</Badge>
        </div>
        <div className="goal-picks">
          {(Object.keys(goals) as Goal[]).map(k => (
            <button key={k} disabled={!!busy} aria-pressed={goal === k} onClick={() => choose(k)}>
              {goals[k]}
              {goal === k && <Check size={15} />}
            </button>
          ))}
        </div>
        <p className="help">{desc[goal]}</p>
        {peak && goal === 'ease' && (
          <div className="switch-line prior-toggle guide-rsi">
            <div>
              <b>参考体验标记</b>
              <p className="help">
                第 {peak.index} {prefix}累积 {peak.stuck + peak.puzzle} 个受挫或困惑标记。优先尝试
                {v.spec.kind === 'space'
                  ? v.spec.mission === 'flight'
                    ? '扩大环道或增加护盾'
                    : '缩短断口或增加护盾'
                  : v.spec.kind === 'jump'
                    ? '调整附近的岛屿'
                    : v.spec.kind === 'rally'
                      ? '减少路障或降低入弯难度'
                      : '增加规划时间或调整目标'}
                ，仍用脚本复验。
              </p>
            </div>
            <Switch label="参考体验标记" on={guided} toggle={guide} disabled={!!busy} />
          </div>
        )}
        <div className="scope-form">
          <b>可改范围</b>
          <div>
            {scope.map(([id, name]) => (
              <label key={id}>
                <input
                  type="checkbox"
                  disabled={!!busy}
                  checked={fields.includes(id)}
                  onChange={e => setFields(e.target.checked ? [...fields, id] : fields.filter(x => x !== id))}
                />
                {name}
              </label>
            ))}
          </div>
        </div>
        {p.locks.length > 0 && (
          <p className="help">
            <LockKeyhole size={13} /> 必须保留 {p.locks.map(x => lockNames[x]).join('、')}
          </p>
        )}
        <div className="limit-field">
          <b>轮次上限</b>
          <div className="segment">
            {[1, 2, 3, 4].map(n => (
              <button key={n} disabled={!!busy} aria-pressed={rounds === n} onClick={() => limit(n)}>
                {n}
              </button>
            ))}
          </div>
        </div>
        <div className="switch-line prior-toggle">
          <div>
            <b>参考跨项目经验</b>
            <p className="help">
              {history.length ? '将额外运行一组不使用经验的对照。' : '没有同类型、同目标的已授权外部经验。'}
            </p>
          </div>
          <Switch label="参考跨项目经验" on={method} toggle={enable} disabled={!history.length || !!busy} />
        </div>
        {error && <Note warn>{error}</Note>}
        {!canEdit && <Note warn>所有可改内容已关闭或被锁定。</Note>}
        {busy ? (
          <Btn icon={<CircleStop />} onClick={() => abort.current?.abort()}>
            停止实验
          </Btn>
        ) : (
          <Btn kind="primary" disabled={!canEdit} icon={<Repeat2 />} onClick={run}>
            运行 {rounds} 轮以内的优化
          </Btn>
        )}
        <p className="help center">本地规则搜索 · 每轮最多 9 个候选 · 无模型调用</p>
      </section>
      <div className="experiment-output">
        {busy ? (
          <section className="quality-panel running-experiment">
            <Repeat2 className="spin" />
            <h3>正在模拟并验证</h3>
            <p>{busy}</p>
            <progress value={used} max={(2 + 9 * rounds) * (method ? 2 : 1)} />
            <p className="help">切换页面会停止本次实验。</p>
          </section>
        ) : latest ? (
          <ExperimentCard e={latest} />
        ) : (
          <section className="quality-panel experiment-how">
            <h3>每轮只改变一个规则</h3>
            <ol>
              <li>
                <b>保留原版</b>
                <p>对照来自 {shortName(v)}，不改动已锁定的字段。</p>
              </li>
              <li>
                <b>提出候选并筛选</b>
                <p>每个提案用相同的 10 个场景和三种策略测试，选出当轮候选。</p>
              </li>
              <li>
                <b>用新场景复验</b>
                <p>复验 60 局，未改善就停止。最终再保留一组独立场景检查退步。</p>
              </li>
              <li>
                <b>交给你和玩家决定</b>
                <p>通过的提案可以创建新分支，结合盲测后再设为主版本。</p>
              </li>
            </ol>
          </section>
        )}
        <details className="explain">
          <summary>目标分怎么算？</summary>
          <p>
            这是对规则目标的匹配程度，不衡量好玩程度。前三类目标按达成率离目标的距离、平均进度缺口、首错集中比例分别扣分，权重为
            72%、22%、6%。降低挫败时，只扣除低于 94% 目标的缺口，同时要求复验达成率不下降、场均失误增量不超过
            0.05。
          </p>
          <p>
            丰富选择目标里，双向占优程度占 58%，进度占 24%，达标能力占
            18%。双向占优程度取两种行动中较少的胜场数乘二，除以测试场景数。
          </p>
          <p>
            复验允许平均进度最多下降 14 个百分点。独立复验要求目标分不下降，且达成率不低于 24%
            和原达成率中的较低者。数值均为可调整的产品假设。
          </p>
        </details>
      </div>
    </div>
  )
}
