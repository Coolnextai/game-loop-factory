// What the other neighbours do (mods/homes.js; the smith is forge.js). Rules only: the pages are trade-ui.js.
//   brew   a bowl of soup before the night: paid for, drawn from the pot, good until morning.
//   wager  a bet on how low the fire will burn tonight: the higher the mark, the more it pays.
//   tame   (the animals' own rules are in mods/pets.js) a trait washed for another, a move only a tamer teaches.
// A draw goes by the day and how many were drawn, so loading the game again draws the same. Everything is kept in the
// place's own shelf (world.kept().homes), so a day carried over finds it there.
import { checkModifier } from './modifiers.js';

const num = (v) => Number.isFinite(v) && v >= 0, whole = (v) => Number.isInteger(v) && v > 0;
/** 0..1, always the same for the same words. */
export function lot(...words) {
  let h = 2166136261; for (const c of words.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export const TRADES = { forge: '打铁', brew: '抽汤', wager: '下注', tame: '驯兽' };

export function checkTrades(h) {
  const bad = [], does = (t) => (h.people || []).some((p) => p.trade === t);
  for (const p of h.people || []) if (p.trade && !Object.hasOwn(TRADES, p.trade)) bad.push(p.name + ' 的手艺只能是 ' + Object.keys(TRADES).join('、'));
  if (does('brew')) {
    const b = h.brew;
    if (!b?.prices?.length || !b.prices.every(num) || !(b.soups?.length > 1)) bad.push('汤要写每碗的价钱和至少两种汤');
    for (const s of b?.soups || []) { if (!s.id || !s.name || !s.about || !/^#[\da-f]{6}$/i.test(s.color || '') || !(s.odds > 0)) bad.push('汤 ' + s.id + ' 不完整'); else if (s.fight || s.move) bad.push(...checkModifier({ id: s.id, name: s.name, fight: s.fight, move: s.move })); }
  }
  if (does('wager')) {
    const w = h.wager;
    if (!w?.stakes?.length || !w.stakes.every(whole) || !w.marks?.length || w.marks.some((m, i, a) => !(m.at > 0 && m.at <= 1 && m.pays > 1) || i && !(m.at > a[i - 1].at && m.pays > a[i - 1].pays))) bad.push('赌局要写赌注，火线从低到高，越高赔得越多');
  }
  if (does('tame') && !(num(h.tame?.wash?.gold) && num(h.tame?.wash?.more) && num(h.tame?.wash?.most))) bad.push('驯兽要写洗词条的价钱');
  return bad;
}

export function createBrew({ plan, world, book, day }) {
  const { state, modifiers } = world, purse = state.wallet;
  const today = () => (book.day === day ? book : Object.assign(book, { day, n: 0, soup: null }));
  const soupOf = (id) => plan.soups.find((s) => s.id === id) || null;
  const apply = () => { const s = soupOf(today().soup); if (s && (s.fight || s.move)) modifiers?.add({ id: 'soup', name: s.name, from: 'soup', ...(s.fight ? { fight: s.fight } : {}), ...(s.move ? { move: s.move } : {}) }); else modifiers?.remove('soup'); };
  today(); apply();
  return {
    plan,
    get bowl() { return soupOf(today().soup); },
    /** What the next bowl costs, or null when the pot is empty for today. */
    get price() { const n = today().n; return n >= plan.prices.length ? null : n === 0 && book.owed ? 0 : plan.prices[n]; },
    get left() { return plan.prices.length - today().n; },
    why() { const p = this.price; return p == null ? '今天的锅见底了，明天再来' : purse.gold < p ? `还差 ${p - purse.gold} 金` : ''; },
    /** Drinks what the ladle brings up. { soup, was } or { why }. */
    draw() {
      const why = this.why(); if (why) return { why };
      const p = this.price, b = today(), was = this.bowl;
      if (p) { purse.gold -= p; world.emit('spent', { gold: p, on: 'soup', use: 'buy' }); }
      const pool = plan.soups.filter((s) => s !== was); // another bowl is another soup
      let at = lot('soup', day, b.n) * pool.reduce((n, s) => n + s.odds, 0);
      const soup = pool.find((s) => (at -= s.odds) < 0) || pool.at(-1);
      b.n++; b.soup = soup.id; b.owed = !!soup.owes;
      apply(); if (soup.heals) world.heal?.(9999);
      return { soup, was };
    },
  };
}

export function createWager({ plan, world, book, day, fire, fell = () => true }) {
  const purse = world.state.wallet;
  const bet = () => book.bet || null;
  // He learns: each mark won lately pays less, and a loss makes him bold again.
  const wise = () => Math.min(plan.wary?.most ?? 3, book.won || 0);
  const pays = (m) => Math.max(plan.wary?.least ?? 1.15, +(1 + (m.pays - 1) * (1 - (plan.wary?.by ?? .15) * wise())).toFixed(2));
  const end = (won) => { const b = bet(), gold = won ? Math.round(b.stake * b.pays) : 0; book.bet = null; book.last = { won, gold, stake: b.stake, at: b.at, low: b.low }; book.won = won ? wise() + 1 : 0; purse.gold += gold; world.emit('wager', { won, gold }); return book.last; };
  // A bet of a day that is over: a quiet night gives it back, else that night was lost, or won and not yet paid.
  if (bet() && bet().day !== day) { const b = bet(); if (!b.on) { purse.gold += b.stake; book.bet = null; } else end(!fell() && b.low >= b.at); }
  return {
    plan, pays,
    get bet() { return bet(); }, get last() { return book.last || null; }, get wise() { return wise(); },
    why(stake) { return bet() ? '今晚已经押了' : purse.gold < stake ? `还差 ${stake - purse.gold} 金` : ''; },
    place(i, stake) {
      const m = plan.marks[i], why = !m || !plan.stakes.includes(stake) ? '没有这一注' : this.why(stake); if (why) return why;
      purse.gold -= stake; world.emit('spent', { gold: stake, on: 'wager', use: 'buy' });
      book.bet = { day, at: m.at, stake, pays: pays(m), low: 1 }; return '';
    },
    /** While the night goes on. on: a raid is under way; held: it was won; lost. Returns { won, gold, … } once it is settled. */
    watch({ on, held, lost }) {
      const b = bet(); if (!b) return null;
      if (lost) return end(false);
      if (on) { const f = fire(); if (f != null) b.low = Math.min(b.low, f); if (b.low < b.at - 1e-6) return end(false); b.on = true; }
      return held && b.on ? end(true) : null;
    },
  };
}
