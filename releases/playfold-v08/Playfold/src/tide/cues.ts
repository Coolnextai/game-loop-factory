import type { Effect } from '../bell/game.ts'
import type { EventKind } from './world.ts'
export const mapping: Partial<Record<EventKind, Effect>> = {
  begin: 'arrival',
  jump: 'jump',
  guard: 'still',
  chain: 'good',
  skill: 'borrow',
  miss: 'miss',
  harm: 'hurt',
  help: 'bird',
  save: 'bird',
  pick: 'good',
  warn: 'danger',
  strike: 'fall',
  bell: 'dodge',
  won: 'escape',
  lost: 'break',
  bonus: 'good',
  clear: 'harmony',
}
