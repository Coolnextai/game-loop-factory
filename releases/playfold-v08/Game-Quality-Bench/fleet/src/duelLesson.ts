import { createDuel, stepDuel, neutral, dist, intercept, type Control, type Skirmish } from './duel.ts'
import type { Spec } from './rules.ts'

// A separate simulator, never a campaign checkpoint or a measured run.
// The practice deck holds position and slows briefly near each input window.
export const lessons = ['回波', '借尾流', '联动'] as const
export type Practice = {
  s: Skirmish
  index: number
  tries: number
  first: number
  hit: number
  miss: number
  pressed: boolean
}
export function practice(d: Spec, index = 0, tries = 0): Practice {
  const s = createDuel(d)
  // No artificial success. All hits and rewards must be produced by the normal step.
  s.danger = index === 0 ? 54 : 99999
  if (index === 1) s.tick = 236
  if (index === 2) {
    s.charge = 1
    s.last = 0
  }
  return { s, index, tries, first: s.tick, hit: 0, miss: 0, pressed: false }
}
export function opportunity(l: Practice) {
  if (l.miss || l.hit) return false
  const s = l.s
  if (l.index === 0) return !s.guard && s.bolts.some(b => b.kind === 'gold' && dist(b, s) < 10)
  if (l.index === 1) return !!intercept(s)
  return s.tick > 28
}
export function prompt(l: Practice, touch: boolean) {
  const i = l.index
  if (l.miss) return [l.pressed ? '早了一点，等信号再试' : '错过了，再来一次', '保持航向，无需移动']
  if (l.hit)
    return [
      ['回波命中', '已截获航迹', '邻舰收到信号'][i],
      ['反弹碎片，同时为联动蓄能', '按住脉冲借尾流，还能击散碎片', '破障、远传航迹或留能自修'][i],
    ]
  const key = touch ? ['点按回波', '点按侧闪', '点按联动'] : ['按 Q 回波', '按空格侧闪', '按 E 联动']
  if (opportunity(l))
    return [
      key[i] + '　·　现在',
      ['金色碎片近身', '松开方向键，迎着水滴借尾流', '消耗一格蓄能，清理两侧碎片'][i],
    ]
  return [
    ['等金色碎片靠近', '等待水滴沿红线接近', '已蓄能一格'][i],
    ['舰体自动保持航向，亮起提示再回波', '水滴无法反弹，亮起提示再侧闪', '呼叫邻舰联动'][i],
  ]
}
export function stepPractice(l: Practice, c: Control) {
  const s = l.s
  const input = neutral()
  if (!l.hit && !l.miss) {
    if (l.index === 0) input.guard = !!c.guard
    if (l.index === 1) input.dash = !!c.dash
    if (l.index === 2) input.relay = !!c.relay
    if (input.guard || input.dash || input.relay) l.pressed = true
  }
  stepDuel(s, input)
  if (!l.hit && !l.miss) {
    if ([s.parries, s.skims, s.calls][l.index]) l.hit = s.tick
    else if (s.hurt || s.tick - l.first > [184, 169, 350][l.index]) l.miss = s.tick
  }
  if (l.hit && s.tick - l.hit >= 79) return l.index === 2 ? 'done' : 'next'
  if (l.miss && s.tick - l.miss >= 56) return 'again'
  return 'play'
}
