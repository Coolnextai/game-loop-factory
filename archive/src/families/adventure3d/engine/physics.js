// Bodies: upright cylinders that fall, stand, step up small ledges and are
// stopped by terrain columns and static boxes. The rules set velocities; the
// engine integrates them and reports what happened. Nothing here knows what
// a jump, a glide or a vehicle is: the rules make those from velocities,
// gravity scale and the flags below.
import { DT, sub, len } from './core.js';
import { columnHeight, boxesIn, isGone } from './world.js';

/**
 * A new body. pos is the center of the feet.
 *   r        radius (m)          h     height (m)
 *   grav     gravity multiplier (0 = floats, 0.2 = drifts down slowly)
 *   step     highest ledge it walks up without jumping (m)
 *   mass     for pushing other bodies (Infinity = immovable)
 */
export function makeBody({ pos, r = 0.4, h = 1.8, grav = 1, step = 0.55, mass = 1 } = {}) {
  return {
    pos: [pos[0], pos[1], pos[2]], vel: [0, 0, 0], r, h, grav, step, mass,
    onGround: false, inWater: false, submerged: false, hitWall: false,
    landed: false, landSpeed: 0, fallHeight: 0, airPeak: pos[1], groundY: pos[1],
  };
}

function footprintCells(world, x, z, r) {
  const c = world.cell;
  const x0 = Math.max(0, Math.floor((x - r) / c)); const x1 = Math.min(world.W - 1, Math.floor((x + r) / c));
  const z0 = Math.max(0, Math.floor((z - r) / c)); const z1 = Math.min(world.D - 1, Math.floor((z + r) / c));
  return { x0, x1, z0, z1, outside: x - r < 0 || z - r < 0 || x + r > world.W * c || z + r > world.D * c };
}

/** Highest terrain column under a footprint (outside the world counts as a wall). */
export function terrainUnder(world, x, z, r) {
  const f = footprintCells(world, x, z, r);
  if (f.outside) return 1e4;
  let h = -1e4;
  for (let cz = f.z0; cz <= f.z1; cz++) for (let cx = f.x0; cx <= f.x1; cx++) h = Math.max(h, world.heights[cz * world.W + cx]);
  return h;
}

const overlapXZ = (b, x, z, r) => x + r > b.min[0] && x - r < b.max[0] && z + r > b.min[2] && z - r < b.max[2];

/**
 * The surface a body at (x, z) with feet at `feet` would stand on (terrain or box tops up to feet + reach).
 * `gone`: ids of world objects the rules have removed (melted, broken, fallen).
 */
export function floorUnder(world, x, z, r, feet, reach, extra = [], gone = null) {
  let g = terrainUnder(world, x, z, r);
  for (const b of boxesWith(world, extra, gone, x - r, z - r, x + r, z + r)) {
    if (overlapXZ(b, x, z, r) && b.max[1] <= feet + reach && b.max[1] > g) g = b.max[1];
  }
  return g;
}

// static boxes of the world near a rectangle (less the ones the rules removed) plus the caller's moving or changing ones
function boxesWith(world, extra, gone, x0, z0, x1, z1) {
  const near = boxesIn(world, x0, z0, x1, z1);
  const base = gone && (gone.size ?? gone.length) && near.length ? near.filter((b) => !isGone(gone, b.id)) : near;
  return extra && extra.length ? base.concat(extra) : base;
}

function blockedAt(world, body, x, z, feet, tol, extra, gone) {
  if (terrainUnder(world, x, z, body.r) > feet + tol) return true;
  for (const b of boxesWith(world, extra, gone, x - body.r, z - body.r, x + body.r, z + body.r)) {
    if (!overlapXZ(b, x, z, body.r)) continue;
    if (b.max[1] <= feet + tol) continue; // low enough to step on
    if (b.min[1] >= feet + body.h) continue; // above the head
    return true;
  }
  return false;
}

/**
 * Advance a body by one tick. `extra` is a list of solid boxes { min: [x,y,z], max: [x,y,z] }
 * that are not part of the static world: doors, raised bridges, moving platforms
 * (boxOf(object) makes one from { pos, size }). Gravity, horizontal movement with collision
 * (each axis on its own, so bodies slide along walls), stepping up ledges,
 * landing, ceilings, water flags. Sets:
 *   onGround, landed (this tick), landSpeed (m/s at landing), fallHeight (m from the highest point of the jump or fall to here, at landing),
 *   hitWall (this tick), inWater (feet under the water level), submerged (most of the body under), groundY
 * `gone`: ids of solid world objects the rules have removed (an ice wall melted, a bridge
 * fell); bodies pass and fall through them. Keep the list in the state (state.gone = []).
 */
export function moveBody(world, body, extra = [], dt = DT, gone = null) {
  const wasOnGround = body.onGround;
  body.hitWall = false;
  body.landed = false;
  body.landSpeed = 0;
  body.vel[1] -= world.gravity * body.grav * dt;

  const feet0 = body.pos[1];
  const tol = wasOnGround ? body.step : body.step * 0.5;
  // horizontal, one axis at a time
  for (const axis of [0, 2]) {
    const d = body.vel[axis] * dt;
    if (d === 0) continue;
    const nx = axis === 0 ? body.pos[0] + d : body.pos[0];
    const nz = axis === 2 ? body.pos[2] + d : body.pos[2];
    if (blockedAt(world, body, nx, nz, body.pos[1], tol, extra, gone)) {
      body.vel[axis] = 0;
      body.hitWall = true;
    } else {
      body.pos[0] = nx;
      body.pos[2] = nz;
    }
  }

  // vertical
  let y = body.pos[1] + body.vel[1] * dt;
  if (body.vel[1] > 0) {
    const r = body.r;
    for (const b of boxesWith(world, extra, gone, body.pos[0] - r, body.pos[2] - r, body.pos[0] + r, body.pos[2] + r)) {
      if (overlapXZ(b, body.pos[0], body.pos[2], body.r) && b.min[1] >= feet0 + body.h - 1e-6 && b.min[1] < y + body.h) {
        y = b.min[1] - body.h;
        body.vel[1] = 0;
      }
    }
  }
  const floor = floorUnder(world, body.pos[0], body.pos[2], body.r, Math.max(feet0, y), body.step, extra, gone);
  // walking down small steps keeps you on the ground
  const snap = wasOnGround && body.vel[1] <= 0 && feet0 - floor <= body.step + 1e-6;
  if (y <= floor || snap) {
    if (!wasOnGround) {
      body.landed = true;
      body.landSpeed = -body.vel[1];
      body.fallHeight = Math.max(0, body.airPeak - floor);
    }
    y = floor;
    body.vel[1] = 0;
    body.onGround = true;
    body.airPeak = y;
  } else {
    body.onGround = false;
    body.airPeak = Math.max(wasOnGround ? feet0 : body.airPeak, y);
  }
  body.pos[1] = y;
  body.groundY = floor;
  body.inWater = world.waterLevel > y + 0.05;
  body.submerged = world.waterLevel > y + body.h * 0.6;
  return body;
}

/** Push two overlapping bodies apart horizontally, by mass. */
export function separate(a, b) {
  const dx = b.pos[0] - a.pos[0]; const dz = b.pos[2] - a.pos[2];
  const d = Math.sqrt(dx * dx + dz * dz);
  const min = a.r + b.r;
  if (d >= min) return false;
  if (a.pos[1] >= b.pos[1] + b.h || b.pos[1] >= a.pos[1] + a.h) return false;
  const nx = d > 1e-6 ? dx / d : 1; const nz = d > 1e-6 ? dz / d : 0;
  const push = min - d;
  const ia = a.mass === Infinity ? 0 : 1 / a.mass; const ib = b.mass === Infinity ? 0 : 1 / b.mass;
  if (ia + ib === 0) return false;
  a.pos[0] -= nx * push * ia / (ia + ib); a.pos[2] -= nz * push * ia / (ia + ib);
  b.pos[0] += nx * push * ib / (ia + ib); b.pos[2] += nz * push * ib / (ia + ib);
  return true;
}

/** True if two bodies touch (cylinders overlap). */
export function touching(a, b, extra = 0) {
  const dx = b.pos[0] - a.pos[0]; const dz = b.pos[2] - a.pos[2];
  if (Math.sqrt(dx * dx + dz * dz) > a.r + b.r + extra) return false;
  return !(a.pos[1] >= b.pos[1] + b.h + extra || b.pos[1] >= a.pos[1] + a.h + extra);
}

/** True if a body touches a box-shaped object ({ pos, size } like world objects). */
export function touchingObject(body, o, extra = 0) {
  const [x, y, z] = o.pos; const [sx, sy, sz] = o.size;
  const b = { min: [x - sx / 2 - extra, y - extra, z - sz / 2 - extra], max: [x + sx / 2 + extra, y + sy + extra, z + sz / 2 + extra] };
  return overlapXZ(b, body.pos[0], body.pos[2], body.r) && body.pos[1] < b.max[1] && body.pos[1] + body.h > b.min[1];
}

/**
 * March a ray through terrain and static boxes.
 * @returns {{ hit: boolean, dist: number, point: number[], objectId: string|null }}
 */
export function raycast(world, from, dir, maxDist, stepLen = 0.25) {
  const l = len(dir) || 1;
  const d = [dir[0] / l, dir[1] / l, dir[2] / l];
  for (let t = 0; t <= maxDist; t += stepLen) {
    const p = [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t];
    if (p[1] < columnHeight(world, p[0], p[2])) return { hit: true, dist: t, point: p, objectId: null };
    for (const b of boxesIn(world, p[0], p[2], p[0], p[2])) {
      if (p[0] >= b.min[0] && p[0] <= b.max[0] && p[1] >= b.min[1] && p[1] <= b.max[1] && p[2] >= b.min[2] && p[2] <= b.max[2]) {
        return { hit: true, dist: t, point: p, objectId: b.id };
      }
    }
  }
  return { hit: false, dist: maxDist, point: [from[0] + d[0] * maxDist, from[1] + d[1] * maxDist, from[2] + d[2] * maxDist], objectId: null };
}

/** True if nothing solid is between two points. */
export function lineOfSight(world, a, b) {
  const v = sub(b, a);
  const l = len(v);
  if (l < 1e-6) return true;
  return !raycast(world, a, v, l - 0.05).hit;
}

/** Items of a list (each with .pos) within radius of pos, nearest first; filter optional. */
export function within(list, pos, radius, filter = () => true) {
  return list
    .map((e) => ({ e, d: Math.sqrt((e.pos[0] - pos[0]) ** 2 + (e.pos[1] - pos[1]) ** 2 + (e.pos[2] - pos[2]) ** 2) }))
    .filter((x) => x.d <= radius && filter(x.e))
    .sort((a, b) => a.d - b.d)
    .map((x) => x.e);
}

/** The nearest item within maxDist, or null. */
export function nearest(list, pos, maxDist = Infinity, filter = () => true) {
  return within(list, pos, maxDist, filter)[0] || null;
}

/** True if target is within `range` and inside the cone of half-angle `half` around yaw (horizontal). */
export function inCone(from, yaw, half, range, target) {
  const dx = target[0] - from[0]; const dz = target[2] - from[2];
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d > range) return false;
  if (d < 1e-6) return true;
  const a = Math.atan2(dx, dz);
  let diff = (a - yaw) % (2 * Math.PI);
  if (diff > Math.PI) diff -= 2 * Math.PI;
  if (diff < -Math.PI) diff += 2 * Math.PI;
  return Math.abs(diff) <= half;
}
