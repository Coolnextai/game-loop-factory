// One sentence changes the game (docs/20 §11, docs/21 3.10; plan W2.20; A14). The thinnest version:
// a sentence in the chat becomes a few small changes to the game's data (the camp and its dungeons),
// the changed game is checked and proved finishable before it is kept, what changed is said in plain
// words, and every change can be undone.
//
//   game    = { camp: <camp level spec, camp: true>, dungeons: { <name>: <dungeon spec> } }
//   changes = [ { op: 'stock', person, item, n }        a merchant has n of an item (0: no longer sells it)
//               { op: 'price', item, value }            what an item is worth (a merchant sells at it)
//               { op: 'goal', quest, n, count? }        a bounty asks n (count: felling another kind)
//               { op: 'chest', drops }                  a new chest in the camp, with these drops
//               { op: 'foes', dungeon, room, foes } ]   a dungeon room's foes
//
// Reading the sentence (read()) is fixed rules over the game's own names for now: no paid model
// (12-12, the user's choice). A model can later write the same changes from any wording; applying,
// checking, proving and undoing stay as they are.
import { FOES } from './combat.js';
import { itemTable, BAG_SIZE } from './items.js';
import { checkLoot } from './loot.js';
import { checkQuests } from './quests.js';
import { checkDungeon, solveDungeon } from './dungeon.js';
import { buildLevel } from './level.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const foeName = (k) => FOES[k]?.name || k;
const DIGIT = { 零: 0, 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
/** '3', '三', '两', '十', '十二', '二十' → a number; null otherwise */
export function num(s) {
  if (s == null || s === '') return null;
  if (/^\d+$/.test(s)) return Number(s);
  const m = /^([一二两三四五六七八九])?(十)?([一二三四五六七八九])?$/.exec(s);
  if (!m || (!m[1] && !m[2])) return null;
  if (!m[2]) return m[3] ? null : DIGIT[m[1]];
  return (m[1] ? DIGIT[m[1]] : 1) * 10 + (m[3] ? DIGIT[m[3]] : 0);
}
const N = '(\\d+|[一二两三四五六七八九十]+)';
const UNIT = '(?:个|把|瓶|件|块|张|只|份|套|名)';

// ------------------------------------------------------------ what the game has, by name

function names(game) {
  const camp = game.camp;
  const items = camp.items || [];
  const quests = camp.quests || [];
  const people = (camp.pieces || []).filter((p) => p.kind === 'person' && p.shop);
  const gates = (camp.pieces || []).filter((p) => p.kind === 'gate');
  const dungeons = Object.entries(game.dungeons || {}).map(([id, d]) => ({ id, name: d.name || id, gate: gates.find((g) => g.to === id)?.name, rooms: d.rooms || [] }));
  return { items, quests, people, gates, dungeons };
}
// the longest name of a list found in the text (or, for items, a one-character name that ends exactly one item's: 药 → 回春药)
function find(list, text, nameOf = (x) => x.name) {
  const hits = list.filter((x) => text.includes(nameOf(x))).sort((a, b) => nameOf(b).length - nameOf(a).length);
  return hits[0] || null;
}
function findItem(items, text) {
  const hit = find(items, text);
  if (hit) return hit;
  const m = new RegExp(`${UNIT}([^\\s，。、,和与里的]{1,4})`).exec(text);
  const word = m?.[1];
  if (!word) return null;
  const tail = items.filter((i) => i.name.endsWith(word) || i.name.endsWith(word.at(-1)));
  return tail.length === 1 ? tail[0] : { missing: word };
}
const FOE_KINDS = () => Object.keys(FOES).filter((k) => k !== 'dummy');
const findFoe = (text) => find(FOE_KINDS().map((k) => ({ k, name: FOES[k].name })), text)?.k || null;

// ------------------------------------------------------------ the sentence → changes

/**
 * The changes a sentence asks for: { changes } or { why } (what was not understood, and how to say it).
 * Fixed rules over the game's names (no model yet).
 */
export function read(game, text) {
  const t = String(text || '').trim().replace(/\s+/g, '');
  if (!t) return { why: '说一句想怎么改，比如“货郎多卖一把铁刃”' };
  const { items, quests, people, dungeons } = names(game);
  const itemList = () => items.map((i) => i.name).join('、');

  // a chest: 营地加一个箱子，里面有 2 瓶回春药和 10 金
  if (/箱子/.test(t) && /(加|放|多)/.test(t)) {
    const inside = t.split(/里面(?:有|放|装)?|装着|放着/)[1] || '';
    const drops = [];
    for (const part of inside.split(/和|、|，|,|与|还有/).filter(Boolean)) {
      const g = new RegExp(`^${N}?(?:块|个)?(?:金币|金|钱|块钱)$`).exec(part);
      if (g) { drops.push({ gold: num(g[1]) ?? 10 }); continue; }
      const m = new RegExp(`^${N}?${UNIT}?(.+)$`).exec(part);
      const it = findItem(items, m ? `个${m[2]}` : part);
      if (!it || it.missing) return { why: `箱子里的“${it?.missing || part}”这个游戏里没有；现在有：${itemList()}` };
      drops.push({ item: it.id, n: num(m?.[1]) ?? 1 });
    }
    if (!drops.length) drops.push({ gold: 10 });
    return { changes: [{ op: 'chest', drops }] };
  }

  // a dungeon room's foes: 大厅的敌人换成莽汉 / 墓室多一个射手 / 去掉墓室的莽汉
  const rooms = dungeons.flatMap((d) => d.rooms.map((r) => ({ d, r, name: r.name })));
  const inDungeon = dungeons.filter((d) => t.includes(d.name) || (d.gate && t.includes(d.gate)));
  const roomHit = find(inDungeon.length ? rooms.filter((x) => inDungeon.includes(x.d)) : rooms, t);
  const foe = findFoe(t);
  if (roomHit && (foe || /敌人|怪/.test(t))) {
    const { d, r } = roomHit;
    const twice = rooms.filter((x) => x.name === r.name).length > 1 && !inDungeon.length;
    if (twice) return { why: `两座地牢都有${r.name}，说是哪一座的（比如“${dungeons[0].name}的${r.name}……”）` };
    const now = [...(r.foes || [])];
    const n = num(new RegExp(`${N}${UNIT}`).exec(t)?.[1]) ?? 1;
    let foes = null;
    if (/(去掉|拿掉|不要|删掉|清空)/.test(t)) foes = foe ? now.filter((k) => k !== foe) : [];
    else if (/(换成|改成|变成)/.test(t) && foe) foes = Array(n).fill(foe);
    else if (/(多|加|添)/.test(t) && foe) foes = [...now, ...Array(n).fill(foe)];
    if (!foes) return { why: `${r.name}的敌人想怎么改？可以说“${r.name}的敌人换成${foeName('brute')}”“${r.name}多一个${foeName('archer')}”“去掉${r.name}的敌人”` };
    return { changes: [{ op: 'foes', dungeon: d.id, room: r.id, foes }] };
  }

  // a bounty's goal: 莽汉的赏金改成打 3 个 / 收狼皮改成收 5 块 / 悬赏改成打 5 个射手
  const quest = find(quests, t) || (/悬赏|赏金/.test(t) && quests.length === 1 ? quests[0] : null);
  const toN = new RegExp(`(?:改成|变成|改为|要)(?:打|打倒|杀|收|带|交)?${N}`).exec(t);
  if (/悬赏|赏金/.test(t) && !quest && toN) return { why: `哪条悬赏？现在有：${quests.map((q) => q.name).join('、')}` };
  if (quest && toN) {
    const n = num(toN[1]);
    const change = { op: 'goal', quest: quest.id, n };
    const to = findFoe(t.slice(toN.index)); // the foe named after the number: 改成打 2 个射手
    if (quest.goal.count?.startsWith('foe-down:') && to) change.count = `foe-down:${to}`;
    return { changes: [change] };
  }

  // a price: 回春药改成 5 块 / 铁刃的价格改成 20
  const price = new RegExp(`(?:改成|变成|改为|降到|涨到|卖)${N}(?:块|金|金币|钱|块钱)`).exec(t) || (/价/.test(t) && new RegExp(`(?:改成|变成|改为|降到|涨到)${N}`).exec(t));
  if (price) {
    const it = findItem(items, t);
    if (!it || it.missing) return { why: `“${it?.missing || '这样东西'}”这个游戏里没有；现在有：${itemList()}` };
    return { changes: [{ op: 'price', item: it.id, value: num(price[1]) }] };
  }

  // what a merchant sells: 货郎多卖一把铁刃 / 货郎卖 3 件锁子甲 / 货郎不卖回春药了
  if (/卖|进货/.test(t)) {
    const who = find(people, t) || (people.length === 1 ? people[0] : null);
    if (!who) return { why: people.length ? `哪个商人？现在有：${people.map((p) => p.name).join('、')}` : '营地里没有商人' };
    const it = findItem(items, t);
    if (!it || it.missing) return { why: `“${it?.missing || '这样东西'}”这个游戏里还没有，现在只能卖已有的：${itemList()}（加新东西要等接上模型）` };
    const has = who.shop.stock.find((s) => s.item === it.id)?.n || 0;
    const n = num(new RegExp(`${N}${UNIT}?`).exec(t)?.[1]);
    let to;
    if (/不卖|别卖|不要卖|停卖/.test(t)) to = 0;
    else if (/多/.test(t)) to = has + (n ?? 1);
    else to = n ?? has + 1;
    return { changes: [{ op: 'stock', person: who.id, item: it.id, n: to }] };
  }

  return { why: '这句还没听懂。现在能改五种：商人卖什么（“货郎多卖一把铁刃”）、价格（“回春药改成 5 块”）、悬赏（“莽汉的赏金改成打 3 个”）、箱子（“营地加一个箱子，里面有 2 瓶回春药”）、敌人（“墓室多一个射手”）' };
}

// ------------------------------------------------------------ changes → a new game, said in words

const CHEST_SPOTS = [[-11, 0, -11], [11, 0, -11], [-11, 0, 8], [11, 0, 8], [-11, 0, -2], [11, 0, -2]];

/** The game with the changes made (a copy) and what changed, one line each: { game, said } or { why }. */
export function apply(game, changes) {
  const g = clone(game);
  const said = [];
  const item = (id) => g.camp.items.find((i) => i.id === id);
  const iname = (id) => item(id)?.name || id;
  for (const c of changes) {
    if (c.op === 'stock') {
      const p = g.camp.pieces.find((x) => x.id === c.person);
      const stock = p.shop.stock;
      const s = stock.find((x) => x.item === c.item);
      const was = s?.n || 0;
      if (c.n === was) return { why: `${p.name}本来就${was ? `有 ${was} 个${iname(c.item)}` : `不卖${iname(c.item)}`}` };
      if (c.n <= 0) stock.splice(stock.indexOf(s), 1);
      else if (s) s.n = c.n;
      else stock.push({ item: c.item, n: c.n });
      said.push(c.n <= 0 ? `${p.name}不再卖${iname(c.item)}` : `${p.name}卖的${iname(c.item)}：${was} 个 → ${c.n} 个`);
    } else if (c.op === 'price') {
      const it = item(c.item);
      if (!(Number.isInteger(c.value) && c.value > 0)) return { why: '价格要是大于 0 的整数' };
      if (it.value === c.value) return { why: `${it.name}本来就值 ${c.value}` };
      said.push(`${it.name}的价格：${it.value} → ${c.value}（卖给商人得一半）`);
      it.value = c.value;
    } else if (c.op === 'goal') {
      const q = g.camp.quests.find((x) => x.id === c.quest);
      const was = q.goal.n ?? 1;
      const wasKind = q.goal.count?.slice('foe-down:'.length);
      if (!(Number.isInteger(c.n) && c.n > 0)) return { why: '悬赏的数量要是大于 0 的整数' };
      if (c.count && c.count !== q.goal.count) {
        const k = c.count.slice('foe-down:'.length);
        said.push(`「${q.name}」：打倒 ${was} 个${foeName(wasKind)} → 打倒 ${c.n} 个${foeName(k)}`);
        q.goal.count = c.count;
      } else {
        if (was === c.n) return { why: `「${q.name}」本来就是 ${c.n}` };
        said.push(`「${q.name}」：${was} → ${c.n}`);
      }
      q.goal.n = c.n;
      q.text = q.goal.count ? `打倒 ${c.n} 个${foeName(q.goal.count.slice('foe-down:'.length))}。` : q.goal.has ? `带 ${c.n} 个${iname(q.goal.has)}回来。` : q.text;
    } else if (c.op === 'chest') {
      const taken = g.camp.pieces.filter((p) => p.kind === 'chest').map((p) => p.at.join());
      const at = CHEST_SPOTS.find((s) => !taken.includes(s.join()));
      if (!at) return { why: '营地里放箱子的地方满了' };
      const n = g.camp.pieces.filter((p) => p.kind === 'chest').length + 1;
      g.camp.pieces.push({ kind: 'chest', id: `camp-chest-${n}`, at, yaw: 180, drops: c.drops });
      said.push(`营地加了一个箱子，里面有：${c.drops.map((d) => (d.gold ? `${d.gold} 金` : `${d.n} 个${iname(d.item)}`)).join('、')}`);
    } else if (c.op === 'foes') {
      const d = g.dungeons[c.dungeon];
      const r = d.rooms.find((x) => x.id === c.room);
      const say = (fs) => (fs.length ? fs.map(foeName).join('、') : '没有敌人');
      said.push(`${d.name}的${r.name}：${say(r.foes || [])} → ${say(c.foes)}`);
      if (c.foes.length) r.foes = c.foes; else delete r.foes;
    } else return { why: `不认识的改法 ${c.op}` };
  }
  return { game: g, said };
}

// ------------------------------------------------------------ the game checked and proved finishable

/**
 * What is wrong with the game, or why it cannot be finished; [] when it can. Checked: every name is
 * right (items, loot, bounties, what is sold, what is in a chest, the rooms), every dungeon behind a
 * gate reaches its goal, and every bounty can be done: its foes are in a dungeon, its things can be
 * got somewhere, its dungeon is behind a gate.
 */
export function check(game) {
  const out = [];
  const camp = game.camp;
  let table;
  try { table = itemTable(camp.items || []); } catch (e) { return [`物品写错了：${e.message}`]; }
  const ids = new Set(table.keys());
  const iname = (id) => table.get(id)?.name || id;
  out.push(...checkLoot(camp.loot || [], ids).map((x) => `掉落表写错了：${x}`));
  out.push(...checkQuests(camp.quests || [], { items: ids }).map((x) => `悬赏写错了：${x}`));
  try { buildLevel(camp); } catch (e) { out.push(`营地写错了：${e.message}`); }
  const { people, gates } = names(game);
  for (const p of people) for (const s of p.shop.stock) if (!ids.has(s.item)) out.push(`${p.name}卖的 ${s.item} 这个游戏里没有`);
  const chests = (camp.pieces || []).filter((p) => p.kind === 'chest');
  for (const c of chests) for (const d of c.drops || []) if (d.item && !ids.has(d.item)) out.push(`箱子里的 ${d.item} 这个游戏里没有`);
  // the dungeons behind the gates: each reaches its goal
  const open = [];
  for (const g of gates) {
    const d = game.dungeons?.[g.to];
    if (!d) { out.push(`门「${g.name}」通往的 ${g.to} 不存在`); continue; }
    const c = checkDungeon(d);
    if (c.problems.length) { out.push(`${d.name || g.to}写错了：${c.problems.join('；')}`); continue; }
    const s = solveDungeon(d);
    if (!s.ok) out.push(`${d.name || g.to}走不到终点`);
    else open.push({ id: g.to, d });
  }
  if (out.length) return out;
  // where things can be got: what is sold, chests, foes' drops (by the camp's foeLoot), rewards
  const kinds = new Set(open.flatMap(({ d }) => d.rooms.flatMap((r) => r.foes || [])));
  const tables = new Map((camp.loot || []).map((t) => [t.id, t]));
  const fromTable = (id, seen = new Set()) => (seen.has(id) || !tables.get(id) ? [] : (seen.add(id), tables.get(id).entries.flatMap((e) => (e.item ? [e.item] : e.table ? fromTable(e.table, seen) : []))));
  const got = new Set([
    ...people.flatMap((p) => p.shop.stock.map((s) => s.item)),
    ...chests.flatMap((c) => [...(c.drops || []).map((d) => d.item), ...(c.loot ? fromTable(c.loot) : [])]),
    ...[...kinds].flatMap((k) => (camp.foeLoot?.[k] ? fromTable(camp.foeLoot[k]) : [])),
    ...(camp.quests || []).flatMap((q) => (q.reward || []).map((e) => e.give)),
  ].filter(Boolean));
  for (const q of camp.quests || []) {
    const goal = q.goal;
    const fell = goal.count?.startsWith('foe-down:') && goal.count.slice('foe-down:'.length);
    if (fell && !kinds.has(fell)) out.push(`「${q.name}」做不完：能去的地牢里没有${foeName(fell)}`);
    if (goal.has && !got.has(goal.has)) out.push(`「${q.name}」做不完：哪里都拿不到${iname(goal.has)}`);
    if (goal.has && (goal.n ?? 1) > (table.get(goal.has).stack || 1) * BAG_SIZE) out.push(`「${q.name}」做不完：背包装不下 ${goal.n} 个${iname(goal.has)}`);
    const cleared = goal.flag?.startsWith('cleared:') && goal.flag.slice('cleared:'.length);
    if (cleared && !open.some((o) => o.id === cleared)) out.push(`「${q.name}」做不完：没有门通往 ${cleared}`);
  }
  // a gate that waits on a bounty: that bounty can be done
  for (const g of gates) {
    const qid = g.when?.quest;
    if (qid && !(camp.quests || []).some((q) => q.id === qid)) out.push(`门「${g.name}」等的悬赏 ${qid} 不存在`);
  }
  return out;
}

/**
 * One sentence tried on the game: { game, said, changes } when it was understood, made and the game
 * can still be finished; { why } otherwise (the game as it was).
 */
export function tryEdit(game, text) {
  const r = read(game, text);
  if (r.why) return { why: r.why };
  const a = apply(game, r.changes);
  if (a.why) return { why: a.why };
  const wrong = check(a.game);
  if (wrong.length) return { why: `没改：改了以后${wrong.join('；')}` };
  return { game: a.game, said: a.said, changes: r.changes };
}

// ------------------------------------------------------------ kept in the browser, with its undo

export const EDIT_V = 1;
export const editKey = (game) => `glf-edit:${game}`;
export const conflict = '作品在别处改过了。这次没有覆盖，请重新打开最新版本再改。';
export const noSpace = '浏览器没能保存，原版还在。请先导出作品，再检查存储空间或浏览器权限。';

/** The game as edited ({ game, history: [{ text, said, before }] }), or null. */
export function readEdits(store, name) {
  try {
    const e = JSON.parse(store?.getItem(editKey(name)) ?? 'null');
    return e?.v === EDIT_V && e.game?.camp && Array.isArray(e.history) ? e : null;
  } catch { return null; }
}
// Only snapshots cost a lot of space. Keep the earlier decisions and replay operations as a compact prefix.
export function packEdits(e) {
  const { history, ...rest } = e;
  const earlier = [...(e.earlier || []), ...history.slice(0, -20).map(({ text, said, changes }) => ({ text, said, changes }))];
  return { v: EDIT_V, ...rest, ...(earlier.length ? { earlier } : {}), history: history.slice(-20) };
}
export function writeEdits(store, name, e) {
  try { store.setItem(editKey(name), JSON.stringify(packEdits(e))); return true; } catch { return false; }
}

// Compare the whole revision, including the branch and intent. Equal lengths need not mean equal games.
export function commitEdits(store, name, before, next) {
  try {
    const raw = store.getItem(editKey(name));
    if ((raw == null ? null : JSON.stringify(JSON.parse(raw))) !== (before ? JSON.stringify(before) : null)) return { why: conflict };
    if (next) {
      if (!writeEdits(store, name, next)) return { why: noSpace };
    } else store.removeItem(editKey(name));
    return {};
  } catch { return { why: noSpace }; }
}

// Use the origin's lock in pages that support it so a competing tab cannot interleave the read and write.
export const lockEdits = (name, fn) => globalThis.navigator?.locks?.request
  ? globalThis.navigator.locks.request(editKey(name), fn) : fn();

export function addEdit(store, name, before, game, history, entry, after) {
  if (before && JSON.stringify(before.history) !== JSON.stringify(history)) return { why: conflict };
  return commitEdits(store, name, before, { ...before, game: after, history: [...history, { ...entry, before: game }] });
}

/** One sentence kept: the new game with the old one in its history. */
export function editAndKeep(store, name, game, history, text) {
  const r = tryEdit(game, text);
  if (r.why) return r;
  const kept = addEdit(store, name, readEdits(store, name), game, history, { text, said: r.said }, r.game);
  if (kept.why) return kept;
  return r;
}
/** The last sentence undone: { said } of what was undone, or { why }. */
export function undoLast(store, name, e = readEdits(store, name)) {
  if (!e?.history.length) return { why: '没有可以撤销的' };
  const last = e.history.at(-1);
  const retain = e.history.length > 1 || e.earlier?.length || e.work || e.brief;
  const kept = commitEdits(store, name, e, retain ? { ...e, game: last.before, history: e.history.slice(0, -1) } : null);
  if (kept.why) return kept;
  return { said: last.said, text: last.text };
}
