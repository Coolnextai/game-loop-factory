// Gameplay: the town grows with what the hero brings back (样板关 SP.12, docs/22; P9 P10). A plot is a
// spot with a price: paid for, a flag is set, and what the level shows on that flag stands there from
// then on (a smithy, a watchtower, a bigger tavern: pieces with show: { flag }; a shop's stock with show
// sells more). The page loads again so it is there (next()).
//   { kind: 'invest', id, at, yaw?, name, cost, flag, text?, when?, lockedText? }
//        F in reach: pays cost gold and sets flag; when: not yet offered until it holds
import { test as holds, envOf } from '../rules.js';

export const TOWN = { reach: 2.4, post: [0.3, 1.6, 0.3] };
const hyp = (x, z) => Math.sqrt(x * x + z * z);

export function createTown({ phys, level, hero, combat = null, world }) {
  const plots = level.spots.filter((s) => s.kind === 'invest');
  for (const p of plots) {
    if (!(p.cost > 0) || !p.flag || !p.name) throw new Error(`invest ${p.id}: needs name, cost and flag`);
    phys.addBox({ tag: 'sign', id: p.id, nohook: true }, [p.at[0], p.at[1] + TOWN.post[1] / 2, p.at[2]], TOWN.post.map((v) => v / 2), p.yaw || 0);
  }
  const env = envOf({ world, combat });
  const events = [];
  let next = null;
  const near = () => {
    let best = null; let d0 = TOWN.reach;
    for (const p of plots) { const d = hyp(p.at[0] - hero.feet[0], p.at[2] - hero.feet[2]); if (d < d0 && Math.abs(p.at[1] - hero.feet[1]) < 3) { d0 = d; best = p; } }
    return best;
  };
  const api = {
    step(dt, intent) {
      events.length = 0;
      if (next || !intent.talkPressed) return;
      invest(near());
    },
    /** The plots, to be pointed at from above (modes.js). */
    targets() { return next ? [] : plots.map((p) => ({ id: p.id, at: p.at, name: p.name, word: world.state.flags[p.flag] ? '建好了' : `出钱 ${p.cost} 金` })); },
    /** Pointed at from above: what F at it does. */
    point(id) { if (!next) invest(plots.find((p) => p.id === id)); },
  };
  // F at a plot, or a plot pointed at from above: pays and builds, or says why not
  function invest(p) {
    if (!p) return;
    const st = world.state;
    if (st.flags[p.flag]) { events.push({ type: 'built', id: p.id, text: `${p.name}已经建好了` }); return; }
    if (p.when && !holds(p.when, env)) { events.push({ type: 'plotLocked', id: p.id, text: p.lockedText || '还不能建' }); return; }
    if (st.wallet.gold < p.cost) { events.push({ type: 'poor', id: p.id, text: `${p.name}要 ${p.cost} 金，还差 ${p.cost - st.wallet.gold} 金` }); return; }
    st.wallet.gold -= p.cost; st.flags[p.flag] = true;
    world.emit('invested', { id: p.id, flag: p.flag, gold: p.cost });
    next = { why: 'built', say: p.text || `花了 ${p.cost} 金，${p.name}建好了` };
  }
  return {
    events,
    step: api.step, targets: api.targets, point: api.point,
    reach() { const p = near(); return p ? hyp(p.at[0] - hero.feet[0], p.at[2] - hero.feet[2]) : Infinity; },
    act() { const p = near(); return p && world.state.flags[p.flag] ? '看看' : '出钱'; },
    spot() { const p = near(); return p ? { at: p.at, h: 2 } : null; },
    next() { return next; },
    reset() {},
    shapes() { return plots.map((p) => ({ id: p.id, type: 'plot', at: p.at, yaw: p.yaw, built: !!world.state.flags[p.flag] })); },
    readout() { return { plots: plots.map((p) => ({ id: p.id, built: !!world.state.flags[p.flag] })) }; },
  };
}

export const MOD = { id: 'town', name: '镇子',
  point: { kinds: ['invest'] }, // from above (modes.js): its plots are pointed at
  // where it hangs on a game's skeleton (design.js HANG, SC.14): which loop, which line, which sorts of resource it moves, the moment's verbs
  hang: { loop: 'long', line: 'town', moves: ['gold', 'flags'], choice: '钱投哪间铺子', cost: '投出去的钱就不能买别的' },
  // the part it is in a game (parts.js, SU.18): which group, where it is looked at, and, off, the game without it
  part: { group: 'play', stage: 'try', about: '花钱投资镇上的铺子，镇子和货架跟着变', show: { keys: ['use'], start: { gold: 500 } } },
  off: (spec) => ({ ...spec, pieces: (spec.pieces || []).filter((p) => p.kind !== 'invest') }), uses: (level) => level.spots.some((s) => s.kind === 'invest'), create: (ctx) => createTown(ctx) };
