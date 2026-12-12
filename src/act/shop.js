// A merchant's shop (docs/21 3.11; plan W2.9; A3, A10): what it stocks and how many are left, what it
// charges and what it pays. Buying pays gold and puts the thing in the bag, selling takes it out of the
// bag and earns gold, both as effects (rules.js): all of it is done or none of it.
//   a merchant is a person with shop: { stock: [{ item, n? (1) }], buy? (1), sell? (0.5) } (mods/people.js)
//   price to buy  = round(value × buy), at least 1
//   price paid    = floor(value × sell); a quest item, or one worth nothing, is not bought
// The stock comes back when the level starts again (R; W2.12: each visit to the camp).
// Events on the bus: bought { item, gold, from }, sold { item, gold, to }.
import { apply, test as testCond } from './rules.js';

export const SHOP = { buy: 1, sell: 0.5 };

// keep (a level that keeps its world, 样板关 SP.4): what was bought stays bought until the next day; the
// stock comes back each morning, not on a refresh. stock entries may have show (a condition: the smith's
// spears once the smithy is open).
export function createShop({ person, world, keep = false }) {
  const s = person.shop; const items = world.items;
  const left = new Map();
  const K = keep ? ((world.kept().stock ||= {})) : null;
  const shows = (x) => !x.show || testCond(x.show, { state: world.state, bag: world.bag });
  const reset = () => { left.clear(); for (const x of s.stock) if (shows(x)) left.set(x.item, (left.get(x.item) || 0) + (x.n ?? 1)); };
  reset();
  const now = keep ? world.period() : null;
  if (K && K[person.id]?.period === now) for (const [item, n] of Object.entries(K[person.id].left)) if (left.has(item)) left.set(item, n);
  const remember = () => { if (K) K[person.id] = { period: now, left: Object.fromEntries(left) }; };
  const env = () => ({ state: world.state, bag: world.bag, emit: world.emit });
  const gold = () => world.state.wallet.gold;
  const buyPrice = (id) => Math.max(1, Math.round((items.get(id).value || 0) * (s.buy ?? SHOP.buy)));
  const sellPrice = (id) => { const d = items.get(id); return d.kind === 'quest' ? 0 : Math.floor((d.value || 0) * (s.sell ?? SHOP.sell)); };

  /** Why it cannot be bought now ('' when it can). */
  function whyNotBuy(id) {
    if (!left.has(id)) return `${person.name}不卖这个`;
    if (left.get(id) < 1) return '卖完了';
    if (gold() < buyPrice(id)) return `钱不够：要 ${buyPrice(id)} 金，你有 ${gold()} 金`;
    if (!world.bag.fits([[id, 1]])) return '背包满了';
    return '';
  }
  /** Why it cannot be sold now ('' when it can). */
  function whyNotSell(id) {
    const d = items.get(id);
    if (!d || world.bag.count(id) < 1) return '背包里没有这个';
    if (d.kind === 'quest') return '任务要用，不能卖';
    if (sellPrice(id) < 1) return `不值钱，${person.name}不收`;
    return '';
  }
  return {
    id: person.id, name: person.name, buyPrice, sellPrice, whyNotBuy, whyNotSell, reset,
    /** What it has: [{ item, n, price }]. */
    stock: () => [...left].map(([item, n]) => ({ item, n, price: buyPrice(item) })),
    /** Buys one: '' when bought, else why not (and nothing changed). */
    buy(id) {
      const why = whyNotBuy(id); if (why) return why;
      const p = buyPrice(id);
      if (!apply([{ pay: p }, { give: id }], env())) return '买不了';
      left.set(id, left.get(id) - 1); remember();
      world.emit('bought', { item: id, gold: p, from: person.id });
      return '';
    },
    /** Sells one: '' when sold, else why not (and nothing changed). */
    sell(id) {
      const why = whyNotSell(id); if (why) return why;
      const p = sellPrice(id);
      if (!apply([{ take: id }, { earn: p }], env())) return '卖不了';
      world.emit('sold', { item: id, gold: p, to: person.id });
      return '';
    },
  };
}
