import { installLab, nextGeneration } from './concepts.ts'
import { useState } from 'react'
import { ChevronDown, Plus, Trash2, RotateCcw } from 'lucide-react'
import { Btn, message } from '../components/ui.tsx'
import {
  checkLogic,
  type Sigil,
  type Logic,
  type Clause,
  targets,
  guards,
  effects,
  clocks,
  guardWords,
  targetWords,
  whenWords,
  validRule,
  describe,
} from '../tide/sigil.ts'
import { type Lab, recertify } from './synthesize.ts'
import { distance } from './trial.ts'
import { type Intent, signatureFeatures, fits, motifs } from './intent.ts'
import { useWorkshop } from './context.tsx'
import { writeEvent } from './line.ts'
import { letter } from './producer.ts'
const verbs = {
  light: '点亮',
  flip: '切换明暗',
  clear: '熄灭',
  absorb: '收光',
  push: '推开灯灵',
  draw: '牵引灯灵',
  warp: '跃迁',
  call: '召唤灯灵',
  repeat: '灯灵重走',
  exchange: '交换位置',
}
function retain(i: Intent, l: Logic) {
  const m = signatureFeatures(l)
  const common: Intent = {
    ...i,
    delay: l.delay,
    want: i.want.filter(x => m.includes(x)),
    avoid: i.avoid.filter(x => !m.includes(x)),
  }
  if (common.bind) delete common.bind
  if (!fits(l, common)) {
    delete common.period
    delete common.key
    common.want = common.want.filter(x => fits(l, { ...common, want: [x] }))
  }
  return common
}
export function ClauseBench({ s, lab, index }: { s: Sigil; lab: Lab; index: number }) {
  const { p, update, pick, talk } = useWorkshop()
  const [edit, change] = useState<Logic>(s.logic)
  const [error, fault] = useState('')
  function revise(logic: Logic) {
    change(logic)
    fault('')
  }
  function adjust(row: number, column: number, v: string) {
    const rules = edit.rules.map(c => [...c] as Clause)
    const c = rules[row]
    c[column] = v as Clause[number]
    if (!validRule(c)) c[3] = targets.find(t => validRule([c[0], c[1], c[2], t])) || 'ally'
    revise({ ...edit, rules })
  }
  function compare() {
    try {
      checkLogic(edit)
      const apart = distance(edit, s.logic)
      if (!apart) throw Error('108 次观察中没有发现行为变化，试试换一个效果或作用对象。')
      const b = recertify(s, edit, 9000)
      if (!b)
        throw Error('保留原有布局和限步时，未能复现三关解法、存在单键解或某条规则没有作用。当前方案已保留。')
      b.name = b.name.slice(0, 16) + ' · 改'
      const intent = retain(lab.intent, edit)
      const next: Lab = {
        ...lab,
        brief: '在 ' + letter(index) + ' 上手动改写 ' + describe(edit).join('、'),
        generation: nextGeneration(p),
        options: [s, b],
        parent: s,
        intent,
        source: 'manual',
        stats: {
          ...lab.stats,
          draws: 2,
          examined: 2,
          solutions: 6,
          admitted: 2,
          limits: 0,
          inert: 0,
          trivial: 0,
          survived: 2,
          imitations: 0,
        },
      }
      // Keep only constraints that both sides actually satisfy.
      next.intent = retain(intent, s.logic)
      next.intent.delay = s.logic.delay
      if (!fits(edit, next.intent))
        next.intent = { want: [], avoid: [], pace: intent.pace, delay: edit.delay }
      if (
        update(x =>
          writeEvent(
            installLab(x, next),
            ['mix'],
            '改写星台规则',
            '保持三段地图、目标、限步不变，动作轨迹有 ' + apart + '% 的可见状态不同。',
          ),
        )
      ) {
        pick(1)
        document.querySelector('.pf-lab .pf-scroll')?.scrollTo(0, 0)
      }
    } catch (e) {
      fault(message(e))
    }
  }
  return (
    <details className="iv-bench">
      <summary>
        手动改写规则　<small>固定关卡对照</small>
        <ChevronDown />
      </summary>
      <p>保留三关的地图、目标和步数，只换规则。通过验证后生成 A 原版和 B 改版，主线保持不变。</p>
      <div className="iv-clauses">
        {edit.rules.map((c, i) => (
          <div key={i} className="iv-clause">
            <select
              aria-label={'规则 ' + (i + 1) + ' 触发时机'}
              value={c[0]}
              onChange={e => adjust(i, 0, e.target.value)}
            >
              {clocks.map(k => (
                <option key={k} value={k}>
                  {whenWords[k]}
                </option>
              ))}
            </select>
            <select
              aria-label={'规则 ' + (i + 1) + ' 触发条件'}
              value={c[1]}
              onChange={e => adjust(i, 1, e.target.value)}
            >
              {guards.map(k => (
                <option key={k} value={k}>
                  {guardWords[k] || '无条件'}
                </option>
              ))}
            </select>
            <select
              aria-label={'规则 ' + (i + 1) + ' 效果'}
              value={c[2]}
              onChange={e => adjust(i, 2, e.target.value)}
            >
              {effects.map(k => (
                <option key={k} value={k}>
                  {verbs[k]}
                </option>
              ))}
            </select>
            <select
              aria-label={'规则 ' + (i + 1) + ' 对象'}
              value={c[3]}
              onChange={e => adjust(i, 3, e.target.value)}
            >
              {targets
                .filter(t => validRule([c[0], c[1], c[2], t]))
                .map(k => (
                  <option key={k} value={k}>
                    {targetWords[k]}
                  </option>
                ))}
            </select>
            <button
              aria-label={'删除规则 ' + (i + 1)}
              disabled={edit.rules.length <= 2}
              onClick={() => revise({ ...edit, rules: edit.rules.filter((_, j) => i !== j) })}
            >
              <Trash2 />
            </button>
          </div>
        ))}
      </div>
      <div className="iv-bench-buttons">
        <button className="iv-text" onClick={() => revise(s.logic)}>
          <RotateCcw />
          还原
        </button>
        <button
          className="iv-text"
          disabled={edit.rules.length >= 6}
          onClick={() => revise({ ...edit, rules: [...edit.rules, ['walk', 'any', 'flip', 'me']] })}
        >
          <Plus />
          新增规则
        </button>
        <span>
          延时{' '}
          <select
            aria-label="历史步数"
            value={edit.delay}
            onChange={e => revise({ ...edit, delay: Number(e.target.value) })}
          >
            {[1, 2, 3].map(n => (
              <option key={n} value={n}>
                {n} 步
              </option>
            ))}
          </select>
        </span>
        <Btn kind="tint" disabled={!!p.job} onClick={compare}>
          复验并对照
        </Btn>
      </div>
      {error && (
        <p role="alert" className="iv-error">
          {error}{' '}
          <button
            className="iv-text"
            onClick={() =>
              talk(
                signatureFeatures(edit)
                  .map(k => motifs[k])
                  .join('、') + '，请重新生成关卡',
              )
            }
          >
            改让制作人重排关卡
          </button>
        </p>
      )}
    </details>
  )
}
