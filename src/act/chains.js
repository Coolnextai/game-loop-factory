// How the hero fights with a weapon in the hand: one map of moves (招式图), played with the one attack button.
//
// A weapon has moves: { id: a blow's numbers (combat.js) }. Which one the button makes is two things that do not know
// of each other. How far: the string (连到第几下) is a count the hero keeps, not a thing of the blow under way, so
// rolling, jumping, guarding, a few steps or another weapon in the hand leave it as it was (combat.js H.string). The
// map is the same for every weapon, so it is learned once:
//
//     点 → 点 → 点 → 点          a1 a2 a3 a4   the light blows: they keep whoever is there where they are
//     ↓     ↓     ↓     ↓         按住最后一下，松手
//     重劈  回旋  上挑  裂地      h1 h2 h3 h4   the finishers: each does another thing, all cost wind, all break shields
//
// And in what shape: running, out of a roll, out of a guard, in the air, the blow is another one, and counts as the
// next of the string all the same. Over a foe that reels it is the execution, which takes nothing from the count.
// The names, numbers and clips are the weapon's; nothing in combat.js knows one move from another.
//
// Some moves have to be known first (a move's `chain`): cb.chains holds those the hero knows. One not known is as if
// it were not on the map: its finisher is the plain heavy blow, its opener the plain first blow. A level gives some from
// the start (level.chains), or they are lit with the points of a level (mods/grow.js).
export const CHAINS = {
  roll: { name: '滚身刺', at: 'roll', how: ['翻滚', '点'], about: '翻滚一停马上点，借着滚势突进刺出，也算一下，连招不断。弓则是翻滚后拉弦快一倍。' },
  riposte: { name: '挡反', at: 'guard', how: ['挡住', '点'], about: '挡住一下马上点，反手横扫，不会被小伤打断，也算一下，连招不断。' },
  sweep: { name: '回旋斩', at: 'h2', how: ['点', '按住', '松手'], about: '转身连扫两圈，身边一圈人都挨两下，火满时三圈三下。被围住时用。' },
  lift: { name: '上挑', at: 'h3', how: ['点', '点', '按住', '松手'], about: '自下而上把人挑飞，人在空中再补一刀，横着扫一整圈，共两下。落地前接着打伤害翻倍。' },
  finish: { name: '裂地斩', at: 'h4', how: ['点', '点', '点', '按住', '松手'], about: '跃起重劈，刀落之后地面再炸开一次，火满时两次，一次比一次远。法杖则是第四发放出大法球。' },
  execute: { name: '处决', at: 'open', how: ['对方踉跄', '点'], about: '收招打出踉跄，或弹开对方之后，上前点一下，一击重创。' },
};
export const CHAIN_IDS = Object.keys(CHAINS);
/** How a chain is played, step by step; turns: with what is in the hand the finishers are struck with the guard button (TURN). */
export const howOf = (id, turns = false) => { const c = CHAINS[id]; return turns && /^h/.test(c.at) ? [...Array(+c.at[1]).fill('点'), '变招'] : c.how; };

// 左攻右变 (level.turns: a game that has it; a weapon that has it: its own `turns`). The same map with two buttons in place
// of one held down. The attack button makes the light blows; the guard button pressed in the string turns the blow just
// struck into its rung's finisher, at once. Out of a string it is the guard it always was. What makes it worth doing:
//   火候  a light blow that lands puts an ember on the blade (most). A turn burns them all, and hits so much harder (by).
//   顶刀  a blow that comes in while a turn is being struck (clash) is knocked aside and leaves whoever struck it reeling.
//   破绽  light blows only wear a foe's footing down; it takes a turn to break it (then the execution, as ever). Let be, it
//         comes back slowly (footing), not all at once.
//   硬扛  stopped by light blows so many times in a row, a foe sets its teeth: light blows go on hurting but no longer stop it,
//         and it strikes back once. A turn stops it, meeting the blow turns it aside.
// Against many it is the same two buttons, and what they come to is timing and place (no move more to learn):
//   闪刀  a roll through a blow just as it lands heats the blade to the full, stops whoever struck for a moment (slip), and the
//         guard button is the turn at once. A blow met by a turn heats it to the full as well.
//   扫开  the hotter the blade the wider and farther a turn sweeps (wide, sweep): a full one is for the thick of them.
//   出手  one coming from behind waits while another is striking (behind), and every blow that is coming shows (cb.incoming).
//         An execution cannot be broken into, and a roll gets out from under a rain of light blows (shake).
//   合击  (level.joins) a turn with the blade at its hottest brings the companion at the hero's side in: it dashes past to the
//         far side of whoever is struck and does its own move from there, harder (join; mods/pets.js). Nothing to press for it.
export const TURN = {
  most: 3, by: [1, 1.6, 2.2, 3], poise: 1.5, wide: 0.1, sweep: 25, // embers; damage times this with so many; an ember: footing broken more, reach (of itself) and arc (deg) more
  clash: 0.26, // s from the start of a turn
  wait: 0.35, // s after a blow is over the guard button still means the turn, not the guard
  cool: 5, // s without a blow landed, and the blade is cold
  grit: { after: 3, within: 1.5, lasts: 2.5 }, // flinches in a row (no longer than so many s apart); s it holds if it cannot strike
  footing: { wait: 3, over: 4 }, // s untouched before it comes back; s from none to all of it
  slip: { lasts: 0.9, stop: 0.35, near: 5 }, // s the turn is ready after a blow rolled through; s whoever struck stands; m it is still turned to
  shake: 0.12, // s into being struck before a roll gets the hero out
  behind: 100, // deg off the view: from there on it is behind
  join: { cool: 6, near: 12, by: 3, poise: 1.5, stand: 2.2, v: 17, secs: .5 }, // s till the next; m off the hero it still comes; its move's damage and footing times this; m past the foe it lands, how fast, no longer than
};
/** Whether the hero fights so now: the game has it, and what is in the hand. */
export const turning = (level, w) => !!(level.turns && w?.turns);
/** The turn of the n-th blow, with so many embers on the blade. It takes embers, not wind. */
export function turnOf(w, n, known, embers) {
  const m = finisherOf(w, n, known), own = { ...m, ...w.turns[m.id], ...(embers === TURN.most ? m.hot : {}) };
  return { ...own, armor: true, embers, clash: TURN.clash, dmg: own.dmg * TURN.by[embers], poise: own.poise + embers * TURN.poise, reach: own.reach * (1 + embers * TURN.wide), arc: Math.min(360, own.arc + embers * TURN.sweep) };
}

export const RUNGS = 4; // light blows in a string; the one after them is the first of the next
/** The count after one more light blow. */
export const nextOf = (n) => (n >= RUNGS ? 1 : n + 1);
const NEEDS = Object.fromEntries(CHAIN_IDS.map((id) => [CHAINS[id].at, id]));

/**
 * A weapon with its map laid: every move knows its id, its rung (step), what it needs known, and what it is (heavyBlow: a
 * finisher). combo, heavy, dash, air are the same moves by the names the rest of the game reads.
 */
export function armed(w) {
  const moves = {};
  for (const [id, m] of Object.entries(w.moves)) moves[id] = { id, step: /^[ah]\d$/.test(id) ? id[1] - 1 : 0, ...(NEEDS[id] ? { chain: NEEDS[id] } : {}), ...(/^h/.test(id) || id === 'open' ? { heavyBlow: true } : {}), ...m };
  return { ...w, moves, combo: Array.from({ length: RUNGS }, (_, i) => moves['a' + (i + 1)]), heavy: moves.h1, dash: moves.run, air: moves.air };
}

/** A move by its id, if the weapon has it and the hero knows it (known: a Set). */
export const moveOf = (w, id, known) => { const m = id && w?.moves?.[id]; return m && (!m.chain || known.has(m.chain)) ? m : null; };
/** What the button kept down after the n-th blow and let go makes: that rung's finisher, or the plain one. */
export const finisherOf = (w, n, known) => moveOf(w, 'h' + Math.max(1, n), known) || w?.moves?.h1 || null;

/** The map as rows for a page: [{ tap: name, hold: name, chain, lit }], a rung each. */
export const ladderOf = (w, known) => (w?.moves ? w.combo : []).map((m, i) => {
  const h = w.moves['h' + (i + 1)] || w.moves.h1;
  return { tap: m.name, hold: h?.name || '', chain: h?.chain || null, lit: !h?.chain || known.has(h.chain) };
});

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
export const chainPoints = (rules, lv, lit) => (!rules.ids.length ? 0 : Math.max(0, rules.start + Math.floor((lv - 1) / rules.each) - ids(lit).filter((id) => rules.ids.includes(id)).length)); // (one since given for nothing gives its point back)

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
