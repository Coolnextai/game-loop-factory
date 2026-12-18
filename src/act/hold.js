// Can a defence hold (plan SB.5, merged from SB.4; docs/28 §4.3): a night played for real, headless — the things put
// where a plan says, when it says (later if the gold is not there yet), the foes coming as the waves say, the hero
// standing off or fighting by the kept thing — and the answer: held, or lost, and in which wave. The solver
// (unlock.js) says a game can be gone through if each wave is held; this says whether a defence does hold it.
// Any game with a line to hold and waves (mods/line.js, mods/waves.js), not one game's: the kept thing, the places to
// put things and the waves are read from the level.
//
//   proveHold(R, spec, { phase?, at?, meta?, plan: [{ t?, what, at?: [x, y, z] | post?: id }], fight?, secs? })
//     -> { held, lost, wave, of, guard, put, t, said, meta }
//   meta: what the run starts with (a later round: world.js nextRun); the answer's meta is what it ended with
//   plan: what to put; at: open ground (the line must be free) or post: a post's id; t: not before (s)
//   fight: the hero fights what comes close to the kept thing (else he stands where he is and only things put hold it)
import { makeScene, run } from './sim.js';
import { activeFoe } from './react.js';
import { nextRun } from './world.js';
import { buyNode, nextMapOf } from './mods/grow.js';

export const HOLD = { near: 9, reach: 1.8, home: 1.5, step: 1, secs: 600 };

/** A player that puts things down by a plan and, if fight, stands by the kept thing and fights what comes close. */
export function defender(sc, plan = [], { fight = false } = {}) {
  const L = sc.mods.find((m) => m.id === 'line');
  const g = sc.level.line?.guard?.at || [0, 0];
  const todo = plan.map((p) => ({ ...p })); let i = 0;
  return (t) => {
    while (i < todo.length && (todo[i].t || 0) <= t) {
      const p = todo[i];
      const ok = p.post ? L.build(p.post, p.what) : L.buildAt(p.at, p.what);
      if (!ok) { if (/还差/.test(L.events.at(-1)?.text || '')) break; p.skipped = L.events.at(-1)?.text || '摆不下'; } // short of gold: later; else said, skipped
      i++;
    }
    if (!fight) return {};
    const H = sc.ch.feet;
    const near = sc.cb.foes.filter((f) => activeFoe(f) && !f.pet).map((f) => [f, Math.hypot(f.ch.feet[0] - H[0], f.ch.feet[2] - H[2])]).sort((a, b) => a[1] - b[1])[0];
    if (near && near[1] < HOLD.near) {
      const f = near[0]; const d = [f.ch.feet[0] - H[0], f.ch.feet[2] - H[2]]; const l = Math.hypot(...d) || 1;
      return { move: near[1] > HOLD.reach ? [d[0] / l, d[1] / l] : [0, 0], attack: Math.floor(t * 4) % 2 === 0, camYaw: Math.atan2(d[0], d[1]) };
    }
    // back by the kept thing, where the ways in end (the mean of the lanes' last points; else the kept thing)
    const ends = (sc.level.line?.lanes || []).map((l) => l.path?.at(-1)).filter(Boolean);
    const stand = ends.length ? [0, 1].map((k) => ends.reduce((n, e) => n + e[k], 0) / ends.length) : g;
    const home = [stand[0] - H[0], stand[1] - H[2]]; const hl = Math.hypot(...home);
    return { move: hl > HOLD.home ? [home[0] / hl, home[1] / hl] : [0, 0] };
  };
}

/** A night played headless with a defence: held, or lost and in which wave (see the top). */
export function proveHold(R, spec, { phase, at, meta, plan = [], fight = false, secs = HOLD.secs } = {}) {
  const sc = makeScene(R, spec, { combat: true, ...(phase ? { phase } : {}), ...(at ? { at } : {}), ...(meta ? { meta } : {}) });
  try { return fightWave(sc, plan, fight, secs); }
  finally { release(sc); }
}

function release(sc) {
  try { sc.cb.nav.dispose(); }
  finally { sc.phys.world.free(); }
}

function fightWave(sc, plan, fight, secs) {
  const L = sc.mods.find((m) => m.id === 'line'); const W = sc.mods.find((m) => m.id === 'waves');
  if (!L || !W) throw new Error('要有守的东西（line）和波次（waves）才能证明守不守得住');
  const input = defender(sc, plan, { fight });
  if (W.waitingForCall?.()) W.call();
  const said = [];
  let t = 0; let lost = false;
  for (; t < secs; t += HOLD.step) {
    const tr = run(sc, HOLD.step, (s) => input(t + s));
    for (const s of tr) for (const e of s.mods || []) if (e.text && (e.type === 'held' || e.type === 'wave' || e.type === 'waves-start' || e.type === 'boss-come')) said.push(e.text);
    if (L.readout().lost || L.next?.()) { lost = true; break; }
    if (W.readout().held) break;
  }
  const r = W.readout();
  return { held: !!r.held, lost, wave: r.wave, of: r.of, guard: L.readout().guard.hp, put: L.readout().put.length, t, said, meta: sc.world.meta() };
}

// Night after night (plan SB.5b, docs/29 §2.6): a gameplay's growth played for real, headless — each night held as
// above, then the next from world.js nextRun (harder; on another map when the level's grow.next says), the tree's
// points spent before it, the gold spent through the night by a way of playing (a strategy). Each night says how
// strong the foes came (their blood, how hard they hit, what they resist), how strong our side stood (what was put,
// as damage a second, and the hero), and the gold that came in and went out: the curves the growth is judged by.
//
//   proveNights(R, spec, { levels?: { name: spec }, nights?, strategy, secs?, tries? }) -> [{ night, map, held, tries,
//     enemy, ours, hero: { lv, dmgMul, hpMax, power }, gold: { start, in, out, spent, left }, points, tree, put, and, lost: wave, left:
//     what was still standing by kind }]
//   strategy: { name, plan(spec) -> [{ t?, what, at? | post? }], tree: [node ids, first first], fight? (default true), spend(ctx) each second }
//     spend's ctx: { sc, line, grow, gold(), t, night, spec }: upgrade, buy boons, call waves; the gold it spends is counted
//   tries: a night lost is played again from its start (as the game does), so many times at most
export const NIGHT = { flies: 1.3, hidden: 1.3, plated: 1, slows: 0.5, reveals: 0.3 };

/** How strong the foes of a night come: each one's blood × how hard it hits × what it resists (NIGHT). */
export function enemyStrength(foes) {
  return Math.round(foes.reduce((n, f) => n + f.hpMax * (f.dmgMul || 1) * (f.def.flies ? NIGHT.flies : 1) * (f.def.hidden ? NIGHT.hidden : 1) * (1 + (f.def.plate || 0) * NIGHT.plated), 0));
}

/** How strong the things put stand: damage a second (a shot's dmg over its every, fire's dps), slowing and lighting a little. */
export function putStrength(things) {
  let n = 0;
  for (const t of things) {
    const D = t.def;
    if (D.shoots) n += (D.shoots.dmg / (D.shoots.every || 1)) * (D.shoots.pierce ? 1.3 : 1);
    if (D.fire) n += D.fire.dps;
    if (D.slows) n += NIGHT.slows;
    if (D.reveals) n += NIGHT.reveals;
  }
  return Math.round(n * 10) / 10;
}

function playNight(R, spec, meta, strategy, night, secs) {
  // A failed try must not donate items or upgrades to the next try through a shared bag.
  const sc = makeScene(R, spec, { combat: true, ...(meta ? { meta: structuredClone(meta) } : {}) });
  try { return fightNight(sc, spec, strategy, night, secs); }
  finally { release(sc); }
}

function fightNight(sc, spec, strategy, night, secs) {
  const L = sc.mods.find((m) => m.id === 'line'); const W = sc.mods.find((m) => m.id === 'waves'); const G = sc.mods.find((m) => m.id === 'grow');
  const purse = () => sc.world.state.wallet.gold;
  const enemy = enemyStrength(sc.cb.foes.filter((f) => String(f.wake || '').startsWith('wave-')));
  const fight = defender(sc, [], { fight: strategy.fight ?? true });
  // A call and a purchase can happen in the same second. The net wallet change hides both.
  const spent = { build: 0, upgrade: 0, hero: 0 };
  const gold = { start: purse(), in: 0, out: 0, spent, early: 0, combo: 0, streak: 0 };
  sc.world.on('earned', (e) => {
    const n = e.gold ?? e.n ?? 0; gold.in += n;
    if (['early', 'combo', 'streak'].includes(e.by)) gold[e.by] += n;
  });
  sc.world.on('held', (e) => { gold.in += e.gold || 0; });
  sc.world.on('spent', ({ gold: n = 0, use = 'other' }) => {
    gold.out += n;
    spent[use] = (spent[use] || 0) + n;
  });
  const partners = sc.mods.find((m) => m.id === 'pets');
  strategy.prepare?.({ sc, line: L, waves: W, grow: G, gold: purse, night, spec, partners });
  // A station can be occupied during preparation. Plan from the actual outcome.
  const todo = (strategy.plan?.(spec, { partners, line: L }) || []).map((p) => ({ ...p })); let i = 0;
  if (W.waitingForCall?.()) W.call();
  let t = 0; let lost = false; let ours = 0;
  for (; t < secs; t += HOLD.step) {
    while (i < todo.length && (todo[i].t || 0) <= t) {
      const p = todo[i];
      const built = p.post ? L.build(p.post, p.what) : L.buildAt(p.at, p.what);
      if (!built && /还差/.test(L.events.at(-1)?.text || '')) break; // short of gold: later
      i++;
    }
    strategy.spend?.({ sc, line: L, grow: G, waves: W, gold: purse, t, night, spec, partners, planned: i >= todo.length });
    run(sc, HOLD.step, (s) => fight(t + s));
    const troops = partners?.readout().roster || [];
    const power = troops.reduce((sum, p) => sum + (p.rest ? 0 : p.dmg / p.every), 0);
    ours = Math.max(ours, Math.round((putStrength([...L.placer.things.values()]) + power) * 10) / 10);
    if (L.readout().lost) { lost = true; break; }
    if (W.readout().held) break;
  }
  const H = sc.cb.hero; const g = G?.readout();
  const timedOut = !lost && !W.held;
  const left = {}; const remaining = [];
  if (!W.held) for (const f of sc.cb.foes) if (activeFoe(f) && String(f.wake || '').startsWith('wave-')) {
    left[f.def.name] = (left[f.def.name] || 0) + 1;
    if (timedOut) remaining.push({ id: f.id, lane: f.lane?.id, waypoint: f.li, at: f.ch.feet.map((v) => +v.toFixed(2)) });
  }
  return { held: !!W.readout().held, lost, t, enemy, ours, left, wave: W.readout().wave, put: L.readout().put.length,
    guard: L.readout().guard.hp, ...(partners ? { pets: partners.readout() } : {}), ...(timedOut ? { remaining } : {}),
    hero: { hp: Math.round(H.hp), lv: g?.lv || 1, dmgMul: Math.round((H.dmgMul || 1) * 100) / 100, hpMax: H.hpMax, power: Math.round((H.dmgMul || 1) * H.hpMax * 10) / 10 },
    // The line already restored the opening wallet for a retry. Keep real expenditure and
    // the balance before the reset separate from what the next attempt starts with.
    gold: { ...gold, left: lost ? L.next().gold : purse(), ...(lost ? { retry: purse() } : {}) }, meta: sc.world.meta() };
}

/** Night after night with a way of playing (see above): a row a night, until one is lost tries times running. */
export function proveNights(R, spec, { levels = {}, nights = 10, strategy = {}, secs = 480, tries = 2, onNight } = {}) {
  const rows = []; let meta = null; let at = spec;
  for (let n = 1; n <= nights; n++) {
    if (meta && at.grow?.tree) { meta = structuredClone(meta); for (const id of strategy.tree || []) buyNode(at.grow, meta.stats, id); }
    let r = null; let k = 0;
    while (k < tries) { k++; r = playNight(R, at, meta, strategy, n, secs); if (r.held) break; }
    rows.push({ night: n, map: at.name, held: r.held, tries: k, ...(r.held ? {} : { wave: r.wave, left: r.left }), enemy: r.enemy, ours: r.ours, hero: r.hero, gold: r.gold, put: r.put, points: r.meta.stats?.points || 0, tree: [...(r.meta.stats?.tree || [])],
      guard: r.guard, ...(r.pets ? { pets: r.pets } : {}), ...(r.remaining ? { timedOut: true, remaining: r.remaining } : {}) });
    onNight?.(rows.at(-1));
    if (!r.held) break;
    const map = nextMapOf(at.grow, n);
    const to = map ? levels[map.to] : null;
    if (map && !to) throw new Error(`第 ${n} 夜后换到 ${map.to}，可没给这一关`);
    meta = nextRun(r.meta, at, { to }).meta;
    if (to) at = to;
  }
  return rows;
}
