// The four earlier engines expose decisions from the same simulation as their review workers.
import { type Spec } from '../core/spec.ts'
import { type Revision } from '../core/project.ts'
import { forkInput, probe, questionFor } from '../core/choice.ts'
import { indexTrace, compare } from '../core/replay.ts'
import { demonstration } from '../core/footage.ts'
import { type Report, evaluate } from '../core/evaluate.ts'
import type { Trace } from '../runtime/runner.ts'

export function choiceReels(s: Spec, seed: number) {
  const q = questionFor(s)
  const lanes = [q.a, q.b].map((name, i) => {
    const inputs: number[] = []
    const result = forkInput(s, seed, !!i, inputs)
    const trace = { seed, inputs }
    const film = indexTrace(s, trace)
    return { s, name, film, result, trace }
  })
  const [a, b] = lanes
  const last = Math.max(a.film.length, b.film.length)
  const short = Math.min(a.film.length, b.film.length)
  const first = Math.min(short, Math.max(0, Math.min(a.result.start, b.result.start) - 54))
  const idx = a.trace.inputs.findIndex((x, i) => x !== b.trace.inputs[i])
  const next = idx < 0 ? Math.max(first, short - 55) : Math.max(first, Math.min(short, idx))
  const highlight = Math.min(last, Math.max(first, next) + Math.round(Math.max(0, short - next) * 0.54))
  const winner = a.result.score > b.result.score ? q.a : q.b
  const outcomes =
    a.result.valid && b.result.valid
      ? a.result.score === b.result.score
        ? s.kind === 'jump' && a.result.score === 0
          ? '两种策略都未落地'
          : '两种策略持平'
        : winner +
          (s.kind === 'rally'
            ? '用时更短'
            : s.kind === 'space'
              ? s.mission === 'escape'
                ? '离冰裂更远'
                : '余氧更多'
              : s.kind === 'grow'
                ? '结余更高'
                : !a.result.score || !b.result.score
                  ? '成功落地'
                  : '收集更多')
      : a.result.valid || b.result.valid
        ? '仅' + (a.result.valid ? q.a : q.b) + '完成目标'
        : '两条路线都未达成'
  return { lanes, last, first, next, highlight, outcomes, q }
}
export function editionReels(a: Revision, b: Revision, input?: Trace) {
  const trace = input || demonstration(a.spec)
  const { A, B, total, frame, change } = compare(a.spec, b.spec, trace)
  const highlight = Math.min(total, change ? frame + 45 : Math.round(total * 0.52))
  return {
    trace,
    last: total,
    first: 0,
    highlight,
    next: change ? frame : 0,
    outcomes: change ? '首次分歧 · ' + change : '本段按键没有产生行为分歧',
    lanes: [A, B].map((film, i) => ({ film, rev: i ? b : a })),
  }
}
// Small fixed sample for comparing existing versions only. Autopilot still runs its
// own optimization and independent validation. This measure never promotes a build.
const cache = new WeakMap<Spec, Report>()
export const maps = 6
export const startMap = 4007
export const scenarios = 18
export function choicesBySeed(s: Spec) {
  const rows = probe(s, scenarios, startMap).rows
  return ([1, -1, 0, null] as const)
    .map((outcome, i) => {
      const indexes = rows.flatMap((r, j) => (r.outcome === outcome ? [j + 1] : []))
      return { indexes, number: indexes.length, name: ['A 优', 'B 优', '持平', '未完成'][i] }
    })
    .filter(row => row.number)
}
export function quickReport(s: Spec): Report {
  const found = cache.get(s)
  if (found) return found
  const report = evaluate(s, maps, startMap)
  cache.set(s, report)
  return report
}
