import type { Line } from './line.ts'
import { actionRequest, airIntent, generateAir, type AirLab } from './flightLab.ts'
import { recognize } from './intent.ts'
import type { Lab } from './synthesize.ts'
import { aimFor, measure } from './experience.ts'
import { generateLab, proposalInput, useClassic } from './producer.ts'
import { wantsDiscussion } from './intake.ts'

export type DraftLab = Lab | AirLab
export type Directions = { lab: DraftLab; alternative?: DraftLab }
export function openDirection(text: string) {
  if (wantsDiscussion(text) || useClassic(text)) return false
  if (
    actionRequest(text) ||
    /解谜|星台|风环|蓄风|落地|连招|平台跳|跑跳|跳跃|即时动作|实时操控|格子|棋盘|推箱|空中|闯关动作|只做一套/.test(
      text,
    )
  )
    return false
  if (recognize(text).length) return false
  return (
    !!aimFor(text).length ||
    /自己(?:想|设计|决定|创造)|让你决定|自由发挥|从零|你(?:来|决定|想|定)|不用我|交给你|自主|随便|新玩法|全新|原创|好玩|直接开做|不知道玩什么|自己发明|想不到|惊喜|全自动/.test(
      text,
    )
  )
}
export const directionTitle = (lab: DraftLab) => ('stats' in lab ? '星台解谜' : '风环动作')
export function screening(lab: DraftLab) {
  const first = lab.options[0]
  // No held-out result informs the choice. Never compare raw numbers between
  // the two families. The count only measures the creator's stated checks.
  return (lab.aim || []).filter(k => measure(first, k).ok).length
}
export function openingRationale(lab: DraftLab, other: DraftLab) {
  const a = screening(lab),
    b = screening(other)
  if (!lab.aim?.length) return '试试两种方向。只把你选中的规则放入主线，另一组留在实验室。'
  if (a === b) return '两组 A 在首测中通过的目标一样多。试玩决定方向，另一组会保留。'
  return (
    '按 A 的首测，' +
    directionTitle(lab) +
    '通过 ' +
    a +
    ' 项目标，' +
    directionTitle(other) +
    '通过 ' +
    b +
    ' 项。哪种更有趣还要盲测。'
  )
}
export async function directions(
  brief: string,
  seed: number,
  signal?: AbortSignal,
  progress?: (family: 'stars' | 'wind', checked: number) => void,
): Promise<Directions> {
  if (!openDirection(brief)) throw Error('请按已指定的玩法方向生成。')
  const check = () => {
    if (signal?.aborted) throw Error('已停止推演。')
  }
  check()
  const labs: DraftLab[] = []
  let fail: unknown
  try {
    progress?.('stars', 0)
    labs.push(await generateLab(proposalInput(brief, seed), undefined, signal, n => progress?.('stars', n)))
  } catch (e) {
    fail = e
  }
  check()
  try {
    progress?.('wind', 0)
    labs.push(
      await generateAir(
        { brief, intent: airIntent(brief), seed: (seed ^ 0x91f27bb5) >>> 0, generation: 1 },
        signal,
        n => progress?.('wind', n),
      ),
    )
  } catch (e) {
    fail = e
  }
  check()
  if (!labs.length) throw fail || Error('这次没有找到可以交付的方案。')
  if (labs.length === 1) return { lab: labs[0] }
  const gap = screening(labs[1]) - screening(labs[0])
  if (gap > 0 || (gap === 0 && (seed & 1) === 1)) labs.reverse()
  return { lab: labs[0], alternative: labs[1] }
}
export function rememberOther(p: Line, result?: Directions): Line {
  if (!result?.alternative) return p
  const { lab, alternative } = result
  const note =
    '\n' +
    directionTitle(lab) +
    '接入主线。' +
    directionTitle(alternative) +
    '的 ' +
    alternative.options.length +
    ' 套提案保留在实验室「第 1 轮」中，可随时换回。'
  return {
    ...p,
    drafts: [alternative, ...(p.drafts || [])].slice(0, 8),
    dialogue: p.dialogue?.map((m, i) => (i === 1 ? { ...m, text: (m.text + note).slice(0, 1400) } : m)),
  }
}
