import { readDuel, type Blackbox } from '../../../fleet/src/duel.ts'
import { finished, replayPort, type PortLog } from '../../../fleet/src/harbor.ts'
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
export type DuelSession = Omit<PortSession, 'tape'> & { tape: Blackbox; hard: boolean }
export type PortSession = {
  run: string
  tape: PortLog
  frames: number
  seconds: number
  p95ms: number
  over50: number
  renderer: string
  audio: boolean
}
export type Inspections = Partial<Record<'visual' | 'audio', 0 | 1>>
export type Replication = {
  run: string
  budget: number
  first: number
  repeat: number
  hours: number
  hoursRepeat: number
  checked: boolean
  note: string
}
export const economical = (x: Replication) => x.checked && x.repeat <= x.budget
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
  passages?: PortSession[]
  duels?: DuelSession[]
  costs?: Replication[]
  inspections?: Record<string, Inspections>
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
  (d.pursuit && d.deep ? '.pursuit' : '') +
  (d.logistics ? '.bridge' : '') +
  (d.duel ? '.duel8' + (d.realTime ? '.real' : '') + (!d.harbor && d.concise ? '.simple' : '') : '') +
  (d.harbor
    ? '.harbor.' + (d.grid || 'standard') + (d.cockpit ? '.cab' : '') + (d.concise ? '.simple' : '')
    : '')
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
  if (p.duels !== undefined) {
    ensure(list(p.duels, 8))
    for (const item of p.duels) {
      const d = p.versions.find(v => edition(v.spec) === item?.run)?.spec
      ensure(
        d?.duel &&
          typeof item.hard === 'boolean' &&
          text(item.renderer, 60) &&
          typeof item.audio === 'boolean' &&
          Number.isSafeInteger(item.frames) &&
          item.frames > 0 &&
          Number.isFinite(item.seconds) &&
          item.seconds > 0 &&
          Number.isFinite(item.p95ms) &&
          item.p95ms >= 0 &&
          Number.isSafeInteger(item.over50) &&
          item.over50 >= 0 &&
          item.over50 <= item.frames,
      )
      const actual = readDuel({ ...d, hard: item.hard }, item.tape)
      ensure(actual.state === 'won' || actual.state === 'lost')
    }
  }
  if (p.passages !== undefined) {
    ensure(list(p.passages, 16))
    for (const item of p.passages) {
      const d = p.versions.find(v => edition(v.spec) === item?.run)?.spec
      ensure(
        d?.harbor &&
          text(item.renderer, 60) &&
          typeof item.audio === 'boolean' &&
          Number.isSafeInteger(item.frames) &&
          item.frames > 0 &&
          Number.isFinite(item.seconds) &&
          item.seconds > 0,
      )
      ensure(
        Number.isFinite(item.p95ms) &&
          item.p95ms >= 0 &&
          Number.isSafeInteger(item.over50) &&
          item.over50 >= 0 &&
          item.over50 <= item.frames,
      )
      const verified = replayPort(d, item.tape)
      ensure(finished(verified) && verified.log.length > 0)
    }
  }
  if (p.costs !== undefined) {
    ensure(list(p.costs, 64) && new Set(p.costs.map(x => x.run)).size === p.costs.length)
    for (const item of p.costs) {
      ensure(
        known.has(item?.run) &&
          typeof item.checked === 'boolean' &&
          text(item.note, 300) &&
          item.note.trim().length > 0 &&
          [item.budget, item.first, item.repeat, item.hours, item.hoursRepeat].every(
            x => Number.isFinite(x) && x > 0 && x <= 1e9,
          ),
      )
    }
  }
  if (p.inspections !== undefined) {
    ensure(p.inspections && typeof p.inspections === 'object' && !Array.isArray(p.inspections))
    for (const [run, checks] of Object.entries(p.inspections)) {
      ensure(known.has(run) && checks && typeof checks === 'object' && !Array.isArray(checks))
      ensure(
        Object.entries(checks).every(
          ([name, value]) => ['visual', 'audio'].includes(name) && (value === 0 || value === 1),
        ),
      )
    }
  }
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
