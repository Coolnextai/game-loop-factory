import type { Line } from './line.ts'
import { structure, windID } from '../tide/wind.ts'
import { signature } from '../tide/sigil.ts'
import { voyageOptions, currents } from '../tide/voyage.ts'
import { withVoyage, withWind, withSigil } from '../tide/design.ts'
import type { Lab } from './synthesize.ts'
import type { AirLab } from './flightLab.ts'
export const letter = (n: number) => 'ABCD'[n] || String(n + 1)
export const activeLab = (p: Line) => p.air || p.lab
export function offersOf(p: Line) {
  const base = p.d
  if (base.voyage && !p.air && !p.lab)
    return voyageOptions(base.voyage).map((v, i) => ({
      id: 'voyage-' + i,
      name: currents[v.motion],
      d: withVoyage(base, v),
    }))
  if (p.air)
    return p.air.options.map((wind, i) => ({ id: 'wind-' + i, name: wind.name, d: withWind(base, wind) }))
  return (p.lab?.options || []).map((sigil, i) => ({
    id: 'sigil-' + i,
    name: sigil.name,
    d: withSigil(base, sigil),
  }))
}
const token = (b: Lab | AirLab) =>
  'stats' in b ? b.options.map(signature).join(';') : b.options.map(windID).join(';')
export const backlist = (p: Line) => [...(p.drafts || []), ...(p.lab ? [p.lab] : p.air ? [p.air] : [])]
export const nextGeneration = (p?: Line) => (p ? 1 + Math.max(0, ...backlist(p).map(b => b.generation)) : 1)
export const oldLogic = (p: Line) =>
  backlist(p).flatMap(b => ('stats' in b ? b.options.map(s => s.logic) : []))
export const oldWings = (p: Line) => backlist(p).flatMap(b => ('stats' in b ? [] : b.options))
export const familiar = (p: Line, k: number) =>
  !!p.air &&
  (p.drafts || []).some(
    b => !('stats' in b) && b.options.some(w => structure(w.law) === structure(p.air!.options[k].law)),
  )
export function shelveLab(p: Line): Line {
  const before = activeLab(p)
  if (!before) return p
  const { lab: _, air: __, ...rest } = p
  return { ...rest, drafts: [before, ...(p.drafts || [])].slice(0, 8) }
}
export function installLab(p: Line, lab: Lab | AirLab): Line {
  const before = activeLab(p)
  const { lab: _, air: __, ...keep } = p
  if (before) {
    const found = token(lab)
    keep.drafts = [before, ...(p.drafts || [])].filter(b => token(b) !== found).slice(0, 8)
  }
  return 'stats' in lab ? { ...keep, lab } : { ...keep, air: lab }
}
export function labCompare(p: Line, i = 0, j?: number) {
  const offers = offersOf(p)
  if (offers.length < 2) return
  const a = offers[i] || offers[0],
    b = offers[j ?? (a === offers[0] ? 1 : 0)]
  if (!b || a === b) return
  return { a: a.id, b: b.id, frame: p.air ? 68 : 17 }
}

// Returning to a draft never changes the playable mainline or spends a model call.
export function recalledDraft(p: Line, text: string) {
  const recall =
    /(?:换回|恢复|调回|载入|切回|打开|回到|重看|重开|找回|给我看|我想看|看看|想试试|切换到|换到|试试)/.test(
      text,
    )
  const direction = /另一(?:个|种)?方向|另一个玩法方向|另外一组|另一组草稿|另一组提案/.test(text)
  if (!recall && !direction) return
  const previous =
    /以前|之前|上次|刚才|原来|上一轮|上一组|历史|原先|另一|一开始|草案|草稿|换回|切回|保留的/.test(text)
  const n = text.match(/第\s*(\d+|[一二三四五六七八九])\s*轮/)
  if (!previous && !n) return
  if (/版本|回滚|演变|进化|制作回放|RSI|主线|进度|看板/.test(text)) return
  const board = /星台|解谜/.test(text),
    air = /风环|动作|跑酷/.test(text)
  if (!board && !air && !direction && !/草案|草稿|提案|玩法|实验室|规则|方案/.test(text)) return
  const number = n && (Number(n[1]) || '一二三四五六七八九'.indexOf(n[1]) + 1)
  return (
    (p.drafts || []).find(
      b =>
        (!number || b.generation === number) &&
        (!board || 'stats' in b) &&
        (!air || 'passed' in b) &&
        (!direction || 'stats' in b !== !!p.lab),
    ) || null
  )
}
