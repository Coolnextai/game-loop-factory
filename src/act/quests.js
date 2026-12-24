// Bounties (docs/21 3.7; plan W2.10; A2, A8, A10): what the hero is asked to do, taken at a board
// or from a person, followed on the bus, turned in for a reward. A bounty is data:
//   { id, name, text?, goal: condition (rules.js), reward: [effects], where?, phase?, way? }
// where (a spot's or foe's id, or [x, z]) and phase ('day' | 'night'): where and when it is done, for the map
// and the way (guide.js). when (a condition, 样板关 SP.16): it is offered only once that holds (the keeper's next
// job after the first is done); until then it is not shown, and lockedText says why if asked
// Three kinds of goal, all plain conditions:
//   felling   { count: "foe-down:archer", n: 3 }
//   bringing  { has: "pelt", n: 3 }               (turned in, those things are handed over)
//   reaching  { count: "checkpoint:<id>", n: 1 } (or "goal", "chest:<id>": what the bus counts there)
// States: offered → active (taken) → ready (goal met) → done (turned in, reward given). A count only
// counts what happens after the bounty is taken: each active bounty keeps its own counts from the bus.
// A ready one goes back to active if its goal stops holding (the pelts sold). The bounties and their
// state are kept between runs (meta: state.quests); R does not clear them.
// auto: nobody gives it and nobody is brought it: it is on from the start, and pays out where the hero stands (a set's
// pieces, set: the set's id). It keeps its count from day to day (world.js nextRun). quest-step { id, n, of }: one more
// Events on the bus: quest { id, state } at every change.
import { test, apply, checkCond, checkEffects } from './rules.js';

// The part it is in a game (parts.js, SU.18): the bounties (taken from a person or at a board).
export const PART = { id: 'bounties', name: '悬赏', group: 'play', pick: 'always', in: (spec) => !!spec.quests?.length, stage: null, components: ['quest'], about: '谁发、要做什么、给什么；整局玩的时候看' };

// What of a bounty a game can set (the studio, SU.12; config.js): the game's own list, camp.quests. A bounty
// that asks to bring n of a thing takes n when it is turned in: the two go together.
const earnOf = (q) => (q.reward || []).find((r) => r.earn != null);
export const CONFIG = {
  id: 'quest', name: '悬赏', about: '每个悬赏叫什么、要几个、赏多少钱。“带回来几个”的能改数量（交的时候收走同样多）；打倒谁、走到哪的只能改赏金。',
  store: { list: 'quests' },
  note: (e, ctx) => { const g = e.now.goal || {}; return g.has ? `带回 ${ctx.nameOf('item', g.has)}` : g.count?.startsWith('foe-down:') ? `打倒${ctx.nameOf('foe', g.count.slice(9))}` : g.count ? `做到 ${g.count}` : ''; },
  fields: [
    { k: 'name', name: '名字', type: 'text', max: 16, people: true },
    {
      k: 'n', name: '要几个', type: 'number', min: 1, max: 50, step: 1, int: true, about: '“带回来几个”的悬赏要几个，交的时候收走同样多', if: (e) => e.now.goal?.has != null && e.now.goal?.n != null,
      get: (e) => e.now.goal.n,
      set: (e, v) => { const q = e.write(); const take = (q.reward || []).find((r) => r.take && r.take === q.goal.has); q.goal.n = v; if (take) take.n = v; },
    },
    {
      k: 'gold', name: '赏金', type: 'number', min: 0, max: 5000, step: 5, int: true, unit: ' 金', people: true, about: '完成后给的钱',
      get: (e) => earnOf(e.now)?.earn ?? 0,
      set: (e, v) => { const q = e.write(); const r = earnOf(q); if (r) r.earn = v; else (q.reward ||= []).push({ earn: v }); },
    },
  ],
};

/** What is wrong with a level's bounties; ctx: { items, foes } (Sets) for names. */
export function checkQuests(list, ctx = {}) {
  if (!Array.isArray(list)) return ['quests: a list of bounties like [{ id, name, goal, reward }]'];
  const out = []; const seen = new Set();
  for (const q of list) {
    const w = `bounty ${q?.id}`;
    if (!q || typeof q.id !== 'string' || !q.id) { out.push('a bounty needs an id'); continue; }
    if (seen.has(q.id)) out.push(`${w}: two bounties with this id`);
    seen.add(q.id);
    if (typeof q.name !== 'string' || !q.name) out.push(`${w}: needs a name`);
    out.push(...checkCond(q.goal, { items: ctx.items }, `${w}.goal`));
    if (q.way !== undefined && !(Array.isArray(q.way) && q.way.length && q.way.every((x) => typeof x === 'string' && x))) out.push(`${w}.way: the levels on the way to it, in order, like ["harbor-fort"] (guide.js)`);
    if (q.where !== undefined && !(typeof q.where === 'string' || (Array.isArray(q.where) && q.where.length === 2 && q.where.every(Number.isFinite)))) out.push(`${w}.where: a spot's or foe's id, or [x, z] (the map marks it, guide.js)`);
    if (q.phase !== undefined && q.phase !== 'day' && q.phase !== 'night') out.push(`${w}.phase: 'day' or 'night'`);
    if (q.when !== undefined) out.push(...checkCond(q.when, { items: ctx.items }, `${w}.when`));
    out.push(...checkEffects(q.reward || [], { items: ctx.items }, `${w}.reward`));
  }
  return out;
}

// the has-leaves of a goal (top level or under all): handed over when it is turned in
const brought = (c) => (c?.has !== undefined ? [{ take: c.has, n: c.n || 1 }] : c?.all ? c.all.flatMap(brought) : []);
// Some existing games repeat a hand-in as a take in their reward. Consume
// each such pair once. A different ingredient or an additional fee stays.
// Present and apply exactly the same transaction, with the hand-in first.
export function turnInEffects(q) {
  const payment = brought(q.goal);
  const rest = [...(q.reward || [])];
  for (const item of payment) {
    const i = rest.findIndex((r) => r.take === item.take && (r.n || 1) === item.n);
    if (i !== -1) rest.splice(i, 1);
  }
  return [...payment, ...rest];
}
// the first leaf with a number, for the progress shown ("1/3")
const measured = (c) => (c?.count !== undefined || c?.has !== undefined ? c : c?.all ? c.all.map(measured).find(Boolean) : null);

export function createQuests({ list = [], world }) {
  const defs = new Map(list.map((q) => [q.id, q]));
  const st = () => world.state.quests;
  const of = (id) => st()[id] || { state: 'offered' };
  const env = (q) => ({ state: { ...world.state, counts: of(q.id).counts || {} }, bag: world.bag });
  const autos = list.filter((q) => q.auto), steps = [];
  const turnInWith = (d) => (apply(d.reward || [], { state: world.state, bag: world.bag, emit: world.emit, heal: world.heal }) ? '' : 'full');
  const set = (id, fields) => { st()[id] = { ...of(id), ...fields }; world.emit('quest', { id, state: st()[id].state }); };

  // every event on the bus counts for each active bounty, under the same names the world counts
  world.on('*', (e) => {
    if (e.type === 'quest') return;
    for (const [id, q] of Object.entries(st())) {
      if (q.state !== 'active' && q.state !== 'ready') continue;
      const c = q.counts || (q.counts = {}), d = defs.get(id);
      for (const [name, n] of world.countsOf(e)) {
        if (d?.auto && name !== d.goal.count) continue; // kept for days: only its own
        c[name] = (c[name] || 0) + n;
        if (d?.auto && c[name] < d.goal.n) steps.push({ id, n: c[name], of: d.goal.n });
      }
    }
  });

  /** Moves bounties between active and ready as their goals hold or stop holding (after each step). */
  function step() {
    for (const d of autos) if (of(d.id).state === 'offered' && open(d.id)) st()[d.id] = { state: 'active', counts: {} };
    // two pieces can count the same deed: say only the one nearer to done
    const said = new Map();
    for (const e of steps.splice(0)) { const k = defs.get(e.id).goal.count, was = said.get(k); if (!was || was.id === e.id || e.of - e.n < was.of - was.n) said.set(k, e); }
    for (const e of said.values()) world.emit('quest-step', e);
    for (const [id, q] of Object.entries(st())) {
      const d = defs.get(id); if (!d) continue;
      const met = test(d.goal, env(d));
      if (d.auto) { if (met && q.state !== 'done' && turnInWith(d) === '') set(id, { state: 'done', counts: {} }); continue; }
      if (q.state === 'active' && met) set(id, { state: 'ready' });
      else if (q.state === 'ready' && !met) set(id, { state: 'active' });
    }
  }
  /** Whether it is offered yet (its when holds), or was taken already. */
  const open = (id) => { const d = defs.get(id); return !!d && (of(id).state !== 'offered' || !d.when || test(d.when, { state: world.state, bag: world.bag })); };
  /** Why it cannot be taken now ('' when it can). */
  const whyNotTake = (id) => (!defs.has(id) ? '没有这个悬赏' : !open(id) ? (defs.get(id).lockedText || '还不能接') : of(id).state === 'offered' ? '' : of(id).state === 'done' ? '已经交过了' : '已经接了');
  /** Why it cannot be turned in now ('' when it can). */
  function whyNotTurnIn(id) {
    const d = defs.get(id); const s = of(id).state;
    if (!d) return '没有这个悬赏';
    if (s === 'offered') return '还没接';
    if (s === 'done') return '已经交过了';
    if (s !== 'ready') return `还没做完：${progress(id)}`;
    return '';
  }
  function take(id) {
    const why = whyNotTake(id); if (why) return why;
    set(id, { state: 'active', counts: {} });
    step();
    return '';
  }
  function turnIn(id) {
    const why = whyNotTurnIn(id); if (why) return why;
    const d = defs.get(id);
    const effects = turnInEffects(d);
    const required = new Map();
    let gold = 0;
    for (const e of effects) {
      if (e.take) required.set(e.take, (required.get(e.take) || 0) + (e.n || 1));
      gold += e.pay || 0;
    }
    for (const [item,n] of required) if (world.bag.count(item) < n) return `还差 ${n-world.bag.count(item)} 件${world.items.get(item)?.name || item}`;
    if (gold > world.state.wallet.gold) return '钱不够，暂时没法交付';
    if (!apply(effects, { state: world.state, bag: world.bag, emit: world.emit, heal: world.heal })) return '背包满了，领不了奖励';
    set(id, { state: 'done' });
    return '';
  }
  /** "1/3" (how far the goal's first counted thing is), or 做完了 / 没做完. */
  function progress(id) {
    const d = defs.get(id); const q = of(id);
    if (q.state === 'done') return '交过了';
    const m = measured(d.goal);
    if (!m || q.state === 'offered') return q.state === 'ready' ? '做完了' : '';
    const need = m.n || 1;
    const have = m.count !== undefined ? (q.counts?.[m.count] || 0) : world.bag.count(m.has);
    return `${Math.min(have, need)}/${need}`;
  }
  const NAMES = { offered: '可接', active: '进行中', ready: '可交', done: '完成' };
  return {
    defs, step, take, turnIn, whyNotTake, whyNotTurnIn, progress, open,
    has: (id) => defs.has(id),
    stateOf: (id) => of(id).state,
    /** For the HUD: one line per taken bounty, while it is not done. */
    lines: () => Object.entries(st()).filter(([id, q]) => defs.has(id) && !defs.get(id).auto && (q.state === 'active' || q.state === 'ready'))
      .map(([id, q]) => `悬赏：<b>${defs.get(id).name}</b> ${progress(id)}${q.state === 'ready' ? ' · 可交' : ''}`),
    /** For the tests: every bounty with its state and progress. */
    readout: () => [...defs.values()].map((d) => ({ id: d.id, name: d.name, state: of(d.id).state, stateName: NAMES[of(d.id).state], progress: progress(d.id), open: open(d.id) })),
  };
}
