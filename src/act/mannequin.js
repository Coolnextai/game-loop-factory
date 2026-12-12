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
// In a fight (anim.fight, from combat.js) the poses of the act go on top:
// the blows (wound up, struck, followed through), the charge, the roll (a
// somersault), the guard over the legs' steps, flinching, staggering, being
// parried, lying down. The torso twists for the sweeping blows; the right
// hand holds a blade on a wrist, an archer's left a bow. A sheathed blade
// (anim.armed false) hangs across the back, hilt over the right shoulder;
// a blow out of the sheath reaches back for it first. Hit-stop
// (anim.freeze) holds the pose where it is.
import * as THREE from 'three';

const BODY = '#eeeeee'; const DARK = '#3a3f45'; const LIMB = '#d9dde2';

function box(w, h, d, color, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
  m.position.set(0, y, z);
  return m;
}
// and move it fast: blows are quick, the springs are stiffer for them
const FIGHT_FAST = new Set(['swing', 'heavy', 'roll', 'hurt', 'stagger', 'parried', 'block']);
function joint(parent, x, y, z) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

const HIPS = 0.95; const THIGH = 0.42; const SHIN = 0.42; const FOOT = 0.07;
// poses whose feet are on the ground: the legs are fitted to it
const FIT_POSES = new Set(['idle', 'walk', 'run', 'sprint', 'skid', 'push', 'land', 'landHard', 'crouch', 'crouchWalk', 'slide']);

/** opts: color (the body), scale, weapon: 'blade' | 'bow' | null. */
export function createMannequin({ color = BODY, scale = 1, weapon = null } = {}) {
  const root = new THREE.Group();
  root.scale.setScalar(scale);
  const body = joint(root, 0, HIPS, 0); // pitches the whole body (swimming, sliding)
  const pelvis = joint(body, 0, 0, 0);
  pelvis.add(box(0.32, 0.16, 0.2, LIMB));
  const spine = joint(pelvis, 0, 0.08, 0);
  spine.add(box(0.38, 0.5, 0.22, color, 0.25));
  const neck = joint(spine, 0, 0.52, 0);
  neck.add(box(0.22, 0.24, 0.24, color, 0.14));
  neck.add(box(0.17, 0.06, 0.03, DARK, 0.16, 0.125)); // the face: which way it looks
  const arm = (side) => {
    const sh = joint(spine, side * 0.25, 0.45, 0);
    sh.add(box(0.1, 0.3, 0.1, LIMB, -0.15));
    const el = joint(sh, 0, -0.3, 0);
    el.add(box(0.09, 0.27, 0.09, LIMB, -0.135));
    el.add(box(0.08, 0.08, 0.1, DARK, -0.31));
    const wr = joint(el, 0, -0.31, 0); // the hand: what it holds tilts with the wrist
    return { sh, el, wr };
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
  let inHand = null; let onBack = null;
  if (weapon === 'blade') {
    // along the line of the forearm from the fist; the wrist tilts it forward
    inHand = new THREE.Group(); Rt.wr.add(inHand);
    inHand.add(box(0.035, 0.9, 0.08, '#8d969e', -0.5));
    inHand.add(box(0.16, 0.035, 0.035, DARK, -0.05));
    // sheathed: across the back, the hilt up over the right shoulder (the hero's right is -x)
    onBack = new THREE.Group(); onBack.position.set(0, 0.3, -0.15); onBack.rotation.z = 0.5; spine.add(onBack);
    onBack.add(box(0.05, 0.92, 0.1, '#6f777e', -0.05));
    onBack.add(box(0.16, 0.035, 0.035, DARK, 0.42));
    onBack.add(box(0.035, 0.14, 0.035, DARK, 0.51));
  } else if (weapon === 'bow') {
    L.wr.add(box(0.035, 0.05, 1.15, '#7a5a3a', 0, 0.02));
  }
  // every material, for a tint (a foe winding up glows; a hit flashes)
  const mats = []; root.traverse((o) => { if (o.material) mats.push(o.material); });
  function fitLegs(anim, dt, env) {
    const fp = anim.fight?.pose;
    const on = env?.ground && FIT_POSES.has(anim.pose) && fp !== 'roll' && fp !== 'down';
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
  let tintK = 0; let tintColor = new THREE.Color(0, 0, 0);
  return {
    root,
    // the joints, for copying the pose onto another skeleton (figure.js)
    joints: { body, pelvis, spine, neck, L, R: Rt },
    /** Back to standing still, the springs at rest. */
    reset() { Object.assign(cur, neutral()); for (const k of Object.keys(vel)) vel[k] = 0; gaitState.phase = 0; Object.assign(fit, { l: 0, r: 0, drop: 0 }); },
    /** Glows the whole figure toward `hex` by k (0 none .. 1 strong). */
    tint(hex, k) {
      if (k === tintK && (k === 0 || tintColor.getHex() === new THREE.Color(hex).getHex())) return;
      tintK = k; tintColor = new THREE.Color(hex);
      for (const m of mats) m.emissive?.copy(tintColor).multiplyScalar(k);
    },
    /**
     * Poses the mannequin for the controller's anim and facing. env (optional): { pos, yaw,
     * ground(x, z, fromY) -> { y, n } | null } to fit the legs to the ground.
     */
    update(anim, dt, env = null) {
      if (anim.freeze) dt = 0; // hit-stop: the pose holds
      const want = poseFor(anim, gaitState, dt, weapon);
      const hard = anim.pose === 'landHard' || anim.pose === 'land' || anim.pose === 'skid';
      const fast = anim.fight && FIGHT_FAST.has(anim.fight.pose);
      // springs, in small steps so a long frame cannot blow them up
      const n = Math.max(1, Math.ceil(dt / (1 / 120))); const h = dt / n;
      for (const key of Object.keys(cur)) {
        const [w0, z0] = SPRING[springOf(key)];
        const w = fast ? w0 * (springOf(key) === 'legs' ? 1.4 : 2.6) : hard ? w0 * 1.5 : w0;
        const z = fast ? Math.max(z0, 0.75) : z0;
        for (let i = 0; i < n; i++) { vel[key] += (w * w * (want[key] - cur[key]) - 2 * z * w * vel[key]) * h; cur[key] += vel[key] * h; }
      }
      // the roll's somersault goes all the way round (no spring back), and counts as upright after
      if (anim.fight?.pose === 'roll') { cur.pitch = want.pitch; vel.pitch = 0; } else if (cur.pitch > Math.PI) cur.pitch -= Math.PI * 2;
      root.visible = anim.fight?.pose !== 'gone';
      // the blade in the hand or on the back (reaching back for it, still on the back)
      if (inHand) { const held = anim.armed !== false && !(anim.fight?.drawing > 0 && anim.fight.drawing < 0.85); inHand.visible = held; onBack.visible = !held; }
      body.position.y = HIPS + cur.hipY; body.position.z = cur.hipZ;
      body.rotation.x = cur.pitch; body.rotation.z = cur.roll;
      // the head stays level: it takes back most of the lean
      spine.rotation.x = cur.lean; spine.rotation.y = cur.twist; neck.rotation.x = cur.head - 0.7 * cur.lean; neck.rotation.y = -0.5 * cur.twist;
      L.wr.rotation.x = 0; Rt.wr.rotation.x = -cur.wr;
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
// El/Knee: bend; Ank: toes up (+); lean: upper body forward; pitch: whole body forward around the hips;
// twist: the chest turned toward the left (+); wr: the right wrist, how far the blade tilts forward
// from the line of the forearm.
function neutral() {
  return {
    hipY: 0, hipZ: 0, pitch: 0, roll: 0, lean: 0, head: 0, twist: 0, wr: 0.35,
    lSh: 0, lShOut: 0.08, lEl: 0.15, rSh: 0, rShOut: 0.08, rEl: 0.15,
    lHip: 0, lHipOut: 0, lKnee: 0.05, lAnk: 0, rHip: 0, rHipOut: 0, rKnee: 0.05, rAnk: 0,
  };
}

// spring per joint group: [natural frequency (rad/s), damping ratio]; lower damping overshoots more
const SPRING = { legs: [24, 0.85], arms: [13, 0.5], hips: [15, 0.5], body: [12, 0.65] };
const springOf = (key) => (/Hip|Knee|Ank/.test(key) ? 'legs' : /Sh|El/.test(key) || key === 'wr' ? 'arms' : key === 'hipY' || key === 'hipZ' ? 'hips' : 'body');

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

// fr, lr: how much of the motion is forward and toward the left (strafing, locked on to a foe):
// the legs swing along it, and step out to the side for the sideways part
function gait(p, phase, { A, K, arm, el, lean, bob }, fr = 1, lr = 0) {
  const s = Math.sin(phase); const c = Math.cos(phase);
  p.lHip = A * s * fr; p.rHip = -A * s * fr;
  if (lr) { const o = A * 0.55 * lr; p.lHipOut = Math.max(0, o * s); p.rHipOut = Math.max(0, -o * s); }
  p.lKnee = 0.08 + K * Math.max(0, c); p.rKnee = 0.08 + K * Math.max(0, -c);
  p.lAnk = 0.2 * c; p.rAnk = -0.2 * c;
  p.lSh = -arm * s; p.rSh = arm * s; p.lEl = el; p.rEl = el;
  p.lean = lean; p.hipY = -bob * Math.abs(c);
  return p;
}

function poseFor(a, g, dt, weapon) {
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
    case 'walk': case 'run': case 'sprint': {
      const sp = Math.max(0.2, a.speed);
      gait(p, g.phase, gaitAt(a.speed), a.fight ? clamp1((a.fwd ?? sp) / sp) : 1, a.fight ? clamp1((a.lat ?? 0) / sp) : 0);
      break;
    }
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
    case 'pull':
      // pulled up the rope: both hands on it above the head, the legs trailing a little
      p.lSh = p.rSh = 2.85; p.lEl = p.rEl = 0.35; p.lShOut = 0.05; p.rShOut = 0.05;
      p.lHip = 0.35; p.rHip = -0.1; p.lKnee = 0.7; p.rKnee = 0.25; p.lAnk = p.rAnk = -0.4; p.head = -0.35; p.lean = 0.1; break;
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
    case 'swim': case 'dive': {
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
  // holding a blade, out of a fight: carried low, the tip down and ahead
  if (weapon === 'blade' && a.armed !== false && !['hang', 'shimmy', 'climb', 'climbIdle', 'climbUp', 'swim', 'pull'].includes(a.pose)) { p.rEl = Math.max(p.rEl, 0.45); p.rSh = p.rSh * 0.6 + 0.1; }
  if (a.fight) fightPose(p, a.fight, a, weapon);
  return p;
}

const clamp1 = (v) => Math.max(-1, Math.min(1, v));
const mix = (a, b, u) => a + (b - a) * u;
const ease = (u) => u * u * (3 - 2 * u);
/** Writes the joints of key poses `from` -> `to` at u into p (keys missing from a pose keep p's). */
function blend(p, from, to, u) { for (const k of new Set([...Object.keys(from), ...Object.keys(to)])) p[k] = mix(from[k] ?? p[k], to[k] ?? p[k], u); }

// the blows: wound up, struck, followed through, for each way of swinging
const BLOWS = {
  // right to left, flat: chest turned right with the blade out to the side, then swept across
  r2l: {
    wind: { twist: -0.95, rSh: 1.0, rShOut: 1.35, rEl: 0.5, wr: 0.5, lSh: 0.5, lShOut: 0.5, lean: 0.05, lHip: 0.2, rHip: -0.2, lKnee: 0.3, rKnee: 0.3, hipY: -0.06 },
    hit: { twist: 0.85, rSh: 1.5, rShOut: 0.15, rEl: 0.1, wr: 0.2, lSh: -0.3, lShOut: 0.6, lean: 0.25, lHip: 0.55, lKnee: 0.6, rHip: -0.35, rKnee: 0.25, hipY: -0.1 },
  },
  // back-handed, left to right
  l2r: {
    wind: { twist: 0.85, rSh: 1.25, rShOut: -0.35, rEl: 1.5, wr: 0.5, lSh: 0.3, lShOut: 0.4, lean: 0.05, lHip: -0.2, rHip: 0.25, lKnee: 0.3, rKnee: 0.4, hipY: -0.06 },
    hit: { twist: -0.85, rSh: 1.4, rShOut: 1.25, rEl: 0.12, wr: 0.2, lSh: 0.5, lShOut: 0.7, lean: 0.22, lHip: -0.3, lKnee: 0.25, rHip: 0.55, rKnee: 0.6, hipY: -0.1 },
  },
  // overhead, straight down
  down: {
    wind: { twist: -0.2, rSh: 2.9, rShOut: 0.1, rEl: 0.6, wr: 0.5, lSh: 2.2, lEl: 0.9, lean: -0.18, lHip: 0.15, rHip: -0.15, lKnee: 0.2, rKnee: 0.25 },
    hit: { twist: 0.05, rSh: 0.65, rShOut: 0.05, rEl: 0.05, wr: 0.3, lSh: 0.6, lEl: 0.3, lean: 0.5, lHip: 0.7, lKnee: 0.8, rHip: -0.4, rKnee: 0.3, hipY: -0.16, head: -0.1 },
  },
};
const READY = { rSh: 0.35, rEl: 0.9, wr: 1.0 };
// the right hand up behind the right shoulder, on the hilt of the blade on the back
const REACH_BACK = { rSh: 2.75, rShOut: 0.15, rEl: 2.3, wr: 0.2, twist: -0.25 };

function fightPose(p, f, a, weapon) {
  const u = Math.max(0, Math.min(1, f.u ?? 0));
  switch (f.pose) {
    case 'ready': if (weapon === 'blade' && a.pose === 'idle') { blend(p, {}, READY, 1); p.lHip = 0.12; p.rHip = -0.12; p.lKnee = p.rKnee = 0.18; p.hipY = -0.03; } break;
    case 'swing': case 'heavy': {
      const B = BLOWS[f.swing] || BLOWS.r2l;
      // out of the sheath: the hand goes back for the hilt, then on into the windup
      if (f.phase === 'windup' && f.drawing > 0) blend(p, REACH_BACK, B.wind, ease(Math.max(0, (f.drawing - 0.6) / 0.4)));
      else if (f.phase === 'windup') blend(p, READY, B.wind, ease(Math.min(1, u * 1.4)));
      else if (f.phase === 'active') blend(p, B.wind, B.hit, ease(u));
      else blend(p, B.hit, READY, ease(Math.max(0, (u - 0.25) / 0.75)));
      if (f.pose === 'heavy') { p.lSh = p.rSh; p.lShOut = -0.1; p.lEl = p.rEl + 0.3; p.lean *= 1.3; p.hipY -= 0.06; }
      // the running slash: further forward, one leg out ahead
      if (f.dash && f.phase !== 'recover') { p.lean += 0.18; p.lHip = 0.9; p.lKnee = 0.7; p.rHip = -0.6; p.rKnee = 0.35; }
      // in the air: the legs tucked up under the blow
      if (f.air && a.pose !== 'land' && a.pose !== 'landHard' && a.pose !== 'idle' && a.pose !== 'walk') { p.lHip = 1.0; p.lKnee = 1.5; p.rHip = 0.35; p.rKnee = 1.1; p.hipY = 0; }
      break;
    }
    case 'charge': {
      // the blade drawn back high, weight low, shaking as the charge fills
      const k = f.k ?? 0; const shake = k >= 1 ? Math.sin(a.t * 60) * 0.03 : Math.sin(a.t * 30) * 0.012 * k;
      blend(p, {}, { twist: -0.55 - 0.15 * k, rSh: 2.5, rShOut: 0.35, rEl: 0.9, wr: 0.7, lSh: 1.0, lShOut: 0.3, lean: -0.08 + shake, hipY: -0.1 - 0.05 * k }, 1);
      p.lKnee += 0.25; p.rKnee += 0.25;
      break;
    }
    case 'roll': {
      // tucked, all the way round
      const e = ease(u);
      blend(p, {}, { pitch: Math.PI * 2 * e, hipY: -0.45 * Math.sin(Math.PI * Math.min(1, u * 1.15)), lHip: 1.7, rHip: 1.7, lKnee: 2.3, rKnee: 2.3, lAnk: -0.6, rAnk: -0.6, lSh: 0.9, rSh: 0.9, lEl: 1.9, rEl: 1.9, lean: 0.6, head: 0.5, wr: 1.4 }, 1);
      break;
    }
    case 'guard': case 'block': {
      // the blade up in front, the other arm across: the legs keep stepping underneath
      blend(p, {}, { rSh: 0.95, rShOut: -0.15, rEl: 1.55, wr: 0.05, lSh: 1.15, lShOut: -0.2, lEl: 1.7, twist: 0.15, head: 0.05 }, 1);
      p.hipY -= 0.05; p.lKnee += 0.15; p.rKnee += 0.15;
      if (f.pose === 'block') { p.lean -= 0.22 * (1 - u); p.hipY -= 0.05 * (1 - u); }
      else p.lean += 0.08;
      break;
    }
    case 'hurt': {
      const k = 1 - ease(u);
      blend(p, {}, { lean: -0.4 * k, head: -0.35 * k, lShOut: 0.6 * k, rShOut: 0.5 * k, lSh: -0.3 * k, rSh: 0.1, lKnee: 0.35, rKnee: 0.35, hipY: -0.06 * k, twist: 0.2 * k }, 1);
      break;
    }
    case 'stagger': {
      const w = Math.sin(a.t * 9) * 0.12 * (1 - u);
      blend(p, {}, { lean: -0.5 + 0.35 * u, pitch: -0.12 * (1 - u), head: -0.35 * (1 - u), lSh: 1.6 + w, rSh: 0.6 - w, lShOut: 0.8, rShOut: 0.9, lEl: 0.4, rEl: 0.5, lHip: 0.35, lKnee: 0.5, rHip: -0.5, rKnee: 0.6, hipY: -0.12, twist: w }, 1);
      break;
    }
    case 'parried': {
      // blade thrown back over the shoulder, off balance
      const w = Math.sin(a.t * 7) * 0.1;
      blend(p, {}, { rSh: 2.7, rShOut: 0.6, rEl: 0.3, wr: 0.2, lSh: 1.9, lShOut: 0.9, lean: -0.45 + w, head: -0.4, lHip: 0.3, lKnee: 0.45, rHip: -0.45, rKnee: 0.5, hipY: -0.1, twist: -0.3 }, 1);
      break;
    }
    case 'down': {
      // over onto the back, arms out
      const e = ease(Math.min(1, u / 0.35 || 0));
      blend(p, {}, { pitch: -1.45 * e, hipY: -0.8 * e, lean: 0, head: 0.3 * e, lSh: 1.8, rSh: 1.4, lShOut: 1.2, rShOut: 1.1, lEl: 0.3, rEl: 0.4, lHip: 0.25, rHip: 0.05, lKnee: 0.35, rKnee: 0.15, lAnk: 0.4, rAnk: 0.4, twist: 0 }, 1);
      break;
    }
    case 'draw': {
      // the archer: bow arm out straight, the string hand drawn to the cheek, side-on
      const k = f.fired ? 0.4 : ease(Math.min(1, u * 1.3));
      blend(p, {}, { lSh: 1.5, lShOut: 0.05, lEl: 0.05, rSh: 1.35, rShOut: 0.3, rEl: mix(0.6, 2.5, k), twist: 0.45 * k, head: 0.05, lean: 0.05 }, 1);
      break;
    }
    default: break;
  }
}
