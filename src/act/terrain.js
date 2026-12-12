// Terrain (样板关 SP.2, docs/22): a height grid made from a few features, so an island with beaches,
// slopes, cliffs and roads is data a model can write, not hand-placed boxes. Pure: no three.js, no
// Rapier. The physics turns the grid into a triangle mesh, the view into a coloured mesh, and the
// level builder (level.js) puts pieces marked `ground` on top of it.
//
//   { kind: 'terrain', id?, at: [cx, 0, cz], size: [sx, sz], cell?: 2, base?: -6, seed?,
//     noise?: { amp, scale }, colors?: { sand, grass, rock, low },
//     features: [
//       { type: 'island',  at: [x, z], r, h, edge?, wobble? }   a round rise from base to h, its edge
//                                                              edge m wide (a gentle beach when wide, a
//                                                              cliff when narrow); wobble roughens its rim
//       { type: 'plateau', at, size: [w, d] | r, h, edge?, yaw? }   raised to h (the higher wins)
//       { type: 'flat',    at, size | r, h, edge? }               set to h: a town square, a building's lot
//       { type: 'dig',     at, size | r, h, edge? }               lowered to h (a cove, a moat; the lower wins)
//       { type: 'road',    from: [x, z], to: [x, z], w, edge? }   smoothed into a ramp between its ends' heights
//     ] }
// `at` (x, z) of a feature is in world metres. A sea is a water piece around the island (level.js).

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function hash(x, z, seed) { let h = (x * 374761393 + z * 668265263 + seed * 982451653) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function valueNoise(x, z, seed) {
  const xi = Math.floor(x); const zi = Math.floor(z); const fx = x - xi; const fz = z - zi;
  const u = fx * fx * (3 - 2 * fx); const v = fz * fz * (3 - 2 * fz);
  const a = hash(xi, zi, seed); const b = hash(xi + 1, zi, seed); const c = hash(xi, zi + 1, seed); const d = hash(xi + 1, zi + 1, seed);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
const fbm = (x, z, seed) => valueNoise(x, z, seed) * 0.6 + valueNoise(x * 2.1, z * 2.1, seed + 7) * 0.3 + valueNoise(x * 4.3, z * 4.3, seed + 13) * 0.1;

/** How far inside a feature's footprint (x, z) is: > 0 inside, < 0 outside, in metres from its rim. */
function inside(f, x, z, seed) {
  const dx = x - f.at[0]; const dz = z - f.at[1];
  if (f.r != null || !f.size) {
    let r = f.r;
    if (f.wobble) r *= 1 + f.wobble * (fbm(Math.atan2(dz, dx) * 2 + 10, f.r * 0.1, seed + 3) - 0.5) * 2;
    return r - Math.hypot(dx, dz);
  }
  const yaw = (f.yaw || 0) * Math.PI / 180; const c = Math.cos(yaw); const s = Math.sin(yaw);
  const lx = dx * c - dz * s; const lz = dx * s + dz * c;
  return Math.min(f.size[0] / 2 - Math.abs(lx), f.size[1] / 2 - Math.abs(lz));
}
function roadAlong(f, x, z) {
  const [ax, az] = f.from; const [bx, bz] = f.to; const vx = bx - ax; const vz = bz - az;
  const L2 = vx * vx + vz * vz || 1;
  const t = Math.min(1, Math.max(0, ((x - ax) * vx + (z - az) * vz) / L2));
  return { t, d: Math.hypot(x - (ax + vx * t), z - (az + vz * t)) };
}

/** The grid of a terrain piece: { x0, z0, cell, nx, nz, h: Float32Array (nx * nz, row by row along x), at, heightAt(x, z) }. */
export function makeTerrain(p) {
  const cell = p.cell || 2; const [sx, sz] = p.size; const at = p.at || [0, 0, 0];
  const nx = Math.round(sx / cell) + 1; const nz = Math.round(sz / cell) + 1;
  const x0 = at[0] - sx / 2; const z0 = at[2] - sz / 2;
  const base = p.base ?? -6; const seed = p.seed ?? 1;
  const h = new Float32Array(nx * nz).fill(base);
  const feats = p.features || [];
  for (const f of feats) if (!['island', 'plateau', 'flat', 'dig', 'road'].includes(f.type)) throw new Error(`terrain ${p.id || ''}: unknown feature ${f.type}`);
  const at0 = (x, z) => sample({ x0, z0, cell, nx, nz, h }, x, z);
  for (const f of feats) {
    const edge = f.edge ?? (f.type === 'road' ? 3 : 4);
    if (f.type === 'road') {
      // a road follows a straight line from the height at one end to the height at the other
      const ha = at0(f.from[0], f.from[1]); const hb = at0(f.to[0], f.to[1]);
      const next = new Float32Array(h);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const x = x0 + i * cell; const z = z0 + j * cell; const { t, d } = roadAlong(f, x, z);
        const k = 1 - smooth(f.w / 2, f.w / 2 + edge, d);
        if (k > 0) next[j * nx + i] = h[j * nx + i] * (1 - k) + (ha + (hb - ha) * t) * k;
      }
      h.set(next);
      continue;
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + i * cell; const z = z0 + j * cell;
      const k = smooth(0, edge, inside(f, x, z, seed));
      if (k <= 0) continue;
      const n = j * nx + i; const was = h[n]; const to = f.h;
      if (f.type === 'island' || f.type === 'plateau') h[n] = Math.max(was, was + (to - was) * k);
      else if (f.type === 'dig') h[n] = Math.min(was, was + (to - was) * k);
      else h[n] = was + (to - was) * k;
    }
  }
  if (p.noise?.amp) {
    // roughness on land only (above the base), none on flats and roads
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + i * cell; const z = z0 + j * cell; const n = j * nx + i;
      let calm = 0;
      for (const f of feats) {
        if (f.type === 'flat') calm = Math.max(calm, smooth(-4, 0, inside(f, x, z, seed)));
        if (f.type === 'road') calm = Math.max(calm, 1 - smooth(f.w / 2, f.w / 2 + 4, roadAlong(f, x, z).d));
      }
      const land = smooth(base, base + 3, h[n]);
      h[n] += (fbm(x / p.noise.scale, z / p.noise.scale, seed) - 0.5) * 2 * p.noise.amp * land * (1 - calm);
    }
  }
  // paint: how much each grid point is a dirt path (roads) or paving (a feature with paint: 'stone'), 0..1, for the view's colours
  const path = new Float32Array(nx * nz); const stone = new Float32Array(nx * nz);
  for (const f of feats) {
    if (f.type !== 'road' && !f.paint) continue;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + i * cell; const z = z0 + j * cell; const n = j * nx + i;
      const k = f.type === 'road' ? 1 - smooth(f.w / 2 - 0.6, f.w / 2 + 0.8, roadAlong(f, x, z).d) : smooth(-1.5, 0, inside(f, x, z, seed));
      if (f.type === 'road' || f.paint === 'path') path[n] = Math.max(path[n], k); else stone[n] = Math.max(stone[n], k);
    }
  }
  const t = { id: p.id || 'terrain', at, cell, nx, nz, x0, z0, h, base, colors: p.colors || null, paint: { path, stone } };
  t.heightAt = (x, z) => sample(t, x, z);
  t.paintAt = (x, z) => ({ path: sample({ ...t, h: path }, x, z), stone: sample({ ...t, h: stone }, x, z) });
  return t;
}

/** The ground height at (x, z), between the grid's points (the same triangles the physics uses). */
export function sample(t, x, z) {
  const fx = Math.min(t.nx - 1.0001, Math.max(0, (x - t.x0) / t.cell)); const fz = Math.min(t.nz - 1.0001, Math.max(0, (z - t.z0) / t.cell));
  const i = Math.floor(fx); const j = Math.floor(fz); const u = fx - i; const v = fz - j;
  const H = (a, b) => t.h[b * t.nx + a];
  // two triangles per cell, split along the (i, j) - (i + 1, j + 1) diagonal (as in meshOf)
  if (u >= v) return H(i, j) + (H(i + 1, j) - H(i, j)) * u + (H(i + 1, j + 1) - H(i + 1, j)) * v;
  return H(i, j) + (H(i, j + 1) - H(i, j)) * v + (H(i + 1, j + 1) - H(i, j + 1)) * u;
}

/** Triangles of the grid: { vertices: Float32Array (x, y, z), indices: Uint32Array }, wound to face up. */
export function meshOf(t) {
  const vertices = new Float32Array(t.nx * t.nz * 3);
  for (let j = 0; j < t.nz; j++) for (let i = 0; i < t.nx; i++) {
    const n = j * t.nx + i;
    vertices[n * 3] = t.x0 + i * t.cell; vertices[n * 3 + 1] = t.h[n]; vertices[n * 3 + 2] = t.z0 + j * t.cell;
  }
  const indices = new Uint32Array((t.nx - 1) * (t.nz - 1) * 6);
  let k = 0;
  for (let j = 0; j < t.nz - 1; j++) for (let i = 0; i < t.nx - 1; i++) {
    const a = j * t.nx + i; const b = a + 1; const c = a + t.nx; const d = c + 1;
    // (a, d, b) and (a, c, d): counter-clockwise seen from above
    indices.set([a, d, b, a, c, d], k); k += 6;
  }
  return { vertices, indices };
}

/** Slope at (x, z) in degrees. */
export function slopeAt(t, x, z) {
  const e = t.cell * 0.5;
  const dx = (sample(t, x + e, z) - sample(t, x - e, z)) / (2 * e); const dz = (sample(t, x, z + e) - sample(t, x, z - e)) / (2 * e);
  return Math.atan(Math.hypot(dx, dz)) * 180 / Math.PI;
}
