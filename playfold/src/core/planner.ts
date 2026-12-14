import {
  type Game,
  LEFT,
  RIGHT,
  ACTION,
  EXTRA,
  BRAKE,
  floorY,
  curvature,
  carPos,
  options,
  maturity,
} from './play.ts'
import { has, rand, mixSeed, type Spec } from './spec.ts'
import {
  FORWARD,
  SERVICE,
  STRETCH,
  wave,
  tune,
  relay,
  SCAN,
  railPad,
  riding,
  railFrames,
  flightRing,
  airCell,
  hasCache,
} from './orbit.ts'
export const policies = {
  space: ['突进穿越', '补给绕行', '机动探索'],
  jump: ['初次探索', '稳健落点', '收集优先'],
  rally: ['直道加速', '保守过弯', '近路优先'],
  grow: ['随收随卖', '高价出货', '优先改良'],
}
export const cast = (s: Spec) =>
  s.mission === 'flight'
    ? ['极速直飞', '补给收集', '机动穿环']
    : s.mission === 'drift'
      ? ['直道加速', '制动漂移', '连续过弯']
      : policies[s.kind]
export function planner(g: Game, policy: number) {
  if (g.spec.kind === 'space') return spacePilot(g, policy)
  const random = rand(741134 + mixSeed(g.seed * 3 + policy))
  const delay = g.islands.map(() => random() - 0.5)
  const { spec: s } = g
  let target = 1,
    jumpAt = 0
  const reactions = [14, 6, 3][policy]
  let response = 0
  return () => {
    const z = g.state
    if (s.kind === 'grow') {
      if (z.t % 24 !== 12) return 0
      const opt = options(g),
        ripe = z.plants.filter(p => p >= maturity(s)).length
      const later = s.length - z.day,
        price = g.days[z.day - 1].price
      if (s.mission === 'orders' && policy > 0 && later > 0 && z.bypasses < (s.length >= 12 ? 2 : 1)) {
        if (z.day % 3 === 0 && z.stock >= 4) return ACTION
        if (ripe && z.stock < 4) return RIGHT
        if (!opt[0].disabled) return LEFT
        if (ripe) return RIGHT
        if (z.day % 3 !== 0) return EXTRA
      }
      if (
        !opt[2].disabled &&
        (later === 0 ||
          policy === 0 ||
          price >= 6 ||
          z.stock >= 6 ||
          (has(s, 'order') && z.day % 3 === 0 && z.stock >= 4))
      )
        return ACTION
      if (later < 2 && ripe) return RIGHT
      if (policy === 2 && has(s, 'improve') && z.soil < 2 && z.cash >= 6 && !opt[3].disabled && later >= 4)
        return EXTRA
      if (!opt[0].disabled && (z.plants.filter(x => x > 0).length < 4 || !ripe) && later >= 2) return LEFT
      if (ripe) return RIGHT
      if (z.stock && (later <= 2 || policy === 2 || price >= 5)) return ACTION
      return opt.find(x => !x.disabled)?.value || 0
    }
    if (s.kind === 'rally') {
      const r = g.road[z.stage],
        p = z.y - r.start
      if (z.t % reactions === 0) {
        const l = has(s, 'traffic') && p > 210 && p < 490,
          gate = has(s, 'gates') && policy === 2 && p > 575 && p < 805
        let aim = gate ? r.gate : 0
        if (l && Math.abs(carPos(r, z.t)) < 0.5 && policy !== 0) aim = carPos(r, z.t) > 0 ? -0.6 : 0.6
        const curve = curvature(g, z.y + z.vy * 6)
        const distance = aim - z.x - z.vx * 6 + curve * 0.082 + (random() - 0.5) * [0.48, 0.18, 0.1][policy]
        response = Math.abs(distance) < 0.05 ? 0 : distance > 0 ? RIGHT : LEFT
        if (policy === 1 && Math.abs(curve) > 0.82) response |= BRAKE
      }
      if (
        s.mission === 'drift' &&
        policy > 0 &&
        !z.drifted &&
        Math.abs(curvature(g, z.y)) > 0.28 &&
        Math.abs(z.x) < 0.56
      )
        return (curvature(g, z.y) > 0 ? RIGHT : LEFT) | BRAKE
      let canSpend = policy !== 2 || !has(s, 'shared') || !has(s, 'gates') || z.energy > 1 || p > 808
      return response | (canSpend && !z.fast && z.energy > 0 && !(z.last & ACTION) ? ACTION : 0)
    }
    if (z.ground >= 0) {
      target = z.ground + 1
      if (target >= g.islands.length) return RIGHT
      const p = g.islands[z.ground],
        next = g.islands[target]
      const variability = [100, 42, 22][policy]
      const d = [46, 23, 8][policy] + delay[target] * variability + Math.sin(z.crashes * 4) * 6
      if (p.x + p.w - z.x <= d && !(z.last & ACTION)) {
        jumpAt = z.t
        return RIGHT | ACTION
      }
      if (
        has(s, 'drift') &&
        policy > 0 &&
        p.x + p.w - z.x < 70 &&
        floorY(g, target, z.t + 45) < p.y - 104 &&
        next.y - p.y >= -99
      )
        return 0
      return RIGHT
    }
    const next = g.islands[target]
    if (!next) return RIGHT
    const dest = next.x + next.w * 0.48,
      delta = dest - z.x,
      range = next.x - z.x,
      ty = floorY(g, target)
    let move = delta > z.vx * 4 ? RIGHT : delta < -10 ? LEFT : 0
    if (z.coyote > 0) return RIGHT | ACTION
    const risky = z.y > ty - 36 && z.vy > 0 && range > 0
    if (
      has(s, 'double') &&
      z.jumps === 1 &&
      !(z.last & ACTION) &&
      ((risky && policy > 0) || (policy === 0 && z.t - jumpAt === 28))
    )
      move |= ACTION
    if (has(s, 'glide') && z.vy > 0 && range > 35) move |= ACTION
    if (has(s, 'dash') && range > 60 && z.vy >= 0 && policy !== 0) move |= EXTRA
    return move
  }
}

// Every policy issues the same input masks as a person. Waypoints are reset after a fall.
// The navigator has access to route distances and pulse timing but never changes the state.
function spacePilot(g: Game, policy: number) {
  const { spec: s, state: z, region: r } = g,
    o = z.orbit!
  let section = -1,
    falls = -1,
    waypoint = 0,
    side = false,
    timing = 0
  const rng = rand(82531 + mixSeed(g.seed * 179 + s.seed))
  const steer = (x: number, eps = 0.18) => {
    const error = x - z.x - z.vx * (z.ground < 0 ? 0.135 : 0.052)
    return Math.abs(error) < eps ? 0 : error > 0 ? RIGHT : LEFT
  }
  return () => {
    if (s.mission === 'flight') {
      const f = r!.areas[z.stage]
      const side =
        f &&
        hasCache(s) &&
        !z.picked.includes(f.i) &&
        z.y < f.start + 17.2 &&
        (policy === 1 || (policy === 2 && f.supply >= 5))
      const target = side ? airCell(f) : flightRing(g)
      const noisy = policy === 0 && f ? Math.sin(f.phase * 41 + g.seed * 7) * 3.25 : 0
      const height = target.h - o.h - o.dh * 0.098
      const offset = target.x - z.x - z.vx * 0.098 + noisy
      const pitch = Math.abs(height) < 0.12 ? 0 : height > 0 ? FORWARD : 64
      const yaw = Math.abs(offset) < 0.13 ? 0 : offset > 0 ? RIGHT : LEFT
      const slow =
        policy !== 0 &&
        ((side && target.y - z.y < 8) ||
          Math.abs(offset) + Math.abs(height) > Math.max(1, (target.y - z.y) * 0.53))
      const boost = policy === 0 && has(s, 'impulse') && !o.cool && !(z.last & EXTRA)
      return yaw | pitch | (slow ? BRAKE : boost ? EXTRA : 0)
    }
    if (has(s, 'rail')) {
      if (riding(g)) return z.t - o.railAt === railFrames / 2 - 1 ? ACTION : 0
      if (railPad(g) && policy === 2 && o.air > 10 * 60) return z.last & BRAKE ? 0 : BRAKE
    }
    if (o.fallCount !== falls) {
      falls = o.fallCount
      section = -1
    }
    // After repair, move through the rest of the hub. With no checkpoint, cross earlier zones again.
    const i = Math.min(z.stage, Math.max(0, Math.floor((z.y + 3.2) / STRETCH)))
    const f = r!.areas[i]
    if (!f) return FORWARD | BRAKE | steer(r!.endX)
    if (section !== i) {
      section = i
      waypoint = 0
      side =
        policy === 1 ||
        (policy === 2 && (f.gap >= 3.1 || z.hearts === 1 || (has(s, 'oxygen') && f.supply >= 6)))
      timing = (rng() - 0.5) * (policy === 0 ? 2.1 : 0.44)
    }
    const y = z.y - f.start
    let action = has(s, 'service') && z.hearts < s.lives && o.air > 28 * 60 && policy === 2 ? SERVICE : BRAKE
    if (has(s, 'sync') && tune(g).needs) {
      const close = relay(g)
      if (close.distance > 3 || !tune(g, z.t + 1).ok) action = 0
      if (close.distance < 4.5 && has(s, 'compass') && policy === 2 && z.t - o.scan > 200) action |= SCAN
      if (close.distance < 1.45) return steer(f.end) | action
    }
    if (has(s, 'rail') && y < 8) action &= ~BRAKE
    if (side) {
      if (waypoint === 0) {
        if (y < 5.42) return FORWARD | action | steer(f.x)
        waypoint = 1
      }
      if (waypoint === 1) {
        if (Math.abs(z.x - f.side) > 0.51) return steer(f.side, 0.07) | action
        waypoint = 2
      }
      if (waypoint === 2) {
        if (y < 28.12) return FORWARD | action | steer(f.side)
        waypoint = 3
      }
      if (waypoint === 3) {
        if (Math.abs(z.x - f.end) > 0.52) return steer(f.end, 0.07) | action
        waypoint = 4
      }
      return FORWARD | action | steer(f.end)
    }
    const m = FORWARD | action | steer(y > 26.5 ? f.end : f.main)
    const lastEdge = 27.4 - f.gap * 0.82
    if (z.ground >= 0 && !(z.last & ACTION)) {
      if ((y >= 6.15 + timing && y < 7.55) || (y > lastEdge - (1.42 + timing) && y < lastEdge + 0.16))
        return m | ACTION
      const w = wave(g, f),
        dist = w.y - z.y
      if (has(s, 'surge') && w.active && i > o.wave && dist > 0 && dist < 1.94 + timing) {
        if (has(s, 'impulse') && !o.cool && !(z.last & EXTRA)) return m | EXTRA
        if (policy !== 0 || timing > 0) return m | ACTION
      }
    }
    if (
      z.ground < 0 &&
      o.dh < 0 &&
      o.h < 0.65 &&
      has(s, 'jets') &&
      z.jumps === 1 &&
      (y < 7.3 + f.gap || (y > lastEdge && y < 27.4))
    )
      return m | ACTION
    return m
  }
}
