import {
  type FlightPlan,
  type Wind,
  type Law,
  type Hoop,
  windName,
  checkWind,
  replayFlight,
  setupFrames,
  startFlight,
  flightTick,
  planInput,
  airborneCenter,
} from './wind.ts'

// Work backwards from reachable motion. The pilot still has to press actual keys.
// A demonstration is accepted only if at least one route breaks with its combo removed.
type Level = Wind['routes'][number]
type Shape = { x: number; y: number; phase: number; link: number }
type Candidate = { room: Level; value: number; needed: boolean }
const distance = (a: Hoop, b: Hoop) => Math.hypot(a[0] - b[0], a[1] - b[1])
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)))
const centre = (x: number, y: number): Hoop => [clamp(x, 197, 1128), clamp(y, 140, 350)]
function run(law: Law, plan: FlightPlan, link = true) {
  const offstage = { gates: [[2000, 400] as Hoop], radius: 1, plan }
  const g = startFlight({ v: 1, name: '', law, routes: [offstage] })
  const dots: Shape[] = []
  for (let frame = 0; frame < setupFrames(law) + plan.fire + 94; frame++) {
    flightTick(g, planInput(law, plan, frame), link ? 'none' : 'link')
    if (g.wing.age && g.x >= 165 && g.x < 1185) {
      dots.push({ x: g.x, y: airborneCenter(g), phase: g.wing.age, link: g.wing.tail })
    }
    if (g.retry) break
  }
  return dots
}
export function composeCourse(law: Law, seed: number, pace: 'standard' | 'easy' | 'hard' = 'standard') {
  let state = seed
  const rand = (range: number) =>
    Math.floor((((state = (Math.imul(state, 1664525) + 1013904223) | 0) >>> 0) * range) / 4294967296)
  const routes: Level[] = []
  let used = 0
  for (let index = 0; index < 3; index++) {
    const radius = [74, 61, 52][index] + (pace === 'hard' ? -7 : pace === 'easy' ? 7 : 0)
    const choices: Candidate[] = []
    for (let j = 0; j < 92; j++) {
      const jump = 23 + index * 18 + rand(30) + (law.impulse === 'recoil' ? 16 : 0)
      const fire = jump + (law.source === 'crest' ? 14 + rand(15) : 8 + rand(21))
      const coast = fire + [4, 7, 10, 13, 16, 21, 24, 30][rand(8)]
      const steer = law.trigger === 'free' || j % 5 === 2 ? 0 : j % 6 === 4 ? -1 : 1
      const plan: FlightPlan = { jump, fire, coast, steer }
      const dots = run(law, plan)
      const good = dots.filter(o => o.y >= 105 && o.y <= 383)
      if (good.length < 4 || !dots.some(o => o.link)) continue
      const ordinary = run(law, plan, false)
      let margin = -Infinity,
        endAt: Hoop | undefined,
        startAt: Hoop | undefined
      for (let n = 0; n < good.length; n += 2) {
        const a = good[n]
        if ((!a.link && index > 0) || a.phase < 5) continue
        const end = centre(a.x, a.y)
        const h = ordinary.reduce((v, o) => Math.min(v, (o.x - end[0]) ** 2 + (o.y - end[1]) ** 2), 1e6)
        const away = Math.min(radius * 1.6, Math.sqrt(h))
        let first: Hoop | undefined,
          d = 0
        if (index) {
          for (let k = 0; k < n - 3; k += 2) {
            const z = good[k]
            if (z.phase < 3) continue
            // The rings must remain legible even on a backtracking trajectory.
            const delta = Math.hypot(z.x - a.x, z.y - a.y) || 1
            const o = centre(
              z.x + ((z.x - a.x) * radius * 0.31) / delta,
              z.y + ((z.y - a.y) * radius * 0.31) / delta,
            )
            const gap = distance(o, end)
            if (gap > 2 * radius + 14 && gap > d) {
              first = o
              d = gap
            }
          }
          if (!first) continue
        }
        const quality =
          (index ? away : 0) +
          Math.min(d, 236) * 0.23 -
          Math.abs(a.y - 255) * 0.12 -
          (index ? 0 : Math.abs(a.phase - 17) * 1.1)
        if (quality > margin) {
          margin = quality
          endAt = end
          startAt = first
        }
      }
      if (!endAt || (index && !startAt)) continue
      const room: Level = { gates: startAt ? [startAt, endAt] : [endAt], radius, plan }
      const trial: Wind = { v: 1, name: '', law, routes: [room] }
      const actual = replayFlight(trial, 0)
      if (!actual.done) continue
      const needed = !replayFlight(trial, 0, plan, 0, 0, 'link').done
      const hits = [-9, 9, -6, 6, -3, 3].filter(t => replayFlight(trial, 0, plan, t).done).length
      const score =
        (needed ? (index ? 9 : 1) : 0) +
        hits +
        0.4 * Number(steer === 1 || law.trigger === 'free') +
        margin * 0.012 +
        rand(50) * 0.003
      choices.push({ room, value: score, needed })
      if (choices.length >= 7 && (index === 0 || choices.some(x => x.needed))) break
    }
    const choice = choices.sort((a, b) => b.value - a.value)[0]
    if (!choice) return
    routes.push(choice.room)
    used += Number(choice.needed)
  }
  if (!used) return
  const wind: Wind = { v: 1, name: windName(law), law, routes }
  try {
    checkWind(wind)
    return wind
  } catch {
    return
  }
}
