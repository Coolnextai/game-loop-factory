// Putting things down (plan SB.4, docs/28 §4.3 “放置”): any thing a game lets the player put down — a tower, a
// barricade, a fire, later a wall, a crop, a caught companion — is put, made better and taken away by the same
// rules. They read only what the thing says of itself (what it costs, how much ground it takes, whether it is in
// the way and how), never what it is or which game it is in:
//   - any thing costs gold; short of it, it is not put, and how much is missing is said
//   - any thing stands on ground a body can stand on (the map of nav.js), on its own ground: not on another
//     thing, not in a wall or a body (physics overlaps)
//   - where a game has places to put things (posts), a thing goes on a free one; a game that lets things go
//     anywhere (free) snaps them to a grid
//   - any thing in the way that is walked round (way: 'around') is on every map (nav.js block); before it is put,
//     it is tried there and every way the game keeps open (routes: from where foes come in to what they go for) is
//     looked for again: one cut, it is not put, and which way it would cut is said (the industry's way: a tower
//     defence tries the tower and asks the path-finder, then takes it back — docs/28 §4.3)
//   - a thing in the way that is gnawed through (way: 'chew', the line's barricade) cuts no way: it is gnawed
//   - any thing can be made better as its upgrades say (each a cost and what changes), and taken away for a
//     share of what was paid (PLACE.refund); broken, it is gone and nothing comes back
// Pure rules over what the caller hands in (the map, the physics, the purse, the ways): no three.js, no DOM.
//
// A thing that can be put (a module's data, e.g. level.line.builds):
//   { id, name, cost, hp, foot?: m (its ground's radius; else its blocks, else PLACE.foot), way?: 'chew' | 'around' (whoever
//     makes the game picks, as fits it; the model too when it makes one: user 12-16 "生成时随机合理即可"; else chew),
//     upgrades?: [{ cost, name?, ...what changes (hp, shoots, fire, blocks...) }], about?, when? }

export const PLACE = {
  foot: 0.6, // m: the ground a thing takes when it says nothing
  gap: 0.2, // m: between two things' ground
  grid: 0.5, // m: where a thing put anywhere snaps
  refund: 0.5, // of what was paid, back when a thing is taken away
  tall: 1.1, // m: how high a thing's ground is looked at for walls and bodies (from a little over the ground)
};
const WAYS = [undefined, 'chew', 'around'];
const hyp = (x, z) => Math.sqrt(x * x + z * z);

/** What is wrong with a thing that can be put: [] when nothing. */
export function checkPlaceable(b, where = '') {
  const w = `${where}${b?.name || b?.id || '?'}`;
  const bad = [];
  if (!b?.id || !b.name) bad.push(`${w}：要写 id 和名字`);
  if (!(b?.cost > 0)) bad.push(`${w}：价钱要大于 0`);
  if (!(b?.hp > 0)) bad.push(`${w}：血要大于 0`);
  if (b?.foot != null && !(b.foot > 0 && b.foot < 10)) bad.push(`${w}：占地（foot）是半径，0 到 10 米`);
  if (!WAYS.includes(b?.way)) bad.push(`${w}：挡路的方式（way）只能是 chew（被啃）或 around（绕开）`);
  if (b?.way && !b.blocks && !b.foot) bad.push(`${w}：挡路的东西要写占地（foot）或挡多大（blocks）`);
  for (const [i, u] of (b?.upgrades || []).entries()) {
    if (!(u?.cost > 0)) bad.push(`${w}：第 ${i + 1} 级升级要写价钱`);
    if (u && ('id' in u || 'upgrades' in u)) bad.push(`${w}：升级不能改 id 或再写升级`);
  }
  return bad;
}

export const footOf = (def) => def.foot ?? def.blocks ?? PLACE.foot;

/**
 * Things put in one level. Hand in:
 *   map: the nav.js map for a body of the usual size (nodeAt, path); hub: navs(phys) (block / unblock);
 *   phys (overlaps); purse: { gold(), spend(n, on), earn(n, on) }; spots: [{ id, at, name? }] (posts) or none;
 *   free: things go anywhere (snapped to the grid) as well; routes(): [{ from, to, name }] the ways kept open;
 *   keep: [{ at, r, name }] places nothing may be put on (the thing kept: it may have no body to bump into)
 */
export function createPlacer({ map = null, hub = null, phys = null, purse, spots = [], free = false, routes = () => [], keep = [], tune = {} }) {
  const P = { ...PLACE, ...tune };
  const things = new Map(); // id -> { id, def, base, lv, at, hp, hpMax, paid, spot }
  let n = 0;
  const onSpot = (spotId) => [...things.values()].find((t) => t.spot === spotId) || null;
  const nameOf = (t) => t.def.name;

  /** Where a thing would stand for a point: on the post there (within reach), else snapped (free), else null. */
  function whereFor(at, reach = 2.6) {
    let best = null; let d0 = reach;
    for (const s of spots) { const d = hyp(s.at[0] - at[0], s.at[2] - at[2]); if (d < d0) { d0 = d; best = s; } }
    if (best) return { at: [...best.at], spot: best.id, name: best.name || '布防位' };
    if (!free) return null;
    const g = P.grid; const x = Math.round(at[0] / g) * g; const z = Math.round(at[2] / g) * g;
    const node = map?.nodeAt([x, at[1], z]);
    return { at: [x, node ? node.y : at[1], z], spot: null, name: '空地' };
  }

  /** Can def go at a place (from whereFor)? { ok, why: [words for a person] }. pay: false leaves the gold out. */
  function can(def, place, { pay = true } = {}) {
    const why = [];
    if (!place) return { ok: false, why: [free ? '这里站不住东西' : '只能摆在布防位上'] };
    if (pay && purse.gold() < def.cost) why.push(`${def.name}要 ${def.cost} 金，还差 ${def.cost - purse.gold()} 金`);
    if (place.spot) { const t = onSpot(place.spot); if (t) why.push(`这里已经有${nameOf(t)}了`); }
    const at = place.at; const foot = footOf(def);
    if (!place.spot) {
      // its own ground: a body could stand there (the map), nothing else on it, no wall, no body in it
      const node = map?.nodeAt(at);
      if (map && (!node || Math.abs(node.y - at[1]) > 0.5 || hyp(node.x - at[0], node.z - at[2]) > 0.5)) why.push('这里站不住东西（不平、是水、或太靠墙）');
      for (const t of things.values()) if (hyp(t.at[0] - at[0], t.at[2] - at[2]) < footOf(t.def) + foot + P.gap) { why.push(`离${nameOf(t)}太近`); break; }
      for (const k of keep) if (hyp(k.at[0] - at[0], k.at[2] - at[2]) < (k.r || 0) + foot + P.gap) { why.push(`离${k.name}太近`); break; }
      const hit = phys?.overlaps([at[0], at[1] + 0.1, at[2]], [foot * 0.8, P.tall / 2, foot * 0.8]) || [];
      if (hit.some((o) => o.body)) why.push('有人站在这里');
      else if (hit.some((o) => o.tag !== 'ground')) why.push('压着别的东西');
    }
    if (!why.length && def.way === 'around' && hub) {
      // tried on the map: is every way kept open still open?
      const key = `place:try`;
      hub.block(key, at, foot);
      try {
        for (const r of routes()) if (!map?.path(r.from, r.to)?.reached) { why.push(`会把${r.name ? `从${r.name}过来` : ''}的路堵死`); break; }
      } finally { hub.unblock(key); }
    }
    return { ok: !why.length, why };
  }

  function put(def, place) {
    const c = can(def, place);
    if (!c.ok) return c;
    purse.spend(def.cost, def.id);
    const id = place.spot ? `${place.spot}-${def.id}` : `put-${def.id}-${++n}`; // (on a post: the post's and the thing's, as before)
    const t = { id, def, base: def, lv: 0, at: [...place.at], hp: def.hp, hpMax: def.hp, paid: def.cost, spot: place.spot };
    things.set(id, t);
    if (def.way === 'around' && hub) hub.block(id, t.at, footOf(def));
    return { ok: true, why: [], thing: t };
  }

  /** The next upgrade of a thing: { cost, name, ...changes } or null. */
  const nextOf = (t) => t.base.upgrades?.[t.lv] || null;

  function upgrade(id) {
    const t = things.get(id); const u = t && nextOf(t);
    if (!u) return { ok: false, why: ['不能再升了'] };
    if (purse.gold() < u.cost) return { ok: false, why: [`升级要 ${u.cost} 金，还差 ${u.cost - purse.gold()} 金`] };
    purse.spend(u.cost, `${t.base.id}+${t.lv + 1}`);
    const { cost, ...change } = u;
    t.def = { ...t.def, ...change, name: u.name || t.def.name };
    t.lv++; t.paid += cost;
    if (change.hp) { t.hp = Math.min(change.hp, t.hp + (change.hp - t.hpMax)); t.hpMax = change.hp; }
    return { ok: true, why: [], thing: t };
  }

  /** Taken away by the player: a share of what was paid comes back. */
  function remove(id) {
    const t = things.get(id); if (!t) return 0;
    const back = Math.floor(t.paid * P.refund);
    drop(id); if (back) purse.earn(back, t.base.id);
    return back;
  }
  /** Gone (broken): nothing comes back. */
  function drop(id) { const t = things.get(id); if (!t) return; things.delete(id); if (t.def.way === 'around' && hub) hub.unblock(id); }

  /** What can be done with a thing put (a choice): [{ do, name, cost?, back? }]. */
  function menu(id) {
    const t = things.get(id); if (!t) return [];
    const u = nextOf(t); const out = [];
    if (u) out.push({ do: 'upgrade', name: `升成${u.name || t.def.name}（${t.lv + 2} 级）`, cost: u.cost });
    out.push({ do: 'remove', name: '拆掉', back: Math.floor(t.paid * P.refund) });
    return out;
  }

  return {
    things, whereFor, can, put, upgrade, remove, drop, menu, nextOf, onSpot,
    get free() { return free; },
    reset() { for (const id of [...things.keys()]) drop(id); n = 0; },
  };
}
