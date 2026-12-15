// A choice is meaningful here only if a different *input* can change its payoff.
// These are local counterfactuals, not player preferences or objective fun scores.
import { type Design } from '../../tide/design.ts'
import { create, J, K, F, LEFT, RIGHT, tickRate } from '../../tide/world.ts'
import { replay } from '../../tide/pilot.ts'
import { chart, payout } from '../../tide/voyage.ts'

export type Reward = 'dust' | 'shield'
export const rewards: Reward[] = ['dust', 'shield']
export const rewardNames = { dust: '星砂', shield: '护幕', neither: '均未开门', tie: '平手' }
type Attempt = { opened: boolean; dust: number; extended: boolean }
export type SwitchRow = {
  hold: number
  dust: Attempt
  shield: Attempt
  winner: Reward | 'tie' | 'neither'
}
export type Switch = {
  seed: number
  keys: Record<Reward, string>
  chart: string
  limit: number
  rows: SwitchRow[]
  changed: boolean
}

// Prefer a one-key change as late as possible. Never use the board's reward label
// as the result. The game still has to deliver it through the controller.
export function voyagePair(d: Design) {
  const sea = chart(d.voyage!, 0)
  const routes = sea.solutions.filter(r => !r.keys.includes('F'))
  let best: Record<Reward, string> | undefined
  let cost = Infinity
  for (const a of routes.filter(r => payout(r) === 'dust')) {
    for (const b of routes.filter(r => payout(r) === 'shield')) {
      const changes = [...a.keys].reduce((n, k, i) => n + (k === b.keys[i] ? 0 : 10 + a.keys.length - i), 0)
      if (changes < cost) {
        best = { dust: a.keys, shield: b.keys }
        cost = changes
      }
    }
  }
  return best
}

export function switchKeys(keys: string, hold: number) {
  const trace = Array<number>(249).fill(0)
  const move: Record<string, number> = { '<': LEFT, '>': RIGHT, J, K, F }
  for (const [i, key] of [...keys].entries()) trace[24 + i * 25] = move[key]
  trace.fill(RIGHT, 121)
  trace[132] |= J
  trace[248] |= J
  trace.splice(134, 0, ...Array<number>(hold).fill(0))
  return trace
}

export function choose(dust: Attempt, shield: Attempt): SwitchRow['winner'] {
  if (dust.opened !== shield.opened) return dust.opened ? 'dust' : 'shield'
  if (!dust.opened) return 'neither'
  return dust.dust === shield.dust ? 'tie' : dust.dust > shield.dust ? 'dust' : 'shield'
}

export function switchTest(
  d: Design,
  seed = 17,
  edges = false,
  scenario?: Record<Reward, string> & { lap: number },
): Switch | undefined {
  if (!d.voyage || d.main !== 'echo') return
  const entry = scenario ? { lap: scenario.lap } : {}
  const start = create(d, seed, entry)
  if (!start.voyage || start.stage.enemy !== 'none') return
  const keys = scenario ? { dust: scenario.dust, shield: scenario.shield } : voyagePair(d)
  if (!keys) return
  const limit = start.stage.duration - (248 - 132)
  const hold = Math.round((limit + tickRate) / tickRate) * tickRate
  const waits = edges
    ? [0, limit, limit + 1, hold, limit + 120, limit + 121, hold + 120]
    : [0, hold, hold + 120]
  const rows: SwitchRow[] = []
  function shoot(route: Reward, delay: number): Attempt | undefined {
    const trace = switchKeys(keys![route], delay)
    const g = replay(d, seed, trace, entry)
    if (
      g.passages[0]?.reward !== route ||
      g.passages[0].keys !== keys![route] ||
      g.t !== trace.length ||
      !g.logs.some(x => x.at === 133 && x.kind === 'chain')
    )
      return
    return {
      opened: g.logs.some(x => x.kind === 'clear' && x.i === 0),
      dust: g.dust,
      extended: g.logs.some(x => x.kind === 'guard' && x.note.includes('续时')),
    }
  }
  for (const hold of waits) {
    const dust = shoot('dust', hold)
    const shield = shoot('shield', hold)
    if (!dust || !shield) return
    rows.push({ hold, dust, shield, winner: choose(dust, shield) })
  }
  // The shield is not a free pass. Immediate performance and the upper bound matter.
  const changed = rows.every(r =>
    r.hold <= limit
      ? r.dust.opened && r.shield.opened && r.winner === 'dust'
      : r.hold <= limit + 120
        ? r.winner === 'shield' && r.shield.extended
        : r.winner === 'neither',
  )
  return { seed, keys, chart: start.voyage.sea.cells.join('/'), limit, rows, changed }
}

export function toggleGrace(d: Design): Design {
  if (!d.voyage || d.main !== 'echo') return d
  const voyage = { ...d.voyage }
  if (voyage.grace) delete voyage.grace
  else voyage.grace = true
  return { ...d, voyage }
}
