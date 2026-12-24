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
//   - at the top a thing may fork (SB.5b, T2 of docs/29 §2.5: the user picked it): the last upgrade is { pick: [two or
//     more upgrades] } and one is chosen; what was chosen stays (the other way is gone for that thing)
// A camp may be laid out on squares (cell: metres a side): one thing to a square, and what is an edge (a wall, a gate)
// stands on the line between two squares and turns itself along it. Nothing overlaps, nothing has to be lined up by hand.
//   edge: true (span's first side is the square's), gate: true (an edge that swaps with a wall already there; way: 'chew')
// Pure rules over what the caller hands in (the map, the physics, the purse, the ways): no three.js, no DOM.
//
// A thing that can be put (a module's data, e.g. level.line.builds):
//   { id, name, cost, hp, foot?: m (its ground's radius; else its blocks, else PLACE.foot), way?: 'chew' | 'around' (whoever
//     makes the game picks, as fits it; the model too when it makes one: user 12-16 "生成时随机合理即可"; else chew),
//     upgrades?: [{ cost, name?, about?, ...what changes (hp, shoots, fire, blocks...) } | { pick: [upgrade, upgrade...] } (last)],
//     about?, when? }
//   what changes may reach inside one level down: shoots: { dmg: 2 } keeps the shot's reach and pace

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
  if (b?.solid != null && !(Number.isFinite(b.solid) && b.solid > 0 && b.solid < 10))
    bad.push(`${w}：实体高度（solid）要在 0 到 10 米之间`);
  if (!WAYS.includes(b?.way)) bad.push(`${w}：挡路的方式（way）只能是 chew（被啃）或 around（绕开）`);
  if (b?.span != null && (!Array.isArray(b.span) || b.span.length !== 2 || !b.span.every(n=>Number.isFinite(n) && n>0 && n<20)))
    bad.push(w+'：长条占地要写两条边的长度');
  if (b?.gate && !b.edge) bad.push(`${w}：门要立在格子边上（edge）`);
  if (b?.edge && !b.span) bad.push(`${w}：墙要写长和厚（span）`);
  if (b?.way && !b.blocks && !b.foot) bad.push(`${w}：挡路的东西要写占地（foot）或挡多大（blocks）`);
  const ups = b?.upgrades || [];
  for (const [i, u] of ups.entries()) {
    if (u?.pick) {
      if (i !== ups.length - 1) bad.push(`${w}：分岔（pick）只能是最后一级`);
      if (!(u.pick.length >= 2)) bad.push(`${w}：分岔要有两条以上的路`);
      for (const [k, q] of u.pick.entries()) bad.push(...upBad(q, `${w}：第 ${i + 1} 级第 ${k + 1} 条路`));
      continue;
    }
    bad.push(...upBad(u, `${w}：第 ${i + 1} 级升级`));
  }
  return bad;
}
const upBad = (u, w) => {
  const bad = [];
  if (!(u?.cost > 0)) bad.push(`${w}要写价钱`);
  if (u && ('id' in u || 'upgrades' in u || 'pick' in u)) bad.push(`${w}不能改 id 或再写升级、分岔`);
  if (u?.pick && !u.name) bad.push(`${w}要有名字`);
  return bad;
};

/** A thing's numbers after an upgrade's changes: a change that is an object is laid over the old one (shoots: { dmg }). */
export function withChange(def, change) {
  const out = { ...def };
  for (const [k, v] of Object.entries(change)) out[k] = v && typeof v === 'object' && !Array.isArray(v) && def[k] && typeof def[k] === 'object' ? { ...def[k], ...v } : v;
  return out;
}

// span: [width, depth] in metres. Local +Z faces forward, yaw is in radians.
// A rectangular footprint has one orientation in the placement preview,
// steering mesh and projectile sweep. Legacy round towers keep their radii.
export function localXZ(at, centre, yaw = 0) {
  const x=at[0]-centre[0], z=at[2]-centre[2], c=Math.cos(yaw), s=Math.sin(yaw);
  return [x*c-z*s, x*s+z*c];
}
export function edgeDistance(at, centre, span, yaw) {
  const [x,z]=localXZ(at,centre,yaw);
  return Math.hypot(Math.max(0,Math.abs(x)-span[0]/2),Math.max(0,Math.abs(z)-span[1]/2));
}
// A companion's preview and actual assignment share the same footprint.
// Ignore its own body, never the hero, a crate or a different companion.
export const stationDef = unit => ({ name:unit.name, foot:unit.foot, cost:0, occupant:unit });

function crowded(d, p, t, gap) {
  const a=d.span, b=t.def.span;
  // Walls meet end to end and at corners. Two never share one line.
  if (d.edge && t.def.edge) return hyp(t.at[0]-p.at[0],t.at[2]-p.at[2])<.3;
  if (d.edge || t.def.edge) gap=0;
  if (!a && !b) return hyp(t.at[0]-p.at[0], t.at[2]-p.at[2]) < footOf(t.def)+footOf(d)+gap;
  if (!a) return edgeDistance(p.at,t.at,b,t.yaw) < footOf(d)+gap;
  if (!b) return edgeDistance(t.at,p.at,a,p.yaw) < footOf(t.def)+gap;
  // Separating axes of both rectangles, including their required clearance.
  const delta=(p.yaw || 0)-(t.yaw || 0), c=Math.abs(Math.cos(delta)), s=Math.abs(Math.sin(delta));
  function overlaps([x,z], a,b) {
    return Math.abs(x)<(a[0]+b[0]*c+b[1]*s)/2+gap-1e-6 &&
      Math.abs(z)<(a[1]+b[1]*c+b[0]*s)/2+gap-1e-6;
  }
  return overlaps(localXZ(p.at,t.at,t.yaw),b,a) && overlaps(localXZ(t.at,p.at,p.yaw),a,b);
}
export const footOf = (def) => def.foot ?? def.blocks ?? PLACE.foot;

/**
 * Things put in one level. Hand in:
 *   map: the nav.js map for a body of the usual size (nodeAt, path); hub: navs(phys) (block / unblock);
 *   phys (overlaps); purse: { gold(), spend(n, on), earn(n, on) }; spots: [{ id, at, name? }] (posts) or none;
 *   free: things go anywhere (snapped to the grid) as well; routes(): [{ from, to, name }] the ways kept open;
 *   keep: [{ at, r, name }] places nothing may be put on (the thing kept: it may have no body to bump into)
 */
export function createPlacer({ map = null, hub = null, phys = null, purse, spots = [], free = false, routes = () => [], keep = [], cell = 0, tune = {} }) {
  const P = { ...PLACE, ...tune };
  const things = new Map(); // id -> { id, def, base, lv, at, hp, hpMax, paid, spot }
  let n = 0;
  const onSpot = (spotId) => [...things.values()].find((t) => t.spot === spotId) || null;
  const nameOf = (t) => t.def.name;

  // The line between two squares nearest a point, and which way it runs.
  function edgeFor(at) {
    const along = (v) => (Math.floor(v / cell) + .5) * cell, line = (v) => Math.round(v / cell) * cell;
    const [x, , z] = at;
    return Math.abs(x - line(x)) < Math.abs(z - line(z))
      ? { x: line(x), z: along(z), yaw: Math.PI / 2 } : { x: along(x), z: line(z), yaw: 0 };
  }
  const corner = (at) => [Math.round(at[0] / cell) * cell, at[1], Math.round(at[2] / cell) * cell];

  /** Where a thing would stand for a point: on the post there (within reach), else snapped (free), else null.
   *  def: what is to stand there, where it matters (an edge between squares, a body that may stand anywhere). */
  function whereFor(at, reach = 2.6, def = null) {
    let best = null; let d0 = reach;
    for (const s of spots) { const d = hyp(s.at[0] - at[0], s.at[2] - at[2]); if (d < d0) { d0 = d; best = s; } }
    if (best) return { at: [...best.at], spot: best.id, name: best.name || '布防位' };
    if (!free) return null;
    const g = P.grid;
    const e = cell && def?.edge ? edgeFor(at) : null;
    const square = cell && !e && !def?.occupant, mid = (v) => (Math.floor(v / cell) + .5) * cell;
    const x = e ? e.x : square ? mid(at[0]) : Math.round(at[0] / g) * g;
    const z = e ? e.z : square ? mid(at[2]) : Math.round(at[2] / g) * g;
    const old = def?.gate && wallAt({ at: [x, at[1], z] });
    if (old) return { at: [...old.at], spot: null, name: '空地', yaw: old.yaw };
    const node = map?.nodeAt([x, at[1], z]);
    return { at: [x, node ? node.y : at[1], z], spot: null, name: '空地', ...(e ? { yaw: e.yaw } : {}) };
  }

  const wallAt = (place) => [...things.values()].find((t) => t.def.edge && !t.def.gate && hyp(t.at[0] - place.at[0], t.at[2] - place.at[2]) < .3);

  function block(key,def,place) {
    if (!hub || def.way !== 'around') return;
    const [w,d]=def.span || [];
    const box=w ? { half:[w/2,def.cover || P.tall,d/2], yaw:place.yaw || 0 } : null;
    hub.block(key,place.at,footOf(def),box);
  }

  // Cheap enough for markers. Do not mutate navigation or probe a route.
  function obstacle(def,place,moving=null,restoring=false){
    // A hand-placed object can overlap a post in either order. Authored
    // posts keep their original spacing relative to each other.
    for (const t of things.values()) {
      // Legacy saves could buy a fixed post after a nearby free build.
      // Do not silently discard the second purchase when the next day loads.
      if (t===moving || (place.spot && (restoring || (t.spot && !def.span && !t.def.span)))) continue;
      if (def.gate && t.def.edge && !t.def.gate) continue; // (a gate takes the wall's place)
      if (crowded(def,place,t,P.gap)) return t;
    }
    return null;
  }

  /** Can def go at a place (from whereFor)? { ok, why: [words for a person] }. pay: false leaves the gold out. */
  function can(def, place, { pay = true, restoring = false, moving = null, preview = false, route = true } = {}) {
    const why = [];
    if (!place) return { ok: false, why: [free ? '这里站不住东西' : '只能摆在布防位上'] };
    if (pay && purse.gold() < def.cost) why.push(`${def.name}要 ${def.cost} 金，还差 ${def.cost - purse.gold()} 金`);
    if (place.spot) { const t = onSpot(place.spot); if (t && t!==moving) why.push(`这里已经有${nameOf(t)}了`); }
    const at = place.at; const foot = footOf(def);
    const other=obstacle(def,place,moving,restoring);
    if(other)why.push(def.edge && other.def.edge ? `这里已经有${nameOf(other)}了` : `离${nameOf(other)}太近`);
    if (!place.spot || (def.span && !restoring)) {
      // its own ground: a body could stand there (the map), nothing else on it, no wall, no body in it
      const node = map?.nodeAt(at);
      // The preview still sees its own obstacle on the navmesh. The commit
      // always rechecks after removing that obstacle, including on a turn.
      const overOld=preview && moving?.def.way==='around' && (moving.def.span
        ? edgeDistance(at,moving.at,moving.def.span,moving.yaw)<.45
        : hyp(at[0]-moving.at[0],at[2]-moving.at[2])<footOf(moving.def)+.45);
      if (!place.spot && !overOld && !(def.gate && wallAt(place)) && map && (!node || Math.abs(node.y - at[1]) > 0.5 || hyp(node.x - at[0], node.z - at[2]) > 0.5)) why.push('这里站不住东西（不平、是水、或太靠墙）');
      for (const k of keep) if ((def.span ? edgeDistance(k.at,at,def.span,place.yaw) :
          hyp(k.at[0]-at[0],k.at[2]-at[2])-foot) < (k.r || 0) + P.gap) { why.push(`离${k.name}太近`); break; }
    }
    // A fixed socket can still have a person or a movable obstacle standing on it.
    // Restoring must not invalidate old saves because of a fresh spawn.
    // Laid out on squares, our own people step aside for what is built (the caller moves them).
    const yields = cell && !def.occupant;
    if (!place.spot || (!restoring && (def.span || def.solid || def.occupant))) {
      const hit = phys?.overlaps([at[0], at[1] + 0.1, at[2]], def.span
        ? [def.span[0]/2, P.tall/2, def.span[1]/2] : [foot * 0.8, P.tall / 2, foot * 0.8],def.span ? place.yaw || 0 : 0,
        moving?.collider || def.occupant?.collider, (def.solid || def.occupant) && !def.span ? foot : 0) || [];
      // Walls touch at their ends.
      const meets = hit.filter((o) => !(def.edge && (o.wall || o.gate)) && !(yields && o.friend));
      if (meets.some((o) => o.body)) why.push('有人站在这里');
      else if (meets.some((o) => o.tag !== 'ground')) why.push('压着别的东西');
    }
    if (route && !preview && !why.length && def.way === 'around' && hub) {
      // tried on the map: is every way kept open still open?
      const key = `place:try`;
      block(key,def,place);
      try {
        const issue = routeIssue();
        if (issue) why.push(issue);
      } finally { hub.unblock(key); }
    }
    return { ok: !why.length, why };
  }

  /** Walls along a row of edges for one price, as many as the purse holds: { ok, why, things, skipped }. What cannot
   *  stand (a tree, a rock) is left out, what already stands is passed over. The way in is looked for once. */
  function quoteRow(def, places) {
    const open = places.filter((p) => ![...things.values()].some((t) => t.def.edge && crowded(def, p, t, 0)));
    const good = open.filter((p) => can(def, p, { pay: false, route: false }).ok);
    const n = Math.min(good.length, Math.floor(purse.gold() / def.cost));
    const why = !open.length ? '这里已经有墙了' : !good.length ? can(def, open[0], { pay: false, route: false }).why[0]
      : !n ? `${def.name}一段 ${def.cost} 金，还差 ${def.cost - purse.gold()} 金` : null;
    return { ok: !why, why: why ? [why] : [], n, cost: n * def.cost, short: good.length - n, skipped: open.length - good.length, places: good.slice(0, n) };
  }
  function putRow(def, places) {
    const q = quoteRow(def, places);
    if (!q.ok) return q;
    if (hub && def.way === 'around') {
      const keys = q.places.map((p, i) => `place:row${i}`);
      q.places.forEach((p, i) => block(keys[i], def, p));
      const issue = routeIssue();
      for (const k of keys) hub.unblock(k);
      if (issue) return { ...q, ok: false, why: ['围死了自己也出不去 · 留个口，或先装一座营门'] };
    }
    return { ...q, things: q.places.map((p) => put(def, p, { checked: true }).thing) };
  }

  /** The walls that run on from one, end to end: what is made better together. */
  function linked(t) {
    const all = [...things.values()].filter((o) => o.def.edge && o.base.id === t.base.id);
    const ends = (o) => { const h = o.def.span[0] / 2, x = Math.cos(o.yaw) * h, z = -Math.sin(o.yaw) * h; return [[o.at[0] + x, o.at[2] + z], [o.at[0] - x, o.at[2] - z]]; };
    const out = new Set([t]);
    for (const o of out) for (const q of all) if (!out.has(q) && ends(o).some((a) => ends(q).some((b) => hyp(a[0] - b[0], a[1] - b[1]) < .3))) out.add(q);
    return [...out];
  }

  function routeIssue() {
    for (const r of routes()) if (!map?.path(r.from, r.to)?.reached)
      return `会把${r.name ? `从${r.name}过来` : ''}的路堵死`;
    return null;
  }

  // Validate against the destination with the old obstacle temporarily out
  // of the mesh. No new purchase or refund, including a cancelled move.
  function move(t, place) {
    if (!t || things.get(t.id)!==t) return {ok:false,why:['设施不在这里']};
    if (t.def.way==='around') hub?.unblock(t.id);
    try {
      const c=can(t.def,place,{pay:false,moving:t});
      if (c.ok) {
        Object.assign(t,{at:[...place.at],spot:place.spot,yaw:t.def.span ? place.yaw || 0 : 0});
        if(t.unit) { t.name=place.name; assign(t); }
      }
      return c;
    } finally { block(t.id,t.def,t); }
  }

  function put(def, place, { restoring = false, checked = false } = {}) {
    const c = checked ? { ok: true, why: [] } : can(def, place, { pay: !restoring, restoring, route: !(restoring && def.edge) });
    if (!c.ok) return c;
    // A gate goes in where a wall stands. What the wall cost comes back.
    const t0 = def.gate && wallAt(place);
    if (t0) {
      const { paid, base } = t0;
      swap(t0); drop(t0.id);
      if (!restoring) purse.earn(paid, base.id);
    }
    if (!restoring) purse.spend(def.cost, def.id, 'build');
    const id = place.spot ? `${place.spot}-${def.id}` : `put-${def.id}-${++n}`; // (on a post: the post's and the thing's, as before)
    // A moved tower retains its identity. Its original post can be reused.
    let unique=id;
    while (things.has(unique)) unique=id+'-'+(++n);
    const t = { id:unique, def, base: def, ...(def.span ? {yaw:place.yaw || 0} : {}), lv: 0, at: [...place.at], hp: def.hp, hpMax: def.hp, paid: def.cost, spot: place.spot };
    things.set(t.id, t);
    block(t.id,def,t);
    return { ok: true, why: [], thing: t };
  }

  let swap = () => {}; // (the caller takes a replaced thing's body away)

  // A stationed unit reserves the same ground as a building. No purchase, upgrade or refund.
  // The live unit owns its health and orders. Release only the reservation it actually holds.
  function assign(t) {
    t.unit.station(t, () => { if (things.get(t.id) === t) things.delete(t.id); });
  }
  function station(unit, place) {
    const def = stationDef(unit);
    const c = can(def, place, { pay: false });
    if (!c.ok) return c;
    if ([...things.values()].some((t) => t.unit?.id === unit.id)) return { ok: false, why: ['已经在驻守了，先召回'] };
    const id = `unit:${unit.id}`;
    const t = { id, unit, def, spot: place.spot, name: place.name, at: [...place.at] };
    things.set(id, t);
    assign(t);
    return { ok: true, why: [], thing: t };
  }

  /** The next upgrade of a thing: { cost, name, ...changes }, or a fork { pick: [...] }, or null (at the top). */
  const nextOf = (t) => t.base?.upgrades?.[t.lv] || null;
  /** The ways the next upgrade may go: [upgrade] (one, or a fork's), [] at the top. */
  const waysOf = (t) => { const u = nextOf(t); return u ? (u.pick || [u]) : []; };

  /** Make a thing better; at a fork, way k (0 the first). */
  function upgrade(id, k = 0, { restoring = false, material = null } = {}) {
    const t = things.get(id); const u = t && waysOf(t)[k];
    if (!u) return { ok: false, why: [t && nextOf(t) ? '没有这条路' : '不能再升了'] };
    if (material) {
      if (!material()) return { ok: false, why: ['材料不足'] };
    } else if (!restoring && purse.gold() < u.cost) return { ok: false, why: [`升级要 ${u.cost} 金，还差 ${u.cost - purse.gold()} 金`] };
    const fork = !!nextOf(t).pick;
    if (!restoring && !material) purse.spend(u.cost, `${t.base.id}+${t.lv + 1}`, 'upgrade');
    const { cost, about, ...change } = u;
    t.def = { ...withChange(t.def, change), name: u.name || t.def.name };
    if (fork) t.way = u.name || k; // what was chosen at the top
    t.lv++; if (!material) t.paid += cost;
    if (change.hp) { t.hp = Math.min(change.hp, t.hp + (change.hp - t.hpMax)); t.hpMax = change.hp; }
    return { ok: true, why: [], thing: t };
  }

  /** Taken away by the player: a share of what was paid comes back. */
  function remove(id) {
    const t = things.get(id); if (!t) return 0;
    if (t.unit) { drop(id); return 0; }
    const back = Math.floor(t.paid * P.refund);
    drop(id); if (back) purse.earn(back, t.base.id);
    return back;
  }
  /** Gone (broken): nothing comes back. */
  function drop(id) { const t = things.get(id); if (!t) return; things.delete(id); if (t.unit) t.unit.recall(); if (t.def.way === 'around' && hub) hub.unblock(id); }

  /** What can be done with a thing put (a choice): [{ do, name, cost?, back?, way?, fork?, about? }]. */
  function menu(id) {
    const t = things.get(id); if (!t) return [];
    if (t.unit) return [{ do: 'recall', name: '召回' }];
    const out = []; const fork = !!nextOf(t)?.pick;
    for (const [k, u] of waysOf(t).entries()) out.push({ do: 'upgrade', way: k, fork, name: `${fork ? '分岔：' : ''}升成${u.name || t.def.name}（${t.lv + 2} 级）`, cost: u.cost, about: u.about || '' });
    out.push({ do: 'remove', name: '拆掉', back: Math.floor(t.paid * P.refund) });
    return out;
  }

  return {
    things, refund: P.refund, whereFor, corner, cell, quoteRow, putRow, linked, set onSwap(f) { swap = f; }, routeIssue, obstacle, can, put, move, station, upgrade, remove, drop, menu, nextOf, waysOf, onSpot,
    get free() { return free; },
    reset() { for (const id of [...things.keys()]) drop(id); n = 0; },
  };
}
