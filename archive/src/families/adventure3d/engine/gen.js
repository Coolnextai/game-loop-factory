// World generation for big worlds: a model writes a blueprint of a few dozen
// lines (biomes, landforms, kinds of things and where they grow, kinds of
// places and how many) and this file expands it, deterministically, into
// hundreds of thousands of columns and thousands of objects. Same blueprint,
// same world, in Node and in the browser.
//
// Blueprint parts (all optional; see world.js for the whole spec):
//   biomes:  [{ id, name, at: [[x, z], ...], height, amp, scale, ridged?, material, rock?, top?: { material, above }, shore? }]
//            each column belongs to the nearest seed point (borders wobble by `borders.warp` meters)
//            and its ground is height + amp * noise(scale); borders blend over `borders.blend` meters
//   borders: { warp: 70, blend: 24 }
//   kinds:   { <kind>: { shape, color, name } }  how each kind of object looks (shape: see SHAPES)
//   sites:   [{ id, name, count | at, biomes?, spacing?, landmark?, maxRelief?, parts: [{ kind, at: [dx, dz] | [dx, dy, dz], size, solid?, color?, shape?, props? }] }]
//            a kind of place, stamped `count` times on flattened ground (or at the given points)
//   scatter: [{ kind, count | density, biomes?, spacing?, size | { min, max }, solid?, color?, shape?, props?,
//               minHeight?, maxHeight?, maxSlope?, water?: 'avoid' | 'only' | 'any', clump?: { count, radius } }]
//            things that grow or lie around: density is per hectare (10 000 m2) of matching land
import { clamp } from './core.js';

export const SHAPES = ['box', 'tree', 'pine', 'bush', 'rock', 'pillar', 'cone', 'dome', 'crystal', 'hut', 'tower', 'ring', 'flat'];
export const MAX_SCATTER = 16000;

// ---- deterministic noise and randomness

export function hash2(x, z, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (((h ^ (h >>> 16)) >>> 0) / 4294967295) * 2 - 1;
}

/** Smooth value noise in [-1, 1]. */
export function valueNoise(x, z, seed) {
  const x0 = Math.floor(x); const z0 = Math.floor(z);
  const fx = x - x0; const fz = z - z0;
  const sx = fx * fx * (3 - 2 * fx); const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(x0, z0, seed); const b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed); const d = hash2(x0 + 1, z0 + 1, seed);
  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sz;
}

/** Fractal noise in about [-1, 1]: 4 octaves of value noise. */
export function fbm(x, z, seed, octaves = 4) {
  let s = 0; let amp = 1; let f = 1; let norm = 0;
  for (let k = 0; k < octaves; k++) {
    s += amp * valueNoise(x * f, z * f, seed + k * 101);
    norm += amp; amp *= 0.5; f *= 2.03;
  }
  return s / norm;
}

/** Ridged noise in [0, 1]: sharp crests where value noise crosses zero. */
export function ridged(x, z, seed, octaves = 4) {
  let s = 0; let amp = 1; let f = 1; let norm = 0;
  for (let k = 0; k < octaves; k++) {
    const n = 1 - Math.abs(valueNoise(x * f, z * f, seed + k * 131));
    s += amp * n * n;
    norm += amp; amp *= 0.5; f *= 2.07;
  }
  return s / norm;
}

/** A seeded random generator returning [0, 1). */
export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const smooth = (t) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };

function polyDist(x, z, pts) {
  let best = Infinity;
  for (let k = 0; k + 1 < pts.length; k++) {
    const [ax, az] = pts[k]; const [bx, bz] = pts[k + 1];
    const dx = bx - ax; const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1) : 0;
    const d = Math.hypot(x - (ax + t * dx), z - (az + t * dz));
    if (d < best) best = d;
  }
  return best;
}

// ---- biomes: which biome every column is in, and its ground

function biomeGround(b, k, x, z) {
  const sc = Math.max(4, b.scale ?? 40);
  const n = b.ridged ? ridged(x / sc, z / sc, 7000 + k * 17) * 2 - 1 : fbm(x / sc, z / sc, 5000 + k * 17);
  return (b.height ?? 1) + (b.amp ?? 2) * n;
}

/**
 * Fill heights, materials and the biome of every column from spec.biomes.
 * w: { W, D, cell, heights, setMat, biome (array) }.
 */
export function applyBiomes(w, spec) {
  const biomes = spec.biomes || [];
  if (!biomes.length) return;
  const seeds = [];
  biomes.forEach((b, k) => { for (const p of b.at || []) seeds.push({ k, x: p[0], z: p[1] }); });
  if (!seeds.length) return;
  const warp = spec.borders?.warp ?? 70;
  const blend = Math.max(1, spec.borders?.blend ?? 24);
  const { W, D, cell } = w;
  for (let cz = 0; cz < D; cz++) {
    for (let cx = 0; cx < W; cx++) {
      const i = cz * W + cx;
      const x = (cx + 0.5) * cell; const z = (cz + 0.5) * cell;
      const wx = x + warp * (fbm(x / 220, z / 220, 11, 3) + 0.35 * valueNoise(x / 55, z / 55, 13));
      const wz = z + warp * (fbm(x / 220, z / 220, 23, 3) + 0.35 * valueNoise(x / 55, z / 55, 29));
      let d1 = Infinity; let k1 = 0; let d2 = Infinity; let k2 = 0;
      for (const s of seeds) {
        const d = Math.hypot(wx - s.x, wz - s.z);
        if (d < d1) {
          if (s.k !== k1) { d2 = d1; k2 = k1; }
          d1 = d; k1 = s.k;
        } else if (d < d2 && s.k !== k1) { d2 = d; k2 = s.k; }
      }
      w.biome[i] = k1;
      let h = biomeGround(biomes[k1], k1, x, z);
      if (d2 < Infinity && d2 - d1 < blend) {
        const t = 0.5 + 0.5 * smooth((d2 - d1) / blend);
        h = h * t + biomeGround(biomes[k2], k2, x, z) * (1 - t);
      }
      w.heights[i] = h;
      if (biomes[k1].material) w.setMat(i, biomes[k1].material, true);
    }
  }
}

/** After the terrain ops: rock on steep slopes, snow (top) up high, shore near the water; columns an op painted keep their paint. */
export function paintBiomes(w, spec) {
  const biomes = spec.biomes || [];
  if (!biomes.length) return;
  const { W, D, cell, heights } = w;
  const water = spec.waterLevel ?? -1000;
  for (let cz = 0; cz < D; cz++) {
    for (let cx = 0; cx < W; cx++) {
      const i = cz * W + cx;
      if (w.painted[i]) continue;
      const b = biomes[w.biome[i]];
      if (!b) continue;
      const h = heights[i];
      if (b.top?.material && h >= (b.top.above ?? 1e9)) { w.setMat(i, b.top.material, true); continue; }
      if (b.rock && slopeAt(w, cx, cz) >= (b.rockSlope ?? 0.9)) { w.setMat(i, b.rock, true); continue; }
      if (b.shore && h < water + 1.2 && h >= water - 0.6) w.setMat(i, b.shore, true);
    }
  }
}

/** Steepest rise to a neighbour, meters per meter. */
export function slopeAt(w, cx, cz) {
  const { W, D, cell, heights } = w;
  const h = heights[cz * W + cx];
  let m = 0;
  if (cx > 0) m = Math.max(m, Math.abs(heights[cz * W + cx - 1] - h));
  if (cx < W - 1) m = Math.max(m, Math.abs(heights[cz * W + cx + 1] - h));
  if (cz > 0) m = Math.max(m, Math.abs(heights[(cz - 1) * W + cx] - h));
  if (cz < D - 1) m = Math.max(m, Math.abs(heights[(cz + 1) * W + cx] - h));
  return m / cell;
}

// ---- landform ops for big worlds (added to world.js OPS)

export const GEN_OPS = {
  // a peak: rises to `height` above the ground at its center, rough with ridges
  mountain(w, op) {
    const [cx, cz] = op.center; const r = Math.max(4, op.radius ?? 60); const hgt = op.height ?? 30;
    const seed = op.seed ?? 3;
    w.forEach((i, x, z) => {
      const d = Math.hypot(x - cx, z - cz);
      if (d >= r) return;
      const fall = (1 - smooth(d / r)) ** 1.4;
      const rough = op.ridged === false ? 0.85 + 0.15 * fbm(x / 30, z / 30, seed) : 0.55 + 0.45 * ridged(x / (r * 0.45), z / (r * 0.45), seed);
      w.heights[i] += hgt * fall * rough;
      if (op.material && fall > 0.25) w.setMat(i, op.material);
    });
  },
  // a mountain range along a line
  range(w, op) {
    const pts = op.points || []; const half = Math.max(2, (op.width ?? 60) / 2); const hgt = op.height ?? 25;
    const seed = op.seed ?? 5;
    w.forEach((i, x, z) => {
      const d = polyDist(x, z, pts);
      if (d >= half) return;
      const fall = 1 - smooth(d / half);
      w.heights[i] += hgt * fall * (0.5 + 0.5 * ridged(x / (half * 0.9), z / (half * 0.9), seed));
      if (op.material && fall > 0.3) w.setMat(i, op.material);
    });
  },
  // a river channel cut down below the water level, with sloping banks
  river(w, op) {
    const pts = op.points || []; const half = Math.max(1, (op.width ?? 10) / 2); const bank = Math.max(0, op.bank ?? 8);
    const bed = (w.waterLevel ?? 0) - (op.depth ?? 1.5);
    w.forEach((i, x, z) => {
      const d = polyDist(x, z, pts) + 3 * valueNoise(x / 25, z / 25, 77);
      if (d >= half + bank) return;
      if (d < half) {
        w.heights[i] = Math.min(w.heights[i], bed);
        if (op.material) w.setMat(i, op.material);
      } else {
        const t = smooth((d - half) / Math.max(1, bank));
        const shoreH = (w.waterLevel ?? 0) + 0.4;
        w.heights[i] = Math.min(w.heights[i], shoreH + (w.heights[i] - shoreH) * t);
        if (op.bankMaterial && w.heights[i] < (w.waterLevel ?? 0) + 2) w.setMat(i, op.bankMaterial);
      }
    });
  },
  // sink the edges of the world into the sea: the world becomes an island
  coast(w, op) {
    const width = Math.max(4, op.width ?? 80); const depth = op.depth ?? 4; const wob = op.wobble ?? 30;
    const [SX, SZ] = [w.W * w.cell, w.D * w.cell];
    const sea = (w.waterLevel ?? 0) - depth;
    w.forEach((i, x, z) => {
      const e = Math.min(x, z, SX - x, SZ - z) + wob * fbm(x / 90, z / 90, 41, 3);
      if (e >= width) return;
      const t = smooth(e / width);
      w.heights[i] = sea + (w.heights[i] - sea) * t;
      if (op.beach && w.heights[i] < (w.waterLevel ?? 0) + 1 && w.heights[i] > (w.waterLevel ?? 0) - 1) w.setMat(i, op.beach);
    });
  },
  // a crater or caldera: a ring wall around a dug bowl
  crater(w, op) {
    const [cx, cz] = op.center; const r = Math.max(4, op.radius ?? 30);
    const rim = op.rim ?? 8; const depth = op.depth ?? 6;
    w.forEach((i, x, z) => {
      const d = Math.hypot(x - cx, z - cz);
      if (d > r * 1.6) return;
      const ring = Math.exp(-(((d - r) / (r * 0.25)) ** 2));
      const bowl = d < r ? (1 - smooth(d / r)) : 0;
      w.heights[i] += rim * ring - depth * bowl;
      if (op.material && d < r * 1.2) w.setMat(i, op.material);
    });
  },
  // paint by rule: height, slope, biome or noise
  paintBy(w, op) {
    const biomeIdx = op.biome != null ? w.biomeIds.indexOf(op.biome) : -1;
    w.forEachCell((i, cx, cz, x, z) => {
      const h = w.heights[i];
      if (op.above != null && h < op.above) return;
      if (op.below != null && h >= op.below) return;
      if (biomeIdx >= 0 && w.biome[i] !== biomeIdx) return;
      if (op.slopeAbove != null && slopeAt(w, cx, cz) < op.slopeAbove) return;
      if (op.slopeBelow != null && slopeAt(w, cx, cz) >= op.slopeBelow) return;
      if (op.noise && fbm(x / (op.noise.scale ?? 30), z / (op.noise.scale ?? 30), op.noise.seed ?? 9) < (op.noise.above ?? 0)) return;
      w.setMat(i, op.material);
    });
  },
};

// ---- places and things

const ROT = [[1, 0], [0, 1], [-1, 0], [0, -1]];

function sizeOf(spec, rnd) {
  if (Array.isArray(spec)) return spec.slice();
  const lo = spec?.min || [1, 1, 1]; const hi = spec?.max || lo;
  const t = rnd();
  return lo.map((v, k) => v + (hi[k] - v) * t);
}

/**
 * Stamp the blueprint's sites on the built heightfield (flattening their ground) and return
 * { objects, places }. w: { W, D, cell, heights, biome, biomeIds, waterLevel, ground(x, z), spawn }.
 * A site with the id of a hand-placed object is that object first: its first place is where the
 * object stands (nothing stamped there), the rest are placed as usual. So a site and an object
 * that share an id are one place, whichever of the two the rules look up.
 */
// the first minutes: a newcomer who walks anywhere from the spawn comes on a few places. Sites that
// repeat (count 2 or more, not placed by hand) put their first places in a ring round the spawn,
// up to NEAR_PLACES in all, each under its own rules (biomes, ground, spacing); what finds no room
// there goes anywhere, as the rest do
export const NEAR_PLACES = 4;
export const NEAR_M = 130;

export function placeSites(w, spec, rnd) {
  const objects = []; const places = [];
  let nearLeft = NEAR_PLACES;
  // hand-placed objects keep a clear ring: sites never stamp over them
  const taken = (spec.objects || []).filter((o) => Array.isArray(o.pos) && Array.isArray(o.size)).map((o) => ({
    x: o.pos[0], z: o.pos.length === 3 ? o.pos[2] : o.pos[1], r: Math.max(o.size[0], o.size[2]) / 2 + 24, site: null,
  }));
  const [SX, SZ] = [w.W * w.cell, w.D * w.cell];
  const spawn = spec.spawn || [SX / 2, SZ / 2];
  for (const site of spec.sites || []) {
    const parts = site.parts || [];
    let R = 2;
    for (const p of parts) {
      const [dx, dz] = p.at?.length === 3 ? [p.at[0], p.at[2]] : (p.at || [0, 0]);
      const s = Array.isArray(p.size) ? p.size : (p.size?.max || [1, 1, 1]);
      R = Math.max(R, Math.hypot(dx, dz) + Math.max(s[0], s[2]) / 2 + 1);
    }
    const biomeSet = site.biomes?.length ? new Set(site.biomes.map((b) => w.biomeIds.indexOf(b)).filter((k) => k >= 0)) : null;
    const spacing = site.spacing ?? 80;
    const want = site.at?.length ? site.at.length : Math.max(0, Math.min(60, site.count ?? 1));
    let n = 0;
    const same = (spec.objects || []).find((o) => o?.id === site.id && Array.isArray(o.pos));
    if (same && !site.at?.length && want > 0) {
      const [ox, oz] = same.pos.length === 3 ? [same.pos[0], same.pos[2]] : same.pos;
      const oy = same.pos.length === 3 ? same.pos[1] : w.ground(ox, oz);
      n++;
      places.push({ id: `${site.id}-1`, site: site.id, name: (Array.isArray(site.names) && typeof site.names[0] === 'string' && site.names[0]) || site.name || site.id, pos: [ox, oy, oz], radius: Math.max(4, ...(same.size || [8, 8, 8]).filter((_, k) => k !== 1).map((v) => v / 2)), landmark: !!site.landmark, parts: [same.id] });
    }
    // when the ground has no room as asked, ask less before the checks send the whole
    // world back: half the spacing and twice the relief, then no spacing beyond not
    // overlapping and three times the relief; a site with no place at all then takes
    // dry ground in any biome. A later pass never moves what an earlier one placed, and
    // a site added after the others does not move theirs.
    const relief = site.maxRelief ?? 8;
    const passes = [];
    const nearWant = !site.at?.length && !same && want >= 2 ? Math.min(2, Math.ceil(want / 2), nearLeft) : 0;
    const nearFrom = Math.max(40, R + 20);
    if (nearWant && nearFrom < NEAR_M) passes.push({ spacing, relief, biomes: biomeSet, near: nearWant });
    passes.push({ spacing, relief, biomes: biomeSet });
    if (!site.at?.length) passes.push({ spacing: spacing / 2, relief: relief * 2, biomes: biomeSet }, { spacing: 0, relief: relief * 3, biomes: biomeSet, anyIfNone: true });
    for (const pass of passes) {
      const biomes = pass.anyIfNone && n === 0 ? null : pass.biomes;
      const upTo = pass.near ? Math.min(want, n + pass.near) : want;
      const before = n;
      for (let tries = 0; n < upTo && tries < (pass.near ? pass.near * 60 : want * 80 + 40); tries++) {
        let x; let z;
        const fixed = site.at?.length ? site.at[n] : null;
        if (fixed) { [x, z] = fixed; } else if (pass.near) {
          const a = rnd() * Math.PI * 2; const d = nearFrom + rnd() * (NEAR_M - nearFrom);
          x = spawn[0] + Math.sin(a) * d; z = spawn[1] + Math.cos(a) * d;
          if (x < R + 4 || z < R + 4 || x > SX - R - 4 || z > SZ - R - 4) continue;
        } else {
          x = R + 4 + rnd() * (SX - 2 * R - 8);
          z = R + 4 + rnd() * (SZ - 2 * R - 8);
        }
        if (!fixed) {
          const ci = cellOf(w, x, z);
          if (ci < 0) continue;
          if (biomes && !biomes.has(w.biome[ci])) continue;
          if (Math.hypot(x - spawn[0], z - spawn[1]) < R + 8) continue;
          if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < Math.max(t.site === site.id ? pass.spacing : 0, t.r + R + 6))) continue;
        }
        // ground: every sample of the footprint above water, relief small enough to flatten
        const samples = [[x, z]];
        for (let a = 0; a < 8; a++) samples.push([x + Math.cos(a * Math.PI / 4) * R, z + Math.sin(a * Math.PI / 4) * R]);
        const hs = samples.map(([sx, sz]) => w.ground(sx, sz));
        if (!fixed && (hs.some((h) => h < w.waterLevel + 0.4 || h > 1e3) || Math.max(...hs) - Math.min(...hs) > pass.relief)) continue;
        const H = Math.round(hs.slice().sort((a, b) => a - b)[4] * 2) / 2;
        if (site.flatten !== false) flatten(w, x, z, R, H);
        const rot = site.rotate === false ? ROT[0] : ROT[Math.floor(rnd() * 4)];
        n++;
        const pid = `${site.id}-${n}`;
        const ids = [];
        parts.forEach((p, k) => {
          const at = p.at || [0, 0];
          const [dx, dy, dz] = at.length === 3 ? at : [at[0], null, at[1]];
          const rx = dx * rot[0] - dz * rot[1]; const rz = dx * rot[1] + dz * rot[0];
          let size = sizeOf(p.size || [1, 1, 1], rnd);
          if (rot[1] !== 0) size = [size[2], size[1], size[0]];
          const px = x + rx; const pz = z + rz;
          const id = `${pid}-${k + 1}`;
          ids.push(id);
          objects.push({
            id, kind: p.kind, pos: dy == null ? [px, pz] : [px, H + dy, pz], size, solid: p.solid !== false,
            color: p.color, shape: p.shape, props: { ...(p.props || {}), site: pid },
          });
        });
        taken.push({ x, z, r: R, site: site.id });
        places.push({ id: pid, site: site.id, name: (Array.isArray(site.names) && typeof site.names[n - 1] === 'string' && site.names[n - 1]) || site.name || site.id, pos: [x, H, z], radius: R, landmark: !!site.landmark, parts: ids });
      }
      if (pass.near) nearLeft -= n - before;
    }
  }
  return { objects, places, taken };
}

function cellOf(w, x, z) {
  const cx = Math.floor(x / w.cell); const cz = Math.floor(z / w.cell);
  if (cx < 0 || cz < 0 || cx >= w.W || cz >= w.D) return -1;
  return cz * w.W + cx;
}

function flatten(w, x, z, R, H) {
  const reach = R + 5;
  const c = w.cell;
  for (let cz = Math.max(0, Math.floor((z - reach) / c)); cz <= Math.min(w.D - 1, Math.floor((z + reach) / c)); cz++) {
    for (let cx = Math.max(0, Math.floor((x - reach) / c)); cx <= Math.min(w.W - 1, Math.floor((x + reach) / c)); cx++) {
      const d = Math.hypot((cx + 0.5) * c - x, (cz + 0.5) * c - z);
      if (d > reach) continue;
      const i = cz * w.W + cx;
      const k = d <= R ? 0 : smooth((d - R) / 5);
      w.heights[i] = H * (1 - k) + w.heights[i] * k;
    }
  }
}

/** Scatter the blueprint's things; avoids sites, the spawn and hand-placed objects. Returns objects. */
export function scatterThings(w, spec, rnd, taken, usedIds) {
  const out = [];
  const [SX, SZ] = [w.W * w.cell, w.D * w.cell];
  const spawn = spec.spawn || [SX / 2, SZ / 2];
  // land columns per biome, for densities
  const landCount = new Map();
  for (let i = 0; i < w.heights.length; i++) if (w.heights[i] >= w.waterLevel + 0.2) landCount.set(w.biome[i], (landCount.get(w.biome[i]) || 0) + 1);
  for (const sc of spec.scatter || []) {
    if (out.length >= MAX_SCATTER) break;
    const biomeSet = sc.biomes?.length ? new Set(sc.biomes.map((b) => w.biomeIds.indexOf(b)).filter((k) => k >= 0)) : null;
    let want = sc.count ?? 0;
    if (sc.density != null) {
      let cols = 0;
      for (const [k, c] of landCount) if (!biomeSet || biomeSet.has(k)) cols += c;
      want = Math.round((cols * w.cell * w.cell / 10000) * sc.density);
    }
    want = Math.max(0, Math.min(want, 4000, MAX_SCATTER - out.length));
    const spacing = Math.max(0.5, sc.spacing ?? 3);
    const grid = new Map();
    const key = (gx, gz) => gx * 73856093 ^ gz * 19349663;
    const near = (x, z) => {
      const gx = Math.floor(x / spacing); const gz = Math.floor(z / spacing);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        for (const p of grid.get(key(gx + a, gz + b)) || []) if (Math.hypot(p[0] - x, p[1] - z) < spacing) return true;
      }
      return false;
    };
    const clumps = [];
    if (sc.clump) for (let k = 0; k < Math.max(1, sc.clump.count ?? 6); k++) clumps.push([rnd() * SX, rnd() * SZ]);
    let n = 0;
    for (let tries = 0; n < want && tries < want * 12 + 50; tries++) {
      let x; let z;
      if (clumps.length) {
        const c = clumps[Math.floor(rnd() * clumps.length)];
        const a = rnd() * Math.PI * 2; const r = Math.sqrt(rnd()) * (sc.clump.radius ?? 30);
        x = c[0] + Math.cos(a) * r; z = c[1] + Math.sin(a) * r;
      } else { x = rnd() * SX; z = rnd() * SZ; }
      const ci = cellOf(w, x, z);
      if (ci < 0) continue;
      if (biomeSet && !biomeSet.has(w.biome[ci])) continue;
      const h = w.heights[ci];
      const wet = h < w.waterLevel;
      const water = sc.water || 'avoid';
      if ((water === 'avoid' && h < w.waterLevel + 0.2) || (water === 'only' && !wet)) continue;
      if (sc.minHeight != null && h < sc.minHeight) continue;
      if (sc.maxHeight != null && h > sc.maxHeight) continue;
      if (sc.maxSlope != null && slopeAt(w, ci % w.W, Math.floor(ci / w.W)) > sc.maxSlope) continue;
      if (Math.hypot(x - spawn[0], z - spawn[1]) < 5) continue;
      if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + 1)) continue;
      if (near(x, z)) continue;
      const gk = key(Math.floor(x / spacing), Math.floor(z / spacing));
      if (!grid.has(gk)) grid.set(gk, []);
      grid.get(gk).push([x, z]);
      n++;
      let id = `${sc.kind}-${n}`;
      if (usedIds.has(id)) id = `${sc.kind}-s${n}`;
      usedIds.add(id);
      out.push({
        id, kind: sc.kind, pos: [x, z], size: sizeOf(sc.size || [1, 1, 1], rnd),
        solid: sc.solid !== false, color: sc.color, shape: sc.shape, props: sc.props ? { ...sc.props } : undefined,
      });
    }
  }
  return out;
}

/** Problems with the big-world parts of a spec; [] if fine. */
export function genProblems(spec) {
  const p = [];
  const biomeIds = new Set((spec.biomes || []).map((b) => b.id));
  for (const [k, b] of (spec.biomes || []).entries()) {
    if (typeof b?.id !== 'string') p.push(`biomes[${k}] needs an id`);
    if (!Array.isArray(b?.at) || !b.at.length || !b.at.every((q) => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite))) p.push(`biome ${b?.id}: at must be a list of [x, z] seed points`);
  }
  const checkBiomes = (what, list) => { for (const id of list || []) if (!biomeIds.has(id)) p.push(`${what}: unknown biome "${id}"`); };
  for (const [k, s] of (spec.sites || []).entries()) {
    if (typeof s?.id !== 'string') { p.push(`sites[${k}] needs an id`); continue; }
    if (!Array.isArray(s.parts) || !s.parts.length) p.push(`site ${s.id}: parts must list at least one { kind, at, size }`);
    for (const q of s.parts || []) if (typeof q?.kind !== 'string') p.push(`site ${s.id}: every part needs a kind`);
    checkBiomes(`site ${s.id}`, s.biomes);
  }
  for (const [k, s] of (spec.scatter || []).entries()) {
    if (typeof s?.kind !== 'string') p.push(`scatter[${k}] needs a kind`);
    if (s?.count == null && s?.density == null) p.push(`scatter ${s?.kind}: give count or density`);
    checkBiomes(`scatter ${s?.kind}`, s?.biomes);
  }
  for (const [kind, k] of Object.entries(spec.kinds || {})) {
    if (k?.shape && !SHAPES.includes(k.shape)) p.push(`kind ${kind}: unknown shape "${k.shape}" (known: ${SHAPES.join(', ')})`);
  }
  return p;
}
