import { type Game, type Mark, tick, practice, windowRadius } from './game.ts'
import { area, type Route, type Spec } from './rules.ts'
import { type Session, verifyTake, revisit, unpack } from './session.ts'

export const errors = {
  miss: ['琴弦偏离', '先把分身留在整组铃的外侧。移动到另一边，等每一枚铃都亮起再收弦。'],
  warn: [
    '收弦方式',
    '先用 J 留影。点亮金铃后按 K 留在前方，蓝铃再按 J 回到起点。收错时分身还在，可以马上改。',
  ],
  wait: ['错过节拍', '看风铃外圈，缩到白色刻度时再收弦。两格共鸣也可以用 L 暂停节拍。'],
  expire: ['留影消散', '先看好落点再冲刺。想多留一点调整时间，可以消耗两格共鸣静潮。'],
  hurt: ['潮声命中', '看预警的位置，提前跳开，或在浪头经过时用冲刺穿潮。'],
  fall: ['落点失足', '靠近边缘长按跳跃再冲刺。分身还在时，按 J 能回到原位。'],
} as const
export type Issue = keyof typeof errors
export type Incident = { kind: Issue; stage: number; route: Route; line: number; at: number; from: number }
export type StartingPoint = Pick<Game, 'spec' | 'stage' | 'route' | 'seed' | 'hard'>
export const isIssue = (mark: Mark): mark is Mark & { kind: Issue } => Object.hasOwn(errors, mark.kind)
// Ignore recovered mistakes. Return at most the last missing beat on the unfinished phrase.
export function incident(g: Game): Incident | undefined {
  let point: (Mark & { kind: Issue }) | undefined
  let begin = 0
  for (let i = g.marks.length - 1; i >= 0; i--) {
    const m = g.marks[i]
    if (m.stage !== g.stage || m.kind === 'arrival' || m.kind === 'good') {
      begin = m.t
      break
    }
    if (!point && isIssue(m)) point = m
  }
  if (!point || (g.phase !== 'play' && g.phase !== 'fallen') || point.t <= begin) return
  return {
    kind: point.kind,
    at: point.t,
    stage: point.stage,
    route: g.route,
    line: point.n,
    from: Math.max(begin, point.t - 108),
  }
}
export function beforeIssue(start: StartingPoint, inputs: number[], event: Incident) {
  const g = practiceInput(start, inputs, event.from)
  if (
    g.t !== event.from ||
    g.phase !== 'play' ||
    g.stage !== event.stage ||
    g.route !== event.route ||
    g.step !== event.line
  )
    throw new Error('这个位置已经改变，请从本段重新开始。')
  return g
  function practiceInput(point: StartingPoint, keys: number[], n: number) {
    const game = practice(point.spec, point.stage, point.route, point.seed, point.hard)
    for (let i = 0; i < n && i < keys.length; i++) tick(game, keys[i])
    return game
  }
}
export const placeName = (spec: Spec, i: Incident) => {
  const z = area(spec, i.stage, i.route)
  return z.name + ' · ' + (z.phrases.length <= i.line ? '风门' : '第 ' + (i.line + 1) + ' 组')
}
export function friction(s: Session) {
  if (s.assisted || s.frames < 120 || !verifyTake(s)) return
  return incident(revisit(s))
}
// A local proposal moves only the missed phrase, and no more than 24px per axis.
// Reconstruct the exact failed segment from the simulation's miss effect, including buffered releases.
export function alignProposal(s: Session, event: Incident) {
  if (event.kind !== 'miss' || s.assisted) return
  const game = practice(s.spec, 0, 'garden', s.seed, s.hard)
  const keys = unpack(s.inputs)
  for (let i = 0; i < event.at && i < keys.length; i++) tick(game, keys[i])
  if (
    game.stage !== event.stage ||
    game.step !== event.line ||
    game.route !== event.route ||
    !game.spots.length
  )
    return
  const fx = game.events.find(e => e.t === event.at && e.kind === 'miss')
  if (!fx?.a) return
  const a = fx.a,
    b = { x: fx.x, y: fx.y },
    dx = b.x - a.x,
    dy = b.y - a.y
  const d = dx * dx + dy * dy
  if (d < 60 * 60) return
  const misses = game.spots
    .map(p => {
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / d))
      const x = a.x + dx * t - p.x,
        y = a.y + dy * t - p.y
      return { x, y, d: Math.hypot(x, y) }
    })
    .sort((a, b) => b.d - a.d)
  const max = misses[0]
  if (max.d <= windowRadius(game) || max.d > windowRadius(game) + 54) return
  const scale = Math.min(24, max.d - windowRadius(game) + 3) / max.d
  const { stage, line, route } = event
  const matches = (n: Spec['notes'][number]) =>
    n.stage === stage && n.line === line && (stage !== 2 || (n.route ?? 'garden') === route)
  const old = s.spec.notes.find(matches)
  const adjust = (n: number, limit: number) => Math.min(limit, Math.max(-limit, Math.round(n)))
  const x = adjust((old?.dx ?? 0) + max.x * scale, 85)
  const y = adjust((old?.dy ?? 0) + max.y * scale, 78)
  if (x === (old?.dx ?? 0) && y === (old?.dy ?? 0)) return
  const moved = s.spec.notes.filter(n => !matches(n))
  if (x || y) moved.push({ stage, line, dx: x, dy: y, ...(stage === 2 ? { route } : {}) })
  return moved.sort(
    (a, b) =>
      a.stage - b.stage || a.line - b.line || Number(a.route === 'canal') - Number(b.route === 'canal'),
  )
}
