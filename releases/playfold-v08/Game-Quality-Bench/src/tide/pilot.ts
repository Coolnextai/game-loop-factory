import { goalRing, planInput } from './wind.ts'
import { type Design, type Verb, verbs } from './design.ts'
import {
  type Game,
  type Entry,
  LEFT,
  RIGHT,
  JUMP,
  F,
  J,
  K,
  L,
  nextHit,
  inDanger,
  inBeat,
  canSkill,
  available,
  atExit,
  exitAt,
  count,
  spin,
  create,
  tick,
  vault,
  dialogue,
  inheritedEntry,
} from './world.ts'

export const approaches = {
  keeper: '救援留砂',
  sprinter: '直达终幕',
  artist: '救援连技',
  saver: '护送铸铃',
  trader: '独行留存',
  rookie: '慢反应',
  rush: '冒进',
  spam: '只按 J',
} as const
export type Approach = keyof typeof approaches
export const actors = Object.keys(approaches) as Approach[]
export type Controller = {
  style: Approach
  rescue: boolean
  spend: boolean
  forge: boolean
  vow: boolean
  aim: number
  grab: boolean
  slow: boolean
  risky: boolean
}
export function control(style: Approach, seed: number): Controller {
  return {
    style,
    rescue: !['sprinter', 'trader', 'rush'].includes(style),
    spend: ['sprinter', 'artist', 'rush'].includes(style),
    forge: ['sprinter', 'saver', 'rookie'].includes(style),
    vow: style !== 'saver' && style !== 'rush',
    grab: ['saver', 'artist', 'trader', 'keeper'].includes(style),
    aim: Math.floor(spin(seed, 113) * 7) + 8,
    slow: style === 'rookie',
    risky: style === 'rush',
  }
}
function move(g: Game, to: number, gather: boolean) {
  const n = to - g.x,
    dir = Math.sign(n),
    dist = Math.abs(n)
  let out = dist > 10 ? (dir > 0 ? RIGHT : LEFT) : 0
  if (g.floor && !(g.prior & JUMP)) {
    const next =
      g.stage.split && g.y === g.stage.height
        ? (dir > 0 ? [319, 806] : [882, 398]).find(x => (x - g.x) * dir >= -4 && (x - g.x) * dir < 35)
        : undefined
    if (next !== undefined && dist > 48) out |= JUMP
    else if (
      gather &&
      !g.prize &&
      g.stage.deep &&
      g.y === g.stage.height &&
      Math.abs(g.x - g.stage.prize) > 59 &&
      Math.abs(g.x - g.stage.prize) < 205 &&
      (g.stage.prize - g.x) * dir > 0 &&
      dist >= 126 &&
      !g.stage.split
    )
      out |= JUMP
  }
  return out
}
import { weaveKey } from './weave.ts'
import { bow, steerPlan } from './voyage.ts'
// Drivers can read the world, but their only effect is returning the same button mask as the player.
export function input(g: Game, c: Controller) {
  if (g.screen === 'won' || g.screen === 'lost') return 0
  if (c.style === 'spam') return g.t % 10 === 1 ? J : 0
  if (g.voyage) {
    const v = g.voyage
    if (v.won || g.t - v.changed < (c.style === 'rookie' ? 34 : 24) || g.prior) return 0
    const plan = steerPlan(v, c.grab || c.style === 'trader' || c.style === 'artist')
    const key = plan.keys[bow(v).keys.length]
    return key === 'F' ? F : key === '<' ? LEFT : key === '>' ? RIGHT : key === 'K' ? K : J
  }
  if (g.flight) {
    const f = g.flight
    if (f.done) return 0
    return planInput(f.wind.law, goalRing(f).plan, f.frame)
  }
  if (g.board) {
    // Pass the proved input through the same controls as a player, never patch world state.
    // This is a route check. Independent, unscripted policies are tested separately in the lab.
    const b = g.board
    const path = b.s.rooms[b.index].witness
    if (b.won || g.t - b.changed < (c.style === 'rookie' ? 25 : 17) || g.prior) return 0
    if (!path.startsWith(b.path)) return JUMP
    const key = path[b.path.length]
    return key === '<' ? LEFT : key === '>' ? RIGHT : key === 'J' ? J : K
  }
  if (g.screen !== 'play') {
    if (g.prior & (J | K)) return 0
    const port =
      g.shore && c.rescue && c.style !== 'rookie'
        ? g.shore === 'bridge'
        : ['keeper', 'artist', 'trader', 'rush'].includes(c.style)
    const plan =
      g.screen === 'encounter'
        ? c.rescue
        : g.screen === 'reunion'
          ? c.vow || c.forge
          : g.screen === 'post'
            ? c.style !== 'artist'
            : g.screen === 'route'
              ? port
              : g.screen === 'contract'
                ? c.grab || c.risky
                : g.screen === 'ask'
                  ? c.rescue
                  : g.screen === 'forge'
                    ? c.forge
                    : g.screen === 'duet'
                      ? c.spend || c.style === 'saver'
                      : c.vow
    return plan && g.dust >= dialogue(g).cost ? J : K
  }
  const s = g.stage
  if (g.finish) return atExit(g) ? 0 : move(g, exitAt(g), g.port && s.i === 4 && c.grab && g.dust < 6)
  const noise = spin(g.seed, g.wave + 221 * s.i + 811)
  const now = nextHit(g)
  const wait = c.slow ? Math.floor(7 + noise * 17) : c.risky ? Math.round(7 + noise * 27) : c.aim
  const availableJ = !(g.prior & J) && !g.recover && (!c.slow || g.local % 13 === 0 || s.verb === 'counter')
  const activated = c.spend && canSkill(g) && !(g.prior & K)
  let out = 0
  const shield = !g.cool && !(g.prior & L) && !c.risky && inDanger(g) && now < 33
  if (s.verb !== 'counter' && shield) out |= L
  if (s.verb === 'counter') {
    if ((!inBeat(g) || Math.abs(g.x - g.center) > 35 || !g.floor) && !g.parried)
      out |= move(g, g.center, false)
    if (activated && g.hold > 0) out |= K
    else if (availableJ && now === Math.min(wait, c.slow || c.risky ? 90 : s.window - 2)) out |= J
    if (c.slow && shield && now < 8) out |= L
  } else if (s.verb === 'echo') {
    const to = s.marks[g.step]
    out |= move(g, to, c.grab)
    if (availableJ && Math.abs(g.x - to) < 49 && g.y >= 405 && g.y <= 598) out |= J
    else if (activated && Math.abs(g.x - to) > 150) out |= K
  } else if (s.verb === 'guide') {
    if (g.beacon && g.lock && g.bird === 640) {
      out |= move(g, 640, false)
      if (availableJ && Math.abs(g.x - 640) < 52 && g.y > 382) out |= J
    } else if (!g.follow) {
      if (availableJ && Math.abs(g.x - g.bird) < 56) out |= J
      out |= move(g, g.bird, false)
    } else {
      const dest = s.marks[1] + 58 * s.direction
      const run = (g.x - g.bird) * s.direction
      const together = run < 97 || c.spend || c.risky
      if (together || !g.floor || (g.stage.split && [319, 398, 806, 882].some(x => Math.abs(x - g.x) < 70)))
        out |= move(g, dest, c.grab)
      if (activated && run > 227) out |= K
    }
  } else {
    const loaded = count(g.carry)
    // After a failed heavy delivery try a shorter trip instead of repeating the same loop.
    const learned =
      !c.risky &&
      loaded >= 2 &&
      g.logs.some(e => e.at >= g.t - g.local && e.kind === 'harm' && e.note === '星簇散落，回去找找')
    const safeBatch = learned || (c.style === 'keeper' && !g.upgrade && s.i === 5 && s.split)
    const needsDrop =
      loaded + g.step >= s.required || loaded >= (g.d.load === 'seal' || safeBatch ? 2 : c.risky ? 4 : 3)
    if (activated && (needsDrop || loaded >= 2)) out |= K
    else if (needsDrop) {
      const to = g.x < (safeBatch ? 640 : 520) ? 104 : 1176
      out |= move(g, to, false)
      if (availableJ && vault(g)) out |= J
    } else {
      const to = s.marks.find((_, i) => !(g.collect & (1 << i))) ?? exitAt(g)
      out |= move(g, to, c.grab)
      if (availableJ && available(g) >= 0 && Math.abs(g.x - to) < 49) out |= J
    }
  }
  // Jump a low wave when the shared shield is cooling down. Heavy loads cannot clear every gap.
  if (
    s.verb === 'salvage' &&
    s.enemy !== 'none' &&
    g.kind === 'sweep' &&
    !c.risky &&
    inDanger(g) &&
    !g.ward &&
    g.cool &&
    g.floor &&
    now > 14 &&
    now <= 19 &&
    !(g.prior & JUMP)
  ) {
    const nearGap = s.split && g.y === s.height && [319, 398, 806, 882].some(x => Math.abs(g.x - x) < 206)
    if (!nearGap) out |= JUMP
  }
  return out
}
export function drive(
  d: Design,
  seed = 17,
  style: Approach = 'keeper',
  entry: Entry = {},
  record = false,
  limit = d.sigil || d.wind ? 6800 : 5150,
) {
  const game = create(d, seed, entry),
    trace: number[] = [],
    pilot = control(style, seed)
  const max = style === 'spam' ? 420 : limit
  for (let i = 0; i < max && game.screen !== 'lost' && game.screen !== 'won'; i++) {
    const mask = input(game, pilot)
    if (record) trace.push(mask)
    tick(game, mask)
    if (game.local > 1800) break
  }
  return { game, trace }
}
export function hash(g: Game) {
  const list = [
    g.screen,
    g.t,
    g.stage.i,
    g.local,
    g.step,
    g.health,
    g.dust,
    g.gift,
    g.seals,
    g.inherit,
    g.contract,
    g.stakeAt,
    +g.saved,
    +g.upgrade,
    +g.vow,
    g.damage,
    g.special,
    g.assists,
    g.result,
    g.reason,
    Math.round(g.x * 100),
    Math.round(g.y * 100),
    g.verbs.join(','),
    g.closed.join(','),
    g.flows.join(','),
    g.prize,
    g.carry,
    g.collect,
    g.until,
    g.flame,
    g.follow,
    g.ward,
    g.invincible,
    g.cool,
    g.wave,
    g.logs.length,
    ...(g.d.sigil || g.d.wind ? [g.seed] : []),
    ...(g.d.episode ? [g.lent, g.reunited, g.helped] : []),
    ...(g.d.voyage?.weave ? [weaveKey(g.d.voyage.weave)] : []),
    ...(g.d.voyage?.grace ? [+!!g.echoGrace] : []),
    ...(g.d.voyage
      ? [g.seed, JSON.stringify(g.passages), g.voyage && bow(g.voyage).keys, g.voyage?.retries]
      : []),
    ...(g.d.wind
      ? [
          JSON.stringify(g.flights),
          g.flight?.index,
          g.flight?.frame,
          g.flight?.pass,
          g.flight?.resets,
          g.flight?.x,
          g.flight?.y,
          g.flight?.vx,
          g.flight?.vy,
          JSON.stringify(g.flight?.wing),
          JSON.stringify(g.wing),
        ]
      : []),
    ...(g.d.sigil
      ? [
          JSON.stringify(g.sigils),
          g.board?.path,
          g.board?.index,
          g.board?.undo,
          g.board?.resets,
          g.board?.attempts,
        ]
      : []),
    ...(g.shore ? [g.shore, g.carryMail] : []),
  ]
  let h = 1711
  for (const char of list.join('/')) h = Math.imul(h ^ char.charCodeAt(0), 16777619)
  return (h >>> 0).toString(36)
}
export function replay(d: Design, seed: number, trace: number[], entry: Entry = {}, limit = trace.length) {
  const g = create(d, seed, entry)
  for (let i = 0; i < Math.min(limit, trace.length); i++) tick(g, trace[i])
  return g
}
export function take(d: Design, style: Approach = 'keeper', seed = 17, entry: Entry = {}) {
  const r = drive(d, seed, style, entry, true)
  return { ...r, style, seed, entry, d }
}
export type Take = ReturnType<typeof take>
export function heroMoment(r: Take, v: Verb) {
  const at = (kind: string, n = 0) => r.game.logs.filter(e => e.kind === kind)[n]?.at
  const choices = {
    guide: (at('chain') ?? 0) + 21,
    counter: (at('bell') ?? at('warn') ?? 78) + 8,
    echo: (at('chain') ?? 0) + 38,
    salvage: (at('pick', 2) ?? at('pick') ?? 50) + 7,
  }
  return Math.min(r.trace.length, choices[v])
}

export const nextEntry = (g: Game, style: Approach) =>
  inheritedEntry(g, g.contract === 'complete' ? 'double' : style === 'keeper' ? 'feather' : 'tide')
export function nextTake(t: Take) {
  const entry = nextEntry(t.game, t.style)
  return entry ? take(t.d, t.style, t.seed + 97, entry) : undefined
}
export function letterSample(d: Design) {
  if (d.crossing !== 'letters') return
  for (const style of ['keeper', 'saver'] as const) {
    const r = nextTake(take(d, style))
    if (!r) continue
    const event = r.game.logs.find(e => e.kind === 'choice' && e.note.startsWith('接信'))
    if (event)
      return {
        d,
        title: '双岸来信',
        seed: r.seed,
        entry: r.entry,
        prefix: r.trace.slice(0, event.at - 1),
        hands: true,
      }
  }
}
export const solution = (g: Game) => g.verbs.filter(v => verbs.includes(v as Verb)).join('+')

// Prefer a real playable fork over a pair of simultaneous opening shots.
export function splitMoment(A: Take, B: Take) {
  const end = Math.min(A.trace.length, B.trace.length)
  if (!end) return 0
  const a = create(A.d, A.seed, A.entry),
    b = create(B.d, B.seed, B.entry)
  let best = -1,
    at = Math.min(end - 1, 52)
  for (let i = 0; i < end; i++) {
    tick(a, A.trace[i])
    tick(b, B.trace[i])
    if (a.screen !== 'play' || b.screen !== 'play' || a.finish || b.finish) continue
    if (a.local < 19 || b.local < 19) continue
    const score =
      100 * Number(a.stage.verb !== b.stage.verb) +
      24 * Number(a.stage.i !== b.stage.i) +
      11 * Number(a.stage.enemy !== b.stage.enemy) +
      Math.min(6, Math.abs(a.x - b.x) / 92) +
      3 * Number(inDanger(a)) +
      3 * Number(inDanger(b)) +
      Number(a.step !== b.step) +
      0.6 * Number(a.bird !== b.bird) +
      0.6 * Number(a.follow !== b.follow) +
      0.5 * Number(a.floor !== b.floor) -
      Math.max(0, i - 90) * 0.0004
    if (score > best) {
      best = score
      at = i + 1
    }
  }
  return at
}
