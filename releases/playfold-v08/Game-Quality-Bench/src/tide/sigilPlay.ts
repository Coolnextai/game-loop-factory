import {
  type Sigil,
  type Orb,
  type Action,
  compile,
  openState,
  transition,
  objective,
  goalText,
  progress,
  actionText,
  symbols,
} from './sigil.ts'
import { findPath } from './seek.ts'

export type Tally = {
  room: number
  path: string
  resets: number
  undo: number
  attempts: number
  elapsed: number
}
export type BoardPlay = {
  s: Sigil
  index: number
  path: string
  states: Orb[]
  previous: Orb
  born: number
  changed: number
  won: boolean
  undo: number
  resets: number
  attempts: number
  direction: number
  blocked: boolean
}
export const orbit = (b: BoardPlay) => b.states[b.states.length - 1]
export const arena = (b: BoardPlay) => b.s.rooms[b.index]
export const shown = (path: string) => Array.from(path, k => symbols[k as Action]).join(' ')
export const exhausted = (b: BoardPlay) => !b.won && b.path.length >= arena(b).limit
export function startBoard(s: Sigil, index: number, t = 0): BoardPlay {
  const next = openState(compile(s.logic), s.rooms[index])
  return {
    s,
    index,
    path: '',
    states: [next],
    previous: next,
    born: t,
    changed: t,
    won: false,
    undo: 0,
    resets: 0,
    attempts: 0,
    direction: next.x <= 3 ? 1 : -1,
    blocked: false,
  }
}
export function playStep(b: BoardPlay, key: Action | 'undo' | 'reset', t: number): BoardPlay {
  const a = arena(b)
  const g = orbit(b)
  if (key === 'reset')
    return {
      ...startBoard(b.s, b.index, t),
      previous: g,
      undo: b.undo,
      resets: b.resets + 1,
      attempts: b.attempts,
      born: b.born,
    }
  if (key === 'undo') {
    if (!b.path) return b
    return {
      ...b,
      won: false,
      path: b.path.slice(0, -1),
      states: b.states.slice(0, -1),
      undo: b.undo + 1,
      previous: g,
      changed: t,
      blocked: false,
    }
  }
  if (exhausted(b) || b.won) return b
  const h = transition(compile(b.s.logic), a, g, key)
  if (h === g) return { ...b, blocked: true, changed: t, previous: g }
  return {
    ...b,
    path: b.path + key,
    previous: g,
    states: [...b.states, h],
    changed: t,
    won: objective(b.s.logic, a, h),
    direction: Math.sign(h.x - g.x) || b.direction,
    attempts: b.attempts + 1,
    blocked: false,
  }
}
export const goal = (b: BoardPlay) => goalText(b.s.logic, arena(b))
export const outcome = (b: BoardPlay) => progress(b.s.logic, arena(b), orbit(b))
export const recordBoard = (b: BoardPlay, t: number): Tally => ({
  room: b.index,
  path: b.path,
  resets: b.resets,
  undo: b.undo,
  attempts: b.attempts,
  elapsed: t - b.born,
})
export function nextStep(b: BoardPlay) {
  if (b.won) return '已经完成，可以去下一段。'
  if (exhausted(b)) return '步数用完了，撤回一步或重置本段。'
  const a = arena(b),
    left = a.limit - b.path.length
  const f = findPath(b.s.logic, a, left, 14000, orbit(b))
  if (!f.path)
    return f.stopped ? '搜索到了计算上限。试试撤回一步再提示。' : '余下步数内无法完成，试试撤回一步。'
  const k = f.path[0] as Action
  const tip = k === '>' ? '向右一格' : k === '<' ? '向左一格' : actionText(b.s.logic, k)
  return '试试 ' + symbols[k] + '，' + tip + '。从这里最快还需 ' + f.path.length + ' 步。'
}
export function directions(b: BoardPlay, t: number) {
  if (b.won) return '星台已点亮，回到冒险'
  if (exhausted(b)) return '步数已用完　L 撤回一步　空格 重置星台'
  if (b.blocked && t - b.changed < 40) return '已经到边缘了。这一步不计入步数。'
  return goal(b) + '　·　余 ' + (arena(b).limit - b.path.length) + ' 步'
}
