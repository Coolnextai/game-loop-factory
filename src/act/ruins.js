// What was knocked down does not vanish: it lies there as a ruin, with the ways it was made better still in it. Raising
// it again costs a share of what went into it (less still on the morning after a lost night), one at a time or all of
// it at once. A ruin blocks nobody and can be built over. (level.line.ruins: { share, fallen })
import { footOf } from './place.js';

export const RUINS = { share: .35, fallen: .5 };

export function checkRuins(r) {
  return !r || [r.share ?? RUINS.share, r.fallen ?? RUINS.fallen].every((v) => v > 0 && v <= 1) ? [] : ['废墟的重建价和战败后的折扣要在 0 到 1 之间'];
}

const shade = (hex, k) => { const n = parseInt((/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#6b5a4c').slice(1), 16); return '#' + [n >> 16, n >> 8 & 255, n & 255].map((v) => Math.round(v * k).toString(16).padStart(2, '0')).join(''); };
/** What is left of a thing: its own colours, charred, lying about where it stood. */
export function rubble(def, seed = 1) {
  let n = seed * 7919 + 13; const rand = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const [w, d] = def.span || [footOf(def) * 2, footOf(def) * 2], tones = [...new Set((def.parts || []).map((p) => p.color).filter(Boolean))];
  const tone = (i) => shade(tones[i % (tones.length || 1)] || '#6b5a4c', .5 + rand() * .3);
  const out = [{ shape: 'box', at: [0, .05, 0], size: [w * .94, .1, d * .94], color: '#3a3138' }];
  const count = Math.max(5, Math.min(9, Math.round(w * 2.6)));
  for (let i = 0; i < count; i++) {
    const x = (i + .5) / count * w - w / 2, z = (rand() - .5) * d * .8, long = .35 + rand() * .7, thick = .12 + rand() * .16;
    out.push(i % 3 === 0
      ? { shape: 'box', at: [x, .2 + thick * .8, z], size: [thick, .4 + rand() * .55, thick], color: tone(i), turn: [rand() * 34 - 17, 0, rand() * 44 - 22] }
      : { shape: 'box', at: [x, .1 + thick / 2, z], size: [long, thick, thick * 1.3], color: tone(i), turn: [0, rand() * 180, rand() * 16 - 8] });
  }
  return out;
}

export function createRuins({ cfg, placer, builds, purse, wake, state, hurt = () => [], free = () => true }) {
  const R = { ...RUINS, ...cfg }, list = new Map();
  let n = 0;
  const cost = (r) => Math.max(1, Math.ceil(r.paid * R.share * (state?.stats?.truce ? R.fallen : 1)));
  const near = (r, at, foot) => Math.hypot(r.at[0] - at[0], r.at[2] - at[2]) < foot;
  const add = (row) => {
    const base = builds.get(row.kind); if (!base) return null;
    const id = 'ruin:' + (++n), r = { ...row, id, ruin: true, base, def: row.def || base, name: row.name || (row.def || base).name, yaw: row.yaw || 0 };
    r.parts = rubble(r.def, n + Math.round(Math.abs(r.at[0] * 7 + r.at[2] * 13)));
    list.set(id, r); return r;
  };
  /** Raises one: the thing, or why not. */
  function raise(r, pay = true) {
    if (!list.has(r.id)) return '已经不在了';
    const price = cost(r);
    if (pay && purse.gold() < price) return '重建要 ' + price + ' 金，还差 ' + (price - purse.gold()) + ' 金';
    const c = placer.put(r.base, { at: [...r.at], spot: r.spot || null, name: '空地', ...(r.base.span ? { yaw: r.yaw } : {}) }, { restoring: true });
    if (!c.ok) return c.why[0];
    const t = c.thing;
    for (let i = 0; i < r.lv && i < (r.base.upgrades?.length || 0); i++) {
      const k = placer.waysOf(t).findIndex((x, j) => (x.name || j) === r.way);
      if (!placer.upgrade(t.id, Math.max(0, k), { restoring: true }).ok) break;
    }
    t.paid = r.paid; Object.assign(t, { cool: 0, hitT: 0, aim: 0, shotT: 0 });
    if (pay) purse.spend(price, r.base.id, 'rebuild');
    list.delete(r.id); wake(t);
    return t;
  }
  // The guns first, then what heals and holds, then the walls: what a short purse should buy first.
  const worth = (r) => (r.def.shoots ? 0 : r.def.nurse || r.def.recipes || r.def.grows ? 1 : r.def.edge ? 3 : 2);
  function quote() {
    const rows = [...list.values()].sort((a, b) => worth(a) - worth(b) || cost(a) - cost(b));
    let left = purse.gold(), n = 0, sum = 0;
    for (const r of rows) { const c = cost(r); if (c > left) continue; left -= c; sum += c; n++; }
    return { all: rows.length, total: rows.reduce((s, r) => s + cost(r), 0), n, cost: sum, hurt: hurt().length, rows };
  }
  return {
    get size() { return list.size; }, list: () => [...list.values()], get: (id) => list.get(id), cost, raise, quote, share: R.share,
    /** A thing just knocked down. */
    fell(t) { return add({ kind: t.base.id, def: t.def, name: t.def.name, spot: t.spot || null, at: [...t.at], yaw: t.yaw || 0, lv: t.lv, way: t.way, paid: t.paid }); },
    /** Everything at once: ruins raised as far as the gold goes, and whatever is damaged mended for nothing. */
    restore() {
      if (!free()) return { n: 0, mended: 0, why: '敌人还在，打退了再修' };
      let n = 0, spent = 0, stuck = null;
      for (const r of quote().rows) { const price = cost(r); if (price > purse.gold()) continue; const t = raise(r); if (typeof t === 'string') stuck = r.name + '：' + t; else { n++; spent += price; } }
      const all = hurt(); for (const t of all) t.hp = t.hpMax;
      return { n, spent, mended: all.length, left: list.size, stuck };
    },
    clear(id) { return list.delete(id); },
    /** Built over: what lay there is cleared away. */
    over(t) { const f = footOf(t.def); for (const r of [...list.values()]) if (near(r, t.at, t.def.edge || r.def.edge ? 1 : Math.max(.6, (f + footOf(r.def)) * .7))) list.delete(r.id); },
    rows: () => [...list.values()].map((r) => ({ ruin: true, spot: r.spot, at: [...r.at], kind: r.base.id, lv: r.lv, way: r.way, paid: r.paid, ...(r.base.span ? { yaw: r.yaw } : {}) })),
    load(row) {
      const base = builds.get(row.kind); if (!base || !Array.isArray(row.at) || row.at.length !== 3 || !row.at.every(Number.isFinite)) return null;
      const lv = Math.max(0, Math.min(base.upgrades?.length || 0, Math.floor(row.lv) || 0));
      return add({ kind: row.kind, spot: row.spot || null, at: [...row.at], yaw: Number.isFinite(row.yaw) ? row.yaw : 0, lv, way: row.way, paid: Math.max(0, Number.isFinite(row.paid) ? row.paid : base.cost || 0) });
    },
    shapes: () => [...list.values()].map((r) => ({ id: r.id, type: 'parts', at: r.at, yaw: r.yaw, parts: r.parts, hp: 1, hpMax: 1 })),
  };
}
