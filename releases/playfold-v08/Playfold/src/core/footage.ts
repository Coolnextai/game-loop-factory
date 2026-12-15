import { type Spec, has, clamp } from './spec.ts'
import { replay } from './play.ts'
import { robotTrace, indexTrace } from './replay.ts'
import type { Revision } from './project.ts'
import { cast } from './planner.ts'
export { cast }
function take(s: Spec) {
  const order =
    s.kind === 'space'
      ? s.mission === 'flight'
        ? [1, 2, 0]
        : s.mission === 'escape' || has(s, 'flare') || s.rules.some(r => r.on === 'evade')
          ? [0, 2, 1]
          : has(s, 'rail')
            ? [2, 1, 0]
            : [1, 2, 0]
      : s.kind === 'grow'
        ? s.mission === 'garden' || has(s, 'regrow')
          ? [2, 1, 0]
          : [1, 0, 2]
        : s.kind === 'rally'
          ? s.mission === 'drift'
            ? [1, 2, 0]
            : has(s, 'shared')
              ? [2, 0, 1]
              : [0, 1, 2]
          : has(s, 'double')
            ? [0, 2, 1]
            : has(s, 'glide')
              ? [2, 1, 0]
              : [1, 2, 0]
  let first
  for (const policy of order) {
    const t = robotTrace(s, 0, policy)
    if (!first || t.meta.progress > first.meta.progress) first = t
    if (t.meta.win) return t
  }
  return first!
}
const cache = new WeakMap<Spec, ReturnType<typeof take>>()
export function demonstration(s: Spec) {
  if (!cache.has(s)) cache.set(s, take(s))
  return cache.get(s)!
}
export function shot(s: Spec) {
  const t = demonstration(s)
  const moment =
    s.kind === 'space'
      ? s.mission === 'flight'
        ? 166
        : s.mission === 'escape'
          ? 133
          : s.rules.some(r => r.on === 'evade')
            ? 146
            : has(s, 'rail')
              ? 68
              : has(s, 'flare')
                ? 136
                : 154
      : s.kind === 'grow'
        ? (s.mission === 'garden' ? 8 : has(s, 'order') ? 5 : 3) * 24
        : s.kind === 'rally'
          ? s.mission === 'drift'
            ? 82
            : has(s, 'shared')
              ? 284
              : 105
          : s.mission === 'stamp'
            ? 69
            : has(s, 'glide')
              ? 61
              : has(s, 'double')
                ? 51
                : 33
  return replay(s, t.inputs, Math.min(moment, t.inputs.length))
}
export function pairReels(a: Revision, b: Revision) {
  const left = demonstration(a.spec),
    right = demonstration(b.spec)
  const A = indexTrace(a.spec, left),
    B = indexTrace(b.spec, right)
  const total = Math.max(A.length, B.length)
  const highlight = clamp(
    { space: 143, jump: 53, grow: 120, rally: 223 }[a.spec.kind],
    0,
    Math.max(0, Math.min(A.length, B.length) - 1),
  )
  return { A, B, left, right, total, highlight, change: '', frame: 0 }
}

import { compare } from './replay.ts'
import { probe, choiceTrace, questionFor } from './choice.ts'
import { type Project, lookup, type ExperimentLog, refName } from './project.ts'
import type { Trace } from '../runtime/runner.ts'
// Locate an observed change on a holdout map. The two inputs that establish a choice
// are measured separately. The viewer replays one of them identically on both sides.
export type EvidenceScene = {
  a: string
  b: string
  trace?: Trace
  source?: string
  startAt?: number
  explanation?: string
}
export function evidenceScene(p: Project, experiment: ExperimentLog): EvidenceScene {
  const v = lookup(p, experiment.startId)!,
    w = lookup(p, experiment.revision!)!
  const a = v?.id || p.active,
    b = w?.id || p.versions.find(r => r.id !== a)!.id
  const hold = experiment.holdout
  if (!hold || !w || !v) return { a, b }
  if (experiment.goal === 'depth') {
    const names = questionFor(v.spec)
    const A = probe(v.spec, 20, hold.base.offset),
      B = probe(w.spec, 20, hold.base.offset)
    const i = A.rows.findIndex((row, i) => row.outcome && row.outcome === -(B.rows[i].outcome || 0))
    if (i >= 0) {
      const base = A.rows[i],
        final = B.rows[i]
      const describe = (x: typeof base) =>
        (x.outcome === 1 ? names.a : names.b) + '占优（' + x.a.label + ' / ' + x.b.label + '）'
      const inputs = [choiceTrace(v.spec, base.seed, false), choiceTrace(v.spec, base.seed, true)]
      for (const trace of inputs) {
        const index = compare(v.spec, w.spec, trace)
        if (index.change)
          return {
            a,
            b,
            source: '复验 · ' + (trace === inputs[0] ? names.a : names.b),
            trace,
            startAt: index.frame,
            explanation:
              '场景 ' +
              base.seed +
              ' · ' +
              names.a +
              ' / ' +
              names.b +
              '　' +
              refName(v) +
              ' ' +
              describe(base) +
              '，' +
              refName(w) +
              ' ' +
              describe(final) +
              '。两条路线独立计分，画面同步复播同一组操作。',
          }
      }
    }
  }
  // Prefer a changed completion or damage count, then a changed score or clock.
  const sampled = hold.base.samples
    .map((x, i) => {
      const y = hold.final.samples[i]
      const gain = y
        ? (Number(y.win) - Number(x.win)) * 1000 +
          (x.errors - y.errors) * 20 +
          (y.score - x.score) +
          (x.frames - y.frames) / 60
        : 0
      return { x, y, gain }
    })
    .sort((a, b) => b.gain - a.gain)
  for (const { x, y } of sampled.slice(0, 8)) {
    if (!y) continue
    const trace = robotTrace(w.spec, y.seed, y.policy)
    const index = compare(v.spec, w.spec, trace)
    if (index.change)
      return {
        a,
        b,
        trace: { inputs: trace.inputs, seed: trace.seed },
        source: '复验 · ' + cast(w.spec)[y.policy],
        startAt: index.frame,
        explanation:
          '复验场景 ' +
          x.seed +
          '，把 ' +
          refName(w) +
          ' 的「' +
          cast(w.spec)[y.policy] +
          '」输入同时交给两版，定位到首次分歧。这一局仅用于解释变化。',
      }
  }
  return { a, b }
}
