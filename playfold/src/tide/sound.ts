import { Chimes } from '../bell/sound.ts'
import type { Effect } from '../bell/game.ts'
import type { Game, EventKind } from './world.ts'
const mapping: Partial<Record<EventKind, Effect>> = {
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
const melody = [4, 7, 12, 7, 2, 0, 2, 7, 9, 12, 16, 19, 12, 9, 7, 0]
export class Song extends Chimes {
  pulse(g: Game) {
    if (!this.active) return
    for (let i = g.logs.length - 1; i >= 0 && g.logs[i].at === g.t; i--) {
      const k = mapping[g.logs[i].kind]
      if (k) this.cue(k, g.stage.i + g.step)
    }
    if (g.screen === 'play' && g.local % 24 === 0) {
      const u = Math.floor(g.local / 24),
        k = melody[(u + g.stage.i * 3) % melody.length]
      if (g.stage.i === 4 && g.port && u % 2 === 0) {
        this.note(k + 12, 0.8, 0.029, 0.1)
        this.note(k + 19, 0.91, 0.011, 0.21)
      }
      if (g.d.music === 'bells') {
        this.note(k, 1.3, 0.052)
        this.note(k + 12, 0.44, 0.018, 0.06)
      } else {
        this.note(k - 12, 0.67, 0.037, 0, 'triangle')
        this.note(k + 7, 1.12, 0.012, 0.08)
      }
      if (u % 4 === 0) this.note([-24, -20, -27, -29][Math.floor(u / 4) % 4], 2.4, 0.084)
    }
  }
}
