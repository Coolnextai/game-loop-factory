// The whitebox figure on a skeleton: the bones of the animation library
// (Universal Animation Library, CC0; 23 of them, no fingers), each carrying a
// plain box between its joint and the next, so the animation clips move it.
// Same look as before: light limbs, a body in the figure's colour, dark hands
// and feet, a dark plate for the face (which way it looks). Faces +z, the
// hero's left is +x, about 1.8 m tall.
// The weapons (combat.js WEAPONS / OFFHANDS) sit in the right fist along the
// thumb (the hand bone's +z), the grip in the palm; put away, the sword hangs
// across the back with the hilt over the right shoulder, the axe with its head
// up over it, the shield flat on the back behind them. The shield is held by
// its centre grip in the left fist. An archer holds a bow in the left hand.
import * as THREE from 'three';

const BODY = '#eeeeee'; const DARK = '#3a3f45'; const LIMB = '#d9dde2';
// the blade in the fist: along the hand's +z (the thumb), the grip this far along the fingers
export const GRIP = { axis: [0, 0, 1], along: 0.085, length: 0.9 };

/**
 * opts: color (the body), scale, weapon: the main weapon ('sword' | 'axe' | 'bow' | null; 'blade' is the
 * sword), shield: a shield as well, all: every weapon and the shield (the hero, who can change them; the
 * figure shows the ones in use).
 */
export function createRig(lib, { color = BODY, scale = 1, weapon = null, shield = false, all = false } = {}) {
  const root = new THREE.Group();
  const bones = lib.bones.map((b) => { const o = new THREE.Object3D(); o.name = b.name; o.position.fromArray(b.t); o.quaternion.fromArray(b.r); return o; });
  lib.bones.forEach((b, i) => (b.parent >= 0 ? bones[b.parent] : root).add(bones[i]));
  root.updateMatrixWorld(true);
  const B = (n) => bones[lib.index[n]];
  const at = (n) => B(n).getWorldPosition(new THREE.Vector3());
  const fwd = new THREE.Vector3(0, 0, 1);

  const mats = [];
  const material = (c) => { const m = new THREE.MeshLambertMaterial({ color: c }); mats.push(m); return m; };
  // a box from a to b (figure space at rest), w wide and d deep, on bone `bone`
  function seg(bone, a, b, w, d, c, { grow0 = 0, grow1 = 0, front = fwd } = {}) {
    const dir = new THREE.Vector3().subVectors(b, a); const len = dir.length(); dir.normalize();
    const z = front.clone().addScaledVector(dir, -front.dot(dir)); if (z.lengthSq() < 1e-6) z.set(0, 1, 0).addScaledVector(dir, -dir.y);
    z.normalize(); const x = new THREE.Vector3().crossVectors(dir, z);
    const m = new THREE.Matrix4().makeBasis(x, dir, z);
    const mid = a.clone().addScaledVector(dir, (len + grow1 - grow0) / 2);
    m.setPosition(mid);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, len + grow0 + grow1, d), material(c));
    attach(bone, mesh, m);
    return mesh;
  }
  // puts `obj` on `bone` so that at rest it sits at figure-space matrix m
  function attach(bone, obj, m) {
    const local = new THREE.Matrix4().copy(bone.matrixWorld).invert().multiply(m);
    local.decompose(obj.position, obj.quaternion, obj.scale);
    bone.add(obj);
  }
  const box = (bone, center, size, c) => { const m = new THREE.Matrix4().setPosition(center); const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material(c)); attach(bone, mesh, m); return mesh; };

  const P = {}; for (const b of lib.bones) P[b.name] = at(b.name);
  // the trunk: hips, belly, chest, neck and head
  box(B('pelvis'), new THREE.Vector3(0, P.thigh_l.y - 0.01, -0.01), [0.32, 0.17, 0.21], LIMB);
  seg(B('spine_01'), P.spine_01, P.spine_02, 0.33, 0.2, color, { grow0: 0.04 });
  seg(B('spine_03'), P.spine_02, P.neck_01, 0.38, 0.23, color, { grow1: 0.02 });
  seg(B('neck_01'), P.neck_01, P.Head, 0.09, 0.09, LIMB);
  const head = P.Head.clone().add(new THREE.Vector3(0, 0.12, 0.01));
  box(B('Head'), head, [0.22, 0.25, 0.24], color);
  box(B('Head'), head.clone().add(new THREE.Vector3(0, 0.02, 0.125)), [0.17, 0.06, 0.03], DARK);
  // arms and hands
  for (const s of ['l', 'r']) {
    seg(B(`upperarm_${s}`), P[`upperarm_${s}`], P[`lowerarm_${s}`], 0.1, 0.1, LIMB, { grow0: 0.04 });
    seg(B(`lowerarm_${s}`), P[`lowerarm_${s}`], P[`hand_${s}`], 0.09, 0.09, LIMB);
    const h = P[`hand_${s}`]; const out = h.clone().sub(P[`lowerarm_${s}`]).normalize();
    seg(B(`hand_${s}`), h, h.clone().addScaledVector(out, 0.15), 0.05, 0.09, DARK, { front: new THREE.Vector3(0, 1, 0) });
  }
  // legs and feet
  for (const s of ['l', 'r']) {
    seg(B(`thigh_${s}`), P[`thigh_${s}`], P[`calf_${s}`], 0.14, 0.14, LIMB, { grow0: 0.03 });
    seg(B(`calf_${s}`), P[`calf_${s}`], P[`foot_${s}`], 0.12, 0.12, LIMB);
    // the foot: a flat dark box from the heel to the ball, on the ground at rest, and the toes
    // on their own (they bend up at the ball as the foot pushes off)
    const heel = new THREE.Vector3(P[`foot_${s}`].x, 0.035, P[`foot_${s}`].z - 0.06);
    const ball = new THREE.Vector3(P[`ball_${s}`].x, 0.035, P[`ball_${s}`].z);
    const toe = new THREE.Vector3(P[`ball_${s}`].x, 0.03, P[`ball_${s}`].z + 0.07);
    box(B(`foot_${s}`), heel.clone().lerp(ball, 0.5), [0.11, 0.07, ball.z - heel.z], DARK);
    box(B(`ball_${s}`), ball.clone().lerp(toe, 0.5).setY(0.03), [0.105, 0.06, toe.z - ball.z], DARK);
  }

  // what is held: per weapon, the one in the hand and the one put away
  const main = weapon === 'blade' ? 'sword' : weapon;
  const models = {};
  const inFist = (g, hand) => {
    g.position.set(0, GRIP.along, 0); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...GRIP.axis));
    B(hand).add(g); return g;
  };
  // on the back: the group's +y along `y` (figure space), its +z back from the body, the grip at `at`
  const onTheBack = (g, y, at) => {
    y = new THREE.Vector3(...y).normalize(); const z = new THREE.Vector3(0, 0, -1);
    attach(B('spine_03'), g, new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z).setPosition(...at));
    return g;
  };
  const want = all ? ['sword', 'axe', 'shield'] : [main, shield && 'shield'].filter(Boolean);
  for (const m of want) {
    if (m === 'sword') {
      // down and across to the left hip, the hilt up over the right shoulder (the hero's right is -x)
      models.sword = { hand: inFist(bladeGroup(material), 'hand_r'), back: onTheBack(bladeGroup(material), [0.45, -0.89, 0], [-0.2, 1.56, -0.17]) };
    } else if (m === 'axe') {
      // the head up over the right shoulder, the haft down to the left hip
      models.axe = { hand: inFist(axeGroup(material), 'hand_r'), back: onTheBack(axeGroup(material), [-0.42, 0.9, 0], [0.3, 0.82, -0.19]) };
    } else if (m === 'shield') {
      // gripped at its centre in the left fist. The shield clips hold the forearm across the chest
      // with the back of the fist forward: measured from Idle_Shield_Loop, what is forward then is
      // +y at rest and what is up is +z, so the face is broad across x and z and thin along y, a
      // hand's depth in front of the fist
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 0.6), material('#9c8c74'));
      attach(B('hand_l'), arm, new THREE.Matrix4().setPosition(P.hand_l.clone().add(new THREE.Vector3(0, 0.07, 0))));
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.05), material('#9c8c74'));
      attach(B('spine_03'), back, new THREE.Matrix4().setPosition(0, 1.22, -0.28));
      models.shield = { hand: arm, back };
    } else if (m === 'bow') {
      const bow = new THREE.Group();
      // upright in the fist: along the thumb, like the blade
      bow.add(new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.05, 1.15), material('#7a5a3a')));
      bow.position.set(0, GRIP.along, 0);
      B('hand_l').add(bow);
      models.bow = { hand: bow, back: null };
    }
  }
  const inHand = models[main]?.hand ?? null; const onBack = models[main]?.back ?? null;
  root.scale.setScalar(scale);
  return { root, bones, B, mats, models, main: main || null, inHand, onBack, rest: P };
}

// an axe: the grip at the origin, the haft along +y, the head at the far end on the edge side (+z)
function axeGroup(material) {
  const g = new THREE.Group();
  const haft = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.08, 0.045), material('#6f5a44')); haft.position.y = 0.42; g.add(haft);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.28, 0.26), material('#8d969e')); head.position.set(0, 0.84, 0.13); g.add(head);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.07), material(DARK)); back.position.set(0, 0.84, -0.03); g.add(back);
  return g;
}

// a blade: the hilt at the origin, the blade along +y
function bladeGroup(material) {
  const g = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.035, GRIP.length, 0.08), material('#8d969e'));
  blade.position.y = 0.12 + GRIP.length / 2; g.add(blade);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.035), material(DARK)); guard.position.y = 0.1; g.add(guard);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.035), material(DARK)); grip.position.y = 0.0; g.add(grip);
  return g;
}
