import { useMemo, useState } from 'react'
import { Check, ChevronDown, Plus, Workflow, ArrowDown, Trash2 } from 'lucide-react'
import {
  logic,
  type Rule,
  checkRules,
  conditions,
  triggers,
  rewards,
  ruleSeeds,
  ruleHint,
  inactiveReason,
} from '../core/logic.ts'
import { type Spec } from '../core/spec.ts'
import { start, tick } from '../core/play.ts'
import { planner } from '../core/planner.ts'
import { useStudio } from '../studio.tsx'
import { Btn, IconBtn, Badge, message } from './ui.tsx'

function useSignalReport(s: Spec) {
  return useMemo(() => {
    const count = s.rules.map(() => ({ triggers: 0, fired: 0, sessions: 0 }))
    if (!s.rules.length) return count
    for (let seed = 0; seed < 3; seed++)
      for (let style = 0; style < 3; style++) {
        const g = start(s, seed),
          ai = planner(g, style)
        while (g.state.status === 'playing' && g.state.t < 14000) tick(g, ai())
        count.forEach((r, i) => {
          r.triggers += g.state.counts[i]
          r.fired += g.state.fired[i]
          r.sessions += Number(g.state.fired[i] > 0)
        })
      }
    return count
  }, [s])
}
export function Rules({ s, update, lock }: { s: Spec; update: (d: Spec) => void; lock: React.ReactNode }) {
  const { p } = useStudio()
  const [rule, set] = useState<Rule>(ruleSeeds[s.kind])
  const [error, warn] = useState('')
  const [editing, open] = useState(-1)
  const signals = useSignalReport(s)
  const choices = logic[s.kind]
  const word = (t: string) =>
    s.mission === 'flight'
      ? t
          .replaceAll('修复中继站', '穿过引力环')
          .replaceAll('收集补给舱', '对接蓝环')
          .replaceAll('两站', '两环')
      : s.mission === 'escape'
        ? t.replaceAll('修复中继站', '通过安全门')
        : t
  const protectedRule = p.locks.includes('rules')
  const disabled = protectedRule || (s.rules.length >= 8 && editing === -1)
  const labels = { on: '触发事件', when: '附加条件', every: '累计次数', give: '触发效果' }
  const help = inactiveReason(s, rule)
  function apply() {
    const rules = editing === -1 ? [...s.rules, rule] : s.rules.map((r, i) => (i === editing ? rule : r))
    try {
      checkRules(s.kind, rules)
      warn('')
      open(-1)
      update({ ...s, rules })
    } catch (e) {
      warn(message(e))
    }
  }
  function picker(field: keyof Rule) {
    const list = field === 'every' ? Array.from({ length: 10 }, (_, i) => i + 1) : choices[field]
    const name = (x: any) =>
      field === 'on'
        ? word(triggers[x as Rule['on']])
        : field === 'when'
          ? conditions[x as Rule['when']]
          : field === 'give'
            ? rewards[x as Rule['give']]
            : x + ' 次'
    return (
      <div className="logic-value">
        <span>{labels[field]}</span>
        <div className="select-wrap">
          <select
            aria-label={labels[field]}
            disabled={protectedRule}
            value={rule[field]}
            onChange={e => {
              warn('')
              set({ ...rule, [field]: field === 'every' ? Number(e.target.value) : e.target.value })
            }}
          >
            {list.map(x => (
              <option key={x} value={x}>
                {name(x)}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </div>
      </div>
    )
  }
  return (
    <>
      <section className="design-section first">
        <h3>联动规则 {lock}</h3>
        <p className="help">组合事件与奖励。每条规则单独计数，只累计符合条件的事件，下一局清零。</p>
        <details className="rule-note">
          <summary>让两条规则共用奖励点</summary>
          <p>
            先让一个事件获得奖励点，再给另一个事件设定消耗点数的条件。每局最多存 5
            点，按列表顺序结算，奖励实际生效才扣点。
          </p>
          <p>
            {
              {
                space: '例如闪避成功获得 1 点，接通中继时消耗 1 点补氧。',
                jump: '例如收集金币获得 1 点，登岛时消耗 3 点续命。',
                grow: '例如播种获得 1 点，收获时消耗 2 点让果苗加速成熟。',
                rally: '例如完成漂移获得 1 点，完成路段时消耗 2 点自动加速。',
              }[s.kind]
            }
          </p>
        </details>
        <div className="logic-editor">
          <div className="logic-event">
            {picker('on')}
            {picker('every')}
          </div>
          {picker('when')}
          <div className="logic-join">
            <ArrowDown size={14} />
            达成后
          </div>
          {picker('give')}
          <div className="logic-preview">
            <Workflow size={16} />
            <span>{word(ruleHint(rule))}</span>
          </div>
          {help && <p className="logic-warning">{help}</p>}
          {error && <p className="logic-warning">{error}</p>}
          <div className="logic-submit">
            {editing !== -1 && (
              <Btn
                onClick={() => {
                  open(-1)
                  warn('')
                }}
              >
                取消
              </Btn>
            )}
            <Btn
              kind="tint"
              icon={editing === -1 ? <Plus /> : <Check />}
              disabled={disabled || !!help}
              onClick={apply}
            >
              {editing === -1 ? '加入规则' : '更新规则'}
            </Btn>
          </div>
        </div>
      </section>
      <section className="design-section">
        <h3>
          触发检查<Badge>{s.rules.length} / 8</Badge>
        </h3>
        {!s.rules.length ? (
          <p className="help">加入规则后，将自动用 3 种策略和 3 个场景测试它能否生效。</p>
        ) : (
          <>
            {s.rules.map((r, i) => {
              const counts = signals[i],
                problem = inactiveReason(s, r)
              return (
                <div className="rule-proof" key={i}>
                  <div className="module-title">
                    <Badge tone={counts.fired ? 'green' : 'amber'}>{counts.sessions} / 9 局生效</Badge>
                    <IconBtn
                      label={'移除联动 ' + (i + 1)}
                      disabled={protectedRule}
                      onClick={() => {
                        open(-1)
                        update({ ...s, rules: s.rules.filter((_, n) => n !== i) })
                      }}
                    >
                      <Trash2 />
                    </IconBtn>
                  </div>
                  <b>{word(ruleHint(r))}</b>
                  <p className="help">
                    满足条件 {counts.triggers} 次，发出奖励 {counts.fired} 次。
                  </p>
                  {(problem || !counts.fired) && (
                    <p className="logic-warning">{problem || '奖励未触发。检查门槛、资源上限和脚本操作。'}</p>
                  )}
                  <button
                    className="text-action accent"
                    disabled={protectedRule}
                    onClick={e => {
                      open(i)
                      set(r)
                      warn('')
                      e.currentTarget.closest('.design-body')?.scrollTo({ top: 0 })
                    }}
                  >
                    编辑此规则
                  </button>
                </div>
              )
            })}
            <p className="help">结果来自 9 次脚本模拟。满生命时不会重复回血，加速能量上限为三格。</p>
          </>
        )}
      </section>
    </>
  )
}
