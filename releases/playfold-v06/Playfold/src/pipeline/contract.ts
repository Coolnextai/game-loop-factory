import type { Line } from './line.ts'
import type { Design } from '../tide/design.ts'
import { signature } from '../tide/sigil.ts'
import { windID } from '../tide/wind.ts'
import { type AirIntent, validateAir, obeyAir } from './flightLab.ts'
import { type Intent, checkIntent, fits } from './intent.ts'
import { type Aim, verifyAim, measure, traits, experienceDrift } from './experience.ts'
import { activeLab } from './concepts.ts'

// Prompts in the laboratory are provisional. Replacing a proposal cannot quietly
// change the instructions of a running mainline or a restored version.
export type Constraints = { aim?: Aim; board?: Intent; sky?: AirIntent }
export function matched(p: Line, d: Design): Constraints | undefined {
  for (const lab of [activeLab(p), ...(p.drafts || [])]) {
    if (!lab) continue
    const aims = lab.aim ? { aim: lab.aim } : {}
    if ('stats' in lab) {
      if (d.sigil && lab.options.some(x => signature(x) === signature(d.sigil!)))
        return { ...aims, board: lab.intent }
    } else if (d.wind && lab.options.some(x => windID(x) === windID(d.wind!)))
      return { ...aims, sky: lab.intent }
  }
}
export function complies(d: Design, c?: Constraints) {
  if (!c) return true
  if (c.board && (!d.sigil || !fits(d.sigil.logic, c.board))) return false
  if (c.sky && (!d.wind || !obeyAir(d.wind.law, c.sky))) return false
  return true
}
export function checkConstraints(d: Design, c?: Constraints) {
  if (c === undefined) return
  if (
    !c ||
    typeof c !== 'object' ||
    Array.isArray(c) ||
    (!c.board && !c.sky) ||
    (c.board && c.sky) ||
    Object.keys(c).some(k => !['aim', 'board', 'sky'].includes(k))
  )
    throw Error('主线的创作要求无效。')
  if (c.sky) validateAir(c.sky)
  if (c.board) checkIntent(c.board)
  verifyAim(c.aim)
  if (!complies(d, c)) throw Error('主线不满足记录的玩法要求。')
}
export function contractOf(p: Line) {
  return p.contract || matched(p, p.d)
}
export function changesTo(p: Line, d: Design) {
  const saved = contractOf(p)
  return matched(p, d) || (saved && complies(d, saved) ? saved : undefined)
}
export function protect(a: Design, b: Design, aim?: Aim) {
  const old = a.wind || a.sigil,
    next = b.wind || b.sigil
  if (!aim?.length || !old || !next || !!a.wind !== !!b.wind) return []
  return experienceDrift(old, next, aim)
}
export function gain(a: Design, b: Design, aim?: Aim) {
  const old = a.wind || a.sigil,
    next = b.wind || b.sigil
  if (!aim?.length || !old || !next || !!a.wind !== !!b.wind || old === next) return
  for (const key of aim) {
    const before = measure(old, key),
      after = measure(next, key)
    if (before.ok || !after.ok || after.value - before.value < 0.12) continue
    const x = measure(old, key, true),
      y = measure(next, key, true)
    if (!x.ok && y.ok && y.value - x.value >= 0.12)
      return '「' + traits[key] + '」复验从' + x.result + '变为' + y.result
  }
}
