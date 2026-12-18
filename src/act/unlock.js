// The unlock graph and its solver (样板关 SP.15; F7a, P14, P20): does a game play through, in order,
// without getting stuck? Two parts:
//
// reachMap(R, level, starts): where the hero can get to on foot and by swimming, from the start points,
// in one level as built (one phase, one set of flags). A flood over a 1 m grid in layers (a floor under
// a roof is its own place): a step to the next cell is allowed when the ground there can be stood on
// (not steeper than the controller slides on), there is room for a crouching body, and it is no higher
// than a jump and a pull up a ledge (RISE; from the water, what a swimmer can grab). Going down is
// always allowed, but not below the level's killY. It walks, jumps, climbs ledges, crouches and swims;
// it does not use the hook (a place that needs the hook to reach is reported as out of reach: the hook
// is the player's bonus, not the only way). It answers near(at): is a spot within reach of somewhere
// the hero can stand.
//
// solveGame(R, levels, { start }): the game's whole chain, played as a list of steps. The state is the
// save's (wallet, bag, flags, bounties, stats, counts); the nodes are the places (level and day or
// night) and the things in them: people and boards that offer bounties, chests, foes, boats (day to
// night and back), gates (to another level), plots to pay for. Each round every place the hero has got
// to is flooded with what is shown now (a piece's show and phase), and every thing within reach whose
// condition holds is done, once; a chest that fills again every night counts as an endless source.
// Until nothing more happens. The answer: the steps in order, and for everything left undone, why:
// "the ledger is in no chest that can be reached", "the gate is out of reach on foot", "the gate wants
// the flag fort-open, which nothing gives". A restart gate (the helm at act 3's end) reached and open is the
// chain's last step: it sets the flag restart:<id>, which a goal can ask for. Foes are taken as beaten (how hard a fight is, is not this
// check's business); shops and loot tables are not counted on (a step that needs them is reported).
import { buildLevel, waterAt } from './level.js';
import { createPhysics } from './physics.js';
import { startMeta } from './world.js';
import { test as holds } from './rules.js';
import { withGame } from './trip.js';
import { gatesOf, checkLinks } from './campaign.js';
import { withParts } from './parts.js';
import { RAID } from './mods/raid.js';
import { CATCH } from './mods/catch.js';
import { PETS } from './crew.js';

export const REACH = {
  cell: 1, // grid step, m
  rise: 1.9, // the most one step can climb: a jump (1.2) and a pull up a ledge
  swimRise: 2.3, // from the water: what a swimmer can grab (controller swimReach)
  slope: 46, // steeper ground slides (controller maxSlope)
  body: [0.3, 1.05], // radius, height of the crouching body that must fit
  swimDepth: 1.2, float: 1.4, // deeper water is swum; feet float this far under its surface
  near: 2.6, nearY: 2.6, // a spot is in reach within this of a place the hero stands
};

/**
 * reachMap over a level whose water has tides (mods/tide.js): flooded at low water and at high water in
 * turn, each from where the other got to, until neither gets further (low water opens ways under the
 * surface, high water lifts the hero to ledges). One map: near() holds where either does.
 */
export function tideReach(R, level, starts, phys) {
  if (!level.waters.some((w) => w.tide)) return reachMap(R, level, starts, { phys });
  const at = (k) => ({ ...level, waters: level.waters.map((w) => (w.tide ? { ...w, max: [w.max[0], w.tide[k], w.max[2]] } : w)) });
  const lv = { low: at('low'), high: at('high') };
  let from = [...starts]; let maps = []; let size = -1;
  for (let i = 0; i < 4; i++) {
    maps = ['low', 'high'].map((k) => reachMap(R, lv[k], from, { phys }));
    const total = maps.reduce((a, m) => a + m.size, 0);
    if (total === size) break;
    size = total;
    from = [...starts];
    for (const m of maps) for (const [kk, ys] of m.nodes) { const [ix, iz] = kk.split(',').map(Number); for (const y of ys) from.push([ix * REACH.cell, y, iz * REACH.cell]); }
  }
  const nodes = new Map();
  for (const m of maps) for (const [kk, ys] of m.nodes) nodes.set(kk, [...(nodes.get(kk) || []), ...ys]);
  return { nodes, near: (p, r, dy) => maps.some((m) => m.near(p, r, dy)), size };
}

/** Where the hero can stand in a built level, flooded from starts ([x, y, z] feet). */
export function reachMap(R, level, starts, { phys = null, ...over } = {}) {
  const N = { ...REACH, ...over };
  const ph = phys || createPhysics(R, level);
  try { return flood(ph, level, starts, N); }
  finally { if (!phys) ph.world.free(); }
}

function flood(ph, level, starts, N) {
  const minN = Math.cos(N.slope * Math.PI / 180);
  const nodes = new Map(); // "ix,iz" -> [feet y...]
  const key = (ix, iz) => `${ix},${iz}`;
  const ixOf = (v) => Math.round(v / N.cell);
  const seen = (ix, iz, y) => (nodes.get(key(ix, iz)) || []).some((h) => Math.abs(h - y) < 0.4);
  const add = (ix, iz, y) => { const k = key(ix, iz); if (!nodes.has(k)) nodes.set(k, []); nodes.get(k).push(y); };
  // the feet height to stand at, probing down from top at (x, z); null: no footing there
  const stand = (x, z, top) => {
    const hit = ph.ray([x, top, z], [0, -1, 0], top - level.killY);
    if (!hit || hit.dist < 0.02) return null;
    const y = hit.point[1];
    if (y < level.killY + 1) return null;
    const ws = waterAt(level, [x, y + 0.01, z]);
    if (ws != null && ws - y > N.swimDepth) return { y: Math.max(y, ws - N.float), swim: true };
    if (hit.normal[1] < minN) return null;
    // room for the body above the ankles (a slope under the feet is not in the way)
    if (ph.bodyBlocked([x, y + 0.35, z], N.body[0], N.body[1] - 0.3)) return null;
    return { y, swim: false };
  };
  const queue = [];
  for (const s of starts) {
    // a start may be written at height 0 on ground that is higher (spawnGround): then from the ground
    const g = level.groundAt?.(s[0], s[2]);
    const f = stand(s[0], s[2], s[1] + 1.5) || (g != null ? stand(s[0], s[2], g + 1.5) : null);
    if (!f) continue;
    const ix = ixOf(s[0]); const iz = ixOf(s[2]);
    if (!seen(ix, iz, f.y)) { add(ix, iz, f.y); queue.push([ix, iz, f.y, f.swim]); }
  }
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (queue.length) {
    const [ix, iz, y, swim] = queue.pop();
    const x = ix * N.cell; const z = iz * N.cell;
    const rise = swim ? N.swimRise : N.rise;
    for (const [dx, dz] of DIRS) {
      // a wall taller than a climb between the two cells stops the step
      const head = [x, y + rise + 0.3, z];
      if (ph.ray(head, [dx, 0, dz], N.cell)) continue;
      const nx = ix + dx; const nz = iz + dz;
      const f = stand(nx * N.cell, nz * N.cell, y + rise + 0.2);
      if (!f || seen(nx, nz, f.y)) continue;
      add(nx, nz, f.y); queue.push([nx, nz, f.y, f.swim]);
    }
  }
  const near = (at, r = N.near, dy = N.nearY) => {
    const k = Math.ceil(r / N.cell);
    const cx = ixOf(at[0]); const cz = ixOf(at[2]);
    for (let a = -k; a <= k; a++) for (let b = -k; b <= k; b++) {
      if (Math.hypot(a, b) * N.cell > r) continue;
      const ys = nodes.get(key(cx + a, cz + b));
      if (ys && ys.some((h) => Math.abs(h - at[1]) <= dy)) return true;
    }
    return false;
  };
  return { nodes, near, size: [...nodes.values()].reduce((a, v) => a + v.length, 0) };
}

const PHASE = { day: '白天', night: '夜里' };

/**
 * The game played through as a chain. levels: { id: spec }; start: the camp's id. goals: conditions
 * (rules.js) and places ({ level }) that must be reached for the game to count as finished (default:
 * every bounty done). Returns { done, steps: [text], stuck: [text], state, places: Set("level|phase") }.
 */
export function solveGame(R, levels, { start, goals = null, rounds = 40 } = {}) {
  const bad = checkLinks(levels);
  const all = { done: !bad.length, steps: [], stuck: bad, unreached: [], places: new Set(), held: new Set(), reachedFoes: new Set(), caught: new Set() };
  if (bad.length) return all;
  // A new map starts a fresh run. Solve its gates with its own start, rather than crediting it with
  // the previous map's wallet, quests or already-held flag. As before, a reachable wave is assumed beaten.
  const todo = [{ id: start, cycle: 0 }];
  const solved = new Set();
  while (todo.length) {
    const { id, cycle } = todo.shift();
    if (solved.has(id)) continue;
    solved.add(id);
    const group = new Set([id]);
    for (const k of group) for (const to of gatesOf(levels[k])) group.add(to);
    const here = Object.fromEntries([...group].map((k) => [k, k === id && id !== start ? withGame(levels[k], levels[start]) : levels[k]]));
    const r = solveMap(R, here, { start: id, cycle, goals: id === start ? goals : null, rounds });
    all.state ||= r.state;
    all.done &&= r.done;
    for (const k of ['steps', 'stuck', 'unreached']) all[k].push(...r[k]);
    for (const k of ['places', 'held', 'reachedFoes', 'caught']) for (const v of r[k]) all[k].add(v);
    for (const k of group) {
      const spec = levels[k]; const next = spec.grow?.next;
      const active = withParts(spec, levels[start].parts);
      if (active.plays?.includes('pets')) {
        const recruits = (active.pieces || []).filter((p) => p.pet && r.caught.has(`${k}|${p.id}`));
        const distinct = new Set(recruits.map((p) => p.type));
        const n = active.plays.includes('td') ? 1 : active.pets.goal || 1;
        if (distinct.size < n) {
          all.stuck.push(`${spec.title || k} 的野生伙伴只能走到 ${distinct.size} 种，需要 ${n} 种`); all.done = false;
        } else if (!active.plays.includes('td')) {
          // The standalone goal needs training, a learned move or a combat level.
          // As for a reachable foe, we assume its battle can be won.
          const cfg = { ...PETS, ...active.pets };
          const fee = Math.min(cfg.cost, ...[...distinct].flatMap((t) => cfg.kinds[t].skills.slice(1).map((s) => s.cost)));
          const battles = r.reachedFoes.size + recruits.filter((p) => !p.resting).length - (recruits.some((p) => p.resting) ? 0 : 1);
          if (r.gold < fee && battles < cfg.xpStep) {
            all.stuck.push(`${spec.title || k} 培养或学招至少要 ${fee} 金，现有 ${r.gold} 金，可交手的对手也不够升一级`);
            all.done = false;
          }
        }
      }
      if (spec.plays?.includes('td') && !r.held.has(k)) {
        all.stuck.push(`${spec.title || spec.name || k}：要守的地方走不到或没有波次`);
        all.done = false;
        continue;
      }
      if (next && [...r.places].some((s) => s.startsWith(k + '|'))) todo.push({ id: next.to, cycle: Math.max(cycle + 1, next.at) });
    }
  }
  return all;
}

function solveMap(R, levels, options) {
  const builtCache = new Map();
  try { return solveCached(R, levels, options, builtCache); }
  finally { for (const { phys } of builtCache.values()) phys.world.free(); }
}

function solveCached(R, levels, { start, cycle, goals, rounds }, builtCache) {
  const camp = levels[start];
  const specOf = (id) => withParts(id === start ? camp : withGame(levels[id], camp)); // without what the game turned off (parts.js)
  const meta = startMeta(camp);
  if (cycle) meta.stats.cycle = cycle;
  const held = new Set(); const reachedFoes = new Set(); const caught = new Set();
  const state = { ...meta, counts: {}, quests: {}, stats: { ...meta.stats } };
  const endless = new Set(); // items (and 'gold') that a chest gives again every night
  const bagCount = (item) => (endless.has(item) ? Infinity : state.bag.filter((s) => s.item === item).reduce((a, s) => a + s.n, 0));
  const env = () => ({ state, bag: { count: bagCount }, felled: (id) => !!state.counts[`foe-down:${id}`] });
  const ok = (c) => !c || holds(c, env());
  const give = (item, n = 1) => { const s = state.bag.find((x) => x.item === item); if (s) s.n += n; else state.bag.push({ item, n }); };
  const take = (item, n = 1) => { if (endless.has(item)) return; const s = state.bag.find((x) => x.item === item); if (s) s.n = Math.max(0, s.n - n); };
  const gold = () => (endless.has('gold') ? Infinity : state.wallet.gold);
  const apply = (effects = []) => {
    for (const e of effects) {
      if (e.give) give(e.give, e.n || 1);
      if (e.take) take(e.take, e.n || 1);
      if (e.earn) state.wallet.gold += e.earn;
      if (e.pay && !endless.has('gold')) state.wallet.gold -= e.pay;
      if (e.flag) state.flags[e.flag] = true;
    }
  };
  const steps = [];
  const places = new Map(); // "level|phase" -> [starts]
  const visit = (lv, phase, at) => {
    const k = `${lv}|${phase}`;
    if (!places.has(k)) places.set(k, []);
    const list = places.get(k);
    if (!list.some((p) => Math.hypot(p[0] - at[0], p[2] - at[2]) < 1)) { list.push(at); return true; }
    return false;
  };
  const done = new Set(); // things done once ("level|phase|id")
  const quests = new Map((camp.quests || []).map((q) => [q.id, q]));
  // the foes a bounty asks for by name: beating one is a step worth listing
  const named = new Set([...quests.values()].map((q) => q.goal?.count).filter((c) => c?.startsWith('foe-down:')).map((c) => c.slice(9)));
  const qState = (id) => state.quests[id]?.state || 'offered';
  const setQ = (id, s) => { state.quests[id] = { ...(state.quests[id] || {}), state: s }; };
  const floodCache = new Map();
  const build = (lv, phase) => {
    const sig = `${lv}|${phase}|${JSON.stringify(state.flags)}|${JSON.stringify(state.stats)}`;
    if (!builtCache.has(sig)) {
      const level = buildLevel(specOf(lv), { meta: state, phase });
      // a wall only powder breaks stands in the way until it is blown (its flag hides it: mods/tricks.js)
      for (const m of level.mechs) if (m.kind === 'breakable' && m.bomb && m.size) level.solids.push({ tag: 'solid', shape: 'box', id: `bomb:${m.id}`, at: m.at, half: m.size.map((v) => v / 2), yaw: m.yaw || 0 });
      // the same solids and water (a flag changed only who stands where, talk or prices): the same flood
      const h = level.solids.reduce((a, x) => a + x.at[0] * 3.1 + x.at[1] * 5.7 + x.at[2] * 7.3, 0);
      level.__sig = `${lv}|${phase}|${level.solids.length}|${level.waters.length}|${h.toFixed(2)}`;
      builtCache.set(sig, { level, phys: createPhysics(R, level) });
    }
    return builtCache.get(sig);
  };
  const lastSeen = new Map(); // "level|phase" -> { level, map } from the last round
  visit(start, camp.phase || 'day', camp.spawn);
  let raidsSeen = false;
  for (let round = 0; round < rounds; round++) {
    let changed = false;
    for (const [k, starts] of [...places]) {
      const [lv, phase] = k.split('|');
      const { level, phys } = build(lv, phase);
      // a flood of the same ground that already covers every start serves again
      let map = (floodCache.get(level.__sig) || []).find((f) => starts.every((p) => f.near([p[0], level.groundAt?.(p[0], p[2]) ?? p[1], p[2]], 1.5)));
      if (!map) { map = tideReach(R, level, starts, phys); floodCache.set(level.__sig, [...(floodCache.get(level.__sig) || []), map]); }
      lastSeen.set(k, { level, map });
      const where = `${PHASE[phase] || phase}在${levels[lv].name || lv}`;
      const once = (id, text, fn) => { const dk = `${k}|${id}`; if (done.has(dk)) return; done.add(dk); fn?.(); if (text) steps.push(`${where}：${text}`); changed = true; };
      const reachable = (s) => map.near(s.at);
      for (const s of level.spots) {
        if (!reachable(s)) continue;
        // bounties: offered by the people and boards that list them, turned in to them
        for (const qid of s.quests || []) {
          const q = quests.get(qid); if (!q) continue;
          if (qState(qid) === 'offered' && ok(q.when)) { setQ(qid, 'active'); steps.push(`${where}：在${s.name || s.id}接下悬赏「${q.name}」`); changed = true; }
          if (qState(qid) === 'ready') { setQ(qid, 'done'); apply(q.reward); steps.push(`${where}：把悬赏「${q.name}」交给${s.name || s.id}`); changed = true; }
        }
        if (s.kind === 'chest') {
          const again = s.restock !== 'never';
          // a locked one wants its pick (used up, unless a chest gives picks every night)
          if (s.lock && !done.has(`${k}|${s.id}`)) { if (bagCount(s.lock) < 1) continue; take(s.lock, 1); }
          once(s.id, s.lock ? `撬开箱子 ${s.id}` : `打开箱子 ${s.id}`, () => {
            for (const d of s.drops || []) {
              if (d.item) { give(d.item, d.n || 1); if (again) endless.add(d.item); }
              if (d.gold) { state.wallet.gold += d.gold; if (again) endless.add('gold'); }
            }
          });
        }
        if (s.kind === 'invest' && !state.flags[s.flag] && ok(s.when) && gold() >= (s.cost || 0)) {
          if (!endless.has('gold')) state.wallet.gold -= s.cost || 0;
          state.flags[s.flag] = true; steps.push(`${where}：出钱建${s.name || s.id}（${s.cost || 0}）`); changed = true;
        }
        if (s.kind === 'boat' && ok(s.when)) {
          const to = phase === 'night' ? 'day' : 'night';
          const spec = levels[lv];
          const at = to === 'night' ? (spec.night?.spawn || spec.spawn) : spec.spawn;
          if (phase === 'night' && !raidsSeen) { raidsSeen = true; state.stats.raids = Math.max(state.stats.raids || 0, 1); changed = true; }
          if (visit(lv, to, at)) changed = true;
          once(`boat:${s.id}`, `${spec.night?.by ?? RAID.by}${s.name || s.id}，到${PHASE[to]}`);
        }
        // the helm at the game's end (样板关 SP.17): the chain is played through; the harder sea is the game again
        if (s.kind === 'gate' && s.restart && ok(s.when)) once(`restart:${s.id}`, `在${s.name || s.id}重开：驶向更远的海`, () => { state.flags[`restart:${s.id}`] = true; });
        if (s.kind === 'gate' && s.to && levels[s.to] && ok(s.when)) {
          const target = levels[s.to];
          const tPhase = target.phase || (s.to === start ? phase : 'day');
          const view = s.view && target.views?.[s.view];
          const at = view ? view.at : target.spawn;
          if (visit(s.to, tPhase, at)) { steps.push(`${where}：从${s.name || s.id}去${target.name || s.to}`); changed = true; }
        }
      }
      // a wall only powder breaks, reached with powder in the bag: blown (its flag set)
      for (const m of level.mechs) {
        if (m.kind !== 'breakable' || !m.bomb || !m.flag || state.flags[m.flag]) continue;
        if (bagCount('powder') < 1 || !map.near(m.at, 3.2)) continue;
        take('powder', 1); state.flags[m.flag] = true;
        steps.push(`${where}：用炸药炸开${m.name || m.id}`); changed = true;
      }
      // the place held against waves (mods/waves.js): reached, its waves come and are beaten
      if (level.waves && level.foes.some((f) => f.wave) && map.near([level.waves.at[0], level.groundAt?.(level.waves.at[0], level.waves.at[1]) ?? 0, level.waves.at[1]], 3)) {
        once(`waves:${lv}`, `守住${level.waves.name || '这里'}（${new Set(level.foes.filter((f) => f.wave).map((f) => f.wave)).size} 波）`, () => {
          held.add(lv);
          if (level.waves.flag) state.flags[level.waves.flag] = true;
          if (level.waves.gold) state.wallet.gold += level.waves.gold;
        });
      }
      for (const f of level.foes) {
        if (f.wave && !(level.waves && done.has(`${k}|waves:${lv}`))) continue; // a wave's foe comes only when the place is held
        if (!map.near(f.at, f.pet ? CATCH.reach : 3, f.pet ? 2 : undefined)) continue;
        // a creature to catch (mods/catch.js): worn down and caught, into the bag (each one once)
        if (f.pet) {
          once(`catch:${f.id}`, `伙伴入队 ${f.id}`, () => { caught.add(`${lv}|${f.id}`); state.wallet.gold += level.pets.gift || 0; });
          continue;
        }
        if (f.catch) { once(`catch:${f.id}`, `捉住 ${f.id}`, () => { caught.add(`${lv}|${f.id}`); give(f.catch, 1); }); continue; }
        once(`foe:${f.id}`, named.has(f.id) ? `打倒 ${f.id}` : null, () => {
          reachedFoes.add(`${lv}|${f.id}`);
          state.counts[`foe-down:${f.id}`] = 1;
          const t = f.type || f.def?.type; if (t) state.counts[`foe-down:${t}`] = (state.counts[`foe-down:${t}`] || 0) + 1;
        });
      }
    }
    // bounties whose goal now holds are ready to turn in
    for (const [id, q] of quests) if (qState(id) === 'active' && ok(q.goal)) { setQ(id, 'ready'); changed = true; }
    if (!changed) break;
  }
  // what is left, and why
  const stuck = [];
  const reached = (lv) => [...places.keys()].some((k) => k.startsWith(`${lv}|`));
  const spotsEverywhere = (pred) => {
    const out = [];
    for (const lv of Object.keys(levels)) for (const phase of ['day', 'night']) {
      const level = buildLevel(specOf(lv), { meta: state, phase });
      for (const s of [...level.spots, ...level.foes]) if (pred(s)) out.push({ lv, phase, s, seen: lastSeen.get(`${lv}|${phase}`) });
    }
    return out;
  };
  const whyNotAt = ({ lv, phase, s, seen }) => {
    const nm = `${s.name || s.def?.name || s.id}（${levels[lv].name || lv}，${PHASE[phase]}）`;
    if (!seen) return `${nm}：没去过${levels[lv].name || lv}的${PHASE[phase]}`;
    if (!seen.map.near(s.at, s.kind ? REACH.near : 3)) {
      // a wall only powder breaks still standing in that level may be what is in the way
      const wall = (levels[lv].pieces || []).find((p) => p.kind === 'breakable' && p.bomb && !(p.flag && state.flags[p.flag]));
      const hint = wall ? `（${wall.name || wall.id}还没炸开：${bagCount('powder') < 1 ? '没有炸药' : '走不到它跟前'}）` : '';
      return `${nm}：走不到，位置 ${s.at.map((v) => +v.toFixed(1)).join(',')}${hint}`;
    }
    return null;
  };
  const sourcesOf = (item) => spotsEverywhere((s) => s.kind === 'chest' && (s.drops || []).some((d) => d.item === item));
  const whyCond = (c) => {
    if (!c || ok(c)) return null;
    if (c.flag) {
      const by = [...quests.values()].filter((q) => (q.reward || []).some((e) => e.flag === c.flag));
      const inv = spotsEverywhere((s) => s.kind === 'invest' && s.flag === c.flag);
      const blown = Object.entries(levels).flatMap(([lv, sp]) => (sp.pieces || []).filter((p) => p.kind === 'breakable' && p.bomb && p.flag === c.flag).map((p) => ({ lv, p })));
      if (blown.length) return `要炸开${blown[0].p.name || blown[0].p.id}（${levels[blown[0].lv].name || blown[0].lv}）：${bagCount('powder') < 1 ? '没有炸药' : '走不到它跟前'}`;
      if (!by.length && !inv.length) return `要旗标 ${c.flag}，没有东西给它`;
      return `要旗标 ${c.flag}（由${[...by.map((q) => `悬赏「${q.name}」`), ...inv.map((x) => x.s.name)].join('、')}给），还没拿到`;
    }
    if (c.has) {
      const src = sourcesOf(c.has);
      if (!src.length) return `要 ${c.n || 1} 个 ${c.has}，没有箱子装它`;
      const why = src.map(whyNotAt).filter(Boolean);
      return why.length ? `要 ${c.has}：${why.join('；')}` : `要 ${c.n || 1} 个 ${c.has}，只拿得到 ${bagCount(c.has)} 个`;
    }
    if (c.count?.startsWith('foe-down:')) {
      const id = c.count.slice(9);
      const at = spotsEverywhere((s) => !s.kind && (s.id === id || s.type === id));
      if (!at.length) return `要打倒 ${id}，关卡里没有它`;
      return `要打倒 ${id}：${at.map(whyNotAt).filter(Boolean).join('；') || '还没打'}`;
    }
    if (c.quest) return `要悬赏 ${c.quest} 到 ${c.state}`;
    if (c.any) return c.any.map(whyCond).filter(Boolean)[0];
    if (c.all) return c.all.map(whyCond).filter(Boolean).join('；');
    if (c.stat) return `要 ${c.stat} 到 ${c.n}`;
    return `条件 ${JSON.stringify(c)} 不成立`;
  };
  for (const [id, q] of quests) {
    const st = qState(id);
    if (st === 'done') continue;
    const givers = spotsEverywhere((s) => (s.quests || []).includes(id));
    const seenG = givers.filter((g) => g.seen);
    if (st === 'offered') stuck.push(`悬赏「${q.name}」接不到：${!givers.length ? '没有人或告示板给它' : seenG.length ? seenG.map(whyNotAt).filter(Boolean).join('；') : givers.map(whyNotAt).join('；')}`);
    else if (st === 'active') stuck.push(`悬赏「${q.name}」做不完：${whyCond(q.goal)}`);
    else stuck.push(`悬赏「${q.name}」交不了：${(seenG.length ? seenG : givers).map(whyNotAt).filter(Boolean).join('；')}`);
  }
  const gates = spotsEverywhere((s) => s.kind === 'gate' && s.to);
  const gateIds = new Set(gates.map((g) => `${g.lv}|${g.s.id}`));
  for (const gid of gateIds) {
    const all = gates.filter((g) => `${g.lv}|${g.s.id}` === gid); const g0 = all[0];
    if (reached(g0.s.to)) continue;
    const seen = all.filter((g) => g.seen);
    const why = seen.length ? (seen.map(whyNotAt).find(Boolean) || whyCond(g0.s.when)) : `没去过${levels[g0.lv].name || g0.lv}`;
    if (why) stuck.push(`门「${g0.s.name || g0.s.id}」去不了：${why}`);
  }
  const helms = new Map(spotsEverywhere((s) => s.kind === 'gate' && s.restart).map((g) => [g.s.id, g]));
  for (const [id, g] of helms) if (!state.flags[`restart:${id}`]) stuck.push(`「${g.s.name || id}」到不了重开：${(g.seen && whyNotAt(g)) || whyCond(g.s.when) || `没去过${levels[g.lv].name || g.lv}`}`);
  for (const g of spotsEverywhere((s) => s.kind === 'boat')) {
    const w = whyNotAt(g); if (w && g.seen) stuck.push(`「${g.s.name || g.s.id}」（到夜里的地方）：${w.split('：').slice(1).join('：')}`);
  }
  // the terrain check: in every place the hero got to, the things there that cannot be walked or swum to
  const unreached = [];
  for (const [k, { level, map }] of lastSeen) {
    const [lv, phase] = k.split('|');
    for (const sp of level.spots) if (sp.kind !== 'label' && !map.near(sp.at)) unreached.push(`${sp.name || sp.id}（${levels[lv].name || lv}，${PHASE[phase]}）：走不到，位置 ${sp.at.map((v) => +v.toFixed(1)).join(',')}`);
  }
  const goalList = goals || [...quests.keys()].map((id) => ({ quest: id, state: 'done' }));
  const finished = goalList.every((g) => (g.level ? reached(g.level) : ok(g)));
  return { done: finished, steps, stuck: [...new Set(stuck)], unreached, state, places: new Set(places.keys()), held, reachedFoes, caught, gold: gold() };
}
