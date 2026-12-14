// What an open world is measured by, before and after rules exist: the world
// stage measures a blueprint with the movement the design promises, the
// sandbox measures the build with the movement the rules deliver. Same numbers,
// same words, so the model hears the same problem at both stages.
//   size      a side of at least 600 m, biomes, objects, kinds, places, landmarks
//   reach     the share of the land and of the places reached from the spawn
//   density   from reachable land, how far the nearest place is (median, 90th percentile)
//   horizon   from how much of the land a landmark is in sight
import { reachability } from '../adventure3d/reach.js';

export const LIMITS = {
  sideM: 600, biomes: 3, objects: 1000, kinds: 6, places: 10, landmarks: 4,
  placeMedianM: 110, placeP90M: 220, horizonShare: 0.75, horizonM: 700,
  landShare: 0.55, placesAtStart: 0.6, directions: 3, buildMs: 5000,
  msPerTick: 4, nearM: 260, wandererPlaces: 4, messageRepeats: 20, wakeM: 100, pinnedM: 120,
};

/**
 * What a change can say it moves (src/core/expect.js): the paths of the check summary
 * (openworld index.js checkSummary) the sandbox measures on every version.
 */
export const EXPECT_MENU = {
  'movement.climb': 'the highest wall the hero climbs, m',
  'movement.speed': 'run speed, m/s',
  'movement.swim': 'whether the hero swims across deep water (true/false)',
  'straight.goal.distM': 'how far the goal stands from the spawn, m',
  'world.places': 'how many places the world has',
  'density.medianM': 'from walkable land, how far the nearest place is (median), m',
  'alive.eventTypes': 'how many kinds of world events happen while the player waits',
  'alive.entitiesMoved': 'how many creatures near the start move while the player waits',
  'foes.count': 'how many foes the world has',
  'foes.types': 'the foes\' fight types (brute, skirmisher, archer, beast)',
  'fight.downAfterS': 'seconds a fighter needs to bring the nearest foe down',
  'fight.hitsTaken': 'hits a fighter takes in that fight',
  'gear.weapons': 'how many kinds of weapon the world has',
  'gear.types': 'the weapon types in the world (blade, spear, staff, bow, heavy)',
};

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r1 = (v) => Math.round(v * 10) / 10;
const pct = (sorted, q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] : Infinity);

/** True if the terrain does not rise above the straight line from a to b ([x, y, z]). */
export function terrainSight(world, a, b) {
  const d = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const n = Math.ceil(d / world.cell);
  for (let k = 1; k < n; k++) {
    const t = k / n;
    const x = a[0] + (b[0] - a[0]) * t; const z = a[2] + (b[2] - a[2]) * t;
    const cx = Math.floor(x / world.cell); const cz = Math.floor(z / world.cell);
    if (cx < 0 || cz < 0 || cx >= world.W || cz >= world.D) continue;
    if (world.heights[cz * world.W + cx] > a[1] + (b[1] - a[1]) * t) return false;
  }
  return true;
}

/** Size problems of a built world ([] if fine) and its numbers. */
export function sizeOf(world) {
  const kinds = new Set(world.objects.map((o) => o.kind));
  let land = 0;
  for (let i = 0; i < world.heights.length; i++) if (world.heights[i] >= world.waterLevel) land++;
  const numbers = {
    sizeM: world.sizeM, landHa: Math.round((land * world.cell * world.cell) / 10000), biomes: world.biomeIds.length,
    objects: world.objects.length, kinds: kinds.size, places: world.places.length, landmarks: world.landmarks.length,
  };
  const p = [];
  if (Math.min(...world.sizeM) < LIMITS.sideM) p.push(`the world is ${world.sizeM.join(' x ')} m; make it at least ${LIMITS.sideM} m a side (size in columns times cell)`);
  if (numbers.landHa < 20) p.push(`only ${numbers.landHa} ha of land above the water; an open world needs most of its area to be land`);
  if (world.biomeIds.length < LIMITS.biomes) p.push(`${world.biomeIds.length} biomes; have at least ${LIMITS.biomes}`);
  if (world.objects.length < LIMITS.objects) p.push(`${world.objects.length} objects; scatter at least ${LIMITS.objects} (plants, rocks, wrecks: scatter with a density per hectare)`);
  if (kinds.size < LIMITS.kinds) p.push(`${kinds.size} kinds of objects; have at least ${LIMITS.kinds}`);
  if (world.places.length < LIMITS.places) p.push(`${world.places.length} places (site instances); have at least ${LIMITS.places} (raise the sites' counts)`);
  if (world.landmarks.length < LIMITS.landmarks) p.push(`${world.landmarks.length} landmarks; have at least ${LIMITS.landmarks} (sites with "landmark": true and a tall part, or objects with props.landmark)`);
  return { numbers, problems: p };
}

/**
 * Reach, density and horizon of a built world for a movement envelope
 * ({ climb, gap: { 0, 4, 10 }, swim }, as probeMovement measures or envelopeFromDesign promises).
 * @param {object} [o]
 * @param {number[]} [o.goal]   the goal's position, reported (reached or not)
 * @param {string} [o.how]      how the movement was found, for the problem text
 */
export function measureWorld(world, env, { goal = null, how = 'the movement' } = {}) {
  const problems = [];
  const targets = world.places.map((p) => ({ id: p.id, label: p.name, pos: p.pos, size: [p.radius * 2, 4, p.radius * 2] }));
  if (goal) targets.push({ id: '__goal', label: 'goal', pos: goal, size: [2, 2, 2] });
  const reach = reachability(world, env, targets);
  const placesReached = world.places.filter((p) => reach.reachable.includes(p.id));
  const sp = world.spawn;
  const dirs = new Set(placesReached.map((p) => Math.floor(((Math.atan2(p.pos[0] - sp[0], p.pos[2] - sp[2]) + Math.PI) / (Math.PI / 2))) % 4));
  const mv = `${how} (climb ${r1(env.climb || 0)} m, gap ${r1(env.gap?.[0] ?? 0)} m${env.swim ? ', swims' : ''})`;
  if (reach.landShare < LIMITS.landShare) problems.push(`with ${mv} the player reaches ${Math.round(reach.landShare * 100)}% of the land from the spawn; make at least ${Math.round(LIMITS.landShare * 100)}% walkable: neighbouring columns (cell m apart) may differ by at most the climb, so use lower amp or a larger scale on rough biomes, fewer and lower ridged ranges, ramps (plateau slope) and paths up to high ground`);
  if (world.places.length && placesReached.length / world.places.length < LIMITS.placesAtStart) problems.push(`with ${mv} only ${placesReached.length} of ${world.places.length} places can be reached (unreached: ${world.places.filter((p) => !reach.reachable.includes(p.id)).slice(0, 6).map((p) => `${p.name} at [${Math.round(p.pos[0])}, ${Math.round(p.pos[2])}]`).join(', ')})`);
  if (dirs.size < LIMITS.directions) problems.push(`the places reached lie in ${dirs.size} direction(s) from the spawn; put reachable places all around it`);

  // sample reached land evenly
  const pts = [];
  const r = rng(17);
  for (let k = 0; k < 30000 && pts.length < 300; k++) {
    const i = Math.floor(r() * world.heights.length);
    if (!reach.seen[i] || world.heights[i] < world.waterLevel) continue;
    pts.push([((i % world.W) + 0.5) * world.cell, world.heights[i], (Math.floor(i / world.W) + 0.5) * world.cell]);
  }
  const near = pts.map((q) => {
    let best = Infinity;
    for (const p of world.places) best = Math.min(best, Math.max(0, Math.hypot(p.pos[0] - q[0], p.pos[2] - q[2]) - p.radius));
    return best;
  }).sort((a, b) => a - b);
  const med = pct(near, 0.5); const p90 = pct(near, 0.9);
  if (med > LIMITS.placeMedianM || p90 > LIMITS.placeP90M) problems.push(`from reachable land the nearest place is ${Math.round(med)} m away at the median and ${Math.round(p90)} m at the 90th percentile (limits ${LIMITS.placeMedianM} and ${LIMITS.placeP90M} m): add sites, raise their counts, or lower their spacing so they spread over all the land`);

  const tops = world.landmarks.map((l) => [l.pos[0], l.pos[1] + Math.max(2, l.height * 0.85), l.pos[2]]);
  const sample = pts.filter((_, k) => k % 2 === 0);
  let sees = 0;
  for (const q of sample) {
    const eye = [q[0], q[1] + 1.7, q[2]];
    if (tops.some((t) => Math.hypot(t[0] - eye[0], t[2] - eye[2]) <= LIMITS.horizonM && terrainSight(world, eye, t))) sees++;
  }
  const share = sample.length ? sees / sample.length : 0;
  if (share < LIMITS.horizonShare) problems.push(`a landmark is in sight (within ${LIMITS.horizonM} m, terrain not in the way) from only ${Math.round(share * 100)}% of the land; need ${Math.round(LIMITS.horizonShare * 100)}%: more landmarks, taller ones (20 m and more), on high ground, spread over the map`);

  return {
    problems,
    reach: { landShare: reach.landShare, places: `${placesReached.length}/${world.places.length}`, directions: dirs.size, goal: goal ? reach.reachable.includes('__goal') : null, ms: reach.ms },
    density: { samples: pts.length, medianM: r1(med), p90M: r1(p90) },
    horizon: { samples: sample.length, share: Math.round(share * 100) / 100 },
  };
}
