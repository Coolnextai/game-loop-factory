import { simulate, timeOf, recover, course, type Leg, type Flight } from './flight.ts'
import { ghostsEarned, report, createMission, beginBattle, startExit, planFrom, restore } from './saga.ts'
import { supply, recordPort, replayPort, verdict } from './harbor.ts'
import { pilotPort } from './portBench.ts'
import { pilot } from './pilot.ts'
import { makeSchedule, random, target, replay as reapply, type Spec } from './rules.ts'

const legs: Leg[] = ['contact', 'return', 'carry']
function record(f: Flight) {
  return {
    signals: f.signals,
    crossed: f.passes.filter(x => x.clear).length,
    used: f.passes.filter(x => x.spent != null).length,
    perfect: f.perfect,
    samples: f.focus === 1,
    linked: f.linked,
    damage: f.damage,
    near: f.near,
    seconds: +timeOf(f).toFixed(2),
    arrived: f.result === 'arrived',
    outcome: f.result,
  }
}
function probe(d: Spec, id: Leg) {
  const path = simulate(d, id, d.deep ? 'adaptive' : 'path')
  const straight = d.deep ? simulate(d, id, 'path') : undefined
  const idle = simulate(d, id, 'idle')
  const cruise = simulate(d, id, 'cruise')
  const chases = d.pursuit && d.deep && id !== 'contact'
  const ignore = chases ? simulate(d, id, 'straight') : undefined
  const lure = chases && d.counter ? simulate(d, id, 'decoy', 2) : undefined
  const again = recover(course(d, id), path.log)
  const stable =
    again.result === path.result &&
    again.step === path.step &&
    again.signals === path.signals &&
    again.damage === path.damage &&
    JSON.stringify(again.events) === JSON.stringify(path.events)
  return {
    path,
    row: {
      id,
      path: record(path),
      ignore: ignore && record(ignore),
      lure: lure && record(lure),
      straight: straight && record(straight),
      idle: record(idle),
      cruise: record(cruise),
      stable,
    },
  }
}
// A destroyed squadron is not selectable in the live console. The benchmark
// gets only the roster at the pause after wave 8, never subsequent casualties.
function present(f: ReturnType<typeof pilot>, group: number) {
  return !f.results.some(x => x.i < 8 && x.group === group && x.left === 0)
}
export function checkRoute(d: Spec) {
  const [contact, ret, carry] = legs.map(id => probe(d, id))
  const m = createMission(d)
  m.inbound = contact.path
  m.memory.contact = m.inbound.log
  beginBattle(m)
  const decisions = (['keep', 'link'] as const).flatMap(policy => {
    m.memory.protocol = policy
    if (d.deep) {
      m.memory.early = -1
      if (policy === 'link') {
        const before = pilot(d, 'cinema', undefined, planFrom(m))
        m.memory.early = [2, 3, 4, 0, 1].find(group => present(before, group)) ?? -1
      }
    }
    // The control policy deliberately permits losses, so the rescue calculation
    // can be verified against over-counting. It does not read the next mission.
    const f = (m.battle = pilot(d, 'cinema', undefined, planFrom(m)))
    m.memory.log = f.log
    return [ret, carry].map(result => {
      const leg = result === ret ? 'return' : 'carry'
      startExit(m, leg)
      // A second flight consumes only charges earned in this exact battle.
      const count = ghostsEarned(f)
      const o = (m.outbound = d.pursuit && count ? simulate(d, leg, 'decoy', count) : result.path)
      m.memory.last = o.log
      m.memory.stage = 'final'
      const out = report(m)
      const valid = out.total >= f.left && out.total <= 2000 && (leg === 'return' || out.total === f.left)
      let reloaded = false
      if (out.arrived && m.inbound?.result === 'arrived') {
        const again = restore(d, m.memory)
        reloaded =
          again.battle!.left === f.left &&
          JSON.stringify(out) === JSON.stringify(report(again)) &&
          JSON.stringify(again.outbound!.events) === JSON.stringify(o.events) &&
          again.outbound!.ghosts === count - o.passes.filter(p => p.spent != null).length
      }
      let port
      if (d.harbor && o.result === 'arrived') {
        const stock = supply(m)
        const flight = pilotPort(d, stock)
        const copy = replayPort(d, recordPort(flight))
        const same =
          JSON.stringify(copy.history) === JSON.stringify(flight.history) &&
          JSON.stringify(supply(restore(d, m.memory))) === JSON.stringify(stock)
        port = { stock, same, clear: verdict(flight).clear }
        reloaded = reloaded && same
      }
      return {
        port,
        policy,
        leg,
        credits: count,
        spent: o.passes.filter(p => p.spent != null).length,
        during: f.left,
        goal: target(d),
        valid,
        reloaded,
        ...out,
      }
    })
  })
  const options = d.deep ? trialDecision(d) : undefined
  return { seed: d.seed, options, flights: [contact.row, ret.row, carry.row], decisions }
}
// Paired run: both scripts see the same route, protocol, previous effort
// and forecast. Only the evacuation choice ahead of round nine changes.
function trialDecision(d: Spec) {
  const s = makeSchedule(d)
  const predicted = s.waves[8].hits[0].group
  return (['early', 'reserve', 'focus'] as const).map(style => {
    const play = (early: number) => pilot(d, style, s, { protocol: 'keep', signals: 3, sampled: true, early })
    const stay = play(-1),
      eligible = present(stay, predicted)
    const evac = eligible ? play(predicted) : stay
    return { style, predicted, eligible, stay: stay.left, evac: evac.left, change: evac.left - stay.left }
  })
}
// The paired scripts know only the timing cue, not the order behind the fog.
// Both calibrate 80 ms after the centre. The only change is diversion vs reveal.
// Keep the short, per-route receipts so adverse cases can be played back.
export function counterProof(d: Spec, seeds: number[]) {
  const plan = { protocol: 'keep' as const, signals: 3, sampled: true, early: -1 }
  const offset = 0.08
  const profiles = [
    ['reserve', 0.48],
    ['reserve', 1],
    ['focus', 0.23],
  ] as const
  return profiles.map(([style, interval]) => {
    const rows = seeds.map(seed => {
      const spec = { ...d, seed }
      const schedule = makeSchedule(spec)
      const run = (counter: boolean) => {
        const cfg = { ...spec, counter }
        const f = pilot(cfg, style, schedule, plan, offset, interval)
        const echo = reapply(cfg, f.log, Infinity, plan)
        return {
          left: f.left,
          orders: f.log.filter(x => typeof x.key === 'number').length,
          used: f.log.filter(x => x.key === 'sync').length,
          turned: f.results.filter(x => x.method === 'counter').length,
          stable:
            echo.left === f.left &&
            JSON.stringify(echo.results) === JSON.stringify(f.results) &&
            JSON.stringify(echo.events) === JSON.stringify(f.events),
        }
      }
      const before = run(false),
        after = run(true)
      return { seed, before, after, delta: after.left - before.left, saved: before.orders - after.orders }
    })
    const mean = (take: (row: (typeof rows)[number]) => number) =>
      +(rows.reduce((acc, row) => acc + take(row), 0) / rows.length).toFixed(2)
    return {
      style,
      interval,
      offset,
      n: rows.length,
      stable: rows.filter(x => x.before.stable && x.after.stable).length,
      diverted: mean(x => x.after.turned),
      saved: mean(x => x.saved),
      gained: rows.filter(x => x.delta > 0).length,
      lost: rows.filter(x => x.delta < 0).length,
      unchanged: rows.filter(x => x.delta === 0).length,
      mean: mean(x => x.delta),
      rows,
    }
  })
}
// Same roster, route, response cadence and public hints for every intervention.
// Keeping the charge is an explicit baseline. Do not count a carried ghost as a saved ship.
export function bridgeProof(d: Spec, seeds: number[]) {
  const policies = ['bond', 'replenish', 'store'] as const
  const plan = { signals: 3, protocol: 'keep' as const, early: -1 }
  const rows = seeds.map((seed, i) => {
    const spec = { ...d, seed }
    const cadence = [0.41, 0.56, 0.75, 0.94][i % 4]
    const sample = (mode?: (typeof policies)[number]) => {
      const f = pilot(spec, 'reserve', undefined, plan, undefined, cadence, mode)
      const r = reapply(spec, f.log, Infinity, plan)
      const stable =
        r.left === f.left &&
        r.stored === f.stored &&
        ghostsEarned(r) === ghostsEarned(f) &&
        JSON.stringify(r.results) === JSON.stringify(f.results) &&
        JSON.stringify(r.events) === JSON.stringify(f.events)
      return {
        left: f.left,
        ghosts: ghostsEarned(f),
        stock: f.stock,
        orders: f.log.filter(x => typeof x.key === 'number').length,
        calls: f.events.filter(x => x.type === 'route').length,
        echo: f.events.filter(x => x.type === 'echo').length,
        stable,
      }
    }
    return {
      seed,
      cadence,
      base: sample(),
      bond: sample('bond'),
      replenish: sample('replenish'),
      store: sample('store'),
    }
  })
  const stats = policies
    .filter(k => k !== 'store' || (d.deep && d.pursuit))
    .map(key => {
      const delta = rows.map(row => row[key].left - row.base.left)
      return {
        key,
        count: rows.length,
        mean: Math.round((10 * delta.reduce((s, v) => s + v, 0)) / rows.length) / 10,
        increased: delta.filter(n => n > 0).length,
        reduced: delta.filter(n => n < 0).length,
        unchanged: delta.filter(n => n === 0).length,
        extra: rows.filter(row => row[key].ghosts > row.base.ghosts).length,
        calls: rows.map(r => r[key].calls).reduce((s, n) => s + n, 0),
      }
    })
  const stable = rows.every(r => r.base.stable && policies.every(k => r[k].stable))
  return { rows, stats, stable }
}
export function campaignProof(d: Spec, n = 12) {
  const r = random(d.seed ^ 0x43122ca)
  const routes = Array.from({ length: n }, (_, i) =>
    checkRoute(i ? { ...d, seed: (r() * 4294967295) >>> 0 || 1 } : d),
  )
  const flights = routes.flatMap(x => x.flights),
    decisions = routes.flatMap(x => x.decisions)
  const plan = legs.map(id => {
    const rows = flights.filter(x => x.id === id)
    const goal = (x: ReturnType<typeof record>) => x.arrived && x.signals >= 3
    return {
      id,
      n,
      mastery: rows.filter(x => x.path.samples || (x.path.linked === x.path.signals && x.path.signals >= 3))
        .length,
      uniform: rows.filter(
        x =>
          x.straight &&
          (x.straight.samples || (x.straight.linked === x.straight.signals && x.straight.signals >= 3)),
      ).length,
      arrived: rows.filter(x => x.path.arrived).length,
      met: rows.filter(x => goal(x.path)).length,
      idle: rows.filter(x => goal(x.idle)).length,
      cruise: rows.filter(x => goal(x.cruise)).length,
      all: rows.filter(x => goal(x.path) && x.path.signals === { contact: 3, return: 5, carry: 4 }[id])
        .length,
      collisions: rows.reduce((k, x) => x.path.damage + k, 0),
      seconds: +(rows.reduce((k, x) => x.path.seconds + k, 0) / n).toFixed(2),
    }
  })
  const pursuit =
    d.pursuit && d.deep
      ? (['return', 'carry'] as const).map(id => {
          const rows = flights.filter(x => x.id === id)
          return {
            id,
            routes: n,
            straight: rows.filter(x => x.ignore?.crossed === 2 && x.ignore.arrived).length,
            manual: rows.filter(x => x.path.crossed === 2 && x.path.arrived).length,
            decoy: d.counter
              ? rows.filter(x => x.lure?.crossed === 2 && x.lure.used === 2 && x.lure.arrived).length
              : undefined,
            used: decisions.filter(x => x.leg === id).reduce((sum, x) => sum + x.spent, 0),
          }
        })
      : undefined
  const steady = flights.filter(x => x.stable).length,
    loaded = decisions.filter(x => x.valid && x.reloaded).length
  const counter = d.counter
    ? counterProof(
        d,
        routes.map(x => x.seed),
      )
    : undefined
  const bridge = d.logistics
    ? bridgeProof(
        d,
        routes.map(r => r.seed),
      )
    : undefined
  const replay =
    (!bridge || bridge.stable) &&
    steady === flights.length &&
    loaded === decisions.length &&
    (!counter || counter.every(x => x.stable === n))
  const reachable = plan.every(row => row.all === n && !row.idle)
  const tradeoffs = d.deep
    ? (['early', 'reserve', 'focus'] as const).map(style => {
        const delta = routes
          .flatMap(x => x.options || [])
          .filter(x => x.style === style && x.eligible)
          .map(x => x.change)
        return {
          style,
          eligible: delta.length,
          gained: delta.filter(x => x > 0).length,
          lost: delta.filter(x => x < 0).length,
          unchanged: delta.filter(x => x === 0).length,
          mean: +(delta.reduce((a, b) => a + b, 0) / Math.max(1, delta.length)).toFixed(1),
        }
      })
    : undefined
  return { count: n, plan, steady, loaded, replay, reachable, routes, tradeoffs, counter, pursuit, bridge }
}
