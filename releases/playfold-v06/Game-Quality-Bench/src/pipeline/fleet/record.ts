import { checkRequest, type Request } from '../plan.ts'
import { validateSpec, MECHANICS, type Spec } from '../../../fleet/src/rules.ts'
import { clean, type Ratings } from '../bench/review.ts'
import type { Device, FlightRound } from '../bench/fleet.ts'

export const key = 'blackwake'
export const FORMAT = 'playfold-fleet-1'
export type Revision = { spec: Spec; note: string; at: number }
export type Ending = {
  run: string
  route: 'return' | 'carry'
  grade: string
  left: number
  win: boolean
  signals: number
  rescued: number
  protocol: 'keep' | 'link'
  damage: number
  links: number
  manual: boolean
}
export type FleetProject = {
  schema: typeof FORMAT
  id: string
  q: Request
  versions: Revision[]
  active: number
  rounds: FlightRound[]
  turns: { from: 'user' | 'producer'; text: string }[]
  devices: Device[]
  endings?: Ending[]
  reviews: Record<string, Ratings>
}
export type FleetShelf = { projects: FleetProject[] }
export const edition = (d: Spec) =>
  [d.version, d.mechanic, d.seed, d.tempo, d.hard ? 'H' : 'N', d.goal, d.light, d.activity, d.gain].join(
    '.',
  ) +
  (d.story ? '.story' : '') +
  (d.deep ? '.deep' : '') +
  (d.voice === false ? '.captions' : '') +
  (d.counter ? '.counter' : '') +
  (d.pursuit && d.deep ? '.pursuit' : '')
export function current(p: FleetProject) {
  return p.versions[p.active].spec
}
const text = (s: unknown, max: number) => typeof s === 'string' && s.length > 0 && s.length <= max
const list = (v: unknown, max: number) => Array.isArray(v) && v.length <= max
const id = (s: unknown) => typeof s === 'string' && /^fleet-[a-z0-9-]{4,64}$/.test(s)
function ensure(v: unknown): asserts v {
  if (!v) throw Error('舰队项目格式或版本不适用。')
}
export function checkFleetProject(raw: unknown): asserts raw is FleetProject {
  const p = raw as FleetProject
  ensure(p && p.schema === FORMAT && id(p.id))
  checkRequest(p.q)
  ensure(
    p.q.count === 3 &&
      list(p.versions, 64) &&
      Number.isInteger(p.active) &&
      p.active >= 0 &&
      p.active < p.versions.length,
  )
  for (const v of p.versions) {
    validateSpec(v.spec)
    ensure(text(v.note, 200) && Number.isSafeInteger(v.at))
  }
  ensure(list(p.rounds, 30))
  for (const r of p.rounds) {
    validateSpec(r.from)
    ensure(
      Number.isInteger(r.id) &&
        r.id > 0 &&
        Number.isSafeInteger(r.seed) &&
        r.seed > 0 &&
        r.seed <= 0xffffffff &&
        ['timing', 'survival', 'economy'].includes(r.focus) &&
        typeof r.keep === 'boolean' &&
        list(r.candidates, 7) &&
        r.candidates.length &&
        r.candidates.every(x => MECHANICS.includes(x)) &&
        (r.from.mechanic === r.selected || r.candidates.includes(r.selected)),
    )
  }
  ensure(list(p.turns, 60) && p.turns.every(m => ['producer', 'user'].includes(m.from) && text(m.text, 1000)))
  const known = new Set(p.versions.map(v => edition(v.spec)))
  ensure(
    list(p.devices, 40) &&
      p.devices.every(
        d =>
          known.has(d.run) &&
          text(d.renderer, 80) &&
          typeof d.audio === 'boolean' &&
          typeof d.manual === 'boolean' &&
          typeof d.win === 'boolean' &&
          Number.isSafeInteger(d.frames) &&
          d.frames >= 0 &&
          Number.isFinite(d.fps) &&
          d.fps >= 0 &&
          Number.isInteger(d.left) &&
          d.left >= 0 &&
          d.left <= 2000,
      ),
  )
  if (p.endings !== undefined)
    ensure(
      list(p.endings, 40) &&
        p.endings.every(
          v =>
            v &&
            known.has(v.run) &&
            ['return', 'carry'].includes(v.route) &&
            ['constellation', 'home', 'lights', 'distant', 'truth', 'data', 'silence', 'ashes'].includes(
              v.grade,
            ) &&
            ['keep', 'link'].includes(v.protocol) &&
            typeof v.manual === 'boolean' &&
            typeof v.win === 'boolean' &&
            [v.left, v.signals, v.rescued, v.damage, v.links].every(Number.isSafeInteger) &&
            v.left >= 0 &&
            v.left <= 2000 &&
            v.signals >= 0 &&
            v.signals <= 3 &&
            v.rescued >= 0 &&
            v.rescued <= 300 &&
            v.damage >= 0 &&
            v.damage < 3 &&
            v.links >= 0 &&
            v.links <= (v.route === 'return' ? 5 : 4),
        ),
    )
  ensure(p.reviews && typeof p.reviews === 'object' && !Array.isArray(p.reviews))
  for (const [k, v] of Object.entries(p.reviews)) {
    ensure(known.has(k))
    clean(v)
  }
}
export function checkFleet(s: FleetShelf) {
  ensure(s && list(s.projects, 64) && new Set(s.projects.map(p => p.id)).size === s.projects.length)
  s.projects.forEach(checkFleetProject)
}
