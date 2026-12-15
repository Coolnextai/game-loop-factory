// A production unit reuses the core rules and asset references. It must exercise
// a changed layout, reproduce the reference pacing and survive the same scripts.
import { type Design, fingerprint, checkDesign } from '../tide/design.ts'
import { chart, payout, type Voyage } from '../tide/voyage.ts'
import { solveCourse } from '../tide/aerobatics.ts'
import type { AirRoom } from '../tide/wind.ts'
import { recertify } from './synthesize.ts'
import { drive, replay, hash, type Approach } from '../tide/pilot.ts'
import { routeProof } from './evidence.ts'
import { practice } from './practice.ts'
import { exploreSea } from './prototype.ts'
import { spin } from '../tide/world.ts'
import { type Lane, levelKey } from './levels.ts'

import { cueStats } from './bench/audio.ts'

const acts = [0, 1, 2]
function rhythm(v: Voyage, i: number) {
  const sea = chart(v, i)
  return [
    sea.cells.length,
    sea.goal,
    ...(['dust', 'shield'] as const).map(prize => {
      const paths = sea.solutions.filter(x => payout(x) === prize)
      return !paths.length ? '缺失' : paths.some(x => !x.used) ? '可直达' : '需变轨'
    }),
  ].join('/')
}
function shape(d: Design) {
  const lane: Lane = { code: '主', id: 'main', name: '', d }
  if (d.voyage || d.wind || d.sigil) return acts.map(i => levelKey(lane, i)).join(';')
  return [d.terrain, d.path].join('/')
}
function variant(d: Design, i: number): Design | undefined {
  if (d.voyage) {
    const v = { ...d.voyage, seed: (d.voyage.seed + 8233 * i) >>> 0 }
    if (!acts.every(j => rhythm(d.voyage!, j) === rhythm(v, j))) return
    return { ...d, voyage: v }
  }
  if (d.wind) {
    const rooms: AirRoom[] = d.wind.routes.map(({ gates, radius }, index) => ({
      radius,
      gates: gates.map(([x, y], j) => [
        x + Math.round((spin(i, 10 + index * 2 + j) * 2 - 1) * 45),
        y + Math.round((spin(i, 60 + index * 2 + j) * 2 - 1) * 18),
      ]),
    }))
    const wind = solveCourse(d.wind.law, rooms)
    if (wind) return { ...d, wind }
    return
  }
  if (d.sigil) {
    const index = i % 3
    const field = (['hero', 'ally', 'dock'] as const)[Math.floor((i - 1) / 3) % 3]
    const delta = 1 + (Math.floor((i - 1) / 9) % 6)
    const rooms = d.sigil.rooms.map((a, j) => (j !== index ? a : { ...a, [field]: (a[field] + delta) % 7 }))
    const sigil = recertify({ ...d.sigil, rooms }, d.sigil.logic, 1400)
    if (sigil) return { ...d, sigil }
    return
  }
  const terrain = (['terrace', 'bank', 'isles'] as const).filter(x => x !== d.terrain)[i - 1]
  return terrain ? { ...d, terrain } : undefined
}
const styles: Approach[] = ['keeper', 'rookie', 'artist', 'rush', 'trader', 'saver']
const seeds = [17, 71, 103]
export const replaySet = { seeds, actors: styles }
const proofs = new Map<string, ReturnType<typeof run>>()
function run(d: Design) {
  let wins = 0,
    consistent = 0,
    attempts = 0
  const times: number[] = []
  const audio = { events: 0, routed: 0 }
  for (const seed of seeds)
    for (const style of styles) {
      const { game: g, trace } = drive(d, seed, style, {}, true)
      attempts++
      const cues = cueStats(g.logs)
      audio.events += cues.events
      audio.routed += cues.routed
      if (g.screen === 'won') {
        wins++
        times.push(g.t)
      }
      if (hash(g) === hash(replay(d, seed, trace))) consistent++
    }
  const route = routeProof(d)
  const transfer = practice(d)
  let exploration = transfer?.after
  if (d.voyage) {
    exploration = 0
    for (const i of acts)
      for (let j = 0; j < 6; j++) exploration += Number(!!exploreSea(chart(d.voyage, i), j))
  }
  return {
    wins,
    consistent,
    attempts,
    audio,
    exploration,
    duration: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : 0,
    reachable: route.reachable,
    ok: route.ok && wins > 0 && consistent === attempts,
  }
}
export function checkUnit(d: Design, fresh = false) {
  if (proofs.size > 80) proofs.clear()
  const id = fingerprint(d)
  if (fresh || !proofs.has(id)) proofs.set(id, run(d))
  return proofs.get(id)!
}
export type Unit = { d: Design; index: number; test: ReturnType<typeof checkUnit>; difference: string }
function describe(d: Design) {
  return d.voyage
    ? '新航道与灯位 · 保留奖励路线和变轨要求'
    : d.wind
      ? '新风环位置 · 保留动作规则与半径'
      : d.sigil
        ? '新星台布局 · 保留规则与步数上限'
        : '新平台布局 · 保留玩法和角色属性'
}
const archive = new Map<string, { units: Unit[]; cursor: number; seen: Set<string> }>()
export function unitsFor(d: Design, count = 1, fresh = false) {
  const key = fingerprint(d)
  if (fresh) {
    const last = archive.get(key)
    for (const u of last?.units ?? []) proofs.delete(fingerprint(u.d))
    proofs.delete(key)
    archive.delete(key)
  }
  if (!archive.has(key)) {
    if (archive.size > 16) archive.clear()
    archive.set(key, { units: [], cursor: 0, seen: new Set([shape(d)]) })
  }
  const a = archive.get(key)!
  const base = checkUnit(d),
    limit = d.voyage ? 180 : d.sigil ? 54 : d.wind ? 18 : 2
  while (a.cursor < limit && a.units.length < Math.min(3, count) && base.ok) {
    const index = ++a.cursor
    let next: Design | undefined
    try {
      next = variant(d, index)
      if (!next) continue
      checkDesign(next)
    } catch {
      continue
    }
    const id = shape(next)
    if (a.seen.has(id)) continue
    a.seen.add(id)
    const test = checkUnit(next, fresh)
    if (
      !test.ok ||
      test.reachable < base.reachable ||
      test.wins < base.wins ||
      test.duration > base.duration * 1.25 ||
      test.duration < base.duration * 0.75 ||
      (test.exploration ?? 0) < (base.exploration ?? 0) - 2
    )
      continue
    a.units.push({ d: next, index, test, difference: describe(next) })
  }
  return { base, units: a.units.slice(0, count), checked: a.units[count - 1]?.index || a.cursor }
}
