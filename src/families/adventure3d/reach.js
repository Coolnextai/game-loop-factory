// Coarse reachability: with the movement the probe measured, which columns of
// the world can the player get to from the spawn, and which objectives?
// Columns are nodes. A node links to a neighbour it can step or climb onto
// (rise <= climb) or drop down to, and, from an edge, to a column across a gap
// the probe crossed (gap width for that drop). Water is a floor only if the
// probe swam. Large solid boxes are platforms on top of their columns.
// It is an estimate from the player's physics only: vents, vehicles, moving
// platforms and other rules can make more reachable, so a game's rules may
// still reach places this misses. It never claims too much on purpose.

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
 * @param {object} env    probeMovement() result: { climb, gap: {0,4,10}, swim }
 * @param {object[]} objectives  [{ id, label, pos: [x, y, z] }]
 * @returns {{ reachable: string[], unreachable: object[], landShare: number, ms: number }}
 */
export function reachability(world, env, objectives = []) {
  const t0 = Date.now();
  const { W, D, cell } = world;
  const n = W * D;
  const h = Float64Array.from(world.heights);
  for (const b of world.boxes) {
    if (b.max[0] - b.min[0] < 1.5 || b.max[2] - b.min[2] < 1.5) continue;
    for (let cz = 0; cz < D; cz++) {
      const z = (cz + 0.5) * cell;
      if (z < b.min[2] || z > b.max[2]) continue;
      for (let cx = 0; cx < W; cx++) {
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
        if (node[j] && !seen[j] && h[j] - hi <= climb) { seen[j] = 1; queue.push(j); }
      }
    }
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
        if (h[j] - hi > climb) continue;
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
    let best = Infinity;
    const r = Math.ceil((3 + Math.max(sx, sz) / 2) / cell);
    const ocx = Math.floor(ox / cell); const ocz = Math.floor(oz / cell);
    let ok = false;
    for (let dz = -r; dz <= r && !ok; dz++) {
      for (let dx = -r; dx <= r && !ok; dx++) {
        const j = ci(ocx + dx, ocz + dz);
        if (j < 0 || !seen[j]) continue;
        const ex = Math.max(0, Math.abs((ocx + dx + 0.5) * cell - ox) - sx / 2);
        const ez = Math.max(0, Math.abs((ocz + dz + 0.5) * cell - oz) - sz / 2);
        const dy = Number.isFinite(oy) ? oy - h[j] : 0;
        if (Math.hypot(ex, ez) <= 3 && dy <= climb + 1.5 && dy + sy >= -3) ok = true;
      }
    }
    if (ok) { reachable.push(o.id); continue; }
    for (let i = 0; i < n; i++) {
      if (!seen[i]) continue;
      const x = ((i % W) + 0.5) * cell; const z = (Math.floor(i / W) + 0.5) * cell;
      best = Math.min(best, Math.hypot(x - ox, z - oz));
    }
    unreachable.push({ id: o.id, label: o.label, pos: o.pos, nearestReachableM: Math.round(best * 10) / 10 });
  }
  return { reachable, unreachable, landShare: land ? Math.round((landSeen / land) * 1000) / 1000 : 0, ms: Date.now() - t0, seen };
}
