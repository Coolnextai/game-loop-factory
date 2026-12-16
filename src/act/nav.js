// Where a body can walk, and a way there (plan SB.3, docs/28 §3: 寻路): a grid of cells (cell m wide) whose
// floors are found by casting rays into the physics world as the search reaches them, so nothing is built up
// front and a level needs no nav data. Made for one size of body: its radius and height (does it fit
// there?), the highest step it climbs (stepUp), the steepest slope it walks (maxSlope) and the drop it will
// step off (drop). A cell can have floors at several heights (under and over a platform); a node is one floor
// of one cell. (First made in 12-11 for the foes, rolled back with that batch's gear and moves; back here as
// the base every walker uses.)
//
// Why a grid from the physics and not a navigation mesh (recast-navigation-js, MIT): a level here is boxes,
// ramps, stairs and terrain already in Rapier; rays into it give the floors where a body really stands, in
// Node (the tests, the solver) and the browser alike, with no wasm to ship in every game and no mesh to bake
// when a thing is put down. What a mesh would add (huge open worlds, jumps between meshes) no game needs yet.
//
//   navs(phys)            -> the level's maps, one per size of body, and what has been put down:
//     .for(body)            the map for a body ({ radius, height, stepUp, maxSlope }), made once
//     .block(key, at, r)    a thing put down (a barricade, a tower, a house): no body walks within r of it;
//     .unblock(key)         every map forgets what it found and ways are looked for again (.version)
//   nav.path(from, to)     -> { points: [[x, y, z], ...], reached } or null
//                             (reached false: no way to `to` was found within maxNodes cells and `reach` m of
//                             the straight way; the points go to the floor nearest it that was)
//   nav.find(from, to)     -> the same search, done a few cells at a time: .step(budget) gives the way once done
//   nav.straight(from, to) -> can the body walk there in a straight line?
//   nav.forbid(p, q)       -> the step from p toward q is left out (a body that tried could not take it)
//
// Bodies, movers and people are looked through (physics: solid); water is not walked into.

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const hyp = (x, z) => Math.hypot(x, z);

const HUBS = new WeakMap();
/** The level's maps (one per size of body) and the things put down that every map keeps out of. */
export function navs(phys) {
  if (HUBS.has(phys)) return HUBS.get(phys);
  const maps = new Map(); const blocks = new Map();
  const hub = {
    version: 0, blocks,
    for(body, opts) {
      const k = `${body.radius.toFixed(2)}|${body.height.toFixed(2)}|${body.stepUp}|${body.maxSlope}|${opts?.drop ?? ''}`;
      if (!maps.has(k)) maps.set(k, createNav(phys, body, { ...opts, blocks }));
      return maps.get(k);
    },
    block(key, at, r) { blocks.set(key, { at: [at[0], at[1] ?? 0, at[2]], r }); hub.version++; for (const m of maps.values()) m.forget(); },
    unblock(key) { if (!blocks.delete(key)) return; hub.version++; for (const m of maps.values()) m.forget(); },
  };
  HUBS.set(phys, hub);
  return hub;
}

export function createNav(phys, { radius, height, stepUp, maxSlope }, { cell = 0.5, drop = 1.0, maxNodes = 1500, reach = 15, blocks = new Map() } = {}) {
  const cosSlope = Math.cos(maxSlope * Math.PI / 180);
  const tanSlope = Math.tan(maxSlope * Math.PI / 180);
  // the most a floor rises from one cell to the next along a slope the body can walk
  const slopeRise = cell * Math.SQRT2 * tanSlope;
  const nodes = new Map(); // key -> node or null
  const edges = new Map(); // node key > direction -> node or null
  const at = (i) => (i + 0.5) * cell;
  const idx = (v) => Math.floor(v / cell);

  /** The floor under (x, top, z), no lower than bottom: { y, normal } or null (none, a mover, water, too steep). */
  function floor(x, top, z, bottom) {
    const hit = phys.ray([x, top, z], [0, -1, 0], top - bottom);
    if (!hit || hit.mover || hit.normal[1] < cosSlope) return null;
    const y = hit.point[1];
    if (phys.waterAt([x, y + 0.05, z]) != null) return null;
    return { y, normal: hit.normal };
  }
  /**
   * Does the body fit standing at (x, y, z)? Only above a step's height: what is lower (the next
   * stair, the rise of a slope under the body's rim) it steps onto, and the way in is tested apart.
   */
  function fits(x, y, z, normal) {
    const tilt = Math.sqrt(Math.max(0, 1 - normal[1] * normal[1])) / Math.max(normal[1], 0.1);
    const lift = Math.max(stepUp, radius * tilt + 0.02);
    return !phys.bodyBlocked([x, y + lift, z], radius * 0.92, height - lift - 0.05, null, true);
  }
  /** Is (x, z) within a thing put down (by the body's radius)? */
  function putAt(x, z) {
    for (const b of blocks.values()) if (hyp(x - b.at[0], z - b.at[2]) < b.r + radius) return true;
    return false;
  }
  function node(ix, iz, f) {
    const key = `${ix},${iz},${Math.round(f.y * 20)}`;
    if (nodes.has(key)) return nodes.get(key);
    const n = !putAt(at(ix), at(iz)) && fits(at(ix), f.y, at(iz), f.normal) ? { key, ix, iz, x: at(ix), z: at(iz), y: f.y, normal: f.normal } : null;
    nodes.set(key, n);
    return n;
  }
  /** The node a body standing (or about to land) at p is on, or null. */
  function nodeAt(p) {
    const ix = idx(p[0]); const iz = idx(p[2]);
    const f = floor(at(ix), p[1] + Math.max(stepUp, 0.3) + 0.1, at(iz), p[1] - 2.5);
    return f ? node(ix, iz, f) : null;
  }
  /** One step from n to the next cell (dx, dz): the node there, or null. */
  function step(n, dx, dz) {
    const ek = `${n.key}>${dx},${dz}`;
    if (edges.has(ek)) return edges.get(ek);
    let m = null;
    const ix = n.ix + dx; const iz = n.iz + dz;
    const top = n.y + Math.max(stepUp, slopeRise) + 0.05;
    const f = floor(at(ix), top, at(iz), n.y - drop - 0.01);
    if (f) {
      const rise = f.y - n.y;
      // up a step onto a flat tread; up onto a slope only along it, not over its side (the floor
      // halfway is halfway up, and tilted)
      const even = () => {
        const mid = floor((n.x + at(ix)) / 2, top, (n.z + at(iz)) / 2, n.y - 0.05);
        return !!mid && Math.abs(mid.y - (n.y + f.y) / 2) < 0.1 && (mid.normal[1] < 0.995 || f.normal[1] < 0.995);
      };
      let ok;
      if (rise <= 0.06) ok = true;
      else if (rise <= stepUp + 0.01 && f.normal[1] > 0.995) ok = true;
      else ok = rise <= slopeRise + 0.01 && even();
      if (ok) {
        // the way between: a ball the body's width, above the floors by a step, meets nothing
        const r = radius * 0.9;
        const y = Math.max(n.y, f.y) + stepUp + r + 0.02;
        const d = [at(ix) - n.x, 0, at(iz) - n.z]; const l = hyp(d[0], d[2]);
        const free = phys.sweepBall([n.x, y, n.z], [d[0] / l, 0, d[2] / l], l, r, null, true);
        if (free >= l - 1e-3) m = node(ix, iz, f);
      }
    }
    edges.set(ek, m);
    return m;
  }

  /**
   * A search for a way from `from` to `to` that goes on where it left off: search.step(budget)
   * looks at up to `budget` more cells and gives the way once it is done (null till then).
   * Null if `from` is not on a floor.
   */
  function find(from, to) {
    const start = nodeAt(from);
    if (!start) return null;
    const goal = [to[0], to[1], to[2]];
    const far = (n) => hyp(n.x - goal[0], n.z - goal[2]) + 2 * Math.abs(n.y - goal[1]);
    const done = (n) => hyp(n.x - goal[0], n.z - goal[2]) < cell * 0.75 && Math.abs(n.y - goal[1]) < 0.6;
    // how far a cell is off the segment from the start to the goal
    const sx = start.x; const sz = start.z; const vx = goal[0] - sx; const vz = goal[2] - sz; const vv = vx * vx + vz * vz || 1;
    const aside = (n) => { const u = Math.max(0, Math.min(1, ((n.x - sx) * vx + (n.z - sz) * vz) / vv)); return hyp(n.x - sx - vx * u, n.z - sz - vz * u); };
    const g = new Map([[start.key, 0]]); const prev = new Map(); const closed = new Set();
    const heap = [[far(start), start]];
    let best = start; let bestFar = far(start); let result = null;
    const finish = (last, reached) => {
      const points = [];
      for (let n = last; n; n = prev.get(n.key)) points.push([n.x, n.y, n.z]);
      points.reverse();
      return (result = { points, reached, goal });
    };
    return {
      goal,
      step(budget = Infinity) {
        if (result) return result;
        for (let k = 0; k < budget; k++) {
          if (!heap.length || closed.size >= maxNodes) return finish(best, false);
          const [, n] = pop(heap);
          if (closed.has(n.key)) continue;
          closed.add(n.key);
          if (done(n)) return finish(n, true);
          const fn = far(n); if (fn < bestFar) { bestFar = fn; best = n; }
          const gn = g.get(n.key);
          for (const [dx, dz] of DIRS) {
            const m = step(n, dx, dz);
            if (!m) continue;
            // no cutting a corner past a cell that cannot be entered
            if (dx && dz && (!step(n, dx, 0) || !step(n, 0, dz))) continue;
            // the search keeps within `reach` m of the straight way there, and leans on the estimate
            // (a way a little longer than the shortest, found looking at far fewer cells)
            if (aside(m) > reach) continue;
            const c = gn + hyp(m.x - n.x, m.z - n.z) + Math.max(0, n.y - m.y - stepUp) * 1.5;
            if (c < (g.get(m.key) ?? Infinity)) { g.set(m.key, c); prev.set(m.key, n); push(heap, [c + far(m) * 1.3, m]); }
          }
        }
        return null;
      },
    };
  }
  const path = (from, to) => find(from, to)?.step() ?? null;

  /** Can the body walk from `from` to `to` in a straight line: floors all along, no wall, no drop beyond `drop`? */
  function straight(from, to) {
    const dx = to[0] - from[0]; const dz = to[2] - from[2]; const l = hyp(dx, dz);
    if (l < 0.05) return Math.abs(to[1] - from[1]) < 0.6;
    for (const b of blocks.values()) {
      // the line passes a thing put down (not one the body already stands at: it walks out of it)
      const u = Math.max(0, Math.min(1, ((b.at[0] - from[0]) * dx + (b.at[2] - from[2]) * dz) / (l * l)));
      const near = hyp(from[0] + dx * u - b.at[0], from[2] + dz * u - b.at[2]);
      if (near < b.r + radius * 0.9 && hyp(from[0] - b.at[0], from[2] - b.at[2]) > b.r + radius) return false;
    }
    const k = Math.ceil(l / 0.4); const u = [dx / l, 0, dz / l]; const seg = l / k;
    const r = radius * 0.9;
    const rise = seg * tanSlope + 0.01;
    let y = from[1];
    for (let i = 1; i <= k; i++) {
      const x = from[0] + u[0] * seg * i; const z = from[2] + u[2] * seg * i;
      const px = from[0] + u[0] * seg * (i - 1); const pz = from[2] + u[2] * seg * (i - 1);
      const top = y + Math.max(stepUp, rise) + 0.05;
      const f = floor(x, top, z, y - drop - 0.01);
      if (!f) return false;
      // the same rule as from cell to cell: up a step onto a flat tread, up a slope along it
      const up = f.y - y;
      if (up > 0.06 && !(up <= stepUp + 0.01 && f.normal[1] > 0.995)) {
        const mid = up <= rise && floor((px + x) / 2, top, (pz + z) / 2, y - 0.05);
        if (!mid || Math.abs(mid.y - (y + f.y) / 2) > 0.1) return false;
      }
      const by = Math.max(y, f.y) + stepUp + r + 0.02;
      if (phys.sweepBall([px, by, pz], u, seg, r, null, true) < seg - 1e-3) return false;
      y = f.y;
    }
    return Math.abs(y - to[1]) < 0.6;
  }

  /** The body could not take the step from p toward q after all: it is left out from now on. */
  function forbid(p, q) {
    const n = nodeAt(p); if (!n) return;
    const dx = Math.sign(idx(q[0]) - n.ix); const dz = Math.sign(idx(q[2]) - n.iz);
    if (dx || dz) edges.set(`${n.key}>${dx},${dz}`, null);
  }

  /** Forgets every floor and step found (a thing was put down or taken away). */
  function forget() { nodes.clear(); edges.clear(); }

  return { path, find, straight, forbid, forget, nodeAt, cell, drop, radius, get size() { return nodes.size; } };
}

// a binary heap of [priority, value]
function push(h, e) {
  h.push(e); let i = h.length - 1;
  while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; }
}
function pop(h) {
  const top = h[0]; const last = h.pop();
  if (h.length) {
    h[0] = last; let i = 0;
    for (;;) {
      const l = 2 * i + 1; const r = l + 1; let s = i;
      if (l < h.length && h[l][0] < h[s][0]) s = l;
      if (r < h.length && h[r][0] < h[s][0]) s = r;
      if (s === i) break; [h[s], h[i]] = [h[i], h[s]]; i = s;
    }
  }
  return top;
}
