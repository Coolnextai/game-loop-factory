// The hero's body: an upright cylinder (flat feet: no riding up step corners)
// moved by Rapier's character controller, and a
// small state machine on top of it. Ground (idle, walk, run, sprint, crouch,
// slide on steep slopes, the power slide: crouch at speed, land), air (jump, fall), ledge (vault, hang,
// shimmy, climb up), climbable walls, water (wade, swim), riding moving
// platforms, and being pulled along a line (a gameplay module's hook: ch.pullTo).
// No rendering here: the view reads ch.anim. Runs in Node.
//
// step(intent, dt): intent = { move: [x, z] (world, length <= 1), jump, jumpPressed, crouch,
// crouchPressed, sprint, walk } and, from a fighter (combat.js):
//   drive: { vel: [vx, vz], yaw? }  the body is driven (a roll, a lunge, a knock-back): that is
//                                   its level speed, no steering, no jumping or grabbing
//   face: yaw                       keep facing this way and move any way (locked on): strafing
//   faceFree: true                  ...at full speed (first person: the body faces the view)
//   speedCap: m/s                   no faster than this (guarding, charging a blow)
// ch.pullTo(to, { speed, accel, exit }): pulled along the line to `to` (the feet), the input aside:
// the speed along it builds at accel m/s^2 to speed m/s (from the speed it already had that way),
// what it had across the line dies away. Arrived, it leaves with velocity exit (an array: off onto
// a ledge), 'carry' (the speed it has: a ring, a ceiling), 'flat' (that speed, level: the ground)
// or 'wall' (stopped against a wall: it takes hold of a ledge there if it can, else drops, a jump
// just after still counting). Something in the way stops it there: it takes hold of a ledge
// there if it can, else falls.
// ch.letGo({ jump }): off the line on the way, with all its speed (pullEnd 'released'); jump, or a
// jump pressed while on the line, adds a jump on top. The base lets go itself on jump (a jump)
// and crouch; a jump just after letting go still counts (coyote).
//
// Units: meters, seconds, radians. Facing: yaw 0 looks toward +z, yaw 90deg toward +x.
import { DEG } from './level.js';

// The part it is in a game (parts.js, SU.18): the hero's moves are in every game; their clips are the body table's.
export const PART = {
  id: 'moves', name: '动作', group: 'hero', pick: 'always', stage: 'try', components: ['body'], about: '主角怎么走、跑、跳、攀、翻滚、游泳，每个状态放哪段动作',
  // on its stage (stage.js): a course made from the hero's own limits, so each of its moves has a place to be tried
  show: { mine: () => false, extra: () => course(), keys: ['jump', 'sprint', 'crouch', 'roll'] },
};
const r1 = (v) => Math.round(v * 10) / 10;
/** Something for each move, at the heights the hero's numbers make: a step up, a ledge to vault, one to grab, a beam, a pool. */
export function course(T = MOVE) {
  const vault = r1(T.vaultMax); const grab = r1(T.grabReach - 0.1); const high = r1(T.grabReach + T.jumpHeight - 0.3);
  return [
    { kind: 'stairs', at: [0, 0, 0], steps: 5, rise: 0.2, run: 0.45, width: 2.4, label: '台阶' },
    { kind: 'ramp', at: [0, 0, 0], size: [3, 1.6, 6], label: '斜坡' },
    { kind: 'box', at: [0, vault / 2, 0], size: [2.4, vault, 2.4], label: `${vault} 米：翻上去` },
    { kind: 'box', at: [0, grab / 2, 0], size: [2.4, grab, 2.4], label: `${grab} 米：抓住边爬上去` },
    { kind: 'box', at: [0, high / 2, 0], size: [2.4, high, 2.4], label: `${high} 米：跳起来抓边` },
    { kind: 'box', at: [0, 0.5, 0], size: [0.5, 1, 8], label: '窄桥：慢慢走' },
    { kind: 'box', at: [0, 1.5, 0], size: [2.4, 3, 2.4], tag: 'climb', label: '能爬的墙' },
    { kind: 'water', at: [0, 0, 0], size: [8, 2.4, 8], label: '水：游过去' },
  ];
}

export const MOVE = {
  radius: 0.3, height: 1.8, crouchHeight: 1.1, skin: 0.02,
  walk: 2.2, run: 5.5, sprint: 8.0, crouchSpeed: 1.8,
  // the body's mass on the ground: a crisp first step (up to kick m/s at kickAccel), then
  // runUp s from standing to a run, sprintUp s more to a sprint; stopTime s from a run to standing
  kick: 1.6, kickAccel: 30, runUp: 0.32, sprintUp: 0.5, stopTime: 0.22,
  // grip: how fast sideways sliding dies (m/s^2); turning slows with speed (rad/s standing, at a
  // run, at a sprint), so a run turns in an arc. An input more than pivotAt degrees off the
  // facing while moving faster than kick is a skid: brake to a stop, barely turning (skidTurn),
  // then turn round where it stands. Slower than kick it sets off fully once the facing is within
  // startFull degrees of the input, not at all beyond startNone (it turns first)
  grip: 30, turnStill: 14, turnRun: 6.5, turnSprint: 4, skidTurn: 1.5, pivotAt: 100, startFull: 45, startNone: 120,
  airAccel: 6, airDrag: 0.2, turnAir: 3.5,
  // one jump height, reached in apexTime s; falling is fallMul times faster; inside apexBand m/s
  // of the top gravity is apexMul of itself (a short float)
  jumpHeight: 1.2, apexTime: 0.36, fallMul: 1.7, apexBand: 1.0, apexMul: 0.7, maxFall: 34,
  coyote: 0.12, buffer: 0.14, wallCoyote: 0.3, // (a hook's pull that ends against a wall: a jump off it)
  // more jumps in the air before the feet are back on the ground, and more hook ropes in the air (read
  // by mods/hook.js): none in the base, given by modifiers (modifiers.js: a card)
  airJumps: 0, hookAir: 0,
  stepUp: 0.35, snap: 0.3, maxSlope: 46,
  // walking straight up a slope takes wind out of the stride: from hillAt degrees, down to hillPace of the speed at
  // maxSlope (1: none). A level whose hero may walk up steeper ground than the base says so (level.move)
  hillAt: 24, hillPace: 1,
  // a slope steeper than maxSlope: the feet skid down it, the body turns to face down; speed
  // grows with the steepness (gravity's pull along it less slideDrag) up to slideMax; the
  // player steers across at slideControl of the run speed, slideSteer m/s² to get there
  slideMax: 8, slideDrag: 3, slideControl: 0.35, slideSteer: 6, slideTurn: 5,
  // the power slide: crouch on the ground going at least powerMin m/s (or land crouching that
  // fast). Low (the crouch's height: under low roofs), the speed bleeding at powerFric +
  // powerDrag * speed m/s^2, a slope adding powerGrav * its pull along the slide (down: faster,
  // to powerMax at most from the slope; up: slower), the stick bending it at powerTurn rad/s
  // (back against it: powerBrake m/s^2 more). Over below powerEnd m/s, or when the crouch is let
  // go where there is room to stand. A jump or an action out of it keeps the speed
  powerMin: 6.2, powerFric: 2.2, powerDrag: 0.22, powerGrav: 16, powerMax: 16, powerTurn: 1.6, powerBrake: 7, powerEnd: 2.6,
  softLand: 5, hardLand: 15, softLandTime: 0.12, hardLandTime: 0.34,
  // the feet are within footR of the middle. Standing where part of that circle has no ground
  // (a beam, an edge) draws the hero toward the ground at footPull m/s, unless the player heads
  // off; nothing under the middle but ground under the feet is still standing; nothing under the
  // feet either, the body (resting on its rim) slips off at slipAccel
  footR: 0.1, footPull: 1.2, slipAccel: 14,
  // ledges: forward probes up to reach above the feet find a wall and its top
  vaultMax: 1.1, grabReach: 2.3, hangDrop: 2.05, grabVy: 3, shimmy: 1.3, hangPush: 0.25,
  vaultTime: 0.32, climbUpTime: 0.62,
  climb: 1.7, // climbable walls (tag 'climb')
  wadeDepth: 0.45, wade: 0.55, swimDepth: 1.2, floatDepth: 1.4, swim: 2.4, swimFast: 4.0, swimAccel: 7, swimReach: 2.3,
  // under water: crouch held dives at dive m/s, jump held rises at rise m/s, neither floats back
  // up at buoy m/s; with the head under the surface for breath s the hero has drowned
  dive: 2.2, rise: 2.8, buoy: 1.0, diveAccel: 8, breath: 8,
  // facing one way and moving another (locked on to a foe): at most strafe m/s
  strafe: 3.4,
};

const hyp = (x, z) => Math.hypot(x, z);
const lerp = (a, b, u) => a + (b - a) * Math.max(0, Math.min(1, u));

/** Numbers that follow from the tuning: gravity and take-off speed from the jump's height and time. */
export function derived(T) {
  const gravity = 2 * T.jumpHeight / (T.apexTime ** 2);
  const jumpV = 2 * T.jumpHeight / T.apexTime;
  const fallTime = Math.sqrt(2 * T.jumpHeight / (gravity * T.fallMul));
  return {
    gravity, jumpV, airTime: T.apexTime + fallTime,
    runAccel: (T.run - T.kick) / Math.max(0.02, T.runUp - T.kick / T.kickAccel),
    sprintAccel: (T.sprint - T.run) / Math.max(0.02, T.sprintUp),
    decel: T.run / Math.max(0.02, T.stopTime),
  };
}
const angleTo = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const ease = (u) => u * u * (3 - 2 * u);

const MOVES_AWAY = new Set(['crate', 'door', 'breakable']);

export function createCharacter(phys, { pos = [0, 0, 0], yaw = 0, tune = {}, dormant = false, sensor = false } = {}) {
  const R = phys.R; const T = { ...MOVE, ...tune };
  const hhStand = T.height / 2;
  const hhCrouch = T.crouchHeight / 2;
  // Sleeping waves and unfilled ally slots need an identity and home, but
  // no Rapier body. Explicit physics access still yields the real collider.
  let collider, kcc;
  function mount() {
    if (collider) return;
    collider = phys.world.createCollider(R.ColliderDesc.cylinder(hhStand, T.radius).setTranslation(pos[0], pos[1] + hhStand + T.skin, pos[2]));
    phys.addBody?.(collider);
    kcc = phys.world.createCharacterController(T.skin);
    kcc.enableAutostep(T.stepUp, 0.12, false);
    kcc.enableSnapToGround(T.snap);
    kcc.setMaxSlopeClimbAngle(T.maxSlope * DEG);
    kcc.setMinSlopeSlideAngle(T.maxSlope * DEG);
    kcc.setSlideEnabled(true);
    if (sensor) collider.setSensor(true);
    if (dormant) collider.setEnabled(false);
    setFeet(ch.feet);
    probeGround();
  }
  const filter = R.QueryFilterFlags.EXCLUDE_SENSORS;

  const ch = {
    T,
    get hasBody() { return !!collider; },
    get collider() { mount(); return collider; },
    get kcc() { mount(); return kcc; },
    feet: [...pos], vel: [0, 0, 0], yaw, mode: 'ground', crouch: false, grounded: false, powerSlide: null,
    ground: null, below: Infinity, slope: 0, onMover: null, braced: false,
    coyote: 0, buffer: 0, airLeft: 0, jumping: false, jumpT: 0, land: 0, landHard: false, impact: 0, peakY: pos[1], fell: 0,
    grabCool: 0, hang: null, mantle: null, climb: null, pull: null, water: null, depth: 0,
    lastSafe: [...pos], safeT: 0, spawn: [...pos], spawnYaw: yaw,
    // s with the head under water; drowned: this step it ran out (onDrown: who brings it back, the
    // fight or the mechanisms; with neither, back at the start)
    under: 0, headUnder: false, drowned: false, onDrown: null,
    anim: { pose: 'idle', speed: 0, dist: 0, vy: 0, t: 0, side: 0, up: 0, k: 0, turn: 0, wade: 0, acc: 0, impact: 0, jumpT: 0, below: 0 },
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

  function kccMove(d, tight = false) {
    // one that flies (ch.overBodies, SG.1) passes over the other characters' bodies; everyone else is stopped by them
    // In a ramp/wall corner Rapier can alternate between the two margins.
    // Keep the solid cylinder, narrowing only the clearance for this sweep.
    if (tight) kcc.setOffset(T.skin * 0.5);
    try {
      kcc.computeColliderMovement(collider, { x: d[0], y: d[1], z: d[2] }, filter, undefined, (ch.overBodies || ch.passBodies) && phys.notBody ? phys.notBody : phys.passer?.(collider));
    } finally {
      if (tight) kcc.setOffset(T.skin);
    }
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
    // (a ray that starts inside something reports no normal: that is not a wall underfoot)
    // On steep ramps the support is under the uphill rim, sometimes more
    // than 0.6 m above the centre ray. Keep near-vertical faces as walls.
    const slope = hit?.normal[1] > 0.35 ? Math.acos(Math.min(1, hit.normal[1])) : 0;
    ch.slope = ch.below < Math.max(0.6, T.radius * Math.tan(slope) + 0.12) ? slope : 0;
    ch.groundHit = hit;
  }

  // The bottom rim can rest between a ramp and a second solid even on a
  // near-vertical bank. Measure clearance perpendicular to the bank, then
  // check both sides of the cylinder. A lone wall gives no foothold.
  function wedged() {
    const n = ch.groundHit?.normal;
    if (!n || n[1] <= 0.001 || n[1] >= Math.cos(T.maxSlope * DEG)) return false;
    const nh = hyp(n[0], n[2]);
    if (Math.abs(ch.below * n[1] - T.radius * nh) > 1.5 * T.skin) return false;
    const blocked = d => phys.bodyBlocked([ch.feet[0] + d * n[0], ch.feet[1], ch.feet[2] + d * n[2]], T.radius, height(), collider);
    const step = 3 * T.skin / nh;
    // The downward ray already identifies normal ramps. For very steep
    // faces also verify that the bank itself is next to the cylinder.
    return blocked(step) && (n[1] > 0.35 || blocked(-step * 1.5));
  }

  /** Ground within r of the middle (8 rays round it): { below, hit, count, dir: unit vector toward it } or null. */
  function supportAround(r) {
    let best = null; const sum = [0, 0]; let count = 0;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2; const d = [Math.sin(a), Math.cos(a)];
      const hit = phys.ray([ch.feet[0] + d[0] * r, ch.feet[1] + 0.3, ch.feet[2] + d[1] * r], [0, -1, 0], 0.65, collider);
      if (!hit || hit.dist - 0.3 > 0.35 || hit.normal[1] < 0.7) continue;
      sum[0] += d[0]; sum[1] += d[1]; count++;
      if (!best || hit.dist < best.hit.dist) best = { hit, below: Math.max(0, hit.dist - 0.3) };
    }
    if (!best) return null;
    const l = Math.hypot(sum[0], sum[1]);
    return { ...best, count, dir: l > 1e-6 ? [sum[0] / l, 0, sum[1] / l] : [0, 0, 0] };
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
    ch.vel = [n[0] * push, up, n[2] * push]; ch.jumping = up > 0; ch.jumpT = 0; ch.peakY = ch.feet[1];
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
    // up and down: crouch held dives, jump held rises, neither floats back up; at the surface it bobs there
    const under = target - ch.feet[1];
    const vyWant = intent.crouch ? -T.dive : under > 0.15 ? (intent.jump ? T.rise : T.buoy) : null;
    if (vyWant == null) ch.vel[1] += ((target - ch.feet[1]) * 30 - ch.vel[1] * 9) * dt;
    else { const dv = vyWant - ch.vel[1]; const mx = T.diveAccel * dt; ch.vel[1] += Math.abs(dv) > mx ? Math.sign(dv) * mx : dv; }
    const sp = intent.sprint ? T.swimFast : T.swim;
    const want = [mv[0] * sp, mv[1] * sp];
    const dvx = want[0] - ch.vel[0]; const dvz = want[1] - ch.vel[2];
    const dl = hyp(dvx, dvz); const mx = T.swimAccel * dt;
    if (dl > mx) { ch.vel[0] += dvx / dl * mx; ch.vel[2] += dvz / dl * mx; } else { ch.vel[0] = want[0]; ch.vel[2] = want[1]; }
    if (mag > 0.1) ch.anim.turn = turnToward([mv[0], 0, mv[1]], T.turnStill * 0.5, dt);
    const res = kccMove([ch.vel[0] * dt, ch.vel[1] * dt, ch.vel[2] * dt]);
    ch.anim.dist += hyp(res.m[0], res.m[2]);
    if (res.grounded && ch.vel[1] < 0) ch.vel[1] = 0; // on the bottom
    // out onto an edge: only from the surface, not onto a ledge deep under it
    if (mag > 0.3 && under < 0.4) {
      const d = [mv[0] / mag, 0, mv[1] / mag];
      const ledge = findLedge(d, T.swimReach, 0.3);
      if (ledge) { startMantle(ledge, 'climbUp'); return; }
    }
    const depth = surface - ch.feet[1];
    if (depth < T.swimDepth - 0.2 && res.grounded) { ch.mode = 'ground'; ch.vel[1] = 0; }
  }

  function stepBody(intent, dt) {
    const mv = intent.move; const mag = hyp(mv[0], mv[1]);
    let dir = mag > 0.05 ? [mv[0] / mag, 0, mv[1] / mag] : null;
    ch.wish = dir; // where the player wants to go (mechs.js: pushing a crate)
    // leaning on a crate (mechs.js, last step): the body goes straight along the push, not off its corner
    if (dir && ch.pushAxis && dir[0] * ch.pushAxis[0] + dir[2] * ch.pushAxis[2] > 0.7) dir = [...ch.pushAxis];
    const wasGrounded = ch.grounded;
    const drive = intent.drive || null; const face = intent.face ?? null;

    // the power slide: started by a crouch at speed; over off the ground, driven, slow, or let go with room to stand
    const flatV = hyp(ch.vel[0], ch.vel[2]);
    if (ch.powerSlide && (!wasGrounded || drive || flatV < T.powerEnd || (!intent.crouch && !phys.bodyBlocked(ch.feet, T.radius, T.height, collider)))) ch.powerSlide = null;
    if (!ch.powerSlide && wasGrounded && !drive && intent.crouchPressed && flatV >= T.powerMin && ch.mode !== 'slide') ch.powerSlide = { t: 0 };
    // crouch: held on the ground; stand up whenever there is room
    if (drive) { /* a driven body keeps its height */ } else if ((intent.crouch || ch.powerSlide) && wasGrounded) setCrouch(true);
    else if (ch.crouch) setCrouch(false);

    const D = derived(T);
    // target ground speed
    let base = ch.crouch ? T.crouchSpeed : intent.sprint ? T.sprint : T.run;
    if (intent.walk) base = Math.min(base, T.walk);
    if (face != null && !intent.faceFree) base = Math.min(base, T.strafe); // faceFree: first person, where facing the view is not strafing
    if (intent.speedCap != null) base = Math.min(base, intent.speedCap);
    let target = dir ? base * Math.min(1, mag) : 0;
    if (ch.depth > T.wadeDepth) target *= T.wade;
    if (ch.land > 0) target *= ch.landHard ? 0.2 : 0.7;
    const hill = ch.groundHit?.normal;
    if (T.hillPace < 1 && dir && wasGrounded && hill && ch.slope > T.hillAt * DEG) {
      const up = -(dir[0] * hill[0] + dir[2] * hill[2]) / Math.max(1e-6, hyp(hill[0], hill[2]));
      if (up > 0) target *= lerp(1, T.hillPace, up * (ch.slope / DEG - T.hillAt) / (T.maxSlope - T.hillAt));
    }
    const want = dir ? [dir[0] * target, dir[2] * target] : [0, 0];
    // on a slope too steep to stand on (it was sliding last step, and still is)
    const n0 = ch.groundHit?.normal;
    let sliding = ch.mode === 'slide' && n0 != null && (ch.braced || ch.slope > T.maxSlope * DEG);

    // horizontal velocity
    const vx = ch.vel[0]; const vz = ch.vel[2]; const speed = hyp(vx, vz);
    if (sliding) {
      // down the slope (unit, 3D) and across it (level): the speed along it grows, the player steers across
      ch.skid = false;
      const n = n0; const sinA = Math.sqrt(1 - n[1] * n[1]); const nh = hyp(n[0], n[2]);
      const down = [n[1] * n[0] / sinA, (n[1] * n[1] - 1) / sinA, n[1] * n[2] / sinA];
      const across = [-n[2] / nh, 0, n[0] / nh];
      let s = Math.max(0, ch.vel[0] * down[0] + ch.vel[1] * down[1] + ch.vel[2] * down[2]);
      s = Math.min(T.slideMax, s + Math.max(0, D.gravity * sinA - T.slideDrag) * dt);
      let l = ch.vel[0] * across[0] + ch.vel[2] * across[2];
      // Stop pushing into a downhill obstacle and let the player walk out sideways.
      if (ch.braced) s = 0;
      const lw = dir ? (dir[0] * across[0] + dir[2] * across[2]) * (ch.braced ? target : T.run * T.slideControl) : 0;
      const steer = ch.braced ? D.runAccel : T.slideSteer;
      l += Math.max(-steer * dt, Math.min(steer * dt, lw - l));
      ch.vel = [down[0] * s + across[0] * l, down[1] * s, down[2] * s + across[2] * l];
      ch.anim.turn = ch.braced || (ch.buffer > 0 && !drive) ? (dir ? turnToward(dir, T.turnStill, dt) : 0)
        : turnToward([n[0] / nh, 0, n[2] / nh], T.slideTurn, dt);
    } else if (drive) {
      // driven: this is the level speed, on the ground and off it
      ch.skid = false;
      ch.vel[0] = drive.vel[0]; ch.vel[2] = drive.vel[1];
      ch.anim.turn = drive.yaw != null ? angleTo(ch.yaw, drive.yaw) / Math.max(dt, 1e-6) : 0;
      if (drive.yaw != null) ch.yaw = drive.yaw;
    } else if (wasGrounded && ch.powerSlide) {
      // power slide: the speed runs on along where it goes, bleeding; a slope pulls it; the stick bends it
      ch.skid = false; ch.powerSlide.t += dt;
      let s = speed; let ang = s > 1e-3 ? Math.atan2(vx, vz) : ch.yaw;
      const n = ch.groundHit?.normal;
      const pull = n ? T.powerGrav * (n[0] * Math.sin(ang) + n[2] * Math.cos(ang)) : 0; // + downhill
      s += ((pull > 0 && s >= T.powerMax ? 0 : pull) - T.powerFric - T.powerDrag * s) * dt;
      if (dir) {
        const off = angleTo(ang, Math.atan2(dir[0], dir[2]));
        if (Math.abs(off) > 100 * DEG) s -= T.powerBrake * dt;
        else ang += Math.max(-T.powerTurn * dt, Math.min(T.powerTurn * dt, off));
      }
      s = Math.max(0, s);
      ch.vel[0] = Math.sin(ang) * s; ch.vel[2] = Math.cos(ang) * s;
      ch.anim.turn = turnToward([Math.sin(ang), 0, Math.cos(ang)], 12, dt);
    } else if (wasGrounded && face != null) {
      // strafing: the body keeps facing `face`, the feet go where the input says
      ch.skid = false;
      ch.anim.turn = turnToward([Math.sin(face), 0, Math.cos(face)], T.turnStill, dt);
      const dvx = want[0] - vx; const dvz = want[1] - vz; const dl = hyp(dvx, dvz);
      const mx = (hyp(want[0], want[1]) >= speed ? Math.max(D.runAccel, T.kick / 0.1) : D.decel) * dt;
      if (dl > mx) { ch.vel[0] += dvx / dl * mx; ch.vel[2] += dvz / dl * mx; } else { ch.vel[0] = want[0]; ch.vel[2] = want[1]; }
    } else if (wasGrounded) {
      // the body turns first, slower the faster it goes; it runs where it faces
      const offFrom = (f) => (dir ? Math.acos(Math.max(-1, Math.min(1, f[0] * dir[0] + f[2] * dir[2]))) / DEG : 0);
      ch.skid = dir != null && offFrom(facing()) > T.pivotAt && speed > T.kick;
      // Gear can bring running up to (or past) sprint speed. With no
      // faster gait to blend into, keep the running turn rate at the cap.
      const turnRate = ch.skid ? T.skidTurn
        : speed < T.run ? lerp(T.turnStill, T.turnRun, speed / T.run)
        : T.sprint > T.run ? lerp(T.turnRun, T.turnSprint, (speed - T.run) / (T.sprint - T.run))
        : T.turnRun;
      ch.anim.turn = dir ? turnToward(dir, turnRate, dt) : 0;
      const f = facing(); const off = offFrom(f);
      const tgt = ch.skid ? 0 : speed > T.kick ? target : target * lerp(1, 0, (off - T.startFull) / (T.startNone - T.startFull));
      // along the facing: speed up (crisp first step, then the run, then the sprint) or brake
      let along = vx * f[0] + vz * f[2];
      const side = [vx - along * f[0], vz - along * f[2]];
      if (along < tgt) {
        const a = along < T.kick ? T.kickAccel : along < T.run ? D.runAccel : D.sprintAccel;
        along = Math.min(tgt, along + a * dt);
      } else along = Math.max(tgt, along - D.decel * dt);
      // across it: the feet grip
      const sl = hyp(side[0], side[1]); const keep = sl > 0 ? Math.max(0, sl - T.grip * dt) / sl : 0;
      ch.vel[0] = f[0] * along + side[0] * keep; ch.vel[2] = f[2] * along + side[1] * keep;
    } else if (dir) {
      // air: steer toward the input, never faster than the larger of the take-off speed and the target
      const cap = Math.max(hyp(vx, vz), target);
      ch.vel[0] += (want[0] - vx) * Math.min(1, T.airAccel * dt / Math.max(1, cap));
      ch.vel[2] += (want[1] - vz) * Math.min(1, T.airAccel * dt / Math.max(1, cap));
      const s = hyp(ch.vel[0], ch.vel[2]); if (s > cap) { ch.vel[0] *= cap / s; ch.vel[2] *= cap / s; }
    } else {
      const k = Math.max(0, 1 - T.airDrag * dt); ch.vel[0] *= k; ch.vel[2] *= k;
    }

    // facing in the air (on the ground and sliding it turned above)
    if (!wasGrounded && !sliding && !drive) {
      const turningOffSlope = ch.jumping && ch.slope > T.maxSlope * DEG;
      ch.anim.turn = dir ? turnToward(dir, turningOffSlope ? T.turnStill : T.turnAir, dt) : 0;
    }

    // jumping: buffered, with coyote time; a low wall in front is vaulted instead
    if (wasGrounded) { ch.coyote = T.coyote; ch.airLeft = T.airJumps; } else ch.coyote -= dt;
    if (ch.buffer > 0 && (wasGrounded || ch.coyote > 0 || sliding) && !drive) {
      if (dir) {
        const low = findLedge(dir, T.vaultMax, T.stepUp + 0.05);
        if (low) { ch.buffer = 0; startMantle(low, 'vault'); return; }
      }
      if (!ch.crouch || setCrouch(false)) {
        if (sliding) {
          // Push off in the requested direction. Limit the uphill component
          // so the ascent clears the slope before air steering takes over.
          const grade = dir ? -(dir[0] * n0[0] + dir[2] * n0[2]) / n0[1] : 0;
          const v = grade > 0 ? Math.min(target, D.jumpV * 0.45 / grade) : target;
          ch.vel = dir ? [dir[0] * v, 0, dir[2] * v] : [0, 0, 0];
          sliding = false; ch.braced = false;
        }
        // one height for every jump, however long the button is held; just off a hook's line while
        // going up fast, the jump adds to that
        ch.vel[1] = Math.max(D.jumpV, ch.vel[1] + 0.5 * D.jumpV);
        ch.jumping = true; ch.buffer = 0; ch.coyote = 0; ch.peakY = ch.feet[1]; ch.jumpT = 0; ch.powerSlide = null;
      }
    } else if (ch.buffer > 0 && ch.airLeft > 0 && !sliding && !drive && !ch.crouch) {
      // a jump in the air (airJumps): a fresh take-off from where the body is
      ch.vel[1] = Math.max(D.jumpV, ch.vel[1]);
      ch.airLeft -= 1; ch.jumping = true; ch.buffer = 0; ch.peakY = ch.feet[1]; ch.jumpT = 0;
    }
    if (ch.jumping) ch.jumpT += dt;
    const rising = ch.vel[1] > 0;
    const vyStart = ch.vel[1];
    if (sliding) { /* the slide set the speed down the slope */ } else if (!wasGrounded || rising) {
      const float = ch.jumping && Math.abs(ch.vel[1]) < T.apexBand;
      ch.vel[1] -= D.gravity * (float ? T.apexMul : ch.vel[1] > 0 ? 1 : T.fallMul) * dt;
      if (ch.vel[1] < -T.maxFall) ch.vel[1] = -T.maxFall;
    } else ch.vel[1] = 0;

    // ride a moving platform: move with it first (it already moved this tick)
    if (wasGrounded && ch.onMover) {
      const d = ch.onMover.delta;
      const to = [ch.feet[0] + d[0], ch.feet[1] + d[1], ch.feet[2] + d[2]];
      if (!phys.bodyBlocked(to, T.radius, height(), collider)) setFeet(to); else kccMove(d);
    }
    // the ground itself slides the body (mods/storm.js: a deck rolling in a storm): ch.drift, level m/s
    if (wasGrounded && ch.drift && (ch.drift[0] || ch.drift[1])) kccMove([ch.drift[0] * dt, 0, ch.drift[1] * dt]);
    // the step's average vertical speed (exact under constant gravity: the jump reaches its height)
    const want3 = sliding && !ch.braced
      // along the slope, and a little down so it keeps touching (not into it: pushing into a slope
      // too steep to climb, the controller steps up it)
      ? [ch.vel[0] * dt, (ch.vel[1] - 0.3) * dt, ch.vel[2] * dt]
      : [ch.vel[0] * dt, wasGrounded && !rising ? 0 : (vyStart + ch.vel[1]) / 2 * dt, ch.vel[2] * dt];
    if(ch.overBodies && phys.flyOver){
      const rise=phys.flyOver(ch.feet,T.radius+1.1)+.15-ch.feet[1];
      if(rise>-.08) {
        ch.vel[1]=0;
        want3[1]=Math.max(0,Math.min(6*dt,rise));
      }
    }
    const vyBefore = ch.vel[1];
    const res = kccMove(want3, ch.braced);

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
    ch.braced = ch.vel[1] <= 0 && wedged();

    if (ch.grounded && ch.slope > T.maxSlope * DEG + 0.02 && ch.below > 0.05) ch.grounded = false;
    // footing: what is under the feet, not only under the middle
    const feetOn = res.grounded && ch.vel[1] <= 0.01 && !sliding ? supportAround(T.footR) : null;
    if (res.grounded && ch.below > 0.35) {
      if (feetOn) { ch.grounded = true; ch.below = feetOn.below; ch.ground = feetOn.hit; } else {
        ch.grounded = false;
        const rim = supportAround(T.radius - 0.02);
        if (rim) { ch.vel[0] += rim.dir[0] * -T.slipAccel * dt; ch.vel[2] += rim.dir[2] * -T.slipAccel * dt; }
      }
    }
    // part of the feet over nothing: drawn back onto the ground, unless heading off the edge
    if (ch.grounded && feetOn && feetOn.count < 8) {
      const away = dir ? dir[0] * feetOn.dir[0] + dir[2] * feetOn.dir[2] : 0;
      if (away > -0.3) {
        const s2 = T.footPull * dt;
        const to = [ch.feet[0] + feetOn.dir[0] * s2, ch.feet[1], ch.feet[2] + feetOn.dir[2] * s2];
        if (!phys.bodyBlocked(to, T.radius, height(), collider)) setFeet(to);
      }
    }
    // resting on something (a rim, a corner) the body cannot fall through: no speed builds up downward
    if (!ch.grounded && want3[1] < 0 && res.m[1] > want3[1] * 0.5) ch.vel[1] = Math.max(ch.vel[1], Math.min(0, res.m[1] / dt));

    const steepNow = ch.slope > T.maxSlope * DEG && ch.vel[1] <= 0;
    if (ch.grounded && (steepNow || ch.braced)) {
      // on a slope too steep to stand on: it slides and keeps its speed
      ch.jumping = false; ch.onMover = null;
    } else if (ch.grounded) {
      // landing (from the air, or off the foot of a slide: there only the speed into the ground counts)
      if (!wasGrounded || sliding) {
        const impact = -vyBefore;
        ch.fell = ch.peakY - ch.feet[1]; ch.impact = impact;
        if (impact > T.hardLand) { ch.land = T.hardLandTime; ch.landHard = true; } else if (impact > T.softLand) { ch.land = T.softLandTime; ch.landHard = false; }
        // landing crouched and fast: straight into a power slide (no landing to stand up from)
        if (!sliding && !drive && intent.crouch && hyp(ch.vel[0], ch.vel[2]) >= T.powerMin) { ch.powerSlide = { t: 0 }; ch.land = 0; setCrouch(true); }
      }
      ch.vel[1] = 0; ch.jumping = false; ch.peakY = ch.feet[1];
      ch.onMover = ch.ground?.mover || null;
    } else {
      ch.peakY = Math.max(ch.peakY, ch.feet[1]);
      // stepping or jumping off a moving platform keeps the platform's speed
      if (ch.onMover && dt > 0) {
        const d = ch.onMover.delta;
        ch.vel[0] += d[0] / dt; ch.vel[2] += d[2] / dt; if (d[1] > 0) ch.vel[1] += d[1] / dt;
      }
      ch.onMover = null;
    }
    // (on a slope the flat-bottomed body rests on its uphill rim: its middle is radius·tan(slope) up)
    const onSlope = steepNow && (ch.grounded || ch.below < T.radius * Math.tan(ch.slope) + 0.12);
    ch.mode = ch.braced || onSlope ? 'slide' : ch.grounded ? 'ground' : 'air';
    // pushing against something that does not give (a wall, a slope too steep): for the pose
    const pushing = ch.mode === 'ground' && dir && target > 0.5 && ch.moved < 0.3 && dir[0] * facing()[0] + dir[2] * facing()[2] > 0.8;
    ch.blocked = pushing ? (ch.blocked || 0) + dt : 0;

    // grab a ledge or a climbable wall while pushing toward it
    if (dir && ch.grabCool <= 0 && !drive) {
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

  // pulled along a line (mods/hook.js): through nothing, so something in the way ends it
  function stepPull(dt) {
    const P = ch.pull; P.t += dt;
    const d = [P.to[0] - ch.feet[0], P.to[1] - ch.feet[1], P.to[2] - ch.feet[2]];
    const l = Math.hypot(d[0], d[1], d[2]);
    const dir = l > 1e-6 ? [d[0] / l, d[1] / l, d[2] / l] : [0, 0, 0];
    // along the line: from the speed it had that way, up to the pull's (faster than that it keeps);
    // across it: dying away, so a line taken on the move bends the path round
    let along = ch.vel[0] * dir[0] + ch.vel[1] * dir[1] + ch.vel[2] * dir[2];
    const k = Math.exp(-P.sideDie * dt);
    const side = [(ch.vel[0] - along * dir[0]) * k, (ch.vel[1] - along * dir[1]) * k, (ch.vel[2] - along * dir[2]) * k];
    along = along >= P.speed ? along : Math.min(P.speed, Math.max(0, along) + P.accel * dt);
    const vel = [dir[0] * along + side[0], dir[1] * along + side[1], dir[2] * along + side[2]];
    const s = along * dt; const arriving = l <= s + 0.02;
    const want = arriving ? d : [vel[0] * dt, vel[1] * dt, vel[2] * dt];
    const wl = Math.hypot(want[0], want[1], want[2]);
    const res = kccMove(want);
    const moved = Math.hypot(res.m[0], res.m[1], res.m[2]);
    ch.vel = vel;
    if (hyp(d[0], d[2]) > 0.3) turnToward([d[0] / hyp(d[0], d[2]), 0, d[2] / hyp(d[0], d[2])], 12, dt);
    P.stuck = moved < wl * 0.3 ? P.stuck + dt : 0;
    const arrived = arriving && moved > wl * 0.5;
    if (arrived || P.stuck > 0.1 || P.t > 4) {
      const ex = P.exit; const hop = Array.isArray(ex);
      ch.mode = 'air'; ch.pull = null; ch.grabCool = 0; ch.jumpT = 0; ch.peakY = ch.feet[1];
      ch.vel = !arrived || ex === 'wall' ? [0, 0, 0] : ex === 'carry' ? vel : ex === 'flat' ? [vel[0], 0, vel[2]] : [...ex];
      ch.jumping = arrived && hop; ch.coyote = arrived ? (ex === 'wall' ? T.wallCoyote : T.coyote) : 0;
      ch.pullEnd = arrived ? 'arrived' : 'stopped';
      // against a wall (there on purpose, or stopped by one): hold on to a ledge within reach
      if (!arrived || ex === 'wall') {
        const fl = hyp(d[0], d[2]) > 0.05 ? [d[0] / hyp(d[0], d[2]), 0, d[2] / hyp(d[0], d[2])] : facing();
        const ledge = findLedge(fl, T.grabReach, 0.1);
        if (ledge) { if (ledge.h <= T.vaultMax) startMantle(ledge, 'vault'); else startHang(ledge); ch.pullEnd = 'ledge'; }
      }
    }
    probeGround();
  }
  ch.pullTo = (to, { speed = 18, accel = 90, exit = [0, 0, 0] } = {}) => {
    if (ch.crouch) setCrouch(false);
    ch.powerSlide = null;
    ch.mode = 'pull'; ch.pull = { to: [...to], speed, accel, sideDie: 8, exit: typeof exit === 'string' ? exit : [...exit], t: 0, stuck: 0 }; ch.pullEnd = null;
    // the speed it had comes along (stepPull turns it onto the line)
    ch.hang = null; ch.mantle = null; ch.climb = null; ch.jumping = false; ch.grounded = false; ch.onMover = null;
  };
  ch.letGo = ({ jump = false } = {}) => {
    if (ch.mode !== 'pull') return false;
    ch.mode = 'air'; ch.pull = null; ch.pullEnd = 'released'; ch.grabCool = 0;
    ch.peakY = ch.feet[1]; ch.jumping = false; ch.jumpT = 0; ch.coyote = T.coyote;
    if (jump) { const jv = derived(T).jumpV; ch.vel[1] = Math.max(jv, ch.vel[1] + 0.5 * jv); ch.jumping = true; ch.coyote = 0; ch.buffer = 0; }
    return true;
  };

  // ---------------------------------------------------------------- tick

  ch.step = (intent, dt) => {
    if (!collider) mount();
    ch.anim.t += dt;
    ch.wish = null;
    if (intent.jumpPressed) ch.buffer = T.buffer; else ch.buffer = Math.max(0, ch.buffer - dt);
    ch.grabCool = Math.max(0, ch.grabCool - dt);
    ch.land = Math.max(0, ch.land - dt);

    // a moving platform that came into the body shoves it along (one it stands on carries it instead)
    const shove = phys.moverInBody(ch.feet, T.radius, height(), collider);
    if (shove && shove !== ch.onMover) {
      const d = shove.delta; const dl = Math.hypot(d[0], d[1], d[2]);
      if (dl > 0) {
        for (const k of [1, 2, 4]) {
          const to = [ch.feet[0] + d[0] * k + d[0] / dl * 0.02, ch.feet[1] + Math.max(0, d[1]) * k, ch.feet[2] + d[2] * k + d[2] / dl * 0.02];
          if (!phys.bodyBlocked(to, T.radius, height(), collider)) { setFeet(to); break; }
        }
      }
    }

    const surface = phys.waterAt([ch.feet[0], ch.feet[1] + 0.05, ch.feet[2]]);
    ch.water = surface; ch.depth = surface != null ? surface - ch.feet[1] : 0;

    // on a hook's line: jump lets go with a jump on top, crouch lets go
    if (ch.mode === 'pull' && intent.jumpPressed) ch.letGo({ jump: true });
    else if (ch.mode === 'pull' && intent.crouchPressed) ch.letGo();
    if (ch.mode === 'pull') stepPull(dt);
    else if (ch.mode === 'mantle') stepMantle(dt);
    else if (ch.mode === 'hang') stepHang(intent, dt);
    else if (ch.mode === 'climb') stepClimb(intent, dt);
    else if (ch.mode === 'swim' || (surface != null && ch.depth > T.swimDepth)) {
      if (ch.mode !== 'swim') { ch.mode = 'swim'; ch.vel[1] *= 0.3; ch.jumping = false; setCrouch(false); }
      stepSwim(intent, dt, surface ?? ch.feet[1] + T.floatDepth);
      probeGround();
    } else stepBody(intent, dt);

    if (ch.mode !== 'slide') ch.braced = false;
    else ch.jumping = false;

    // the breath: held while the head is under the surface; run out, the hero has drowned
    const sNow = phys.waterAt([ch.feet[0], ch.feet[1] + 0.05, ch.feet[2]]);
    ch.headUnder = sNow != null && ch.feet[1] + height() < sNow - 0.05;
    ch.drowned = false;
    if (ch.headUnder) ch.under += dt; else ch.under = 0;
    if (ch.under >= T.breath) {
      ch.under = 0; ch.drowned = true;
      if (ch.onDrown) ch.onDrown(); else ch.teleport(ch.spawn, ch.spawnYaw);
    }

    // the edge of the land, where its hills can be walked up: no further
    const B = phys.level.bounds;
    if (B && (ch.feet[0] < B[0] || ch.feet[0] > B[1] || ch.feet[2] < B[2] || ch.feet[2] > B[3])) {
      setFeet([Math.max(B[0], Math.min(B[1], ch.feet[0])), ch.feet[1], Math.max(B[2], Math.min(B[3], ch.feet[2]))]);
      probeGround();
    }
    // safety: back to the last safe ground when falling out of the level
    if (ch.feet[1] < phys.level.killY) ch.teleport(ch.lastSafe, ch.yaw);
    // (not on something that moves or goes away: a crate, a door, a breakable wall)
    if (ch.mode === 'ground' && !ch.onMover && ch.depth < T.wadeDepth && !MOVES_AWAY.has(ch.ground?.tag)) {
      ch.safeT += dt; if (ch.safeT > 0.5) { ch.lastSafe = [...ch.feet]; ch.safeT = 0; }
    }
    updateAnim(dt);
  };

  function updateAnim(dt) {
    const a = ch.anim;
    // what the body actually did: pushing into a wall is standing still
    const sp = ch.mode === 'swim' ? hyp(ch.vel[0], ch.vel[2]) : Math.min(hyp(ch.vel[0], ch.vel[2]), ch.moved ?? 0);
    // forward acceleration, smoothed: the body leans into it and back from braking
    const accNow = dt > 0 ? (sp - a.speed) / dt : 0;
    a.acc += (accNow - a.acc) * (1 - Math.exp(-dt * 14));
    a.speed = sp; a.vy = ch.vel[1]; a.wade = Math.min(1, ch.depth / T.swimDepth);
    // under water the body points the way it swims: nose down diving, head up rising (the swim clip is already
    // a flat crawl, so 0 is lying flat; seen from behind a flat body looks upright, check it from the side)
    a.pitch = ch.mode === 'swim' && ch.headUnder ? Math.max(-1.2, Math.min(1.2, Math.atan2(-ch.vel[1], Math.max(sp, 0.8)))) : 0;
    // the level velocity in the body's frame: forward, and toward its left (+x when facing +z)
    a.fwd = ch.vel[0] * Math.sin(ch.yaw) + ch.vel[2] * Math.cos(ch.yaw);
    a.lat = ch.vel[0] * Math.cos(ch.yaw) - ch.vel[2] * Math.sin(ch.yaw);
    a.impact = ch.impact; a.jumpT = ch.jumping ? ch.jumpT : 99; a.below = ch.below;
    // how steep the ground is along the facing (+ uphill), for the lean
    const n = ch.grounded && ch.groundHit ? ch.groundHit.normal : null;
    a.slopeAlong = n ? Math.atan2(-(n[0] * Math.sin(ch.yaw) + n[2] * Math.cos(ch.yaw)), Math.max(0.2, n[1])) : 0;
    if (ch.mode === 'ground' || ch.mode === 'slide' || ch.mode === 'air') a.dist += sp * dt;
    let pose;
    switch (ch.mode) {
      case 'mantle': pose = ch.mantle.kind; break;
      case 'hang': pose = a.side ? 'shimmy' : 'hang'; break;
      case 'climb': pose = Math.abs(a.up) + Math.abs(a.side) > 0.1 ? 'climb' : 'climbIdle'; break;
      case 'swim': pose = ch.headUnder ? 'dive' : sp > 0.4 ? 'swim' : 'tread'; break;
      case 'slide': pose = ch.braced ? (sp < 0.2 ? 'idle' : sp < 3.3 ? 'walk' : 'run') : 'slide'; break;
      case 'air': pose = ch.vel[1] > 0.5 ? 'jump' : 'fall'; break;
      case 'pull': pose = 'pull'; break;
      default:
        if (ch.powerSlide) pose = 'powerSlide';
        else if (ch.land > 0) pose = ch.landHard ? 'landHard' : 'land';
        else if (ch.carrySpeed) pose = 'carry';
        else if (ch.crouch) pose = sp > 0.3 ? 'crouchWalk' : 'crouch';
        else if (ch.skid) pose = 'skid';
        else if (ch.blocked > 0.15 || ch.pushing) pose = 'push';
        else pose = sp < 0.2 ? 'idle' : sp < 3.3 ? 'walk' : sp < 6.8 ? 'run' : 'sprint';
    }
    a.pose = pose;
  }

  ch.teleport = (p, yaw = ch.yaw) => {
    if (!collider) mount();
    ch.mode = 'ground'; ch.hang = null; ch.mantle = null; ch.climb = null; ch.pull = null; ch.powerSlide = null; ch.braced = false;
    ch.vel = [0, 0, 0]; ch.jumping = false; ch.land = 0; ch.yaw = yaw; ch.anim.acc = 0; ch.skid = false; ch.blocked = 0; ch.under = 0;
    if (ch.crouch) { ch.crouch = false; collider.setHalfHeight(hhStand); }
    setFeet(p); ch.peakY = p[1]; ch.grounded = false;
    kccMove([0, -0.05, 0]);
    probeGround();
  };

  /** Numbers for the debug panel and the tests. */
  ch.readout = () => ({
    mode: ch.mode, pose: ch.anim.pose, speed: ch.anim.speed, vy: ch.vel[1], grounded: ch.grounded,
    slope: ch.slope / DEG, below: ch.below, feet: [...ch.feet], crouch: ch.crouch, depth: ch.depth, fell: ch.fell, powerSlide: !!ch.powerSlide,
    under: ch.under, breath: ch.headUnder ? Math.max(0, T.breath - ch.under) : null,
  });

  if (!dormant) mount();
  return ch;
}
