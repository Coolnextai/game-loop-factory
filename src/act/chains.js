// How the hero fights with a weapon in the hand: one map of moves (招式图), played with the one attack button.
//
// A weapon has moves: { id: a blow's numbers (combat.js) }, and every move says what the button makes of it next:
// tap (点一下) and hold (按住，松手). The map is the same for every weapon, so it is learned once (LINKS):
//
//     点 → 点 → 点 → 点          a1 a2 a3 a4   the light blows: they keep whoever is there where they are
//     ↓     ↓     ↓     ↓         按住最后一下，松手
//     重劈  回旋  上挑  裂地      h1 h2 h3 h4   the finishers: each does another thing, all cost wind, all break shields
//
// and what the hero was doing when the button went down picks the first blow (combat.js heroThink): running, out of a
// roll, out of a guard, in the air, over a foe that reels. Such an opener stands on the ladder like any light blow.
// The names, numbers and clips are the weapon's; nothing in combat.js knows one move from another.
//
// Some moves have to be known first (a move's `chain`): cb.chains holds those the hero knows. One not known is as if
// it were not on the map: its finisher is the plain heavy blow, its opener the plain first blow. A level gives some from
// the start (level.chains), or they are lit with the points of a level (mods/grow.js).
export const CHAINS = {
  roll: { name: '滚身刺', at: 'roll', how: ['翻滚', '点'], about: '翻滚一停马上点，借着滚势突进刺出，算第一下。弓则是翻滚后拉弦快一倍。' },
  riposte: { name: '挡反', at: 'guard', how: ['挡住', '点'], about: '挡住一下马上点，反手横扫，不会被小伤打断，算第二下。' },
  sweep: { name: '回旋斩', at: 'h2', how: ['点', '按住', '松手'], about: '转身横扫一整圈，被围住时用。' },
  lift: { name: '上挑', at: 'h3', how: ['点', '点', '按住', '松手'], about: '自下而上把人挑飞，落地前再打伤害翻倍。' },
  finish: { name: '裂地斩', at: 'h4', how: ['点', '点', '点', '按住', '松手'], about: '跃起重劈，最疼的一下。法杖则是第四发放出大法球。' },
  execute: { name: '处决', at: 'open', how: ['对方踉跄', '点'], about: '收招打出踉跄，或弹开对方之后，上前点一下，一击重创。' },
};
export const CHAIN_IDS = Object.keys(CHAINS);

/** Where the button goes from each move: tap, hold. A weapon's own move may say otherwise. */
export const LINKS = {
  a1: { step: 0, tap: 'a2', hold: 'h1' }, a2: { step: 1, tap: 'a3', hold: 'h2' },
  a3: { step: 2, tap: 'a4', hold: 'h3' }, a4: { step: 3, hold: 'h4' },
  run: { step: 0, tap: 'a2', hold: 'h1' }, roll: { step: 0, tap: 'a2', hold: 'h1' },
  air: { step: 0, tap: 'a2', hold: 'h1' }, guard: { step: 1, tap: 'a3', hold: 'h2' }, open: { step: 0, tap: 'a1' },
  h1: { step: 0, tap: 'a1' }, h2: { step: 1, tap: 'a1' }, h3: { step: 2, tap: 'a1' }, h4: { step: 3, tap: 'a1' },
};
const NEEDS = Object.fromEntries(CHAIN_IDS.map((id) => [CHAINS[id].at, id]));

/**
 * A weapon with its map laid: every move knows its id, its links, what it needs known, and what it is (heavyBlow: a
 * finisher). combo, heavy, dash, air are the same moves by the names the rest of the game reads.
 */
export function armed(w) {
  const moves = {};
  for (const [id, m] of Object.entries(w.moves)) moves[id] = { id, ...LINKS[id], ...(NEEDS[id] ? { chain: NEEDS[id] } : {}), ...(/^h/.test(id) || id === 'open' ? { heavyBlow: true } : {}), ...m };
  const combo = []; for (let m = moves.a1; m && !combo.includes(m); m = moves[m.tap]) combo.push(m);
  return { ...w, moves, combo, heavy: moves.h1, dash: moves.run, air: moves.air };
}

/** A move by its id, if the weapon has it and the hero knows it (known: a Set). */
export const moveOf = (w, id, known) => { const m = id && w?.moves?.[id]; return m && (!m.chain || known.has(m.chain)) ? m : null; };
/** What the button kept down after this move and let go makes: its own finisher, or the plain one. */
export const finisherOf = (w, id, known) => moveOf(w, w?.moves?.[id]?.hold, known) || w?.moves?.h1 || null;

/** The map as rows for a page: [{ tap: name, hold: name, chain, lit }], a rung each. */
export const ladderOf = (w, known) => (w?.combo || []).filter((m) => m.hold).map((m) => { const h = w.moves[m.hold]; return { tap: m.name, hold: h.name, chain: h.chain || null, lit: !h.chain || known.has(h.chain) }; });

/** What the first blow is out of each thing the hero may be doing: [{ when, name, chain, lit }]. */
export const openersOf = (w, known) => [['run', '跑着'], ['air', '跳起'], ['roll', '翻滚后'], ['guard', '挡住后'], ['open', '对方踉跄']].filter(([id]) => w?.moves?.[id])
  .map(([id, when]) => { const m = w.moves[id]; return { when, name: m.name, chain: m.chain || null, lit: !m.chain || known.has(m.chain) }; });
/** What this weapon calls a chain (null: it has none). */
export const nameOf = (w, id) => (w?.moves?.[CHAINS[id].at] || w?.arts?.[id])?.name || null;

const WAS = { pause: 'sweep' }; // what a chain was called in an older save
const ids = (xs) => [...new Set((Array.isArray(xs) ? xs : []).map((x) => (Object.hasOwn(WAS, x) ? WAS[x] : x)).filter((x) => Object.hasOwn(CHAINS, x)))];

/** What a game gives and asks: { each: levels a point is given for, points at the start, ids }. */
export const chainRules = (g) => (g?.chains ? { start: 1, each: 1, ...g.chains, ids: g.chains.ids ? ids(g.chains.ids) : CHAIN_IDS } : null);

/** The points the hero has had by level lv, and what is left with these lit. */
export const chainPoints = (rules, lv, lit) => Math.max(0, rules.start + Math.floor((lv - 1) / rules.each) - ids(lit).length);

/** Light one: '' when it is done, else why not. stats: the kept stats (chains: [id]). */
export function lightChain(rules, lv, stats, id) {
  if (!rules?.ids.includes(id)) return '没有这一招';
  const lit = ids(stats.chains);
  if (lit.includes(id)) return '已经会了';
  if (chainPoints(rules, lv, lit) < 1) return '没有招式点 · 升一级得一点';
  stats.chains = [...lit, id];
  return '';
}
export const litChains = (stats) => ids(stats?.chains);

/** level.chains: true (all) or a list. */
export const chainsOf = (v) => new Set(v === true ? CHAIN_IDS : ids(v));
export function checkChains(v) {
  if (v == null || v === true) return [];
  return Array.isArray(v) && v.every((x) => Object.hasOwn(CHAINS, x)) ? [] : ['连招 chains 写 true（全会）或招式编号的列表：' + CHAIN_IDS.join('、')];
}
