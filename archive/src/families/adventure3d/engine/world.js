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
//   seed: 1                 randomness of the blueprint parts below
//   biomes, borders, kinds, sites, scatter: the blueprint of a big world (gen.js)
// }
// Build order: base, biomes, ops, quantize, biome paint (rock, snow, shore), sites (flattened),
// hand-placed objects, scatter. Objects get a spatial index so collision stays fast with thousands.
import { hashValue, clamp } from './core.js';
import { GEN_OPS, valueNoise, applyBiomes, paintBiomes, placeSites, scatterThings, genProblems, mulberry } from './gen.js';

const REGISTRY = new Map();
const MAX_SIZE = 512;
const BUCKET = 16;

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
    // from/to, or points like path, range and river take (a blueprint often writes it so)
    const pts = op.from && op.to ? [op.from, op.to] : op.points;
    const half = Math.max(0.5, (op.width ?? 2) / 2);
    for (let k = 0; k + 1 < pts.length; k++) {
      const [ax, az] = pts[k]; const [bx, bz] = pts[k + 1];
      w.forEach((i, x, z) => {
        if (segDist(x, z, ax, az, bx, bz).d <= half) {
          w.heights[i] = Math.max(w.heights[i], op.height ?? 4);
          if (op.material) w.setMat(i, op.material);
        }
      });
    }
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
  ...GEN_OPS,
};

// what each op takes (as the world prompts say), for the error when one does not build
const OP_TAKES = {
  noise: '{ amp, scale, seed }',
  hill: '{ center: [x, z], radius, height, material? }',
  plateau: '{ center: [x, z], radius, height, slope?, material? }',
  rect: '{ min: [x, z], max: [x, z], height, mode?, material? }',
  ridge: '{ from: [x, z], to: [x, z] (or points: [[x, z], ...]), width, height, material? }',
  path: '{ points: [[x, z], ...], width, material, height? }',
  lake: '{ center: [x, z], radius, depth, material? }',
  paint: '{ center: [x, z], radius, material }',
  mountain: '{ center: [x, z], radius, height, material?, ridged? }',
  range: '{ points: [[x, z], ...], width, height, material? }',
  river: '{ points: [[x, z], ...], width, bank, depth, material?, bankMaterial? }',
  coast: '{ width, depth, wobble?, beach? }',
  crater: '{ center: [x, z], radius, rim, depth, material? }',
  paintBy: '{ material, above?, below?, slopeAbove?, slopeBelow?, biome?, noise? }',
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
  p.push(...genProblems(spec));
  return p;
}

/** Build (or fetch the already built) world for a spec. Throws on a bad spec. */
export function loadWorld(spec) {
  // a tiny world built inside a self-test may be narrower than 16 cells: widen it (the
  // game's own world is checked before it gets here, so only a test's scene meets this)
  const asked = spec?.size;
  if (Array.isArray(asked) && asked.length === 2 && asked.every((v) => Number.isInteger(v) && v >= 1 && v <= MAX_SIZE) && asked.some((v) => v < 16)) {
    spec = { ...spec, size: asked.map((v) => Math.max(16, v)) };
  }
  const id = hashValue(spec);
  const hit = REGISTRY.get(id);
  if (hit) return hit;
  const problems = specProblems(spec);
  if (problems.length) throw new Error(`bad world spec: ${problems.join('; ')}`);
  const [W, D] = spec.size;
  const cell = spec.cell ?? 2;
  const waterLevel = spec.waterLevel ?? -1000;
  const materialIds = [];
  const matIndex = new Map();
  const matOf = (m) => {
    if (!matIndex.has(m)) { matIndex.set(m, materialIds.length); materialIds.push(m); }
    return matIndex.get(m);
  };
  const base = spec.base || {};
  const heights = new Array(W * D).fill(base.height ?? 1);
  const mats = new Array(W * D).fill(matOf(base.material || 'ground'));
  const biome = new Array(W * D).fill(-1);
  const painted = new Uint8Array(W * D);
  const biomeIds = (spec.biomes || []).map((b) => b.id);
  const w = {
    W, D, cell, waterLevel, heights, biome, biomeIds, painted,
    // ops paint (and mark the column painted); biomes paint without marking
    setMat: (i, m, fromBiome = false) => { mats[i] = matOf(m); if (!fromBiome) painted[i] = 1; },
    // f(index, x, z) with x, z the column's center in meters
    forEach(f) { for (let cz = 0; cz < D; cz++) for (let cx = 0; cx < W; cx++) f(cz * W + cx, (cx + 0.5) * cell, (cz + 0.5) * cell); },
    forEachCell(f) { for (let cz = 0; cz < D; cz++) for (let cx = 0; cx < W; cx++) f(cz * W + cx, cx, cz, (cx + 0.5) * cell, (cz + 0.5) * cell); },
    ground(x, z) {
      const cx = Math.floor(x / cell); const cz = Math.floor(z / cell);
      return cx < 0 || cz < 0 || cx >= W || cz >= D ? 1e4 : heights[cz * W + cx];
    },
  };
  applyBiomes(w, spec);
  for (const [k, op] of (spec.ops || []).entries()) {
    // an op missing what it takes fails deep inside; say which op and what it takes
    try { OPS[op.op](w, op); } catch (e) { throw new Error(`ops[${k}] (${op.op}) does not build: ${e.message}${OP_TAKES[op.op] ? `; ${op.op} takes ${OP_TAKES[op.op]}` : ''}`); }
  }
  const q = spec.quantize ?? 0.5;
  const snap = () => {
    for (let i = 0; i < heights.length; i++) {
      let h = heights[i];
      if (q > 0) h = Math.round(h / q) * q;
      heights[i] = Math.round(h * 1000) / 1000;
    }
  };
  snap();
  paintBiomes(w, spec);
  const rnd = mulberry(((spec.seed ?? 1) * 2654435761) >>> 0);
  const sites = placeSites(w, spec, rnd);
  snap();
  const world = {
    id, W, D, cell,
    sizeM: [W * cell, D * cell],
    gravity: spec.gravity ?? 24,
    waterLevel,
    heights, mats, materialIds,
    biome: spec.biomes?.length ? biome : null,
    biomeIds,
    materials: spec.materials || {},
    kinds: spec.kinds || {},
    regions: (spec.regions || []).map((r) => ({ id: r.id, name: r.name || r.id, center: [r.center[0], r.center[1]], radius: r.radius })),
    places: sites.places,
    objects: [],
    boxes: [],
    spawn: null,
  };
  const toObject = (o) => {
    const [x, z] = o.pos.length === 3 ? [o.pos[0], o.pos[2]] : [o.pos[0], o.pos[1]];
    const y = o.pos.length === 3 ? o.pos[1] : columnHeight(world, x, z);
    const out = {
      id: o.id, kind: o.kind, pos: [x, y, z], size: o.size.slice(),
      solid: o.solid !== false, color: o.color || null, props: o.props ? JSON.parse(JSON.stringify(o.props)) : {},
    };
    if (o.shape) out.shape = o.shape;
    return out;
  };
  const placed = (spec.objects || []).map(toObject);
  const usedIds = new Set([...placed.map((o) => o.id), ...sites.objects.map((o) => o.id)]);
  const taken = sites.taken.concat(placed.map((o) => ({ x: o.pos[0], z: o.pos[2], r: Math.max(o.size[0], o.size[2]) / 2 + 1 })));
  const things = scatterThings(w, spec, rnd, taken, usedIds);
  world.objects = [...placed, ...sites.objects.map(toObject), ...things.map(toObject)];
  world.boxes = world.objects.filter((o) => o.solid).map(boxOf);
  world.index = indexOf(world, world.objects.map((o) => boxOf(o)));
  world.boxIndex = indexOf(world, world.boxes);
  world.landmarks = [
    ...world.places.filter((p) => p.landmark).map((p) => ({ id: p.id, name: p.name, pos: p.pos.slice(), height: landmarkHeight(world, p) })),
    ...world.objects.filter((o) => o.props.landmark).map((o) => ({ id: o.id, name: landmarkName(world, spec, o), pos: o.pos.slice(), height: o.size[1] })),
  ];
  const [sx, sz] = spec.spawn;
  world.spawn = [sx, topAt(world, sx, sz), sz];
  deepFreeze(world);
  REGISTRY.set(id, world);
  return world;
}

// an object's own name, else its site's, else its kind's (a part of a wreck is the wreck), else the kind id
function landmarkName(world, spec, o) {
  if (o.props.name) return o.props.name;
  const site = o.props.site && world.places.find((p) => p.id === o.props.site);
  return site?.name || spec.kinds?.[o.kind]?.name || o.kind;
}

function landmarkHeight(world, place) {
  let top = 0;
  for (const id of place.parts) {
    const o = world.objects.find((x) => x.id === id);
    if (o) top = Math.max(top, o.pos[1] + o.size[1] - place.pos[1]);
  }
  return top;
}

// a bucket grid over the world: buckets[b] lists indices into `boxes` whose footprint touches bucket b
function indexOf(world, boxes) {
  const nx = Math.ceil(world.sizeM[0] / BUCKET) + 1; const nz = Math.ceil(world.sizeM[1] / BUCKET) + 1;
  const buckets = Array.from({ length: nx * nz }, () => []);
  boxes.forEach((b, k) => {
    const x0 = clamp(Math.floor(b.min[0] / BUCKET), 0, nx - 1); const x1 = clamp(Math.floor(b.max[0] / BUCKET), 0, nx - 1);
    const z0 = clamp(Math.floor(b.min[2] / BUCKET), 0, nz - 1); const z1 = clamp(Math.floor(b.max[2] / BUCKET), 0, nz - 1);
    for (let bz = z0; bz <= z1; bz++) for (let bx = x0; bx <= x1; bx++) buckets[bz * nx + bx].push(k);
  });
  return { nx, nz, buckets };
}

const EMPTY = Object.freeze([]);
function queryIndex(index, list, x0, z0, x1, z1) {
  if (!index) return list;
  const { nx, nz, buckets } = index;
  const bx0 = clamp(Math.floor(x0 / BUCKET), 0, nx - 1); const bx1 = clamp(Math.floor(x1 / BUCKET), 0, nx - 1);
  const bz0 = clamp(Math.floor(z0 / BUCKET), 0, nz - 1); const bz1 = clamp(Math.floor(z1 / BUCKET), 0, nz - 1);
  if (bx0 === bx1 && bz0 === bz1) {
    const ids = buckets[bz0 * nx + bx0];
    return ids.length ? ids.map((k) => list[k]) : EMPTY;
  }
  const seen = new Set();
  const out = [];
  for (let bz = bz0; bz <= bz1; bz++) {
    for (let bx = bx0; bx <= bx1; bx++) {
      for (const k of buckets[bz * nx + bx]) if (!seen.has(k)) { seen.add(k); out.push(list[k]); }
    }
  }
  return out;
}

/** Solid static boxes whose footprint may touch the rectangle [x0, x1] x [z0, z1] (a superset). */
export function boxesIn(world, x0, z0, x1, z1) {
  return queryIndex(world.boxIndex, world.boxes, x0, z0, x1, z1);
}

/** World objects (solid or not) within radius r of (x, z) on the ground plane, nearest first; kind optional. */
export function objectsNear(world, x, z, r, kind = null) {
  return queryIndex(world.index, world.objects, x - r, z - r, x + r, z + r)
    .filter((o) => (!kind || o.kind === kind) && Math.hypot(o.pos[0] - x, o.pos[2] - z) <= r)
    .sort((a, b) => Math.hypot(a.pos[0] - x, a.pos[2] - z) - Math.hypot(b.pos[0] - x, b.pos[2] - z));
}

/** The biome id at (x, z), or null (no biomes, or outside). */
export function biomeAt(world, x, z) {
  if (!world.biome) return null;
  const i = cellIndex(world, x, z);
  return i < 0 ? null : (world.biomeIds[world.biome[i]] ?? null);
}

/** Places (site instances) whose footprint contains (x, z) or lies within `pad` meters, nearest first. */
export function placesNear(world, x, z, pad = 0) {
  return world.places
    .map((p) => ({ p, d: Math.hypot(p.pos[0] - x, p.pos[2] - z) }))
    .filter((q) => q.d <= q.p.radius + pad)
    .sort((a, b) => a.d - b.d)
    .map((q) => q.p);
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

/** True if `gone` (an array or a Set of object ids) holds id. */
export const isGone = (gone, id) => (gone instanceof Set ? gone.has(id) : gone.includes(id));

/** Highest standing surface at (x, z): terrain or the top of a static box (less the `gone` ids). */
export function topAt(world, x, z, below = Infinity, gone = null) {
  let h = columnHeight(world, x, z);
  for (const b of boxesIn(world, x, z, x, z)) {
    if (gone && isGone(gone, b.id)) continue;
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

const BY_ID = new WeakMap();
export const objectById = (world, id) => {
  let m = BY_ID.get(world);
  if (!m) { m = new Map(world.objects.map((o) => [o.id, o])); BY_ID.set(world, m); }
  return m.get(id) || null;
};
export const objectsOfKind = (world, kind) => world.objects.filter((o) => o.kind === kind);
