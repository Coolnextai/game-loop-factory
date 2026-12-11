// A whitebox mannequin (boxes on a joint hierarchy, 1.8 m, facing +z) and
// procedural poses for every state of the controller. Each frame the pose
// function gives target joint angles; the joints ease toward them, so states
// blend into each other without keyframes.
import * as THREE from 'three';

const BODY = '#eeeeee'; const DARK = '#3a3f45'; const LIMB = '#d9dde2';

function box(w, h, d, color, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
  m.position.set(0, y, z);
  return m;
}
function joint(parent, x, y, z) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

const HIPS = 0.95;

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

  const cur = neutral();
  return {
    root,
    /** Poses the mannequin for the controller's anim and facing. */
    update(anim, dt) {
      const want = poseFor(anim);
      const k = 1 - Math.exp(-dt * (anim.pose === 'landHard' || anim.pose === 'land' ? 30 : 18));
      for (const key of Object.keys(cur)) cur[key] += (want[key] - cur[key]) * k;
      body.position.y = HIPS + cur.hipY; body.position.z = cur.hipZ;
      body.rotation.x = cur.pitch; body.rotation.z = cur.roll;
      spine.rotation.x = cur.lean; neck.rotation.x = cur.head;
      for (const [s, P] of [['l', L], ['r', Rt]]) {
        const side = s === 'l' ? 1 : -1;
        P.sh.rotation.x = -cur[`${s}Sh`]; P.sh.rotation.z = side * cur[`${s}ShOut`];
        P.el.rotation.x = -cur[`${s}El`];
        P.hip.rotation.x = -cur[`${s}Hip`]; P.hip.rotation.z = side * cur[`${s}HipOut`];
        P.knee.rotation.x = cur[`${s}Knee`];
        P.ankle.rotation.x = -cur[`${s}Ank`];
      }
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

function gait(p, phase, { A, K, arm, el, lean, bob }) {
  const s = Math.sin(phase); const c = Math.cos(phase);
  p.lHip = A * s; p.rHip = -A * s;
  p.lKnee = 0.08 + K * Math.max(0, c); p.rKnee = 0.08 + K * Math.max(0, -c);
  p.lAnk = 0.2 * c; p.rAnk = -0.2 * c;
  p.lSh = -arm * s; p.rSh = arm * s; p.lEl = el; p.rEl = el;
  p.lean = lean; p.hipY = -bob * Math.abs(c);
  return p;
}

function poseFor(a) {
  const p = neutral();
  const t = a.t;
  switch (a.pose) {
    case 'idle':
      p.lean = 0.02 + 0.015 * Math.sin(t * 1.8); p.lShOut = p.rShOut = 0.1; break;
    case 'walk': gait(p, a.dist / 1.4 * Math.PI * 2, { A: 0.45, K: 0.7, arm: 0.35, el: 0.25, lean: 0.05, bob: 0.03 }); break;
    case 'run': gait(p, a.dist / 2.6 * Math.PI * 2, { A: 0.8, K: 1.5, arm: 0.85, el: 1.3, lean: 0.2, bob: 0.06 }); break;
    case 'sprint': gait(p, a.dist / 3.3 * Math.PI * 2, { A: 1.0, K: 1.8, arm: 1.1, el: 1.5, lean: 0.35, bob: 0.07 }); break;
    case 'crouch':
    case 'crouchWalk': {
      const ph = a.dist / 1.0 * Math.PI * 2; const m = a.pose === 'crouchWalk' ? 1 : 0;
      p.hipY = -0.42; p.lean = 0.45;
      p.lHip = 1.25 + 0.3 * m * Math.sin(ph); p.rHip = 1.25 - 0.3 * m * Math.sin(ph);
      p.lKnee = 2.0 - 0.2 * m * Math.sin(ph); p.rKnee = 2.0 + 0.2 * m * Math.sin(ph);
      p.lAnk = p.rAnk = -0.7; p.lSh = p.rSh = 0.4; p.lEl = p.rEl = 0.9; break;
    }
    case 'jump':
      p.lHip = 1.1; p.lKnee = 1.5; p.rHip = -0.15; p.rKnee = 0.5; p.rAnk = -0.4;
      p.lSh = 2.3; p.rSh = 1.6; p.lEl = p.rEl = 0.4; p.lean = 0.05; break;
    case 'fall': {
      const w = Math.sin(t * 9) * 0.12;
      p.lHip = 0.45; p.lKnee = 0.7; p.rHip = 0.1; p.rKnee = 0.4;
      p.lSh = 0.4 + w; p.rSh = 0.4 - w; p.lShOut = p.rShOut = 1.15; p.lEl = p.rEl = 0.35; break;
    }
    case 'land':
      p.hipY = -0.22; p.lean = 0.3; p.lHip = p.rHip = 0.75; p.lKnee = p.rKnee = 1.3; p.lAnk = p.rAnk = -0.5;
      p.lSh = p.rSh = 0.5; p.lEl = p.rEl = 0.4; break;
    case 'landHard':
      p.hipY = -0.48; p.lean = 0.7; p.lHip = p.rHip = 1.35; p.lKnee = p.rKnee = 2.2; p.lAnk = p.rAnk = -0.8;
      p.lSh = 1.0; p.rSh = 0.7; p.lEl = p.rEl = 0.2; p.head = -0.3; break;
    case 'slide':
      p.lean = -0.25; p.roll = 0.08; p.lHip = 0.7; p.lKnee = 0.3; p.rHip = 0.15; p.rKnee = 1.0;
      p.lShOut = p.rShOut = 1.0; p.lSh = p.rSh = 0.3; p.lEl = p.rEl = 0.4; p.hipY = -0.15; break;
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
  // lean into turns while moving fast
  if (['run', 'sprint'].includes(a.pose)) p.roll = Math.max(-0.25, Math.min(0.25, -a.turn * 0.05));
  return p;
}
