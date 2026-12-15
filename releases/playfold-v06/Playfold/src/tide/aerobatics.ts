import {
  type Law,
  type AirRoom,
  type FlightPlan,
  type Wind,
  type Flight,
  setupFrames,
  startFlight,
  flightTick,
  planInput,
  windName,
  replayFlight,
  airborneCenter,
  shiftChoices,
  checkWind,
  windID,
} from './wind.ts'
type Point = [number, number, number] // x, y, linked frame
type Line = { points: Point[]; p: FlightPlan }
export const exampleTracks: AirRoom[] = [
  { gates: [[453, 247]], radius: 76 },
  {
    gates: [
      [484, 294],
      [648, 234],
    ],
    radius: 68,
  },
  {
    gates: [
      [610, 213],
      [804, 278],
    ],
    radius: 59,
  },
]
const shell = (l: Law, rooms: AirRoom[], plan: FlightPlan): Wind => ({
  v: 1,
  name: windName(l),
  law: l,
  routes: rooms.map(r => ({ gates: r.gates, radius: r.radius, plan })),
})
export function trajectory(w: Wind, i: number, plan = w.routes[i].plan, full = false) {
  const f = startFlight(w, i),
    input: number[] = [],
    points: Point[] = []
  for (let t = 0; t < setupFrames(w.law) + plan.fire + 104; t++) {
    const mask = planInput(w.law, plan, t)
    input.push(mask)
    flightTick(f, mask)
    if (full || f.wing.age) points.push([f.x, airborneCenter(f), f.wing.tail])
    if (f.retry || f.done) break
  }
  return { points, input, f }
}
function cloud(l: Law) {
  // On a flat runway the launch point is translationally invariant at cruise speed.
  // Search horizontal timing analytically and verify final plans using full tick replay.
  const specs: Line[] = []
  for (let j = l.source === 'crest' ? 14 : 6; j <= 34; j += 2) {
    const fire = 24 + j
    for (const [gap, steer] of (l.trigger === 'free'
      ? [
          [4, 0],
          [10, 0],
          [16, 0],
          [22, 0],
          [28, 0],
        ]
      : [
          [62, 1],
          [4, 0],
          [13, 0],
          [18, -1],
          [27, -1],
        ]) as [number, -1 | 0 | 1][]) {
      const p = { jump: 24, fire, coast: fire + gap, steer }
      const run = trajectory(shell(l, [{ gates: [[2000, 100]], radius: 3 }], p), 0)
      if (run.f.wing.combos) specs.push({ p, points: run.points })
    }
  }
  return specs
}
export function solveCourse(l: Law, layouts: AirRoom[], check = true, robust = false): Wind | undefined {
  const paths = cloud(l)
  const plans: FlightPlan[] = []
  for (const [index, r] of layouts.entries()) {
    const first = r.gates[0],
      last = r.gates.at(-1)!
    const tested = new Set<string>()
    const ranked: { p: FlightPlan; score: number }[] = []
    const min = l.source === 'run' ? 20 : l.source === 'turn' ? 12 : 7
    for (const { points, p } of paths) {
      for (let n = 0; n < points.length; n += 3) {
        const [x, y] = points[n]
        if (Math.abs(y - first[1]) >= r.radius) continue
        const shift = Math.max(min - 24, Math.round((first[0] - x) / 6.05))
        if (24 + shift > 135 || p.coast + shift > 205 || Math.abs(first[0] - x - shift * 6.05) >= r.radius)
          continue
        const key = shift + '/' + p.fire + '/' + p.coast + '/' + p.steer
        if (tested.has(key)) continue
        tested.add(key)
        let left = 1e4,
          right = 1e4
        for (const [x2, y2, linked] of points) {
          const pos = x2 + shift * 6.05
          if (left > 0) left = Math.min(left, (first[0] - pos) ** 2 + (first[1] - y2) ** 2)
          if (left < r.radius ** 2 && (linked || index === 0))
            right = Math.min(right, (last[0] - pos) ** 2 + (last[1] - y2) ** 2)
        }
        if (Math.max(left, right) >= r.radius ** 2) continue
        const plan = { ...p, jump: p.jump + shift, fire: p.fire + shift, coast: p.coast + shift }
        const score =
          Math.max(left, right) +
          Math.min(left, right) * 0.25 +
          (p.steer === 1 ? 0 : p.steer === 0 ? 160 : 280) +
          Math.abs(p.fire - p.jump - 19) * 9
        ranked.push({ p: plan, score })
      }
    }
    ranked.sort((a, b) => a.score - b.score)
    let best: FlightPlan | undefined,
      score = -Infinity
    // If the brief calls for forgiveness, compare the entire timing window around a
    // playable action. Do not enlarge a gate or use the reserved +/-4, 7, 10 tests.
    const offsets = robust ? [-11, 11, -9, 9, -6, 6, -3, 3, -1, 1] : [-5, 5, -2, 2]
    for (const { p } of ranked.slice(0, robust ? 52 : 32)) {
      const test = shell(l, layouts, p)
      if (!replayFlight(test, index).done) continue
      const cause = !replayFlight(test, index, p, 0, 0, 'link').done
      let value = cause ? (robust ? 1.4 : 7) : 0
      for (const t of offsets) value += Number(replayFlight(test, index, p, t).done)
      value += Number(p.steer === 1 || l.trigger === 'free') * (robust ? 0.3 : 2)
      if (value > score) {
        best = p
        score = value
      }
      if (value >= (robust ? 11.69 : 13)) break
    }
    if (!best) return
    plans.push(best)
  }
  const w = shell(l, layouts, plans[0])
  w.routes.forEach((r, i) => (r.plan = plans[i]))
  if (check)
    try {
      checkWind(w)
    } catch {
      return robust ? solveCourse(l, layouts, true, false) : undefined
    }
  return w
}
const reportCache = new Map<string, ReturnType<typeof inspect>>()
export function flightStudy(w: Wind) {
  const key = windID(w) + JSON.stringify(w.routes.map(r => r.plan))
  if (reportCache.has(key)) return reportCache.get(key)!
  const report = inspect(w)
  if (reportCache.size > 128) reportCache.clear()
  reportCache.set(key, report)
  return report
}
function inspect(w: Wind) {
  let risk = 0,
    coast = 0,
    link = 0,
    hasty = 0,
    adapt = 0,
    noise = 0
  const times: number[] = []
  const rooms = w.routes.map(({ plan: p }, i) => {
    const duration = replayFlight(w, i).elapsed
    times.push(duration)
    let hits = 0
    for (const shift of shiftChoices) {
      if (replayFlight(w, i, p, shift).done) {
        hits++
        risk++
      }
      if (
        p.jump + shift >= 0 &&
        p.jump + shift < p.fire - 1 &&
        replayFlight(w, i, { ...p, jump: p.jump + shift }).done
      )
        coast++
    }
    const needed = !replayFlight(w, i, p, 0, 0, 'link').done
    if (needed) link++
    for (let seed = 0; seed < 6; seed++) {
      if (naive(w, i, seed, 'hasty').done) hasty++
      if (naive(w, i, seed, 'adapt').done) adapt++
      if (naive(w, i, seed, 'random').done) noise++
    }
    return { duration, hits, needed }
  })
  return { risk, coast, link, hasty, adapt, noise, times, rooms, tries: w.routes.length * 6 }
}
export function naive(
  w: Wind,
  i: number,
  seed: number,
  method: 'hasty' | 'adapt' | 'random',
  variant = 0,
  drift?: { takeoff: number; late: number; release: number },
): Flight {
  const f = startFlight(w, i),
    l = w.law
  let n = seed * 1779 + 103 + variant * 63337
  const rand = () => ((n = (Math.imul(n, 1103515245) + 12345) | 0) >>> 0) / 4294967296
  // No access to stored plans. Agents see the avatar, current target and charge indicator.
  for (let t = 0; t < 300 && !f.done; t++) {
    const gate = w.routes[i].gates[f.pass]
    const distance = gate[0] - f.x
    const dir = distance >= 0 ? 2 : 1
    let keys = dir
    if (method === 'random') {
      keys = rand() < 0.73 ? 2 : rand() < 0.55 ? 1 : 0
      if (rand() < 0.16) keys |= 4
    } else if (method === 'hasty') {
      if (t % (9 + seed) === 0) keys |= 4
      if (f.wing.age && t % (3 + seed) === 0) keys = 0
    } else if (l.source === 'land' && !f.wing.charge && !f.wing.age) {
      keys = f.floor ? 4 : 0
    } else if (l.source === 'turn' && !f.wing.charge && !f.wing.age) {
      keys = f.frame % 2 === 0 ? 1 : 2
    } else {
      if (
        f.floor &&
        Math.abs(distance) <= 135 + seed * 29 + variant * (seed % 2 === 0 ? 12 : -13) + (drift?.takeoff || 0)
      )
        keys |= 4
      if (
        !f.floor &&
        f.wing.charge &&
        f.wing.air >= 11 + seed * 2 + variant * (seed % 2 === 0 ? -1 : 1) + (drift?.late || 0)
      )
        keys |= 4
      if (f.wing.age > 7 + (drift?.release || 0) && l.trigger === 'free' && !f.wing.tail) keys = 0
      if (f.wing.age && Math.abs(distance) < 24) keys = 0
    }
    flightTick(f, keys)
  }
  return f
}
// Rules are compared under the same controls, including no-hop and reversal probes.
export function windPrint(l: Law) {
  const ref = { jump: 36, fire: 56, coast: 68, steer: 0 as const }
  const w = shell(l, [{ gates: [[2000, 100]], radius: 1 }], ref)
  const out: number[] = []
  for (let i = 0; i < 4; i++) {
    const f = startFlight(w)
    for (let t = 0; t < 142; t++) {
      const mask = planInput(
        { ...l, source: i === 0 ? 'land' : i === 1 ? 'turn' : 'run' },
        { ...ref, fire: i === 3 ? 46 : 56 },
        t,
      )
      flightTick(f, mask)
      if (t % 6 === 0) out.push(Math.round(f.x / 16), Math.round(f.y / 16))
    }
  }
  return out
}
export const flightDiff = (l: Law, b: Law) => {
  const a = windPrint(l),
    v = windPrint(b)
  return Math.round((a.filter((n, i) => n !== v[i]).length * 100) / a.length)
}
