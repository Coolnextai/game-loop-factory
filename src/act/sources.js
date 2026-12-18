// Where things come from (plan SC.18): the four ways a player gets a thing, each a different choice, and the
// rules that hold a game to what its design says about them. No three.js, no DOM: the design check and the
// tests read it in node.
//
//   WAYS           the ways in: 掉落 (a foe felled), 箱子 (a chest opened), 商店 (bought), 奖励 (given for a deed),
//                  and 起手 (in the bag from the start). Each way but the start gives the player a choice and costs
//                  something; the design picks, for each class of thing, the ways it comes by and says why.
//   sourcesOf(levels)       every item the levels hand out, and how: { item: [{ way, where, random }] }. Read
//                  from the data alone, by what each thing is (a chest's drops or its loot table, a foe's loot
//                  table or what it is caught as, a shop's stock, a quest's reward, a level the hero reaches (grow), the
//                  start), never by name.
//   neededOf(levels)        the items something in the levels needs to open the way: a quest whose reward opens
//                  something (sets a flag) and that wants the item in hand; a wall only powder breaks; what opens the
//                  lock of a chest that holds a needed thing. Read the same way, by what the pieces are. (A cask's
//                  draught is a trick, another way past the guards, not a way that has to open.)
//   usedOf(levels)          the items some piece uses up (a chest's lock, a cask's draught, a wall only powder breaks).
//   askedOf(levels)         the items some bounty asks to be brought (its goal has them), whatever it pays (SC.10:
//                           a creature caught for a bounty is that, not loot to sell)
//   classOf(cls, item, { used, needed, asked })  the design's class a thing is in: the first whose match fits its
//                  properties (kind, slot, used, needed), never its id.
//   checkSources(d, levels, items)  -> { bad, rows }: every item comes from somewhere; every item is in a class;
//                  a class comes only by the ways it says (and never by luck if it says random: false); a thing
//                  needed to open the way can be had without luck; each class says why and passes the checks.
//
// The numbers (how often a guard drops a potion) are not set here, one by one: the design says which ways a class
// comes by and why; how often is for a simulation, later.

import { withParts } from './parts.js';

// the levels without the parts the game turned off (parts.js, SU.18): the camp's choice (the first level) holds in every level
const partsOn = (levels) => { const set = levels[0]?.spec?.parts; return levels.map((l) => ({ ...l, spec: withParts(l.spec, { ...(set || {}), ...(l.spec.parts || {}) }) })); };

export const WAYS = {
  drop: { name: '掉落', choice: '打还是绕：打倒了可能有东西', cost: '风险：要打' },
  chest: { name: '箱子', choice: '冒不冒险去开', cost: '响声和时间' },
  shop: { name: '商店', choice: '各处攒的钱挑哪样', cost: '钱' },
  reward: { name: '奖励', choice: '把事办成就固定拿到，进度往前走', cost: '先把事办成' },
  start: { name: '起手', choice: '', cost: '' },
};

const add = (out, item, src) => { if (item) (out[item] ||= []).push(src); };

/** The items a loot table can give (nested tables followed), by table id across all the levels. */
function tableItems(tables, id, seen = new Set()) {
  if (seen.has(id)) return [];
  seen.add(id);
  const t = tables.get(id);
  return (t?.entries || []).flatMap((e) => (e.item ? [e.item] : e.table ? tableItems(tables, e.table, seen) : []));
}

/** { item: [{ way, where, random }] } from the levels ({ id, spec } each). */
export function sourcesOf(levels) {
  levels = partsOn(levels);
  const out = {};
  const tables = new Map(levels.flatMap(({ spec }) => (spec.loot || []).map((t) => [t.id, t])));
  const drop = Object.assign({}, ...levels.map(({ spec }) => spec.foeLoot || {})); // what each kind drops (trip.js, level.js)
  for (const { id, spec } of levels) {
    for (const b of spec.start?.bag || []) add(out, b.item, { way: 'start', where: id, random: false });
    for (const v of Object.values(spec.start?.equip || {})) add(out, v, { way: 'start', where: id, random: false });
    for (const q of spec.quests || []) for (const r of q.reward || []) if (r.give) add(out, r.give, { way: 'reward', where: `${id} ${q.name || q.id}`, random: false });
    for (const l of spec.grow?.hero?.learn || []) if (l.give) add(out, l.give, { way: 'reward', where: `${id} 人物升到 ${l.at} 级`, random: false }); // learnt at a level (mods/grow.js, SB.5b T3)
    for (const p of spec.pieces || []) {
      const at = `${id} ${p.name || p.id || p.kind}`;
      if (p.kind === 'chest') {
        for (const dr of p.drops || []) add(out, dr.item, { way: 'chest', where: at, random: false });
        if (p.loot) for (const it of tableItems(tables, p.loot)) add(out, it, { way: 'chest', where: at, random: true });
      }
      if (p.kind === 'foe') {
        const loot = p.loot || spec.foeLoot?.[p.type] || drop[p.type]; // its own, else its kind's (the level's, the game's)
        if (loot) for (const it of tableItems(tables, loot)) add(out, it, { way: 'drop', where: at, random: true });
        for (const dr of p.drops || []) add(out, dr.item, { way: 'drop', where: at, random: false });
        if (p.catch) add(out, p.catch, { way: 'drop', where: at, random: false });
      }
      for (const s of p.shop?.stock || []) add(out, s.item, { way: 'shop', where: at, random: false });
      if (p.give?.item) add(out, p.give.item, { way: 'reward', where: at, random: false });
    }
  }
  return out;
}

/** The item ids something in the levels needs to open the way. */
export function neededOf(levels) {
  levels = partsOn(levels);
  const out = new Set();
  for (const { spec } of levels) {
    for (const q of spec.quests || []) {
      if (!(q.reward || []).some((r) => r.flag)) continue; // a bounty for gold only opens nothing
      const want = (g) => (g?.has ? [g.has] : []).concat(...['all', 'any'].map((k) => (g?.[k] || []).flatMap(want)));
      for (const it of want(q.goal)) out.add(it);
    }
    for (const p of spec.pieces || []) if (p.kind === 'breakable' && p.bomb) out.add('powder'); // a way only powder opens
  }
  // a chest that holds a needed thing behind a lock: what opens the lock is needed too (until nothing more is)
  const locked = levels.flatMap(({ spec }) => (spec.pieces || []).filter((p) => p.kind === 'chest' && p.lock));
  for (let more = true; more;) {
    more = false;
    for (const c of locked) if (!out.has(c.lock) && (c.drops || []).some((dr) => out.has(dr.item))) { out.add(c.lock); more = true; }
  }
  return out;
}

/** The item ids some bounty asks to be brought (goal { has }, in all / any too). */
export function askedOf(levels) {
  levels = partsOn(levels);
  const out = new Set();
  const want = (g) => (g?.has ? [g.has] : []).concat(...['all', 'any'].map((k) => (g?.[k] || []).flatMap(want)));
  for (const { spec } of levels) for (const q of spec.quests || []) for (const it of want(q.goal)) out.add(it);
  return out;
}

/** The item ids some piece of the levels uses up: a chest's lock, a cask's draught, a wall only powder breaks. */
export function usedOf(levels) {
  levels = partsOn(levels);
  const out = new Set();
  for (const { spec } of levels) {
    for (const p of spec.pieces || []) {
      if (p.kind === 'chest' && p.lock) out.add(p.lock);
      if (p.kind === 'cask') out.add(p.item || 'draught');
      if (p.kind === 'breakable' && p.bomb) out.add('powder');
    }
  }
  return out;
}

/** The first class whose match fits the item's properties (kind, slot; used, needed: worked out from the levels), or null. */
export function classOf(classes, item, { used = false, needed = false, asked = false } = {}) {
  const has = { ...item, used, needed, asked };
  return classes.find((c) => Object.entries(c.match || {}).every(([k, v]) => has[k] === v)) || null;
}

const HAND = { useful: '有用', fair: '不碾压', cost: '有代价' };

/** The design's classes of things (d.items) against the levels: { bad: [...], rows: [{ class, items }] }. */
export function checkSources(d, levels, items) {
  const bad = []; const classes = d.items || [];
  // An explicitly item-free game can still keep a wallet and a roster. Don't
  // hide a missing classification when a level really does hand an item out.
  if (Array.isArray(d.items) && !classes.length && !items.length && !Object.keys(sourcesOf(levels)).length) return { bad, rows: [] };
  if (!classes.length) return { bad: ['骨架没写物品分类（items）：每类东西走哪几条路、为什么'], rows: [] };
  for (const c of classes) {
    const at = `物品分类 ${c.name || c.id}`;
    if (!c.id || !c.name || !c.match) bad.push(`${at}：要写 id、name、match（按性质认：kind、slot、used、needed、asked）`);
    if (!c.ways?.length) bad.push(`${at}：要写走哪几条路（ways：${Object.keys(WAYS).join(' / ')}）`);
    for (const w of c.ways || []) if (!WAYS[w]) bad.push(`${at}：没有 ${w} 这条路（${Object.keys(WAYS).join(' / ')}）`);
    if (!c.why) bad.push(`${at}：要写为什么走这几条路（why）`);
    for (const [k, name] of Object.entries(HAND)) if (!['好', '缺', '待定'].includes(c.checks?.[k])) bad.push(`${at}：${name}要写 好 / 缺 / 待定`);
    if (!c.answer) bad.push(`${at}：有回应：这类东西多了，对手和世界怎么回应（answer）`);
    if (Object.values(c.checks || {}).some((m) => m !== '好') && !c.note) bad.push(`${at}：有没过的关，要在 note 里说为什么`);
  }
  const src = sourcesOf(levels); const needed = neededOf(levels); const used = usedOf(levels); const asked = askedOf(levels);
  const rows = classes.map((c) => ({ class: c, items: [] }));
  for (const it of items) {
    const ways = src[it.id] || [];
    const need = needed.has(it.id);
    const c = classOf(classes, it, { used: used.has(it.id), needed: need, asked: asked.has(it.id) });
    const name = `${it.name}（${it.id}）`;
    if (!ways.length) bad.push(`${name}：哪儿都拿不到（没有箱子、敌人、商店、奖励或起手给它）`);
    if (!c) { bad.push(`${name}：不在任何物品分类里，骨架没说它该走哪条路`); continue; }
    rows.find((r) => r.class === c).items.push({ item: it, ways, need });
    for (const w of new Set(ways.map((s) => s.way))) {
      if (!c.ways.includes(w)) bad.push(`${name}：从${WAYS[w].name}拿得到（${ways.filter((s) => s.way === w).map((s) => s.where).join('、')}），可${c.name}只走${c.ways.map((x) => WAYS[x]?.name || x).join('、')}`);
    }
    if (c.random === false) for (const s of ways.filter((x) => x.random)) bad.push(`${name}：${s.where}随机给它，可${c.name}说不靠运气`);
    if (need && ways.length && ways.every((s) => s.random)) bad.push(`${name}：推进要它，可它只能随机拿到（${ways.map((s) => s.where).join('、')}）`);
  }
  return { bad, rows };
}
