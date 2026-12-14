// The projects the studio opens (plan SU.1): the sample level, every gameplay to try on its own (src/act/tries.js),
// and the base itself (not a game: what every game stands on, docs/18; its test field, a place for each ability).
import { TRIES } from '../../src/act/tries.js';

export const ENTRIES = [
  { id: 'harbor', name: '海盗岛小镇', level: 'harbor', tag: '样板关', t: null },
  ...TRIES.map((t) => ({ id: t.id, name: t.name, level: t.level, tag: t.changes ? '一句话加的' : t.level === 'harbor' ? '海盗岛里的' : '单独的图', t })),
  { id: 'base', name: '动作底座', level: 'gym', tag: '底座', t: null },
];
export const entryOf = (id) => ENTRIES.find((e) => e.id === id) || null;
/** The game page that opens a project. */
export const playOf = (e) => (e.t ? `act/?level=${e.level}&try=${e.t.id}` : e.id === 'base' ? 'act/' : `act/?level=${e.level}`);
