import { type Voyage } from '../../tide/voyage.ts'
import { type ChartSet, course, observeRule } from './agency.ts'
import { problems, recoveryIssues } from './invention.ts'

// A second, disjoint panel is used once, after nomination. It never ranks or
// generates hypotheses, nor does it give a rejected runner-up another chance.
export const stressCourse = (v: Voyage, no: number, exclude: ChartSet) =>
  course(
    v,
    Array.from({ length: 36 }, (_, i) => 3000 + 40 * no + i),
    exclude,
  )
export function stressEvidence(v: Voyage, trial: Voyage, set: ChartSet) {
  const plain = observeRule(set)
  const a = v.weave ? observeRule(set, v.weave) : plain
  const b = observeRule(set, trial.weave)
  const veto = problems(a, b, plain, true)
  if (v.weave?.otherwise && trial.weave) veto.push(...recoveryIssues(a, b, v.weave, trial.weave, true))
  if (set.length < 96) veto.push('可用的跨图样本不足')
  return { before: a.counts, after: b.counts, plain: plain.counts, veto }
}
