import { useState } from 'react'
import { ArrowUpRight, GitCompareArrows, Scale } from 'lucide-react'
import { Btn, Modal } from '../components/ui.tsx'
import { type Review, aims, diffText } from '../bell/review.ts'
import type { LabState } from './Lab.tsx'
import { letters, proposalName, selectionPath, conclusion, evidence } from './lens.ts'
import { moveTo } from './Transport.tsx'

const change = (score: number, baseline: number) => {
  const n = Math.round((score - baseline) * 10) / 10
  return n === 0 ? '持平' : (n > 0 ? '+' : '') + n.toFixed(1)
}

// This is a read-only view of the finished review. It never chooses or saves a revision.
export function Selection({ lab, review: r, close }: { lab: LabState; review: Review; close: () => void }) {
  const { leader, summary } = selectionPath(r)
  const [i, select] = useState(lab.editing && lab.entry && lab.index !== lab.current ? lab.index : leader)
  const c = r.candidates[i]
  const a = r.candidates[0]
  const line = (j: number) => proposalName(r, r.candidates[j], j)
  const picked = r.selected ?? r.pick
  const badge = (j: number) => {
    if (j === 0) return !picked ? '保留对照' : '对照'
    if (r.applied && j === picked) return '已采用'
    if (!r.applied && r.pick === j) return '建议采用'
    return j === leader ? '初筛提名' : '未提名'
  }
  const explain = !i
    ? '对照方案用于计算同一轮的增减。下一轮更换场景种子，分数只在本轮比较。'
    : c.gates.length
      ? c.gates.join('，') + '。'
      : i === leader
        ? '已通过本轮自动采用条件。'
        : '初筛未获提名，即使通过其余检查，也不会自动采用。'
  const clue = evidence(r, i)
  function preview(compare: boolean) {
    close()
    lab.preview(c.spec)
    if (compare) lab.dispatch({ kind: 'compare', key: clue.key })
    else {
      lab.focus(true)
      window.setTimeout(() => moveTo('test'), 350)
    }
  }
  return (
    <Modal
      width={618}
      icon={<Scale />}
      title={'第 ' + r.cycle + ' 轮 · 选版依据'}
      description={aims[r.goal] + '　·　' + r.tests + ' 局脚本　·　' + conclusion(r)}
      dismiss={close}
      footer={
        lab.playable ? (
          <div className="lc-proof-actions">
            {r.candidates.length > 1 && (
              <Btn icon={<GitCompareArrows />} onClick={() => preview(true)}>
                {clue.label}
              </Btn>
            )}
            <Btn kind="primary" icon={<ArrowUpRight />} onClick={() => preview(false)}>
              预览 {letters[i]} 案
            </Btn>
          </div>
        ) : (
          <Btn onClick={close}>回到画布</Btn>
        )
      }
    >
      <div className="lc-proof">
        <p>{summary}</p>
        <div className="lc-proof-list" role="group" aria-label="比较各案与选版条件">
          <div aria-hidden="true">
            <span>方案</span>
            <span>初筛分</span>
            <span>复验分</span>
            <span>常规通过</span>
            <span>结果</span>
          </div>
          {r.candidates.map((v, j) => (
            <button
              key={j}
              aria-pressed={j === i}
              aria-label={
                letters[j] +
                ' 案 ' +
                line(j) +
                '，初筛 ' +
                v.train.score +
                '，复验 ' +
                v.hold.score +
                '，常规通过 ' +
                v.hold.completed +
                ' / ' +
                v.hold.samples +
                '，' +
                badge(j)
              }
              onClick={() => select(j)}
            >
              <span>
                <strong>{letters[j]}</strong>
                {line(j)}
              </span>
              <span>{v.train.score.toFixed(1)}</span>
              <span>{v.hold.score.toFixed(1)}</span>
              <span>
                {v.hold.completed}/{v.hold.samples}
              </span>
              <span>{badge(j)}</span>
            </button>
          ))}
        </div>
        <section aria-live="polite">
          <h3>
            {letters[i]} · {line(i)}
            <span>{badge(i)}</span>
          </h3>
          <p>
            {i ? diffText(a.spec, c.spec) + '。' : ''}
            {c.note}
          </p>
          <dl>
            <div>
              <dt>与 A 案相比</dt>
              <dd>
                {i
                  ? '初筛 ' +
                    change(c.train.score, a.train.score) +
                    '，复验 ' +
                    change(c.hold.score, a.hold.score)
                  : '本轮基准'}
              </dd>
            </div>
            <div>
              <dt>删去一招</dt>
              <dd>
                只拨弦通关 {c.hold.noBack}/{c.hold.controlCount}，教学后只回身通关 {c.hold.noCast}/
                {c.hold.controlCount}
              </dd>
            </div>
            <div>
              <dt>动作取舍</dt>
              <dd>
                平均换招 {c.hold.changes.toFixed(1)} 次
                {c.forks ? '，' + c.forks.paired + ' 处可比，' + c.forks.trade + ' 处有取舍' : ''}
              </dd>
            </div>
            <div>
              <dt>复验判定</dt>
              <dd>{explain}</dd>
            </div>
          </dl>
        </section>
        <p className="lc-proof-end">
          每案初筛 {c.train.trained} 局，独立复验 {c.hold.trained} 局。两项各提升至少 1
          分并通过全部检查，才可自动采用。预览不会改写当前版。
        </p>
      </div>
    </Modal>
  )
}
