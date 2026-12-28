import { apply } from './rules.js';

export const BAG_SIZE = 24;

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
      if (!Number.isSafeInteger(n)) return false;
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
    if (n < 1 || !fits([[id, n]])) return false;
    let left = n; const st = stackOf(id);
    for (const s of slots) if (s.item === id && s.n < st && left > 0) { const k = Math.min(st - s.n, left); s.n += k; left -= k; }
    while (left > 0) { const k = Math.min(st, left); slots.push({ item: id, n: k }); left -= k; }
    if (!quiet) emit('got', { item: id, n, ...also });
    return true;
  }
  function take(id, n = 1) {
    if (!Number.isSafeInteger(n) || n < 1 || count(id) < n) return false;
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
