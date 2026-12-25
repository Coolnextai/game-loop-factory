// The chains (连招): blows that come out of the one attack button by when it is pressed. No button of their own.
// Each is a step off what the hero already does: out of a roll, out of a guard, after the third blow, after a beat of
// waiting, or with the second blow's button kept down. A weapon says what its own looks like (combat.js WEAPONS chains);
// what every one of them asks of the hand is the same, so it is learned once. cb.chains: the ones the hero knows (none:
// the plain combo, as it always was). A level gives some from the start (level.chains), or they are learned (mods/grow.js).
export const CHAINS = {
  roll: { name: '滚身刺', how: ['翻滚', '攻击'], about: '翻滚一停马上攻击，借着滚势突进刺出。弓则是翻滚后拉弦快一倍。' },
  riposte: { name: '挡反', how: ['格挡住', '攻击'], about: '挡住一下马上攻击，横扫反击，出手时不会被小伤打断。弹开之后接它伤害翻倍。' },
  lift: { name: '上挑', how: ['攻击', '攻击按住'], about: '第二下按住不放，自下而上把人挑飞。落地前再打，伤害翻倍。' },
  pause: { name: '顿步回旋', how: ['攻击', '攻击', '停一拍', '攻击'], about: '第二下收刀时停一拍再按，转身横扫一整圈，被围住时用。' },
  finish: { name: '裂地斩', how: ['攻击', '攻击', '攻击', '攻击'], about: '第三下之后再按，跃起重劈，能砸开盾牌。法杖则是第四发放出大法球。' },
};
export const CHAIN_IDS = Object.keys(CHAINS);

const ids = (xs) => (Array.isArray(xs) ? xs : []).filter((x) => Object.hasOwn(CHAINS, x));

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
