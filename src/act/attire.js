// Which clothes the hero shows (docs/31 8.5.54): head, body and legs, each from any set. They follow the coat that is worn
// (the night cloak shows the night set) until a slot is picked by hand; that pick is kept with the save as state.attire
// ({ head?, body?, legs? }: only what was picked). Looks and numbers are two things: no pick is ever read by the fight.
// How the sets are drawn is outfits.js; here there is no drawing, the save and the rules read this.

export const SLOTS = [['head', '头'], ['body', '身'], ['legs', '腿脚']];
/** The sets. `about` says what one sees; the first is what the hero always wore. */
export const OUTFITS = [
  { id: 'own', name: '旅人', about: '羽毛帽、背包', head: '羽毛帽', body: '背包', legs: '长靴' },
  { id: 'night', name: '夜行', about: '兜帽、蒙面、长斗篷', head: '兜帽', body: '斗篷', legs: '绑腿靴' },
  { id: 'archer', name: '游侠', about: '束发羽、短衣、箭袋', head: '束发羽', body: '箭袋', legs: '翻口靴' },
  { id: 'mage', name: '秘法', about: '尖顶帽、开衩长袍', head: '尖顶帽', body: '长袍', legs: '翘头靴' },
  { id: 'tamer', name: '驯兽', about: '兽耳帽、毛领皮甲', head: '兽耳帽', body: '皮甲', legs: '毛边靴' },
];
const IDS = new Set(OUTFITS.map((o) => o.id));
/** Any choice made whole: { head, body, legs }, each a set there is. */
export const tidyOutfit = (o) => Object.fromEntries(SLOTS.map(([k]) => [k, IDS.has(o?.[k]) ? o[k] : 'own']));
export const wholeOutfit = (id) => tidyOutfit(Object.fromEntries(SLOTS.map(([k]) => [k, id])));
export const outfitKey = (o) => SLOTS.map(([k]) => o[k]).join('.');

/** The set a piece of gear shows as: its own `outfit`, or that of the kit it belongs to. */
export const outfitOfGear = (d) => [d?.outfit, d?.set?.id].find((id) => IDS.has(id)) || null;
/** What is shown with `coat` worn and these slots picked. */
export function attireOf(picked, coat = null) {
  const base = outfitOfGear(coat) || 'own';
  return tidyOutfit(Object.fromEntries(SLOTS.map(([k]) => [k, picked?.[k] || base])));
}
/** Picks a set for one slot, or for all three (slot 'all'); id null: follow the coat again. Gives the new picks, or null when none is left. */
export function pickAttire(picked, slot, id = null) {
  const out = { ...(cleanAttire(picked) || {}) };
  for (const [k] of SLOTS) if (slot === 'all' || slot === k) { if (IDS.has(id)) out[k] = id; else delete out[k]; }
  return Object.keys(out).length ? out : null;
}
/** The picks of a save, less what this game does not have. */
export function cleanAttire(raw) {
  const out = Object.fromEntries(SLOTS.filter(([k]) => IDS.has(raw?.[k])).map(([k]) => [k, raw[k]]));
  return Object.keys(out).length ? out : null;
}
