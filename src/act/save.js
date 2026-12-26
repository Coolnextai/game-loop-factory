// The save (docs/21 3.1; plan W2.11, foundation F8): what is kept between runs (the world's meta:
// gold, the bag, what is worn, flags, bounties) goes into the browser under one key per game, with a
// version. What belongs to a run (the hero's health, felled foes, opened doors, counts) is not saved:
// a refresh starts the level again with the meta as it was.
//
//   localStorage["glf-save:<game>"] = { v: 1, at: <ms>, meta: { wallet, bag, equip, flags, quests } }
//
// Reading is forgiving where it can be and says so where it cannot:
//   - another version, or unreadable: nothing is read, and note says to start again
//   - things the game no longer has (an item gone from the table, a bounty gone from the list, gear in
//     the wrong slot): left out, and note names how many
import { createBag } from './items.js';
import { emptyMeta } from './world.js';
import { cleanCrew } from './crew.js';
import { litChains } from './chains.js';
import { cleanAttire } from './attire.js';

export const SAVE_V = 1;
export const saveKey = (game) => `glf-save:${game}`;

/**
 * meta from a save made by an older or other version of the game, cleaned against what the game has now.
 * items: Map id -> item (items.js itemTable); quests: the bounty ids. Returns { meta, dropped }.
 */
export function cleanMeta(raw, { items = new Map(), quests = [] } = {}) {
  const meta = emptyMeta();
  let dropped = 0;
  const gold = Number(raw?.wallet?.gold);
  meta.wallet.gold = Number.isFinite(gold) && gold > 0 ? Math.floor(gold) : 0;
  for (const s of Array.isArray(raw?.bag) ? raw.bag : []) {
    const n = Math.floor(Number(s?.n));
    if (items.has(s?.item) && n > 0) meta.bag.push({ item: s.item, n: Math.min(n, items.get(s.item).stack || 1) });
    else dropped++;
  }
  for (const slot of Object.keys(meta.equip)) {
    const id = raw?.equip?.[slot] ?? null;
    if (id == null) continue;
    const d = items.get(id);
    if (d?.kind === 'gear' && d.slot === slot) meta.equip[slot] = id; else dropped++;
  }
  if (raw?.flags && typeof raw.flags === 'object') meta.flags = { ...raw.flags };
  // kept numbers (wanted, night, act...) and the world as it was left (样板关 SP.4: chests opened, stock
  // sold, things dropped on the ground, a raid under way): plain data, kept as it is
  for (const [k, v] of Object.entries(raw?.stats || {})) if (Number.isFinite(v)) meta.stats[k] = v;
  // Purchased nodes are IDs, not counters. The active map may unlock builds that only exist on a later map.
  if (Array.isArray(raw?.stats?.chains)) meta.stats.chains = litChains(raw.stats);
  if (Array.isArray(raw?.stats?.tree)) meta.stats.tree = [...new Set(raw.stats.tree.filter((id) => typeof id === 'string' && id))];
  if (raw?.world && typeof raw.world === 'object') meta.world = structuredClone(raw.world);
  if (raw?.crew) meta.crew = cleanCrew(raw.crew);
  if (cleanAttire(raw?.attire)) meta.attire = cleanAttire(raw.attire);
  const known = new Set(quests);
  const STATES = new Set(['active', 'ready', 'done']);
  for (const [id, q] of Object.entries(raw?.quests || {})) {
    if (known.has(id) && STATES.has(q?.state)) meta.quests[id] = { state: q.state, counts: { ...(q.counts || {}) } };
    else dropped++;
  }
  return { meta, dropped };
}

/**
 * What the save of this game holds: { meta, note }. meta is null when there is none, or it cannot be
 * read (then note says so); note also names what was left out of a save that was read.
 */
export function readSave(store, game, ctx = {}) {
  let text = null;
  try { text = store?.getItem(saveKey(game)) ?? null; } catch { return { meta: null, note: '这台设备不让存档，这次玩的东西刷新后不在' }; }
  if (text == null) return { meta: null, note: null };
  let save;
  try { save = JSON.parse(text); } catch { return { meta: null, note: '存档坏了，读不出来，从头开始' }; }
  if (save?.v !== SAVE_V) return { meta: null, note: '存档是别的版本的，读不进来，从头开始' };
  const { meta, dropped } = cleanMeta(save.meta, ctx);
  return { meta, note: dropped ? `读了存档；有 ${dropped} 样东西这个版本已经没有了，去掉了` : '读了存档' };
}

/** Writes the meta now. false when the browser would not keep it. */
export function writeSave(store, game, meta) {
  try { store.setItem(saveKey(game), JSON.stringify({ v: SAVE_V, at: Date.now(), meta })); return true; } catch { return false; }
}

export function wipeSave(store, game) { try { store.removeItem(saveKey(game)); } catch { /* nothing kept */ } }

/**
 * Keeps the world's meta saved: tick() every frame writes it when it has changed (looked at every
 * `every` ticks), now() writes it at once (the page going away).
 */
export function createSaver({ store, game, world, every = 30, canSave = () => true, checkpoint = meta=>meta }) {
  let last = JSON.stringify(world.meta());
  let advanced = false;
  let receipt = null;
  let t = 0;
  const now = () => {
    if (advanced) return false;
    if (!canSave()) {
      if (!receipt || !writeSave(store, game, receipt)) return false;
      last=JSON.stringify(receipt);
      receipt=null;
      return true;
    }
    const text = JSON.stringify(checkpoint(world.meta()));
    if (text === last) return false;
    if (!writeSave(store, game, JSON.parse(text))) return false;
    last = text;
    receipt=null;
    return true;
  };
  return {
    now,
    // Replaying a failed night restores the opening wallet, equipment and
    // defences together. Write only an irrevocable grant to that snapshot.
    // The awarded items and the chest receipt commit in the same store write.
    claim(id, drops, remaining) {
      if (advanced) return false;
      if (canSave()) return now();
      const state=receipt || JSON.parse(last);
      const place=state.world[world.place] ??= {};
      const chests=place.chests ??= {};
      if (Object.hasOwn(chests,id) && !(remaining && place.contents?.[id]?.length)) return false;
      if (remaining) (place.contents ??= {})[id]=structuredClone(remaining);
      const bag=createBag({state,items:world.items});
      for (const d of drops) {
        if (d.gold!=null) state.wallet.gold+=d.gold;
        else if (!bag.give(d.item,d.n || 1)) (place.ground ??= []).push(d);
      }
      chests[id]=world.period();
      receipt=state;
      return now();
    },
    // The new run owns its save. Save it before leaving the result screen. Neither the
    // fade-out nor a late pagehide on the old map may overwrite that checkpoint.
    advance(meta) {
      if (advanced || !canSave() || !writeSave(store, game, meta)) return false;
      advanced = true;
      return true;
    },
    /** The morning written by advance, as it stands when it is really begun: what was done in between counts. */
    amend(meta) { return advanced && writeSave(store, game, meta); },
    tick() { if (++t >= every) { t = 0; return now(); } return false; },
    /** forget the save (a fresh start); the page reloads after */
    wipe() { wipeSave(store, game); receipt=null; last = JSON.stringify(world.meta()); },
  };
}
