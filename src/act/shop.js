// A merchant's shop (docs/21 3.11; plan W2.9; A3, A10): what it stocks and how many are left, what it
// charges and what it pays. Buying pays gold and puts the thing in the bag, selling takes it out of the
// bag and earns gold, both as effects (rules.js): all of it is done or none of it.
//   a merchant is a person with shop: { stock: [{ item, n? (1) }], buy? (1), sell? (0.5) } (mods/people.js)
//   price to buy  = round(value × buy), at least 1
//   price paid    = floor(value × sell); a quest item, or one worth nothing, is not bought
// The stock comes back when the level starts again (R; W2.12: each visit to the camp).
// Events on the bus: bought { item, gold, from }, sold { item, gold, to }.
import { apply, test as testCond } from './rules.js';
import { quoteTrade } from './exchange.js';

export const SHOP = { buy: 1, sell: 0.5 };

// What of a merchant a game can set (the studio, SU.12; config.js): a person's shop. stock: how many of each
// thing (0: no longer sold; a thing not sold yet can be put up); buy / sell: the prices against an item's value.
export const CONFIG = {
  id: 'shop', name: '商人', defaults: SHOP, about: '每个商人卖什么、各有几个（改成 0 就不卖了，也能上架新东西），卖价和收购价按东西的价格打几折。价格本身在“东西”里改。',
  store: { pieces: { kind: 'person', has: 'shop' } },
  note: (e, ctx) => ctx.label(e.lv),
  fields: [
    {
      k: 'stock', name: '货', type: 'counts', of: 'item', min: 0, max: 99, people: true, about: '每样东西有几个，0 是不卖；能上架“东西”里有的新东西', addIf: (it) => it.kind !== 'quest',
      get: (e) => Object.fromEntries((e.now.stock || []).map((x) => [x.item, x.n ?? 1])),
      set: (e, v, ctx, key) => {
        const s = e.write(); const stock = (s.stock ||= []); const row = stock.find((x) => x.item === key);
        if (!v) stock.splice(stock.indexOf(row), 1); else if (row) row.n = v; else stock.push({ item: key, n: v });
      },
    },
    { k: 'buy', name: '卖价', type: 'number', min: 0.2, max: 5, step: 0.1, unit: '×', about: '卖给主角的价 = 东西的价格 × 它' },
    { k: 'sell', name: '收购价', type: 'number', min: 0, max: 1, step: 0.05, unit: '×', about: '收主角的货的价 = 东西的价格 × 它' },
  ],
};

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
  function whyNotBuy(id,n=1) {
    if(!Number.isSafeInteger(n) || n<1)return '购买数量不对';
    if (!left.has(id)) return `${person.name}不卖这个`;
    if (left.get(id) < 1) return '卖完了';
    const {reason} = quoteTrade({quantity:n, stock:left.get(id), funds:gold(), price:buyPrice(id),
      fits: count => world.bag.fits([[id, count]])});
    if (reason === 'invalid') return '买不了';
    if (reason === 'stock') return '仅剩 '+left.get(id)+' 件';
    if (reason === 'funds') return `钱不够：要 ${buyPrice(id)*n} 金，你有 ${gold()} 金`;
    if (reason === 'capacity') return '背包满了';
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
    inStock: id => left.get(id) > 0,
    stock: () => [...left].map(([item, n]) => ({ item, n, price: buyPrice(item) })),
    /** A stack is one transaction, including the inventory capacity check. */
    buy(id,n=1) {
      const why = whyNotBuy(id,n); if (why) return why;
      const p = buyPrice(id)*n;
      // All listeners, including a reentrant purchase, must see committed stock.
      if (!world.bag.give(id, n, {quiet:true})) return '买不了';
      world.state.wallet.gold -= p;
      left.set(id, left.get(id) - n); remember();
      world.emit('got', { item: id, n });
      world.emit('bought', { item: id, gold: p, from: person.id, ...(n>1?{n}:{}) });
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
