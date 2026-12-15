import { fingerprint, type Axis } from '../../tide/design.ts'
import type { Line } from '../line.ts'
import { currentBook, inspectReceipt } from '../production.ts'
import { verified, playerDirection } from '../enjoy.ts'
import { contrast, suggestedSignal, type Sight } from './sight.ts'
import { grade, rubric, failedGates } from './review.ts'
import { recommend } from './gate.ts'

export type Guidance = {
  axis: Axis
  reason: string
  source: 'manual' | 'blind' | 'receipt' | 'render' | 'script' | 'review'
}
// The same rule feeds the inspector and the next automatic round. An actual
// player issue takes priority over a renderer or scripted play hypothesis.
export function guideBench(p: Line, sight?: Sight, poll = playerDirection(verified(p), p.d)): Guidance {
  const book = currentBook(p)
  const m = p.versions[0].results
  const point = recommend(p.d, m, sight, book.spec?.cue)
  if (failedGates(book.review).includes('g2'))
    return {
      source: 'review',
      axis: 'depth',
      reason: '人工评审未验证核心动作，先复查不同输入是否产生实际后果',
    }
  const recent = p.observed.find(r => fingerprint(r.d) === fingerprint(p.d) && r.axis !== 'like')
  if (recent && recent.axis !== 'like')
    return { source: 'manual', axis: recent.axis, reason: '从本版最近的试玩反馈定位问题' }
  if (poll.preferred.length || poll.weak)
    return {
      source: 'blind',
      axis: poll.weak ?? point.axis,
      reason: poll.preferred.length
        ? '同组盲测支持其他版本，优先复验其规则'
        : '同组反馈提示这一项偏弱，继续验证',
    }
  const receipts = [inspectReceipt(book, 'original'), inspectReceipt(book, 'repeat')]
  if (receipts.some(r => r.independent === false))
    return { source: 'receipt', axis: 'level', reason: '独立完成率未达标，优先调整路线与引导' }
  if (receipts.some(r => r.willing === false))
    return { source: 'receipt', axis: 'loop', reason: '续玩意愿未达标，优先检查重试和奖励取舍' }
  // Only a complete, version-bound manual assessment may steer a recommendation.
  // A score cannot make an edit pass the machine checks or the production gate.
  if (book.review) {
    const result = grade(book.review.ratings)
    const axes: Record<string, Axis> = {
      D01: 'loop',
      D02: 'depth',
      D03: 'level',
      D04: 'level',
      D05: 'level',
      D06: 'art',
      D07: 'art',
      D08: 'content',
      D10: 'loop',
    }
    if (result.Q !== null && !result.priority) {
      const low = rubric.dims
        .filter(d => axes[d.id] && result.scores[d.id]! < 3)
        .sort((a, b) => (3 - result.scores[b.id]!) * b.w - (3 - result.scores[a.id]!) * a.w)[0]
      if (low)
        return {
          source: 'review',
          axis: axes[low.id],
          reason: '本版人工评审中' + low.name + '为 ' + result.scores[low.id] + ' / 4，建议针对这一项复测',
        }
    }
  }
  const first = contrast(sight, p.d)
  const optimized = suggestedSignal(p.d, sight)
  if (optimized && first && point.axis === 'art')
    return {
      axis: 'art',
      source: 'render',
      reason: '预警对照初筛提高 ' + (optimized.percent - first.percent) + ' 个百分点，下一轮独立复验',
    }
  return { ...point, source: 'script' }
}
export const focusOf = (g: Guidance) => (g.source === 'blind' || g.source === 'manual' ? undefined : g.axis)
