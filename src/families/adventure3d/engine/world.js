// The world: built deterministically from a compact spec the generator
// writes (world.json), so a model describes a landscape in a few dozen lines
// instead of thousands of heights.
//
// A world is a grid of columns (cell x cell meters, each with a height and a
// material), a water level, static boxes (walls, platforms, towers...),
// named regions and a spawn point. The same spec always builds the same
// world, in Node and in the browser.
//
// spec = {
//   size: [W, D]            columns along x and z (16..160)
//   cell: 2                 meters per column
//   gravity: 24             m/s^2 (games feel better above 9.8)
//   waterLevel: -1          y of the water surface; columns below it are under water
//   quantize: 0.5           heights snap to this step (blocky terraces); 0 = off
//   base: { height: 1, material: 'grass' }
//   materials: { id: { color: '#rrggbb', name?: '...' } }   meaning comes from the rules
//   ops: [ terrain operations, applied in order, see OPS ]
//   objects: [ { id, kind, pos: [x, y?, z], size: [sx, sy, sz], solid?: true, color?, props?: {} } ]
//            pos is the center of the bottom face; y omitted = standing on the ground
//   regions: [ { id, name, center: [x, z], radius } ]
//   spawn: [x, z]
// }
import { hashValue, clamp } from './core.js';

const REGISTRY = new Map();
const MAX_SIZE = 160;

// smooth deterministic value noise in [-1, 1]
function hash2(x, z, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (((h ^ (h >>> 16)) >>> 0) / 4294967295) * 2 - 1;
}
function valueNoise(x, z, seed) {
  const x0 = Math.floor(x); const z0 = Math.floor(z);
  const fx = x - x0; const fz = z - z0;
  const sx = fx * fx * (3 - 2 * fx); const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(x0, z0, seed); const b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed); const d = hash2(x0 + 1, z0 + 1, seed);
  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sz;
}
const smooth = (t) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax; const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1) : 0;
  const qx = ax + t * dx; const qz = az + t * dz;
  return { d: Math.sqrt((px - qx) ** 2 + (pz - qz) ** 2), t };
}

/**
 * Terrain operations. Each takes the world under construction and its spec.
 * Coordinates are meters; heights are meters.
 *   noise    { amp, scale, seed }                      add rolling hills
 *   hill     { center, radius, height, material? }     add a smooth bump (negative height digs)
 *   plateau  { center, radius, height, slope?, material? }  raise to a flat top; slope 0 = cliff edges
 *   rect     { min: [x, z], max: [x, z], height, mode?: set|add|max|min, material? }
 *   ridge    { from: [x, z], to: [x, z], width, height, material? }   raise a wall or ridge along a line
 *   path     { points: [[x, z], ...], width, material, height? }      paint (and optionally level) a path
 *   lake     { center, radius, depth, material? }      dig below the surrounding ground
 *   paint    { center, radius, material }              material only
 */
export const OPS = {
  noise(w, op) {
    const amp = op.amp ?? 2; const sc = Math.max(1, op.scale ?? 20); const seed = op.seed ?? 1;
    w.forEach((i, x, z) => { w.heights[i] += amp * valueNoise(x / sc, z / sc, seed); });
  },
  hill(w, op) {
    const [cx, cz] = op.center; const r = Math.max(0.5, op.radius ?? 8);
    w.forEach((i, x, z) => {
      const d = Math.sqrt((x - cx) ** 2 + (z - cz) ** 2);
      if (d < r) {
        w.heights[i] += (op.height ?? 3) * (0.5 + 0.5 * Math.cos(Math.PI * d / r));
        if (op.material && d < r * 0.7) w.setMat(i, op.material);
      }
    });
  },
  plateau(w, op) {
    const [cx, cz] = op.center; const r = Math.max(0.5, op.radius ?? 8); const slope = Math.max(0, op.slope ?? 0);
    w.forEach((i, x, z) => {
      const d = Math.sqrt((x - cx) ** 2 + (z - cz) ** 2);
      const k = d <= r ? 1 : slope > 0 ? 1 - smooth((d - r) / slope) : 0;
      if (k <= 0) return;
      const target = w.heights[i] + ((op.height ?? 4) - w.heights[i]) * k;
      if (target > w.heights[i]) w.heights[i] = target;
      if (op.material && d <= r) w.setMat(i, op.material);
    });
  },
  rect(w, op) {
    const [x0, z0] = op.min; const [x1, z1] = op.max; const mode = op.mode || 'set';
    w.forEach((i, x, z) => {
      if (x < Math.min(x0, x1) || x > Math.max(x0, x1) || z < Math.min(z0, z1) || z > Math.max(z0, z1)) return;
      const h = op.height ?? w.heights[i];
      if (mode === 'set') w.heights[i] = h;
      else if (mode === 'add') w.heights[i] += h;
      else if (mode === 'max') w.heights[i] = Math.max(w.heights[i], h);
      else if (mode === 'min') w.heights[i] = Math.min(w.heights[i], h);
      if (op.material) w.setMat(i, op.material);
    });
  },
  ridge(w, op) {
    const [ax, az] = op.from; const [bx, bz] = op.to; const half = Math.max(0.5, (op.width ?? 2) / 2);
    w.forEach((i, x, z) => {
      if (segDist(x, z, ax, az, bx, bz).d <= half) {
        w.heights[i] = Math.max(w.heights[i], op.height ?? 4);
        if (op.material) w.setMat(i, op.material);
      }
    });
  },
  path(w, op) {
    const pts = op.points || []; const half = Math.max(0.5, (op.width ?? 3) / 2);
    w.forEach((i, x, z) => {
      for (let k = 0; k + 1 < pts.length; k++) {
        if (segDist(x, z, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1]).d <= half) {
          if (op.material) w.setMat(i, op.material);
          if (Number.isFinite(op.height)) w.heights[i] = op.height;
          break;
        }
      }
    });
  },
  lake(w, op) {
    const [cx, cz] = op.center; const r = Math.max(0.5, op.radius ?? 8);
    w.forEach((i, x, z) => {
      const d = Math.sqrt((x - cx) ** 2 + (z - cz) ** 2);
      if (d < r) {
        w.heights[i] -= (op.depth ?? 3) * smooth((1 - d / r) * 2);
        if (op.material) w.setMat(i, op.material);
      }
    });
  },
  paint(w, op) {
    const [cx, cz] = op.center; const r = Math.max(0.5, op.radius ?? 4);
    w.forEach((i, x, z) => {
      if ((x - cx) ** 2 + (z - cz) ** 2 <= r * r) w.setMat(i, op.material);
    });
  },
};

/** Problems with a spec that would make building fail or the world unusable; [] if fine. */
export function specProblems(spec) {
  const p = [];
  if (!spec || typeof spec !== 'object') return ['world spec is not an object'];
  const [W, D] = spec.size || [];
  if (!Number.isInteger(W) || !Number.isInteger(D) || W < 16 || D < 16 || W > MAX_SIZE || D > MAX_SIZE) p.push(`size must be two integers 16..${MAX_SIZE}, got ${JSON.stringify(spec.size)}`);
  if (spec.ops && !Array.isArray(spec.ops)) p.push('ops must be an array');
  for (const [k, op] of (spec.ops || []).entries()) {
    if (!op || !OPS[op.op]) p.push(`ops[${k}]: unknown op "${op?.op}" (known: ${Object.keys(OPS).join(', ')})`);
  }
  if (!Array.isArray(spec.spawn) || spec.spawn.length < 2 || !spec.spawn.every(Number.isFinite)) p.push('spawn must be [x, z] in meters');
  const ids = new Set();
  for (const [k, o] of (spec.objects || []).entries()) {
    if (!o || typeof o.id !== 'string') { p.push(`objects[${k}] needs a string id`); continue; }
    if (ids.has(o.id)) p.push(`object id "${o.id}" is used twice`);
    ids.add(o.id);
    if (typeof o.kind !== 'string') p.push(`object ${o.id} needs a kind`);
    if (!Array.isArray(o.pos) || (o.pos.length !== 2 && o.pos.length !== 3) || !o.pos.every(Number.isFinite)) p.push(`object ${o.id}: pos must be [x, z] or [x, y, z]`);
    if (!Array.isArray(o.size) || o.size.length !== 3 || !o.size.every((v) => Number.isFinite(v) && v > 0)) p.push(`object ${o.id}: size must be [sx, sy, sz] > 0`);
  }
  for (const r of spec.regions || []) {
    if (typeof r.id !== 'string' || !Array.isArray(r.center) || !Number.isFinite(r.radius)) p.push(`region ${JSON.stringify(r).slice(0, 60)} needs id, center [x, z], radius`);
  }
  return p;
}

/** Build (or fetch the already built) world for a spec. Throws on a bad spec. */
export function loadWorld(spec) {
  const id = hashValue(spec);
  const hit = REGISTRY.get(id);
  if (hit) return hit;
  const problems = specProblems(spec);
  if (problems.length) throw new Error(`bad world spec: ${problems.join('; ')}`);
  const [W, D] = spec.size;
  const cell = spec.cell ?? 2;
  const materialIds = [];
  const matIndex = new Map();
  const matOf = (m) => {
    if (!matIndex.has(m)) { matIndex.set(m, materialIds.length); materialIds.push(m); }
    return matIndex.get(m);
  };
  const base = spec.base || {};
  const heights = new Array(W * D).fill(base.height ?? 1);
  const mats = new Array(W * D).fill(matOf(base.material || 'ground'));
  const w = {
    heights,
    setMat: (i, m) => { mats[i] = matOf(m); },
    // f(index, x, z) with x, z the column's center in meters
    forEach(f) { for (let cz = 0; cz < D; cz++) for (let cx = 0; cx < W; cx++) f(cz * W + cx, (cx + 0.5) * cell, (cz + 0.5) * cell); },
  };
  for (const op of spec.ops || []) OPS[op.op](w, op);
  const q = spec.quantize ?? 0.5;
  for (let i = 0; i < heights.length; i++) {
    let h = heights[i];
    if (q > 0) h = Math.round(h / q) * q;
    heights[i] = Math.round(h * 1000) / 1000;
  }
  const world = {
    id, W, D, cell,
    sizeM: [W * cell, D * cell],
    gravity: spec.gravity ?? 24,
    waterLevel: spec.waterLevel ?? -1000,
    heights, mats, materialIds,
    materials: spec.materials || {},
    regions: (spec.regions || []).map((r) => ({ id: r.id, name: r.name || r.id, center: [r.center[0], r.center[1]], radius: r.radius })),
    objects: [],
    boxes: [],
    spawn: null,
  };
  world.objects = (spec.objects || []).map((o) => {
    const [x, z] = o.pos.length === 3 ? [o.pos[0], o.pos[2]] : [o.pos[0], o.pos[1]];
    const y = o.pos.length === 3 ? o.pos[1] : columnHeight(world, x, z);
    return {
      id: o.id, kind: o.kind, pos: [x, y, z], size: o.size.slice(),
      solid: o.solid !== false, color: o.color || null, props: o.props ? JSON.parse(JSON.stringify(o.props)) : {},
    };
  });
  world.boxes = world.objects.filter((o) => o.solid).map(boxOf);
  const [sx, sz] = spec.spawn;
  world.spawn = [sx, topAt(world, sx, sz), sz];
  deepFreeze(world);
  REGISTRY.set(id, world);
  return world;
}

/** The world a state belongs to (state.worldId, set by the game's init). */
export function worldOf(state) {
  const w = REGISTRY.get(state.worldId);
  if (!w) throw new Error(`world ${state.worldId} is not loaded; call loadWorld(spec) in init`);
  return w;
}

function deepFreeze(o) {
  Object.freeze(o);
  for (const v of Object.values(o)) if (v && typeof v === 'object' && !Object.isFrozen(v)) deepFreeze(v);
  return o;
}

export function boxOf(o) {
  const [x, y, z] = o.pos; const [sx, sy, sz] = o.size;
  return { id: o.id, min: [x - sx / 2, y, z - sz / 2], max: [x + sx / 2, y + sy, z + sz / 2] };
}

/** Column index at (x, z), or -1 outside the world. */
export function cellIndex(world, x, z) {
  const cx = Math.floor(x / world.cell); const cz = Math.floor(z / world.cell);
  if (cx < 0 || cz < 0 || cx >= world.W || cz >= world.D) return -1;
  return cz * world.W + cx;
}

/** Terrain height at (x, z); outside the world it is a high wall. */
export function columnHeight(world, x, z) {
  const i = cellIndex(world, x, z);
  return i < 0 ? 1e4 : world.heights[i];
}

/** Material id of the column at (x, z), or null outside. */
export function materialAt(world, x, z) {
  const i = cellIndex(world, x, z);
  return i < 0 ? null : world.materialIds[world.mats[i]];
}

/** Highest standing surface at (x, z): terrain or the top of a static box (less the `gone` ids). */
export function topAt(world, x, z, below = Infinity, gone = null) {
  let h = columnHeight(world, x, z);
  for (const b of world.boxes) {
    if (gone && gone.includes(b.id)) continue;
    if (x >= b.min[0] && x <= b.max[0] && z >= b.min[2] && z <= b.max[2] && b.max[1] > h && b.max[1] <= below) h = b.max[1];
  }
  return h;
}

/** True if the column at (x, z) is under the water level. */
export function isWater(world, x, z) {
  return columnHeight(world, x, z) < world.waterLevel;
}

/** The region whose circle contains (x, z), nearest center first; null if none. */
export function regionAt(world, x, z) {
  let best = null; let bestD = Infinity;
  for (const r of world.regions) {
    const d = Math.sqrt((x - r.center[0]) ** 2 + (z - r.center[1]) ** 2);
    if (d <= r.radius && d < bestD) { best = r; bestD = d; }
  }
  return best;
}

export const objectById = (world, id) => world.objects.find((o) => o.id === id) || null;
export const objectsOfKind = (world, kind) => world.objects.filter((o) => o.kind === kind);
