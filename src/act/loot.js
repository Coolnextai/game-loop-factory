// Loot tables (docs/21 3.6; plan W2.7): what a chest holds or a felled foe drops, rolled by weight.
//   { id, rolls?: 1, entries: [
//       { item, n?: 1 | [min, max], w }     an item (n of it)
//       { gold: n | [min, max], w }         gold
//       { table: id, w }                    a roll of another table (nested; no loops)
//       { w }                               nothing
//   ] }
// A roll is seeded: the world's seed and the source's id (a chest's, a foe's) pick the numbers, so the
// same chest in the same run holds the same things, and a test sees the same drops every time.
// What comes out is a list of drops, as a chest writes them by hand: [{ item, n } | { gold }].

const posInt = (n) => Number.isInteger(n) && n > 0;
const range = (v) => posInt(v) || (Array.isArray(v) && v.length === 2 && v.every((x) => Number.isInteger(x) && x >= 0) && v[0] <= v[1] && v[1] > 0);

// What of a loot table a game can set (the studio, SU.12; config.js): on every level, spec.loot.
export const CONFIG = {
  id: 'loot', name: '掉落表', about: '箱子和敌人按掉落表掉东西：一张表掉几次，每次按权重抽一条（权重大的容易出）。',
  store: { levelList: 'loot' },
  note: (e, ctx) => ctx.label(e.lv),
  fields: [
    { k: 'rolls', name: '一次掉几样', type: 'number', min: 1, max: 6, step: 1, int: true, unit: ' 次', about: '这张表一次抽几样', get: (e) => e.now.rolls ?? 1 },
    {
      k: 'w', name: '权重', type: 'counts', min: 1, max: 20, about: '每一条被抽中的权重，越大越容易出',
      get: (e) => Object.fromEntries((e.now.entries || []).map((x, i) => [String(i), x.w ?? 1])),
      label: (e, key, ctx) => { const x = e.now.entries?.[+key] || {}; return x.item ? `${ctx.nameOf('item', x.item)}${x.n ? ` ×${[].concat(x.n).join('～')}` : ''}` : x.gold ? `钱 ${[].concat(x.gold).join('～')}` : x.table ? `另一张表 ${x.table}` : '什么也不掉'; },
      set: (e, v, ctx, key) => { e.write().entries[+key].w = v; },
    },
  ],
};

/** What is wrong with a set of tables ([] when right); items: the item ids. */
export function checkLoot(tables = [], items = new Set()) {
  const out = [];
  const ids = new Set();
  for (const t of tables) {
    const w = `loot ${t?.id ?? '?'}`;
    if (!t?.id) out.push(`${w}: a table needs an id`);
    else if (ids.has(t.id)) out.push(`two loot tables are called ${t.id}`);
    ids.add(t?.id);
    if (t?.rolls !== undefined && !posInt(t.rolls)) out.push(`${w}: rolls must be a whole number above 0`);
    if (!Array.isArray(t?.entries) || !t.entries.length) { out.push(`${w}: entries is a list like [{ "item": "potion", "w": 2 }, { "gold": [5, 10], "w": 3 }]`); continue; }
    t.entries.forEach((e, i) => {
      const at = `${w}.entries[${i}]`;
      if (!(e?.w > 0)) out.push(`${at}: w (its weight) must be above 0`);
      const heads = ['item', 'gold', 'table'].filter((k) => e?.[k] !== undefined);
      if (heads.length > 1) out.push(`${at}: one of item, gold or table, not ${heads.join(' and ')}`);
      if (e?.item !== undefined) { if (!items.has(e.item)) out.push(`${at}: no item ${e.item}`); if (e.n !== undefined && !range(e.n)) out.push(`${at}: n is a whole number above 0 or [min, max]`); }
      if (e?.gold !== undefined && !range(e.gold)) out.push(`${at}: gold is a whole number above 0 or [min, max]`);
    });
  }
  // nested tables exist, and none comes back to itself
  const byId = new Map(tables.map((t) => [t?.id, t]));
  for (const t of tables) for (const e of t?.entries || []) if (e?.table !== undefined && !byId.has(e.table)) out.push(`loot ${t.id}: no table ${e.table}`);
  const loop = (id, path) => {
    if (path.includes(id)) return [...path, id];
    for (const e of byId.get(id)?.entries || []) if (e?.table !== undefined && byId.has(e.table)) { const l = loop(e.table, [...path, id]); if (l) return l; }
    return null;
  };
  for (const t of tables) { const l = loop(t?.id, []); if (l) { out.push(`loot tables go round: ${l.join(' > ')}`); break; } }
  return out;
}

// a small seeded generator (mulberry32) and a string hash (FNV-1a) to seed it from the world's seed and a source
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** The tables, checked (throws with every mistake), and a roll: roll(table, source) -> drops. */
export function createLoot(tables = [], { items = new Set(), seed = 1 } = {}) {
  const bad = checkLoot(tables, items);
  if (bad.length) throw new Error(bad.join('; '));
  const byId = new Map(tables.map((t) => [t.id, t]));
  const pick = (r, v) => (Array.isArray(v) ? v[0] + Math.floor(r() * (v[1] - v[0] + 1)) : v);
  function draw(t, r, out) {
    for (let k = 0; k < (t.rolls || 1); k++) {
      const total = t.entries.reduce((a, e) => a + e.w, 0);
      let x = r() * total;
      const e = t.entries.find((y) => (x -= y.w) < 0) || t.entries.at(-1);
      if (e.table !== undefined) draw(byId.get(e.table), r, out);
      else if (e.item !== undefined) { const n = pick(r, e.n ?? 1); if (n > 0) out.push({ item: e.item, n }); }
      else if (e.gold !== undefined) { const n = pick(r, e.gold); if (n > 0) out.push({ gold: n }); }
    }
    return out;
  }
  return {
    has: (id) => byId.has(id),
    ids: () => [...byId.keys()],
    /** What the table gives the source (a chest's id, a foe's) in this run: [{ item, n } | { gold }], like drops merged by kind. */
    roll(id, source = '') {
      const t = byId.get(id);
      if (!t) throw new Error(`no loot table ${id}`);
      const out = draw(t, rng(hash(`${seed}:${source}`)), []);
      // the same item twice in one roll is one pickup of both
      const merged = [];
      for (const d of out) {
        const same = merged.find((m) => (d.gold !== undefined ? m.gold !== undefined : m.item === d.item));
        if (!same) merged.push({ ...d });
        else if (d.gold !== undefined) same.gold += d.gold; else same.n += d.n;
      }
      return merged;
    },
  };
}
