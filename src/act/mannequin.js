// A whitebox mannequin (boxes on a joint hierarchy, 1.8 m, facing +z) and
// procedural poses for every state of the controller. Each frame the pose
// function gives target joint angles and every joint follows its target on a
// damped spring, so states blend without keyframes and the body carries
// through a little past where it stops (arms most, legs least): that lag and
// settle is most of what reads as weight. On top of the poses the body leans
// into acceleration and back from braking, banks into turns at speed, keeps
// its head level, and sinks on landing as deep as the impact was hard.
// On the ground the legs are fitted to the ground under each foot (two-bone
// IK in the leg's plane): the hips drop to the lower foot, the higher leg
// bends, and a planted foot lies along the slope. The body itself is a flat
// cylinder that rests on its uphill rim, so on a slope its base floats above
// the ground under its middle: without this the figure would hover there.
import * as THREE from 'three';

const BODY = '#eeeeee'; const DARK = '#3a3f45'; const LIMB = '#d9dde2';

function box(w, h, d, color, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
  m.position.set(0, y, z);
  return m;
}
function joint(parent, x, y, z) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

const HIPS = 0.95; const THIGH = 0.42; const SHIN = 0.42; const FOOT = 0.07;
// poses whose feet are on the ground: the legs are fitted to it
const FIT_POSES = new Set(['idle', 'walk', 'run', 'sprint', 'skid', 'push', 'land', 'landHard', 'crouch', 'crouchWalk', 'slide']);

export function createMannequin() {
  const root = new THREE.Group();
  const body = joint(root, 0, HIPS, 0); // pitches the whole body (swimming, sliding)
  const pelvis = joint(body, 0, 0, 0);
  pelvis.add(box(0.32, 0.16, 0.2, LIMB));
  const spine = joint(pelvis, 0, 0.08, 0);
  spine.add(box(0.38, 0.5, 0.22, BODY, 0.25));
  const neck = joint(spine, 0, 0.52, 0);
  neck.add(box(0.22, 0.24, 0.24, BODY, 0.14));
  neck.add(box(0.17, 0.06, 0.03, DARK, 0.16, 0.125)); // the face: which way it looks
  const arm = (side) => {
    const sh = joint(spine, side * 0.25, 0.45, 0);
    sh.add(box(0.1, 0.3, 0.1, LIMB, -0.15));
    const el = joint(sh, 0, -0.3, 0);
    el.add(box(0.09, 0.27, 0.09, LIMB, -0.135));
    el.add(box(0.08, 0.08, 0.1, DARK, -0.31));
    return { sh, el };
  };
  const leg = (side) => {
    const hip = joint(pelvis, side * 0.1, -0.05, 0);
    hip.add(box(0.14, 0.42, 0.14, LIMB, -0.21));
    const knee = joint(hip, 0, -0.42, 0);
    knee.add(box(0.12, 0.42, 0.12, LIMB, -0.21));
    const ankle = joint(knee, 0, -0.42, 0);
    ankle.add(box(0.11, 0.07, 0.25, DARK, -0.035, 0.06));
    return { hip, knee, ankle };
  };
  // the hero's left is +x when facing +z
  const L = { ...arm(1), ...leg(1) }; const Rt = { ...arm(-1), ...leg(-1) };

  function fitLegs(anim, dt, env) {
    const on = env?.ground && FIT_POSES.has(anim.pose);
    const k = 1 - Math.exp(-dt * 20);
    const [px, py, pz] = env?.pos || [0, 0, 0]; const yaw = env?.yaw || 0;
    const cy = Math.cos(yaw); const sy = Math.sin(yaw); const f = [sy, cy];
    const hipY = HIPS + cur.hipY - 0.05; // hip joint above the feet
    const legs = [['l', L, 1], ['r', Rt, -1]].map(([s, P, side]) => {
      const h = cur[`${s}Hip`]; const kn = cur[`${s}Knee`];
      // the ankle where the pose puts it, in the hip's plane (z forward, y up)
      const z = THIGH * Math.sin(h) + SHIN * Math.sin(h - kn);
      const y = -THIGH * Math.cos(h) - SHIN * Math.cos(h - kn);
      let off = 0; let slope = 0;
      if (on) {
        const lx = side * 0.1; const lz = cur.hipZ + z;
        const g = env.ground(px + lx * cy + lz * sy, pz - lx * sy + lz * cy, py + 0.7);
        if (g) {
          off = Math.max(-0.6, Math.min(0.6, g.y - py));
          slope = Math.atan2(-(g.n[0] * f[0] + g.n[2] * f[1]), Math.max(0.2, g.n[1]));
        }
      }
      fit[s] += (off - fit[s]) * k;
      return { s, P, h, kn, z, y, slope, sole: hipY + y - FOOT };
    });
    // the hips go down to the lower foot (not further than a deep knee bend)
    // (sliding, the body rests on its uphill rim well above the slope: they go lower)
    const drop = on ? Math.max(anim.pose === 'slide' ? -0.6 : -0.45, Math.min(0, fit.l, fit.r)) : 0;
    fit.drop += (drop - fit.drop) * (1 - Math.exp(-dt * 14));
    body.position.y += fit.drop;
    if (Math.abs(fit.l) + Math.abs(fit.r) + Math.abs(fit.drop) < 1e-3) return;
    for (const { s, P, z, y, slope, sole } of legs) {
      const yt = y + fit[s] - fit.drop; // the ankle raised by how much higher its ground is than the hips went
      const d = Math.min(THIGH + SHIN - 1e-3, Math.max(0.2, Math.hypot(z, yt)));
      const kn = Math.PI - Math.acos(Math.max(-1, Math.min(1, (THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN))));
      const a = Math.acos(Math.max(-1, Math.min(1, (THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d))));
      const h = Math.atan2(z, -yt) + a;
      P.hip.rotation.x = -h; P.knee.rotation.x = kn;
      // a foot on the ground lies along it
      const contact = Math.max(0, Math.min(1, 1 - sole / 0.12));
      const flat = -slope + h - kn;
      P.ankle.rotation.x = P.ankle.rotation.x * (1 - contact) + flat * contact;
    }
  }

  const cur = neutral(); const vel = Object.fromEntries(Object.keys(cur).map((k) => [k, 0]));
  const gaitState = { phase: 0 };
  const fit = { l: 0, r: 0, drop: 0 }; // smoothed ground offsets under each foot, and the hips' drop
  return {
    root,
    /**
     * Poses the mannequin for the controller's anim and facing. env (optional): { pos, yaw,
     * ground(x, z, fromY) -> { y, n } | null } to fit the legs to the ground.
     */
    update(anim, dt, env = null) {
      const want = poseFor(anim, gaitState, dt);
      const hard = anim.pose === 'landHard' || anim.pose === 'land' || anim.pose === 'skid';
      // springs, in small steps so a long frame cannot blow them up
      const n = Math.max(1, Math.ceil(dt / (1 / 120))); const h = dt / n;
      for (const key of Object.keys(cur)) {
        const [w0, z] = SPRING[springOf(key)]; const w = hard ? w0 * 1.5 : w0;
        for (let i = 0; i < n; i++) { vel[key] += (w * w * (want[key] - cur[key]) - 2 * z * w * vel[key]) * h; cur[key] += vel[key] * h; }
      }
      body.position.y = HIPS + cur.hipY; body.position.z = cur.hipZ;
      body.rotation.x = cur.pitch; body.rotation.z = cur.roll;
      // the head stays level: it takes back most of the lean
      spine.rotation.x = cur.lean; neck.rotation.x = cur.head - 0.7 * cur.lean;
      for (const [s, P] of [['l', L], ['r', Rt]]) {
        const side = s === 'l' ? 1 : -1;
        P.sh.rotation.x = -cur[`${s}Sh`]; P.sh.rotation.z = side * cur[`${s}ShOut`];
        P.el.rotation.x = -cur[`${s}El`];
        P.hip.rotation.x = -cur[`${s}Hip`]; P.hip.rotation.z = side * cur[`${s}HipOut`];
        P.knee.rotation.x = cur[`${s}Knee`];
        P.ankle.rotation.x = -cur[`${s}Ank`];
      }
      fitLegs(anim, dt, env);
    },
  };
}

// Joint angles in radians. Sh/Hip: swing forward (+) or back (-); ShOut/HipOut: away from the body;
// El/Knee: bend; Ank: toes up (+); lean: upper body forward; pitch: whole body forward around the hips.
function neutral() {
  return {
    hipY: 0, hipZ: 0, pitch: 0, roll: 0, lean: 0, head: 0,
    lSh: 0, lShOut: 0.08, lEl: 0.15, rSh: 0, rShOut: 0.08, rEl: 0.15,
    lHip: 0, lHipOut: 0, lKnee: 0.05, lAnk: 0, rHip: 0, rHipOut: 0, rKnee: 0.05, rAnk: 0,
  };
}

// spring per joint group: [natural frequency (rad/s), damping ratio]; lower damping overshoots more
const SPRING = { legs: [24, 0.85], arms: [13, 0.5], hips: [15, 0.5], body: [12, 0.65] };
const springOf = (key) => (/Hip|Knee|Ank/.test(key) ? 'legs' : /Sh|El/.test(key) ? 'arms' : key === 'hipY' || key === 'hipZ' ? 'hips' : 'body');

// one gait for every speed: stride, swing and bounce grow with speed, so walk, run and sprint
// blend without a pop; the phase advances with the distance the stride covers
const GAIT = [ // speed m/s, stride m per cycle (two steps), hip swing, knee, arm swing, elbow, lean, bob
  [0.0, 1.1, 0.25, 0.4, 0.15, 0.2, 0.02, 0.01],
  [2.2, 1.6, 0.45, 0.7, 0.35, 0.25, 0.05, 0.03],
  [5.5, 3.0, 0.85, 1.5, 0.85, 1.3, 0.16, 0.06],
  [8.0, 3.8, 1.05, 1.8, 1.1, 1.5, 0.28, 0.075],
];
function gaitAt(speed) {
  let i = 0; while (i < GAIT.length - 2 && speed > GAIT[i + 1][0]) i++;
  const a = GAIT[i]; const b = GAIT[i + 1]; const u = Math.max(0, Math.min(1, (speed - a[0]) / (b[0] - a[0])));
  const m = a.map((v, j) => v + (b[j] - v) * u);
  return { stride: m[1], A: m[2], K: m[3], arm: m[4], el: m[5], lean: m[6], bob: m[7] };
}

function gait(p, phase, { A, K, arm, el, lean, bob }) {
  const s = Math.sin(phase); const c = Math.cos(phase);
  p.lHip = A * s; p.rHip = -A * s;
  p.lKnee = 0.08 + K * Math.max(0, c); p.rKnee = 0.08 + K * Math.max(0, -c);
  p.lAnk = 0.2 * c; p.rAnk = -0.2 * c;
  p.lSh = -arm * s; p.rSh = arm * s; p.lEl = el; p.rEl = el;
  p.lean = lean; p.hipY = -bob * Math.abs(c);
  return p;
}

function poseFor(a, g, dt) {
  const p = neutral();
  const t = a.t;
  const moving = ['walk', 'run', 'sprint'].includes(a.pose);
  if (moving) { const G = gaitAt(a.speed); g.phase += (a.speed / G.stride) * Math.PI * 2 * dt; }
  switch (a.pose) {
    case 'idle':
      // breathing and a slow shift of weight from foot to foot
      p.lean = 0.02 + 0.015 * Math.sin(t * 1.8); p.lShOut = p.rShOut = 0.1;
      p.roll = 0.025 * Math.sin(t * 0.7); p.hipY = -0.008 * (1 + Math.sin(t * 1.8));
      p.lKnee = 0.05 + 0.06 * Math.max(0, Math.sin(t * 0.7)); p.rKnee = 0.05 + 0.06 * Math.max(0, -Math.sin(t * 0.7)); break;
    case 'walk': case 'run': case 'sprint': gait(p, g.phase, gaitAt(a.speed)); break;
    case 'skid':
      // feet planted ahead, body back, arms out: braking hard before turning round
      p.hipY = -0.16; p.lean = -0.25; p.lHip = 0.75; p.lKnee = 0.35; p.lAnk = 0.25; p.rHip = -0.1; p.rKnee = 1.0; p.rAnk = -0.3;
      p.lSh = 0.6; p.rSh = -0.2; p.lShOut = p.rShOut = 0.55; p.lEl = p.rEl = 0.5; break;
    case 'push': {
      // leaning into what stops it, hands against it, the feet working at the ground
      const w = Math.sin(t * 5);
      p.lean = 0.38; p.hipY = -0.05; p.head = 0.1;
      p.lHip = 0.5 + 0.12 * w; p.lKnee = 0.7 + 0.15 * Math.max(0, w);
      p.rHip = -0.4 - 0.08 * w; p.rKnee = 0.2 + 0.1 * Math.max(0, -w);
      p.lSh = p.rSh = 1.3; p.lShOut = p.rShOut = 0.18; p.lEl = p.rEl = 0.75; break;
    }
    case 'crouch':
    case 'crouchWalk': {
      const ph = a.dist / 1.0 * Math.PI * 2; const m = a.pose === 'crouchWalk' ? 1 : 0;
      p.hipY = -0.42; p.lean = 0.45;
      p.lHip = 1.25 + 0.3 * m * Math.sin(ph); p.rHip = 1.25 - 0.3 * m * Math.sin(ph);
      p.lKnee = 2.0 - 0.2 * m * Math.sin(ph); p.rKnee = 2.0 + 0.2 * m * Math.sin(ph);
      p.lAnk = p.rAnk = -0.7; p.lSh = p.rSh = 0.4; p.lEl = p.rEl = 0.9; break;
    }
    case 'jump':
      if (a.jumpT < 0.1) {
        // the push: legs straighten under the body, arms swing up
        p.lHip = 0.25; p.lKnee = 0.15; p.lAnk = -0.6; p.rHip = -0.3; p.rKnee = 0.2; p.rAnk = -0.7;
        p.lSh = 1.4; p.rSh = 1.1; p.lEl = p.rEl = 0.5; p.lean = 0.12; p.hipY = 0.03;
      } else {
        // tucked at the top
        p.lHip = 1.1; p.lKnee = 1.5; p.rHip = -0.15; p.rKnee = 0.5; p.rAnk = -0.4;
        p.lSh = 2.3; p.rSh = 1.6; p.lEl = p.rEl = 0.4; p.lean = 0.05;
      }
      break;
    case 'fall': {
      const w = Math.sin(t * 9) * 0.12;
      // legs reach for the ground as it comes close
      const reach = Math.max(0, Math.min(1, (1.5 - a.below) / 1.2));
      p.lHip = 0.45 - 0.25 * reach; p.lKnee = 0.7 - 0.4 * reach; p.rHip = 0.1 + 0.15 * reach; p.rKnee = 0.4 - 0.1 * reach; p.lAnk = p.rAnk = -0.2 * reach;
      p.lSh = 0.4 + w; p.rSh = 0.4 - w; p.lShOut = p.rShOut = 1.15; p.lEl = p.rEl = 0.35; break;
    }
    case 'land': {
      // as deep as the impact was hard
      const d = Math.max(0.35, Math.min(1, (a.impact - 3) / 9));
      p.hipY = -0.26 * d; p.lean = 0.32 * d; p.lHip = p.rHip = 0.8 * d; p.lKnee = p.rKnee = 1.4 * d; p.lAnk = p.rAnk = -0.55 * d;
      p.lSh = p.rSh = 0.5 * d; p.lEl = p.rEl = 0.4; break;
    }
    case 'landHard':
      p.hipY = -0.48; p.lean = 0.7; p.lHip = p.rHip = 1.35; p.lKnee = p.rKnee = 2.2; p.lAnk = p.rAnk = -0.8;
      p.lSh = 1.0; p.rSh = 0.7; p.lEl = p.rEl = 0.2; p.head = -0.3; break;
    case 'slide':
      // facing down the slope, weight back, one foot ahead, knees soft, arms out for balance
      p.lean = -0.2; p.roll = 0.06; p.hipY = -0.12;
      p.lHip = 0.45; p.lKnee = 0.45; p.rHip = -0.05; p.rKnee = 0.9;
      p.lShOut = p.rShOut = 1.0; p.lSh = 0.45; p.rSh = 0.15; p.lEl = p.rEl = 0.4; break;
    case 'hang':
    case 'shimmy': {
      const sw = a.pose === 'shimmy' ? Math.sin(a.dist / 0.5 * Math.PI * 2) : 0;
      p.lSh = p.rSh = 2.95; p.lEl = p.rEl = 0.12; p.lShOut = 0.15 + 0.2 * sw; p.rShOut = 0.15 - 0.2 * sw;
      p.lHip = 0.2 + 0.1 * sw; p.rHip = 0.2 - 0.1 * sw; p.lKnee = p.rKnee = 0.3; p.lAnk = p.rAnk = -0.5;
      p.head = -0.25; break;
    }
    case 'climbUp': {
      const k = a.k;
      if (k < 0.62) {
        const u = k / 0.62;
        p.lSh = p.rSh = 2.95 - 3.1 * u; p.lEl = p.rEl = 0.2 + 1.0 * Math.sin(u * Math.PI);
        p.lHip = 1.5 * u; p.lKnee = 1.9 * u; p.rHip = 0.2; p.rKnee = 0.4 + 0.6 * u; p.lean = 0.5 * u; p.hipY = -0.1 * u;
      } else {
        const u = (k - 0.62) / 0.38;
        p.lSh = p.rSh = -0.15 + 0.15 * u; p.lEl = p.rEl = 0.2; p.lean = 0.5 * (1 - u);
        p.lHip = 1.5 * (1 - u); p.lKnee = 1.9 * (1 - u); p.rHip = 0.2 * (1 - u); p.rKnee = 0.6 * (1 - u); p.hipY = -0.1 * (1 - u);
      }
      break;
    }
    case 'vault':
      p.lHip = p.rHip = 1.1; p.lKnee = p.rKnee = 1.6; p.lean = 0.4; p.lSh = 0.9; p.rSh = 0.5; p.lEl = p.rEl = 0.2; p.lShOut = 0.3; break;
    case 'climb':
    case 'climbIdle': {
      const ph = a.dist / 0.9 * Math.PI * 2; const s = Math.sin(ph);
      p.lSh = 2.5 + 0.45 * s; p.rSh = 2.5 - 0.45 * s; p.lEl = 0.7 - 0.45 * s; p.rEl = 0.7 + 0.45 * s;
      p.lShOut = p.rShOut = 0.3;
      p.lHip = 0.8 - 0.45 * s; p.rHip = 0.8 + 0.45 * s; p.lKnee = 1.3 - 0.4 * s; p.rKnee = 1.3 + 0.4 * s;
      p.lHipOut = p.rHipOut = 0.2; p.lAnk = p.rAnk = -0.3; p.lean = 0.12; p.head = -0.3; break;
    }
    case 'swim': {
      const ph = t * 4.5; const s = Math.sin(ph); const f = Math.sin(ph * 3) * 0.3;
      p.pitch = 1.25; p.hipY = 0.35; p.head = -0.9;
      p.lSh = 1.7 + 1.5 * s; p.rSh = 1.7 - 1.5 * s; p.lEl = p.rEl = 0.3;
      p.lHip = f; p.rHip = -f; p.lKnee = p.rKnee = 0.2; p.lAnk = p.rAnk = -1.0; break;
    }
    case 'tread': {
      const s = Math.sin(t * 3);
      p.hipY = 0.1; p.lShOut = p.rShOut = 1.1; p.lSh = 0.4 + 0.35 * s; p.rSh = 0.4 - 0.35 * s; p.lEl = p.rEl = 0.5;
      p.lHip = 0.25 + 0.3 * s; p.rHip = 0.25 - 0.3 * s; p.lKnee = 0.6 - 0.3 * s; p.rKnee = 0.6 + 0.3 * s; p.lAnk = p.rAnk = -0.6; break;
    }
    default: break;
  }
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  if (moving || a.pose === 'idle' || a.pose === 'crouchWalk') {
    // lean into speeding up, back from slowing down; the knees take a hard brake
    p.lean += clamp(a.acc * 0.022, -0.3, 0.28);
    if (a.acc < -10) { p.lKnee += 0.25; p.rKnee += 0.25; p.hipY -= 0.04; }
  }
  // lean into an uphill, a little back going down
  if (moving || a.pose === 'crouchWalk') p.lean += clamp((a.slopeAlong || 0) * 0.6, -0.12, 0.4);
  // bank into a turn as hard as the turn pulls (speed times turn rate)
  if (moving) p.roll = clamp(-a.speed * a.turn * 0.012, -0.3, 0.3);
  return p;
}
