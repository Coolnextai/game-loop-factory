// The whitebox dog (样板关 SQ.10; the user: "敌人的狗怎么是个小人"): four legs, a body as long as the dog, a
// head that goes down to sniff and up to bark, a jaw that opens, ears and a tail. Plain boxes at true size (the
// body of kinds.js CHARS.dog: about 0.55 m at the back, 0.95 m nose to tail), coloured like the other figures.
// Every pose is made here in code: a placeholder for the clips a real dog model brings (charmodel.js swaps
// them in by the role's states, kinds.js ROLES.dog). Faces +z like everything else.
//
// The legs walk by the distance the dog covers (no sliding feet): a walk puts its feet down one at a time
// (left hind, left fore, right hind, right fore), a trot moves the diagonal pairs together, a gallop the two
// fore and then the two hind legs, the body rocking. The state (kinds.js stateOf) picks the rest:
//   idle       standing, the tail wagging          suspicious  head up, ears up, tail up and still
//   sniff      head down to the ground, nose bobbing; walking with the nose down while it investigates
//   bark       head up, the jaw snapping, braced on the fore legs
//   ready      low at the back, head low and forward, lips back (a growl)
//   lunge      a blow's wind-up crouches it at the back, the active part throws it forward, jaw open
//   hit        it flinches away                    down        on its side, legs out
import * as THREE from 'three';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// sizes at scale 1 (m)
export const DOG = {
  hip: 0.5, // the top of the legs above the ground
  thigh: 0.26, shin: 0.25,
  length: 0.68, width: 0.24, depth: 0.25, // the body box
  legX: 0.085, legZ: 0.26, // where the legs meet the body (half the width, half the length)
  neck: 0.2, head: [0.17, 0.16, 0.19], snout: [0.1, 0.085, 0.14], tail: 0.34,
};
// gaits: [speed m/s, stride m per cycle, the legs' phase offsets lf rf lh rh, swing, knee lift, body bob]
const GAITS = {
  walk: { speed: 1.2, stride: 0.75, off: [0.25, 0.75, 0, 0.5], swing: 0.32, lift: 0.7, bob: 0.01 },
  trot: { speed: 3, stride: 1.25, off: [0, 0.5, 0.5, 0], swing: 0.45, lift: 0.9, bob: 0.02 },
  gallop: { speed: 6, stride: 2.2, off: [0, 0.12, 0.55, 0.65], swing: 0.75, lift: 1.1, bob: 0.05 },
};
export const gaitAt = (speed) => (speed < 2 ? 'walk' : speed < 4.4 ? 'trot' : 'gallop');

/**
 * The pose for a state (pure; the tests read it). st: { phase, t } carried between frames (phase: the gait's
 * cycle, from the distance walked). fight: the blow's phase and how far into it (combat.js fightAnim).
 * Angles in radians: a leg's hip swings it forward (+) and back, its knee bends; the neck's pitch is up (+)
 * and down (−); the body's pitch is nose-up (+).
 */
export function dogPose(state, speed, st, fight = null) {
  const t = st.t; const p = {
    y: DOG.hip, pitch: 0, roll: 0, lower: 0, neck: 0.35, headYaw: 0, jaw: 0.05, ears: 0, tailYaw: 0, tailPitch: 0.3,
    legs: [[0, 0], [0, 0], [0, 0], [0, 0]], side: 0, gait: null,
  };
  const moving = speed > 0.25;
  if (moving && state !== 'down' && state !== 'lunge' && state !== 'rest') {
    const g = GAITS[gaitAt(speed)]; p.gait = gaitAt(speed);
    p.legs = g.off.map((o, i) => {
      const a = TAU * (st.phase + o);
      const hip = g.swing * Math.sin(a);
      // the leg lifts (the knee bends) as it swings forward; a fore knee bends back, a hind one forward
      const k = g.lift * Math.max(0, Math.cos(a)) * (i < 2 ? -1 : 1);
      return [hip, k];
    });
    p.y += g.bob * Math.cos(TAU * st.phase * 2);
    if (p.gait === 'gallop') { p.pitch = 0.12 * Math.sin(TAU * st.phase); p.neck = 0.15 + 0.15 * Math.sin(TAU * st.phase); }
    p.tailYaw = 0.15 * Math.sin(TAU * st.phase);
  }
  switch (state) {
    case 'idle': p.tailYaw = 0.5 * Math.sin(t * 7); p.y += 0.006 * Math.sin(t * 2.2); break;
    case 'patrol': case 'chase': break;
    case 'suspicious': p.neck = 0.75; p.ears = 1; p.tailPitch = 0.9; p.tailYaw = 0; p.headYaw = 0.25 * Math.sin(t * 0.9); break;
    case 'sniff': case 'investigate': case 'search': {
      // the nose to the ground: the neck down, the head bobbing as it sniffs
      p.neck = -0.95 + 0.06 * Math.sin(t * 14); p.pitch = moving ? -0.05 : -0.1; p.tailPitch = 0.4; p.tailYaw = 0.25 * Math.sin(t * 3);
      if (state === 'search') p.headYaw = 0.45 * Math.sin(t * 1.6);
      break;
    }
    case 'bark': {
      // a bark every 0.36 s: the jaw snaps open, the head jerks up, braced on the fore legs
      const b = (t % 0.36) / 0.36; const open = b < 0.35 ? Math.sin(b / 0.35 * Math.PI) : 0;
      p.neck = 0.7 + 0.15 * open; p.jaw = 0.05 + 0.6 * open; p.ears = 0.6; p.tailPitch = 0.8; p.pitch = 0.04;
      if (!moving) { p.legs[0] = [0.18, 0]; p.legs[1] = [0.18, 0]; }
      break;
    }
    case 'ready': {
      // the growl: low at the back, the head low and forward, the tail down
      p.lower = 0.08; p.pitch = -0.08; p.neck = -0.05; p.jaw = 0.18 + 0.03 * Math.sin(t * 30); p.tailPitch = -0.3; p.ears = -0.5;
      if (!moving) { p.legs[2] = [-0.25, 0.5]; p.legs[3] = [-0.25, 0.5]; p.legs[0] = [0.15, -0.1]; p.legs[1] = [0.15, -0.1]; }
      break;
    }
    case 'lunge': {
      const ph = fight?.phase || 'windup'; const u = clamp(fight?.u ?? 0, 0, 1);
      if (ph === 'windup') {
        // gathering itself: down at the back, the head pulled in
        p.lower = 0.12 * u; p.pitch = -0.15 * u; p.neck = 0.1; p.jaw = 0.2 * u; p.tailPitch = -0.2;
        p.legs = [[0.2 * u, -0.3 * u], [0.2 * u, -0.3 * u], [-0.35 * u, 0.9 * u], [-0.35 * u, 0.9 * u]];
      } else if (ph === 'active') {
        // thrown forward: stretched out, the fore legs reaching, the jaw wide
        p.y += 0.08; p.pitch = 0.18; p.neck = 0.05; p.jaw = 0.75; p.ears = -0.8;
        p.legs = [[0.9, 0], [0.9, 0], [-0.7, 0.1], [-0.7, 0.1]];
      } else {
        // landing and gathering again
        const k = 1 - u; p.pitch = 0.1 * k; p.jaw = 0.4 * k; p.legs = [[0.4 * k, 0], [0.4 * k, 0], [-0.3 * k, 0.3 * k], [-0.3 * k, 0.3 * k]];
      }
      break;
    }
    case 'hit': p.roll = 0.25; p.headYaw = -0.6; p.neck = 0.1; p.ears = -1; p.tailPitch = -0.5; p.lower = 0.05; break;
    case 'down':
      // on its side, legs out
      p.side = 1; p.y = DOG.width / 2 + 0.02; p.neck = 0; p.tailPitch = 0; p.legs = [[0.4, -0.1], [0.5, -0.1], [-0.3, 0.1], [-0.4, 0.1]]; p.ears = -0.5;
      break;
    case 'rest':
      // lying on its belly, head on the paws, breathing
      p.y = 0.2; p.lower = 0; p.neck = -0.25; p.tailPitch = -0.1; p.ears = -0.3; p.y += 0.006 * Math.sin(t * 1.6);
      p.legs = [[1.35, -1.2], [1.35, -1.2], [-1.2, 1.9], [-1.2, 1.9]];
      break;
    default: break;
  }
  return p;
}

/**
 * The dog figure: { root, update(anim, dt, env), tint(hex, k), parts }. env.state: the role's state
 * (kinds.js stateOf); anim: the character's (its speed) with the fight on it (combat.js).
 */
export function createQuadruped({ color = '#8a6b4a', scale = 1 } = {}) {
  const root = new THREE.Group();
  const mats = [];
  const mat = (c) => { const m = new THREE.MeshLambertMaterial({ color: c }); mats.push(m); return m; };
  const body = mat(color); const dark = mat('#3a3f45'); const light = mat('#d9dde2');
  const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); return b; };
  const joint = (parent, x, y, z, name) => { const g = new THREE.Group(); g.position.set(x, y, z); g.name = name; parent.add(g); return g; };

  // the body, pivoting about its middle at the height of the legs' tops
  const side = joint(root, 0, 0, 0, 'side');
  const torso = joint(side, 0, DOG.hip, 0, 'body');
  torso.add(box(DOG.width, DOG.depth, DOG.length, body, 0, 0.04, 0));
  torso.add(box(DOG.width * 1.08, DOG.depth * 1.1, 0.2, body, 0, 0.05, DOG.length / 2 - 0.08)); // the chest
  // neck and head
  const neck = joint(torso, 0, 0.1, DOG.length / 2 - 0.02, 'neck');
  neck.add(box(0.1, 0.1, DOG.neck, light, 0, 0, DOG.neck / 2));
  const head = joint(neck, 0, 0.03, DOG.neck, 'head');
  head.add(box(...DOG.head, body, 0, 0.02, DOG.head[2] / 2));
  head.add(box(...DOG.snout, body, 0, -0.02, DOG.head[2] + DOG.snout[2] / 2 - 0.02));
  head.add(box(0.05, 0.03, 0.03, dark, 0, 0, DOG.head[2] + DOG.snout[2] - 0.02)); // the nose: which way it faces
  const jaw = joint(head, 0, -0.065, DOG.head[2] - 0.04, 'jaw');
  jaw.add(box(DOG.snout[0] * 0.9, 0.03, DOG.snout[2], light, 0, 0, DOG.snout[2] / 2));
  const ears = [-1, 1].map((s) => { const e = joint(head, s * 0.06, 0.1, 0.05, 'ear'); e.add(box(0.04, 0.09, 0.025, dark, 0, 0.04, 0)); return e; });
  // the tail
  const tail = joint(torso, 0, 0.12, -DOG.length / 2, 'tail');
  tail.add(box(0.04, 0.04, DOG.tail, body, 0, 0, -DOG.tail / 2));
  // the legs: fore left, fore right, hind left, hind right (the dog's left is +x)
  const legs = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sz]) => {
    const hip = joint(torso, sx * DOG.legX, -0.02, sz * DOG.legZ, 'hip');
    hip.add(box(0.075, DOG.thigh, 0.085, light, 0, -DOG.thigh / 2, 0));
    const knee = joint(hip, 0, -DOG.thigh, 0, 'knee');
    knee.add(box(0.06, DOG.shin, 0.065, light, 0, -DOG.shin / 2, 0));
    knee.add(box(0.075, 0.035, 0.1, dark, 0, -DOG.shin + 0.015, 0.02)); // the paw
    return { hip, knee };
  });
  root.scale.setScalar(scale);

  const st = { phase: 0, t: 0, pose: null };
  const ease = (a, b, k) => a + (b - a) * k;
  let tintK = 0; let tintC = new THREE.Color(0, 0, 0);
  return {
    root, parts: { torso, neck, head, jaw, tail, legs, ears, side }, quadruped: true,
    tint(hex, k) {
      if (k === tintK && (k === 0 || tintC.getHex() === new THREE.Color(hex).getHex())) return;
      tintK = k; tintC = new THREE.Color(hex); for (const m of mats) m.emissive?.copy(tintC).multiplyScalar(k);
    },
    reset() { st.phase = 0; st.t = 0; st.pose = null; },
    /** The pose this frame (after update): for the tests and the debug view. */
    get pose() { return st.pose; },
    update(anim, dt, env = {}) {
      if (anim?.freeze) dt = 0;
      const speed = anim?.speed || 0; const state = env.state || (speed > 0.25 ? 'patrol' : 'idle');
      st.t += dt;
      // the gait's cycle from the ground covered: a foot planted stays put
      const g = GAITS[gaitAt(speed)]; st.phase = (st.phase + dt * speed / (g.stride * scale)) % 1;
      const want = dogPose(state, speed, st, anim?.fight);
      // ease toward it (a snap reads as a cut); the jaw and the legs in a gait follow at once
      const k = clamp(dt * 14, 0, 1); const prev = st.pose;
      const p = prev ? { ...want } : want;
      if (prev) for (const key of ['y', 'pitch', 'roll', 'lower', 'neck', 'headYaw', 'ears', 'tailPitch', 'side']) p[key] = ease(prev[key], want[key], k);
      if (prev && !want.gait) p.legs = want.legs.map((l, i) => [ease(prev.legs[i][0], l[0], k), ease(prev.legs[i][1], l[1], k)]);
      st.pose = p;
      torso.position.y = p.y - p.lower * 0.5; torso.rotation.set(-p.pitch, 0, p.roll);
      side.rotation.z = p.side * Math.PI / 2; side.position.y = 0;
      neck.rotation.set(-p.neck, p.headYaw * 0.5, 0); head.rotation.set(p.neck * 0.45, p.headYaw * 0.5, 0);
      jaw.rotation.x = p.jaw;
      ears.forEach((e) => { e.rotation.x = -0.3 * p.ears; });
      tail.rotation.set(p.tailPitch, p.tailYaw, 0);
      legs.forEach((l, i) => {
        const hind = i >= 2; const [h, kn] = p.legs[i];
        // the hind legs sit lower when the dog crouches at the back
        l.hip.position.y = -0.02 + (hind ? p.lower : 0);
        l.hip.rotation.x = -h; l.knee.rotation.x = -kn;
      });
    },
  };
}
