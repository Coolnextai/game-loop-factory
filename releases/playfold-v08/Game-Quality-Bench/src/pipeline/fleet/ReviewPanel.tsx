import { useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { Btn } from '../../components/ui.tsx'
import { clean, grade, rubric, type Ratings } from '../bench/review.ts'
import { current, edition, type FleetProject, type Inspections } from './record.ts'

const roles = ['验收门槛', '评委一', '评委二', '分歧复核', '玩家投入']
export function ReviewPanel({ p, save }: { p: FleetProject; save: (r: Ratings, c: Inspections) => boolean }) {
  const id = edition(current(p))
  const [form, set] = useState<Ratings>(p.reviews[id] || {})
  const [checks, inspect] = useState<Inspections>(p.inspections?.[id] ?? {})
  const [tab, go] = useState(0)
  const [changed, dirty] = useState(false)
  const [saved, show] = useState(false)
  const assessment = grade(form),
    last = rubric.dims[9]
  const mark = (k: string, v?: string | number) => {
    dirty(true)
    show(false)
    const next = { ...form }
    if (v == null || v === '') delete next[k]
    else next[k] = v
    set(next)
  }
  const choose = (k: string, label: string, answers: string[]) => (
    <select
      aria-label={label}
      value={form[k] ?? ''}
      onChange={e => mark(k, e.target.value === '' ? '' : +e.target.value)}
    >
      <option value="">待记录</option>
      {answers.map((name, i) => (
        <option value={i} key={i}>
          {answers.length > 2 ? i + '　' : ''}
          {name}
        </option>
      ))}
    </select>
  )
  return (
    <details className="bw-evidence bf-review">
      <summary>
        <b>独立试玩与人工验收</b>
        <span>
          {assessment.status}
          {assessment.Q != null ? ' · ' + assessment.Q.toFixed(1) + ' / 100' : ''} <ChevronDown />
        </span>
      </summary>
      <p>
        仅记录当前版本的实际观察。两位评委分别评分，差距达两分的维度需第三人复核。玩家投入取三位独立玩家的中位数。
      </p>
      <nav>
        {roles.map((title, i) => (
          <button key={title} aria-pressed={tab === i} onClick={() => go(i)}>
            {title}
            {i === 3 && assessment.review.length ? ' · ' + assessment.review.length : ''}
          </button>
        ))}
      </nav>
      {tab === 0 ? (
        <>
          {rubric.gates.map(([ident, name, desc]) => (
            <div className="bf-measure" key={ident}>
              <div>
                <b>
                  {ident}　{name}
                </b>
                <p>{desc}</p>
              </div>
              {choose(ident.toLowerCase(), name, ['未通过', '通过'])}
            </div>
          ))}
          {(['visual', 'audio'] as const).map(k => (
            <div className="bf-measure" key={k}>
              <div>
                <b>{k === 'visual' ? '画面复核' : '声音复核'}</b>
                <p>
                  {k === 'visual'
                    ? '核对近景、航门和危险提示。特效是否挡住判断？'
                    : '核对对白、配乐避让和警报。静音后能否依靠字幕操作？'}
                </p>
              </div>
              <select
                aria-label={k === 'visual' ? '画面复核' : '声音复核'}
                value={checks[k] ?? ''}
                onChange={e => {
                  const next = { ...checks }
                  if (e.target.value === '') delete next[k]
                  else next[k] = e.target.value === '1' ? 1 : 0
                  inspect(next)
                  dirty(true)
                  show(false)
                }}
              >
                <option value="">待记录</option>
                <option value="0">需调整</option>
                <option value="1">通过</option>
              </select>
            </div>
          ))}
        </>
      ) : tab === 4 ? (
        <>
          <h4>{last.question}</h4>
          <p>{last.test}</p>
          {[1, 2, 3].map(n => (
            <div key={n} className="bf-measure">
              <b>玩家 {n}</b>
              {choose('p' + n, '玩家 ' + n, last.levels)}
            </div>
          ))}
        </>
      ) : (
        <>
          {tab === 3 && !assessment.review.length && <p>目前没有待复核的维度。</p>}
          {rubric.dims
            .slice(0, 9)
            .filter(d => tab !== 3 || assessment.review.includes(d.id) || form['r3_' + d.id] != null)
            .map(d => (
              <div className="bf-measure" key={d.id}>
                <div>
                  <b>
                    {d.id}　{d.name}
                  </b>
                  <p>{d.question}</p>
                </div>
                {choose('r' + tab + '_' + d.id, roles[tab] + ' · ' + d.name, d.levels)}
              </div>
            ))}
        </>
      )}
      <label className="bf-note">
        证据与复测备注
        <textarea
          rows={2}
          maxLength={400}
          value={form.evidence || ''}
          placeholder="填写试玩批次、观察记录或证据位置。请勿写入个人信息。"
          onChange={e => mark('evidence', e.target.value)}
        />
      </label>
      <footer>
        <span>{saved ? '已记录到当前版本' : changed ? '有未保存的更改' : '评审与自动试玩分开记录'}</span>
        <Btn
          icon={<Check />}
          kind="primary"
          disabled={!changed}
          onClick={() => {
            if (save(clean(form), checks)) {
              dirty(false)
              show(true)
            }
          }}
        >
          保存评审
        </Btn>
      </footer>
    </details>
  )
}
