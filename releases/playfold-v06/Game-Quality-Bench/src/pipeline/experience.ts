// A design brief is converted into falsifiable gameplay checks. None of these
// behavioral probes is a substitute for a player's preference or a win rate estimate.
import {
  type Sigil,
  type Action,
  compile,
  transition,
  openState,
  actions,
  findPath,
  objective,
  solves,
} from '../tide/sigil.ts'
import { reactive } from '../tide/seek.ts'
import { type Wind, replayFlight, shiftChoices } from '../tide/wind.ts'
import { flightStudy, naive } from '../tide/aerobatics.ts'
import { investigate } from './trial.ts'
export const traits = {
  craft: '观察有回报',
  rescue: '失误能补救',
  freedom: '多种解法',
} as const
export type Trait = keyof typeof traits
export type Aim = Trait[]
export const allTraits = Object.keys(traits) as Trait[]
export const challenges: Record<Trait, string> = {
  craft: '我希望看准时机和目标才有优势，别让乱按轻松通过。',
  rescue: '希望失误能补救，走错或慢一点也有机会继续。',
  freedom: '想试多种解法，同一关至少有两种走法。',
}
export function askedAim(text: string): Aim {
  const words = text.replace(/不(?:要|用|想要|想|需要)(?:太多)?(?:多种解法|多解|高容错|给补救机会)/g, '')
  const flags: Record<Trait, RegExp> = {
    craft:
      /别靠运气|无脑|乱按|瞎按|乱点|乱跳|瞎点|蒙过|瞎蒙|随便按|靠运气|观察有回报|预判|时机|练习.{0,3}(?:值得|回报|有用)|越练|熟能生巧|掌握规律|发现规律|摸清规律|看懂规律|上手容易.{0,3}精通难|靠技术|操作有(?:用|回报)|看准|按对|有技巧|技术含量|技术流|手速|高手更强|记住规律|有策略|练会/,
    rescue:
      /容错(?!低)|纠错|宽容|失误|慢一点|手残|挽回|挽救|反悔|补救|救回来|走错|按错|按慢|回旋余地|来得及|犯错|容许出错|翻盘|改错|补回来|挽回|救场|原谅玩家|新手友好/,
    freedom:
      /多(?:条|种|个|样|解|线|路|重)(?:通关|走|解|路|选|策|过|玩|达成|操|$)|多解|不止一种|两种(?:过|走|解|路|操)|不同解法|不同走法|多样化|选择空间|不唯一|解法自由|不只一条|多条路径|另一条路|殊途同归|多样的解法|多种方法|策略自由|自由度|分岔|取舍|权衡|不同打法|鼓励探索/,
  }
  return allTraits
    .filter(
      k =>
        flags[k].test(words) && !(k === 'rescue' && /低容错|不能失误|一次失误就|不容错|不能补救/.test(text)),
    )
    .sort((a, b) => words.search(flags[a]) - words.search(flags[b]))
}
export function aimFor(text: string, previous?: Aim) {
  const request = askedAim(text)
  const inherited =
    /(重新想|清空|完全不同|自由发挥|不保留|从头|换目标|只要|只想要|只做|只试|去掉体验目标|取消体验目标)/.test(
      text,
    )
      ? []
      : previous || []
  return [...new Set([...request, ...inherited])].slice(0, 2)
}
export function verifyAim(v?: Aim) {
  if (
    v !== undefined &&
    (!Array.isArray(v) ||
      v.length > 2 ||
      !v.length ||
      new Set(v).size !== v.length ||
      v.some(k => !allTraits.includes(k)))
  )
    throw Error('体验目标无效。')
}
export const aimLabel = (a?: Aim) => a?.map(k => traits[k]).join('、') || ''
export type Reading = { value: number; ok: boolean; result: string; how: string; worry: string }
type Mechanic = Sigil | Wind
const countText = (n: number, total: number) => n + ' / ' + total
const attempts = 18
function craft(x: Mechanic, extra: boolean): Reading {
  let control = 0,
    luck = 0
  const wind = 'law' in x
  if (!extra) {
    if (wind) {
      const a = flightStudy(x)
      control = a.adapt
      luck = a.noise
    } else {
      const a = investigate(x)
      control = a.goal
      luck = a.wander
    }
  } else
    for (let j = 0; j < 3; j++)
      for (let n = 0; n < 6; n++) {
        if (wind) {
          control += Number(naive(x, j, n, 'adapt', 1).done)
          luck += Number(naive(x, j, n, 'random', 1).done)
        } else {
          const a = x.rooms[j],
            seed = 31973 * (1 + n) + j * 139 + 8131
          control += Number(solves(x.logic, a, reactive(x.logic, a, a.limit, 'goal', seed)))
          luck += Number(solves(x.logic, a, reactive(x.logic, a, a.limit, 'wander', seed)))
        }
      }
  const gap = control - luck
  const how =
    (wind ? '按风环位置起跳和发力，另用随机按键' : '只追当前目标，另用随机走法') +
    '，各试 18 次。前者多过至少 4 次且随机通过不超过 4 次。'
  return {
    value: (gap - luck * 0.45) / attempts,
    ok: gap >= 4 && luck <= 4,
    result: (wind ? '看位置' : '追目标') + '通过 ' + control + ' 次，随机 ' + luck + ' 次',
    how,
    worry:
      gap < 4
        ? '主动观察的优势还不够明显。'
        : luck > 4
          ? '随机操作仍能频繁通过。'
          : '可能只是脚本恰好适应了规则，还需要玩家验证。',
  }
}
function puzzle(s: Sigil, k: Trait, extra: boolean): Reading {
  const m = compile(s.logic)
  let open = 0,
    total = 0,
    limited = 0,
    wins = 0,
    fall = 0
  for (const a of s.rooms) {
    const path = a.witness
    const mid = Math.floor(path.length / 2)
    const picks = extra
      ? [...Array(path.length).keys()].filter(i => i !== 0 && i !== mid && i !== path.length - 1).slice(0, 2)
      : [0, mid]
    for (const t of picks) {
      total++
      let g = openState(m, a)
      for (const key of path.slice(0, t)) g = transition(m, a, g, key as Action)
      const right = transition(m, a, g, path[t] as Action)
      const visible = (s: typeof g) => [s.x, s.y, s.bits, s.bank].join('/')
      const seen = new Set([visible(g), visible(right)])
      let alternate = false
      for (const key of actions) {
        const h = transition(m, a, g, key)
        if (seen.has(visible(h))) continue
        seen.add(visible(h))
        if (objective(s.logic, a, h)) {
          alternate = true
          continue
        }
        const q = findPath(s.logic, a, a.limit - t - 1, 1500, h)
        if (q.stopped) {
          limited++
          continue
        }
        if (q.path && q.path.length + t + 1 === path.length) alternate = true
        if (q.path && q.path.length + t + 1 === path.length) continue
        // A recoverable slip requires a detour. Another shortest move is not a mistake.
        fall++
        if (q.path && q.path.length + t + 1 <= path.length + 2) wins++
      }
      if (alternate) open++
    }
  }
  const slack = limited ? ' 另有 ' + limited + ' 次达到计算上限，未计作通过。' : ''
  if (k === 'rescue') {
    const value = wins / Math.max(1, fall + limited)
    return {
      value,
      ok: wins >= 3 && value >= 0.8,
      result: '绕行两步内能补救 ' + countText(wins, fall + limited),
      how: '走一步次优动作，不撤回。多用不超过两步能过关的情况至少 3 次，且占 80% 以上。' + slack,
      worry: '可以补救不代表玩家看得出补救办法。',
    }
  }
  return {
    value: open / Math.max(1, total),
    ok: open >= Math.ceil(total / 2) && total >= 3,
    result: '有两条最短解的决策点 ' + countText(open, total),
    how: '沿最短解另选动作，进入不同的可见状态。至少一半的决策点仍有一条同样快的解法。' + slack,
    worry: '可走的路多，也可能让目标更难看懂。',
  }
}
function aerial(w: Wind, k: Trait, extra: boolean): Reading {
  const shifts = extra ? [-10, -7, -4, 4, 7, 10] : shiftChoices
  let hits = 0,
    rooms = 0
  for (const [j, { plan: p }] of w.routes.entries()) {
    let early = false,
      late = false
    for (const n of shifts) {
      if (k === 'rescue') {
        if (replayFlight(w, j, p, n).done) hits++
      } else {
        // Move the takeoff and/or the second input, keeping the same gates and physics.
        if (Math.abs(n) < 5 || p.jump + n < 1 || p.jump + n >= p.fire - 1) continue
        if (replayFlight(w, j, { ...p, jump: p.jump + n }).done) {
          if (n < 0) early = true
          else late = true
        }
      }
    }
    if (early && late) rooms++
  }
  if (k === 'rescue')
    return {
      value: hits / attempts,
      ok: hits >= 16,
      result: '发力有偏差仍通过 ' + countText(hits, attempts),
      how: '提前或延后第二次按空格的时机，原路线在 18 次试验中至少成功 16 次。',
      worry: '容错过大时，练习的成就感也可能变弱。',
    }
  return {
    value: rooms / 3,
    ok: rooms >= 2,
    result: '早跳和晚跳都能过关 ' + countText(rooms, 3),
    how: '保持发力和后续输入不变，至少两关提前和推迟起跳 5 帧以上都能找到通路。',
    worry: '另一条过关轨迹不一定带来新的操作选择。',
  }
}
const cache = new WeakMap<Mechanic, Map<string, Reading>>()
export function measure(x: Mechanic, k: Trait, extra = false): Reading {
  const key = k + Number(extra)
  const c = cache.get(x) || new Map<string, Reading>()
  if (!cache.has(x)) cache.set(x, c)
  let row = c.get(key)
  if (!row) {
    row = k === 'craft' ? craft(x, extra) : 'law' in x ? aerial(x, k, extra) : puzzle(x, k, extra)
    c.set(key, row)
  }
  return row
}
export function suggest(x: Mechanic): Trait {
  return allTraits.find(k => !measure(x, k).ok) || 'craft'
}
export function preference(x: Mechanic, aim: Aim) {
  return aim.reduce((sum, k, i) => {
    const r = measure(x, k)
    return sum + (r.value * 26 + (r.ok ? 16 : 0)) * (i ? 0.75 : 1)
  }, 0)
}
export function explainAim(x: Mechanic, aim?: Aim, caption = 'A') {
  if (!aim?.length) return ''
  return (
    '\n先验证「' +
    aimLabel(aim) +
    '」。' +
    caption +
    ' 在复验中' +
    aim
      .map(k => {
        const r = measure(x, k, true)
        return r.result + (r.ok ? '，达到预设条件' : '，未达预设条件')
      })
      .join('。') +
    '。还要看玩家是否愿意再玩。'
  )
}
export function experienceDrift(x: Mechanic, y: Mechanic, aim: Aim) {
  const issues: string[] = []
  for (const k of aim) {
    const a = measure(x, k, true),
      b = measure(y, k, true)
    if (a.ok && !b.ok && a.value - b.value > 0.15)
      issues.push('丢失体验目标「' + traits[k] + '」，' + a.result + ' → ' + b.result)
  }
  return issues
}
