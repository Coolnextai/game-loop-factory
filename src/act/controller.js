// The hero's body: an upright cylinder (flat feet: no riding up step corners)
// moved by Rapier's character controller, and a
// small state machine on top of it. Ground (idle, walk, run, sprint, crouch,
// slide on steep slopes, land), air (jump, fall), ledge (vault, hang,
// shimmy, climb up), climbable walls, water (wade, swim) and riding moving
// platforms. No rendering here: the view reads ch.anim. Runs in Node.
//
// Units: meters, seconds, radians. Facing: yaw 0 looks toward +z, yaw 90deg toward +x.
import { DEG } from './level.js';

export const MOVE = {
  radius: 0.3, height: 1.8, crouchHeight: 1.1, skin: 0.02,
  walk: 2.2, run: 5.5, sprint: 8.0, crouchSpeed: 1.8,
  accel: 45, decel: 60, airAccel: 14, airDrag: 0.4,
  turn: 14, turnAir: 5,
  gravity: 26, fallMul: 1.5, jumpHeight: 1.3, jumpCut: 0.45, jumpMinHold: 0.09, maxFall: 34,
  coyote: 0.12, buffer: 0.14,
  stepUp: 0.35, snap: 0.3, maxSlope: 46, slideAccel: 16, slideControl: 0.3,
  softLand: 5, hardLand: 15, softLandTime: 0.12, hardLandTime: 0.34,
  // ledges: forward probes up to reach above the feet find a wall and its top
  vaultMax: 1.1, grabReach: 2.3, hangDrop: 2.05, grabVy: 3, shimmy: 1.3, hangPush: 0.25,
  vaultTime: 0.32, climbUpTime: 0.62,
  climb: 1.7, // climbable walls (tag 'climb')
  wadeDepth: 0.45, wade: 0.55, swimDepth: 1.2, floatDepth: 1.4, swim: 2.4, swimFast: 4.0, swimAccel: 7, swimReach: 2.3,
};

const hyp = (x, z) => Math.hypot(x, z);
const angleTo = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const ease = (u) => u * u * (3 - 2 * u);

export function createCharacter(phys, { pos = [0, 0, 0], yaw = 0, tune = {} } = {}) {
  const R = phys.R; const T = { ...MOVE, ...tune };
  const hhStand = T.height / 2;
  const hhCrouch = T.crouchHeight / 2;
  const collider = phys.world.createCollider(R.ColliderDesc.cylinder(hhStand, T.radius).setTranslation(pos[0], pos[1] + hhStand + T.skin, pos[2]));
  const kcc = phys.world.createCharacterController(T.skin);
  kcc.enableAutostep(T.stepUp, 0.12, false);
  kcc.enableSnapToGround(T.snap);
  kcc.setMaxSlopeClimbAngle(T.maxSlope * DEG);
  kcc.setMinSlopeSlideAngle(T.maxSlope * DEG);
  kcc.setSlideEnabled(true);
  const filter = R.QueryFilterFlags.EXCLUDE_SENSORS;

  const ch = {
    T, collider, kcc,
    feet: [...pos], vel: [0, 0, 0], yaw, mode: 'ground', crouch: false, grounded: false,
    ground: null, below: Infinity, slope: 0, onMover: null,
    coyote: 0, buffer: 0, jumping: false, cut: false, land: 0, landHard: false, peakY: pos[1], fell: 0,
    grabCool: 0, hang: null, mantle: null, climb: null, water: null, depth: 0,
    lastSafe: [...pos], safeT: 0, spawn: [...pos], spawnYaw: yaw,
    anim: { pose: 'idle', speed: 0, dist: 0, vy: 0, t: 0, side: 0, up: 0, k: 0, turn: 0, wade: 0 },
  };

  const hh = () => (ch.crouch ? hhCrouch : hhStand);
  const height = () => (ch.crouch ? T.crouchHeight : T.height);
  const setFeet = (p) => {
    ch.feet = [p[0], p[1], p[2]];
    collider.setTranslation({ x: p[0], y: p[1] + hh() + T.skin, z: p[2] });
  };
  const setCrouch = (on) => {
    if (on === ch.crouch) return true;
    if (!on && phys.bodyBlocked(ch.feet, T.radius, T.height, collider)) return false;
    ch.crouch = on;
    collider.setHalfHeight(hh());
    setFeet(ch.feet);
    return true;
  };
  const facing = () => [Math.sin(ch.yaw), 0, Math.cos(ch.yaw)];
  const faceAway = (n) => { ch.yaw = Math.atan2(-n[0], -n[2]); };

  function kccMove(d) {
    kcc.computeColliderMovement(collider, { x: d[0], y: d[1], z: d[2] }, filter);
    const m = kcc.computedMovement();
    setFeet([ch.feet[0] + m.x, ch.feet[1] + m.y, ch.feet[2] + m.z]);
    const normals = [];
    for (let i = 0; i < kcc.numComputedCollisions(); i++) {
      const c = kcc.computedCollision(i);
      if (c) normals.push([c.normal1.x, c.normal1.y, c.normal1.z]);
    }
    return { m: [m.x, m.y, m.z], grounded: kcc.computedGrounded(), normals };
  }

  function probeGround() {
    const up = 0.3;
    const hit = phys.ray([ch.feet[0], ch.feet[1] + up, ch.feet[2]], [0, -1, 0], 60, collider);
    ch.below = hit ? Math.max(0, hit.dist - up) : Infinity;
    ch.ground = hit && ch.below < 0.2 ? hit : null;
    ch.slope = hit && ch.below < 0.6 ? Math.acos(Math.min(1, Math.max(-1, hit.normal[1]))) : 0;
    ch.groundHit = hit;
  }

  /**
   * A ledge in front: a near-vertical face within reach along dir, and a flat
   * top no higher than `reach` above the feet with room to stand (crouched at least).
   * Returns { h, top, n, edge, stand } or null.
   */
  function findLedge(dir, reach, minH = 0.4) {
    const r = T.radius; const f = ch.feet;
    for (let y = 0.3; y <= reach - 0.05; y += 0.25) {
      const o = [f[0], f[1] + y, f[2]];
      const w = phys.ray(o, dir, r + 0.45, collider);
      if (!w || Math.abs(w.normal[1]) > 0.35) continue;
      const nl = hyp(w.normal[0], w.normal[2]);
      const n = [w.normal[0] / nl, 0, w.normal[2] / nl];
      if (-(n[0] * dir[0] + n[2] * dir[2]) < 0.55) return null; // glancing: not a ledge in front
      // look down onto the wall's top from above the reach, a little inside the face
      const inX = w.point[0] - n[0] * 0.2; const inZ = w.point[2] - n[2] * 0.2;
      const from = f[1] + reach + 0.35;
      const t = phys.ray([inX, from, inZ], [0, -1, 0], reach + 0.35 - y + 0.05, collider);
      if (!t || t.dist < 0.05 || t.normal[1] < 0.75) return null;
      const top = t.point[1]; const h = top - f[1];
      if (h < minH || h > reach) return null;
      const edge = [w.point[0], top, w.point[2]];
      const stand = [edge[0] - n[0] * (r + 0.2), top + 0.01, edge[2] - n[2] * (r + 0.2)];
      if (phys.bodyBlocked(stand, r, T.crouchHeight, collider)) return null;
      return { h, top, n, edge, stand, tag: w.tag };
    }
    return null;
  }

  function startMantle(ledge, kind) {
    const speed = hyp(ch.vel[0], ch.vel[2]);
    ch.mode = 'mantle';
    ch.mantle = { from: [...ch.feet], to: ledge.stand, t: 0, dur: kind === 'vault' ? T.vaultTime + ledge.h * 0.08 : T.climbUpTime, kind, keep: kind === 'vault' ? Math.min(speed, T.run) * 0.6 : 0 };
    ch.hang = null; ch.climb = null;
    faceAway(ledge.n);
    ch.vel = [0, 0, 0];
  }

  function startHang(ledge) {
    const feet = [ledge.edge[0] + ledge.n[0] * (T.radius + 0.06), ledge.top - T.hangDrop, ledge.edge[2] + ledge.n[2] * (T.radius + 0.06)];
    if (phys.bodyBlocked(feet, T.radius, T.height, collider)) { startMantle(ledge, 'climbUp'); return; }
    ch.mode = 'hang'; ch.hang = { top: ledge.top, n: ledge.n, edge: ledge.edge };
    ch.vel = [0, 0, 0]; ch.jumping = false;
    faceAway(ledge.n);
    setCrouch(false);
    setFeet(feet);
  }

  function letGo(push = 1, up = 0) {
    const n = ch.hang?.n || ch.climb?.n || [0, 0, 0];
    ch.mode = 'air'; ch.hang = null; ch.climb = null; ch.grabCool = 0.4;
    ch.vel = [n[0] * push, up, n[2] * push]; ch.jumping = up > 0; ch.cut = true; ch.peakY = ch.feet[1];
  }

  function wallAhead(dir, y = 1.0) {
    const w = phys.ray([ch.feet[0], ch.feet[1] + y, ch.feet[2]], dir, T.radius + 0.4, collider);
    if (!w || Math.abs(w.normal[1]) > 0.35) return null;
    const nl = hyp(w.normal[0], w.normal[2]);
    return { ...w, n: [w.normal[0] / nl, 0, w.normal[2] / nl] };
  }

  function turnToward(dir, rate, dt) {
    const want = Math.atan2(dir[0], dir[2]);
    const d = angleTo(ch.yaw, want);
    const stepA = Math.max(-rate * dt, Math.min(rate * dt, d));
    ch.yaw += stepA;
    return stepA / dt;
  }

  // ---------------------------------------------------------------- states

  function stepMantle(dt) {
    const m = ch.mantle; m.t += dt;
    const k = Math.min(1, m.t / m.dur);
    const rise = 0.62;
    let p;
    if (k < rise) {
      const u = ease(k / rise);
      p = [m.from[0], m.from[1] + (m.to[1] - m.from[1]) * u, m.from[2]];
    } else {
      const u = ease((k - rise) / (1 - rise));
      p = [m.from[0] + (m.to[0] - m.from[0]) * u, m.to[1], m.from[2] + (m.to[2] - m.from[2]) * u];
    }
    setFeet(p);
    ch.anim.k = k;
    if (k >= 1) {
      ch.mode = 'ground'; ch.mantle = null;
      const f = facing();
      ch.vel = [f[0] * m.keep, 0, f[2] * m.keep];
      if (phys.bodyBlocked(ch.feet, T.radius, T.height, collider)) setCrouch(true);
      kccMove([0, -0.05, 0]);
      ch.peakY = ch.feet[1];
    }
  }

  function stepHang(intent, dt) {
    const h = ch.hang; const n = h.n;
    const right = [n[2], 0, -n[0]];
    const mv = intent.move;
    const up = -(mv[0] * n[0] + mv[1] * n[2]);
    const side = mv[0] * right[0] + mv[1] * right[2];
    ch.anim.side = 0;
    h.pushT = up > 0.6 ? (h.pushT || 0) + dt : 0;
    if (intent.jumpPressed || h.pushT > T.hangPush) {
      const stand = [h.edge[0] - n[0] * (T.radius + 0.2), h.top + 0.01, h.edge[2] - n[2] * (T.radius + 0.2)];
      if (!phys.bodyBlocked(stand, T.radius, T.crouchHeight, collider)) { startMantle({ ...h, stand, h: h.top - ch.feet[1] }, 'climbUp'); return; }
    }
    if (intent.crouchPressed || up < -0.6) { letGo(1.2, 0); return; }
    if (Math.abs(side) > 0.25) {
      const s = Math.sign(side) * T.shimmy * Math.min(1, Math.abs(side)) * dt;
      const edge = [h.edge[0] + right[0] * s, h.top, h.edge[2] + right[2] * s];
      // the ledge must go on: a top at the same height just inside, and the wall under it
      const lead = [edge[0] + right[0] * Math.sign(side) * T.radius, edge[2] + right[2] * Math.sign(side) * T.radius];
      const t = phys.ray([lead[0] - n[0] * 0.2, h.top + 0.6, lead[1] - n[2] * 0.2], [0, -1, 0], 0.9, collider);
      const feet = [ch.feet[0] + right[0] * s, ch.feet[1], ch.feet[2] + right[2] * s];
      const wall = phys.ray([lead[0] + n[0] * 0.3, h.top - 0.15, lead[1] + n[2] * 0.3], [-n[0], 0, -n[2]], 0.6, collider);
      if (t && t.normal[1] > 0.75 && Math.abs(t.point[1] - h.top) < 0.12 && wall && !phys.bodyBlocked(feet, T.radius, T.height, collider)) {
        h.edge = edge; setFeet(feet); ch.anim.side = Math.sign(side); ch.anim.dist += Math.abs(s);
      }
    }
  }

  function stepClimb(intent, dt) {
    const c = ch.climb; const n = c.n;
    const right = [n[2], 0, -n[0]];
    const mv = intent.move;
    const up = -(mv[0] * n[0] + mv[1] * n[2]);
    const side = mv[0] * right[0] + mv[1] * right[2];
    if (intent.jumpPressed) { letGo(4.5, 6); return; }
    if (intent.crouchPressed) { letGo(0.8, 0); return; }
    const v = [right[0] * side * T.climb, up * T.climb, right[2] * side * T.climb];
    const before = [...ch.feet];
    const res = kccMove([v[0] * dt - n[0] * 0.03, v[1] * dt, v[2] * dt - n[2] * 0.03]);
    ch.anim.up = up; ch.anim.side = side; ch.anim.dist += hyp(v[0], v[2]) * dt + Math.abs(v[1]) * dt;
    if (up < -0.2 && res.grounded) { ch.mode = 'ground'; ch.climb = null; return; }
    const w = wallAhead([-n[0], 0, -n[2]], 1.1);
    if (w && w.tag === 'climb') { c.n = w.n; faceAway(w.n); return; }
    if (!w && up > 0) {
      const ledge = findLedge([-n[0], 0, -n[2]], 1.6, 0.2);
      if (ledge) { startMantle(ledge, 'climbUp'); return; }
    }
    // off the climbable surface: undo the step
    setFeet(before);
    if (!w && !wallAhead([-n[0], 0, -n[2]], 0.4)) letGo(0.5, 0);
  }

  function stepSwim(intent, dt, surface) {
    const mv = intent.move; const mag = hyp(mv[0], mv[1]);
    const target = surface - T.floatDepth;
    ch.vel[1] += ((target - ch.feet[1]) * 30 - ch.vel[1] * 9) * dt;
    const sp = intent.sprint ? T.swimFast : T.swim;
    const want = [mv[0] * sp, mv[1] * sp];
    const dvx = want[0] - ch.vel[0]; const dvz = want[1] - ch.vel[2];
    const dl = hyp(dvx, dvz); const mx = T.swimAccel * dt;
    if (dl > mx) { ch.vel[0] += dvx / dl * mx; ch.vel[2] += dvz / dl * mx; } else { ch.vel[0] = want[0]; ch.vel[2] = want[1]; }
    if (mag > 0.1) ch.anim.turn = turnToward([mv[0], 0, mv[1]], T.turn * 0.6, dt);
    const res = kccMove([ch.vel[0] * dt, ch.vel[1] * dt, ch.vel[2] * dt]);
    ch.anim.dist += hyp(res.m[0], res.m[2]);
    if (mag > 0.3) {
      const d = [mv[0] / mag, 0, mv[1] / mag];
      const ledge = findLedge(d, T.swimReach, 0.3);
      if (ledge) { startMantle(ledge, 'climbUp'); return; }
    }
    const depth = surface - ch.feet[1];
    if (depth < T.swimDepth - 0.2 && res.grounded) { ch.mode = 'ground'; ch.vel[1] = 0; }
  }

  function stepBody(intent, dt) {
    const mv = intent.move; const mag = hyp(mv[0], mv[1]);
    const dir = mag > 0.05 ? [mv[0] / mag, 0, mv[1] / mag] : null;
    const wasGrounded = ch.grounded;

    // crouch: held on the ground; stand up whenever there is room
    if (intent.crouch && wasGrounded) setCrouch(true);
    else if (ch.crouch) setCrouch(false);

    // target ground speed
    let base = ch.crouch ? T.crouchSpeed : intent.sprint ? T.sprint : T.run;
    if (intent.walk) base = Math.min(base, T.walk);
    let target = dir ? base * Math.min(1, mag) : 0;
    if (ch.depth > T.wadeDepth) target *= T.wade;
    if (ch.land > 0 && ch.landHard) target *= 0.2;
    const steep = wasGrounded && ch.slope > T.maxSlope * DEG;
    if (steep) target *= T.slideControl;
    const want = dir ? [dir[0] * target, dir[2] * target] : [0, 0];

    // horizontal velocity
    const vx = ch.vel[0]; const vz = ch.vel[2];
    if (wasGrounded) {
      const dvx = want[0] - vx; const dvz = want[1] - vz; const dl = hyp(dvx, dvz);
      const speeding = hyp(want[0], want[1]) >= hyp(vx, vz) && (want[0] * vx + want[1] * vz) >= 0;
      const mx = (speeding ? T.accel : T.decel) * dt;
      if (dl > mx) { ch.vel[0] += dvx / dl * mx; ch.vel[2] += dvz / dl * mx; } else { ch.vel[0] = want[0]; ch.vel[2] = want[1]; }
    } else if (dir) {
      // air: steer toward the input, never faster than the larger of the take-off speed and the target
      const cap = Math.max(hyp(vx, vz), target);
      ch.vel[0] += (want[0] - vx) * Math.min(1, T.airAccel * dt / Math.max(1, cap));
      ch.vel[2] += (want[1] - vz) * Math.min(1, T.airAccel * dt / Math.max(1, cap));
      const s = hyp(ch.vel[0], ch.vel[2]); if (s > cap) { ch.vel[0] *= cap / s; ch.vel[2] *= cap / s; }
    } else {
      const k = Math.max(0, 1 - T.airDrag * dt); ch.vel[0] *= k; ch.vel[2] *= k;
    }
    if (steep && ch.groundHit) {
      const n = ch.groundHit.normal; const nl = hyp(n[0], n[2]) || 1;
      ch.vel[0] += n[0] / nl * T.slideAccel * dt; ch.vel[2] += n[2] / nl * T.slideAccel * dt;
    }

    // facing
    if (dir && !steep) ch.anim.turn = turnToward(dir, wasGrounded ? T.turn : T.turnAir, dt); else ch.anim.turn = 0;

    // jumping: buffered, with coyote time; a low wall in front is vaulted instead
    if (wasGrounded) ch.coyote = T.coyote; else ch.coyote -= dt;
    if (ch.buffer > 0 && (wasGrounded || ch.coyote > 0) && !steep) {
      if (dir) {
        const low = findLedge(dir, T.vaultMax, T.stepUp + 0.05);
        if (low) { ch.buffer = 0; startMantle(low, 'vault'); return; }
      }
      if (!ch.crouch || setCrouch(false)) {
        ch.vel[1] = Math.sqrt(2 * T.gravity * T.jumpHeight);
        ch.jumping = true; ch.cut = false; ch.buffer = 0; ch.coyote = 0; ch.peakY = ch.feet[1]; ch.jumpT = 0;
      }
    }
    // a short tap still gives a real hop: the cut comes only after the minimum hold
    if (ch.jumping) ch.jumpT = (ch.jumpT || 0) + dt;
    if (ch.jumping && !intent.jump && ch.vel[1] > 0 && !ch.cut && ch.jumpT >= T.jumpMinHold) { ch.vel[1] *= T.jumpCut; ch.cut = true; }
    const rising = ch.vel[1] > 0;
    if (!wasGrounded || rising || steep) {
      ch.vel[1] -= T.gravity * (ch.vel[1] > 0 ? 1 : T.fallMul) * dt;
      if (ch.vel[1] < -T.maxFall) ch.vel[1] = -T.maxFall;
    } else ch.vel[1] = 0;

    // ride a moving platform: move with it first (it already moved this tick)
    if (wasGrounded && ch.onMover) {
      const d = ch.onMover.delta;
      const to = [ch.feet[0] + d[0], ch.feet[1] + d[1], ch.feet[2] + d[2]];
      if (!phys.bodyBlocked(to, T.radius, height(), collider)) setFeet(to); else kccMove(d);
    }
    const want3 = [ch.vel[0] * dt, wasGrounded && !rising && !steep ? 0 : ch.vel[1] * dt, ch.vel[2] * dt];
    const vyBefore = ch.vel[1];
    const res = kccMove(want3);

    // in the air, walls take the part of the velocity that goes into them; ceilings stop a rise.
    // (on the ground the speed is steered to the input every step anyway, and cutting it
    // at a step's face would stop the controller stepping up)
    ch.moved = hyp(res.m[0], res.m[2]) / dt;
    for (const n of res.normals) {
      if (Math.abs(n[1]) < 0.4 && !wasGrounded) {
        const nl = hyp(n[0], n[2]); const nx = n[0] / nl; const nz = n[2] / nl;
        const into = ch.vel[0] * nx + ch.vel[2] * nz;
        if (into < 0) { ch.vel[0] -= into * nx; ch.vel[2] -= into * nz; }
      } else if (n[1] < -0.4 && ch.vel[1] > 0) ch.vel[1] = 0;
    }
    ch.grounded = res.grounded && ch.vel[1] <= 0.01;
    probeGround();

    if (ch.grounded && ch.slope > T.maxSlope * DEG + 0.02 && ch.below > 0.05) ch.grounded = false;
    // resting on an edge with nothing under the middle: not standing, slip off
    if (ch.grounded && ch.below > 0.35) ch.grounded = false;

    if (ch.grounded) {
      if (!wasGrounded) {
        const impact = -vyBefore;
        ch.fell = ch.peakY - ch.feet[1];
        if (impact > T.hardLand) { ch.land = T.hardLandTime; ch.landHard = true; } else if (impact > T.softLand) { ch.land = T.softLandTime; ch.landHard = false; }
      }
      ch.vel[1] = 0; ch.jumping = false; ch.peakY = ch.feet[1];
      ch.onMover = ch.ground?.mover || null;
    } else {
      ch.peakY = Math.max(ch.peakY, ch.feet[1]);
      ch.onMover = null;
    }
    ch.mode = ch.grounded ? (ch.slope > T.maxSlope * DEG ? 'slide' : 'ground') : (ch.slope > T.maxSlope * DEG && ch.below < 0.25 ? 'slide' : 'air');

    // grab a ledge or a climbable wall while pushing toward it
    if (dir && ch.grabCool <= 0) {
      const w = wallAhead(dir, 1.0);
      if (w && w.tag === 'climb' && -(w.n[0] * dir[0] + w.n[2] * dir[2]) > 0.7) {
        ch.mode = 'climb'; ch.climb = { n: w.n }; ch.vel = [0, 0, 0]; ch.jumping = false; setCrouch(false); faceAway(w.n);
        return;
      }
      // only in a real jump or fall, not when the body slips off an edge
      if (ch.mode === 'air' && (ch.jumping || ch.vel[1] < -2)) {
        // a top just above the feet is vaulted at any point of the jump; a high one is grabbed near the peak
        const ledge = findLedge(dir, T.grabReach, 0.1);
        if (ledge && ledge.h <= T.vaultMax) startMantle(ledge, 'vault');
        else if (ledge && ch.vel[1] < T.grabVy) startHang(ledge);
      }
    }
  }

  // ---------------------------------------------------------------- tick

  ch.step = (intent, dt) => {
    ch.anim.t += dt;
    if (intent.jumpPressed) ch.buffer = T.buffer; else ch.buffer = Math.max(0, ch.buffer - dt);
    ch.grabCool = Math.max(0, ch.grabCool - dt);
    ch.land = Math.max(0, ch.land - dt);

    const surface = phys.waterAt([ch.feet[0], ch.feet[1] + 0.05, ch.feet[2]]);
    ch.water = surface; ch.depth = surface != null ? surface - ch.feet[1] : 0;

    if (ch.mode === 'mantle') stepMantle(dt);
    else if (ch.mode === 'hang') stepHang(intent, dt);
    else if (ch.mode === 'climb') stepClimb(intent, dt);
    else if (ch.mode === 'swim' || (surface != null && ch.depth > T.swimDepth)) {
      if (ch.mode !== 'swim') { ch.mode = 'swim'; ch.vel[1] *= 0.3; ch.jumping = false; setCrouch(false); }
      stepSwim(intent, dt, surface ?? ch.feet[1] + T.floatDepth);
      probeGround();
    } else stepBody(intent, dt);

    // safety: back to the last safe ground when falling out of the level
    if (ch.feet[1] < phys.level.killY) ch.teleport(ch.lastSafe, ch.yaw);
    if (ch.mode === 'ground' && !ch.onMover && ch.depth < T.wadeDepth) {
      ch.safeT += dt; if (ch.safeT > 0.5) { ch.lastSafe = [...ch.feet]; ch.safeT = 0; }
    }
    updateAnim(dt);
  };

  function updateAnim(dt) {
    const a = ch.anim;
    // what the body actually did: pushing into a wall is standing still
    const sp = ch.mode === 'swim' ? hyp(ch.vel[0], ch.vel[2]) : Math.min(hyp(ch.vel[0], ch.vel[2]), ch.moved ?? 0);
    a.speed = sp; a.vy = ch.vel[1]; a.wade = Math.min(1, ch.depth / T.swimDepth);
    if (ch.mode === 'ground' || ch.mode === 'slide' || ch.mode === 'air') a.dist += sp * dt;
    let pose;
    switch (ch.mode) {
      case 'mantle': pose = ch.mantle.kind; break;
      case 'hang': pose = a.side ? 'shimmy' : 'hang'; break;
      case 'climb': pose = Math.abs(a.up) + Math.abs(a.side) > 0.1 ? 'climb' : 'climbIdle'; break;
      case 'swim': pose = sp > 0.4 ? 'swim' : 'tread'; break;
      case 'slide': pose = 'slide'; break;
      case 'air': pose = ch.vel[1] > 0.5 ? 'jump' : 'fall'; break;
      default:
        if (ch.land > 0) pose = ch.landHard ? 'landHard' : 'land';
        else if (ch.crouch) pose = sp > 0.3 ? 'crouchWalk' : 'crouch';
        else pose = sp < 0.2 ? 'idle' : sp < 3.3 ? 'walk' : sp < 6.8 ? 'run' : 'sprint';
    }
    a.pose = pose;
  }

  ch.teleport = (p, yaw = ch.yaw) => {
    ch.mode = 'ground'; ch.hang = null; ch.mantle = null; ch.climb = null;
    ch.vel = [0, 0, 0]; ch.jumping = false; ch.land = 0; ch.yaw = yaw;
    if (ch.crouch) { ch.crouch = false; collider.setHalfHeight(hhStand); }
    setFeet(p); ch.peakY = p[1]; ch.grounded = false;
    kccMove([0, -0.05, 0]);
    probeGround();
  };

  /** Numbers for the debug panel and the tests. */
  ch.readout = () => ({
    mode: ch.mode, pose: ch.anim.pose, speed: ch.anim.speed, vy: ch.vel[1], grounded: ch.grounded,
    slope: ch.slope / DEG, below: ch.below, feet: [...ch.feet], crouch: ch.crouch, depth: ch.depth, fell: ch.fell,
  });

  setFeet(pos);
  probeGround();
  return ch;
}
