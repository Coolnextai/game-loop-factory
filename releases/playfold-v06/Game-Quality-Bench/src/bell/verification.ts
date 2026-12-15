import { area, changes, defaults, names, signature, type Spec, type Route } from './rules.ts'
import { attempt, witness } from './pilot.ts'
import { proofOf, type Proof } from './review.ts'

export function verifyRoutes(spec: Spec, p?: Proof) {
  if (!p?.canal) return false
  return [p, p.canal].every((trace, i) => {
    const r = attempt(spec, trace.seed, 'guide', { record: true })
    return (
      r.result.route === (i === 0 ? 'garden' : 'canal') &&
      r.result.won &&
      !r.result.retries &&
      r.result.frames === trace.frames &&
      r.hash === trace.hash
    )
  })
}
function obstruction(s: Spec, route: Route) {
  if (witness(s, route)) return
  const traces = (route === 'garden' ? [7, 21, 33] : [12, 28, 44]).map(seed => attempt(s, seed, 'guide'))
  const worst = traces.sort((a, b) => a.result.completed - b.result.completed)[1]
  const stage = worst.result.stage,
    line = worst.step
  const zone = area(s, stage, route)
  const what = line >= zone.phrases.length ? '风门' : '第 ' + (line + 1) + ' 组'
  return {
    stage,
    line,
    route,
    label: (route === 'garden' ? '上行' : '下行') + ' · ' + zone.name + ' · ' + what,
  }
}
// Failure means the supported guide could not supply a proof. Never label a room impossible.
export function issue(s: Spec) {
  const places = [obstruction(s, 'garden'), obstruction(s, 'canal')].filter(c => !!c)
  return { places, note: '未取得双路线回放。' + places.map(c => c.label).join('、') + ' 附近需要试走。' }
}
export function repairDraft(base: Spec, locks: (keyof Spec)[]) {
  const why = issue(base)
  const seen = new Set([signature(base)])
  let checked = 0
  const plans: Partial<Spec>[] = []
  // Preserve authored islands, style and melody. Start with the smallest possible local edit.
  for (const factor of [0.75, 0.5, 0]) {
    const notes = base.notes
      .map(n => {
        if (
          !why.places.some(
            x =>
              x.stage === n.stage &&
              x.line === n.line &&
              (n.stage !== 2 || x.route === (n.route ?? 'garden')),
          )
        )
          return n
        return { ...n, dx: Math.round(n.dx * factor), dy: Math.round(n.dy * factor) }
      })
      .filter(n => n.dx || n.dy)
    plans.push({ notes })
  }
  plans.push(
    { radius: Math.max(48, base.radius) },
    { stay: Math.max(246, base.stay) },
    { dash: defaults.dash },
  )
  const forgiving = {
    radius: Math.max(50, base.radius),
    stay: Math.max(246, base.stay),
    pulse: Math.max(168, base.pulse),
    health: Math.max(5, base.health),
  }
  plans.push(forgiving, { ...forgiving, dash: defaults.dash })
  const smaller = base.notes
    .map(r => ({ ...r, dx: Math.round(r.dx / 3), dy: Math.round(r.dy / 3) }))
    .filter(n => n.dx || n.dy)
  plans.push(
    { notes: smaller },
    { notes: smaller, ...forgiving, dash: defaults.dash },
    { notes: [], ...forgiving, dash: defaults.dash },
    {
      notes: [],
      radius: defaults.radius,
      stay: defaults.stay,
      dash: defaults.dash,
      pulse: defaults.pulse,
      health: defaults.health,
      warning: defaults.warning,
    },
  )
  for (const patch of plans) {
    const spec = { ...base, ...patch }
    for (const k of locks) Object.assign(spec, { [k]: base[k] })
    const key = signature(spec)
    if (seen.has(key)) continue
    seen.add(key)
    checked++
    const proof = proofOf(spec)
    if (!proof) continue
    const altered = changes(base, spec)
      .map(c => names[c.key])
      .join('、')
    return {
      proof,
      spec,
      checked,
      note: why.note + '已尝试 ' + checked + ' 个调整，修改' + altered + '后，上行和下行都已跑通。',
    }
  }
  return {
    proof: undefined,
    spec: base,
    checked,
    note: why.note + (locks.length ? '已保留锁定项。' : '') + '可以在专业模式调整铃位、留影或冲刺。',
  }
}
