// A smith's work on what the hero fights with (level.homes.forge, mods/homes.js). A weapon has a grade, raised one at
// a time, and as many words as its grade has room for. Both are done by hand: a pointer runs to and fro over a bar,
// a tap is a blow of the hammer, and it counts where the bar is lit. The better the weapon, the narrower the light and
// the quicker the pointer; from `safe` on a blow that misses it altogether takes a grade back.
//
//   forge: { safe: 3, grades: [{ name, power, color }...], steps: [{ need, zone, secs, gold, n }...], item,
//     word: { gold, n, zone, secs }, words: { <id>: { name, about, fight, shot?, from? } } }
// steps[i] raises grade i to i + 1: need blows, the light's width (of the bar), secs from one end to the other, what a
// try costs. A word with from is only known while that workshop stands. What was done to a weapon belongs to its kind
// (the bag has no single things): kept().homes.forge = { <item>: { t, w: [word ids] } }.
// What it does is one more modifier beside the weapon's own (items.js createEquip: forged).

export const EDGE = 0.045; // beside the light, of the bar: a blow there is neither
export const roomOf = (t) => (t >= 5 ? 3 : t >= 3 ? 2 : t >= 1 ? 1 : 0); // words a grade has room for

const whole = (n) => Number.isSafeInteger(n) && n > 0;
/** What is wrong with a forge as data ([] when it is right). */
export function checkForge(f, items, builds) {
  const bad = [], ids = new Set(items.map((i) => i.id)), shops = new Set(builds.map((b) => b.id));
  if (!ids.has(f?.item)) bad.push('锻造要写用什么料');
  if (!(f?.grades?.length > 1) || f.grades.some((g) => !g.name || !(g.power >= 1) || !/^#[0-9a-f]{6}$/i.test(g.color))) bad.push('品质要有名字、力道和颜色');
  else if (f.steps?.length !== f.grades.length - 1) bad.push('每升一阶都要写怎么打');
  for (const s of [...(f?.steps || []), { need: 1, ...f?.word }]) if (!whole(s.need) || !(s.zone > .02 && s.zone < .5) || !(s.secs > .3) || !whole(s.gold) || !whole(s.n)) { bad.push('一阶要写几锤、亮区、快慢和花费'); break; }
  for (const [id, w] of Object.entries(f?.words || {})) if (!w.name || !w.about || !w.fight || (w.from && !shops.has(w.from))) bad.push('词条 ' + id + ' 不完整');
  return bad;
}

/** Where the pointer is `t` seconds on: 0 at one end, 1 at the other, to and fro. */
export const pointer = (t, secs) => { const k = (t / secs) % 2; return k > 1 ? 2 - k : k; };
/** What a blow at x does to a bar lit round c, `zone` wide: 'true' | 'edge' | 'off'. */
export const judge = (x, c, zone) => { const d = Math.abs(x - c); return d <= zone / 2 ? 'true' : d <= zone / 2 + EDGE ? 'edge' : 'off'; };

/** The modifier a worked weapon adds to its own, or null. */
export function forgedMod(plan, d, raw) {
  if (!plan || d?.slot !== 'weapon' || !raw) return null;
  const row = forgedRow(plan, raw);
  const shot = ['bow', 'staff'].includes(d.fight?.weapon), g = plan.grades[row.t], fight = {};
  const mix = (more) => { for (const [k, op] of Object.entries(more)) {
    const key = shot && k === 'dmgMul' ? 'rangedMul' : k, was = fight[key];
    fight[key] = !was ? op : op[0] === 'x' ? 'x' + +(was.slice(1) * op.slice(1)).toFixed(4) : '+' + (+was.slice(1) + +op.slice(1));
  } };
  if (g?.power > 1) mix({ dmgMul: 'x' + g.power });
  for (const id of (row.w || []).slice(0, roomOf(row.t))) if (plan.words[id]) mix(plan.words[id].fight);
  return Object.keys(fight).length ? { id: 'forge:weapon', name: g.name, from: 'gear', fight } : null;
}
/** A kept row made sound: a grade there is, words there are. */
export function forgedRow(plan, raw) {
  const t = Number.isInteger(raw?.t) ? Math.max(0, Math.min(plan.grades.length - 1, raw.t)) : 0;
  return { t, w: (Array.isArray(raw?.w) ? raw.w : []).map((id) => (Object.hasOwn(plan.words, id) ? id : null)).slice(0, 3) };
}

/**
 * The bench: what can be worked, what a try costs, and the try itself.
 * known(from): whether that workshop stands; shop(): how far the smithy has been built (bellows: a wider light, anvil: one miss forgiven, top: the best grade it can do).
 */
export function createForge({ plan, world, kept, known = () => false, shop = () => ({}), rand = Math.random }) {
  const { bag, equip, state } = world;
  let round = null, offer = null;
  const row = (id) => (kept[id] = forgedRow(plan, kept[id]));
  const top = () => Math.min(plan.grades.length - 1, shop().top ?? Infinity);
  const cost = (c) => (state.wallet.gold < c.gold ? '还差 ' + (c.gold - state.wallet.gold) + ' 金' : bag.count(plan.item) < c.n ? bag.def(plan.item).name + '不够' : null);
  const pay = (c, id) => { state.wallet.gold -= c.gold; bag.take(plan.item, c.n); world.emit('spent', { gold: c.gold, on: id, use: 'forge' }); };
  const light = (was = null) => { let c; do c = .16 + rand() * .68; while (was != null && Math.abs(c - was) < .2); return c; };
  const refresh = (id) => { if (equip.slots.weapon === id) equip.reforge(); };
  const pool = (id) => Object.keys(plan.words).filter((k) => !row(id).w.includes(k) && (!plan.words[k].from || known(plan.words[k].from)));
  function begin(kind, id, c, more) {
    pay(c, id);
    round = { kind, id, need: c.need || 1, hits: 0, zone: c.zone * (shop().bellows || 1), secs: c.secs, at: light(), spare: shop().anvil ? 1 : 0, blows: 0, ...more };
    return null;
  }
  return {
    plan, bag,
    get round() { return round; },
    get offer() { return offer; },
    gold: () => state.wallet.gold,
    /** The grade a weapon has now, or 0. */
    tier: (id) => forgedRow(plan, kept[id]).t,
    /** Every weapon the hero has, the one in hand first. */
    weapons() {
      const ids = [equip.slots.weapon, ...bag.slots.map((s) => s.item)].filter((id, i, all) => id && all.indexOf(id) === i && bag.def(id).slot === 'weapon');
      return ids.map((id) => ({ id, d: bag.def(id), held: id === equip.slots.weapon, ...row(id) }));
    },
    /** The next grade of a weapon: what it takes, or why not. null when there is none. */
    next(id) {
      const { t } = row(id), step = plan.steps[t];
      if (!step) return null;
      return { ...step, to: plan.grades[t + 1], risk: t >= plan.safe, why: t >= top() ? '先扩建铺子' : cost(step) };
    },
    rework(id, slot) { return { ...plan.word, slot, why: slot >= roomOf(row(id).t) ? '品质不够' : !pool(id).length ? '没有别的词条' : cost(plan.word) }; },
    /** The words there are, and the workshop each still waits for. */
    lore: () => Object.entries(plan.words).map(([id, w]) => ({ id, ...w, known: !w.from || known(w.from) })),
    start(id, slot = null) {
      if (round || offer || !this.weapons().some((w) => w.id === id)) return '先打完这一件';
      const c = slot == null ? this.next(id) : this.rework(id, slot);
      return !c ? '已经到顶了' : c.why || begin(slot == null ? 'grade' : 'word', id, c, { slot });
    },
    /** A blow with the pointer at x. { hit, done?, up?, fell?, fizzled?, saved? } */
    strike(x) {
      if (!round) return null;
      const r = round, hit = judge(x, r.at, r.zone), kept = row(r.id), out = { hit, id: r.id, fine: hit === 'true' && Math.abs(x - r.at) < r.zone * .17 };
      r.blows++;
      if (r.kind === 'word') {
        const all = pool(r.id), n = hit === 'true' ? 3 : hit === 'edge' ? 2 : 1;
        offer = { id: r.id, slot: r.slot, words: [] };
        while (offer.words.length < n && all.length) offer.words.push(...all.splice(Math.floor(rand() * all.length), 1));
        round = null;
        return { ...out, done: true };
      }
      if (hit === 'true') {
        if (++r.hits < r.need) { r.at = light(r.at); return out; }
        kept.t++; round = null; refresh(r.id);
        return { ...out, done: true, up: true, t: kept.t };
      }
      if (hit === 'edge') return out;
      if (r.spare) { r.spare = 0; return { ...out, saved: true }; }
      if (r.hits > 0 && kept.t < plan.safe) { r.hits--; return out; }
      round = null;
      if (kept.t < plan.safe) return { ...out, done: true, fizzled: true };
      kept.t--; refresh(r.id);
      return { ...out, done: true, fell: true, t: kept.t };
    },
    /** One of the words offered goes in, or (null) the old one stays. */
    take(word) {
      if (!offer) return;
      const kept = row(offer.id);
      if (word && offer.words.includes(word)) { while (kept.w.length < offer.slot) kept.w.push(null); kept.w[offer.slot] = word; refresh(offer.id); }
      offer = null;
    },
    /** Walking off in the middle: what was paid is gone, the weapon as it was. */
    leave() { round = null; offer = null; },
  };
}
