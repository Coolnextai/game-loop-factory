// Items, the bag and the wallet (docs/21 3.4; plan W2.4). An item is a definition (what it is); the
// bag holds how many of each in slots, stacked up to the item's stack. Gold is no item: it is the
// wallet's (rules.js earns and pays it). A level or a game brings its items as data:
//   { id, name, kind: material | consumable | gear | quest, stack? (1), value? (0: what a shop pays
//     for it, W2.9), use?: [effects] (a consumable's, rules.js), slot?: weapon | off | body | charm and
//     move?/fight? (gear: the same as a card's, modifiers.js; worn, W2.5), text?,
//     set?: { id, name, n, move?, fight? } (gear, 样板关 SP.10: n pieces of the same set worn together
//     give the set's own modifier on top; each piece of the set carries the same set) }
//   kind relic (样板关 SP.16): a lasting power, not worn: while it is in the bag its move/fight is on the
//     hero, every relic at once; relics with the same set count together (act 3's set). Like a quest item
//     it cannot be thrown away or sold.
// The bag keeps its slots in the world's state (state.bag: [{ item, n }]), so what the world keeps
// is what the bag has. A quest item cannot be thrown away (nor sold, W2.9).
import { checkEffects, apply } from './rules.js';
import { checkModifier } from './modifiers.js';

// The part it is in a game (parts.js, SU.18): the things of a game, where they drop and who sells them.
export const PART = {
  id: 'goods', name: '东西', group: 'world', pick: 'always', stage: 'look', components: ['item', 'loot', 'shop'], about: '物品和装备的数、掉落表、商人卖什么',
  // what the shop turns into gold and back (design.js HANG sorts): any gameplay's goods, tools or relics are worth
  // gold, so a gameplay that moves one fits one that moves gold (deck.js fitOf, SU.21)
  trades: { with: 'gold', sorts: ['goods', 'tools', 'relics'], name: '商人' },
  // on its stage (stage.js): every item of the game laid on the ground, one of each
  show: { mine: () => false, extra: ({ items }) => items.map((i) => ({ kind: 'pickup', id: `item-${i.id}`, item: i.id, n: 1, at: [0, 0, 0] })) },
};

export const KINDS = ['material', 'consumable', 'gear', 'quest', 'relic'];
export const SLOTS = ['weapon', 'off', 'body', 'charm']; // off: the other hand, a shield
export const BAG_SIZE = 24;
const posInt = (n) => Number.isInteger(n) && n > 0;

const KIND_NAMES = { material: '材料', consumable: '用掉的', gear: '装备', quest: '任务物品', relic: '遗物' };
// What of an item a game can set (the studio, SU.12; config.js): the game's own list, camp.items.
export const CONFIG = {
  id: 'item', name: '东西', about: '每样东西叫什么、值多少钱（商人按这个价卖，收你的货按它打折；0 是不卖不收）、一格能叠几个。',
  store: { list: 'items' },
  note: (e) => KIND_NAMES[e.now.kind] || e.now.kind,
  fields: [
    { k: 'name', name: '名字', type: 'text', max: 12, people: true },
    { k: 'value', name: '价格', type: 'number', min: 0, max: 9999, step: 1, int: true, unit: ' 金', people: true, about: '商人按这个价卖，收购按它打折；0 是不卖不收', get: (e) => e.now.value ?? 0 },
    { k: 'stack', name: '一格叠几个', type: 'number', min: 1, max: 99, step: 1, int: true, about: '背包一格能叠几个', get: (e) => e.now.stack ?? 1, if: (e) => e.now.kind !== 'gear' },
  ],
};

/** What is wrong with an item ([] when it is right); ids: every item's id, to check its effects against. */
export function checkItem(it, ids) {
  const w = `item ${it?.id ?? '?'}`;
  const out = [];
  if (!it?.id || !it?.name) out.push(`${w}: an item needs an id and a name`);
  if (!KINDS.includes(it?.kind)) out.push(`${w}: kind is one of ${KINDS.join(', ')}`);
  if (it?.stack !== undefined && !posInt(it.stack)) out.push(`${w}: stack must be a whole number above 0`);
  if (it?.value !== undefined && !(Number.isInteger(it.value) && it.value >= 0)) out.push(`${w}: value must be a whole number, 0 or more`);
  if (it?.kind === 'consumable') {
    if (!it.use?.length) out.push(`${w}: a consumable needs use: [effects]`);
    else out.push(...checkEffects(it.use, { items: ids }, `${w}.use`));
  } else if (it?.use) out.push(`${w}: only a consumable has use`);
  if (it?.kind === 'gear') {
    if (!SLOTS.includes(it.slot)) out.push(`${w}: gear goes in a slot: ${SLOTS.join(', ')}`);
    if ((it.stack || 1) !== 1) out.push(`${w}: gear does not stack`);
    out.push(...checkModifier({ id: it.id, name: it.name, move: it.move, fight: it.fight }).map((p) => `${w}: ${p}`));
    if (it.set !== undefined) {
      const st = it.set;
      if (!st?.id || !st.name || !(st.n >= 2)) out.push(`${w}: a set is { id, name, n (2 or more), fight?, move? }`);
      else out.push(...checkModifier({ id: `set:${st.id}`, name: st.name, move: st.move, fight: st.fight }).map((p) => `${w}: set ${p}`));
    }
  } else if (it?.kind === 'relic') {
    if (it.slot) out.push(`${w}: a relic is not worn (no slot)`);
    out.push(...checkModifier({ id: it.id, name: it.name, move: it.move, fight: it.fight }).map((p) => `${w}: ${p}`));
    if (it.set !== undefined && (!it.set?.id || !it.set.name || !(it.set.n >= 2))) out.push(`${w}: a set is { id, name, n (2 or more), fight?, move? }`);
  } else if (it?.slot || it?.move || it?.fight) out.push(`${w}: only gear has a slot; only gear and relics have move or fight`);
  return out;
}

/** The items of a level or game, checked; throws with every mistake. */
export function itemTable(items = []) {
  const ids = new Set(items.map((i) => i.id));
  const bad = items.flatMap((i) => checkItem(i, ids));
  if (ids.size !== items.length) bad.push('two items have the same id');
  if (bad.length) throw new Error(bad.join('; '));
  return new Map(items.map((i) => [i.id, i]));
}

/**
 * The bag over state.bag. emit (the bus): got { item, n } when something goes in, dropped { item, n }, used { item }.
 * env (rules.js) is what a consumable's effects need: heal, the state...
 */
export function createBag({ state, items = new Map(), size = BAG_SIZE, emit = () => {}, env = () => ({}) }) {
  const slots = state.bag; // [{ item, n }]
  const def = (id) => { const d = items.get(id); if (!d) throw new Error(`no item ${id}`); return d; };
  const stackOf = (id) => def(id).stack || 1;
  const count = (id) => slots.filter((s) => s.item === id).reduce((a, s) => a + s.n, 0);

  /** Whether these changes ([[item, +n or -n]...], takes first) all fit: enough to take, room to give. */
  function fits(changes) {
    const sim = slots.map((s) => ({ ...s }));
    for (const [id, n] of [...changes].sort((a, b) => a[1] - b[1])) {
      if (n < 0) {
        let left = -n;
        for (const s of sim) if (s.item === id && left > 0) { const k = Math.min(s.n, left); s.n -= k; left -= k; }
        if (left > 0) return false;
        for (let i = sim.length - 1; i >= 0; i--) if (sim[i].n === 0) sim.splice(i, 1);
      } else {
        let left = n; const st = stackOf(id);
        for (const s of sim) if (s.item === id && s.n < st && left > 0) { const k = Math.min(st - s.n, left); s.n += k; left -= k; }
        while (left > 0) { if (sim.length >= size) return false; const k = Math.min(st, left); sim.push({ item: id, n: k }); left -= k; }
      }
    }
    return true;
  }
  // quiet: back from being worn, not newly got (no got event, nothing counted for a bounty);
  // the rest goes with the got event (id: the pickup it was, from: who gave it)
  function give(id, n = 1, { quiet = false, ...also } = {}) {
    if (!fits([[id, n]])) return false;
    let left = n; const st = stackOf(id);
    for (const s of slots) if (s.item === id && s.n < st && left > 0) { const k = Math.min(st - s.n, left); s.n += k; left -= k; }
    while (left > 0) { const k = Math.min(st, left); slots.push({ item: id, n: k }); left -= k; }
    if (!quiet) emit('got', { item: id, n, ...also });
    return true;
  }
  function take(id, n = 1) {
    if (count(id) < n) return false;
    let left = n;
    for (let i = slots.length - 1; i >= 0 && left > 0; i--) {
      if (slots[i].item !== id) continue;
      const k = Math.min(slots[i].n, left); slots[i].n -= k; left -= k;
      if (slots[i].n === 0) slots.splice(i, 1);
    }
    return true;
  }
  const bag = {
    size, slots, count, fits, give, take, def,
    has: (id) => items.has(id),
    free: () => size - slots.length,
    /** Throws n away (what lands on the floor is the level's, W2.6). A quest item is kept: false. */
    drop(id, n = 1) {
      if (items.get(id)?.kind === 'quest' || items.get(id)?.kind === 'relic' || !take(id, n)) return false;
      emit('dropped', { item: id, n });
      return true;
    },
    /** Uses one of a consumable: its effects, then one less. false if there is none, or it is no consumable, or its effects cannot be done. */
    use(id) {
      const d = items.get(id);
      if (d?.kind !== 'consumable' || count(id) < 1) return false;
      if (!apply(d.use, { ...env(), bag })) return false;
      take(id, 1); emit('used', { item: id });
      return true;
    },
  };
  return bag;
}

/**
 * What the hero wears (docs/21 3.4; plan W2.5): three slots over state.equip, each worn item one
 * modifier on the hero's list (modifiers.js), so its numbers change while it is on and come back
 * when it is off. Gear comes out of the bag to be worn and goes back into it when taken off (what
 * was worn in that slot before swaps with it). Gear already worn in the state (a save) is put on
 * at once. forged(d): what a smith did to it, a modifier beside its own (forge.js); reforge(): read again. Events: equipped { item, slot }, unequipped { item, slot }.
 */
export function createEquip({ state, bag, items, modifiers, emit = () => {}, forged = () => null }) {
  const slots = state.equip;
  // a weapon worn that names no weapon is a blade (an iron blade with only more damage)
  const modOf = (slot, d) => ({ id: `gear:${slot}`, name: d.name, from: 'gear', move: d.move, fight: slot === 'weapon' ? { weapon: 'blade', ...d.fight } : d.fight });
  // a set worn whole (n of its pieces on at once): its own modifier, on while it is so
  const sets = new Set();
  const wholeSets = (outfit) => {
    const worn = new Map();
    for (const sl of SLOTS) {
      const st = items.get(outfit[sl])?.set;
      if (st) worn.set(st.id, { st, n: (worn.get(st.id)?.n || 0) + 1 });
    }
    return new Map([...worn].filter(([, { st, n }]) => n >= st.n).map(([id, { st }]) =>
      [id, { id: `set:${id}`, name: st.name, from: 'gear', move: st.move, fight: st.fight }]));
  };
  const checkSets = () => {
    const worn = wholeSets(slots);
    for (const id of [...sets]) if (!worn.has(id)) { sets.delete(id); modifiers?.remove(`set:${id}`); emit('setOff', { set: id }); }
    for (const [id, mod] of worn) if (!sets.has(id)) { sets.add(id); modifiers?.add(mod); emit('setOn', { set: id, name: mod.name }); }
  };
  const reforge = () => { const m = slots.weapon && forged(items.get(slots.weapon)); if (m) modifiers?.add(m); else modifiers?.remove('forge:weapon'); };
  const wear = (slot, id) => { slots[slot] = id; if (id) modifiers?.add(modOf(slot, items.get(id))); else modifiers?.remove(`gear:${slot}`); if (slot === 'weapon') reforge(); checkSets(); };
  for (const slot of SLOTS) {
    const id = slots[slot] ?? null;
    if (id && items.get(id)?.kind !== 'gear') throw new Error(`worn ${slot}: no gear ${id}`);
    if (id && items.get(id).slot !== slot) throw new Error(`worn ${slot}: ${id} goes in ${items.get(id).slot}`);
    wear(slot, id);
  }
  // the relics in the bag, each its own modifier; a relic set whole (n relics of it held) its set's too
  const relicOn = new Set();
  const syncRelics = () => {
    const held = new Set(state.bag.filter((x) => x.n > 0 && items.get(x.item)?.kind === 'relic').map((x) => x.item));
    const sets = new Map();
    for (const id of held) { const st = items.get(id).set; if (st) sets.set(st.id, { st, n: (sets.get(st.id)?.n || 0) + 1 }); }
    const want = new Map([...held].map((id) => [`relic:${id}`, items.get(id)]));
    for (const [sid, { st, n }] of sets) if (n >= st.n) want.set(`relicset:${sid}`, { id: sid, name: st.name, move: st.move, fight: st.fight, isSet: true });
    for (const k of [...relicOn]) if (!want.has(k)) { relicOn.delete(k); modifiers?.remove(k); }
    for (const [k, d] of want) {
      if (relicOn.has(k)) continue;
      relicOn.add(k); modifiers?.add({ id: k, name: d.name, from: 'relic', move: d.move, fight: d.fight });
      emit(d.isSet ? 'setOn' : 'relicOn', d.isSet ? { set: d.id, name: d.name } : { item: d.id, name: d.name });
    }
  };
  syncRelics();
  return {
    slots, reforge, forged,
    /** The relics' powers again after the bag changed (the world calls it on got). */
    syncRelics,
    /** The relic modifiers on now (relic:<id>, relicset:<set>). */
    relics: () => [...relicOn],
    /** The sets worn whole now (their ids). */
    sets: () => [...sets],
    // Match wear(): replace just this slot, then remove broken sets and add new ones.
    // Unchanged gear, relics and cards retain their position in the modifier list.
    preview(d) {
      if (d?.kind !== 'gear' || !modifiers?.preview) return null;
      const next = wholeSets({ ...slots, [d.slot]: d.id });
      const change = modOf(d.slot, d), worked = d.slot === 'weapon' && forged(d);
      const active = modifiers.list.filter(m => m.id !== change.id && !(d.slot === 'weapon' && m.id === 'forge:weapon') &&
        !(m.id.startsWith('set:') && sets.has(m.id.slice(4)) && !next.has(m.id.slice(4))));
      active.push(change);
      if (worked) active.push(worked);
      for (const [id, mod] of next) if (!sets.has(id)) active.push(mod);
      return modifiers.preview(active);
    },
    /** Puts on gear from the bag; what was in its slot goes back into the bag. false if it is not gear or not in the bag. */
    put(id) {
      const d = items.get(id);
      if (d?.kind !== 'gear' || bag.count(id) < 1) return false;
      const old = slots[d.slot];
      bag.take(id, 1);
      if (old) { bag.give(old, 1, { quiet: true }); emit('unequipped', { item: old, slot: d.slot }); } // a slot was just freed
      wear(d.slot, id);
      emit('equipped', { item: id, slot: d.slot });
      return true;
    },
    /** The next weapon in the bag (the first that is not the one worn), or null: what a quick swap would take up. */
    spareWeapon() {
      const e = state.bag.find((x) => x.n > 0 && x.item !== slots.weapon && items.get(x.item)?.kind === 'gear' && items.get(x.item).slot === 'weapon');
      return e ? e.item : null;
    },
    /** A quick swap (样板关 SP.18): takes up the next weapon in the bag, the one worn goes to the back of it. Its id, or null. */
    swapWeapon() {
      const id = this.spareWeapon(); const old = slots.weapon;
      if (!id || !this.put(id)) return null;
      // the one put down goes behind the others, so pressing again goes round them all
      const i = old ? state.bag.findIndex((x) => x.item === old) : -1;
      if (i >= 0) state.bag.push(...state.bag.splice(i, 1));
      return id;
    },
    /** What is in a slot leaves it and goes nowhere (a weapon thrown, SC.7): its id, or null. The thrower lays it down again. */
    lose(slot) {
      const id = slots[slot];
      if (!id) return null;
      wear(slot, null);
      emit('unequipped', { item: id, slot, lost: true });
      return id;
    },
    /** Takes off what is in a slot, back into the bag. false if nothing is there or the bag is full. */
    off(slot) {
      const id = slots[slot];
      if (!id || !bag.give(id, 1, { quiet: true })) return false;
      wear(slot, null);
      emit('unequipped', { item: id, slot });
      return true;
    },
  };
}
