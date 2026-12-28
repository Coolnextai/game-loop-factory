// Where a body can walk, and a way there (plan SB.3, SB.3b; docs/28 §3: 寻路): Recast and Detour, through
// recast-navigation-js (MIT) — the navigation meshes Unity, Unreal and Godot are built on, not a way-finder of our
// own (the user, 12-16: "你应该不会完全自己写吧，会参考业界最常用的公开的能力吧"; docs/20 §11.2 no. 21).
//
// What is ours is only the glue: the level's solids (boxes, cylinders, ramps, the terrain: level.js) are turned
// into triangles; a navigation mesh is made from them for each size of body (its radius, height, the step it
// climbs, the slope it walks), in tiles with a tile cache, so a thing put down is a temporary obstacle that
// rebuilds only the tiles it stands on; water is such an obstacle from the start (nothing walks into it).
// Movers and people are not in it (they come and go).
//
//   navs(phys)            -> the level's maps, one per size of body, and what has been put down:
//     .for(body)            the map for a body ({ radius, height, stepUp, maxSlope }), made once
//     .block(key, at, r, box?) a thing put down (a barricade, a tower, a house; a shut door): no body walks within r
//                           of it (box { half, yaw }: within that box, at its middle);
//     .unblock(key)         every map rebuilds the tiles it touched (.version counts the changes)
//     .crowds               the maps' crowds (DetourCrowd), stepped by the fight (behave.js)
//   nav.path(from, to)     -> { points: [[x, y, z], ...], reached } or null (from not on the map)
//                             (reached false: no way all the way; the points go as near as there is one)
//   nav.find(from, to)     -> { goal, step() } the same, for a caller that searches a step at a time
//   nav.straight(from, to) -> can the body walk there in a straight line (along the mesh, to the same floor)?
//   nav.nodeAt(p)          -> the point on the map under p, or null
//   nav.closest(p)         -> the point of the map nearest p (a goal off it: as near as there is), or null
//   nav.crowd              -> its DetourCrowd (behave.js: agents steer, the bodies move by the physics)
import { init, NavMeshQuery, Crowd, exportTileCache, importTileCache, Raw } from 'recast-navigation';
import { generateTileCache, createDefaultTileCacheMeshProcess } from 'recast-navigation/generators'; // (the page maps both to one module: act/vendor/recast)

await init();

export const NAV = {
  cs: 0.2, ch: 0.1, // cell size across and up (m)
  tile: 48, // cells a side of a tile (what a thing put down rebuilds)
  obstacles: 512, // things put down (and water) a map can hold
  near: [1.5, 2.5, 1.5], // how far from a point the map is looked for (m)
  agents: 128, // bodies in one crowd
};

const v3 = (p) => ({ x: p[0], y: p[1], z: p[2] });
const a3 = (p) => [p.x, p.y, p.z];

/** The level's solids as triangles (outward faces: recast walks the tops). */
export function trianglesOf(level) {
  const pos = []; const idx = [];
  // a convex piece: its corners, the faces as corner lists; each face turned to face out
  function convex(pts, faces) {
    const b = pos.length / 3; const c = [0, 0, 0];
    for (const p of pts) { pos.push(p[0], p[1], p[2]); c[0] += p[0] / pts.length; c[1] += p[1] / pts.length; c[2] += p[2] / pts.length; }
    for (const f of faces) for (let i = 1; i < f.length - 1; i++) {
      let [p0, p1, p2] = [f[0], f[i], f[i + 1]];
      const A = pts[p0]; const B = pts[p1]; const C = pts[p2];
      const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]]; const w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const m = [(A[0] + B[0] + C[0]) / 3 - c[0], (A[1] + B[1] + C[1]) / 3 - c[1], (A[2] + B[2] + C[2]) / 3 - c[2]];
      if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) [p1, p2] = [p2, p1];
      idx.push(b + p0, b + p1, b + p2);
    }
  }
  const turn = (at, yaw) => (p) => { const c = Math.cos(yaw); const s = Math.sin(yaw); return [at[0] + p[0] * c + p[2] * s, at[1] + p[1], at[2] - p[0] * s + p[2] * c]; };
  const BOX = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [0, 3, 7, 4], [1, 2, 6, 5]];
  for (const s of level.solids) {
    if (s.shape === 'box') {
      const [hx, hy, hz] = s.half; const t = turn(s.at, s.yaw || 0);
      convex([[-hx, 0, -hz], [hx, 0, -hz], [hx, 0, hz], [-hx, 0, hz], [-hx, 2 * hy, -hz], [hx, 2 * hy, -hz], [hx, 2 * hy, hz], [-hx, 2 * hy, hz]].map(t), BOX);
    } else if (s.shape === 'cyl') {
      const n = 12; const pts = [];
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pts.push([s.at[0] + Math.cos(a) * s.r, s.at[1], s.at[2] + Math.sin(a) * s.r]); }
      for (let i = 0; i < n; i++) pts.push([pts[i][0], s.at[1] + s.h, pts[i][2]]);
      const faces = [[...Array(n).keys()], [...Array(n).keys()].map((i) => n + i)];
      for (let i = 0; i < n; i++) faces.push([i, (i + 1) % n, n + (i + 1) % n, n + i]);
      convex(pts, faces);
    } else if (s.shape === 'wedge') {
      // level.js: corners 0..3 the bottom, 4, 5 the high edge at +z
      convex(s.points.map(turn(s.at, s.yaw || 0)), [[0, 1, 3, 2], [0, 1, 5, 4], [2, 3, 5, 4], [0, 2, 4], [1, 3, 5]]);
    } else if (s.shape === 'mesh') {
      const b = pos.length / 3;
      for (const v of s.vertices) pos.push(v);
      for (let i = 0; i < s.indices.length; i += 3) {
        // the terrain's triangles, turned to face up
        const [i0, i1, i2] = [s.indices[i], s.indices[i + 1], s.indices[i + 2]];
        const P = (k) => [s.vertices[k * 3], s.vertices[k * 3 + 1], s.vertices[k * 3 + 2]];
        const A = P(i0); const B = P(i1); const C = P(i2);
        const ny = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]);
        if (ny >= 0) idx.push(b + i0, b + i1, b + i2); else idx.push(b + i0, b + i2, b + i1);
      }
    }
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

// The publisher and game must round to exactly the same cells.
export function navProfile(body) {
  const size = { radius: Math.ceil(body.radius / NAV.cs - 0.01) * NAV.cs, height: Math.ceil(body.height / 0.3 - 0.01) * 0.3, stepUp: Math.floor((body.stepUp + 0.01) / NAV.ch) * NAV.ch, maxSlope: Math.min(45, Math.round(body.maxSlope / 5) * 5) }; // a route keeps to easy ground, whoever can scramble steeper
  const k = `${size.radius.toFixed(2)}|${size.height.toFixed(2)}|${size.stepUp.toFixed(2)}|${size.maxSlope}`;
  return { key: k, size };
}

// Hash the coordinates consumed by Recast, not the level name. Edits, a
// different seed or construction in a save can change walkable ground.
// This is an invalidation key only. Archive integrity is checked by fetch.
export function navStamp(tris) {
  let h = 2166136261;
  for (const a of [new Uint32Array(tris.positions.buffer), tris.indices]) {
    h = Math.imul(h ^ a.length, 16777619);
    for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619);
  }
  return [1, NAV.cs, NAV.ch, NAV.tile, NAV.obstacles, h >>> 0].join('/');
}

const HUBS = new WeakMap();
/** The level's maps (one per size of body) and the things put down that every map keeps out of. */
export function navs(phys) {
  if (HUBS.has(phys)) return HUBS.get(phys);
  const level = phys.level;
  let tris = null, stamp = null;
  const maps = new Map(); const terrainOnly = new Map(); const blocks = new Map();
  const hub = {
    version: 0, blocks, crowds: [],
    stats: { restored: 0, generated: 0 },
    stamp() {
      tris ||= trianglesOf(level);
      return stamp ??= navStamp(tris);
    },
    restore(expected, rows) {
      if (hub.stamp() !== expected) return false;
      for (const { size, overBodies, data } of rows) {
        const cache = overBodies ? terrainOnly : maps;
        const { key } = navProfile(size);
        if (cache.has(key)) continue;
        if (!data) {
          // A failed optional download must not leave the first click or
          // wave paying for generation. Only warm verified, matching maps.
          hub.for(size,{overBodies});
          continue;
        }
        const m = createNav(tris, level, size, overBodies ? new Map() : blocks, data);
        cache.set(key, m);
        hub.crowds.push(m.crowd);
        hub.stats.restored++;
      }
      return true;
    },
    // Dropping the WeakMap key does not release Detour's native allocations.
    // No crowd or navigation query may outlive the mesh it reads.
    dispose() {
      if (HUBS.get(phys) !== hub) return;
      for (const cache of [maps, terrainOnly]) {
        for (const map of cache.values()) map.dispose();
        cache.clear();
      }
      blocks.clear(); hub.crowds.length = 0; tris = null;
      HUBS.delete(phys);
    },
    for(body, { overBodies = false } = {}) {
      // A flier can cross a wall placed on a lane. It still has to go around a
      // trunk or a building. Keep that crowd independent of ground obstacles.
      const cache = overBodies ? terrainOnly : maps;
      const { key: k, size } = navProfile(body);
      if (!cache.has(k)) {
        tris ||= trianglesOf(level);
        const m = createNav(tris, level, size, overBodies ? new Map() : blocks);
        hub.stats.generated++;
        cache.set(k, m); if (m.crowd) hub.crowds.push(m.crowd);
      }
      return cache.get(k);
    },
    block(key, at, r, box = null) { if (blocks.has(key)) hub.unblock(key); blocks.set(key, { at: [at[0], at[1] ?? 0, at[2]], r, box }); for (const m of maps.values()) m.put(key, blocks.get(key)); hub.version++; },
    unblock(key) { if (!blocks.delete(key)) return; for (const m of maps.values()) m.take(key); hub.version++; },
  };
  HUBS.set(phys, hub);
  return hub;
}

function generate(tris, { radius, height, stepUp, maxSlope, maxSimplificationError }) {
  const { cs, ch } = NAV;
  const cfg = {
    cs, ch, tileSize: NAV.tile, expectedLayersPerTile: 6, maxObstacles: NAV.obstacles,
    walkableRadius: Math.max(1, Math.round(radius / cs)), walkableHeight: Math.ceil(height / ch - 0.01),
    walkableClimb: Math.round(stepUp / ch), walkableSlopeAngle: maxSlope,
  };
  if (maxSimplificationError !== undefined) cfg.maxSimplificationError = maxSimplificationError;
  const made = generateTileCache(tris.positions, tris.indices, cfg);
  if (!made.success) throw new Error(`寻路：导航网格没建成（${made.error || '?'}）`);
  return made;
}

// Only bake the immutable mesh. Never copy obstacles, agents or query state.
export function bakeNav(tris, size) {
  const { navMesh, tileCache } = generate(tris, size);
  try { return exportTileCache(navMesh, tileCache); }
  finally { tileCache.destroy(); navMesh.destroy(); }
}

/** One body's map: a Recast navigation mesh in tiles, with its tile cache, a query and a crowd (Detour). */
export function createNav(tris, level, size, blocks = new Map(), data = null) {
  const { radius, height } = size;
  const process = data && createDefaultTileCacheMeshProcess();
  const made = data ? importTileCache(data, process) : generate(tris, size);
  const { navMesh, tileCache } = made;
  const query = new NavMeshQuery(navMesh);
  const half = v3(NAV.near);
  const settle = () => { for (let i = 0; i < 64; i++) if (tileCache.update(navMesh).upToDate) break; };
  const held = new Map(); // key -> obstacle
  function put(key, b) {
    // (the cache does not shrink a thing by the body, as the mesh is: grown here, the body's edge keeps out)
    const o = b.box
      ? tileCache.addBoxObstacle(v3(b.at), v3([b.box.half[0] + radius, b.box.half[1], b.box.half[2] + radius]), b.box.yaw || 0) // (yaw the level's way)
      : tileCache.addCylinderObstacle(v3([b.at[0], b.at[1] - 0.5, b.at[2]]), b.r + radius, Math.max(2, height + 0.5));
    if (o.success) held.set(key, o.obstacle);
    settle();
  }
  function take(key) { const o = held.get(key); if (!o) return; tileCache.removeObstacle(o); held.delete(key); settle(); }
  // water: nothing walks into it (a lake, the sea under a pier: only the floor under its surface)
  for (const w of level.waters || []) {
    const c = [(w.min[0] + w.max[0]) / 2, (w.min[1] + w.max[1]) / 2, (w.min[2] + w.max[2]) / 2];
    // Detour takes a centre and half-extents. Extend below the lake bed, keeping
    // the top at the surface. Starting at minY left shallow floors walkable on
    // the mesh, so the body stopped at the shore while its route went straight on.
    tileCache.addBoxObstacle(v3([c[0], c[1] - 3, c[2]]),
      v3([(w.max[0] - w.min[0]) / 2 + radius, (w.max[1] - w.min[1]) / 2 + 3, (w.max[2] - w.min[2]) / 2 + radius]), 0);
  }
  for (const [k, b] of blocks) put(k, b);
  settle();

  const onMap = (p) => { const r = query.findClosestPoint(v3(p), { halfExtents: half }); return r.success && r.polyRef ? r : null; };
  const reachedTo = (last, to) => Math.hypot(last[0] - to[0], last[2] - to[2]) < 0.75 && Math.abs(last[1] - to[1]) < 0.9;

  function path(from, to) {
    if (!onMap(from)) return null;
    const r = query.computePath(v3(from), v3(to), { halfExtents: half, maxPathPolys: 1024 });
    if (!r.success || !r.path.length) {
      // the goal is off the map (on a crate, in water): as near as the map goes towards it
      const end = query.findClosestPoint(v3(to), { halfExtents: { x: 6, y: 30, z: 6 } }); // (the goal fell: the edge above it)
      if (!end.success || !end.polyRef) return { points: [[...from]], reached: false };
      const r2 = query.computePath(v3(from), end.point, { halfExtents: half, maxPathPolys: 1024 });
      return { points: r2.success && r2.path.length ? r2.path.map(a3) : [[...from]], reached: false };
    }
    const points = r.path.map(a3);
    return { points, reached: reachedTo(points.at(-1), to) };
  }

  function straight(from, to) {
    const a = onMap(from); const b = onMap(to);
    if (!a || !b) return false;
    if (Math.abs(b.point.y - to[1]) > 0.9) return false;
    const r = query.raycast(a.polyRef, a.point, b.point); // t huge: nothing hit on the way
    if (!r.success || r.t < 1) return false;
    // the ray reads only across (a floor under a balcony reaches it too): the way there must be that line
    const w = query.computePath(a.point, b.point, { halfExtents: half, maxPathPolys: 256 });
    return w.success && w.path.length <= 2 && Math.abs(w.path.at(-1).y - b.point.y) < 0.5;
  }

  const crowd = new Crowd(navMesh, { maxAgents: NAV.agents, maxAgentRadius: Math.max(1, radius * 3) });
  let disposed = false;

  return {
    path, straight, put, take, query, crowd, radius, cell: NAV.cs,
    dispose() {
      if (disposed) return;
      disposed = true;
      crowd.destroy(); query.destroy(); tileCache.destroy(); navMesh.destroy();
      if (process) {
        Raw.destroy(made.allocator); Raw.destroy(made.compressor); Raw.destroy(process.raw);
      }
    },
    find: (from, to) => ({ goal: [...to], step: () => path(from, to) }),
    nodeAt: (p) => { const r = onMap(p); return r ? { x: r.point.x, y: r.point.y, z: r.point.z } : null; },
    /** The point of the map nearest p (its edge above one fallen, the shore by one in water), or null. */
    closest: (p) => { const r = query.findClosestPoint(v3(p), { halfExtents: { x: 6, y: 30, z: 6 } }); return r.success && r.polyRef ? a3(r.point) : null; },
    forbid() {}, forget() {},
    get size() { return held.size; },
  };
}
