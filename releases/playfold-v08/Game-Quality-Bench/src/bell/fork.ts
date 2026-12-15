// The two continuations share every input up to one white bell. We change a single bit choice,
// release the controls for 24 ticks and use the same simulation as the actual game.
import { type Game } from './game.ts'
import { DASH, CAST, needed, phraseChoice, start, tick, openGate, handAt, tuned } from './game.ts'
import { type Spec, type Point } from './rules.ts'
import { attempt, pilot } from './pilot.ts'
export const drift = 24
export type Case = {
  at: number
  stage: number
  line: number
  place: string
  what: string
  important: number
  note: string
}
const dist = (a: Point, b: Point) => Math.round(Math.hypot(a.x - b.x, a.y - b.y))
export function finish(pre: Game, key: number, motion = 0) {
  const g = structuredClone(pre)
  tick(g, key | motion)
  const valid = g.completed === pre.completed + 1
  for (let i = 0; i < drift; i++) tick(g, 0)
  const full = g.marks.some(m => m.kind === 'harmony' && m.t > pre.t)
  const next =
    g.stage !== pre.stage || g.phase !== 'play'
      ? 0
      : dist(handAt(g), handAt(g.zone.phrases[g.step]?.start || g.zone.door))
  return {
    valid,
    full,
    next,
    fire: g.fire,
    charge: g.harmony,
    score: g.score - pre.score,
    hits: g.hits - pre.hits,
    falls: g.falls - pre.falls,
    key,
    game: g,
  }
}
function explain(j: ReturnType<typeof finish>, k: ReturnType<typeof finish>, what: string) {
  const [near, far] = j.next < k.next ? [j, k] : [k, j]
  const name = (f: typeof k) => (f.key === DASH ? '回身' : '拨弦')
  const gap = far.next - near.next
  const suffix = gap > 10 ? name(near) + '离' + what + '近 ' + gap + ' px' : '两处落点距' + what + '相近'
  if (k.hits !== j.hits || k.falls !== j.falls) {
    const safer = k.hits + k.falls < j.hits + j.falls ? k : j
    return { important: gap + 1100, note: suffix + '。这次只有' + name(safer) + '避开了受击或跌落。' }
  }
  if (k.full !== j.full) {
    const full = k.full ? k : j
    return {
      important: (full === far ? 900 : 400) + gap,
      note: suffix + '。' + name(full) + '能立即满奏，清潮并在受伤时回复一格心火。',
    }
  }
  if (k.charge !== j.charge) {
    const more = k.charge > j.charge ? k : j
    const bonus = Math.abs(k.charge - j.charge)
    const ready = more.charge >= 2 && Math.min(k.charge, j.charge) < 2
    const cap = what === '风门' && Math.min(k.charge, j.charge) >= 2
    return {
      important: (more === far ? (cap ? 110 : ready ? 1200 : 910) : 100) + gap,
      note:
        suffix +
        '。' +
        name(more) +
        '多留 ' +
        bonus +
        ' 格共鸣' +
        (ready ? '，下一步能直接静潮。' : cap ? '，不过过门只能带两格。' : '。'),
    }
  }
  return { important: gap, note: suffix + '。两次的共鸣相同，区别主要在下一跳的起点。' }
}
export function decisionPoints(spec: Spec, seed: number, inputs: number[], hard = false) {
  const g = start(spec, seed, hard),
    list: Case[] = []
  for (let i = 0; i < inputs.length; i++) {
    const key = inputs[i],
      action = key & (DASH | CAST),
      motion = key & ~(DASH | CAST)
    // Deliberately exclude buffered actions while the dash is still in motion.
    if (
      (action === DASH || action === CAST) &&
      g.phase === 'play' &&
      !g.frozen &&
      !g.dash &&
      g.echo &&
      needed(g) === 'either' &&
      tuned(g) &&
      !(g.input & (DASH | CAST))
    ) {
      const a = finish(g, DASH, motion),
        b = finish(g, CAST, motion)
      if (a.valid && b.valid) {
        const what = openGate(b.game) || g.stage !== b.game.stage ? '风门' : '下一处参考起点'
        const why = explain(a, b, what)
        if (phraseChoice(g)) why.note = 'J 让接下来两组铃保持静止。K 保留漂移，让第一波晚 1 秒。' + why.note
        list.push({ at: i, stage: g.stage, line: g.step, place: g.zone.name, what, ...why })
      }
    }
    tick(g, key)
  }
  return list
}

export const horizon = 8 * 60
export function advance(pre: Game, mask: number) {
  const count = Math.min(2, pre.zone.phrases.length - pre.step - 1)
  const target = count === 0 ? '走到风门' : count === 1 ? '再点亮一组铃' : '再点亮两组铃'
  const reached = (g: Game) =>
    count === 0
      ? g.stage > pre.stage || g.phase === 'route' || g.phase === 'gift' || g.phase === 'won'
      : g.completed >= pre.completed + 1 + count

  const g = structuredClone(pre)
  const steer = pilot('guide')
  const inputs: number[] = []
  // Both lanes receive an identical neutral tail. Stop immediately on reaching the goal, including
  // cases where the release itself crossed a gate, so a short leg is not charged extra elapsed time.
  const run = (mask: number) => {
    inputs.push(mask)
    tick(g, mask)
  }
  for (let k = 0; k <= drift && g.phase === 'play' && !reached(g); k++) run(k === 0 ? mask : 0)
  for (let k = 0; k < horizon && g.phase === 'play' && !reached(g); k++) run(steer(g))
  const won = reached(g)

  return {
    game: g,
    inputs,
    count,
    target,
    charge: g.harmony,
    score: g.score - pre.score,
    fire: g.fire,
    hits: g.hits - pre.hits,
    falls: g.falls - pre.falls,
    elapsed: g.t - pre.t,
    arrived: won,
    label: won ? (count === 0 ? '已过风门' : '已完成') : g.phase === 'fallen' ? '心火耗尽' : '推演超时',
  }
}
// Development diagnostic. A pair is comparable only if both policies reached the same objective.
// A lead must be at least 0.2 seconds, a score trade at least 100 points. Keep this separate
// from the random trials and the user's replay data.
export type ChoiceAudit = { points: number; paired: number; back: number; forward: number; trade: number }
export function auditChoices(spec: Spec, seed: number): ChoiceAudit {
  const inputs = attempt(spec, seed, 'guide', { record: true }).trace
  const points = decisionPoints(spec, seed, inputs)
  const g = start(spec, seed)
  const stats = { points: points.length, paired: 0, back: 0, forward: 0, trade: 0 }
  for (const p of points) {
    for (let i = g.t; i < p.at; i++) tick(g, inputs[i])
    const motion = inputs[p.at] & ~(DASH | CAST)
    const j = advance(g, motion | DASH),
      k = advance(g, motion | CAST)
    if (!j.arrived || !k.arrived) continue
    stats.paired++
    const d = j.elapsed - k.elapsed
    if (Math.abs(d) < 12) continue
    if (d > 0) stats.forward++
    else stats.back++
    if (Math.abs(j.score - k.score) >= 100 && Math.sign(j.score - k.score) === Math.sign(d)) stats.trade++
  }
  return stats
}
