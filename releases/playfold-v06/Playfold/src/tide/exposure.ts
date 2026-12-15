import { type Design, scene, difference } from './design.ts'
import { type Game, type Entry, create, tick, dialogue, inDanger } from './world.ts'
import { bow, sail, isolatedWeave } from './voyage.ts'
import { orbit, arena } from './sigilPlay.ts'
import { goalRing } from './wind.ts'

// A precondition for interpreting a preference. This tests observable game states,
// not the player's attention, and deliberately ignores rule names and invisible counters.
export function diverged(a: Game, b: Game) {
  if (
    a.screen !== b.screen ||
    a.stage.i !== b.stage.i ||
    a.d.hero !== b.d.hero ||
    a.health !== b.health ||
    a.dust !== b.dust ||
    a.port !== b.port
  )
    return true
  if (a.screen === 'won' || a.screen === 'lost') return a.result !== b.result || a.reason !== b.reason
  if (a.screen !== 'play') return JSON.stringify(dialogue(a)) !== JSON.stringify(dialogue(b))
  if (!!a.board !== !!b.board || !!a.flight !== !!b.flight || !!a.voyage !== !!b.voyage) return true
  if (
    a.d.materials?.scene !== b.d.materials?.scene ||
    a.d.materials?.prop !== b.d.materials?.prop ||
    a.d.materials?.fx !== b.d.materials?.fx ||
    a.d.materials?.motion !== b.d.materials?.motion
  )
    return true
  if (a.voyage && b.voyage) {
    const x = bow(a.voyage),
      y = bow(b.voyage)
    return (
      a.voyage.sea.cells.join('') !== b.voyage.sea.cells.join('') ||
      x.lanes[0] !== y.lanes[0] ||
      x.lanes[1] !== y.lanes[1] ||
      x.amber !== y.amber ||
      x.jade !== y.jade ||
      x.used !== y.used ||
      x.keys.length !== y.keys.length ||
      a.voyage.won !== b.voyage.won
    )
  }
  if (a.board && b.board) {
    const x = orbit(a.board),
      y = orbit(b.board)
    if (x.x !== y.x || x.y !== y.y || x.bits !== y.bits || x.bank !== y.bank || a.board.won !== b.board.won)
      return true
    const p = arena(a.board),
      q = arena(b.board)
    const goals = a.board.s.logic.goals
    if (
      p.limit !== q.limit ||
      goals.length !== b.board.s.logic.goals.length ||
      goals.some(k => !b.board!.s.logic.goals.includes(k))
    )
      return true
    if ((goals.includes('glow') || goals.includes('exact')) && p.marks !== q.marks) return true
    if ((goals.includes('guide') || goals.includes('cross')) && p.dock !== q.dock) return true
    if (goals.includes('harvest') && p.need !== q.need) return true
    return false
  }
  if (a.flight && b.flight) {
    const x = a.flight,
      y = b.flight
    return (
      x.pass !== y.pass ||
      x.done !== y.done ||
      Math.abs(x.x - y.x) > 5 ||
      Math.abs(x.y - y.y) > 5 ||
      x.wing.charge !== y.wing.charge ||
      goalRing(x).radius !== goalRing(y).radius ||
      goalRing(x).gates.some(
        ([u, v], i) => u !== goalRing(y).gates[i]?.[0] || v !== goalRing(y).gates[i]?.[1],
      )
    )
  }
  if (
    a.stage.verb !== b.stage.verb ||
    a.stage.enemy !== b.stage.enemy ||
    a.stage.split !== b.stage.split ||
    a.stage.deep !== b.stage.deep ||
    a.stage.required !== b.stage.required ||
    a.beacon !== b.beacon ||
    a.step !== b.step ||
    a.maxhp !== b.maxhp ||
    a.prize !== b.prize ||
    a.carry !== b.carry ||
    a.flame !== b.flame ||
    a.ward !== b.ward ||
    a.cool !== b.cool ||
    a.follow !== b.follow ||
    a.finish !== b.finish ||
    a.upgrade !== b.upgrade ||
    Math.abs(a.x - b.x) > 5 ||
    Math.abs(a.y - b.y) > 5 ||
    Math.abs(a.bird - b.bird) > 5 ||
    a.until !== b.until
  )
    return true
  if (a.d.signal !== b.d.signal && (inDanger(a) || inDanger(b))) return true
  if (
    (!a.d.materials?.scene && scene(a.d, a.stage.i, a.port) !== scene(b.d, b.stage.i, b.port)) ||
    (a.d.terrain !== b.d.terrain && a.stage.deep && b.stage.deep)
  )
    return true
  if (a.stage.verb === 'echo' && a.stage.marks[a.step] !== b.stage.marks[b.step]) return true
  if (
    a.stage.enemy !== 'none' &&
    (inDanger(a) !== inDanger(b) || (inDanger(a) && (a.center !== b.center || a.kind !== b.kind)))
  )
    return true
  return false
}
export function observeChange(
  d: Design,
  other: Design,
  keys: number[],
  seed: number,
  entry: Entry = {},
  second: Entry = entry,
) {
  const a = create(d, seed, entry),
    b = create(other, seed, second)
  if (
    d.voyage &&
    other.voyage &&
    isolatedWeave(d.voyage, other.voyage) &&
    difference(d, other).length === 1
  ) {
    // Compare eligibility on the same state. An unchanged primary trigger
    // cannot prove a player encountered the new branch. A legal cast must
    // actually alter the run. Showing a label or a rejected tap is insufficient.
    let cast = false
    for (const mask of keys) {
      const state = a.voyage
      const before = state && bow(state).keys
      const offered =
        !!mask &&
        state &&
        b.voyage &&
        !b.voyage.won &&
        before === bow(b.voyage).keys &&
        typeof sail(state.sea, bow(state), 'F') === 'string' &&
        typeof sail(b.voyage.sea, bow(b.voyage), 'F') !== 'string'
      tick(a, mask)
      tick(b, mask)
      if (state && before !== undefined && bow(state).keys.length > before.length) {
        if (offered) return true
        if (bow(state).keys.endsWith('F')) cast = true
      }
      if (cast && diverged(a, b)) return true
    }
    return false
  }
  if (diverged(a, b)) return true
  for (const mask of keys) {
    tick(a, mask)
    tick(b, mask)
    if (diverged(a, b)) return true
  }
  return false
}
