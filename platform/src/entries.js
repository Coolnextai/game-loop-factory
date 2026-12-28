// The projects the studio opens (plan SU.1): the games (kind 'game': the base and one or two gameplays and a
// game's data; the first is the one the studio opens on), every gameplay to try on its own (src/act/tries.js),
// and the base itself (not a game: what every game stands on, docs/18; its test field, a place for each ability).
// tag: the pill beside its name. The pirate island is a game here like any other: the sample, the probe the base
// is measured by (CLAUDE.md §1), not what the platform is about.
import { TRIES } from '../../src/act/tries.js';
import { FIRST_LEVEL } from '../../src/act/first-example.js';

// No bundled level behind this entry. Only a saved work can open it.
export const ORIGINAL = { id: FIRST_LEVEL, level: FIRST_LEVEL, name: '自创关卡', kind: 'game', tag: '自由创作或组合玩法', t: null };

export const ENTRIES = [
  { id: 'ranch', name: '山谷牧场', level: 'ranch', kind: 'game', tag: '只写数据', t: null },
  { id: 'beacon', name: '星火兽谷', level: 'beacon', kind: 'game', tag: '塔防 × 捉宠养成', t: null },
  { id: 'grove', name: '风铃原野', level: 'grove', kind: 'game', tag: '捉宠 · 探索与培养', t: null },
  { id: 'snowpost', name: '雪夜驿站', level: 'snowpost', kind: 'game', tag: '塔防 · 固定塔位', t: null },
  { id: 'oasis', name: '沙泉守卫', level: 'oasis', kind: 'game', tag: '塔防 · 自由布防', t: null },
  { id: 'harbor', name: '海盗岛小镇', level: 'harbor', kind: 'game', tag: '样板关', t: null },
  ...TRIES.map((t) => ({ id: t.id, name: t.name, level: t.level, kind: 'try', tag: t.changes ? '一句话加的' : t.level === 'harbor' ? '海盗岛里的' : '单独的图', t })),
  { id: 'base', name: '动作底座', level: 'gym', kind: 'base', tag: '底座', t: null },
];
export const entryOf = (id) => id === ORIGINAL.id ? ORIGINAL : ENTRIES.find((e) => e.id === id) || null;
/** The game page that opens a project. */
export const playOf = (e) => (e.t ? `act/?level=${e.level}&try=${e.t.id}` : e.id === 'base' ? 'act/' : `act/?level=${e.level}`);
