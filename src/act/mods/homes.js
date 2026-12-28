// Gameplay module: houses, and who comes to live in them (level.homes). The camp has a few plots from the start, each
// with what is left of an old house. Mended, it is a house, and when what someone is looking for is in the hero's bag,
// they come up the road and move in, and do their trade there. The first is a smith (forge.js).
//
// A plot is a solid of the level from the first day (a box with the plot's id), as big as the house on it will be. So
// the paths, the squares to build on and the ways of a raid are the same whether it is a ruin or a home. A house is no
// target: it is not among the things a raid gnaws at (mods/line.js), it has no hp, and whoever lives there is indoors
// while a raid is on.
//
//   homes: { name, cost: { gold, item, n }, plots: [{ id, at: [x, z], yaw }], ruin: [parts], house: [parts],
//     people: [{ id, name, attire, wants: { item, n }, road: [x, z], spot: [x, z] (from the plot, turned with it),
//       say, trade: 'forge', parts?: [parts], grows?: [{ name, about, gold, n, parts?, bellows?, anvil?, top? }], top? }],
//     forge: (forge.js), brew, wager, tame: what the other trades go by (trades.js), lived?: every house stands and has its people }
import { checkForge, createForge } from '../forge.js';
import { CHORES, firstOf } from '../jobs.js';
import { dirWord } from '../spawns.js';
import { TRADES, checkTrades, createBrew, createWager } from '../trades.js';

const HOMES = { reach: 2.3, walk: 1.7, wait: 2.5 }; // m from the wall or the person; m/s up the road; s after what they want is there

export function checkHomes(spec) {
  const h = spec.homes, items = spec.items || [], bad = [];
  const goods = (c) => items.some((i) => i.id === c?.item) && c.n > 0;
  if (!h.plots?.length || h.plots.some((p) => !(spec.pieces || []).some((q) => q.id === p.id && q.kind === 'box'))) bad.push('每块宅基地要有自己的占地');
  if (!goods(h.cost) || !(h.cost.gold >= 0)) bad.push('修房子要写花费');
  for (const p of h.people || []) {
    if (!p.id || !p.name || !goods(p.wants) || p.road?.length !== 2 || p.spot?.length !== 2) bad.push('住客 ' + p.id + ' 不完整');
    if (p.trade === 'forge') bad.push(...checkForge(h.forge, items, spec.line?.camp?.builds || []));
  }
  return [...bad, ...checkTrades(h)];
}

export function createHomes({ phys, level, hero, world, combat = null, tune = {} }) {
  const T = { ...HOMES, ...tune }, H = level.homes, events = [], { bag, state } = world;
  const saved = world.kept(), book = saved.homes = saved.homes && typeof saved.homes === 'object' ? saved.homes : {};
  for (const k of ['built', 'who', 'grown', 'forge', 'brew', 'wager']) if (!book[k] || typeof book[k] !== 'object') book[k] = {};
  if (H.lived) H.plots.forEach((p, i) => { book.built[p.id] = true; if (H.people[i]) book.who[H.people[i].id] ??= p.id; });
  const ground = (x, z) => level.groundAt?.(x, z) ?? 0;
  const plots = H.plots.map((p) => ({ ...p, at: [p.at[0], ground(...p.at), p.at[1]], box: level.solids.find((s) => s.id === p.id) }));
  const out = (p, [x, z]) => { const c = Math.cos(p.yaw || 0), s = Math.sin(p.yaw || 0), a = p.at[0] + x * c + z * s, b = p.at[2] - x * s + z * c; return [a, ground(a, b), b]; };
  let waves = null, line = null, open = null, wanted = null, wait = 0;
  const tell = (text, type = 'command') => events.push({ type, text });
  // What a neighbour sees to, first things first (jobs.js): in with the door shut while a raid is on, whoever comes to
  // the bench, what the night broke, and then its own work.
  const chores = (q) => q.chores || CHORES;
  const HANDS = 1.9; // m from what is being mended
  const pathTo = (from, to) => { const r = combat?.nav?.for(hero.T).path(from, to); return r?.points?.length ? r.points : [[...to]]; };
  /** Along the ground round whatever stands there: true when it is within reach of `at`. */
  function stroll(m, at, reach, dt) {
    if (Math.hypot(at[0] - m.at[0], at[2] - m.at[2]) <= reach) { m.road = null; m.speed = 0; return true; }
    if (!m.road || m.road.to !== at) m.road = { to: at, points: pathTo(m.at, at) };
    if (m.road.points.length && walk(m, m.road.points[0], dt)) m.road.points.shift();
    if (!m.road.points.length) { m.road = null; return true; }
    return false;
  }
  function mendWorks(m, dt) {
    if (m.job && (m.jobT += dt) > 40) { m.shun = m.job.t; m.job = null; } // one it cannot get to is let be
    const job = line?.mendable?.(m.at, m.shun ? [m.shun] : [], null);
    if (!job || waves?.hour === 'night') { m.job = null; return false; }
    if (m.job?.t !== job.t) { m.job = job; m.jobT = 0; }
    if (!stroll(m, job.at, job.r + HANDS, dt)) return true;
    m.jobT = 0; m.yaw = Math.atan2(job.at[0] - m.at[0], job.at[2] - m.at[2]);
    if (line.mendBy(job.t, dt * (waves?.pace ?? 1), 'home:' + m.q.id)) m.job = null;
    return true;
  }
  const homeOf = (id) => plots.find((p) => p.id === book.who[id]);
  const lodger = (p) => H.people.find((q) => book.who[q.id] === p.id);
  const empty = () => plots.find((p) => book.built[p.id] && !lodger(p));
  // Which side of the camp they stand on, and which way a newcomer comes from, as the map has it.
  const heart = level.line?.guard?.at || [level.spawn[0], level.spawn[2]];
  const side = (p) => dirWord([heart[0], 0, heart[1]], [p[0], 0, p[1]]);
  const row = side([0, 1].map((k) => plots.reduce((n, p) => n + p.at[k], 0) / Math.max(1, plots.length)));
  /** Who has no home yet: a house is worth mending for them. */
  const coming = () => H.people.find((q) => !homeOf(q.id));
  const people = [];
  const settle = (q, at) => { const p = homeOf(q.id), spot = out(p, q.spot);
    people.push({ q, p, spot, door: out(p, [0, 1.7]), at: at || [...spot], yaw: p.yaw || 0, speed: 0, inside: false, near: false }); };
  for (const q of H.people) if (homeOf(q.id)) settle(q);
  const raid = () => waves?.hour === 'night' && !waves.quiet;
  const grown = (q) => (q.grows || []).slice(0, Math.min(q.grows?.length || 0, book.grown[q.id] || 0));
  const smith = H.people.find((q) => q.trade === 'forge');
  const forge = smith ? createForge({ plan: H.forge, world, kept: book.forge,
    known: (id) => !!line?.placements().some((t) => t.base.id === id),
    shop: () => ({ top: smith.top, ...Object.assign({}, ...grown(smith).map(({ bellows, anvil, top }) => ({ ...(bellows ? { bellows } : {}), ...(anvil ? { anvil } : {}), ...(top ? { top } : {}) }))) }) }) : null;
  const day = state.stats.calendar ?? state.stats.cycle ?? 0, does = (t) => H.people.find((q) => q.trade === t);
  const brew = does('brew') ? createBrew({ plan: H.brew, world, book: book.brew, day }) : null;
  // The fire as it burns: 0..1, or null before the line is there.
  const fire = () => { const g = line?.heart; return g ? Math.max(0, g.hp / g.hpMax) : null; };
  const wager = does('wager') ? createWager({ plan: H.wager, world, book: book.wager, day, fire, fell: () => !!state.stats.falls }) : null;
  const flat = (at) => Math.hypot(at[0] - hero.feet[0], at[2] - hero.feet[2]);
  /** From the hero to a plot's wall. */
  const toPlot = (p) => {
    const [w, , d] = p.box?.size || [3, 2, 3], c = Math.cos(p.yaw || 0), s = Math.sin(p.yaw || 0), dx = hero.feet[0] - p.at[0], dz = hero.feet[2] - p.at[2];
    return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - w / 2), Math.max(0, Math.abs(dx * s + dz * c) - d / 2));
  };
  function near() {
    let best = null, d0 = T.reach;
    if (Math.abs(hero.feet[1] - plots[0].at[1]) > 6) return null;
    for (const m of people) if (!m.inside && !m.coming) { const d = flat(m.at) - .3; if (d < d0) { d0 = d; best = { m, p: m.p, d, at: m.at, h: 2.4 }; } }
    // The bench of whoever is out mending is as good as whoever stands at it.
    if (!best) for (const m of people) if (!m.coming && !m.inside) { const d = flat(m.spot) - .3; if (d < d0) { d0 = d; best = { m, p: m.p, d, at: m.spot, h: 2.4 }; } }
    if (!best) for (const p of plots) { const d = toPlot(p); if (d < Math.min(d0, 1.6)) { d0 = d; best = { p, d, m: people.find((m) => m.p === p), at: out(p, [0, 1.6]), h: 1.6 }; } }
    return best;
  }
  const wants = (q) => bag.def(q.wants.item).name + ' ' + bag.count(q.wants.item) + '/' + q.wants.n;
  const short = (c) => (state.wallet.gold < c.gold ? '还差 ' + (c.gold - state.wallet.gold) + ' 金' : bag.count(c.item || H.cost.item) < c.n ? bag.def(c.item || H.cost.item).name + '不够' : null);
  const pay = (c, id) => { state.wallet.gold -= c.gold; bag.take(c.item || H.cost.item, c.n); world.emit('spent', { gold: c.gold, on: id, use: 'build' }); };
  const price = (c) => c.gold + ' 金 · ' + bag.def(c.item || H.cost.item).name + ' ×' + c.n;
  // Whose trade a press asks for: whoever stands there, or whoever lives in the house, out mending or not.
  const trader = (n) => n?.m && !n.m.coming ? n.m.q : null;
  function mend(id) {
    const p = plots.find((q) => q.id === id), why = !p || book.built[id] ? '已经修好了' : raid() ? '打完这一夜再修' : short(H.cost);
    if (why) { tell(why, 'poor'); return false; }
    pay(H.cost, id); book.built[id] = true;
    const q = coming();
    events.push({ type: 'put', id, at: [...p.at], text: '房子修好了' + (q ? ' · ' + (bag.count(q.wants.item) >= q.wants.n ? q.name + '听说了，正往这边来' : q.name + '看见你带着' + wants(q) + '就会来') : '') });
    return true;
  }
  function grow(id) {
    const q = H.people.find((x) => x.id === id), next = q?.grows?.[book.grown[id] || 0], why = !next || !homeOf(id) ? '已经扩建完了' : short(next);
    if (why) return why;
    pay(next, id); book.grown[id] = (book.grown[id] || 0) + 1;
    return null;
  }
  function walk(m, to, dt) {
    const dx = to[0] - m.at[0], dz = to[2] - m.at[2], d = Math.hypot(dx, dz);
    if (d < .08) { m.speed = 0; return true; }
    const s = Math.min(d, T.walk * dt);
    m.at = [m.at[0] + dx / d * s, 0, m.at[2] + dz / d * s]; m.at[1] = ground(m.at[0], m.at[2]);
    m.yaw = Math.atan2(dx, dz); m.speed = T.walk;
    return false;
  }
  return {
    events, forge, brew, wager, fire, tame: does('tame') ? H.tame : null, mend, grow,
    get raid() { return raid(); },
    /** For the pages: who does this trade, and what is in the purse. */
    who: (trade) => does(trade)?.name || '', purse: () => state.wallet.gold,
    get plots() { return plots.map((p) => ({ id: p.id, at: p.at, built: !!book.built[p.id], who: lodger(p)?.id || null })); },
    /** For the smithy's page: how far it is built and what is next. */
    shopName: (id) => level.line?.camp?.builds.find((b) => b.id === id)?.name || id,
    get smithy() { return smith && { name: smith.name, lv: book.grown[smith.id] || 0, next: smith.grows?.[book.grown[smith.id] || 0] || null, short, price }; },
    /** Whose trade was asked for, once. */
    visit() { const id = wanted; wanted = null; return id; },
    /** One line for the camp's page (estate.js): how the houses stand, or null. */
    get news() {
      const q = coming();
      return !q ? null : empty() ? row + '的房子空着 · ' + q.name + '看见你带着' + wants(q) + '就搬来' : row + '有几间旧屋，修好一间，' + q.name + '会来住 · ' + price(H.cost);
    },
    join(mods) { waves = mods.find((m) => m.id === 'waves'); line = mods.find((m) => m.id === 'line'); },
    /** Who lives here, for the morning after (dawn.js): each where they stood the day before. */
    get folk() { return people; },
    carry(before) {
      for (const m of people) {
        const o = before?.folk.find((x) => x.q.id === m.q.id);
        if (o) Object.assign(m, { at: [...o.at], yaw: o.yaw, inside: o.inside });
      }
    },
    step(dt, intent = {}) {
      events.length = 0;
      const told = wager?.watch({ on: waves ? waves.hour ? raid() : waves.readout().wave > 0 && !waves.held : false, held: !!waves?.held && waves?.hour !== 'night', lost: !!line?.lost });
      if (told) tell(told.won ? `押中了：火最低 ${Math.round(told.low * 100)}%，赢 ${told.gold} 金` : `没押中：火掉到了 ${Math.round(told.at * 100)}% 以下，${told.stake} 金归货郎`, told.won ? 'gift' : 'poor');
      const calm = !raid(), q = coming();
      if (q && calm && empty() && bag.count(q.wants.item) >= q.wants.n) {
        wait += dt;
        if (wait > T.wait) {
          wait = 0; book.who[q.id] = empty().id;
          settle(q, [q.road[0], ground(...q.road), q.road[1]]); people.at(-1).coming = true;
          const m = people.at(-1); m.way = out(m.p, [0, 3.2]); // up the road to the house first, then round to the bench
          tell(q.name + '从' + side(q.road) + '来了');
        }
      } else wait = 0;
      for (const m of people) {
        m.near = !m.inside && flat(m.at) < 3.6;
        if (!calm && !m.inside) { m.coming = false; m.way = null; m.job = null; m.doing = 'shelter'; if (Math.hypot(m.at[0] - m.door[0], m.at[2] - m.door[2]) > 6 ? stroll(m, m.door, .3, dt) : walk(m, m.door, dt)) m.inside = true; } // in with the door shut
        else if (calm) {
          if (m.inside) { m.inside = false; m.at = [...m.door]; }
          if (m.way) { if (stroll(m, m.way, .3, dt)) m.way = null; else continue; }
          const doing = m.coming ? 'work' : firstOf(chores(m.q), (id) => id === 'serve' ? m.near || m.job == null && toPlot(m.p) < T.reach : id === 'mend' ? mendWorks(m, dt) : id === 'work');
          m.doing = doing;
          if (doing !== 'mend') m.job = null;
          if (doing === 'mend') continue;
          const away = Math.hypot(m.at[0] - m.spot[0], m.at[2] - m.spot[2]) > 2.6;
          if (doing === 'serve' && away && flat(m.at) < 2.4 && flat(m.spot) > T.reach) { // caught on the way: stops for the talk
            m.speed = 0; m.road = null; m.yaw = Math.atan2(hero.feet[0] - m.at[0], hero.feet[2] - m.at[2]); continue;
          }
          if (away && !m.coming ? stroll(m, m.spot, .3, dt) : walk(m, m.spot, dt)) {
            if (m.coming) { m.coming = false; tell(m.q.name + '住下了 · ' + m.q.say); }
            const want = m.near ? Math.atan2(hero.feet[0] - m.at[0], hero.feet[2] - m.at[2]) : (m.p.yaw || 0) + Math.PI;
            m.yaw += Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw)) * Math.min(1, dt * 7);
          }
        }
      }
      if (open && toPlot(open) > T.reach + 1) open = null;
      if (!intent.talkPressed || open) return;
      const n = near();
      if (!n) return;
      if (TRADES[trader(n)?.trade]) { if (!raid()) wanted = trader(n).trade; else tell('夜里关着门，打完再来'); }
      else if (!book.built[n.p.id]) open = n.p;
      else tell(coming() ? coming().name + '看见你带着' + wants(coming()) + '就会搬来' : '空屋');
    },
    reach() { return open ? 0 : near()?.d ?? Infinity; },
    act() {
      const n = near();
      return !n ? null : trader(n) ? TRADES[trader(n).trade] || '说话' : book.built[n.p.id] ? '看看' : '修房子';
    },
    spot() { const n = near(); return n && { at: n.at, h: n.h, ...(n.m && !n.m.coming ? { name: n.m.q.name } : {}) }; },
    choice() {
      if (!open) return null;
      const q = coming(), why = short(H.cost);
      return { title: H.name, about: '有人住的房子不怕敌人，也不占布防的地方', options: [
        { name: '修成能住的房子　' + price(H.cost), text: why || (q ? q.name + '会来住 · ' + (q.about || '') + ' · 等你背包里有' + bag.def(q.wants.item).name + ' ' + q.wants.n + ' 颗（现有 ' + bag.count(q.wants.item) + '）' : '先空着，等下一位住客'), short: !!why },
      ], skip: '先不修' };
    },
    choose(i) { const p = open; open = null; if (p && i === 0) mend(p.id); },
    cancel() { open = null; },
    shapes() {
      const list = [], late = waves && waves.hour !== 'day';
      const parts = (id, p, parts) => list.push({ id, type: 'parts', at: p.at, yaw: p.yaw || 0, parts, hp: 1, hpMax: 1 });
      for (const p of plots) {
        const q = lodger(p), built = book.built[p.id];
        parts(p.id + (built ? ':house' : ':ruin'), p, built ? H.house : H.ruin);
        if (built && late && q) parts(p.id + ':lit', p, H.lit || []);
        if (q?.parts) parts(p.id + ':' + q.id, p, q.parts);
        if (q) grown(q).forEach((g, i) => { if (g.parts) parts(p.id + ':' + q.id + i, p, g.parts); });
      }
      for (const m of people) if (!m.inside) list.push({ id: 'home:' + m.q.id, type: 'person', at: m.at, yaw: m.yaw, attire: m.q.attire, name: m.q.name,
        talking: false, reply: null, focused: false, doing: m.speed ? 'walk' : m.doing === 'mend' ? 'work' : m.near ? 'stand' : 'work', speed: m.speed, carry: !!m.coming });
      return list;
    },
    text() { return ''; },
    /** The bet, while the fire is what it is about: one word, and it changes as the fire does. */
    chips() { const b = wager?.bet; return b && raid() ? [{ id: 'wager', text: `押火线 ${Math.round(b.at * 100)}% · 最低 ${Math.round(b.low * 100)}%`, tone: b.low < b.at + .08 && b.low < 1 ? 'alert' : 'good' }] : []; },
    readout() { return { built: Object.keys(book.built).length, people: people.map((m) => ({ id: m.q.id, home: m.p.id, inside: m.inside, coming: !!m.coming, doing: m.doing || null, at: [...m.at] })) }; },
    reset() { open = null; wanted = null; },
  };
}

export const MOD = {
  id: 'homes', name: '住家和手艺人',
  hang: { loop: 'long', moves: ['gold', 'goods'], choice: '钱和琥珀晶拿去添防御，还是修房子请手艺人、把武器打上去', cost: '打铁会失手，料没了，高的品质还会掉一阶', answer: '看准亮区再落锤，铺子扩建了更稳' },
  part: { group: 'world', stage: 'look', about: '修好旧屋，有手艺人来住：铁匠按时机打铁，升武器品质、改词条。房子不会被打，也不占布防的地方' },
  off: (spec) => { const { homes, ...rest } = spec; const ids = new Set((homes?.plots || []).map((p) => p.id)); return { ...rest, pieces: (spec.pieces || []).filter((p) => !ids.has(p.id)) }; },
  uses: (level) => !!level.homes,
  create: (ctx) => createHomes(ctx),
};
