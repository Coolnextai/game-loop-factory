// Coarse reachability: with the movement the probe measured, which columns of
// the world can the player get to from the spawn, and which objectives?
// Columns are nodes. A node links to a neighbour it can step or climb onto
// (rise <= climb) or drop down to, and, from an edge, to a column across a gap
// the probe crossed (gap width for that drop). Water is a floor only if the
// probe swam. Large solid boxes are platforms on top of their columns.
// Routes the rules make (a zipline, a ferry, a vent, a grapple point) are the
// world's "links": { id, from, to, verb, oneWay } with from/to an object id or
// [x, z]. A link starts within 3 m of `from` at about its height and lands at
// `to`. The world stage declares them; the sandbox checks each one by playing
// (worker.js) and only links that carry the player count there.
// A solid object with props.clears (ice the player melts, a door they open) is
// passable and is never a floor.
// Walls the rules forbid climbing (the hero kit's noClimb: ice, hot rock) are
// passed only up to env.step, the height a jump lands on without climbing.
// Anything else the rules do (moving platforms, a vehicle driven anywhere) is
// not seen: this never claims too much on purpose.
import { topAt } from './engine/world.js';

/**
 * Where a link starts and lands: { from: [x, y, z], fromSize, to: [x, y, z], toSize } or
 * { problem } when an end names no object or lies outside the world.
 */
export function linkEnds(world, link) {
  const end = (e, which) => {
    if (typeof e === 'string') {
      const o = world.objects.find((x) => x.id === e);
      if (!o) return { problem: `link ${link.id}: ${which} "${e}" is not an object id` };
      return { pos: o.pos.slice(), size: o.size.slice() };
    }
    if (Array.isArray(e) && e.length >= 2 && e.every(Number.isFinite)) {
      const [x, z] = e.length === 3 ? [e[0], e[2]] : e;
      if (x < 0 || z < 0 || x > world.sizeM[0] || z > world.sizeM[1]) return { problem: `link ${link.id}: ${which} [${e.join(', ')}] is outside the world` };
      return { pos: [x, topAt(world, x, z), z], size: [0, 0, 0] };
    }
    return { problem: `link ${link.id}: ${which} must be an object id or [x, z]` };
  };
  const a = end(link?.from, 'from'); const b = end(link?.to, 'to');
  if (a.problem || b.problem) return { problem: a.problem || b.problem };
  return { from: a.pos, fromSize: a.size, to: b.pos, toSize: b.size };
}

function gapFor(env, drop) {
  const g = env.gap || {};
  const g0 = g[0] ?? 0; const g4 = g[4] ?? g0; const g10 = g[10] ?? g4;
  if (drop < -0.05) return g0 * 0.6; // landing higher than the take-off
  if (drop <= 0) return g0;
  if (drop <= 4) return g0 + (g4 - g0) * (drop / 4);
  if (drop <= 10) return g4 + (g10 - g4) * ((drop - 4) / 6);
  return Math.min(g10 * 2, g10 + Math.max(0, (g10 - g4) / 6) * (drop - 10));
}

/**
 * @param {object} world  loadWorld() result
 * @param {object} env    probeMovement() result: { climb, gap: {0,4,10}, swim }, and
 *                        optionally links: [{ id, from, to, oneWay }] (world links that count),
 *                        noClimb (true, or (x, z) -> true for a wall that cannot be climbed) with
 *                        step (the rise a jump lands on without climbing, m)
 * @param {object[]} objectives  [{ id, label, pos: [x, y, z], size?, range?, rise? }] (range: done from
 *                        that far, m; rise: how far above the ground the player stands on it may be, m)
 * @returns {{ reachable: string[], unreachable: object[], landShare: number, ms: number }}
 */
export function reachability(world, env, objectives = []) {
  const t0 = Date.now();
  const { W, D, cell } = world;
  const n = W * D;
  const h = Float64Array.from(world.heights);
  // an obstacle the player clears (ice that melts, a door that opens: props.clears) is
  // passable, and never a floor
  const clears = new Set(world.objects.filter((o) => o.props?.clears).map((o) => o.id));
  for (const b of world.boxes) {
    if (clears.has(b.id)) continue;
    if (b.max[0] - b.min[0] < 1.5 || b.max[2] - b.min[2] < 1.5) continue;
    // only the columns under the box's footprint (big worlds have thousands of boxes)
    for (let cz = Math.max(0, Math.floor(b.min[2] / cell)); cz <= Math.min(D - 1, Math.floor(b.max[2] / cell)); cz++) {
      const z = (cz + 0.5) * cell;
      if (z < b.min[2] || z > b.max[2]) continue;
      for (let cx = Math.max(0, Math.floor(b.min[0] / cell)); cx <= Math.min(W - 1, Math.floor(b.max[0] / cell)); cx++) {
        const x = (cx + 0.5) * cell;
        if (x >= b.min[0] && x <= b.max[0] && b.max[1] > h[cz * W + cx]) h[cz * W + cx] = b.max[1];
      }
    }
  }
  const wl = world.waterLevel;
  const node = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (h[i] >= wl) node[i] = 1;
    else if (env.swim) { node[i] = 1; h[i] = wl; }
  }
  const climb = (env.climb || 0) + 0.01;
  const ci = (cx, cz) => (cx < 0 || cz < 0 || cx >= W || cz >= D ? -1 : cz * W + cx);
  // a rise above the jump needs a wall the rules let the player climb; the rule is asked about
  // the wall face, just past the edge between the two columns (as the hero kit asks it)
  const banned = env.noClimb === true ? () => true : typeof env.noClimb === 'function' ? env.noClimb : null;
  const step = banned ? Math.min(climb, Math.max(0.55, Number(env.step) || 0) + 0.01) : climb;
  const canRise = (i, j, rise) => {
    if (rise <= step) return true;
    if (rise > climb) return false;
    if (!banned) return true;
    // column centres in cell units; the wall face is where the line enters column j
    const ax = (i % W) + 0.5; const az = Math.floor(i / W) + 0.5;
    const bx = (j % W) + 0.5; const bz = Math.floor(j / W) + 0.5;
    const l = Math.hypot(bx - ax, bz - az) || 1;
    const back = Math.max(0, 0.5 - 0.3 / cell) / l;
    const x = (bx - (bx - ax) * back) * cell; const z = (bz - (bz - az) * back) * cell;
    try { return !banned(x, z); } catch { return true; }
  };
  const sx = Math.min(W - 1, Math.max(0, Math.floor(world.spawn[0] / cell)));
  const sz = Math.min(D - 1, Math.max(0, Math.floor(world.spawn[2] / cell)));
  const start = sz * W + sx;
  node[start] = 1;
  h[start] = Math.max(h[start], world.spawn[1]);

  let maxGap = 0;
  for (const d of [0, 4, 10, 20, 40]) maxGap = Math.max(maxGap, gapFor(env, d));
  const K = Math.min(64, Math.ceil(maxGap / cell) + 1);
  const dirs = [];
  for (let a = 0; a < 16; a++) dirs.push([Math.cos((a * Math.PI) / 8), Math.sin((a * Math.PI) / 8)]);

  // links: columns near a start lead to the columns where it lands
  const jumpsTo = new Map();
  const cellsNear = (p, r, dy) => {
    const out = [];
    const R = Math.ceil(r / cell);
    const px = Math.floor(p[0] / cell); const pz = Math.floor(p[2] / cell);
    for (let dz = -R; dz <= R; dz++) {
      for (let dx = -R; dx <= R; dx++) {
        const j = ci(px + dx, pz + dz);
        if (j < 0 || !node[j]) continue;
        if (Math.hypot((px + dx + 0.5) * cell - p[0], (pz + dz + 0.5) * cell - p[2]) > r) continue;
        if (Math.abs(h[j] - p[1]) <= dy) out.push(j);
      }
    }
    return out;
  };
  const addLink = (from, fromSize, to, toSize) => {
    const starts = cellsNear(from, 3 + Math.max(fromSize[0], fromSize[2]) / 2, 2.5);
    let lands = cellsNear(to, Math.max(cell, Math.max(toSize[0], toSize[2]) / 2 + 1), 3);
    if (!lands.length) { const j = ci(Math.floor(to[0] / cell), Math.floor(to[2] / cell)); if (j >= 0) { node[j] = 1; h[j] = Math.max(h[j], to[1]); lands = [j]; } }
    for (const s of starts) jumpsTo.set(s, [...(jumpsTo.get(s) || []), ...lands]);
  };
  for (const l of env.links || []) {
    const e = linkEnds(world, l);
    if (e.problem) continue;
    addLink(e.from, e.fromSize, e.to, e.toSize);
    if (!l.oneWay) addLink(e.to, e.toSize, e.from, e.fromSize);
  }

  const seen = new Uint8Array(n);
  const queue = [start];
  seen[start] = 1;
  while (queue.length) {
    const i = queue.pop();
    const cx = i % W; const cz = (i - cx) / W;
    const hi = h[i];
    let edge = false;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const j = ci(cx + dx, cz + dz);
        if (j < 0) continue;
        if (!node[j] || h[j] < hi - 0.25) edge = true;
        if (node[j] && !seen[j] && canRise(i, j, h[j] - hi)) { seen[j] = 1; queue.push(j); }
      }
    }
    for (const j of jumpsTo.get(i) || []) if (!seen[j]) { seen[j] = 1; queue.push(j); }
    if (!edge || K < 2) continue;
    // jumps and glides across gaps, from edges only
    for (const [ux, uz] of dirs) {
      let blocked = false;
      for (let k = 2; k <= K && !blocked; k++) {
        const tx = Math.round(cx + ux * k); const tz = Math.round(cz + uz * k);
        const j = ci(tx, tz);
        if (j < 0) break;
        const span = Math.hypot(tx - cx, tz - cz) * cell - cell;
        // the column right before the target must not stick up above the arc
        if (h[j] > hi + climb + 0.5 && k > 1) blocked = true;
        if (!node[j] || seen[j]) continue;
        if (!canRise(i, j, h[j] - hi)) continue;
        if (span <= gapFor(env, hi - h[j])) { seen[j] = 1; queue.push(j); }
      }
    }
  }

  let land = 0; let landSeen = 0;
  for (let i = 0; i < n; i++) if (world.heights[i] >= wl) { land++; if (seen[i]) landSeen++; }

  const reachable = []; const unreachable = [];
  for (const o of objectives) {
    if (!o.pos) continue;
    const [ox, oy, oz] = o.pos;
    // reached when the player stands within 3 m of the object's footprint (a hut to
    // break open is reached from its door, not its centre) and level with some part of it
    const [sx, sy, sz] = Array.isArray(o.size) ? o.size.map((v) => Math.max(0, Number(v) || 0)) : [0, 0, 0];
    // range: an objective done from afar (a letter thrown into a slot, a target shot)
    const range = Number(o.range) > 3 ? Math.min(30, Number(o.range)) : 0;
    let best = Infinity;
    const r = Math.ceil(((range || 3) + Math.max(sx, sz) / 2) / cell);
    const ocx = Math.floor(ox / cell); const ocz = Math.floor(oz / cell);
    let ok = false;
    for (let dz = -r; dz <= r && !ok; dz++) {
      for (let dx = -r; dx <= r && !ok; dx++) {
        const j = ci(ocx + dx, ocz + dz);
        if (j < 0 || !seen[j]) continue;
        const ex = Math.max(0, Math.abs((ocx + dx + 0.5) * cell - ox) - sx / 2);
        const ez = Math.max(0, Math.abs((ocz + dz + 0.5) * cell - oz) - sz / 2);
        const dy = Number.isFinite(oy) ? oy - h[j] : 0;
        if (Math.hypot(ex, ez) <= 3 && dy <= (Number.isFinite(o.rise) ? o.rise : climb + 1.5) && dy + sy >= -3) ok = true;
        // from afar: the gap between the standing player (1.8 m tall) and the object
        else if (range && Math.hypot(Math.hypot(ex, ez), Math.max(0, dy - 1.8, -(dy + sy))) <= range) ok = true;
      }
    }
    if (ok) { reachable.push(o.id); continue; }
    let bestI = -1;
    for (let i = 0; i < n; i++) {
      if (!seen[i]) continue;
      const x = ((i % W) + 0.5) * cell; const z = (Math.floor(i / W) + 0.5) * cell;
      const d = Math.hypot(x - ox, z - oz);
      if (d < best) { best = d; bestI = i; }
    }
    const r1 = (v) => Math.round(v * 10) / 10;
    unreachable.push({
      id: o.id, label: o.label, pos: o.pos, nearestReachableM: r1(best),
      // where that ground is and how high, so the world can see the step it must bridge
      nearest: bestI >= 0 ? [r1(((bestI % W) + 0.5) * cell), r1(h[bestI]), r1((Math.floor(bestI / W) + 0.5) * cell)] : null,
    });
  }
  return { reachable, unreachable, landShare: land ? Math.round((landSeen / land) * 1000) / 1000 : 0, ms: Date.now() - t0, seen };
}
