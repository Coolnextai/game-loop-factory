// The whitebox figure on a skeleton: the bones of the animation library
// (Universal Animation Library, CC0; 23 of them, no fingers), each carrying a
// plain box between its joint and the next, so the animation clips move it.
// Same look as before: light limbs, a body in the figure's colour, dark hands
// and feet, a dark plate for the face (which way it looks). Faces +z, the
// hero's left is +x, about 1.8 m tall.
// The blade sits in the right fist along the thumb (the hand bone's +z), the
// grip in the palm; sheathed, it hangs across the back with the hilt over the
// right shoulder. An archer holds a bow in the left hand.
import * as THREE from 'three';
import { LOOKS } from './looks.js';

const BODY = '#eeeeee'; const DARK = '#3a3f45'; const LIMB = '#d9dde2';
// the blade in the fist: along the hand's +z (the thumb), the grip this far along the fingers
export const GRIP = { axis: [0, 0, 1], along: 0.085, length: 0.9 };

/** opts: color (the body), scale, weapon: 'blade' | 'bow' | 'pistol' | 'gun' | null. */
export function createRig(lib, { color = BODY, scale = 1, weapon = null, shield = false } = {}) {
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

  // what is held
  let inHand = null; let onBack = null;
  if (weapon === 'blade') {
    inHand = bladeGroup(material);
    const g = new THREE.Vector3(0, GRIP.along, 0); const ax = new THREE.Vector3(...GRIP.axis);
    inHand.position.copy(g); inHand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ax);
    B('hand_r').add(inHand);
    // across the back, the hilt up over the right shoulder (the hero's right is -x)
    onBack = bladeGroup(material);
    // the group's +y runs from the hilt toward the tip: down and across to the left hip
    const y = new THREE.Vector3(0.45, -0.89, 0).normalize(); const z = new THREE.Vector3(0, 0, -1);
    const back = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z).setPosition(-0.2, 1.56, -0.17);
    attach(B('spine_03'), onBack, back);
  } else if (weapon === 'bow') {
    const bow = new THREE.Group();
    // upright in the fist: along the thumb, like the blade
    bow.add(new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.05, 1.15), material('#7a5a3a')));
    bow.position.set(0, GRIP.along, 0);
    B('hand_l').add(bow);
  } else if (weapon === 'pistol') {
    // a flintlock pistol in the fist (SR.2: the musketeer on the hero's pistol clips): the grip through the fist,
    // the barrel out over the knuckles; the same boxes as the hero's (looks.js pistol)
    inHand = new THREE.Group();
    for (const p of LOOKS.pistol.parts) { const m = new THREE.Mesh(new THREE.BoxGeometry(...p.size), material(p.color)); m.position.fromArray(p.at); inHand.add(m); }
    inHand.position.set(0, GRIP.along, 0); inHand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...GRIP.axis));
    B('hand_r').add(inHand);
  } else if (weapon === 'gun') {
    // a long gun: a barrel and a stock, held in both hands along the forearm (样板关 SP.16: the musketeer)
    const gun = new THREE.Group();
    gun.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.25), material('#4a4f55')));
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 0.35), material('#6b4a2f')); stock.position.set(0, -0.03, -0.5); gun.add(stock);
    gun.position.set(0, GRIP.along, 0.25);
    B('hand_r').add(gun);
  }
  if (shield) {
    // a round-ish board on the left forearm, facing out (the shield bearer, the commander)
    const sh = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.7, 0.06), material('#7d6a4c'));
    sh.position.set(0.08, GRIP.along, 0.12);
    B('hand_l').add(sh);
  }
  root.scale.setScalar(scale);
  return { root, bones, B, mats, inHand, onBack, rest: P };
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
