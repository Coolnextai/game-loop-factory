import { useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronDown, Download, Upload } from 'lucide-react'
import { useWorkshop } from '../context.tsx'
import { currentBook, edition } from '../production.ts'
import { ver } from '../../canvas/flow.ts'
import { download } from '../../delivery.ts'
import { recordReview } from './actions.ts'
import { clean, grade, type Review, reviewRows, reviewVersion, rubric } from './review.ts'

export function ReviewPanel({ prototype }: { prototype: boolean }) {
  const w = useWorkshop()
  const { p } = w
  const id = edition(p)
  const saved = currentBook(p).review
  const [draft, set] = useState<Review>(saved ?? { version: reviewVersion, edition: id, ratings: {} })
  const [idx, pick] = useState(0)
  const [rows, load] = useState<Review[]>([])
  const [index, choose] = useState(0)
  const [note, say] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const r = draft.ratings
  const result = grade(r)
  const dim = rubric.dims[idx - 1]
  const add = (key: string, v: number | string | undefined) => {
    const ratings = clean({ ...r, [key]: v })
    if (/^r[12]_/.test(key)) {
      const dim = key.slice(3)
      const a = ratings['r1_' + dim],
        b = ratings['r2_' + dim]
      if (typeof a !== 'number' || typeof b !== 'number' || Math.abs(a - b) < 2) delete ratings['r3_' + dim]
    }
    set({ ...draft, ratings })
    say('')
  }
  const importRow = async (file: File) => {
    say('')
    load([])
    try {
      if (file.size > 2 * 1024 * 1024) throw Error('评审文件请控制在 2 MB 内。')
      const items = reviewRows(JSON.parse(await file.text()), id)
      choose(0)
      load(items)
    } catch (e) {
      say(
        e instanceof SyntaxError
          ? '请选择有效的 JSON 评审单。'
          : e instanceof Error
            ? e.message
            : '未能读取评审单。',
      )
    }
  }
  if (!id || (prototype && !p.versions.length))
    return (
      <div className="gqc-review">
        <h3>完成实机合成后再评审</h3>
        <p>人工评审与具体版本绑定。当前先验证玩法、白模和不同选择的实际结果。</p>
      </div>
    )
  const changed = JSON.stringify(saved?.ratings || {}) !== JSON.stringify(r) || draft.slot !== saved?.slot
  const player = idx === 10
  const resolve =
    !!dim &&
    !player &&
    typeof r['r1_' + dim.id] === 'number' &&
    typeof r['r2_' + dim.id] === 'number' &&
    Math.abs(Number(r['r1_' + dim.id]) - Number(r['r2_' + dim.id])) >= 2
  return (
    <div className="gqc-review">
      <div className="gqc-meta">
        <b>
          {ver(p.versions[0].no)} · {result.status}
        </b>
        <span>
          Q {result.Q ?? '—'}　Y {result.Y ?? '—'}
        </span>
      </div>
      <div className="gqc-step">
        <button disabled={idx === 0} aria-label="上一项" onClick={() => pick(idx - 1)}>
          <ArrowLeft />
        </button>
        <select value={idx} aria-label="评审项目" onChange={e => pick(Number(e.target.value))}>
          <option value={0}>三道门槛与证据</option>
          {rubric.dims.map((d, i) => (
            <option key={d.id} value={i + 1}>
              {d.id}　{d.name} ·{' '}
              {result.review.includes(d.id)
                ? '待复核'
                : result.scores[d.id] == null
                  ? '待评'
                  : result.scores[d.id] + ' 分'}
            </option>
          ))}
        </select>
        <button disabled={idx === 10} aria-label="下一项" onClick={() => pick(idx + 1)}>
          <ArrowRight />
        </button>
      </div>
      {!dim ? (
        <div className="gqc-gates">
          {rubric.gates.map(([id, name, desc]) => (
            <div key={id}>
              <details>
                <summary>
                  <b>{id}</b>
                  {name}
                  <ChevronDown />
                </summary>
                <p>{desc}</p>
              </details>
              <select
                aria-label={name}
                value={r[id.toLowerCase()] ?? ''}
                onChange={e =>
                  add(id.toLowerCase(), e.target.value === '' ? undefined : Number(e.target.value))
                }
              >
                <option value="">待测</option>
                <option value={1}>通过</option>
                <option value={0}>失败</option>
              </select>
            </div>
          ))}
          <label>
            证据索引
            <input
              aria-label="证据索引"
              maxLength={400}
              placeholder="填写录像编号或试玩记录位置"
              value={r.evidence ?? ''}
              onChange={e => add('evidence', e.target.value)}
            />
          </label>
          <p>点击门槛查看判定方法。Q 为质量分，Y 计算交付结果。有证据的门槛失败记 Y = 0，未完成不计分。</p>
        </div>
      ) : (
        <div className="gqc-rate">
          <h3>{dim.question}</h3>
          <p>
            {dim.test} 权重 {dim.w}%。
          </p>
          <div>
            {(player || resolve ? [1, 2, 3] : [1, 2]).map(n => {
              const key = player ? 'p' + n : 'r' + n + '_' + dim.id
              const title = player ? '玩家 ' + n : n === 3 ? '复核人' : '评委 ' + n
              return (
                <label key={key}>
                  {title}
                  <select
                    aria-label={title}
                    value={r[key] ?? ''}
                    onChange={e => add(key, e.target.value === '' ? undefined : Number(e.target.value))}
                  >
                    <option value="">待评</option>
                    {[0, 1, 2, 3, 4].map(score => (
                      <option key={score} value={score}>
                        {score} 分
                      </option>
                    ))}
                  </select>
                </label>
              )
            })}
          </div>
          <p>
            {player
              ? '目标玩家独立评分，取三人中位数。'
              : resolve
                ? '两位评委相差至少 2 分，需第三人复核，取三人中位数。'
                : '两位评委独立评分，相差不到 2 分时取平均。'}
          </p>
          <details className="gqc-disclosure">
            <summary>
              <span>查看评分标准</span>
              <ChevronDown />
            </summary>
            {dim.levels.map((level, i) => (
              <p key={i}>
                {i} 分　{level}
              </p>
            ))}
          </details>
        </div>
      )}
      {draft.slot && <p>参考台作品 {draft.slot} · 由录入者手动关联</p>}
      {rows.length > 0 && (
        <div className="gqc-import">
          <b>{rows[index].slot ? '关联参考台作品' : '载入本版评审单'}</b>
          {rows[index].slot && (
            <select value={index} aria-label="选择参考台作品" onChange={e => choose(Number(e.target.value))}>
              {rows.map((row, i) => (
                <option key={row.slot} value={i}>
                  {row.slot} · {grade(row.ratings).status}
                </option>
              ))}
            </select>
          )}
          <p>{rows[index].ratings.evidence?.slice(0, 90) || '尚无证据索引'}</p>
          <p>请核对这是同一作品和版本。载入会替换当前草稿，保存后才写入项目。</p>
          <div>
            <button onClick={() => load([])}>取消</button>
            <button
              onClick={() => {
                set(rows[index])
                load([])
                pick(0)
                say('已载入草稿。')
              }}
            >
              确认载入
            </button>
          </div>
        </div>
      )}
      {!!note && <p role="status">{note}</p>}
      <div className="gqc-foot">
        <input
          type="file"
          hidden
          aria-label="评审文件"
          ref={picker}
          accept="application/json,.json"
          onChange={e => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void importRow(file)
          }}
        />
        <button className="gq-link" onClick={() => picker.current?.click()}>
          <Upload />
          导入
        </button>
        <button
          className="gq-link"
          onClick={() =>
            download(
              p.q.title + '-' + id + '-评审单.json',
              new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' }),
            )
          }
        >
          <Download />
          导出
        </button>
        <button
          className="gqc-save"
          disabled={!changed || !!p.job || !!rows.length}
          onClick={() => {
            if (w.update(x => recordReview(x, draft))) say('已保存本版评审。')
          }}
        >
          <Check />
          {w.sample ? '另存并记录' : '保存评审'}
        </button>
      </div>
      <p>支持本版评审单和参考评测台 v1.0 的 JSON 备份。有证据的门槛失败会暂停生产验收。高分仍需独立试玩。</p>
    </div>
  )
}
