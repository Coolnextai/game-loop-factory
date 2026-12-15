import { complete, creatorIssue, type Line, writeEvent, start, gate, pending } from '../line.ts'
import { edition, currentBook, saveBook } from '../production.ts'
import { fingerprint, type Axis } from '../../tide/design.ts'
import { type LocalReading, cueReceipt, validateSight } from './sight.ts'
import { grade, failedGates, validateReview, type Review } from './review.ts'
import { type QualityReport } from './report.ts'

// Separate from the production receipt. A score cannot sign off a game.
export function recordReview(p: Line, review: Review) {
  if (p.job || !edition(p)) throw Error('请先完成本轮制作。')
  validateReview(review, edition(p))
  const result = grade(review.ratings)
  const book = { ...currentBook(p), edition: edition(p), review }
  if (failedGates(review).length) delete book.issued
  return writeEvent(
    { ...p, book },
    ['audit'],
    '质量 Bench · 人工评审',
    result.status +
      (result.Q == null ? '' : ' · Q ' + result.Q + '/100') +
      '。评审仅对应本版，不替代独立试玩和生产验收。',
  )
}

export function recordBench(p: Line, report: QualityReport) {
  const local = report.local
  if (!local || report.edition !== edition(p) || local.id !== fingerprint(p.d))
    throw Error('请在同一版本完成复测。')
  const book = currentBook(p)
  const pixel = cueReceipt(local.sight, p.d)
  const changed = saveBook(p, {
    ...book,
    edition: report.edition,
    local,
    ...(pixel ? { original: { ...book.original, ...pixel } } : {}),
  })
  return writeEvent(
    changed,
    ['audit', 'trial'],
    'Game Quality Bench',
    report.pair.after.clears +
      '/' +
      report.pair.after.played +
      ' 局脚本通关' +
      (pixel ? ' · 两组预警轮廓最低 ' + pixel.pixels + '%' : '') +
      (local.warm ? ' · 本机 P95 ' + local.warm.frame + ' ms' : '') +
      '。设备与真人验收单独记录。',
  )
}

export function evolveFromBench(p: Line, id: string, local?: LocalReading, axis?: Axis, limit = 1) {
  if (!id || edition(p) !== id || (local && local.id !== fingerprint(p.d)))
    throw Error('当前版本已变化，请重新复测。')
  if (p.paused || p.job || gate(p) || pending(p)) throw Error('请先完成或确认当前轮次。')
  if (local?.sight) validateSight(local.sight, p.d)
  if (p.order.workflow !== 'staged') throw Error('请在 AI 制作人节点另存为新管线，再用 Bench 进化。')
  return start(p, { kind: 'study', pin: axis, limit, sight: local?.sight })
}

export function createIssue(p: Line) {
  if (p.job) return '正在制作，请等当前任务完成。'
  if (p.paused) return '当前任务已暂停，请先完成或结束任务。'
  if (gate(p)) return '请先确认导演检查点。'
  if (pending(p)) return '请先完成当前选版。'
  if (!complete(p)) return '先完成白模、实机合成与平行试玩。'
  return creatorIssue(p)
}
export function createMechanic(p: Line, limit = 1) {
  const issue = createIssue(p)
  if (issue) throw Error(issue)
  return start({ ...p, creation: true }, { kind: 'study', limit, pin: 'depth', invent: true })
}
export { creationIntent } from './inventionProof.ts'
// Reading a report must never schedule edits. Require an explicit imperative.
export function benchIntent(text: string) {
  const s = text.trim()
  if (!/(?:\bbench(?:mark)?\b|质量评估|质量报告|六维评测|六维质量|质量基准|质量复测|质量评测)/i.test(s))
    return
  if (
    /不要|不用|先不|别|暂停|停止|取消|不想|不需要|没有|不做|不改|只看|仅看|怎么|能否|是否|什么|多少|为何|为什么|[吗呢?？]/.test(
      s,
    )
  )
    return 'read'
  if (/优化|进化|改进|迭代/.test(s)) return 'evolve'
  if (/复测|运行|执行|跑|重新评估|重新评测/.test(s)) return 'measure'
  return 'read'
}
