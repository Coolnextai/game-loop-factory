import { RIGHT, ACTION, EXTRA, start, floorY, tick } from './play.ts'
import { clamp, type Spec, has } from './spec.ts'
import { sample } from './evaluate.ts'

export function takeoff(s: Spec, index: number) {
  const g = start(s),
    i = clamp(index, 1, s.length - 1),
    before = g.islands[i - 1]
  const takeoffX = before.x + before.w - 34
  const z = g.state
  z.x = takeoffX
  z.y = floorY(g, i - 1)
  z.ground = z.high = i - 1
  z.vx = s.speed * 0.056
  z.cam = Math.max(0, Math.round(takeoffX - 244))
  return g
}
export function projectRoute(s: Spec, index: number, style = 0) {
  const g = takeoff(s, index),
    z = g.state
  const points: { x: number; y: number }[] = []
  const origin = z.cam
  let landing = -1
  for (let i = 0; i < 160; i++) {
    if (z.y > 551) break
    points.push({ x: Math.round(z.x - origin), y: Math.round(z.y - 4) })
    const jump =
      i === 0 || (style === 1 && has(s, 'double') && i === 26) || (style === 2 && has(s, 'glide') && i > 17)
    const dash = style === 3 && has(s, 'dash') && i === 19
    const dest = g.islands[index],
      distance = dest.x + dest.w * 0.49 - z.x
    tick(g, (distance > z.vx * 4 ? RIGHT : 0) | (jump ? ACTION : 0) | (dash ? EXTRA : 0))
    if (z.ground !== -1) {
      landing = z.ground
      points.push({ x: Math.round(z.x - origin), y: Math.round(z.y - 4) })
      break
    }
  }
  return { points, landing, valid: landing === index, ticks: z.t }
}
export function routeOverlay(s: Spec, index: number) {
  const g = takeoff(s, index),
    p = g.islands[index],
    y = floorY(g, index)
  const paths = [projectRoute(s, index)]
  for (const [n, f] of (['double', 'glide', 'dash'] as const).entries())
    if (has(s, f)) paths.push(projectRoute(s, index, n + 1))
  const best = paths.find(x => x.valid) ?? paths[0]
  return {
    g,
    i: index,
    paths,
    best,
    y,
    x: p.x - g.state.cam,
    w: p.w,
    px: p.x - (g.islands[index - 1].x + g.islands[index - 1].w),
    py: Math.round(g.state.y - y),
  }
}
export function witness(s: Spec) {
  const runs = [1, 2, 0].map(i => sample(s, 0, i))
  const proof = runs.find(x => x.win)
  return { runs, proof, furthest: Math.max(...runs.map(x => x.progress)) }
}
