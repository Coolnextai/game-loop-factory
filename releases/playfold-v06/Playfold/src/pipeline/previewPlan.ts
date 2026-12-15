import { wantsVoyage } from '../tide/voyage.ts'
import { requestFrom, selectOrder, useClassic, explicitLimits } from './producer.ts'
import { family } from './flightLab.ts'
import { type DraftLab } from './directions.ts'
import { wantsDiscussion, firstQuestion } from './intake.ts'
import { type Request, localOrder } from './plan.ts'
import { createLine, type Line } from './line.ts'

// Work entirely in memory, with the production order schema and no jobs, ids to persist or deliveries.
export type Planning = { line?: Line; issue?: string; classic?: boolean }
export type AdvancedPlan = {
  request: Partial<Request>
  lab?: DraftLab
  other?: DraftLab
  n: number
  layout: Line['layout']
  book?: Line['book']
}
// A selected classic branch keeps both its letter and its own blockout on commit.
export function classicSelection(request: Request, index = 0) {
  const initial = localOrder(request)
  const first = initial.rank[index]
  if (
    !first ||
    first === initial.design.main ||
    !useClassic(request.brief) ||
    wantsVoyage(request.brief) ||
    family(request.brief) === 'wind'
  )
    return { q: request, order: initial }
  const q = { ...request, first, branches: initial.rank }
  return { q, order: { ...localOrder(q), rank: initial.rank } }
}
export function planPreview(brief: string, settings: Partial<Request>, lab?: DraftLab, index = 0): Planning {
  if (!brief) return {}
  if (brief.length > 600) return { issue: '对话合并后超过 600 字，请精简一些。' }
  if (brief.length < 3) return { issue: '再描述一点玩法，我就能分派任务。' }
  const unsupported = explicitLimits(brief)
  if (unsupported) return { issue: unsupported }
  if (wantsDiscussion(brief)) return { issue: firstQuestion }
  try {
    const { q, order: initial } = classicSelection(
      requestFrom(brief, settings, settings.mode),
      lab ? 0 : index,
    )
    const order = selectOrder(initial, lab, index, brief)
    const base = createLine(q, { ...order, workflow: 'staged' }, 'tide-plan', 0)
    const line = lab ? ('stats' in lab ? { ...base, lab } : { ...base, air: lab }) : base
    return { line, classic: wantsVoyage(brief) || (useClassic(brief) && family(brief) !== 'wind') }
  } catch (e) {
    return { issue: e instanceof Error ? e.message : '无法分派制作任务，请再补充一句。' }
  }
}
export const productionMode = (q: Request) =>
  q.mode === 'director'
    ? '核心玩法、切片复测与选版时确认'
    : q.mode === 'pro'
      ? '逐项执行，手动选择实验'
      : '自动制作，最多进化 ' + q.rounds + ' 轮'
