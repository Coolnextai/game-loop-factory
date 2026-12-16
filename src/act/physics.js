// Rapier world for a whitebox level: fixed colliders for the solids, the
// movers (moved by hand each step) and the mechanisms' boxes (mechs.js), and
// the queries the character, the camera and the mechanisms need. Rapier is passed in (the browser and Node load it differently).
import { moverAt, waterAt } from './level.js';

const quatY = (yaw) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
const v3 = (a) => ({ x: a[0], y: a[1], z: a[2] });

export function createPhysics(R, level) {
  const world = new R.World({ x: 0, y: 0, z: 0 }); // gravity is the character's own business
  const info = new Map(); // collider handle -> { tag, id, mover? }
  // the bodies of characters (hero, foes): they block each other, but the world's queries (the
  // ground under the feet, ledges, the camera) look through them
  const bodies = new Set();
  const notBody = (c) => !bodies.has(c.handle);
  // what stays put: not a body, a moving platform or a person (they come and go; nav.js maps only the rest)
  const stays = (c) => { if (bodies.has(c.handle)) return false; const m = info.get(c.handle); return !m?.mover && m?.tag !== 'person'; };

  for (const s of level.solids) {
    let desc;
    if (s.shape === 'box') {
      desc = R.ColliderDesc.cuboid(...s.half).setTranslation(s.at[0], s.at[1] + s.half[1], s.at[2]);
    } else if (s.shape === 'cyl') {
      desc = R.ColliderDesc.cylinder(s.h / 2, s.r).setTranslation(s.at[0], s.at[1] + s.h / 2, s.at[2]);
    } else if (s.shape === 'wedge') {
      desc = R.ColliderDesc.convexHull(new Float32Array(s.points.flat())).setTranslation(...s.at);
    } else if (s.shape === 'mesh') {
      desc = R.ColliderDesc.trimesh(s.vertices, s.indices);
    }
    desc.setRotation(quatY(s.yaw || 0)).setFriction(0);
    const c = world.createCollider(desc);
    info.set(c.handle, { tag: s.tag, id: s.id, nohook: !!s.nohook, ...(s.surface ? { surface: s.surface } : {}) }); // surface: a floor's sound (props.js)
  }

  const movers = level.movers.map((m) => {
    const p = moverAt(m, 0);
    // a collider with no body, moved by hand like the hero's: Rapier's character controller
    // sticks to a kinematic body's top (every move along it hits it again at distance 0)
    const collider = world.createCollider(R.ColliderDesc.cuboid(...m.half).setTranslation(p[0], p[1] + m.half[1], p[2]).setFriction(0));
    const mv = { ...m, collider, pos: p, delta: [0, 0, 0] };
    info.set(collider.handle, { tag: 'mover', id: m.id, mover: mv });
    return mv;
  });

  world.step();
  let t = 0;

  const phys = {
    R, world, level, info, movers,
    get time() { return t; },

    /** Registers a character's collider: rays and the camera sweep look through it. */
    addBody(collider) { bodies.add(collider.handle); info.set(collider.handle, { tag: 'body' }); },
    /** Not a character's body (a filter for one that passes through the others: a flier over the walkers, SG.1). */
    notBody,

    /** Moves the movers to time t + dt and steps the world. */
    step(dt) {
      t += dt;
      world.timestep = dt;
      for (const m of movers) {
        const p = moverAt(m, t);
        m.delta = [p[0] - m.pos[0], p[1] - m.pos[1], p[2] - m.pos[2]];
        m.pos = p;
        m.collider.setTranslation({ x: p[0], y: p[1] + m.half[1], z: p[2] });
      }
      world.step();
    },

    /** First hit along a ray (characters' bodies are looked through): { dist, point, normal, tag, id, mover, nohook } or null. */
    ray(origin, dir, max, exclude = null) {
      const hit = world.castRayAndGetNormal(new R.Ray(v3(origin), v3(dir)), max, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, exclude || undefined, undefined, notBody);
      if (!hit) return null;
      const d = hit.timeOfImpact;
      const meta = info.get(hit.collider.handle) || {};
      return {
        dist: d, point: [origin[0] + dir[0] * d, origin[1] + dir[1] * d, origin[2] + dir[2] * d],
        normal: [hit.normal.x, hit.normal.y, hit.normal.z], tag: meta.tag || 'solid', id: meta.id, mover: meta.mover || null, nohook: !!meta.nohook,
        ...(meta.surface ? { surface: meta.surface } : {}),
      };
    },

    /** How far a ball of radius r can travel from origin along dir (unit) before touching something (solid: only what stays put, nav.js). */
    sweepBall(origin, dir, max, r, exclude = null, solid = false) {
      const hit = world.castShape(v3(origin), { x: 0, y: 0, z: 0, w: 1 }, v3(dir), new R.Ball(r), 0, max, false, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, exclude || undefined, undefined, solid ? stays : notBody);
      return hit ? hit.time_of_impact ?? hit.timeOfImpact : max;
    },

    /** Does an upright cylinder body (feet at p) overlap anything (solid: only what stays put, nav.js)? */
    bodyBlocked(p, radius, height, exclude = null, solid = false) {
      let blocked = false;
      world.intersectionsWithShape(
        { x: p[0], y: p[1] + height / 2 + 0.03, z: p[2] }, { x: 0, y: 0, z: 0, w: 1 }, new R.Cylinder(height / 2 - 0.02, radius - 0.02),
        () => { blocked = true; return false; }, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, exclude || undefined, undefined, solid ? stays : undefined,
      );
      return blocked;
    },

    /** The moving platform overlapping an upright cylinder body (feet at p), or null. */
    moverInBody(p, radius, height, exclude = null) {
      let found = null;
      world.intersectionsWithShape(
        { x: p[0], y: p[1] + height / 2 + 0.03, z: p[2] }, { x: 0, y: 0, z: 0, w: 1 }, new R.Cylinder(height / 2 - 0.02, radius - 0.02),
        (c) => { const m = info.get(c.handle)?.mover; if (m) { found = m; return false; } return true; },
        R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, exclude || undefined,
      );
      return found;
    },

    waterAt: (p) => waterAt(level, p),

    /** A box the mechanisms move by hand (a door, a crate, a breakable wall, a switch's post); at: bottom-centre. */
    addBox(meta, at, half, yaw = 0) {
      const c = world.createCollider(R.ColliderDesc.cuboid(...half).setTranslation(at[0], at[1] + half[1], at[2]).setRotation(quatY(yaw)).setFriction(0));
      info.set(c.handle, meta);
      return c;
    },
    /** Puts such a box's bottom-centre at p. */
    placeBox(c, p, half) { c.setTranslation({ x: p[0], y: p[1] + half[1], z: p[2] }); },

    /** What overlaps a box (bottom-centre at, half extents, yaw), but `exclude`: [{ tag, id, body }]. */
    overlaps(at, half, yaw = 0, exclude = null) {
      const out = [];
      world.intersectionsWithShape(
        { x: at[0], y: at[1] + half[1], z: at[2] }, quatY(yaw), new R.Cuboid(...half),
        (c) => { const m = info.get(c.handle) || {}; out.push({ tag: m.tag || 'solid', id: m.id, body: bodies.has(c.handle) }); return true; },
        R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, exclude || undefined,
      );
      return out;
    },

    /** Collider outlines for the debug view: { vertices, colors } from Rapier. */
    debugLines() { return world.debugRender(); },
  };
  return phys;
}
