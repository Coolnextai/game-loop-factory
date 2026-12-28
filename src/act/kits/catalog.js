// What a game can be made with beside its map: each kit is one line here and one function in kits/index.js. A plan
// names the ones it wants. What it says to a model, to a person choosing and to the placer (graph-place.js) all grow
// from these lines, so a new kit is offered as soon as it is written down.
//   needs: other kits it stands on, brought in with it · plays: the play it is for
//   words: what it calls things, for a wish to call otherwise (plan.words: [[ours, theirs]])
//   room: how far out it needs the map to reach, in metres: entrances, branches, the field's half width
export const KITS = [
  { id: 'gear', name: '行囊', words: ['琥珀晶', '星莓', '松蜜药剂', '营地佩剑'], about: '背包、弓枪盾杖、四套可挣来的装备，主角升级，两键连招' },
  { id: 'elements', name: '元素', needs: ['gear'], about: '水冰火雷相互反应，卷轴、法杖、能推的水箱油箱' },
  { id: 'bonds', name: '养成', needs: ['gear'], plays: 'pets', about: '伙伴分稀有度，会受伤养伤，升级、学招、词条、巡逻看家' },
  { id: 'defences', name: '布防', needs: ['gear', 'nights'], plays: 'td', words: ['林卫'], about: '自由摆放木墙营门、弩塔、陷阱、投石机、战鼓，营火可升级，打碎留废墟能重修' },
  { id: 'army', name: '军队', needs: ['defences'], plays: 'td', words: ['铁棘王', '岩甲兽', '赤旗尉', '铁壁卫'], room: { entrance: 46 }, about: '来犯的是列阵的兵，旗手、盾卫、骑兵、弩车、投石车，末夜有首领' },
  { id: 'nights', name: '昼夜', needs: ['defences'], plays: 'td', cycle: 'watch', about: '白天有时限，天黑按时来袭，三夜一章，天气轮换，每轮更难' },
  { id: 'workshops', name: '工坊', needs: ['defences', 'elements'], plays: 'td', about: '果圃、矿场、药坊、书契所和兽栏，配方、每日订单、驻守干活' },
  { id: 'village', name: '旧屋', needs: ['workshops'], plays: 'td', words: ['旧屋'], about: '修好旧屋，铁匠、药婆、驯兽师、赌货郎陆续搬来' },
  { id: 'outdoors', name: '野外', needs: ['nights', 'army'], plays: 'td', words: ['铁背老兽', '乱石坡', '风草甸'], room: { branch: 38, half: 74 }, about: '白天出门有金脉、采集点、兽群、盗猎营、轮换悬赏，打掉先遣营当晚就少来人' },
];
const by = new Map(KITS.flatMap((k) => [[k.id, k], [k.name, k]]));
export const kitOf = (id) => by.get(id) || null;

/** The kits asked for and all they stand on, in the order they are put on. */
export function wholeKits(asked = []) {
  const on = new Set();
  const take = (id) => { const k = kitOf(id); if (!k || on.has(k.id)) return; on.add(k.id); (k.needs || []).forEach(take); };
  asked.forEach(take);
  return KITS.filter((k) => on.has(k.id));
}
/** What is wrong with a plan's kits and words: [] when nothing. */
export function checkKits({ kits, words, plays = [], graph = {} }) {
  const bad = [];
  if (kits != null) {
    if (!Array.isArray(kits) || !kits.every((k) => kitOf(k))) return ['kits 从 ' + KITS.map((k) => k.name).join('、') + ' 里选'];
    for (const k of wholeKits(kits)) if (k.plays && !plays.includes(k.plays)) bad.push(k.name + ' 需要玩法 ' + k.plays);
    for (const k of wholeKits(kits)) if (k.cycle && graph.cycle !== k.cycle) bad.push('选了' + k.name + '，cycle 要写 ' + k.cycle);
  }
  if (words != null && !(Array.isArray(words) && words.length <= 24 && words.every((w) => Array.isArray(w) && w.length === 2 &&
    w.every((t) => typeof t === 'string' && t.trim() === t && t.length > 0 && t.length <= 12)))) bad.push('words 写 [[原来的叫法,新的叫法]]，每个 12 字以内');
  return bad;
}
/** The kits a plan with these plays could take, each with all it stands on. */
export const kitsFor = ({ plays, graph = {} }) => KITS.filter((k) => wholeKits([k.id]).every((q) => (!q.plays || plays.includes(q.plays)) && (!q.cycle || q.cycle === graph.cycle)));
/** How much ground the kits ask of the map. */
export const roomFor = (kits) => wholeKits(kits || []).reduce((r, k) => {
  for (const [w, m] of Object.entries(k.room || {})) r[w] = Math.max(r[w] || 0, m);
  return r;
}, {});
